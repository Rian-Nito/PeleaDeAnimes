import './style.css';
import './ui/combatHud.css';
import { Difficulty, FighterId, FighterLoadout, FighterSkin, GearSlot, MatchMode } from './types';
import { ALTERNATE_SKINS, SKIN_NAMES } from './fighters/skins';
import { FIGHTER_CONFIGS, FIGHTER_LIST } from './fighters/configs';
import { BattleGame } from './game';
import { NetManager } from './net';
import { sound } from './audio';
import { PreviewPose, PreviewVfx, runModelPreview, runVfxPreview } from './preview';
import { characterRegistry } from './fighters/registry';
import { getPortraitUrl } from './ui/portraits';
import { bindMoveGuide } from './ui/moveGuide';
import {
  ACTION_LABELS,
  formatBindLabel,
  GameAction,
  KeybindMap,
  loadKeybinds,
  resetKeybinds,
  saveKeybinds,
} from './keybinds';
import {
  buildStageMatchConfig,
  getTowerRotationState,
  TIME_TOWERS,
  TOWER_MODIFIERS,
  TOWER_ROTATION_XP_MULTIPLIER,
  TowerManager,
} from './towers';
import {
  equipGear,
  GEAR_CATALOG,
  getFighterLoadout,
  getGearById,
  getLevelInfo,
  isGearUnlocked,
  loadProgression,
  recordMatchOutcome,
  redeemPromoCode,
  SessionScoreboard,
} from './progression';

// 4-angle model preview OR VFX Bloom preview route
const params = new URLSearchParams(window.location.search);
const previewModel = params.get('model') as FighterId | null;
const previewVfx = params.get('vfx') as PreviewVfx | null;
const visualStudy = params.get('study');
if (visualStudy && ['gojo', 'itadori', 'sukuna', 'simon', 'whitebeard', 'magalhaes'].includes(visualStudy)) {
  void import('./gojoStudyPreview').then(({ runGojoStudyPreview }) => runGojoStudyPreview(visualStudy));
} else if (previewVfx) {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  runVfxPreview(canvas, previewVfx);
} else if (previewModel && characterRegistry.has(previewModel)) {
  const pose = (params.get('pose') as PreviewPose) || 'idle';
  const awakened = params.get('awaken') === '1';
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  runModelPreview(canvas, previewModel, pose, awakened);
} else {
  initFullGame();
}

function formatRotationCountdown(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':');
}

function initFullGame() {
  let keybinds: KeybindMap = loadKeybinds();
  let listeningAction: GameAction | null = null;
  let selectedP1: FighterId = 'gojo';
  let selectedP2: FighterId = 'whitebeard';
  let selectedP1Skin: FighterSkin = 'default';
  let selectedP2Skin: FighterSkin = 'default';
  let selectedP1Assist: FighterId | null = null;
  let selectedP2Assist: FighterId | null = null;
  let inspectedSide: 'p1' | 'p2' = 'p1';
  const inspectedFighter = () => inspectedSide === 'p1' ? selectedP1 : selectedP2;
  let awakenPreview = false;
  let selectedDiff: Difficulty = 'normal';
  let uiMode: 'ai' | 'training' | 'online' = 'ai';
  let guestReady = false;
  let armoryOpen = false;
  let activeMenuPanel: 'armory' | 'towers' | 'keybinds' | null = null;
  let armoryFighter: FighterId = 'gojo';
  let armorySlot: GearSlot = 'head';
  let previewOverrideLoadout: FighterLoadout | null = null;
  let remoteP1Loadout: FighterLoadout | null = null;
  let remoteP2Loadout: FighterLoadout | null = null;

  const armoryToggleBtn = document.getElementById('btn-armory-toggle') as HTMLButtonElement | null;
  const armoryCloseBtn = document.getElementById('btn-armory-close') as HTMLButtonElement | null;
  const armoryUnequipAllBtn = document.getElementById('btn-armory-unequip-all') as HTMLButtonElement | null;
  const armoryPanel = document.getElementById('armory-panel');
  const towersPanel = document.getElementById('towers-panel');
  const keybindsPanel = document.getElementById('keybinds-panel');

  const SLOT_LABELS: Record<GearSlot, string> = {
    head: 'CABEÇA',
    torso: 'TORSO',
    body: 'CORPO',
    weapon: 'ARMA / ENERGIA',
  };

  const progression = loadProgression();
  const towerManager = new TowerManager();
  let towerModeActive = false;
  let towerPendingAction: 'next' | 'retry' | 'done' | null = null;
  let lastTowerRotationWindow = getTowerRotationState().windowIndex;
  const sessionScore: SessionScoreboard = {
    p1Wins: 0,
    p2Wins: 0,
    currentStreak: 0,
    streakHolder: null,
  };

  const hasMagalUnlocked = () =>
    isGearUnlocked('wb_magal_head', progression) &&
    isGearUnlocked('wb_magal_torso', progression) &&
    isGearUnlocked('wb_magal_body', progression) &&
    isGearUnlocked('wb_magal_weapon', progression);

  const isAlternateSkinUnlocked = (skin: Exclude<FighterSkin, 'default'>) =>
    skin === 'magalhaes' ? hasMagalUnlocked() : progression.unlockedSkins.includes(skin);

  if (hasMagalUnlocked() && progression.equipped.whitebeard.head === 'wb_magal_head') {
    selectedP2Skin = 'magalhaes';
  }

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const menuOverlay = document.getElementById('menu-overlay')!;
  const hudEl = document.getElementById('hud')!;
  const koOverlay = document.getElementById('ko-overlay')!;
  const onlinePanel = document.getElementById('online-panel')!;
  const onlineStatus = document.getElementById('online-status')!;
  const roomCodeBox = document.getElementById('room-code-box')!;
  const roomCodeValue = document.getElementById('room-code-value')!;
  const inputRoomCode = document.getElementById('input-room-code') as HTMLInputElement;
  const leaveRoomBtn = document.getElementById('btn-leave-room') as HTMLButtonElement;
  const lobbyPingBadge = document.getElementById('lobby-ping-badge')!;
  const fightBtn = document.getElementById('btn-fight') as HTMLButtonElement;
  const awakenPreviewBtn = document.getElementById('btn-awaken-preview') as HTMLButtonElement;
  const diffBox = document.getElementById('difficulty-box')!;
  const p1ColLabel = document.getElementById('p1-col-label')!;
  const p2ColLabel = document.getElementById('p2-col-label')!;
  const p1ReadyPill = document.getElementById('p1-ready-pill')!;
  const p2ReadyPill = document.getElementById('p2-ready-pill')!;
  const p1SideSlot = document.getElementById('p1-side-slot');
  const p2SideSlot = document.getElementById('p2-side-slot');
  const p1SideName = document.getElementById('p1-side-name');
  const p2SideName = document.getElementById('p2-side-name');
  const p1SideMeta = document.getElementById('p1-side-meta');
  const p2SideMeta = document.getElementById('p2-side-meta');
  const p1SideLoadout = document.getElementById('p1-side-loadout');
  const p2SideLoadout = document.getElementById('p2-side-loadout');
  const p1SkinToggle = document.getElementById('p1-skin-toggle') as HTMLButtonElement | null;
  const p2SkinToggle = document.getElementById('p2-skin-toggle') as HTMLButtonElement | null;
  const rematchBtn = document.getElementById('btn-rematch') as HTMLButtonElement;
  const rematchNotice = document.getElementById('ko-rematch-notice')!;
  const promoInput = document.getElementById('promo-input') as HTMLInputElement | null;
  const promoBtn = document.getElementById('promo-btn');
  const promoFeedback = document.getElementById('promo-feedback');

  const net = new NetManager();

  function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (char) => {
      const entities: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      };
      return entities[char];
    });
  }

  function setText(id: string, text: string) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function hexToCss(hex: number): string {
    return `#${hex.toString(16).padStart(6, '0')}`;
  }

  function renderProgressionAndScore() {
    const info = getLevelInfo(progression.xp);
    setText('prog-level', `NV. ${info.level}`);
    const rankEl = document.getElementById('prog-rank');
    if (rankEl) {
      rankEl.textContent = info.rankTitle;
      rankEl.style.color = info.rankColor;
    }
    const fillEl = document.getElementById('prog-xp-fill');
    if (fillEl) fillEl.style.width = `${info.pct}%`;
    setText('prog-meta', `${info.currentXp} / ${info.nextLevelXp} XP • 🏆 ${progression.totalWins} Vitórias`);

    setText('menu-p1-wins', String(sessionScore.p1Wins));
    setText('menu-p2-wins', String(sessionScore.p2Wins));
    setText('hud-score-pill', `P1 ${sessionScore.p1Wins} — ${sessionScore.p2Wins} P2`);

    const streakEl = document.getElementById('menu-streak');
    if (streakEl) {
      if (sessionScore.currentStreak >= 2 && sessionScore.streakHolder) {
        streakEl.textContent = `🔥 ${sessionScore.streakHolder.toUpperCase()}: ${sessionScore.currentStreak} VITÓRIAS SEGUIDAS!`;
      } else if (progression.bestStreak >= 2) {
        streakEl.textContent = `Recorde: ${progression.bestStreak} seguidas`;
      } else {
        streakEl.textContent = 'Série iniciada';
      }
    }
  }

  bindMoveGuide(inspectedFighter, () => keybinds);

  function renderKitInspector() {
    const box = document.getElementById('kit-inspector');
    if (!box) return;
    const f = FIGHTER_CONFIGS[inspectedFighter()];
    const skills = awakenPreview && f.awakenedSkills ? f.awakenedSkills : f.skills;
    const modeTag = awakenPreview ? 'KIT AWAKENING' : 'KIT BASE';
    box.innerHTML = `
      <div class="kit-who" style="color:${f.primaryColor}">
        ${f.name}
        <span>${modeTag} • Vel ${f.moveSpeed.toFixed(1)} • Alcance ${f.frameData.meleeRange.toFixed(1)}m</span>
      </div>
      ${skills
        .map(
          (s, idx) => `
        <div class="kit-pill" title="${s.description}">
          <div class="kit-pill-top"><span>[${escapeHtml(formatBindLabel(keybinds[`skill${idx + 1}` as 'skill1' | 'skill2' | 'skill3' | 'skill4']))}]</span><span>${s.damage > 0 ? s.damage + ' DMG' : 'UTIL'} • ${s.cooldown}s</span></div>
          <div class="kit-pill-name">${s.name}</div>
        </div>
      `
        )
        .join('')}
      <div class="kit-pill" title="${f.ultimate.quote}">
        <div class="kit-pill-top"><span style="color:#facc15">[${escapeHtml(formatBindLabel(keybinds.ultimate))}] ULT</span><span>${f.ultimate.damage} DMG</span></div>
        <div class="kit-pill-name" style="color:#fde047">${f.ultimate.shortName}</div>
      </div>
    `;
  }

  function inspectFighter(side: 'p1' | 'p2') {
    inspectedSide = side;
    document.getElementById('kit-inspector')?.classList.remove('hidden');
  }

  function showMenu() {
    armoryOpen = false;
    setFocusPanel(null);
    menuOverlay.classList.remove('hidden');
    menuOverlay.classList.add('active');
    hudEl.classList.add('hidden');
    koOverlay.classList.add('hidden');
    rematchNotice.classList.add('hidden');
    syncShowcase();
    renderProgressionAndScore();
    renderAllCards();
    updateLobbyUiState();
  }

  function showHud() {
    menuOverlay.classList.add('hidden');
    menuOverlay.classList.remove('active');
    koOverlay.classList.add('hidden');
    rematchNotice.classList.add('hidden');
    hudEl.classList.remove('hidden');
    renderProgressionAndScore();
  }

  function showKO(winner: string, subtitle: string, winnerSlot: 0 | 1) {
    const activeMode: MatchMode =
      uiMode === 'online'
        ? net.role === 'guest'
          ? 'online_guest'
          : 'online_host'
        : uiMode === 'training'
          ? 'training'
          : 'ai';
    const localSlot: 0 | 1 = activeMode === 'online_guest' ? 1 : 0;

    const outcome = recordMatchOutcome(progression, sessionScore, {
      winnerSlot,
      localSlot,
      p1Fighter: selectedP1,
      p2Fighter: selectedP2,
      mode: activeMode,
      difficulty: selectedDiff,
    });
    const info = getLevelInfo(progression.xp);

    setText('ko-winner', winner);
    setText('ko-sub', subtitle);
    const streakTxt =
      sessionScore.currentStreak >= 2 ? `  •  🔥 ${sessionScore.currentStreak} SEGUIDAS!` : '';
    setText('ko-score-line', `PLACAR DA SÉRIE: P1 ${sessionScore.p1Wins} — ${sessionScore.p2Wins} P2${streakTxt}`);
    setText(
      'ko-xp-line',
      outcome.leveledUp
        ? `🎉 SUBIU PARA O NÍVEL ${outcome.newLevel}! (+${outcome.xpGained} XP • ${info.rankTitle})`
        : `+${outcome.xpGained} XP  •  NV. ${info.level} (${info.rankTitle})`
    );

    if (towerModeActive) {
      const tower = towerManager.getCurrentTower();
      const stage = towerManager.getCurrentStage();
      if (winnerSlot === 0) {
        const { nextStage, rewardSummary } = towerManager.completeCurrentStage(progression);
        if (nextStage && tower) {
          towerPendingAction = 'next';
          setText('ko-winner', `ANDAR ${stage?.stageNumber ?? 1} CONCLUÍDO!`);
          setText('ko-sub', `Próximo: Andar ${nextStage.stageNumber}/${tower.stages.length} — ${nextStage.title}`);
          rematchBtn.textContent = 'PRÓXIMO ANDAR →';
          rematchBtn.disabled = false;
        } else if (rewardSummary?.towerCompleted && tower) {
          towerPendingAction = 'done';
          setText('ko-winner', `🏆 ${tower.name} CONQUISTADA!`);
          const unlockedCount = rewardSummary.newlyUnlockedGearIds.length;
          const rewards = [`+${rewardSummary.bonusXpEarned} XP bônus`];
          if (rewardSummary.newlyUnlockedSkin) {
            rewards.push(`Skin ${SKIN_NAMES[rewardSummary.newlyUnlockedSkin]} liberada na seleção de lutadores`);
          }
          if (unlockedCount > 0) rewards.push(`${unlockedCount} peças exclusivas liberadas no Armário`);
          setText('ko-sub', rewards.join(' • '));
          rematchBtn.textContent = 'VOLTAR ÀS TORRES';
          rematchBtn.disabled = false;
        }
      } else {
        towerPendingAction = 'retry';
        setText('ko-winner', 'DERROTA NA TORRE!');
        setText('ko-sub', `${stage?.title ?? 'Andar atual'} — tente novamente!`);
        rematchBtn.textContent = 'TENTAR ANDAR NOVAMENTE';
        rematchBtn.disabled = false;
      }
      rematchNotice.classList.add('hidden');
      renderProgressionAndScore();
      koOverlay.classList.remove('hidden');
      return;
    }

    if (uiMode === 'online' && net.role === 'guest') {
      rematchBtn.textContent = 'PEDIR REVANCHE';
      rematchBtn.disabled = false;
    } else {
      rematchBtn.textContent = 'REVANCHE';
      rematchBtn.disabled = false;
    }
    rematchNotice.classList.add('hidden');
    renderProgressionAndScore();
    koOverlay.classList.remove('hidden');
  }

  const game = new BattleGame(canvas, showKO, showMenu, net);
  game.setKeybinds(keybinds);

  function syncKeybindLabels() {
    const labels: Record<string, GameAction> = {
      'bind-move-up': 'moveUp',
      'bind-move-down': 'moveDown',
      'bind-move-left': 'moveLeft',
      'bind-move-right': 'moveRight',
      'bind-move-up-route': 'moveUp',
      'bind-move-down-route': 'moveDown',
      'bind-jump': 'jump',
      'bind-dash': 'dash',
      'bind-attack': 'attack',
      'bind-block': 'block',
      'bind-skill1': 'skill1',
      'bind-skill2': 'skill2',
      'bind-skill3': 'skill3',
      'bind-skill4': 'skill4',
      'bind-assist': 'assist',
      'bind-awaken': 'awaken',
      'bind-ultimate': 'ultimate',
      'bind-lockon': 'lockon',
      'bind-grab': 'grab',
    };
    for (const [id, action] of Object.entries(labels)) {
      const el = document.getElementById(id);
      if (el) el.textContent = formatBindLabel(keybinds[action]);
    }
    renderKitInspector();
  }

  function renderKeybindsPanel() {
    const listEl = document.getElementById('keybinds-list');
    if (!listEl) return;
    listEl.replaceChildren();

    (Object.keys(ACTION_LABELS) as GameAction[]).forEach((action) => {
      const row = document.createElement('div');
      row.className = 'keybind-row';
      const label = document.createElement('span');
      label.textContent = ACTION_LABELS[action];
      const button = document.createElement('button');
      button.type = 'button';
      const isListening = listeningAction === action;
      button.className = `keybind-btn ${isListening ? 'listening' : ''}`;
      button.textContent = isListening ? 'PRESSIONE UMA TECLA...' : formatBindLabel(keybinds[action]);
      button.addEventListener('click', () => {
        sound.select();
        listeningAction = action;
        const status = document.getElementById('keybinds-status');
        if (status) status.textContent = '';
        renderKeybindsPanel();
      });
      row.append(label, button);
      listEl.appendChild(row);
    });
  }

  function applyKeybinds(next: KeybindMap) {
    keybinds = next;
    saveKeybinds(keybinds);
    game.setKeybinds(keybinds);
    syncKeybindLabels();
  }

  function closeKeybindsPanel() {
    listeningAction = null;
    setFocusPanel(null);
    const status = document.getElementById('keybinds-status');
    if (status) status.textContent = '';
    renderKeybindsPanel();
  }

  syncKeybindLabels();
  renderKeybindsPanel();

  window.addEventListener(
    'keydown',
    (e) => {
    if (!listeningAction) {
        if (e.code === 'Escape' && activeMenuPanel !== null) {
          e.preventDefault();
          e.stopPropagation();
          if (activeMenuPanel === 'armory') setArmoryOpen(false);
          else setFocusPanel(null);
          listeningAction = null;
        }
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape') {
        const conflict = (Object.keys(keybinds) as GameAction[]).find(
          (action) => action !== listeningAction && keybinds[action] === e.code
        );
        if (conflict) {
          const status = document.getElementById('keybinds-status');
          if (status) status.textContent = `Atalho já usado por ${ACTION_LABELS[conflict]}.`;
          return;
        }
        applyKeybinds({ ...keybinds, [listeningAction]: e.code });
      }
      listeningAction = null;
      sound.select();
      renderKeybindsPanel();
    },
    true
  );

  window.addEventListener(
    'mousedown',
    (e) => {
      if (!listeningAction) return;
      const target = e.target;
      if (target instanceof Element && target.closest('.keybinds-panel button')) return;

      e.preventDefault();
      e.stopPropagation();
      const code = `Mouse${e.button}`;
      const conflict = (Object.keys(keybinds) as GameAction[]).find(
        (action) => action !== listeningAction && keybinds[action] === code
      );
      if (conflict) {
        const status = document.getElementById('keybinds-status');
        if (status) status.textContent = `Atalho já usado por ${ACTION_LABELS[conflict]}.`;
        return;
      }
      applyKeybinds({ ...keybinds, [listeningAction]: code });
      listeningAction = null;
      sound.select();
      renderKeybindsPanel();
    },
    true
  );

  document.getElementById('btn-keybinds-toggle')?.addEventListener('click', () => {
    sound.select();
    if (armoryOpen) setArmoryOpen(false);
    if (activeMenuPanel === 'keybinds') {
      closeKeybindsPanel();
      return;
    }
    renderKeybindsPanel();
    setFocusPanel('keybinds');
  });
  document.getElementById('btn-keybinds-close')?.addEventListener('click', closeKeybindsPanel);
  document.getElementById('keybinds-panel')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeKeybindsPanel();
  });
  document.getElementById('btn-keybinds-reset')?.addEventListener('click', () => {
    keybinds = resetKeybinds();
    listeningAction = null;
    game.setKeybinds(keybinds);
    syncKeybindLabels();
    renderKeybindsPanel();
    const status = document.getElementById('keybinds-status');
    if (status) status.textContent = 'Atalhos padrão restaurados.';
    sound.select();
  });

  function syncShowcase() {
    const p1Loadout =
      armoryOpen && armoryFighter === selectedP1 && previewOverrideLoadout
        ? previewOverrideLoadout
        : getSideLoadout('p1');
    const p2Loadout =
      armoryOpen && armoryFighter === selectedP2 && previewOverrideLoadout
        ? previewOverrideLoadout
        : getSideLoadout('p2');

    game.setMenuShowcase(
      selectedP1,
      selectedP2,
      awakenPreview,
      selectedP1Skin,
      selectedP2Skin,
      p1Loadout,
      p2Loadout
    );
  }

  function setFocusPanel(panel: 'armory' | 'towers' | 'keybinds' | null) {
    activeMenuPanel = panel;
    menuOverlay.classList.toggle('panel-focus', panel !== null);
    armoryPanel?.classList.toggle('hidden', panel !== 'armory');
    towersPanel?.classList.toggle('hidden', panel !== 'towers');
    keybindsPanel?.classList.toggle('hidden', panel !== 'keybinds');
    armoryToggleBtn?.classList.toggle('active', panel === 'armory');
    document.getElementById('btn-towers-toggle')?.classList.toggle('active', panel === 'towers');
    document.getElementById('btn-keybinds-toggle')?.classList.toggle('active', panel === 'keybinds');
  }

  function getSideLoadout(side: 'p1' | 'p2'): FighterLoadout {
    const remoteLoadout = side === 'p1' ? remoteP1Loadout : remoteP2Loadout;
    const fighterId = side === 'p1' ? selectedP1 : selectedP2;
    const skin = side === 'p1' ? selectedP1Skin : selectedP2Skin;
    if (fighterId === 'whitebeard' && skin === 'magalhaes') {
      return {
        head: 'wb_magal_head',
        torso: 'wb_magal_torso',
        body: 'wb_magal_body',
        weapon: 'wb_magal_weapon',
      };
    }
    const isRemoteSide =
      uiMode === 'online' &&
      ((net.role === 'host' && side === 'p2') || (net.role === 'guest' && side === 'p1'));
    return isRemoteSide && remoteLoadout
      ? remoteLoadout
      : getFighterLoadout(fighterId, progression);
  }

  function renderStageStatus() {
    const p1Config = FIGHTER_CONFIGS[selectedP1];
    const p2Config = FIGHTER_CONFIGS[selectedP2];
    const p1Label = uiMode === 'online' ? (net.role === 'guest' ? 'HOST' : 'VOCÊ • HOST') : 'VOCÊ';
    const p2Label =
      uiMode === 'online'
        ? net.role === 'guest'
          ? 'VOCÊ • CONVIDADO'
          : 'CONVIDADO'
        : uiMode === 'training'
          ? 'DUMMY'
          : 'BOT';
    const skinName = (skin: FighterSkin) => (SKIN_NAMES[skin] ?? SKIN_NAMES.default).toUpperCase();
    const summarizeLoadout = (loadout: FighterLoadout) => {
      const equipped = Object.values(loadout)
        .map((id) => (id ? getGearById(id)?.name : undefined))
        .filter((name): name is string => Boolean(name));
      return equipped.length > 0 ? equipped.slice(0, 2).join(' • ') : 'SEM ITENS';
    };

    if (p1SideSlot) p1SideSlot.textContent = uiMode === 'online' && net.role === 'guest' ? 'HOST' : 'P1';
    if (p2SideSlot) p2SideSlot.textContent = uiMode === 'online' ? 'P2' : uiMode === 'training' ? 'TREINO' : 'BOT';
    if (p1SideName) p1SideName.textContent = p1Config.name;
    if (p2SideName) p2SideName.textContent = p2Config.name;
    if (p1SideMeta) p1SideMeta.textContent = `${p1Label} • ${skinName(selectedP1Skin)}`;
    if (p2SideMeta) p2SideMeta.textContent = `${p2Label} • ${skinName(selectedP2Skin)}`;
    if (p1SideLoadout) p1SideLoadout.textContent = summarizeLoadout(getSideLoadout('p1'));
    if (p2SideLoadout) p2SideLoadout.textContent = summarizeLoadout(getSideLoadout('p2'));
    for (const [button, fighterId, skin, locked] of [
      [p1SkinToggle, selectedP1, selectedP1Skin, uiMode === 'online' && net.role === 'guest'],
      [p2SkinToggle, selectedP2, selectedP2Skin, uiMode === 'online' && net.role === 'host'],
    ] as const) {
      if (!button) continue;
      const alternate = ALTERNATE_SKINS[fighterId];
      const unlocked = alternate !== undefined && isAlternateSkinUnlocked(alternate);
      const remoteSkinVisible = locked && skin === alternate;
      button.disabled = locked || !unlocked;
      button.textContent = !alternate
        ? 'SKIN: —'
        : unlocked || remoteSkinVisible
          ? `SKIN: ${skinName(skin)}${skin === alternate ? ' ✓' : ''}`
          : `${skinName(alternate)} BLOQUEADO`;
      button.classList.toggle('active', skin !== 'default');
    }
    if (p2ColLabel) {
      p2ColLabel.textContent =
        uiMode === 'online'
          ? net.role === 'guest'
            ? `VOCÊ • ${p2Config.name}`
            : `CONVIDADO • ${p2Config.name}`
          : uiMode === 'training'
            ? `DUMMY • ${p2Config.name}`
            : `BOT • ${p2Config.name}`;
    }

    if (uiMode === 'online') {
      p1ReadyPill.textContent = net.connected ? 'HOST • PRONTO ✓' : 'HOST • AGUARDANDO';
      p2ReadyPill.textContent = guestReady ? 'CONVIDADO • PRONTO ✓' : 'CONVIDADO • ESCOLHENDO...';
      p1ReadyPill.classList.toggle('ready', net.connected);
      p2ReadyPill.classList.toggle('ready', guestReady);
    }
  }

  function sendLocalLobbySelection() {
    if (uiMode === 'online' && net.connected && net.role !== 'none') {
      const isGuest = net.role === 'guest';
      const fighter = isGuest ? selectedP2 : selectedP1;
      const skin = isGuest ? selectedP2Skin : selectedP1Skin;
      const assistId = isGuest ? selectedP2Assist : selectedP1Assist;
      net.send({
        type: 'lobby_select',
        fighter,
        skin,
        assistId: assistId ?? undefined,
        loadout: getSideLoadout(isGuest ? 'p2' : 'p1'),
      });
    }
    renderStageStatus();
  }

  function setArmoryOpen(open: boolean) {
    armoryOpen = open;
    previewOverrideLoadout = null;
    setFocusPanel(open ? 'armory' : null);
    document.querySelector('.select-grid')?.classList.toggle('hidden', open);
    document.querySelector('.bottom-menu-dock')?.classList.toggle('hidden', open);
    document.getElementById('roster-strip')?.classList.toggle('hidden', open);
    document.getElementById('p1-roster-grid')?.classList.toggle('hidden', open);
    document.getElementById('p2-roster-grid')?.classList.toggle('hidden', open);

    let dragHint = document.getElementById('armory-drag-hint');
    if (!dragHint && open) {
      dragHint = document.createElement('div');
      dragHint.id = 'armory-drag-hint';
      dragHint.className = 'armory-drag-hint';
      dragHint.textContent = '🖱️ ARRASTE PARA GIRAR 360° • PASSE O MOUSE PARA PREVIEW';
      document.getElementById('menu-overlay')?.appendChild(dragHint);
    }
    dragHint?.classList.toggle('hidden', !open);

    if (open) {
      const currentSelected = uiMode === 'online' && net.role === 'guest' ? selectedP2 : selectedP1;
      armoryFighter = currentSelected;
      inspectedSide = uiMode === 'online' && net.role === 'guest' ? 'p2' : 'p1';
      game.setArmoryFocus(armoryFighter);
      syncShowcase();
      renderKitInspector();
      renderArmory();
      sendLocalLobbySelection();
    } else {
      game.setArmoryFocus(null);
      syncShowcase();
      renderAllCards();
    }
  }

  function renderArmory() {
    if (!armoryOpen) return;
    const cfg = FIGHTER_CONFIGS[armoryFighter];
    const loadout = getFighterLoadout(armoryFighter, progression);

    const titleEl = document.getElementById('armory-fighter-title');
    if (titleEl) {
      titleEl.textContent = cfg.name;
      titleEl.style.color = cfg.primaryColor;
    }

    // Tabs de personagem
    const tabsEl = document.getElementById('armory-fighter-tabs');
    if (tabsEl) {
      tabsEl.innerHTML = '';
      for (const f of FIGHTER_LIST) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `armory-ftab ${f.id === armoryFighter ? 'active' : ''}`;
        btn.style.setProperty('--accent', f.primaryColor);
        btn.textContent = f.name;
        btn.addEventListener('click', () => {
          sound.select();
          armoryFighter = f.id;
          inspectedSide = uiMode === 'online' && net.role === 'guest' ? 'p2' : 'p1';
          previewOverrideLoadout = null;
          if (!(uiMode === 'online' && net.role === 'guest')) {
            selectedP1 = f.id;
          } else {
            selectedP2 = f.id;
          }
          game.setArmoryFocus(f.id);
          syncShowcase();
          renderKitInspector();
          renderArmory();
        });
        tabsEl.appendChild(btn);
      }
    }

    // 4 Slots (Cabeça, Torso, Corpo, Arma)
    const slotsEl = document.getElementById('armory-slots');
    if (slotsEl) {
      slotsEl.innerHTML = '';
      (['head', 'torso', 'body', 'weapon'] as GearSlot[]).forEach((slot) => {
        const equippedItem = getGearById(loadout[slot]);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `armory-slot-card ${armorySlot === slot ? 'active' : ''}`;
        card.innerHTML = `
          <span class="armory-slot-tag">${SLOT_LABELS[slot]}</span>
          <span class="armory-slot-equipped">${equippedItem ? equippedItem.name : 'Padrão (Original)'}</span>
        `;
        card.addEventListener('click', () => {
          sound.select();
          armorySlot = slot;
          previewOverrideLoadout = null;
          renderArmory();
        });
        slotsEl.appendChild(card);
      });
    }

    // Contador de desbloqueios e bônus de conjunto
    setText('armory-unlock-counter', `${progression.unlockedGearIds.length} / ${GEAR_CATALOG.length} PEÇAS DESBLOQUEADAS`);
    setText('armory-current-slot-label', `SLOT: ${SLOT_LABELS[armorySlot]}`);

    const equippedSets = (['head', 'torso', 'body', 'weapon'] as GearSlot[])
      .map((s) => getGearById(loadout[s])?.setName)
      .filter((name): name is string => Boolean(name));
    const setBonusEl = document.getElementById('armory-set-bonus');
    if (setBonusEl) {
      if (equippedSets.length === 0) {
        setBonusEl.textContent = 'Visual Padrão';
      } else {
        const counts = equippedSets.reduce<Record<string, number>>((acc, s) => {
          acc[s] = (acc[s] ?? 0) + 1;
          return acc;
        }, {});
        const topSet = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
        setBonusEl.textContent = `Conjunto: ${topSet[0]} (${topSet[1]}/4)`;
      }
    }

    // Lista de peças disponíveis no slot atual (Padrão + Catálogo do personagem)
    const itemsEl = document.getElementById('armory-items');
    if (itemsEl) {
      itemsEl.innerHTML = '';

      // Opção 0: Padrão (sempre desbloqueado)
      const defaultCard = document.createElement('button');
      defaultCard.type = 'button';
      const isDefaultEquipped = loadout[armorySlot] === null;
      defaultCard.className = `gear-item-card ${isDefaultEquipped ? 'equipped' : ''}`;
      defaultCard.innerHTML = `
        <span class="gear-swatch" style="background:linear-gradient(135deg, ${cfg.primaryColor}, ${cfg.secondaryColor});"></span>
        <div class="gear-info">
          <span class="gear-name">Padrão (${cfg.name})</span>
          <span class="gear-meta">${isDefaultEquipped ? 'EQUIPADO ✓' : 'ORIGINAL'}</span>
        </div>
      `;
      defaultCard.addEventListener('mouseenter', () => {
        previewOverrideLoadout = {
          ...getFighterLoadout(armoryFighter, progression),
          [armorySlot]: null,
        };
        syncShowcase();
      });
      defaultCard.addEventListener('mouseleave', () => {
        previewOverrideLoadout = null;
        syncShowcase();
      });
      defaultCard.addEventListener('click', () => {
        sound.select();
        previewOverrideLoadout = null;
        equipGear(armoryFighter, armorySlot, null, progression);
        syncShowcase();
        renderArmory();
        sendLocalLobbySelection();
      });
      itemsEl.appendChild(defaultCard);

      // Peças do catálogo para (armoryFighter, armorySlot)
      const slotItems = GEAR_CATALOG.filter(
        (item) => item.fighterId === armoryFighter && item.slot === armorySlot
      );
      for (const item of slotItems) {
        const unlocked = isGearUnlocked(item.id, progression);
        const equipped = loadout[armorySlot] === item.id;
        const c1 = hexToCss(item.colorHex);
        const c2 = item.secondaryHex !== undefined ? hexToCss(item.secondaryHex) : c1;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `gear-item-card rarity-${item.rarity} ${equipped ? 'equipped' : ''} ${!unlocked ? 'locked' : ''}`;
        btn.innerHTML = `
          <span class="gear-swatch" style="background:linear-gradient(135deg, ${c1}, ${c2});"></span>
          <div class="gear-info">
            <span class="gear-name">${unlocked ? '' : '🔒 '}${item.name}</span>
            <span class="gear-meta">${equipped ? 'EQUIPADO ✓' : unlocked ? `${item.rarity.toUpperCase()} • ${item.setName}` : 'BLOQUEADO (TORRES / CÓDIGO)'}</span>
          </div>
        `;
        btn.addEventListener('mouseenter', () => {
          previewOverrideLoadout = {
            ...getFighterLoadout(armoryFighter, progression),
            [armorySlot]: item.id,
          };
          syncShowcase();
        });
        btn.addEventListener('mouseleave', () => {
          previewOverrideLoadout = null;
          syncShowcase();
        });
        btn.addEventListener('click', () => {
          if (!unlocked) {
            if (promoFeedback) {
              promoFeedback.textContent = `Peça "${item.name}" bloqueada! Jogue as Torres do Multiverso ou use um código.`;
              promoFeedback.style.color = '#f87171';
            }
            return;
          }
          sound.select();
          previewOverrideLoadout = null;
          equipGear(armoryFighter, armorySlot, item.id, progression);
          syncShowcase();
          renderArmory();
          sendLocalLobbySelection();
        });
        itemsEl.appendChild(btn);
      }
    }
  }

  armoryToggleBtn?.addEventListener('click', () => {
    sound.select();
    setArmoryOpen(!armoryOpen);
  });

  armoryCloseBtn?.addEventListener('click', () => {
    sound.select();
    setArmoryOpen(false);
  });

  armoryUnequipAllBtn?.addEventListener('click', () => {
    sound.select();
    previewOverrideLoadout = null;
    (['head', 'torso', 'body', 'weapon'] as GearSlot[]).forEach((s) => {
      equipGear(armoryFighter, s, null, progression);
    });
    syncShowcase();
    renderArmory();
    sendLocalLobbySelection();
  });

  // Resgate de Códigos Promocionais (magal, riankachi, cleanall)
  promoBtn?.addEventListener('click', () => {
    if (!promoInput) return;
    const raw = promoInput.value;
    const norm = raw.trim().toLowerCase();
    const res = redeemPromoCode(raw, progression);

    if (promoFeedback) {
      promoFeedback.textContent = res.message;
      promoFeedback.style.color = res.ok ? '#4ade80' : '#f87171';
    }

    if (res.ok) {
      promoInput.value = '';
      previewOverrideLoadout = null;
      if (norm === 'cleanall') {
        selectedP1Skin = 'default';
        selectedP2Skin = 'default';
        sound.select();
      } else if (norm === 'magal') {
        if (selectedP1 === 'whitebeard') selectedP1Skin = 'magalhaes';
        else if (selectedP2 === 'whitebeard') selectedP2Skin = 'magalhaes';
        else {
          selectedP1 = 'whitebeard';
          selectedP1Skin = 'magalhaes';
          if (armoryOpen) {
            armoryFighter = 'whitebeard';
            game.setArmoryFocus('whitebeard');
          }
        }
        sound.awaken();
      } else {
        sound.awaken();
      }
      syncShowcase();
      renderAllCards();
      renderArmory();
      sendLocalLobbySelection();
    }
  });

  promoInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      promoBtn?.click();
    }
  });

  function updateLobbyUiState() {
    diffBox.classList.toggle('hidden', uiMode !== 'ai');

    if (uiMode === 'ai') {
      p1ColLabel.textContent = 'SEU LUTADOR (P1)';
      p2ColLabel.textContent = `BOT • ${FIGHTER_CONFIGS[selectedP2].name}`;
      p1ReadyPill.classList.add('hidden');
      p2ReadyPill.classList.add('hidden');
      fightBtn.disabled = false;
      fightBtn.textContent = 'LUTA!';
      fightBtn.style.opacity = '1';
      renderStageStatus();
      return;
    }

    if (uiMode === 'training') {
      p1ColLabel.textContent = 'SEU LUTADOR (P1)';
      p2ColLabel.textContent = `DUMMY • ${FIGHTER_CONFIGS[selectedP2].name}`;
      p1ReadyPill.classList.add('hidden');
      p2ReadyPill.classList.add('hidden');
      fightBtn.disabled = false;
      fightBtn.textContent = 'TREINAR!';
      fightBtn.style.opacity = '1';
      renderStageStatus();
      return;
    }

    // ONLINE P2P MODE
    p1ColLabel.textContent = net.role === 'guest' ? 'HOST • P1' : 'VOCÊ • P1';
    p2ColLabel.textContent = net.role === 'guest' ? `VOCÊ • ${FIGHTER_CONFIGS[selectedP2].name}` : `CONVIDADO • ${FIGHTER_CONFIGS[selectedP2].name}`;

    const inRoom = net.role !== 'none';
    leaveRoomBtn.classList.toggle('hidden', !inRoom);
    lobbyPingBadge.classList.toggle('hidden', !net.connected);
    p1ReadyPill.classList.toggle('hidden', !net.connected);
    p2ReadyPill.classList.toggle('hidden', !net.connected);

    if (net.connected) {
      p1ReadyPill.textContent = 'HOST PRONTO ✓';
      p1ReadyPill.classList.add('ready');
      p2ReadyPill.textContent = guestReady ? 'PRONTO ✓' : 'ESCOLHENDO...';
      p2ReadyPill.classList.toggle('ready', guestReady);
    }

    if (net.role === 'host' && net.connected) {
      fightBtn.disabled = false;
      fightBtn.textContent = guestReady ? 'INICIAR LUTA! ✓' : 'INICIAR LUTA ONLINE';
      fightBtn.style.opacity = '1';
    } else if (net.role === 'guest' && net.connected) {
      fightBtn.disabled = false;
      fightBtn.textContent = guestReady ? 'PRONTO! (CANCELAR)' : 'ESTOU PRONTO!';
      fightBtn.style.opacity = '1';
    } else {
      fightBtn.disabled = true;
      fightBtn.textContent = 'CONECTE UMA SALA';
      fightBtn.style.opacity = '0.5';
    }
    renderStageStatus();
  }

  net.onStatus = (text, isReady) => {
    onlineStatus.textContent = text;
    onlineStatus.style.color = isReady ? '#4ade80' : '#38bdf8';
    if (net.role === 'host' && net.roomCode) {
      roomCodeBox.classList.remove('hidden');
      roomCodeValue.textContent = net.roomCode;
    } else {
      roomCodeBox.classList.add('hidden');
    }
    updateLobbyUiState();
    if (net.connected && !game.isOnlineMatchActive()) sendLocalLobbySelection();
  };

  net.onPingUpdate = (rtt) => {
    lobbyPingBadge.classList.remove('hidden');
    lobbyPingBadge.textContent = `PING: ${rtt}ms`;
    lobbyPingBadge.style.color = rtt > 130 ? '#ef4444' : rtt > 65 ? '#facc15' : '#4ade80';
  };

  net.onMessage = (msg) => {
    if (msg.type === 'lobby_select') {
      if (net.role === 'host') {
        selectedP2 = msg.fighter;
        selectedP2Skin = msg.skin ?? 'default';
        selectedP2Assist = msg.assistId && msg.assistId !== selectedP2 ? msg.assistId : null;
        remoteP2Loadout = msg.loadout ?? null;
        guestReady = false;
      } else if (net.role === 'guest') {
        selectedP1 = msg.fighter;
        selectedP1Skin = msg.skin ?? 'default';
        selectedP1Assist = msg.assistId && msg.assistId !== selectedP1 ? msg.assistId : null;
        remoteP1Loadout = msg.loadout ?? null;
      }
      sound.select();
      syncShowcase();
      renderAllCards();
      updateLobbyUiState();
      return;
    }
    if (msg.type === 'lobby_ready') {
      guestReady = msg.ready;
      sound.select();
      updateLobbyUiState();
      return;
    }
    if (msg.type === 'lobby_rematch_request') {
      rematchNotice.classList.remove('hidden');
      sound.select();
      return;
    }
    if (msg.type === 'start_match' && net.role === 'guest') {
      selectedP1 = msg.p1;
      selectedP2 = msg.p2;
      selectedP1Skin = msg.p1Skin ?? selectedP1Skin;
      selectedP2Skin = msg.p2Skin ?? selectedP2Skin;
      selectedP1Assist = msg.p1AssistId && msg.p1AssistId !== selectedP1 ? msg.p1AssistId : null;
      selectedP2Assist = msg.p2AssistId && msg.p2AssistId !== selectedP2 ? msg.p2AssistId : null;
      remoteP1Loadout = msg.p1Loadout ?? remoteP1Loadout;
      guestReady = false;
      sound.awaken();
      showHud();
      game.startMatch({
        p1: selectedP1,
        p2: selectedP2,
        p1Skin: selectedP1Skin,
        p2Skin: selectedP2Skin,
        p1AssistId: selectedP1Assist ?? undefined,
        p2AssistId: selectedP2Assist ?? undefined,
        p1Loadout: msg.p1Loadout,
        p2Loadout: msg.p2Loadout,
        difficulty: selectedDiff,
        mode: 'online_guest',
      });
      return;
    }
    game.handleNetMessage(msg);
  };

  net.onConnectionLost = () => {
    game.handleConnectionLost();
  };

  net.onConnectionRestored = () => {
    if (game.isOnlineMatchActive()) {
      game.handleNetworkReconnect();
    } else {
      net.confirmReconnect();
    }
  };

  net.onDisconnect = () => {
    if (game.isOnlineMatchActive()) {
      game.handleConnectionExpired();
      net.disconnect();
      return;
    }
    guestReady = false;
    remoteP1Loadout = null;
    remoteP2Loadout = null;
    net.disconnect();
    game.stopMatch();
    showMenu();
  };

  function renderDualPortraitGrids() {
    const p1Locked = uiMode === 'online' && net.role === 'guest';
    const p2Locked = uiMode === 'online' && net.role === 'host';

    const buildSideGrid = (
      containerId: string,
      side: 'p1' | 'p2',
      currentId: FighterId,
      currentSkin: FighterSkin,
      locked: boolean,
      onPickFighter: (id: FighterId, nextSkin: FighterSkin) => void
    ) => {
      const container = document.getElementById(containerId);
      if (!container) return;
      container.innerHTML = '';

      const randomTile = document.createElement('button');
      randomTile.type = 'button';
      randomTile.className = 'portrait-tile random-tile';
      randomTile.setAttribute('aria-label', `Escolher lutador aleatório para ${side.toUpperCase()}`);
      randomTile.title = 'Escolher lutador aleatório';
      randomTile.textContent = '?';
      randomTile.addEventListener('click', () => {
        if (locked) return;
        const options = FIGHTER_LIST.filter((fighter) => fighter.id !== currentId);
        const chosen = options[Math.floor(Math.random() * options.length)] ?? FIGHTER_LIST[0];
        onPickFighter(chosen.id, 'default');
        inspectFighter(side);
        syncShowcase();
        renderAllCards();
      });
      container.appendChild(randomTile);

      for (const f of FIGHTER_LIST) {
        const isSelected = f.id === currentId;
        const isOtherPicked = side === 'p1' ? selectedP2 === f.id : selectedP1 === f.id;
        const tileSkin = isSelected ? (side === 'p1' ? selectedP1Skin : selectedP2Skin) : 'default';
        const portraitUrl = getPortraitUrl(f.id, tileSkin);

        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = [
          'portrait-tile',
          isSelected ? `${side}-picked` : '',
          isOtherPicked ? (side === 'p1' ? 'p2-picked' : 'p1-picked') : '',
        ]
          .filter(Boolean)
          .join(' ');
        tile.style.setProperty('--accent', f.primaryColor);
        if (locked) tile.style.opacity = isSelected ? '1' : '0.5';

        tile.innerHTML = `
          <div class="slot-badges">
            ${side === 'p1' && isSelected ? '<span class="slot-badge p1">P1</span>' : '<span></span>'}
            ${side === 'p2' && isSelected ? '<span class="slot-badge p2">P2</span>' : '<span></span>'}
          </div>
          <div class="portrait-avatar">
            <img src="${portraitUrl}" alt="${f.name}" />
            <span class="portrait-fallback">${f.name.slice(0, 2).toUpperCase()}</span>
          </div>
          <div class="portrait-name">${f.name}</div>
        `;

        const img = tile.querySelector('img') as HTMLImageElement | null;
        const fallback = tile.querySelector('.portrait-fallback') as HTMLElement | null;
        if (img && fallback) {
          fallback.style.display = 'none';
          img.addEventListener('error', () => {
            img.style.display = 'none';
            fallback.style.display = 'flex';
          });
        }

        tile.addEventListener('click', () => {
          if (locked) return;
          sound.select();
          onPickFighter(f.id, 'default');
          inspectFighter(side);
          syncShowcase();
          renderAllCards();
        });

        container.appendChild(tile);
      }
    };

    buildSideGrid('p1-roster-grid', 'p1', selectedP1, selectedP1Skin, p1Locked, (id, nextSkin) => {
      selectedP1 = id;
      selectedP1Skin = nextSkin;
      if (selectedP1Assist === id) selectedP1Assist = null;
      if (uiMode === 'online' && net.role === 'host') {
        sendLocalLobbySelection();
      }
    });

    buildSideGrid('p2-roster-grid', 'p2', selectedP2, selectedP2Skin, p2Locked, (id, nextSkin) => {
      selectedP2 = id;
      selectedP2Skin = nextSkin;
      if (selectedP2Assist === id) selectedP2Assist = null;
      if (uiMode === 'online' && net.role === 'guest') {
        guestReady = false;
        sendLocalLobbySelection();
        updateLobbyUiState();
      }
    });
  }

  function updateAssistSelectors() {
    const selectors = [
      { side: 'p1' as const, fighter: selectedP1, selected: selectedP1Assist },
      { side: 'p2' as const, fighter: selectedP2, selected: selectedP2Assist },
    ];
    for (const { side, fighter, selected } of selectors) {
      const select = document.getElementById(`${side}-assist-select`) as HTMLSelectElement | null;
      if (!select) continue;
      const options = [new Option('AUTO • ROSTER', '')];
      for (const candidate of FIGHTER_LIST) {
        if (candidate.id === fighter) continue;
        options.push(new Option(candidate.name, candidate.id));
      }
      select.replaceChildren(...options);
      select.value = selected && selected !== fighter ? selected : '';
      select.disabled =
        uiMode === 'online' &&
        ((side === 'p1' && net.role === 'guest') || (side === 'p2' && net.role === 'host'));
    }
  }

  function renderAllCards() {
    renderDualPortraitGrids();
    updateAssistSelectors();
    renderKitInspector();
    renderStageStatus();
  }

  function setSelectedAssist(side: 'p1' | 'p2') {
    const select = document.getElementById(`${side}-assist-select`) as HTMLSelectElement | null;
    if (!select) return;
    const mainId = side === 'p1' ? selectedP1 : selectedP2;
    const selected = FIGHTER_LIST.find((fighter) => fighter.id === select.value)?.id ?? null;
    if (side === 'p1') selectedP1Assist = selected && selected !== mainId ? selected : null;
    else selectedP2Assist = selected && selected !== mainId ? selected : null;

    if (uiMode === 'online' && ((side === 'p1' && net.role === 'host') || (side === 'p2' && net.role === 'guest'))) {
      if (side === 'p2') guestReady = false;
      sendLocalLobbySelection();
    }
    renderAllCards();
    updateLobbyUiState();
  }

  function toggleFighterSkin(side: 'p1' | 'p2') {
    const locked = side === 'p1'
      ? uiMode === 'online' && net.role === 'guest'
      : uiMode === 'online' && net.role === 'host';
    const fighter = side === 'p1' ? selectedP1 : selectedP2;
    const alternate = ALTERNATE_SKINS[fighter];
    if (locked || !alternate || !isAlternateSkinUnlocked(alternate)) return;
    if (side === 'p1') selectedP1Skin = selectedP1Skin === alternate ? 'default' : alternate;
    else selectedP2Skin = selectedP2Skin === alternate ? 'default' : alternate;
    if (side === 'p2' && uiMode === 'online') guestReady = false;
    syncShowcase();
    renderAllCards();
    sendLocalLobbySelection();
    sound.select();
  }

  p1SkinToggle?.addEventListener('click', () => toggleFighterSkin('p1'));
  p2SkinToggle?.addEventListener('click', () => toggleFighterSkin('p2'));
  document.getElementById('p1-assist-select')?.addEventListener('change', () => setSelectedAssist('p1'));
  document.getElementById('p2-assist-select')?.addEventListener('change', () => setSelectedAssist('p2'));

  function activateModeTab(mode: 'ai' | 'training' | 'online') {
    uiMode = mode;
    document.querySelectorAll('.mode-tab').forEach((t) => {
      t.classList.toggle('active', (t as HTMLElement).dataset.mode === mode);
    });
    onlinePanel.classList.toggle('hidden', uiMode !== 'online');
    if (uiMode !== 'online') {
      guestReady = false;
      net.disconnect();
      roomCodeBox.classList.add('hidden');
    }
    renderAllCards();
    updateLobbyUiState();
  }

  // Mode Tabs (VS IA vs TREINO vs ONLINE P2P)
  document.querySelectorAll<HTMLButtonElement>('.mode-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      sound.select();
      activateModeTab(tab.dataset.mode as 'ai' | 'training' | 'online');
    });
  });

  // Toggle 3D Awakening Showcase & Awakened Kit Inspector!
  awakenPreviewBtn.addEventListener('click', () => {
    awakenPreview = !awakenPreview;
    awakenPreviewBtn.classList.toggle('active', awakenPreview);
    awakenPreviewBtn.textContent = awakenPreview ? '✨ VER AWAKENING: ON' : '✨ VER AWAKENING: OFF';
    if (awakenPreview) sound.awaken();
    else sound.select();
    syncShowcase();
    renderKitInspector();
  });

  document.getElementById('btn-reset-score')?.addEventListener('click', () => {
    sessionScore.p1Wins = 0;
    sessionScore.p2Wins = 0;
    sessionScore.currentStreak = 0;
    sessionScore.streakHolder = null;
    sound.select();
    renderProgressionAndScore();
  });

  document.getElementById('btn-create-room')?.addEventListener('click', () => {
    sound.select();
    guestReady = false;
    net.createRoom();
    renderAllCards();
    updateLobbyUiState();
  });

  document.getElementById('btn-join-room')?.addEventListener('click', () => {
    sound.select();
    guestReady = false;
    net.joinRoom(inputRoomCode.value);
    renderAllCards();
    updateLobbyUiState();
  });

  inputRoomCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      sound.select();
      guestReady = false;
      net.joinRoom(inputRoomCode.value);
      renderAllCards();
      updateLobbyUiState();
    }
  });

  leaveRoomBtn.addEventListener('click', () => {
    sound.select();
    guestReady = false;
    net.disconnect();
    roomCodeBox.classList.add('hidden');
    onlineStatus.textContent = 'Você saiu da sala.';
    onlineStatus.style.color = '#38bdf8';
    renderAllCards();
    updateLobbyUiState();
  });

  document.getElementById('btn-copy-code')?.addEventListener('click', () => {
    if (net.roomCode) {
      navigator.clipboard?.writeText(net.roomCode).catch(() => { });
      onlineStatus.textContent = `Código ${net.roomCode} copiado!`;
    }
  });

  document.getElementById('btn-copy-link')?.addEventListener('click', () => {
    if (net.roomCode) {
      const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${net.roomCode}`;
      navigator.clipboard?.writeText(inviteUrl).catch(() => { });
      onlineStatus.textContent = `Link de convite copiado! Mande pro seu amigo entrar direto!`;
      onlineStatus.style.color = '#4ade80';
    }
  });

  document.querySelectorAll<HTMLButtonElement>('.diff-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.select();
      selectedDiff = btn.dataset.diff as Difficulty;
      document.querySelectorAll('.diff-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  function launchMatch() {
    const p1Loadout = getSideLoadout('p1');
    const p2Loadout = getSideLoadout('p2');

    if (uiMode === 'online') {
      if (net.role === 'guest' && net.connected) {
        // Guest toggles READY state!
        guestReady = !guestReady;
        sound.select();
        net.send({ type: 'lobby_ready', ready: guestReady });
        updateLobbyUiState();
        return;
      }
      if (net.role !== 'host' || !net.connected) return;
      guestReady = false;
      net.send({
        type: 'start_match',
        p1: selectedP1,
        p2: selectedP2,
        p1Skin: selectedP1Skin,
        p2Skin: selectedP2Skin,
        p1AssistId: selectedP1Assist ?? undefined,
        p2AssistId: selectedP2Assist ?? undefined,
        p1Loadout,
        p2Loadout,
      });
      sound.awaken();
      showHud();
      game.startMatch({
        p1: selectedP1,
        p2: selectedP2,
        p1Skin: selectedP1Skin,
        p2Skin: selectedP2Skin,
        p1AssistId: selectedP1Assist ?? undefined,
        p2AssistId: selectedP2Assist ?? undefined,
        difficulty: selectedDiff,
        mode: 'online_host',
        p1Loadout,
        p2Loadout,
      });
      return;
    }

    sound.awaken();
    showHud();
    game.startMatch({
      p1: selectedP1,
      p2: selectedP2,
      p1Skin: selectedP1Skin,
      p2Skin: selectedP2Skin,
      p1AssistId: selectedP1Assist ?? undefined,
      p2AssistId: selectedP2Assist ?? undefined,
      p1Loadout,
      p2Loadout,
      difficulty: selectedDiff,
      mode: uiMode === 'training' ? 'training' : 'ai',
    });
  }

  function launchCurrentTowerStage() {
    const tower = towerManager.getCurrentTower();
    const stage = towerManager.getCurrentStage();
    const run = towerManager.getActiveRun();
    if (!tower || !stage || !run) return;

    const modifier = TOWER_MODIFIERS[stage.modifierId] ?? TOWER_MODIFIERS.none;
    const stageCfg = buildStageMatchConfig({
      p1Fighter: selectedP1,
      tower,
      stage,
      modifier,
    });

    towerModeActive = true;
    towerPendingAction = null;
    document.getElementById('towers-panel')?.classList.add('hidden');
    sound.awaken();
    showHud();
    game.startMatch({
      p1: stageCfg.p1,
      p2: stageCfg.p2,
      p1Skin: selectedP1Skin,
      p2Skin: stage.opponentSkin ?? 'default',
      p1Loadout: getSideLoadout('p1'),
      p2Loadout: getFighterLoadout(stageCfg.p2, progression),
      difficulty: stageCfg.difficulty,
      mode: 'ai',
      towerRules: {
        towerId: tower.id,
        stageNumber: stage.stageNumber,
        totalStages: tower.stages.length,
        stageTitle: stage.title,
        modifierLabel: stageCfg.modifierLabel,
        modifierId: stageCfg.modifierId,
        modifierIcon: stageCfg.modifierIcon,
        modifierDescription: stageCfg.modifierDescription,
        roundAnomalyPool: stageCfg.roundAnomalyPool,
        isFinalBoss: stage.isFinalBoss,
        opponentHpMult: stageCfg.hpMultP2,
        opponentDamageMult: stageCfg.damageMultP2,
        stormGainMult: stageCfg.stormGainMult,
        heavyDamageMult: stageCfg.heavyDamageMult,
        guardDamageMult: stageCfg.guardDamageMult,
        arenaRadius: stageCfg.arenaRadius,
        blackFlashFinisher: stageCfg.blackFlashFinisher,
        opponentStartsAwakened: stageCfg.opponentStartsAwakened,
        magnetism: modifier.magnetism,
      },
    });
  }

  function renderTowersPanel() {
    const list = document.getElementById('towers-list');
    if (!list) return;
    const rotation = getTowerRotationState();
    lastTowerRotationWindow = rotation.windowIndex;
    const countdown = document.getElementById('tower-rotation-countdown');
    if (countdown) countdown.textContent = `PRÓXIMA ROTAÇÃO: ${formatRotationCountdown(rotation.nextRotationAt - Date.now())}`;
    list.innerHTML = '';
    const activeRun = towerManager.getActiveRun();
    for (const tower of TIME_TOWERS) {
      const inRotation = rotation.activeTowerIds.includes(tower.id);
      const isRunInProgress = activeRun?.towerId === tower.id && !activeRun.completed;
      const anotherRunInProgress = Boolean(activeRun && !activeRun.completed && !isRunInProgress);
      const available = Boolean(
        isRunInProgress || (!anotherRunInProgress && (tower.permanent || inRotation))
      );
      const unlocked = tower.rewardGearIds.filter((id) => progression.unlockedGearIds.includes(id)).length;
      const skinReward = tower.rewardSkin
        ? ` • Skin ${SKIN_NAMES[tower.rewardSkin]}${isAlternateSkinUnlocked(tower.rewardSkin) ? ' ✓' : ''}`
        : '';
      const boss = tower.stages[tower.stages.length - 1];
      const pool = (tower.modifierPool ?? [...new Set(tower.stages.map((stage) => stage.modifierId))])
        .map((id) => TOWER_MODIFIERS[id])
        .filter((modifier) => modifier !== undefined);
      const modifierBadges = pool
        .slice(0, 3)
        .map((modifier) => `<span class="tower-condition-badge" title="${escapeHtml(modifier.description)}">${modifier.icon}</span>`)
        .join('');
      const modifierDetails = pool
        .map((modifier) => `<div><strong>${modifier.icon} ${escapeHtml(modifier.label)}:</strong> ${escapeHtml(modifier.description)}</div>`)
        .join('');
      const card = document.createElement('div');
      card.className = `tower-card${inRotation ? ' in-rotation' : ''}${tower.permanent ? ' permanent' : ''}${isRunInProgress ? ' run-in-progress' : ''}`;
      card.style.setProperty('--tower-color', tower.themeColor);
      card.innerHTML = `
        <div class="tower-card-heading">
          <div>
            <div class="tower-card-title">${escapeHtml(tower.name)}</div>
            <div class="tower-card-sub">${escapeHtml(tower.subtitle)}</div>
            <div class="tower-rotation-badge">${isRunInProgress ? 'RUN EM ANDAMENTO' : tower.permanent ? 'SEMPRE DISPONÍVEL' : inRotation ? 'EM ROTAÇÃO • +25% XP' : 'FORA DA ROTAÇÃO'}</div>
          </div>
          <div class="tower-condition-icons">${modifierBadges}<button class="tower-info-trigger" type="button" aria-expanded="false" aria-label="Detalhes das condições de ${escapeHtml(tower.name)}">?</button></div>
        </div>
        <div class="tower-condition-details hidden">${modifierDetails}</div>
        <div class="tower-card-meta">
          <span>⚔️ ${tower.stages.length} Andares • Boss: <strong>${boss?.opponentId.toUpperCase() ?? '—'}</strong></span>
          <span>🎁 Recompensa: ${unlocked}/${tower.rewardGearIds.length} peças${skinReward} • +${tower.bonusXpOnClear} XP</span>
        </div>
        <button class="tower-start-btn" type="button" ${available ? '' : 'disabled'}>${isRunInProgress ? 'CONTINUAR ESCALADA' : 'INICIAR ESCALADA'}</button>
      `;
      card.querySelector<HTMLButtonElement>('.tower-info-trigger')?.addEventListener('click', (event) => {
        event.stopPropagation();
        const button = event.currentTarget as HTMLButtonElement;
        const details = card.querySelector('.tower-condition-details');
        const expanded = button.getAttribute('aria-expanded') !== 'true';
        button.setAttribute('aria-expanded', String(expanded));
        details?.classList.toggle('hidden', !expanded);
      });
      card.querySelector('.tower-start-btn')?.addEventListener('click', () => {
        if (isRunInProgress) {
          launchCurrentTowerStage();
          return;
        }
        const currentRotation = getTowerRotationState();
        const rotationActive = currentRotation.activeTowerIds.includes(tower.id);
        const runStillInProgress = towerManager.getActiveRun();
        if (
          runStillInProgress &&
          !runStillInProgress.completed &&
          runStillInProgress.towerId !== tower.id
        ) {
          return;
        }
        if (!tower.permanent && !rotationActive) return;
        towerManager.startRun(
          tower.id,
          rotationActive ? TOWER_ROTATION_XP_MULTIPLIER : 1
        );
        launchCurrentTowerStage();
      });
      list.appendChild(card);
    }
  }

  window.setInterval(() => {
    const rotation = getTowerRotationState();
    const countdown = document.getElementById('tower-rotation-countdown');
    if (countdown) countdown.textContent = `PRÓXIMA ROTAÇÃO: ${formatRotationCountdown(rotation.nextRotationAt - Date.now())}`;
    if (rotation.windowIndex !== lastTowerRotationWindow && activeMenuPanel === 'towers') {
      renderTowersPanel();
    }
    lastTowerRotationWindow = rotation.windowIndex;
  }, 1000);

  document.getElementById('btn-towers-toggle')?.addEventListener('click', () => {
    sound.select();
    if (armoryOpen) setArmoryOpen(false);
    if (activeMenuPanel === 'towers') {
      setFocusPanel(null);
      return;
    }
    renderTowersPanel();
    setFocusPanel('towers');
  });

  document.getElementById('btn-towers-close')?.addEventListener('click', () => {
    setFocusPanel(null);
    document.getElementById('btn-towers-toggle')?.focus({ preventScroll: true });
    sound.select();
  });

  fightBtn.addEventListener('click', () => {
    towerModeActive = false;
    towerPendingAction = null;
    towerManager.clearRun();
    launchMatch();
  });

  rematchBtn.addEventListener('click', () => {
    if (towerModeActive) {
      if (towerPendingAction === 'next') {
        launchCurrentTowerStage();
      } else if (towerPendingAction === 'retry') {
        towerManager.retryCurrentStage();
        launchCurrentTowerStage();
      } else {
        towerModeActive = false;
        towerPendingAction = null;
        towerManager.clearRun();
        game.stopMatch();
        showMenu();
        renderTowersPanel();
        setFocusPanel('towers');
      }
      return;
    }
    if (uiMode === 'online' && net.role === 'guest') {
      if (net.connected) {
        net.send({ type: 'lobby_rematch_request' });
        rematchBtn.textContent = 'PEDIDO ENVIADO ✓';
        rematchBtn.disabled = true;
        sound.select();
      }
      return;
    }
    launchMatch();
  });

  document.getElementById('btn-charselect')?.addEventListener('click', () => {
    sound.select();
    towerModeActive = false;
    towerPendingAction = null;
    towerManager.clearRun();
    game.stopMatch();
    showMenu();
  });

  document.getElementById('btn-menu-small')?.addEventListener('click', () => {
    sound.select();
    towerModeActive = false;
    towerPendingAction = null;
    towerManager.clearRun();
    game.stopMatch();
    showMenu();
  });

  // Initial boot: render live 3D Showcase, Kit Inspector & Progression!
  syncShowcase();
  renderProgressionAndScore();
  renderKitInspector();
  renderAllCards();
  updateLobbyUiState();

  // Auto-join Online Room if opened via ?room=XXXXX invite URL!
  const inviteRoom = params.get('room');
  if (inviteRoom && inviteRoom.trim().length >= 4) {
    activateModeTab('online');
    inputRoomCode.value = inviteRoom.trim().toUpperCase();
    net.joinRoom(inviteRoom);
  }
}

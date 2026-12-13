import './ui/styles/style.css';
import './ui/styles/combatHud.css';
import './ui/styles/shonenTheme.css';
import './ui/styles/multiverse.css';
import './ui/styles/menuNavigation.css';
import './ui/styles/menuPresentation.css';
import './ui/styles/matchMenu.css';
import './ui/styles/universeMap.css';
import './ui/styles/tournamentPresentation.css';
import './ui/styles/localProfile.css';
import { bindLocalProfile, missionRewardText } from './ui/localProfile';
import type { EventSeries } from './engine/tournamentPresentation';
import { ArenaRecording } from './ui/arenaRecording';
import { dailyMissions, readMissionProgress, stageMission, stageMissionKey, type DailyId } from './engine/missions';
import type { BoxId } from './cosmetics/multiverseLoot';
import { Difficulty, FighterId, FighterLoadout, FighterSkin, GearItem, GearSlot, MatchMode, TowerModifierId } from './types';
import { ALTERNATE_SKINS, SKIN_NAMES } from './cosmetics/skins';
import { FIGHTER_CONFIGS, FIGHTER_LIST } from './fighters/configs';
import { BattleGame } from './engine/game';
import { GamepadCombatController } from './engine/gamepad';
import {
  applySettingsToDocument,
  detectHardwareTier,
  GameSettings,
  GraphicsQuality,
  loadSettings,
  onSettingsChanged,
  resetSettings,
  saveSettings,
  TouchControlsMode,
  resolveGraphicsProfile,
} from './engine/settings';
import { TouchControls } from './engine/touchControls';
import { NetManager } from './engine/net';
import { MatchLobby, RETURN_COOLDOWN_MS, type MatchLobbyAction, type MatchLobbyMessage } from './engine/matchLobby';
import {
  addTournamentParticipant,
  assignParticipantSlot,
  createTournamentState,
  formatSeriesHudLabel,
  getParticipantBySlot,
  getSpectators,
  isSideCharacterLocked,
  markTournamentMatchStarted,
  MAX_TOURNAMENT_SPECTATORS,
  recordTournamentGameResult,
  removeTournamentParticipant,
  resetTournamentSeries,
  setParticipantReady,
  setTournamentFormat,
  TournamentFormat,
  TournamentSlot,
  TournamentState,
} from './engine/tournament';
import { sound } from './engine/audio';
import { PreviewPose, PreviewVfx, runModelPreview, runVfxPreview } from './dev/preview';
import { getPortraitUrl } from './ui/portraits';
import { bindMoveGuide } from './ui/moveGuide';
import { bindMenuNavigation, bindMenuPages } from './ui/menuNavigation';
import { bindBadgeTooltips, renderFighterBadge } from './ui/fighterBadge';
import { bindMultiverseRewards } from './ui/multiverseRewards';
import { getAwakeningRule } from './cosmetics/awakeningAppearance';
import { GEAR_SLOT_LABELS, RARITY_LABELS } from './cosmetics/multiverseCatalog';
import { classicPowerName } from './cosmetics/powerCatalog';
import { BOX_IDS, LOOT_TABLES } from './cosmetics/multiverseLoot';
import {
  ACTION_LABELS,
  formatBindLabel,
  GameAction,
  KeybindMap,
  loadKeybinds,
  resetKeybinds,
  saveKeybinds,
} from './engine/keybinds';
import {
  buildStageMatchConfig,
  getTowerCompletionBox,
  getTowerFighterModifier,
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
  isGearCompatible,
  loadProgression,
  onProgressionChanged,
  recordMatchOutcome,
  recordTrainingDrill,
  redeemPromoCode,
  restoreCosmeticPreset,
  sanitizeLoadout,
  saveCosmeticPreset,
  saveProgression,
  transactProgression,
  SessionScoreboard,
} from './engine/progression';

// 4-angle model preview OR VFX Bloom preview route
const params = new URLSearchParams(window.location.search);
const previewModel = params.get('model') as FighterId | null;
const previewVfx = params.get('vfx') as PreviewVfx | null;
const visualStudy = params.get('study');
if (visualStudy && ['gojo-all', 'gojo-v3', 'gojo', 'itadori', 'sukuna', 'simon', 'whitebeard', 'magalhaes'].includes(visualStudy)) {
  void import('./dev/gojoStudyPreview').then(({ runGojoStudyPreview }) => runGojoStudyPreview(visualStudy));
} else if (previewVfx) {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  runVfxPreview(canvas, previewVfx);
} else if (previewModel && previewModel in FIGHTER_CONFIGS) {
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
  type PickSlot = 'local' | 'rival' | 'localAssist' | 'rivalAssist';
  let pickSlot: PickSlot | null = null;
  let aiRivalChosen = false;
  let aiRival: { fighter: FighterId; skin: FighterSkin; assist: FighterId | null } | undefined;
  let uiMode: 'ai' | 'training' | 'online' = 'ai';
  let tournamentState: TournamentState | null = null;
  let localTournamentPeerId = 'host';
  let guestReady = false;
  let armoryOpen = false;
  let activeMenuPanel: 'armory' | 'towers' | 'keybinds' | null = null;
  let titlePanel: 'armory' | 'towers' | null = null;
  let armoryFighter: FighterId = 'gojo';
  let armorySlot: GearSlot = 'head';
  let armoryCategory: 'models' | 'overview' | 'equipment' | 'palettes' | 'powers' = 'overview';
  let inspectedSkin: FighterSkin | undefined;
  let inspectedGear: string | null | undefined;
  let compareEquipped = false;
  let armoryAwaken = false;
  let armoryTransitionTimer: number | undefined;
  let armoryZoom = false;
  let remoteP1Loadout: FighterLoadout | null = null;
  let remoteP2Loadout: FighterLoadout | null = null;

  const armoryToggleBtn = document.getElementById('btn-armory-toggle') as HTMLButtonElement | null;
  const armoryCloseBtn = document.getElementById('btn-armory-close') as HTMLButtonElement | null;
  const armoryUnequipAllBtn = document.getElementById('btn-armory-unequip-all') as HTMLButtonElement | null;
  const armoryPanel = document.getElementById('armory-panel');
  const towersPanel = document.getElementById('towers-panel');
  const keybindsPanel = document.getElementById('keybinds-panel');

  const progression = loadProgression();
  const profileUi = bindLocalProfile(progression, id => {
    const destination: Record<DailyId, string> = { fights: 'ai', wins: 'ai', expedition: 'towers' };
    document.getElementById(`title-btn-${destination[id]}`)?.click();
  });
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
  const p1SkinToggle = document.getElementById('p1-skin-toggle') as HTMLButtonElement | null;
  const p2SkinToggle = document.getElementById('p2-skin-toggle') as HTMLButtonElement | null;
  const rematchBtn = document.getElementById('btn-rematch') as HTMLButtonElement;
  const inMatchDialog = document.querySelector<HTMLDialogElement>('#in-match-menu')!;
  const matchMenuButton = document.querySelector<HTMLButtonElement>('#btn-menu-small')!;
  const matchPropose = document.querySelector<HTMLButtonElement>('#in-match-propose')!;
  const koLeaveRoom = document.querySelector<HTMLButtonElement>('#btn-ko-leave-room')!;
  const networkNotice = document.getElementById('match-network-notice')!;
  const networkText = document.getElementById('match-network-text')!;
  const networkActions = document.getElementById('match-network-actions')!;
  let onlineMatchId: string | undefined;
  let lobbyMatch: MatchLobby | undefined;
  let pendingReturn: { requestId: number; side: 0 | 1 } | undefined;
  let rematchReady: [boolean, boolean] = [false, false];
  let noticeTimeout: number | undefined;
  let cooldownTimeout: number | undefined;
  let leavingOnline = false;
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
    profileUi.render();
    setText('prog-level', `NV. ${info.level}`);
    const rankEl = document.getElementById('prog-rank');
    if (rankEl) {
      rankEl.textContent = info.rankTitle;
      rankEl.style.color = info.rankColor;
    }
    const fillEl = document.getElementById('prog-xp-fill');
    if (fillEl) fillEl.style.width = `${info.pct}%`;
    setText('prog-meta', `${info.currentXp} / ${info.nextLevelXp} XP • 🏆 ${progression.totalWins} Vitórias`);

    setText('title-prog-level', `NV. ${info.level}`);
    const titleRankEl = document.getElementById('title-prog-rank');
    if (titleRankEl) {
      titleRankEl.textContent = info.rankTitle;
      titleRankEl.style.color = info.rankColor;
    }
    const titleFillEl = document.getElementById('title-prog-xp-fill');
    if (titleFillEl) titleFillEl.style.width = `${info.pct}%`;
    setText('title-prog-meta', `${info.currentXp} / ${info.nextLevelXp} XP • ${progression.totalWins} Vitórias`);

    setText('menu-p1-wins', String(tournamentState?.enabled ? tournamentState.p1Wins : sessionScore.p1Wins));
    setText('menu-p2-wins', String(tournamentState?.enabled ? tournamentState.p2Wins : sessionScore.p2Wins));
    setText(
      'hud-score-pill',
      tournamentState?.enabled
        ? formatSeriesHudLabel(tournamentState)
        : `P1 ${sessionScore.p1Wins} — ${sessionScore.p2Wins} P2`
    );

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

  const openMoveGuide = bindMoveGuide(inspectedFighter, () => keybinds);

  const fighterBadges = {
    p1: document.getElementById('p1-badge'),
    p2: document.getElementById('p2-badge'),
  } as const;
  const badgeTooltips = bindBadgeTooltips(
    [fighterBadges.p1, fighterBadges.p2].filter((el): el is HTMLElement => el !== null)
  );

  /** Resumo lateral compacto (arquétipo, barras e chips de técnicas) de P1 e P2. */
  function renderFighterBadges() {
    for (const side of ['p1', 'p2'] as const) {
      const badge = fighterBadges[side];
      if (!badge) continue;
      renderFighterBadge(badge, {
        config: FIGHTER_CONFIGS[side === 'p1' ? selectedP1 : selectedP2],
        awakened: awakenPreview,
        keybinds,
      });
    }
  }

  for (const side of ['p1', 'p2'] as const) {
    fighterBadges[side]?.querySelector<HTMLButtonElement>('[data-fb="kit"]')?.addEventListener('click', () => {
      badgeTooltips.hide();
      const fighterId = side === 'p1' ? selectedP1 : selectedP2;
      inspectedSide = side;
      openMoveGuide(fighterId, awakenPreview);
    });
  }

  function inspectFighter(side: 'p1' | 'p2') {
    inspectedSide = side;
  }

  function showMenu() {
    arenaRecording.stop();
    game.stopMatch();
    closeMatchMenus();
    resetOnlineMatch();
    document.getElementById('title-overlay')?.classList.add('hidden');
    game.setTitleStageMode(false);
    if (armoryOpen) setArmoryOpen(false);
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
    focusSelection();
  }

  let missionResultRecorded = false;

  function showHud() {
    arenaRecording.stop();
    hudEl.classList.remove('broadcast-view');
    document.getElementById('event-record-toggle')!.hidden = true;
    missionResultRecorded = false;
    document.getElementById('tower-stage-mission')!.hidden = true;
    closeMatchMenus();
    badgeTooltips.hide();
    pickSlot = null;
    document.querySelector<HTMLDialogElement>('#match-options[open]')?.close();
    if (armoryOpen) setArmoryOpen(false);
    if (activeMenuPanel) setFocusPanel(null);
    titlePanel = null;
    menuOverlay.classList.add('hidden');
    menuOverlay.classList.remove('active');
    koOverlay.classList.add('hidden');
    rematchNotice.classList.add('hidden');
    hudEl.classList.remove('hidden');
    renderProgressionAndScore();
  }

  async function showKO(winner: string, subtitle: string, winnerSlot: 0 | 1) {
    if (missionResultRecorded) return;
    missionResultRecorded = true;
    arenaRecording.stop();
    const showResult = () => {
      closeMatchMenus();
      pendingReturn = undefined;
      clearNetworkNotice();
      koOverlay.dataset.mode = towerModeActive ? 'tower' : uiMode;
      koOverlay.classList.remove('hidden');
      document.getElementById('btn-event-export')!.hidden = !game.hasEventLog();
      document.getElementById('btn-event-video')!.hidden = !arenaRecording.ready;
      koLeaveRoom.hidden = towerModeActive || uiMode !== 'online' || !net.connected;
      if (!towerModeActive && uiMode === 'online') syncRematchUi();
      else {
        const select = document.querySelector<HTMLButtonElement>('#btn-charselect')!;
        select.disabled = false;
        select.textContent = 'Selecionar lutadores';
      }
      (rematchBtn.disabled ? document.getElementById('btn-charselect') : rematchBtn)?.focus({ preventScroll: true });
      lobbyMatch?.showResult();
    };
    const koSeriesBanner = document.getElementById('ko-series-banner');
    koSeriesBanner?.classList.add('hidden');
    const localTourSlot = getLocalTournamentSlot();
    const activeMode: MatchMode =
      towerModeActive ? 'ai' : uiMode === 'online'
        ? tournamentState?.enabled
          ? localTourSlot === 'spectator'
            ? 'online_spectator'
            : net.role === 'host'
            ? 'online_host'
            : 'online_guest'
          : net.role === 'guest'
            ? 'online_guest'
            : 'online_host'
        : uiMode === 'training'
          ? 'training'
          : 'ai';
    const localSlot: 0 | 1 =
      tournamentState?.enabled && localTourSlot === 'p1'
        ? 0
        : tournamentState?.enabled && localTourSlot === 'p2'
          ? 1
          : activeMode === 'online_guest'
            ? 1
            : 0;

    if (!towerModeActive && uiMode === 'online' && tournamentState?.enabled && net.role === 'host') {
      const winnerSelection =
        winnerSlot === 0
          ? { fighter: selectedP1, skin: selectedP1Skin, assistId: selectedP1Assist }
          : { fighter: selectedP2, skin: selectedP2Skin, assistId: selectedP2Assist };
      tournamentState = recordTournamentGameResult(tournamentState, winnerSlot, winnerSelection);
      broadcastTournamentState();
      updateEventBoardScore(tournamentState);
    }

    const missionWorld = towerModeActive ? towerManager.getCurrentTower() : undefined;
    const missionStage = towerModeActive ? towerManager.getCurrentStage() : undefined;
    const observed = game.getProfileMatch();
    const stageCompleted = game.stageMissionCompleted();
    const opponentKey = tournamentState?.enabled ? getParticipantBySlot(tournamentState, localSlot === 0 ? 'p2' : 'p1')?.id : net.roomCode;
    const initialP1 = observed.selection?.p1 ?? selectedP1;
    const initialP2 = observed.selection?.p2 ?? selectedP2;
    const saveResult = (save: typeof progression) => {
      const outcome = recordMatchOutcome(save, sessionScore, {
        winnerSlot,
        localSlot,
        p1Fighter: initialP1,
        p2Fighter: initialP2,
        mode: activeMode,
        difficulty: observed.selection?.difficulty ?? selectedDiff,
        observations: observed.observations,
        startedAt: observed.startedAt,
        eligible: !subtitle.includes('W.O.'),
        opponentKey,
        deferSave: true,
        missionAttempt: activeMode === 'ai' ? {
          expedition: missionWorld && missionStage ? {
            world: missionWorld.id, stage: missionStage, mission: stageMission(missionStage, FIGHTER_CONFIGS[initialP1]),
            completed: stageCompleted,
          } : undefined,
        } : undefined,
      });
      const advance = missionWorld && winnerSlot === 0 && game.getProfileMatch().observations === observed.observations
        ? towerManager.completeCurrentStage(save, true) : undefined;
      if (activeMode !== 'training' && activeMode !== 'online_spectator') saveProgression(save);
      return { outcome, advance };
    };
    const { outcome, advance } = await transactProgression(progression, saveResult);
    if (game.getProfileMatch().observations !== observed.observations) return;
    const missionSummary = document.getElementById('ko-mission-summary')!;
    const missionLines = outcome.missions?.dailyRewards.map(mission => `Diária concluída · ${mission.label} · ${missionRewardText(mission.reward)}`) ?? [];
    for (const mission of outcome.weeklyRewards) missionLines.push(`Semanal concluída · ${mission.label} · +${mission.xp} XP`);
    for (const reward of outcome.levelRewards) missionLines.push(`Prêmio do nível ${reward.level} · ${reward.label}`);
    if (outcome.missions?.stageBonus) {
      missionLines.push(`Bônus da etapa · ${missionRewardText(outcome.missions.stageBonus.reward)}`);
    } else if (winnerSlot === 0 && missionWorld && missionStage &&
      !progression.missions.stageBonuses[stageMissionKey(missionWorld.id, missionStage)]) {
      missionLines.push('Objetivo bônus pendente. Você pode conquistá-lo em outra expedição.');
    }
    missionSummary.replaceChildren(...missionLines.map(line => {
      const row = document.createElement('p');
      row.textContent = line;
      return row;
    }));
    missionSummary.hidden = !missionLines.length;
    const info = getLevelInfo(progression.xp);

    setText('ko-winner', winner);
    setText('ko-sub', subtitle);
    const streakTxt =
      sessionScore.currentStreak >= 2 ? `  •  🔥 ${sessionScore.currentStreak} SEGUIDAS!` : '';
    setText('ko-score-line', `PLACAR DA SÉRIE: P1 ${sessionScore.p1Wins} — ${sessionScore.p2Wins} P2${streakTxt}`);
    setText(
      'ko-xp-line',
      activeMode === 'online_spectator' || activeMode === 'training' ? '' : outcome.leveledUp
        ? `🎉 SUBIU PARA O NÍVEL ${outcome.newLevel}! (+${outcome.xpGained} XP • ${info.rankTitle})`
        : `+${outcome.xpGained} XP  •  NV. ${info.level} (${info.rankTitle})`
    );

    if (towerModeActive) {
      const tower = missionWorld;
      const stage = missionStage;
      if (winnerSlot === 0) {
        const { nextStage, rewardSummary } = advance ?? {};
        if (nextStage && tower) {
          towerPendingAction = 'next';
          setText('ko-winner', `ETAPA ${stage?.stageNumber ?? 1} CONCLUÍDA!`);
          setText('ko-sub', `Etapa ${nextStage.stageNumber}/${tower.stages.length} — ${nextStage.title}`);
          rematchBtn.textContent = 'Próxima etapa';
          rematchBtn.disabled = false;
        } else if (rewardSummary?.towerCompleted && tower) {
          towerPendingAction = 'done';
          setText('ko-winner', `🏆 ${tower.name} CONQUISTADA!`);
          const unlockedCount = rewardSummary.newlyUnlockedGearIds.length;
          const rewards = rewardSummary.bonusXpEarned ? [`+${rewardSummary.bonusXpEarned} XP bônus`] : [];
          rewards.push(`1 ${LOOT_TABLES[rewardSummary.box].name} no Armário`);
          if (rewardSummary.newlyUnlockedSkin) {
            rewards.push(`Skin ${SKIN_NAMES[rewardSummary.newlyUnlockedSkin]} liberada na seleção de lutadores`);
          }
          if (unlockedCount > 0) rewards.push(`${unlockedCount} peças exclusivas liberadas no Armário`);
          setText('ko-sub', rewards.join(' • '));
          rematchBtn.textContent = 'Voltar ao Multiverso';
          rematchBtn.disabled = false;
        }
      } else {
        towerPendingAction = 'retry';
        setText('ko-winner', 'DERROTA NA EXPEDIÇÃO!');
        setText('ko-sub', `${stage?.title ?? 'Etapa atual'} — tente novamente!`);
        rematchBtn.textContent = 'Repetir etapa';
        rematchBtn.disabled = false;
      }
      rematchNotice.classList.add('hidden');
      renderProgressionAndScore();
      showResult();
      return;
    }

    if (uiMode === 'online' && tournamentState?.enabled) {
      const seriesOver = tournamentState.seriesWinnerSlot !== null;
      const formatTag = tournamentState.format.toUpperCase();
      setText('ko-score-line', `PLACAR DO TORNEIO: ${formatSeriesHudLabel(tournamentState)}`);
      if (seriesOver && koSeriesBanner) {
        const winnerSide = tournamentState.seriesWinnerSlot === 0 ? 'P1' : 'P2';
        koSeriesBanner.textContent = `VITÓRIA DA SÉRIE (${formatTag}) • ${winnerSide} CAMPEÃO`;
        koSeriesBanner.classList.remove('hidden');
      }
      if (net.role === 'host') {
        rematchBtn.textContent = seriesOver
          ? 'RESETAR SÉRIE E VOLTAR AO LOBBY'
          : `PRÓXIMA LUTA (LUTA ${tournamentState.gameNumber})`;
        rematchBtn.disabled = false;
      } else {
        rematchBtn.textContent = seriesOver ? 'AGUARDANDO ANFITRIÃO' : 'AGUARDANDO PRÓXIMA LUTA';
        rematchBtn.disabled = true;
      }
      rematchNotice.classList.add('hidden');
      renderProgressionAndScore();
      renderTournamentLobby();
      showResult();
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
    showResult();
  }

  const arenaRecording = new ArenaRecording(canvas, () => {
    const toggle = document.getElementById('event-record-toggle')!;
    toggle.textContent = arenaRecording.recording ? 'Parar gravação' : 'Gravar arena';
    toggle.setAttribute('aria-pressed', String(arenaRecording.recording));
    document.getElementById('btn-event-video')!.hidden = !arenaRecording.ready;
  });
  const game = new BattleGame(canvas, showKO, openMatchMenu, net);
  game.onTrainingDrill = (fighter, drill) => {
    void transactProgression(progression, save => recordTrainingDrill(save, fighter, drill)).then(() => profileUi.render()).catch(() => {
      setText('lab-combo-status', 'O desafio foi concluído. O navegador não conseguiu salvar o progresso.');
    });
  };
  let gameSettings = loadSettings();
  applySettingsToDocument(gameSettings);
  game.applySettings(gameSettings);
  const touchControls = new TouchControls(game, gameSettings);
  const gamepadCombat = new GamepadCombatController(game);
  game.onTouchReset = () => {
    touchControls.reset();
    gamepadCombat.reset();
  };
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
    renderFighterBadges();
  }

  function renderKeybindsPanel() {
    const listEl = document.getElementById('keybinds-list');
    if (!listEl) return;
    const selected = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.binding : undefined;
    listEl.replaceChildren();

    (Object.keys(ACTION_LABELS) as GameAction[]).forEach((action) => {
      const row = document.createElement('div');
      row.className = 'keybind-row';
      const label = document.createElement('span');
      label.textContent = ACTION_LABELS[action];
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.binding = action;
      const isListening = listeningAction === action;
      button.className = `keybind-btn ${isListening ? 'listening' : ''}`;
      button.textContent = isListening ? 'PRESSIONE UMA TECLA...' : formatBindLabel(keybinds[action]);
      button.setAttribute('aria-label', `${ACTION_LABELS[action]} · ${button.textContent}`);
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
    if (selected) listEl.querySelector<HTMLElement>(`[data-binding="${selected}"]`)?.focus({ preventScroll: true });
  }

  function renderQuickControlsReference() {
    const grid = document.getElementById('lobby-quick-controls-grid');
    if (!grid) return;
    const moveKeys = `${formatBindLabel(keybinds.moveUp)}/${formatBindLabel(keybinds.moveLeft)}/${formatBindLabel(keybinds.moveDown)}/${formatBindLabel(keybinds.moveRight)}`;
    const items: [string, string][] = [
      ['MOVER', moveKeys],
      ['DASH / ESQUIVA', formatBindLabel(keybinds.dash)],
      ['GUARDA / PARRY', formatBindLabel(keybinds.block)],
      ['ATAQUE M1', formatBindLabel(keybinds.attack)],
      ['AGARRÃO', formatBindLabel(keybinds.grab)],
      ['SKILL 1', formatBindLabel(keybinds.skill1)],
      ['SKILL 2', formatBindLabel(keybinds.skill2)],
      ['SKILL 3', formatBindLabel(keybinds.skill3)],
      ['SKILL 4', formatBindLabel(keybinds.skill4)],
      ['ASSIST / BREAKER', formatBindLabel(keybinds.assist)],
      ['AWAKENING', formatBindLabel(keybinds.awaken)],
      ['ULTIMATE', formatBindLabel(keybinds.ultimate)],
    ];
    grid.replaceChildren(
      ...items.map(([label, keyText]) => {
        const cell = document.createElement('div');
        cell.className = 'qc-item';
        const l = document.createElement('span');
        l.className = 'qc-label';
        l.textContent = label;
        const k = document.createElement('span');
        k.className = 'qc-key';
        k.textContent = keyText;
        cell.append(l, k);
        return cell;
      })
    );
  }

  function applyKeybinds(next: KeybindMap) {
    keybinds = next;
    saveKeybinds(keybinds);
    game.setKeybinds(keybinds);
    syncKeybindLabels();
    renderQuickControlsReference();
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
  renderQuickControlsReference();

  document.getElementById('btn-quick-controls-toggle')?.addEventListener('click', (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    const body = document.getElementById('lobby-quick-controls-body');
    if (!body) return;
    const expanded = body.classList.toggle('hidden') === false;
    btn.setAttribute('aria-expanded', String(expanded));
    if (expanded) renderQuickControlsReference();
    sound.select();
  });

  window.addEventListener(
    'keydown',
    (e) => {
      if (!listeningAction) return;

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
      if (target instanceof Element && target.closest('#settings-bindings button, #btn-settings-close, .keybinds-panel button')) return;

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
    const localSide = armorySide();
    const previewingModel = armoryOpen && armoryCategory === 'models' && !compareEquipped;
    const skinPreview = previewingModel ? inspectedSkin : undefined;
    const preview = armoryOpen && !compareEquipped && inspectedGear !== undefined
      ? { ...getSideLoadout(localSide), [armorySlot]: inspectedGear }
      : null;
    if (preview && armorySlot === 'palette') delete preview.inheritedPalettes;
    const localPreview = skinPreview ? getFighterLoadout(armoryFighter, progression) : preview;
    const p1Loadout = localSide === 'p1' && localPreview ? localPreview : getSideLoadout('p1');
    const p2Loadout = localSide === 'p2' && localPreview ? localPreview : getSideLoadout('p2');
    const detail = armoryOpen && armoryCategory === 'equipment' && armoryFighter === 'itadori'
      ? armorySlot === 'weapon' ? 'hands' : armorySlot === 'head' || armorySlot === 'hair' ? 'face' : undefined
      : undefined;
    const equipmentPreview = armoryOpen && armoryCategory === 'equipment';
    game.setArmoryPreview(armoryOpen && armoryZoom, equipmentPreview && armorySlot === 'mount',
      equipmentPreview && armorySlot === 'steelBall', detail);

    game.setMenuShowcase(
      selectedP1,
      selectedP2,
      armoryOpen ? armoryAwaken : awakenPreview,
      localSide === 'p1' && skinPreview ? skinPreview : selectedP1Skin,
      localSide === 'p2' && skinPreview ? skinPreview : selectedP2Skin,
      p1Loadout,
      p2Loadout
    );
  }

  function armorySide() {
    return uiMode === 'online' && net.role === 'guest' ? 'p2' : 'p1';
  }

  function currentArmorySkin() {
    return armorySide() === 'p1' ? selectedP1Skin : selectedP2Skin;
  }

  function setFocusPanel(panel: 'armory' | 'towers' | 'keybinds' | null) {
    if (panel !== null) badgeTooltips.hide();
    activeMenuPanel = panel;
    menuOverlay.classList.toggle('panel-focus', panel !== null);
    menuOverlay.dataset.panel = panel ?? '';
    for (const element of menuOverlay.querySelectorAll<HTMLElement>('.menu-top-bar, .menu-choice-header, #menu-choices, #online-panel')) {
      element.inert = panel !== null;
    }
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
    const isRemoteSide =
      uiMode === 'online' &&
      ((net.role === 'host' && side === 'p2') || (net.role === 'guest' && side === 'p1'));
    return sanitizeLoadout(fighterId, isRemoteSide ? remoteLoadout ?? undefined
      : getFighterLoadout(fighterId, progression), skin);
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

    if (p1SideSlot) p1SideSlot.textContent = uiMode === 'online' && net.role === 'guest' ? 'HOST' : 'P1';
    if (p2SideSlot) p2SideSlot.textContent = uiMode === 'online' ? 'P2' : uiMode === 'training' ? 'TREINO' : 'BOT';
    if (p1SideName) p1SideName.textContent = p1Config.name;
    if (p2SideName) p2SideName.textContent = p2Config.name;
    if (p1SideMeta) p1SideMeta.textContent = `${p1Label} • ${skinName(selectedP1Skin)}`;
    if (p2SideMeta) p2SideMeta.textContent = `${p2Label} • ${skinName(selectedP2Skin)}`;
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
        ? 'VISUAL: —'
        : unlocked || remoteSkinVisible
          ? `VISUAL: ${skinName(skin)}${skin === alternate ? ' ✓' : ''}`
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
            : `IA • ${p2Config.name}`;
    }

    if (uiMode === 'online') {
      p1ReadyPill.textContent = net.connected ? 'HOST • PRONTO ✓' : 'HOST • AGUARDANDO';
      p2ReadyPill.textContent = guestReady ? 'CONVIDADO • PRONTO ✓' : 'CONVIDADO • ESCOLHENDO...';
      p1ReadyPill.classList.toggle('ready', net.connected);
      p2ReadyPill.classList.toggle('ready', guestReady);
    }
  }

  function getLocalTournamentSlot(): TournamentSlot | null {
    if (!tournamentState?.enabled) return null;
    const myId = net.role === 'host' ? 'host' : localTournamentPeerId;
    return tournamentState.participants.find((p) => p.id === myId)?.slot ?? null;
  }

  function isSideLockedForLocal(side: 'p1' | 'p2'): boolean {
    if (uiMode !== 'online') return false;
    if (tournamentState?.enabled) {
      const mySlot = getLocalTournamentSlot();
      if (mySlot !== side) return true;
      return isSideCharacterLocked(tournamentState, side);
    }
    return (net.role === 'guest' && side === 'p1') || (net.role === 'host' && side === 'p2');
  }

  function broadcastTournamentState() {
    if (!tournamentState?.enabled || net.role !== 'host') return;
    for (const p of tournamentState.participants) {
      if (!p.isHost) {
        net.setPeerSlot(p.id, p.slot);
        net.sendToPeer(p.id, {
          type: 'tournament_state',
          state: tournamentState,
          yourId: p.id,
          p1: selectedP1,
          p2: selectedP2,
          p1Skin: selectedP1Skin,
          p2Skin: selectedP2Skin,
          p1AssistId: selectedP1Assist ?? undefined,
          p2AssistId: selectedP2Assist ?? undefined,
        });
      }
    }
  }

  function renderTournamentLobby() {
    const bar = document.getElementById('tournament-lobby-bar');
    const p1LockBadge = document.getElementById('p1-lock-badge');
    const p2LockBadge = document.getElementById('p2-lock-badge');
    const active = uiMode === 'online' && Boolean(tournamentState?.enabled);
    bar?.classList.toggle('hidden', !active);
    p1LockBadge?.classList.toggle('hidden', !active || !isSideCharacterLocked(tournamentState, 'p1'));
    p2LockBadge?.classList.toggle('hidden', !active || !isSideCharacterLocked(tournamentState, 'p2'));
    if (!active || !tournamentState) return;

    const state = tournamentState;
    const isHost = net.role === 'host';
    const canManageSlots = isHost && !state.inMatch;

    const ft2Btn = document.getElementById('btn-format-ft2') as HTMLButtonElement | null;
    const ft3Btn = document.getElementById('btn-format-ft3') as HTMLButtonElement | null;
    if (ft2Btn) {
      ft2Btn.classList.toggle('active', state.format === 'ft2');
      ft2Btn.disabled = !canManageSlots;
    }
    if (ft3Btn) {
      ft3Btn.classList.toggle('active', state.format === 'ft3');
      ft3Btn.disabled = !canManageSlots;
    }

    const resetBtn = document.getElementById('btn-tournament-reset') as HTMLButtonElement | null;
    if (resetBtn) {
      resetBtn.classList.toggle('hidden', !isHost);
      resetBtn.disabled = state.inMatch;
    }

    const pill = document.getElementById('tournament-series-pill');
    if (pill) {
      pill.textContent =
        state.seriesWinnerSlot !== null
          ? `${formatSeriesHudLabel(state)} • SÉRIE ENCERRADA`
          : `${formatSeriesHudLabel(state)} • LUTA ${state.gameNumber}`;
    }

    const grid = document.getElementById('tournament-slots-grid');
    if (!grid) return;

    const createSlotCol = (
      title: string,
      slotClass: string,
      peers: TournamentState['participants'],
      emptyLabel: string
    ) => {
      const col = document.createElement('div');
      col.className = `tournament-slot-col ${slotClass}`;
      const head = document.createElement('div');
      head.className = 'tournament-slot-title';
      head.textContent = title;
      col.appendChild(head);

      if (peers.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'tournament-slot-empty';
        empty.textContent = emptyLabel;
        col.appendChild(empty);
        return col;
      }

      for (const peer of peers) {
        const row = document.createElement('div');
        row.className = 'tournament-peer-row';
        const isMe = (isHost && peer.isHost) || (!isHost && peer.id === localTournamentPeerId);
        const nameSpan = document.createElement('span');
        nameSpan.className = 'tournament-peer-name';
        nameSpan.textContent = `${peer.name}${isMe ? ' (VOCÊ)' : ''}${peer.slot !== 'spectator' && peer.ready ? ' • PRONTO' : ''}`;
        row.appendChild(nameSpan);

        if (canManageSlots) {
          const actions = document.createElement('div');
          actions.className = 'tournament-peer-actions';
          const targets: { slot: TournamentSlot; label: string }[] = [
            { slot: 'p1', label: 'P1' },
            { slot: 'p2', label: 'P2' },
            { slot: 'spectator', label: 'ESPEC.' },
          ];
          for (const target of targets) {
            if (peer.slot === target.slot) continue;
            const moveBtn = document.createElement('button');
            moveBtn.type = 'button';
            moveBtn.className = 'tournament-move-btn';
            moveBtn.textContent = target.label;
            moveBtn.addEventListener('click', () => {
              if (!tournamentState) return;
              tournamentState = assignParticipantSlot(tournamentState, peer.id, target.slot);
              sound.select();
              broadcastTournamentState();
              renderAllCards();
              updateLobbyUiState();
            });
            actions.appendChild(moveBtn);
          }
          row.appendChild(actions);
        }
        col.appendChild(row);
      }
      return col;
    };

    const p1Peer = getParticipantBySlot(state, 'p1');
    const p2Peer = getParticipantBySlot(state, 'p2');
    const spectators = getSpectators(state);

    grid.replaceChildren(
      createSlotCol('LUTADOR P1', 'slot-p1', p1Peer ? [p1Peer] : [], 'Slot P1 livre'),
      createSlotCol('LUTADOR P2', 'slot-p2', p2Peer ? [p2Peer] : [], 'Aguardando P2...'),
      createSlotCol(
        `ESPECTADORES (${spectators.length}/${MAX_TOURNAMENT_SPECTATORS})`,
        'slot-spectator',
        spectators,
        'Nenhum espectador'
      )
    );
  }

  function sendLocalLobbySelection() {
    if (uiMode === 'online' && net.role !== 'none') {
      if (tournamentState?.enabled) {
        const mySlot = getLocalTournamentSlot();
        if (mySlot === 'spectator' || mySlot === null) {
          renderStageStatus();
          return;
        }
        if (net.role === 'host') {
          broadcastTournamentState();
          renderStageStatus();
          return;
        }
        if (net.connected) {
          const fighter = mySlot === 'p1' ? selectedP1 : selectedP2;
          const skin = mySlot === 'p1' ? selectedP1Skin : selectedP2Skin;
          const assistId = mySlot === 'p1' ? selectedP1Assist : selectedP2Assist;
          net.send({
            type: 'lobby_select',
            side: mySlot,
            fighter,
            skin,
            assistId: assistId ?? undefined,
            loadout: getSideLoadout(mySlot),
          });
        }
      } else if (net.connected) {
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
    }
    renderStageStatus();
  }

  function setArmoryOpen(open: boolean) {
    window.clearTimeout(armoryTransitionTimer);
    armoryOpen = open;
    inspectedGear = undefined;
    inspectedSkin = undefined;
    compareEquipped = false;
    armoryAwaken = false;
    armoryZoom = false;
    if (!open) document.querySelector<HTMLDialogElement>('#mv-rewards[open]')?.close();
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
      dragHint.textContent = 'Arraste para girar o modelo';
      document.getElementById('menu-overlay')?.appendChild(dragHint);
    }
    dragHint?.classList.toggle('hidden', !open);

    if (open) {
      const currentSelected = uiMode === 'online' && net.role === 'guest' ? selectedP2 : selectedP1;
      armoryFighter = currentSelected;
      armorySlot = 'head';
      armoryCategory = 'overview';
      armorySearch.value = '';
      armorySearch.hidden = true;
      document.getElementById('mv-search-toggle')!.setAttribute('aria-expanded', 'false');
      presetChoice = progression.multiverse.activePreset[currentSelected] ?? 0;
      presetName.value = progression.multiverse.presets[currentSelected]?.[presetChoice]?.name ?? '';
      inspectedSide = uiMode === 'online' && net.role === 'guest' ? 'p2' : 'p1';
      game.setArmoryFocus(armoryFighter, armorySide());
      syncShowcase();
      renderFighterBadges();
      renderArmory();
      sendLocalLobbySelection();
    } else {
      game.setArmoryFocus(null);
      syncShowcase();
      renderAllCards();
    }
  }

  const armorySearch = document.querySelector<HTMLInputElement>('#mv-search')!;
  const catalogModeButton = document.querySelector<HTMLButtonElement>('#mv-catalog-mode')!;
  const armoryAreas = {
    head: { title: 'Cabeça', slots: ['hair', 'head'] },
    body: { title: 'Traje', slots: ['torso', 'body'] },
    gear: { title: 'Equipamento', slots: ['weapon', 'steelBall', 'mount'] },
    style: { title: 'Estilo', slots: ['palette', 'powerStyle', 'power'] },
  } satisfies Record<string, { title: string; slots: GearSlot[] }>;
  type ArmoryArea = keyof typeof armoryAreas;
  const areaButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-armory-area]'));
  const armoryParts = document.getElementById('mv-slots')!;
  const gearLabels: Record<FighterId, string> = {
    gojo: 'Braçadeiras', whitebeard: 'Bisentos', simon: 'Brocas',
    itadori: 'Punhos', gyro: 'Braceletes', sasuke: 'Espadas',
  };
  const partLabel = (slot: GearSlot) => {
    if (slot === 'head') return 'Acessórios';
    if (slot === 'palette') return 'Cores';
    if (slot === 'weapon') return gearLabels[armoryFighter];
    return GEAR_SLOT_LABELS[slot];
  };
  const slotCategory = (slot: GearSlot) =>
    slot === 'palette' ? 'palettes' : slot === 'power' || slot === 'powerStyle' ? 'powers' : 'equipment';
  const areaForSlot = (slot: GearSlot) =>
    (Object.keys(armoryAreas) as ArmoryArea[]).find(area => (armoryAreas[area].slots as GearSlot[]).includes(slot))!;
  const availableArmoryGear = () => {
    const skin = currentArmorySkin();
    return GEAR_CATALOG.filter(item => isGearCompatible(item, armoryFighter, skin)
      && (skin === 'default' || item.slot === 'palette' || item.slot === 'powerStyle'));
  };
  const slotsForArea = (area: ArmoryArea, items: GearItem[]): GearSlot[] =>
    (armoryAreas[area].slots as readonly GearSlot[]).filter(slot => items.some(item => item.slot === slot));
  const searchKey = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim();
  const presetSelect = document.querySelector<HTMLSelectElement>('#mv-presets')!;
  const presetName = document.querySelector<HTMLInputElement>('#mv-preset-name')!;
  let presetChoice = 0;

  function armoryButton(label: string, action: () => void, className = '') {
    const button = document.createElement('button');
    button.className = className;
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', action);
    return button;
  }

  function chooseArmoryFighter(fighter: FighterId, forceProcedural = false) {
    const keepSkin = armoryFighter === fighter && !forceProcedural;
    armoryFighter = fighter;
    inspectedGear = undefined;
    inspectedSkin = undefined;
    compareEquipped = false;
    if (armorySide() === 'p1') {
      selectedP1 = fighter;
      if (!keepSkin) selectedP1Skin = 'default';
    } else {
      selectedP2 = fighter;
      if (!keepSkin) selectedP2Skin = 'default';
    }
    if (armoryCategory === 'models' && !ALTERNATE_SKINS[fighter]) armoryCategory = 'overview';
    if (armoryCategory !== 'models' && armoryCategory !== 'overview') {
      const parts = slotsForArea(areaForSlot(armorySlot), availableArmoryGear());
      if (!parts.includes(armorySlot)) {
        if (parts[0]) {
          armorySlot = parts[0];
          armoryCategory = slotCategory(armorySlot);
        } else armoryCategory = 'overview';
      }
    }
    presetChoice = progression.multiverse.activePreset[fighter] ?? 0;
    presetName.value = progression.multiverse.presets[fighter]?.[presetChoice]?.name ?? '';
    game.setArmoryFocus(fighter, armorySide());
  }

  function updateArmoryAppearance(broadcast = false) {
    window.clearTimeout(armoryTransitionTimer);
    syncShowcase();
    renderFighterBadges();
    renderArmory();
    if (broadcast) sendLocalLobbySelection();
  }

  function applyArmorySkin(skin: FighterSkin) {
    if (armorySide() === 'p1') selectedP1Skin = skin;
    else selectedP2Skin = skin;
    inspectedSkin = undefined;
    inspectedGear = undefined;
    compareEquipped = false;
  }


  const signaturePalettes: Record<FighterId, readonly string[]> = {
    gojo: ['celestial', 'inverse', 'abyss'], whitebeard: ['imperial', 'bloodmoon', 'ocean'],
    simon: ['emerald', 'arcade', 'sunset'], itadori: ['crimson', 'bloodmoon', 'obsidian'],
    gyro: ['forest', 'desert', 'emerald'], sasuke: ['obsidian', 'abyss', 'crimson'],
  };

  function renderArmory() {
    if (!armoryOpen || !armoryPanel) return;
    const editing = armoryCategory !== 'models';
    const overview = armoryCategory === 'overview';
    const compatible = availableArmoryGear();
    const area = areaForSlot(armorySlot);
    const parts = slotsForArea(area, compatible);
    if (editing && !overview && !parts.includes(armorySlot)) {
      if (parts[0]) {
        armorySlot = parts[0];
        armoryCategory = slotCategory(armorySlot);
      } else armoryCategory = 'overview';
    }
    const browsing = editing && armoryCategory !== 'overview';
    armoryPanel.dataset.category = armoryCategory;
    const cfg = FIGHTER_CONFIGS[armoryFighter];
    const skin = currentArmorySkin();
    const loadout = getSideLoadout(armorySide());
    const items = document.getElementById('armory-items')!;
    const details = document.getElementById('mv-detail')!;
    const inspectText = document.getElementById('mv-inspection')!;
    const equip = document.querySelector<HTMLButtonElement>('#mv-equip-selection')!;
    const owns = (id: string) => isGearUnlocked(id, progression);
    const query = editing ? searchKey(armorySearch.value) : '';
    const matches = (label: string) => searchKey(label).includes(query);

    setText('armory-fighter-title', cfg.name);
    const tabs = document.getElementById('armory-fighter-tabs')!;
    tabs.replaceChildren(...FIGHTER_LIST.map(fighter => {
      const selected = fighter.id === armoryFighter;
      const tab = armoryButton(fighter.name, () => {
        if (selected) return;
        sound.select();
        resetArmorySearch();
        chooseArmoryFighter(fighter.id);
        updateArmoryAppearance(true);
        tabs.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true });
      }, 'armory-ftab');
      tab.setAttribute('aria-pressed', String(selected));
      return tab;
    }));

    catalogModeButton.hidden = !ALTERNATE_SKINS[armoryFighter] || armoryCategory !== 'overview';
    document.getElementById('mv-edit-tabs')!.hidden = armoryCategory !== 'overview';
    document.getElementById('mv-edit-controls')!.hidden = !browsing;
    document.getElementById('mv-saved-looks')!.hidden = armoryCategory !== 'overview';
    if (armoryCloseBtn) {
      armoryCloseBtn.setAttribute('aria-label', armoryCategory === 'overview' ? 'Voltar do Armário' : 'Voltar às áreas');
    }
    for (const button of areaButtons) {
      const available = slotsForArea(button.dataset.armoryArea as ArmoryArea, compatible);
      button.hidden = !available.length;
      button.querySelector('small')!.textContent = available.map(partLabel).join(' · ');
    }
    setText('mv-area-title', armoryAreas[area].title);
    if (browsing) {
      const previousSlot = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.armorySlot : undefined;
      armoryParts.replaceChildren(...parts.map(slot => {
        const button = armoryButton(partLabel(slot), () => openArmorySlot(slot));
        button.dataset.armorySlot = slot;
        button.setAttribute('aria-pressed', String(slot === armorySlot));
        return button;
      }));
      if (previousSlot) armoryParts.querySelector<HTMLButtonElement>(`[data-armory-slot="${previousSlot}"]`)?.focus({ preventScroll: true });
    }
    for (const [id, pressed] of [['mv-base', !armoryAwaken], ['mv-awaken', armoryAwaken], ['mv-zoom', armoryZoom], ['mv-compare', compareEquipped]] as const) {
      document.getElementById(id)!.setAttribute('aria-pressed', String(pressed));
    }
    document.querySelector<HTMLButtonElement>('#mv-compare')!.disabled =
      inspectedGear === undefined && inspectedSkin === undefined;

    const active = progression.multiverse.activePreset[armoryFighter];
    const presets = progression.multiverse.presets[armoryFighter];
    presetSelect.replaceChildren(...[0, 1, 2].map(i => new Option(
      (presets?.[i]?.name ?? 'Visual ' + (i + 1)) + (i === active ? ' · ativo' : ''), String(i),
    )));
    presetSelect.value = String(presetChoice);
    document.querySelector<HTMLButtonElement>('#mv-preset-restore')!.disabled = !presets?.[presetChoice];
    const boxCount = BOX_IDS.reduce((sum, id) => sum + (progression.multiverse.boxes[id] ?? 0), 0);
    setText('mv-boxes', boxCount || progression.multiverse.receipt ? 'Abrir caixas' : 'Caixas');

    const powerDemo = document.getElementById('mv-power-demo')!;
    powerDemo.hidden = armoryCategory !== 'powers' || armorySlot !== 'powerStyle'
      || !compatible.some(item => item.slot === 'powerStyle');
    const note = document.getElementById('mv-skin-note')!;
    note.hidden = armoryCategory !== 'overview' || skin === 'default';
    details.hidden = true;
    equip.hidden = true;
    equip.onclick = null;
    inspectText.textContent = '';
    items.replaceChildren();
    items.hidden = armoryCategory === 'overview';
    if (items.hidden) return;

    function inspect(description: string, equipAction?: () => void, label = 'Equipar') {
      details.hidden = false;
      inspectText.textContent = description;
      equip.hidden = !equipAction;
      equip.textContent = label;
      equip.onclick = equipAction ?? null;
    }

    function card(name: string, state: string, focused: boolean, action: () => void, visual?: HTMLImageElement | HTMLElement) {
      const button = armoryButton('', action, 'gear-item-card mv-cosmetic-card');
      button.setAttribute('aria-pressed', String(focused));
      if (visual) button.append(visual);
      const info = document.createElement('span');
      info.className = 'gear-info';
      const label = document.createElement('span');
      label.className = 'gear-name';
      label.textContent = name;
      const status = document.createElement('span');
      status.className = 'gear-meta';
      status.textContent = state;
      info.append(label, status);
      button.append(info);
      items.append(button);
    }

    function thumbnail(key: string) {
      const picture = new Image();
      picture.className = 'mv-costume-thumb';
      picture.alt = '';
      picture.src = import.meta.env.BASE_URL + 'cosmetics/trajes/' + key + '.webp';
      return picture;
    }

    if (!editing) {
      const alternate = ALTERNATE_SKINS[armoryFighter];
      const choices: FighterSkin[] = alternate ? ['default', alternate] : ['default'];
      for (const choice of choices) {
        const unlocked = choice === 'default' || isAlternateSkinUnlocked(choice);
        const selected = choice === skin;
        const focused = choice === inspectedSkin;
        card(SKIN_NAMES[choice], selected ? 'Equipado' : unlocked ? 'Disponível' : 'Bloqueado', focused, () => {
          inspectedSkin = choice;
          inspectedGear = undefined;
          compareEquipped = false;
          updateArmoryAppearance();
          items.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true });
        }, thumbnail(choice === 'default' ? armoryFighter + '_default' : choice));
        if (focused) inspect('Prévia de ' + SKIN_NAMES[choice] + (choice === 'gojo_glb' ? ' · recompensa do Circuito VALORANT.'
          : choice === 'magalhaes' ? ' · resgate com o código MAGAL.' : ' · visual base do lutador.'),
          unlocked && !selected ? () => {
            applyArmorySkin(choice);
            updateArmoryAppearance(true);
          } : undefined);
      }
      return;
    }

    const list = compatible.filter(item => item.slot === armorySlot && matches(item.name));
    if (armoryCategory === 'palettes') {
      const priority = signaturePalettes[armoryFighter].map(key => 'mv_palette_' + key);
      const rank = (id: string) => priority.includes(id) ? priority.indexOf(id) : priority.length;
      list.sort((a, b) => rank(a.id) - rank(b.id));
    }

    function showItem(item?: GearItem) {
      const id = item?.id ?? null;
      const name = item?.name ?? (armorySlot === 'palette' ? 'Cores originais' : armorySlot === 'powerStyle'
        ? classicPowerName(armoryFighter) : 'Original');
      if (!matches(name)) return;
      const selected = (loadout[armorySlot] ?? null) === id && (armorySlot !== 'palette' || !loadout.inheritedPalettes?.length);
      const unlocked = !item || owns(item.id);
      const focused = inspectedGear === id;
      let swatch: HTMLElement | undefined;
      if (item && armorySlot === 'palette') {
        swatch = document.createElement('span');
        swatch.className = 'gear-swatch';
        const colors = [item.colorHex, item.secondaryHex, item.accentHex]
          .filter((color): color is number => color !== undefined).map(hexToCss);
        swatch.style.background = 'linear-gradient(128deg, ' + [...colors, colors.at(-1)].join(', ') + ')';
      }
      card(name, selected ? 'Equipado' : unlocked ? 'Disponível' : 'Bloqueado', focused, () => {
        inspectedGear = id;
        compareEquipped = false;
        updateArmoryAppearance();
        document.querySelector<HTMLButtonElement>('#armory-items [aria-pressed=true]')?.focus({ preventScroll: true });
      }, swatch);
      if (focused) {
        const adaptation = item?.meshId && getAwakeningRule(armoryFighter, item.slot, item.id);
        const setLabel = item?.setName && armoryCategory === 'equipment' ? `Conjunto ${item.setName}` : '';
        const description = item ? [item.name, setLabel, RARITY_LABELS[item.rarity], item.description, adaptation ? adaptation.description : '']
          .filter(Boolean).join(' · ') : 'Aparência original do lutador.';
        inspect(compareEquipped ? 'Comparando com o visual equipado.' : description, unlocked && !selected ? () => {
          if (!equipGear(armoryFighter, armorySlot, id, progression)) return;
          sound.select();
          inspectedGear = undefined;
          compareEquipped = false;
          updateArmoryAppearance(true);
        } : undefined);
      }
    }

    showItem();
    list.forEach(showItem);
    if (!items.childElementCount) items.textContent = 'Nenhum item encontrado.';
  }

  document.getElementById('mv-power-demo')!.addEventListener('click', () => game.playArmoryPowerPreview());
  function resetArmorySearch() {
    armorySearch.value = '';
    armorySearch.hidden = true;
    document.getElementById('mv-search-toggle')!.setAttribute('aria-expanded', 'false');
  }

  function changeArmoryPage(category: typeof armoryCategory) {
    armoryCategory = category;
    resetArmorySearch();
    applyArmorySkin(currentArmorySkin());
    updateArmoryAppearance();
    armoryPanel?.scrollTo(0, 0);
  }

  function openArmorySlot(slot: GearSlot) {
    armorySlot = slot;
    changeArmoryPage(slotCategory(slot));
    armoryParts.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true });
  }

  function backInArmory() {
    if (armoryCategory === 'overview') return false;
    if (armoryCategory === 'models') {
      changeArmoryPage('overview');
      catalogModeButton.focus({ preventScroll: true });
    } else {
      const area = areaForSlot(armorySlot);
      changeArmoryPage('overview');
      areaButtons.find(button => button.dataset.armoryArea === area)?.focus({ preventScroll: true });
    }
    return true;
  }

  catalogModeButton.addEventListener('click', () => {
    changeArmoryPage('models');
    document.querySelector<HTMLButtonElement>('#armory-items button')?.focus({ preventScroll: true });
  });
  document.getElementById('mv-search-toggle')!.addEventListener('click', event => {
    armorySearch.hidden = !armorySearch.hidden;
    (event.currentTarget as HTMLElement).setAttribute('aria-expanded', String(!armorySearch.hidden));
    if (!armorySearch.hidden) armorySearch.focus();
    else {
      armorySearch.value = '';
      renderArmory();
    }
  });
  armorySearch.addEventListener('input', () => {
    if (inspectedGear === undefined) renderArmory();
    else {
      inspectedGear = undefined;
      compareEquipped = false;
      updateArmoryAppearance();
    }
  });
  for (const button of areaButtons) {
    button.addEventListener('click', () => {
      const [slot] = slotsForArea(button.dataset.armoryArea as ArmoryArea, availableArmoryGear());
      if (slot) openArmorySlot(slot);
    });
  }

  presetSelect.addEventListener('change', () => {
    presetChoice = Number(presetSelect.value);
    presetName.value = progression.multiverse.presets[armoryFighter]?.[presetChoice]?.name ?? '';
    renderArmory();
  });
  document.getElementById('mv-preset-save')?.addEventListener('click', () => {
    saveCosmeticPreset(armoryFighter, presetChoice, presetName.value, progression, currentArmorySkin());
    presetName.value = progression.multiverse.presets[armoryFighter]?.[presetChoice]?.name ?? '';
    renderArmory();
  });
  document.getElementById('mv-preset-restore')?.addEventListener('click', () => {
    const skin = restoreCosmeticPreset(armoryFighter, presetChoice, progression);
    applyArmorySkin(skin === 'default' || isAlternateSkinUnlocked(skin) ? skin : 'default');
    updateArmoryAppearance(true);
  });
  document.getElementById('mv-turn')?.addEventListener('click', () => game.rotateArmoryPreview());
  document.getElementById('mv-zoom')?.addEventListener('click', () => {
    armoryZoom = !armoryZoom;
    updateArmoryAppearance();
  });
  const selectArmoryForm = (awakened: boolean) => {
    armoryAwaken = awakened;
    updateArmoryAppearance();
  };
  document.getElementById('mv-base')?.addEventListener('click', () => selectArmoryForm(false));
  document.getElementById('mv-awaken')?.addEventListener('click', () => selectArmoryForm(true));
  document.getElementById('mv-play-awakening')?.addEventListener('click', () => {
    selectArmoryForm(false);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      selectArmoryForm(true);
      return;
    }
    armoryTransitionTimer = window.setTimeout(() => {
      if (!armoryOpen) return;
      selectArmoryForm(true);
      game.playArmoryAwakeningEffect();
      sound.awaken();
    }, 220);
  });
  document.getElementById('mv-compare')?.addEventListener('click', () => {
    compareEquipped = !compareEquipped;
    updateArmoryAppearance();
  });

  const openRewards = bindMultiverseRewards(progression, renderArmory, (item, awakened) => {
    chooseArmoryFighter(item.fighterId === 'universal' ? armoryFighter : item.fighterId,
      item.slot !== 'palette' && item.slot !== 'powerStyle');
    armoryCategory = slotCategory(item.slot);
    armorySlot = item.slot;
    inspectedGear = item.id;
    armoryAwaken = awakened;
    resetArmorySearch();
    updateArmoryAppearance(true);
    if (item.slot === 'powerStyle') game.playArmoryPowerPreview();
  });
  document.getElementById('mv-boxes')?.addEventListener('click', openRewards);
  onProgressionChanged(progression, () => {
    profileUi.render();
    if (armoryOpen) updateArmoryAppearance();
    if (activeMenuPanel === 'towers') renderTowersPanel();
  });

  armoryToggleBtn?.addEventListener('click', () => {
    sound.select();
    setArmoryOpen(!armoryOpen);
  });

  armoryCloseBtn?.addEventListener('click', () => {
    sound.select();
    if (!backInArmory()) closeActiveMenuPanel();
  });

  armoryUnequipAllBtn?.addEventListener('click', () => {
    sound.select();
    chooseArmoryFighter(armoryFighter, true);
    restoreCosmeticPreset(armoryFighter, -1, progression);
    updateArmoryAppearance(true);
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
      inspectedGear = undefined;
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
            game.setArmoryFocus('whitebeard', armorySide());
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
      p2ColLabel.textContent = `IA • ${FIGHTER_CONFIGS[selectedP2].name}`;
      p1ReadyPill.classList.add('hidden');
      p2ReadyPill.classList.add('hidden');
      fightBtn.disabled = false;
      fightBtn.textContent = 'Lutar';
      fightBtn.style.opacity = '1';
      renderStageStatus();
      syncMenuSelection();
      return;
    }

    if (uiMode === 'training') {
      p1ColLabel.textContent = 'SEU LUTADOR (P1)';
      p2ColLabel.textContent = `DUMMY • ${FIGHTER_CONFIGS[selectedP2].name}`;
      p1ReadyPill.classList.add('hidden');
      p2ReadyPill.classList.add('hidden');
      fightBtn.disabled = false;
      fightBtn.textContent = 'Começar treino';
      fightBtn.style.opacity = '1';
      renderStageStatus();
      syncMenuSelection();
      return;
    }

    if (tournamentState?.enabled) {
      const p1Peer = getParticipantBySlot(tournamentState, 'p1');
      const p2Peer = getParticipantBySlot(tournamentState, 'p2');
      const mySlot = getLocalTournamentSlot();
      const myPeer = tournamentState.participants.find(
        (p) => p.id === (net.role === 'host' ? 'host' : localTournamentPeerId)
      );
      const bothFightersPresent = Boolean(p1Peer && p2Peer);

      p1ColLabel.textContent = p1Peer ? `${p1Peer.name} • P1` : 'SLOT P1 LIVRE';
      p2ColLabel.textContent = p2Peer
        ? `${p2Peer.name} • ${FIGHTER_CONFIGS[selectedP2].name}`
        : 'AGUARDANDO P2';

      const inRoom = net.role !== 'none';
      leaveRoomBtn.classList.toggle('hidden', !inRoom);
      lobbyPingBadge.classList.toggle('hidden', !net.connected);
      p1ReadyPill.classList.toggle('hidden', !p1Peer);
      p2ReadyPill.classList.toggle('hidden', !p2Peer);

      if (p1Peer) {
        p1ReadyPill.textContent = p1Peer.ready ? 'P1 PRONTO' : 'P1 ESCOLHENDO...';
        p1ReadyPill.classList.toggle('ready', p1Peer.ready);
      }
      if (p2Peer) {
        p2ReadyPill.textContent = p2Peer.ready ? 'P2 PRONTO' : 'P2 ESCOLHENDO...';
        p2ReadyPill.classList.toggle('ready', p2Peer.ready);
      }

      if (net.role === 'host') {
        fightBtn.disabled = !bothFightersPresent;
        fightBtn.textContent = bothFightersPresent
          ? `INICIAR LUTA ${tournamentState.gameNumber} (${tournamentState.format.toUpperCase()})`
          : 'AGUARDANDO P1 E P2';
        fightBtn.style.opacity = bothFightersPresent ? '1' : '0.5';
      } else if (mySlot === 'spectator') {
        fightBtn.disabled = true;
        fightBtn.textContent = 'MODO ESPECTADOR • AGUARDANDO';
        fightBtn.style.opacity = '0.7';
      } else if (net.connected && myPeer) {
        fightBtn.disabled = false;
        fightBtn.textContent = myPeer.ready ? 'PRONTO (CANCELAR)' : 'ESTOU PRONTO';
        fightBtn.style.opacity = '1';
      } else {
        fightBtn.disabled = true;
        fightBtn.textContent = 'CONECTE UMA SALA';
        fightBtn.style.opacity = '0.5';
      }
      renderTournamentLobby();
      renderProgressionAndScore();
      renderStageStatus();
      syncMenuSelection();
      return;
    }

    renderTournamentLobby();
    // ONLINE P2P MODE (1V1 PADRÃO)
    p1ColLabel.textContent = net.role === 'guest' ? 'HOST • P1' : 'VOCÊ • P1';
    p2ColLabel.textContent = net.role === 'guest' ? `VOCÊ • ${FIGHTER_CONFIGS[selectedP2].name}` : `CONVIDADO • ${FIGHTER_CONFIGS[selectedP2].name}`;

    const inRoom = net.role !== 'none';
    leaveRoomBtn.classList.toggle('hidden', !inRoom);
    lobbyPingBadge.classList.toggle('hidden', !net.connected);
    p1ReadyPill.classList.toggle('hidden', !net.connected);
    p2ReadyPill.classList.toggle('hidden', !net.connected);

    if (net.connected) {
      p1ReadyPill.textContent = 'ANFITRIÃO PRONTO ✓';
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
    syncMenuSelection();
  }

  net.onStatus = (text, isReady) => {
    const hadRoster = !menuOverlay.classList.contains('menu-online-entry');
    onlineStatus.textContent = text;
    onlineStatus.style.color = isReady ? '#4ade80' : '#38bdf8';
    if (net.role === 'host' && net.roomCode) {
      roomCodeBox.classList.remove('hidden');
      roomCodeValue.textContent = net.roomCode;
    } else {
      roomCodeBox.classList.add('hidden');
    }
    updateLobbyUiState();
    if (uiMode === 'online' && hadRoster !== !menuOverlay.classList.contains('menu-online-entry') &&
        !menuOverlay.classList.contains('hidden') && !activeMenuPanel && !document.querySelector('dialog[open]')) focusSelection();
    if (net.connected && !game.isOnlineMatchActive()) sendLocalLobbySelection();
  };

  net.onPingUpdate = (rtt) => {
    lobbyPingBadge.classList.remove('hidden');
    lobbyPingBadge.textContent = `PING: ${rtt}ms`;
    lobbyPingBadge.style.color = rtt > 130 ? '#ef4444' : rtt > 65 ? '#facc15' : '#4ade80';
  };

  net.onPeerJoin = (peerId) => {
    if (!tournamentState?.enabled || net.role !== 'host') return;
    const { state } = addTournamentParticipant(tournamentState, peerId);
    tournamentState = state;
    broadcastTournamentState();
    renderAllCards();
    updateLobbyUiState();
  };

  net.onPeerLeave = (peerId, wasActiveFighter) => {
    if (!tournamentState?.enabled || net.role !== 'host') return;
    tournamentState = removeTournamentParticipant(tournamentState, peerId);
    broadcastTournamentState();
    if (!wasActiveFighter && game.isOnlineMatchActive()) {
      // Spectator disconnect: silently update lobby state without disrupting combat
      renderTournamentLobby();
      return;
    }
    renderAllCards();
    updateLobbyUiState();
  };

  net.onMessage = (msg, fromPeerId) => {
    if (msg.type === 'room_rejected') {
      onlineStatus.textContent = msg.reason;
      onlineStatus.style.color = '#ef4444';
      tournamentState = null;
      net.disconnect();
      updateLobbyUiState();
      return;
    }
    if (msg.type === 'tournament_state' && net.role === 'guest') {
      tournamentState = msg.state;
      updateEventBoardScore(msg.state);
      if (msg.yourId) localTournamentPeerId = msg.yourId;
      net.ensureSpectatorChannel();
      if (msg.p1 && msg.p1 in FIGHTER_CONFIGS) selectedP1 = msg.p1;
      if (msg.p2 && msg.p2 in FIGHTER_CONFIGS) selectedP2 = msg.p2;
      if (msg.p1Skin) selectedP1Skin = ALTERNATE_SKINS[selectedP1] === msg.p1Skin ? msg.p1Skin : 'default';
      if (msg.p2Skin) selectedP2Skin = ALTERNATE_SKINS[selectedP2] === msg.p2Skin ? msg.p2Skin : 'default';
      if (msg.p1AssistId !== undefined) selectedP1Assist = msg.p1AssistId !== selectedP1 ? msg.p1AssistId : null;
      if (msg.p2AssistId !== undefined) selectedP2Assist = msg.p2AssistId !== selectedP2 ? msg.p2AssistId : null;
      syncShowcase();
      renderAllCards();
      updateLobbyUiState();
      return;
    }
    if (msg.type === 'tournament_return_lobby' && net.role === 'guest') {
      tournamentState = msg.state;
      game.stopMatch();
      showMenu();
      renderTournamentLobby();
      updateLobbyUiState();
      return;
    }
    if (msg.type === 'lobby_select') {
      if (!(msg.fighter in FIGHTER_CONFIGS)) return;
      const skin = ALTERNATE_SKINS[msg.fighter] === msg.skin ? msg.skin ?? 'default' : 'default';
      const loadout = sanitizeLoadout(msg.fighter, msg.loadout, skin);
      if (net.role === 'host') {
        if (tournamentState?.enabled && fromPeerId) {
          const sender = tournamentState.participants.find((p) => p.id === fromPeerId);
          if (!sender || sender.slot === 'spectator') return;
          if (isSideCharacterLocked(tournamentState, sender.slot)) return;
          if (sender.slot === 'p1') {
            selectedP1 = msg.fighter;
            selectedP1Skin = skin;
            selectedP1Assist = msg.assistId && msg.assistId !== selectedP1 ? msg.assistId : null;
            remoteP1Loadout = loadout;
          } else {
            selectedP2 = msg.fighter;
            selectedP2Skin = skin;
            selectedP2Assist = msg.assistId && msg.assistId !== selectedP2 ? msg.assistId : null;
            remoteP2Loadout = loadout;
          }
          tournamentState = setParticipantReady(tournamentState, fromPeerId, false);
          broadcastTournamentState();
        } else {
          selectedP2 = msg.fighter;
          selectedP2Skin = skin;
          selectedP2Assist = msg.assistId && msg.assistId !== selectedP2 ? msg.assistId : null;
          remoteP2Loadout = loadout;
          guestReady = false;
        }
      } else if (net.role === 'guest') {
        selectedP1 = msg.fighter;
        selectedP1Skin = skin;
        selectedP1Assist = msg.assistId && msg.assistId !== selectedP1 ? msg.assistId : null;
        remoteP1Loadout = loadout;
      }
      sound.select();
      syncShowcase();
      renderAllCards();
      updateLobbyUiState();
      return;
    }
    if (msg.type === 'lobby_ready') {
      if (tournamentState?.enabled && net.role === 'host' && fromPeerId) {
        tournamentState = setParticipantReady(tournamentState, fromPeerId, msg.ready);
        broadcastTournamentState();
      } else {
        guestReady = msg.ready;
      }
      sound.select();
      updateLobbyUiState();
      return;
    }
    if ('matchId' in msg && msg.type !== 'start_match') {
      handleMatchLobbyMessage(msg, fromPeerId);
      return;
    }
    if (msg.type === 'start_match' && net.role === 'guest') {
      if (!(msg.p1 in FIGHTER_CONFIGS) || !(msg.p2 in FIGHTER_CONFIGS)) return;
      if (msg.tournament) tournamentState = msg.tournament;
      selectedP1 = msg.p1;
      selectedP2 = msg.p2;
      selectedP1Skin = ALTERNATE_SKINS[msg.p1] === msg.p1Skin ? msg.p1Skin ?? 'default' : 'default';
      selectedP2Skin = ALTERNATE_SKINS[msg.p2] === msg.p2Skin ? msg.p2Skin ?? 'default' : 'default';
      selectedP1Assist = msg.p1AssistId && msg.p1AssistId !== selectedP1 ? msg.p1AssistId : null;
      selectedP2Assist = msg.p2AssistId && msg.p2AssistId !== selectedP2 ? msg.p2AssistId : null;
      remoteP1Loadout = sanitizeLoadout(msg.p1, msg.p1Loadout, selectedP1Skin);
      guestReady = false;
      const myTourSlot = getLocalTournamentSlot();
      const guestMode: MatchMode = myTourSlot === 'spectator' ? 'online_spectator' : 'online_guest';
      const localSlot: 0 | 1 | null =
        myTourSlot === 'spectator' ? null : myTourSlot === 'p1' ? 0 : 1;
      beginOnlineMatch(msg.matchId);
      sound.awaken();
      showHud();
      game.startMatch({
        p1: selectedP1,
        p2: selectedP2,
        p1Skin: selectedP1Skin,
        p2Skin: selectedP2Skin,
        p1AssistId: selectedP1Assist ?? undefined,
        p2AssistId: selectedP2Assist ?? undefined,
        p1Loadout: remoteP1Loadout,
        p2Loadout: sanitizeLoadout(msg.p2, msg.p2Loadout, selectedP2Skin),
        difficulty: selectedDiff,
        mode: guestMode,
        localFighterSlot: localSlot,
        eventSeries: msg.tournament?.enabled ? describeEventSeries(msg.tournament) : undefined,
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
    tournamentState = null;
    remoteP1Loadout = null;
    remoteP2Loadout = null;
    net.disconnect();
    showMenu();
  };

  function renderDualPortraitGrids() {
    const p1Locked = isSideLockedForLocal('p1');
    const p2Locked = isSideLockedForLocal('p2');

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
      randomTile.dataset.menuKey = side + '-random';
      randomTile.disabled = locked;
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
        const slot = pickSlot;
        pickSlot = null;
        renderAllCards();
        focusPickSlot(slot);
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
        tile.dataset.menuKey = side + '-' + f.id;
        tile.disabled = locked;
        tile.setAttribute('aria-label', f.name);
        tile.setAttribute('aria-pressed', String(isSelected));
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
          onPickFighter(f.id, isSelected ? currentSkin : 'default');
          inspectFighter(side);
          syncShowcase();
          const slot = pickSlot;
          pickSlot = null;
          renderAllCards();
          focusPickSlot(slot);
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
      if (uiMode === 'ai') aiRivalChosen = true;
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
      const grid = document.getElementById(`${side}-assist-grid`);
      const infoEl = document.getElementById(`${side}-assist-info`);
      if (!grid) continue;

      const locked = isSideLockedForLocal(side);
      const activeId = selected && selected !== fighter ? selected : null;
      const activeCfg = activeId ? FIGHTER_CONFIGS[activeId] : null;
      if (infoEl) {
        infoEl.textContent = activeCfg ? activeCfg.name.split(' ')[0].toUpperCase() : 'AUTO';
        infoEl.title = activeCfg ? `${activeCfg.name} — ${activeCfg.title}` : 'Automática (Elenco)';
      }

      const nodes: HTMLButtonElement[] = [];

      const autoBtn = document.createElement('button');
      autoBtn.type = 'button';
      autoBtn.dataset.menuKey = side + '-assist-auto';
      autoBtn.className = `assist-chip assist-chip-auto${activeId === null ? ' is-selected' : ''}`;
      autoBtn.disabled = locked;
      autoBtn.setAttribute('aria-pressed', String(activeId === null));
      autoBtn.title = 'Escolher assistência automaticamente';
      autoBtn.innerHTML = '<span class="assist-chip-auto-label">Auto</span>';
      autoBtn.addEventListener('click', () => setSelectedAssist(side, null));
      nodes.push(autoBtn);

      for (const candidate of FIGHTER_LIST) {
        const isMain = candidate.id === fighter;
        const isSelected = activeId === candidate.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.menuKey = side + '-assist-' + candidate.id;
        btn.className = `assist-chip${isSelected ? ' is-selected' : ''}${isMain ? ' is-main-fighter' : ''}`;
        btn.disabled = locked || isMain;
        btn.setAttribute('aria-pressed', String(isSelected));
        btn.setAttribute('aria-label', isMain ? `${candidate.name} (lutador principal)` : `Assistência ${candidate.name}`);
        btn.title = isMain ? `${candidate.name} (já selecionado como principal)` : `${candidate.name} — ${candidate.title}`;
        btn.innerHTML = `<img class="assist-chip-img" src="${getPortraitUrl(candidate.id)}" alt="" loading="lazy" /><span>${candidate.name}</span>`;
        if (!isMain) {
          btn.addEventListener('click', () => setSelectedAssist(side, candidate.id));
        }
        nodes.push(btn);
      }

      grid.replaceChildren(...nodes);
    }
  }

  function renderAllCards() {
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.menuKey : undefined;
    renderDualPortraitGrids();
    updateAssistSelectors();
    renderFighterBadges();
    renderStageStatus();
    syncMenuSelection();
    if (focused) {
      const target = document.querySelector<HTMLElement>(`[data-menu-key="${focused}"]`);
      if (target?.getClientRects().length) target.focus({ preventScroll: true });
    }
  }

  function menuLocalSide() {
    return uiMode === 'online' && (tournamentState?.enabled
      ? getLocalTournamentSlot() === 'p2' : net.role === 'guest') ? 'p2' : 'p1';
  }

  function syncMenuSelection() {
    const side = menuLocalSide();
    const other = side === 'p1' ? 'p2' : 'p1';
    const roster = document.getElementById('menu-local-roster')!;
    const active = pickSlot ?? 'local';
    const online = uiMode === 'online';
    const spectator = online && getLocalTournamentSlot() === 'spectator';
    const entry = online && !net.connected && !(net.role === 'host' && net.roomCode);
    const editingAssist = active === 'localAssist' || active === 'rivalAssist';
    for (const [key, id, role] of [
      [side, 'local', spectator ? 'Lutador 1' : 'Seu lutador'],
      [other, 'rival', spectator ? 'Lutador 2' : 'Oponente'],
    ] as const) {
      const fighter = key === 'p1' ? selectedP1 : selectedP2;
      const assist = key === 'p1' ? selectedP1Assist : selectedP2Assist;
      const peer = online && tournamentState?.enabled ? getParticipantBySlot(tournamentState, key) : null;
      const waiting = online && (tournamentState?.enabled ? !peer : id === 'rival' && !net.connected);
      const locked = isSideLockedForLocal(key) || waiting;
      const suggested = FIGHTER_LIST[(FIGHTER_LIST.findIndex(entry => entry.id === fighter) + 1) % FIGHTER_LIST.length].id;
      const partnerId = assist ?? suggested;
      const partner = FIGHTER_CONFIGS[partnerId].name;
      const fighterLabel = waiting ? 'Aguardando lutador' : FIGHTER_CONFIGS[fighter].name;
      const assistLabel = waiting ? 'Aguardando escolha' : assist ? partner : `Auto · ${partner}`;
      const ready = peer?.ready ?? (key === 'p1' ? net.connected : guestReady);
      for (const [slot, label, name, gridId] of [
        [id, role, fighterLabel, `${key}-roster-grid`],
        [`${id}Assist`, `${role} · assistência`, assistLabel, `${key}-assist-picker`],
      ] as const) {
        const button = document.querySelector<HTMLButtonElement>(`[data-pick-slot="${slot}"]`)!;
        const content = button.querySelector<HTMLElement>('[data-slot-value]')!;
        button.querySelector<HTMLElement>('.menu-slot-label')!.textContent = slot === id ? role : 'Assistência';
        const grid = document.getElementById(gridId)!;
        if (grid.parentElement !== roster) roster.append(grid);
        grid.hidden = slot !== active || locked;
        button.disabled = locked;
        const state = !waiting && slot === id && online && (id === 'rival' || spectator) ? ready ? ' · Pronto' : ' · Escolhendo' : '';
        content.textContent = name + state;
        const portrait = button.querySelector<HTMLImageElement>('[data-slot-portrait]');
        if (portrait) {
          portrait.hidden = waiting;
          const url = getPortraitUrl(partnerId);
          if (!waiting && portrait.getAttribute('src') !== url) portrait.src = url;
        }
        button.setAttribute('aria-label', `${label}: ${name}${state}`);
        button.setAttribute('aria-expanded', String(pickSlot === slot && !locked));
      }
    }
    const names: Record<PickSlot, string> = {
      local: 'Escolha seu lutador', rival: 'Escolha o oponente',
      localAssist: 'Escolha sua assistência', rivalAssist: 'Escolha a assistência do oponente',
    };
    const railVisible = [...roster.children].some(child => child instanceof HTMLElement && !child.hidden);
    roster.hidden = !railVisible;
    document.getElementById('menu-match-summary')!.hidden = !railVisible;
    setText('menu-match-summary', names[active]);
    const random = document.querySelector<HTMLButtonElement>('#menu-random-fighter')!;
    random.disabled = !railVisible;
    random.title = editingAssist ? 'Sortear a assistência deste lado' : 'Sortear o lutador deste lado';
    const difficultyLabel = { easy: 'Fácil', normal: 'Normal', hard: 'Difícil', expert: 'Especialista' }[selectedDiff];
    setText('menu-difficulty-label', uiMode === 'ai' ? difficultyLabel : '');
    setText('menu-mode-heading', { ai: 'Contra a IA', training: 'Treino', online: 'Sala online' }[uiMode]);
    menuOverlay.classList.toggle('menu-online-entry', entry);
    menuOverlay.classList.toggle('menu-online-room', online && !entry);
    const dock = document.getElementById(online && !entry ? 'online-room-dock' : 'online-entry-dock')!;
    if (onlinePanel.parentElement !== dock) dock.append(onlinePanel);
    menuOverlay.classList.toggle('menu-local-right', side === 'p2');
    onlinePanel.dataset.phase = entry ? net.role === 'none' ? 'entry' : 'joining' : 'room';
    document.getElementById('online-tournament-tools')!.hidden = !tournamentState?.enabled;
    setText('menu-choice-heading', entry ? 'Jogue com amigos' : spectator ? 'Acompanhe o torneio' : online ? 'Prepare sua luta' : 'Escolha seu lutador');
  }

  function focusPickSlot(slot: PickSlot | null) {
    if (slot) document.querySelector<HTMLButtonElement>(`[data-pick-slot="${slot}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }

  function cancelPickSlot() {
    const slot = pickSlot;
    if (!slot) return false;
    pickSlot = null;
    syncMenuSelection();
    focusPickSlot(slot);
    return true;
  }

  function focusSelection() {
    const target = menuOverlay.classList.contains('menu-online-entry') ? '#btn-create-room' :
      '#btn-fight:not(:disabled), #menu-local-roster [aria-pressed="true"]:not(:disabled)';
    const primary = fightBtn.disabled || menuOverlay.classList.contains('menu-online-entry') ? null : fightBtn;
    (primary ?? document.querySelector<HTMLElement>(target) ?? document.getElementById('btn-back-title'))?.focus({ preventScroll: true });
  }

  function setSelectedAssist(side: 'p1' | 'p2', nextAssist: FighterId | null) {
    if (isSideLockedForLocal(side)) return;
    const mainId = side === 'p1' ? selectedP1 : selectedP2;
    const selected = nextAssist && nextAssist !== mainId ? nextAssist : null;
    if (side === 'p1') selectedP1Assist = selected;
    else selectedP2Assist = selected;

    if (uiMode === 'online' && !isSideLockedForLocal(side)) {
      if (side === 'p2' && !tournamentState?.enabled) guestReady = false;
      sendLocalLobbySelection();
    }
    sound.select();
    const slot = pickSlot;
    pickSlot = null;
    renderAllCards();
    updateLobbyUiState();
    focusPickSlot(slot);
  }

  function toggleFighterSkin(side: 'p1' | 'p2') {
    const locked = isSideLockedForLocal(side);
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

  function activateModeTab(mode: 'ai' | 'training' | 'online') {
    if (uiMode === 'ai' && mode !== 'ai' && aiRivalChosen) {
      aiRival = { fighter: selectedP2, skin: selectedP2Skin, assist: selectedP2Assist };
    }
    if (mode === 'ai' && uiMode !== 'ai' && aiRival) {
      selectedP2 = aiRival.fighter;
      selectedP2Skin = aiRival.skin;
      selectedP2Assist = aiRival.assist;
    }
    if (mode === 'ai' && !aiRivalChosen) {
      if (selectedP2Skin === 'default') {
        selectedP2 = FIGHTER_LIST[Math.floor(Math.random() * FIGHTER_LIST.length)].id;
        if (selectedP2Assist === selectedP2) selectedP2Assist = null;
      }
      aiRivalChosen = true;
    }
    pickSlot = null;
    uiMode = mode;
    document.querySelectorAll('.mode-tab').forEach((t) => {
      t.classList.toggle('active', (t as HTMLElement).dataset.mode === mode);
    });
    onlinePanel.classList.toggle('hidden', uiMode !== 'online');
    if (uiMode !== 'online') {
      guestReady = false;
      tournamentState = null;
      net.disconnect();
      roomCodeBox.classList.add('hidden');
    }
    renderAllCards();
    updateLobbyUiState();
    syncShowcase();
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
    awakenPreviewBtn.textContent = awakenPreview ? 'DESPERTAR: LIGADO' : 'DESPERTAR: DESLIGADO';
    if (awakenPreview) sound.awaken();
    else sound.select();
    syncShowcase();
    renderFighterBadges();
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
    tournamentState = null;
    net.createRoom({ tournament: false });
    renderAllCards();
    updateLobbyUiState();
  });

  document.getElementById('btn-create-tournament')?.addEventListener('click', () => {
    sound.select();
    guestReady = false;
    tournamentState = createTournamentState('ANFITRIÃO', 'ft2', true);
    localTournamentPeerId = 'host';
    net.createRoom({ tournament: true });
    renderAllCards();
    updateLobbyUiState();
  });

  document.querySelectorAll<HTMLButtonElement>('.tournament-fmt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!tournamentState?.enabled || net.role !== 'host' || tournamentState.inMatch) return;
      const fmt = btn.dataset.format as TournamentFormat;
      tournamentState = setTournamentFormat(tournamentState, fmt);
      sound.select();
      broadcastTournamentState();
      updateLobbyUiState();
    });
  });

  document.getElementById('btn-tournament-reset')?.addEventListener('click', () => {
    if (!tournamentState?.enabled || net.role !== 'host' || tournamentState.inMatch) return;
    tournamentState = resetTournamentSeries(tournamentState);
    sound.select();
    broadcastTournamentState();
    renderAllCards();
    updateLobbyUiState();
  });

  document.getElementById('btn-join-room')?.addEventListener('click', () => {
    sound.select();
    guestReady = false;
    tournamentState = null;
    net.joinRoom(inputRoomCode.value);
    renderAllCards();
    updateLobbyUiState();
  });

  inputRoomCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      sound.select();
      guestReady = false;
      tournamentState = null;
      net.joinRoom(inputRoomCode.value);
      renderAllCards();
      updateLobbyUiState();
    }
  });

  leaveRoomBtn.addEventListener('click', () => {
    sound.select();
    guestReady = false;
    tournamentState = null;
    net.disconnect();
    roomCodeBox.classList.add('hidden');
    onlineStatus.textContent = 'Você saiu da sala.';
    onlineStatus.style.color = '#38bdf8';
    renderAllCards();
    updateLobbyUiState();
    focusSelection();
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
      syncMenuSelection();
    });
  });

  function launchMatch() {
    const p1Loadout = getSideLoadout('p1');
    const p2Loadout = getSideLoadout('p2');

    if (uiMode === 'online') {
      if (net.role === 'guest' && net.connected) {
        if (tournamentState?.enabled) {
          const mySlot = getLocalTournamentSlot();
          if (mySlot === 'spectator' || mySlot === null) return;
          const myPeer = tournamentState.participants.find((p) => p.id === localTournamentPeerId);
          const nextReady = !(myPeer?.ready ?? false);
          sound.select();
          net.send({ type: 'lobby_ready', ready: nextReady });
          return;
        }
        // Guest toggles READY state!
        guestReady = !guestReady;
        sound.select();
        net.send({ type: 'lobby_ready', ready: guestReady });
        updateLobbyUiState();
        return;
      }
      if (net.role !== 'host') return;
      if (tournamentState?.enabled) {
        const p1Peer = getParticipantBySlot(tournamentState, 'p1');
        const p2Peer = getParticipantBySlot(tournamentState, 'p2');
        if (!p1Peer || !p2Peer) return;
        tournamentState = markTournamentMatchStarted(tournamentState);
        broadcastTournamentState();
        const hostSlot = getLocalTournamentSlot();
        const hostLocalSlot: 0 | 1 | null =
          hostSlot === 'p1' ? 0 : hostSlot === 'p2' ? 1 : null;
        const matchId = startHostMatchSession();
        net.broadcastControl({
          type: 'start_match',
          matchId,
          p1: selectedP1,
          p2: selectedP2,
          p1Skin: selectedP1Skin,
          p2Skin: selectedP2Skin,
          p1AssistId: selectedP1Assist ?? undefined,
          p2AssistId: selectedP2Assist ?? undefined,
          p1Loadout,
          p2Loadout,
          tournament: tournamentState,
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
          localFighterSlot: hostLocalSlot,
          p1Loadout,
          p2Loadout,
          eventSeries: describeEventSeries(tournamentState),
        });
        return;
      }
      if (!net.connected) return;
      guestReady = false;
      const matchId = startHostMatchSession();
      net.send({
        type: 'start_match',
        matchId,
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
        localFighterSlot: 0,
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
      p1AssistId: selectedP1Assist ?? undefined,
      towerRules: {
        towerId: tower.id,
        stageNumber: stage.stageNumber,
        totalStages: tower.stages.length,
        stageTitle: stage.title,
        modifierLabel: stageCfg.modifierLabel,
        modifierId: stageCfg.modifierId,
        modifierIcon: stageCfg.modifierIcon,
        modifierDescription: stageCfg.modifierDescription,
        playerModifierId: getTowerFighterModifier(stageCfg.p1, run.playerModifierId)?.id,
        opponentResistsControl: stage.controlResistant,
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
    game.setStageMission(progression.missions.stageBonuses[stageMissionKey(tower.id, stage)]
      ? undefined : stageMission(stage, FIGHTER_CONFIGS[stageCfg.p1]));
  }

  function localMatchSide(): 0 | 1 | null {
    if (!tournamentState?.enabled) return net.role === 'host' ? 0 : net.role === 'guest' ? 1 : null;
    const slot = getLocalTournamentSlot();
    return slot === 'p1' ? 0 : slot === 'p2' ? 1 : null;
  }

  function describeEventSeries(state: TournamentState): EventSeries {
    return {
      format: state.format, score: [state.p1Wins, state.p2Wins], game: state.gameNumber,
      players: [getParticipantBySlot(state, 'p1')?.name ?? 'P1', getParticipantBySlot(state, 'p2')?.name ?? 'P2'],
    };
  }

  function updateEventBoardScore(state: TournamentState) {
    const board = document.querySelector('.event-board-score');
    if (board) board.textContent = `${state.format.toUpperCase()} · ${state.p1Wins} — ${state.p2Wins}`;
  }

  function remoteMatchSide(peerId?: string): 0 | 1 | null {
    if (!tournamentState?.enabled) return 1;
    const slot = tournamentState.participants.find(participant => participant.id === peerId)?.slot;
    return slot === 'p1' ? 0 : slot === 'p2' ? 1 : null;
  }

  function clearNetworkNotice() {
    window.clearTimeout(noticeTimeout);
    networkNotice.hidden = networkActions.hidden = true;
  }

  function showNetworkNotice(message: string, canAnswer = false, persistent = false) {
    clearNetworkNotice();
    networkText.textContent = message;
    networkNotice.hidden = false;
    networkActions.hidden = !canAnswer;
    if (!persistent) noticeTimeout = window.setTimeout(clearNetworkNotice, 4000);
  }

  function resetOnlineMatch() {
    lobbyMatch?.close();
    lobbyMatch = undefined;
    onlineMatchId = undefined;
    pendingReturn = undefined;
    rematchReady = [false, false];
    window.clearTimeout(cooldownTimeout);
    cooldownTimeout = undefined;
    matchPropose.disabled = false;
    clearNetworkNotice();
  }

  function beginOnlineMatch(matchId?: string) {
    resetOnlineMatch();
    onlineMatchId = matchId;
  }

  function startHostMatchSession(): string {
    const matchId = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    beginOnlineMatch(matchId);
    lobbyMatch = new MatchLobby({
      publish: publishMatchLobbyAction,
      cooldown: (side, remainingMs) => {
        const payload = { type: 'lobby_return_cooldown', matchId, remainingMs } as const;
        if (side === localMatchSide()) applyMatchLobbyMessage(payload);
        else if (tournamentState?.enabled) {
          const peer = getParticipantBySlot(tournamentState, side === 0 ? 'p1' : 'p2');
          if (peer) net.sendToPeer(peer.id, payload);
        } else net.send(payload);
      },
      rematch: launchMatch,
    });
    return matchId;
  }

  function publishMatchLobbyAction(action: MatchLobbyAction) {
    if (!onlineMatchId) return;
    const message = { ...action, matchId: onlineMatchId };
    net.broadcastControl(message);
    applyMatchLobbyMessage(message);
  }

  function sendMatchLobbyAction(action: MatchLobbyAction) {
    const side = localMatchSide();
    if (!onlineMatchId || side === null || !net.connected || leavingOnline) return;
    if (net.role === 'host') receiveMatchLobbyAction(side, action);
    else net.send({ ...action, matchId: onlineMatchId });
  }

  function receiveMatchLobbyAction(side: 0 | 1, action: MatchLobbyAction) {
    if (!game.isOnlineMatchActive()) lobbyMatch?.endFight();
    if (action.type === 'lobby_forfeit') {
      publishMatchLobbyAction({ type: 'lobby_forfeit_notice', side });
      return;
    }
    lobbyMatch?.receive(side, action);
  }

  function handleMatchLobbyMessage(message: MatchLobbyMessage, peerId?: string) {
    if (!onlineMatchId || message.matchId !== onlineMatchId || leavingOnline) return;
    if (net.role === 'host') {
      const side = remoteMatchSide(peerId);
      if (side !== null) receiveMatchLobbyAction(side, message);
    } else if (net.role === 'guest') applyMatchLobbyMessage(message);
  }

  function syncRematchUi() {
    const side = localMatchSide();
    rematchBtn.textContent = side !== null && rematchReady[side] ? 'Aguardando oponente' : 'Revanche';
    rematchBtn.disabled = !onlineMatchId || !net.connected || side === null || rematchReady[side];
    const select = document.querySelector<HTMLButtonElement>('#btn-charselect')!;
    select.disabled = net.connected && side === null;
    select.textContent = 'Trocar personagem';
    rematchNotice.textContent = `P1 ${rematchReady[0] ? 'pronto' : 'aguardando'} · P2 ${rematchReady[1] ? 'pronto' : 'aguardando'}`;
    rematchNotice.classList.toggle('hidden', !onlineMatchId);
  }

  function setProposalCooldown(remainingMs: number) {
    matchPropose.disabled = true;
    window.clearTimeout(cooldownTimeout);
    cooldownTimeout = window.setTimeout(() => {
      cooldownTimeout = undefined;
      matchPropose.disabled = !!pendingReturn;
    }, remainingMs);
  }

  function applyMatchLobbyMessage(message: MatchLobbyMessage) {
    switch (message.type) {
      case 'lobby_return_pending': {
        const side = localMatchSide();
        pendingReturn = message;
        matchPropose.disabled = true;
        if (side !== null) {
          const canAnswer = message.side !== side;
          const name = message.side === 0 ? 'P1' : 'P2';
          showNetworkNotice(canAnswer ? `${name} quer voltar à seleção.` : 'Aguardando resposta do oponente.', canAnswer, true);
        }
        break;
      }
      case 'lobby_return_result': {
        const own = pendingReturn?.side === localMatchSide();
        pendingReturn = undefined;
        if (own) setProposalCooldown(RETURN_COOLDOWN_MS);
        else matchPropose.disabled = cooldownTimeout !== undefined;
        if (localMatchSide() !== null) {
          showNetworkNotice(message.outcome === 'declined' ? 'Pedido recusado.' : 'O pedido expirou.');
        }
        break;
      }
      case 'lobby_return_cooldown':
        setProposalCooldown(message.remainingMs);
        showNetworkNotice(`Aguarde ${Math.ceil(message.remainingMs / 1000)} s antes de propor novamente.`);
        break;
      case 'lobby_return_commit':
        if (net.role === 'host' && tournamentState?.enabled) {
          const state = tournamentState;
          tournamentState = {
            ...state, inMatch: false, characterLock: null,
            participants: state.participants.map(participant =>
              participant.slot === 'spectator' ? participant : { ...participant, ready: participant.isHost }),
          };
          broadcastTournamentState();
        }
        guestReady = false;
        showMenu();
        renderTournamentLobby();
        break;
      case 'lobby_rematch_state':
        rematchReady = message.ready;
        syncRematchUi();
        break;
      case 'lobby_forfeit_notice': {
        const messageText = message.side === null ? 'O anfitrião encerrou a sala.'
          : game.isOnlineMatchActive() ? `P${message.side + 1} desistiu. Partida encerrada por W.O.`
            : `P${message.side + 1} saiu da sala.`;
        if (net.role === 'host') {
          leavingOnline = true;
          game.stopMatch();
          window.setTimeout(() => {
            if (leavingOnline) exitOnlineRoom(messageText);
          }, 250);
        } else exitOnlineRoom(messageText);
        break;
      }
    }
  }

  function answerReturn(accept: boolean) {
    if (!pendingReturn || networkActions.hidden) return;
    networkActions.hidden = true;
    sendMatchLobbyAction({
      type: accept ? 'lobby_return_accept' : 'lobby_return_decline',
      requestId: pendingReturn.requestId,
    });
  }

  function exitOfflineMatch() {
    towerModeActive = false;
    towerPendingAction = null;
    towerManager.clearRun();
    showMenu();
  }

  function exitOnlineRoom(notice?: string) {
    net.disconnect();
    leavingOnline = false;
    guestReady = false;
    tournamentState = null;
    remoteP1Loadout = remoteP2Loadout = null;
    updateLobbyUiState();
    exitOfflineMatch();
    openTitleScreen();
    if (notice) showNetworkNotice(notice);
  }

  function leaveOnlineMatch() {
    if (leavingOnline) return;
    const matchId = onlineMatchId;
    const side = localMatchSide();
    if (!matchId || !net.connected || (net.role === 'guest' && side === null)) {
      exitOnlineRoom();
      return;
    }
    leavingOnline = true;
    game.stopMatch();
    if (net.role === 'host') net.broadcastControl({ type: 'lobby_forfeit_notice', matchId, side });
    else net.send({ type: 'lobby_forfeit', matchId });
    // Let the reliable channel deliver the departure before closing it locally.
    window.setTimeout(() => {
      if (leavingOnline) exitOnlineRoom();
    }, 250);
  }

  function closeMatchMenus() {
    if (!inMatchDialog.open) return;
    if (listeningAction) {
      listeningAction = null;
      renderKeybindsPanel();
    }
    const child = document.querySelector<HTMLDialogElement>('#settings-panel[data-in-match][open], #move-guide[open]');
    child?.close();
    inMatchDialog.close();
    game.setTrainingOptionsVisible(false);
    game.setMatchMenuOpen(false);
  }

  let selectedWorld = '';
  function renderDailyMissions(missions = readMissionProgress(progression.missions)) {
    const list = document.getElementById('mv-daily-list')!;
    const definitions = dailyMissions(missions.variant);
    const entries = Object.entries(definitions) as [DailyId, (typeof definitions)[DailyId]][];
    const completed = entries.filter(([id, mission]) => missions.daily[id] >= mission.goal).length;
    setText('mv-daily-count', `${completed}/${entries.length}`);
    list.dataset.day = missions.day;
    list.replaceChildren(...entries.map(([id, mission]) => {
      const row = document.createElement('li');
      const done = missions.daily[id] >= mission.goal;
      row.innerHTML = `<span>${mission.label}</span><strong>${done ? 'Recebido' : `${missions.daily[id]}/${mission.goal} · ${missionRewardText(mission.reward)}`}</strong>`;
      return row;
    }));
  }

  function renderTowersPanel() {
    const list = document.getElementById('towers-list');
    const map = document.getElementById('mv-world-map');
    if (!list || !map) return;
    renderDailyMissions();
    const rotation = getTowerRotationState();
    lastTowerRotationWindow = rotation.windowIndex;
    const countdown = document.getElementById('tower-rotation-countdown');
    if (countdown) countdown.textContent = `PRÓXIMA ROTAÇÃO: ${formatRotationCountdown(rotation.nextRotationAt - Date.now())}`;
    const focusedWorld = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.world : undefined;
    list.replaceChildren();
    map.replaceChildren();
    const activeRun = towerManager.getActiveRun();
    if (activeRun && !activeRun.completed) selectedWorld = activeRun.towerId;
    if (!selectedWorld) selectedWorld = rotation.activeTowerIds[0] ?? TIME_TOWERS[0].id;
    const selectWorld = (id: string) => {
      selectedWorld = id;
      for (const button of map.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.world === id));
      for (const card of list.querySelectorAll<HTMLElement>('.tower-card')) card.hidden = card.dataset.world !== id;
    };
    const fighterModifiers = Object.values(TOWER_MODIFIERS).filter(modifier => modifier.fighter === selectedP1);
    for (const tower of TIME_TOWERS) {
      const inRotation = rotation.activeTowerIds.includes(tower.id);
      const isRunInProgress = activeRun?.towerId === tower.id && !activeRun.completed;
      const anotherRunInProgress = Boolean(activeRun && !activeRun.completed && !isRunInProgress);
      const available = Boolean(
        isRunInProgress || (!anotherRunInProgress && (tower.permanent || inRotation))
      );
      const skinReward = tower.rewardSkin
        ? ` · ${SKIN_NAMES[tower.rewardSkin]}${isAlternateSkinUnlocked(tower.rewardSkin) ? ' já desbloqueado' : ''}`
        : '';
      const state = isRunInProgress ? 'Em andamento' : tower.permanent ? 'Permanente' : inRotation ? 'Em rotação' : 'Fora da rotação';
      const world = document.createElement('button');
      world.type = 'button';
      world.className = 'mv-world';
      world.dataset.world = tower.id;
      world.style.setProperty('--world-color', tower.themeColor);
      world.setAttribute('aria-controls', `mv-world-${tower.id}`);
      world.innerHTML = `<span class="mv-world-orbit" aria-hidden="true"><span class="mv-world-globe"></span></span>
        <strong>${escapeHtml(tower.name)}</strong><small>${state}</small>`;
      world.addEventListener('click', () => {
        selectWorld(tower.id);
        sound.select();
      });
      map.append(world);
      const boss = tower.stages[tower.stages.length - 1];
      const pool = (tower.modifierPool ?? [...new Set(tower.stages.map((stage) => stage.modifierId))])
        .map((id) => TOWER_MODIFIERS[id])
        .filter((modifier) => modifier !== undefined);
      const modifierDetails = pool
        .map((modifier) => `<div><strong>${modifier.icon} ${escapeHtml(modifier.label)}:</strong> ${escapeHtml(modifier.description)}</div>`)
        .join('');
      const objectives = tower.stages.map(stage => {
        const mission = stageMission(stage, FIGHTER_CONFIGS[selectedP1]);
        const earned = progression.missions.stageBonuses[stageMissionKey(tower.id, stage)];
        return `<li><span>Etapa ${stage.stageNumber} · ${mission.label}</span><strong>${earned ? 'Recebido' : missionRewardText(mission.reward)}</strong></li>`;
      }).join('');
      const card = document.createElement('div');
      card.id = `mv-world-${tower.id}`;
      card.dataset.world = tower.id;
      card.className = `tower-card${inRotation ? ' in-rotation' : ''}${tower.permanent ? ' permanent' : ''}${isRunInProgress ? ' run-in-progress' : ''}`;
      card.style.setProperty('--tower-color', tower.themeColor);
      card.innerHTML = `
        <div class="tower-card-heading">
          <div>
            <h3 class="tower-card-title">${escapeHtml(tower.name)}</h3>
            <div class="tower-card-sub">${escapeHtml(tower.subtitle)}</div>
            <div class="tower-rotation-badge">${state}${inRotation ? ' · +25% XP' : ''}</div>
          </div>
        </div>
        <div class="tower-card-meta">
          <span>${tower.stages.length} etapas · Chefe: <strong>${boss ? escapeHtml(FIGHTER_CONFIGS[boss.opponentId].name) : '—'}</strong></span>
          <span>${LOOT_TABLES[getTowerCompletionBox(tower.id)].name}${skinReward} · +${tower.bonusXpOnClear} XP</span>
        </div>
        <details class="mv-world-conditions"><summary>Condições da expedição</summary><div>${modifierDetails}</div></details>
        <details class="mv-missions mv-stage-missions"><summary>Objetivos por etapa</summary><ol>${objectives}</ol></details>
        ${available && fighterModifiers.length ? `<label class="tower-modifier-field">Modificador da expedição
          <select class="tower-player-modifier" ${isRunInProgress ? 'disabled' : ''}>
            <option value="">Sem modificador</option>
            ${fighterModifiers.map(mod => `<option value="${mod.id}" ${mod.id === activeRun?.playerModifierId && isRunInProgress ? 'selected' : ''}>
              ${escapeHtml(mod.label)} — ${escapeHtml(mod.description)}
            </option>`).join('')}
          </select></label>` : ''}
        <button class="tower-start-btn" type="button" ${available ? '' : 'disabled'}>${isRunInProgress ? 'Continuar expedição' : 'Iniciar expedição'}</button>
      `;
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
          rotationActive ? TOWER_ROTATION_XP_MULTIPLIER : 1,
          (card.querySelector<HTMLSelectElement>('.tower-player-modifier')?.value || undefined) as TowerModifierId | undefined
        );
        launchCurrentTowerStage();
      });
      list.appendChild(card);
    }
    selectWorld(selectedWorld);
    if (focusedWorld) Array.from(map.querySelectorAll('button')).find(button => button.dataset.world === focusedWorld)?.focus({ preventScroll: true });
  }

  window.setInterval(() => {
    profileUi.refreshCycles();
    const rotation = getTowerRotationState();
    const countdown = document.getElementById('tower-rotation-countdown');
    if (countdown) countdown.textContent = `PRÓXIMA ROTAÇÃO: ${formatRotationCountdown(rotation.nextRotationAt - Date.now())}`;
    if (rotation.windowIndex !== lastTowerRotationWindow && activeMenuPanel === 'towers') {
      renderTowersPanel();
    }
    if (activeMenuPanel === 'towers') {
      const missions = readMissionProgress(progression.missions);
      if (document.getElementById('mv-daily-list')!.dataset.day !== missions.day) renderDailyMissions(missions);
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
    closeActiveMenuPanel();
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
    if (uiMode === 'online') {
      sendMatchLobbyAction({ type: 'lobby_rematch_request' });
      return;
    }
    launchMatch();
  });

  document.getElementById('btn-charselect')?.addEventListener('click', () => {
    sound.select();
    if (uiMode === 'online' && net.connected && onlineMatchId) {
      sendMatchLobbyAction({ type: 'lobby_select_request' });
      return;
    }
    exitOfflineMatch();
  });
  matchMenuButton.addEventListener('click', () => openMatchMenu());
  koLeaveRoom.addEventListener('click', leaveOnlineMatch);
  document.getElementById('btn-event-export')?.addEventListener('click', () => game.downloadEventLog());
  document.getElementById('btn-event-video')?.addEventListener('click', () => arenaRecording.download());
  document.getElementById('event-record-toggle')?.addEventListener('click', () => {
    if (arenaRecording.recording) arenaRecording.stop();
    else arenaRecording.start();
  });
  document.getElementById('event-broadcast-toggle')?.addEventListener('click', event => {
    const active = hudEl.classList.toggle('broadcast-view');
    (event.currentTarget as HTMLElement).setAttribute('aria-pressed', String(active));
    document.getElementById('event-record-toggle')!.hidden = !active || !arenaRecording.supported;
  });

  // Initial boot: render live 3D Showcase, Kit Inspector & Progression!
  syncShowcase();
  renderProgressionAndScore();
  renderFighterBadges();
  renderAllCards();
  updateLobbyUiState();

  // Auto-join Online Room if opened via ?room=XXXXX invite URL!
  const inviteRoom = params.get('room');
  if (inviteRoom && inviteRoom.trim().length >= 4) {
    activateModeTab('online');
    inputRoomCode.value = inviteRoom.trim().toUpperCase();
    net.joinRoom(inviteRoom);
  }

  // High-impact Title Screen (auto-skipped for ?room= invites or automated webdriver unless ?title=1)
  const titleOverlay = document.getElementById('title-overlay');
  const forceTitle = params.get('title') === '1';
  const skipTitle = params.get('skipTitle') === '1' || Boolean(inviteRoom && inviteRoom.trim().length >= 4)
    || (navigator.webdriver && !forceTitle);

  const openTitleScreen = () => {
    if (!titleOverlay) return;
    sound.stopMatchAudio('off');
    badgeTooltips.hide();
    if (armoryOpen) setArmoryOpen(false);
    if (activeMenuPanel) setFocusPanel(null);
    titlePanel = null;
    menuOverlay.classList.add('hidden');
    menuOverlay.classList.remove('active');
    titleOverlay.classList.remove('hidden');
    game.setTitleStageMode(true);
    (titleOverlay.querySelector<HTMLButtonElement>('.title-cta.is-active') ??
      titleOverlay.querySelector<HTMLButtonElement>('.title-cta'))?.focus({ preventScroll: true });
  };

  const dismissTitle = (targetMode?: 'ai' | 'training' | 'online') => {
    if (!titleOverlay || titleOverlay.classList.contains('hidden')) return;
    sound.select();
    sound.stopMatchAudio('off');
    titleOverlay.classList.add('hidden');
    menuOverlay.classList.remove('hidden');
    menuOverlay.classList.add('active');
    game.setTitleStageMode(false);
    if (targetMode) activateModeTab(targetMode);
    if (targetMode) focusSelection();
  };

  function closeActiveMenuPanel() {
    const panel = activeMenuPanel;
    const returnToTitle = titlePanel === panel;
    if (panel === 'armory') setArmoryOpen(false);
    else if (panel === 'keybinds') closeKeybindsPanel();
    else setFocusPanel(null);
    if (returnToTitle) {
      openTitleScreen();
      document.getElementById(`title-btn-${panel}`)?.focus({ preventScroll: true });
    } else {
      focusSelection();
    }
  }

  document.getElementById('btn-back-title')?.addEventListener('click', () => {
    if (cancelPickSlot()) return;
    sound.select();
    openTitleScreen();
  });

  // Mixer de Áudio (3 canais independentes: Música, SFX, Voz/Locutor)
  const audioPopover = document.getElementById('audio-mixer-popover');
  const musicSlider = document.getElementById('audio-music-slider') as HTMLInputElement | null;
  const sfxSlider = document.getElementById('audio-sfx-slider') as HTMLInputElement | null;
  const voiceSlider = document.getElementById('audio-voice-slider') as HTMLInputElement | null;
  const muteBtn = document.getElementById('audio-mute-btn');
  const syncAudioUi = () => {
    if (musicSlider) musicSlider.value = String(Math.round(sound.musicVolume * 100));
    if (sfxSlider) sfxSlider.value = String(Math.round(sound.sfxVolume * 100));
    if (voiceSlider) voiceSlider.value = String(Math.round(sound.voiceVolume * 100));
    const mVal = document.getElementById('audio-music-val');
    const sVal = document.getElementById('audio-sfx-val');
    const vVal = document.getElementById('audio-voice-val');
    if (mVal) mVal.textContent = `${Math.round(sound.musicVolume * 100)}%`;
    if (sVal) sVal.textContent = `${Math.round(sound.sfxVolume * 100)}%`;
    if (vVal) vVal.textContent = `${Math.round(sound.voiceVolume * 100)}%`;
    if (muteBtn) muteBtn.textContent = sound.muted ? 'ATIVAR ÁUDIO' : 'SILENCIAR TUDO';
  };
  syncAudioUi();
  musicSlider?.addEventListener('input', () => {
    sound.setVolumes({ music: Number(musicSlider.value) / 100, muted: false });
    syncAudioUi();
  });
  sfxSlider?.addEventListener('input', () => {
    sound.setVolumes({ sfx: Number(sfxSlider.value) / 100, muted: false });
    syncAudioUi();
    sound.select();
  });
  voiceSlider?.addEventListener('input', () => {
    sound.setVolumes({ voice: Number(voiceSlider.value) / 100, muted: false });
    syncAudioUi();
  });
  muteBtn?.addEventListener('click', () => {
    sound.setVolumes({ muted: !sound.muted });
    syncAudioUi();
  });

  // Painel Acessibilidade & Gráficos + sincronização com botão da Tela de Título
  const settingsRoot = document.getElementById('settings-root')!;
  const settings = bindMenuPages('#settings-panel', 'settings', document.getElementById('settings-title')!,
    document.getElementById('btn-settings-close')!, settingsRoot);
  const inMatch = bindMenuPages('#in-match-menu', 'in-match', document.getElementById('in-match-title')!,
    document.getElementById('in-match-back')!, document.getElementById('in-match-root')!);
  const options = bindMenuPages('#match-options', 'match', document.getElementById('match-options-title')!,
    document.getElementById('match-options-back')!, document.getElementById('match-options-root')!);
  const mount = (parent: string, ...children: string[]) => {
    const section = document.querySelector(parent)!;
    for (const child of children) {
      const node = document.querySelector(child);
      if (node) section.append(node);
    }
  };
  mount('#menu-start-action', '#btn-fight');
  mount('#match-options-difficulty', '#difficulty-box');
  mount('#match-options-fighter', '#btn-awaken-preview', '#p1-skin-toggle', '#p2-skin-toggle');
  mount('#match-options-series', '.scoreboard-card');
  setText('btn-reset-score', 'Zerar série da sessão');
  mount('#settings-root', '#btn-move-guide');
  mount('#settings-audio', '#audio-mixer-popover');
  mount('#in-match-training-page', '#training-panel');
  document.getElementById('lab-step')?.addEventListener('click', closeMatchMenus);
  audioPopover?.classList.remove('hidden');
  const bindings = document.getElementById('settings-bindings')!;
  mount('#settings-bindings', '.keybinds-hint', '#keybinds-status', '#keybinds-list', '#btn-keybinds-reset');
  const settingsReset = document.getElementById('btn-settings-reset')!;
  setText('btn-move-guide', 'Guia de golpes');

  const showSettings = (page: HTMLElement, name: string, source: HTMLElement) => {
    source.setAttribute('aria-controls', page.id);
    page.dataset.menuTitle = name;
    settings.show(page, name, source);
    const canReset = ['settings-access', 'settings-graphics', 'settings-controls'].includes(page.id);
    settingsReset.hidden = !canReset;
    if (canReset) page.append(settingsReset);
  };
  document.querySelector('[data-settings-page="guide"]')?.remove();
  settingsRoot.querySelectorAll<HTMLButtonElement>('button').forEach(button => {
    button.classList.add('menu-option');
    if (button.id === 'btn-move-guide') return;
    button.addEventListener('click', () => {
      const page = document.getElementById(`settings-${button.dataset.settingsPage}`)!;
      showSettings(page, button.textContent!.trim(), button);
    });
  });
  document.getElementById('settings-bindings-link')?.addEventListener('click', event => {
    renderKeybindsPanel();
    showSettings(bindings, 'Atalhos', event.currentTarget as HTMLElement);
  });
  document.getElementById('btn-settings-close')?.addEventListener('click', () => {
    if (listeningAction) {
      listeningAction = null;
      renderKeybindsPanel();
    }
  }, { capture: true });
  document.querySelectorAll<HTMLButtonElement>('[data-match-page]').forEach(button => {
    button.addEventListener('click', () => options.show(document.getElementById(`match-options-${button.dataset.matchPage}`)!,
      button.textContent!.trim(), button));
  });
  document.getElementById('btn-match-options')?.addEventListener('click', event => {
    const online = uiMode === 'online';
    const side = menuLocalSide();
    if (p1SkinToggle) p1SkinToggle.hidden = online && side !== 'p1';
    if (p2SkinToggle) p2SkinToggle.hidden = online && side !== 'p2';
    options.open(event.currentTarget as HTMLElement);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-pick-slot]').forEach(button => {
    button.addEventListener('click', () => {
      pickSlot = button.dataset.pickSlot as PickSlot;
      syncMenuSelection();
      const visible = '#menu-local-roster > :not([hidden])';
      (document.querySelector<HTMLElement>(`${visible} [aria-pressed="true"]:not(:disabled)`) ??
        document.querySelector<HTMLElement>(`${visible} button:not(:disabled):not(.random-tile)`))?.focus();
    });
  });
  document.getElementById('menu-random-fighter')?.addEventListener('click', () => {
    if (pickSlot === 'localAssist' || pickSlot === 'rivalAssist') {
      const local = menuLocalSide();
      const side = pickSlot === 'localAssist' ? local : local === 'p1' ? 'p2' : 'p1';
      const fighter = side === 'p1' ? selectedP1 : selectedP2;
      const current = side === 'p1' ? selectedP1Assist : selectedP2Assist;
      const eligible = FIGHTER_LIST.filter(candidate => candidate.id !== fighter && candidate.id !== current);
      const chosen = eligible[Math.floor(Math.random() * eligible.length)];
      if (chosen) setSelectedAssist(side, chosen.id);
      return;
    }
    document.querySelector<HTMLButtonElement>('#menu-local-roster > :not([hidden]) .random-tile:not(:disabled)')?.click();
  });
  document.getElementById('menu-fighter-guide')?.addEventListener('click', () => {
    openMoveGuide(menuLocalSide() === 'p1' ? selectedP1 : selectedP2, awakenPreview);
  });
  const reducedEffectsBtn = document.getElementById('btn-reduced-effects') as HTMLButtonElement | null;
  const tierLabels: Record<'high' | 'medium' | 'low', string> = {
    high: 'Alto',
    medium: 'Médio',
    low: 'Baixo',
  };

  const syncSettingsUi = (s: GameSettings) => {
    const detected = detectHardwareTier();
    const detectedEl = document.getElementById('settings-graphics-detected');
    if (detectedEl) {
      detectedEl.textContent = s.graphics === 'auto'
        ? `Perfil automático ativo: ${tierLabels[detected]} (detectado para este dispositivo).`
        : `Perfil manual selecionado: ${tierLabels[s.graphics]}.`;
    }
    document.querySelectorAll<HTMLButtonElement>('[data-graphics]').forEach((btn) => {
      const active = btn.dataset.graphics === s.graphics;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll<HTMLButtonElement>('[data-touch-mode]').forEach((btn) => {
      const active = btn.dataset.touchMode === s.touchMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const flashesInput = document.getElementById('setting-reduce-flashes') as HTMLInputElement | null;
    if (flashesInput) flashesInput.checked = s.reduceFlashes;
    const motionInput = document.getElementById('setting-reduce-motion') as HTMLInputElement | null;
    if (motionInput) motionInput.checked = s.reduceMotion;
    const hapticsInput = document.getElementById('setting-haptics') as HTMLInputElement | null;
    if (hapticsInput) hapticsInput.checked = s.haptics;
    const uiScaleInput = document.getElementById('setting-ui-scale') as HTMLInputElement | null;
    if (uiScaleInput) uiScaleInput.value = String(Math.round(s.uiScale * 100));
    setText('setting-ui-scale-val', `${Math.round(s.uiScale * 100)}%`);
    const touchScaleInput = document.getElementById('setting-touch-scale') as HTMLInputElement | null;
    if (touchScaleInput) touchScaleInput.value = String(Math.round(s.touchScale * 100));
    setText('setting-touch-scale-val', `${Math.round(s.touchScale * 100)}%`);
    const touchOpacityInput = document.getElementById('setting-touch-opacity') as HTMLInputElement | null;
    if (touchOpacityInput) touchOpacityInput.value = String(Math.round(s.touchOpacity * 100));
    setText('setting-touch-opacity-val', `${Math.round(s.touchOpacity * 100)}%`);
    const leftInput = document.getElementById('setting-touch-left') as HTMLInputElement | null;
    if (leftInput) leftInput.checked = s.touchLeftHanded;

    if (reducedEffectsBtn) {
      reducedEffectsBtn.setAttribute('aria-pressed', String(s.reduceMotion));
      reducedEffectsBtn.textContent = s.reduceMotion ? 'Reduzir efeitos: ATIVO' : 'Reduzir efeitos: DESATIVADO';
    }
  };

  onSettingsChanged((next) => {
    gameSettings = next;
    game.applySettings(next);
    touchControls.applySettings(next);
    syncSettingsUi(next);
    document.body.classList.toggle('match-menu-low', resolveGraphicsProfile(next.graphics).tier === 'low');
  });
  syncSettingsUi(gameSettings);
  document.body.classList.toggle('match-menu-low', resolveGraphicsProfile(gameSettings.graphics).tier === 'low');

  const openSettingsPanel = (open: boolean, source?: HTMLElement) => {
    if (!open) {
      settings.dialog.close();
      return;
    }
    syncSettingsUi(gameSettings);
    const fromMatch = inMatchDialog.open;
    settings.dialog.toggleAttribute('data-in-match', fromMatch);
    settings.dialog.toggleAttribute('data-live-match', fromMatch && uiMode === 'online');
    settings.open(source, !fromMatch || uiMode !== 'online');
  };

  const matchRestart = document.querySelector<HTMLButtonElement>('#in-match-restart')!;
  const matchTraining = document.querySelector<HTMLButtonElement>('#in-match-training')!;
  const matchSettings = document.querySelector<HTMLButtonElement>('#in-match-settings')!;
  const matchGuide = document.querySelector<HTMLButtonElement>('#in-match-guide')!;
  const matchExit = document.querySelector<HTMLButtonElement>('#in-match-exit')!;
  const matchTrainingPage = document.getElementById('in-match-training-page')!;
  function openMatchMenu(trainingOptions = false) {
    if (!game.canOpenMatchMenu() || inMatchDialog.open || leavingOnline) return;
    const online = uiMode === 'online';
    const training = uiMode === 'training' && !towerModeActive;
    inMatchDialog.toggleAttribute('data-live-match', online);
    matchRestart.hidden = matchGuide.hidden = online;
    matchTraining.hidden = !training;
    matchPropose.hidden = !online || !onlineMatchId || localMatchSide() === null;
    matchExit.textContent = online ? (localMatchSide() === null ? 'Sair da sala' : 'Desistir e sair da sala') : 'Voltar à seleção';
    matchRestart.textContent = training ? 'Resetar posições' : 'Reiniciar luta';
    matchSettings.textContent = online ? 'Configurações locais' : 'Configurações';
    setText('in-match-status', online ? 'Partida online em andamento' : 'Partida pausada');
    game.setMatchMenuOpen(true);
    inMatch.open(matchMenuButton, !online);
    if (training && trainingOptions) openTrainingOptions();
  }

  function openTrainingOptions() {
    game.setTrainingOptionsVisible(true);
    inMatch.show(matchTrainingPage, 'Opções de treino', matchTraining);
  }

  inMatchDialog.addEventListener('close', () => {
    if (inMatchDialog.open) return;
    game.setTrainingOptionsVisible(false);
    game.setMatchMenuOpen(false);
  });
  document.getElementById('in-match-resume')?.addEventListener('click', closeMatchMenus);
  document.getElementById('lab-combo-start')?.addEventListener('click', () => {
    const picker = document.querySelector<HTMLSelectElement>('#lab-combo-select');
    if (game.startComboChallenge(Number(picker?.value))) closeMatchMenus();
  });
  document.getElementById('lab-combo-stop')?.addEventListener('click', () => game.stopComboChallenge());
  matchTraining.addEventListener('click', openTrainingOptions);
  matchRestart.addEventListener('click', () => {
    if (uiMode === 'training' && !towerModeActive) {
      game.resetTrainingFromMenu();
      closeMatchMenus();
      return;
    }
    game.stopMatch();
    closeMatchMenus();
    if (towerModeActive) {
      towerManager.retryCurrentStage();
      launchCurrentTowerStage();
    } else launchMatch();
  });
  matchSettings.addEventListener('click', () => openSettingsPanel(true, matchSettings));
  matchGuide.addEventListener('click', () => {
    const fighter = game.getMatchMenuFighter();
    if (fighter) openMoveGuide(fighter.id, fighter.awakened);
  });
  matchExit.addEventListener('click', () => {
    if (uiMode === 'online') leaveOnlineMatch();
    else exitOfflineMatch();
  });
  matchPropose.addEventListener('click', () => sendMatchLobbyAction({ type: 'lobby_return_request' }));
  document.getElementById('match-network-accept')?.addEventListener('click', () => answerReturn(true));
  document.getElementById('match-network-decline')?.addEventListener('click', () => answerReturn(false));
  window.addEventListener('keydown', event => {
    if (networkActions.hidden || listeningAction || (event.code !== 'F9' && event.code !== 'F10')) return;
    event.preventDefault();
    if (!event.repeat) answerReturn(event.code === 'F9');
  }, { capture: true });

  document.getElementById('title-btn-settings')?.addEventListener('click', event => {
    openSettingsPanel(true, event.currentTarget as HTMLElement);
    sound.select();
  });
  document.getElementById('btn-settings-reset')?.addEventListener('click', () => {
    resetSettings();
    sound.select();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-graphics]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.graphics as GraphicsQuality | undefined;
      if (!q) return;
      saveSettings({ graphics: q });
      sound.select();
    });
  });
  document.querySelectorAll<HTMLButtonElement>('[data-touch-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.touchMode as TouchControlsMode | undefined;
      if (!mode) return;
      saveSettings({ touchMode: mode });
      sound.select();
    });
  });
  document.getElementById('setting-reduce-flashes')?.addEventListener('change', (e) => {
    saveSettings({ reduceFlashes: (e.target as HTMLInputElement).checked });
  });
  document.getElementById('setting-reduce-motion')?.addEventListener('change', (e) => {
    saveSettings({ reduceMotion: (e.target as HTMLInputElement).checked });
  });
  document.getElementById('setting-haptics')?.addEventListener('change', (e) => {
    saveSettings({ haptics: (e.target as HTMLInputElement).checked });
  });
  document.getElementById('setting-ui-scale')?.addEventListener('input', (e) => {
    saveSettings({ uiScale: Number((e.target as HTMLInputElement).value) / 100 });
  });
  document.getElementById('setting-touch-scale')?.addEventListener('input', (e) => {
    saveSettings({ touchScale: Number((e.target as HTMLInputElement).value) / 100 });
  });
  document.getElementById('setting-touch-opacity')?.addEventListener('input', (e) => {
    saveSettings({ touchOpacity: Number((e.target as HTMLInputElement).value) / 100 });
  });
  document.getElementById('setting-touch-left')?.addEventListener('change', (e) => {
    saveSettings({ touchLeftHanded: (e.target as HTMLInputElement).checked });
  });
  document.getElementById('btn-touch-hud-editor')?.addEventListener('click', () => {
    openSettingsPanel(false);
    touchControls.openHudEditor();
    sound.select();
  });
  reducedEffectsBtn?.addEventListener('click', () => {
    saveSettings({ reduceMotion: !gameSettings.reduceMotion });
    sound.select();
  });

  if (titleOverlay) {
    const titleButtons = Array.from(titleOverlay.querySelectorAll<HTMLButtonElement>('.title-cta'));
    let activeTitleIdx = 0;

    const setActiveTitleIndex = (nextIdx: number, moveFocus = false, playSfx = false) => {
      if (titleButtons.length === 0) return;
      activeTitleIdx = ((nextIdx % titleButtons.length) + titleButtons.length) % titleButtons.length;
      titleButtons.forEach((btn, idx) => {
        btn.classList.toggle('is-active', idx === activeTitleIdx);
      });
      const active = titleButtons[activeTitleIdx];
      setText('title-focus-name', active.querySelector('.title-cta-main')?.textContent ?? '');
      setText('title-focus-description', active.querySelector('.title-cta-sub')?.textContent ?? '');
      if (moveFocus) titleButtons[activeTitleIdx]?.focus({ preventScroll: true });
      if (playSfx) sound.select();
    };

    titleButtons.forEach((btn, idx) => {
      btn.addEventListener('mouseenter', () => setActiveTitleIndex(idx, false, false));
      btn.addEventListener('focus', () => setActiveTitleIndex(idx, false, false));
    });


    document.getElementById('title-btn-ai')?.addEventListener('click', () => dismissTitle('ai'));
    document.getElementById('title-btn-online')?.addEventListener('click', () => dismissTitle('online'));
    document.getElementById('title-btn-training')?.addEventListener('click', () => dismissTitle('training'));
    document.getElementById('title-btn-towers')?.addEventListener('click', () => {
      dismissTitle();
      titlePanel = 'towers';
      renderTowersPanel();
      setFocusPanel('towers');
      document.getElementById('btn-towers-close')?.focus({ preventScroll: true });
    });
    document.getElementById('title-btn-armory')?.addEventListener('click', () => {
      dismissTitle();
      titlePanel = 'armory';
      setArmoryOpen(true);
      armoryCloseBtn?.focus({ preventScroll: true });
    });

    const topDialog = () => document.querySelector<HTMLDialogElement>('#mv-rewards[open], #move-guide[open], #profile-panel[open]')
      ?? (settings.dialog.open ? settings.dialog : options.dialog.open ? options.dialog : inMatchDialog.open ? inMatchDialog : null);
    const getMenuScope = () => {
      const dialog = topDialog();
      if (dialog) return dialog;
      if (game.canOpenMatchMenu()) return null;
      if (!titleOverlay.classList.contains('hidden')) return titleOverlay;
      if (!koOverlay.classList.contains('hidden')) return koOverlay;
      if (menuOverlay.classList.contains('hidden')) return null;
      if (activeMenuPanel === 'armory') return armoryPanel;
      if (activeMenuPanel === 'towers') return towersPanel;
      if (activeMenuPanel === 'keybinds') return keybindsPanel;
      return menuOverlay;
    };
    bindMenuNavigation(getMenuScope, () => {
      if (listeningAction) {
        listeningAction = null;
        renderKeybindsPanel();
        return;
      }
      const dialog = topDialog();
      if (dialog === settings.dialog) settings.close();
      else if (dialog === options.dialog) options.close();
      else if (dialog === inMatchDialog) {
        if (matchTrainingPage.hidden) closeMatchMenus();
        else inMatch.close();
      }
      else if (dialog) dialog.close();
      else if (activeMenuPanel === 'armory' && backInArmory()) return;
      else if (activeMenuPanel) closeActiveMenuPanel();
      else if (!koOverlay.classList.contains('hidden')) document.getElementById('btn-charselect')?.click();
      else if (cancelPickSlot()) return;
      else if (!menuOverlay.classList.contains('hidden')) openTitleScreen();
    }, () => listeningAction !== null, (scope, action) => {
      if (scope !== menuOverlay || menuOverlay.classList.contains('menu-online-entry')) return false;
      const id = action === 'random' ? 'menu-random-fighter' : 'btn-match-options';
      const control = document.querySelector<HTMLButtonElement>(`#${id}`)!;
      if (control.disabled || !control.getClientRects().length) return false;
      control.click();
      return true;
    }, () => openMatchMenu());

    if (!skipTitle) {
      openTitleScreen();
      setActiveTitleIndex(0, true, false);
    } else {
      game.setTitleStageMode(false);
    }
  }
}

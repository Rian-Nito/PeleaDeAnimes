import './style.css';
import { Difficulty, FighterId, FighterSkin, MatchMode } from './types';
import { FIGHTER_CONFIGS, FIGHTER_LIST } from './fighters/configs';
import { BattleGame } from './game';
import { NetManager } from './net';
import { sound } from './audio';
import { PreviewPose, PreviewVfx, runModelPreview, runVfxPreview } from './preview';
import {
  getLevelInfo,
  loadProgression,
  recordMatchOutcome,
  SessionScoreboard,
} from './progression';

// 4-angle model preview OR VFX Bloom preview route
const params = new URLSearchParams(window.location.search);
const previewModel = params.get('model') as FighterId | null;
const previewVfx = params.get('vfx') as PreviewVfx | null;
if (previewVfx) {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  runVfxPreview(canvas, previewVfx);
} else if (
  previewModel &&
  (previewModel === 'gojo' ||
    previewModel === 'whitebeard' ||
    previewModel === 'simon' ||
    previewModel === 'itadori')
) {
  const pose = (params.get('pose') as PreviewPose) || 'idle';
  const awakened = params.get('awaken') === '1';
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  runModelPreview(canvas, previewModel, pose, awakened);
} else {
  initFullGame();
}

function initFullGame() {
  let selectedP1: FighterId = 'gojo';
  let selectedP2: FighterId = 'whitebeard';
  let selectedP1Skin: FighterSkin = 'default';
  let selectedP2Skin: FighterSkin = 'default';
  let inspectedFighter: FighterId = 'gojo';
  let awakenPreview = false;
  let selectedDiff: Difficulty = 'normal';
  let uiMode: 'ai' | 'training' | 'online' = 'ai';
  let guestReady = false;

  const progression = loadProgression();
  const sessionScore: SessionScoreboard = {
    p1Wins: 0,
    p2Wins: 0,
    currentStreak: 0,
    streakHolder: null,
  };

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
  const rematchBtn = document.getElementById('btn-rematch') as HTMLButtonElement;
  const rematchNotice = document.getElementById('ko-rematch-notice')!;

  const net = new NetManager();

  function setText(id: string, text: string) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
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

  function renderKitInspector() {
    const box = document.getElementById('kit-inspector');
    if (!box) return;
    const f = FIGHTER_CONFIGS[inspectedFighter];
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
          <div class="kit-pill-top"><span>[${idx + 1}]</span><span>${s.damage > 0 ? s.damage + ' DMG' : 'UTIL'} • ${s.cooldown}s</span></div>
          <div class="kit-pill-name">${s.name}</div>
        </div>
      `
        )
        .join('')}
      <div class="kit-pill" title="${f.ultimate.quote}">
        <div class="kit-pill-top"><span style="color:#facc15">[R] ULT</span><span>${f.ultimate.damage} DMG</span></div>
        <div class="kit-pill-name" style="color:#fde047">${f.ultimate.shortName}</div>
      </div>
    `;
  }

  function showMenu() {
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

  function syncShowcase() {
    game.setMenuShowcase(selectedP1, selectedP2, awakenPreview, selectedP1Skin, selectedP2Skin);
  }

  function updateLobbyUiState() {
    diffBox.classList.toggle('hidden', uiMode !== 'ai');

    if (uiMode === 'ai') {
      p1ColLabel.textContent = 'SEU LUTADOR (P1)';
      p2ColLabel.textContent = 'OPONENTE (IA)';
      p1ReadyPill.classList.add('hidden');
      p2ReadyPill.classList.add('hidden');
      fightBtn.disabled = false;
      fightBtn.textContent = 'LUTA!';
      fightBtn.style.opacity = '1';
      return;
    }

    if (uiMode === 'training') {
      p1ColLabel.textContent = 'SEU LUTADOR (P1)';
      p2ColLabel.textContent = 'DUMMY DE TREINO (P2)';
      p1ReadyPill.classList.add('hidden');
      p2ReadyPill.classList.add('hidden');
      fightBtn.disabled = false;
      fightBtn.textContent = 'TREINAR!';
      fightBtn.style.opacity = '1';
      return;
    }

    // ONLINE P2P MODE
    p1ColLabel.textContent = net.role === 'host' ? 'VOCÊ • HOST (P1)' : 'HOST (P1)';
    p2ColLabel.textContent = net.role === 'guest' ? 'VOCÊ • CONVIDADO (P2)' : 'CONVIDADO (P2)';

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
        guestReady = false;
      } else if (net.role === 'guest') {
        selectedP1 = msg.fighter;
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
      guestReady = false;
      sound.awaken();
      showHud();
      game.startMatch({
        p1: selectedP1,
        p2: selectedP2,
        difficulty: selectedDiff,
        mode: 'online_guest',
      });
      return;
    }
    game.handleNetMessage(msg);
  };

  net.onDisconnect = () => {
    guestReady = false;
    game.stopMatch();
    showMenu();
  };

  function renderCards(
    containerId: string,
    current: FighterId,
    currentSkin: FighterSkin,
    isLockedColumn: boolean,
    onSelect: (id: FighterId) => void,
    onToggleSkin: () => void
  ) {
    const container = document.getElementById(containerId)!;
    container.innerHTML = '';
    for (const f of FIGHTER_LIST) {
      const wins = progression.fighterWins[f.id] ?? 0;
      const card = document.createElement('button');
      card.className = `fighter-card ${f.id === current ? 'selected' : ''}`;
      card.style.setProperty('--accent', f.primaryColor);
      card.style.setProperty('--accent2', f.secondaryColor);
      if (isLockedColumn) card.style.opacity = f.id === current ? '0.95' : '0.55';

      const skinBtnHtml =
        f.id === 'whitebeard'
          ? `<span class="skin-toggle-pill" style="margin-top:6px;display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:${currentSkin === 'magalhaes' ? '#f59e0b' : 'rgba(255,255,255,0.12)'};color:${currentSkin === 'magalhaes' ? '#0f172a' : '#e2e8f0'};">SKIN: ${currentSkin === 'magalhaes' ? 'MAGALHÃES 💪' : 'PADRÃO'}</span>`
          : '';

      card.innerHTML = `
      <div class="card-top">
        <span class="card-anime">${f.anime}</span>
        <span class="card-hp">${f.maxHp} HP • ${(f.maxHp / 600).toFixed(1).replace('.0', '')} BARRAS</span>
      </div>
      <div class="card-name">${f.name}</div>
      <div class="card-desc">${f.tagline}</div>
      ${skinBtnHtml}
      <div class="card-bottom-row">
        <div class="card-ult"><strong>ULT:</strong> ${f.ultimate.shortName}</div>
        <div class="card-mastery">🏆 ${wins}</div>
      </div>
    `;

      const skinPill = card.querySelector('.skin-toggle-pill');
      skinPill?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isLockedColumn) return;
        sound.select();
        onSelect(f.id);
        onToggleSkin();
        syncShowcase();
        renderAllCards();
      });

      card.addEventListener('mouseenter', () => {
        inspectedFighter = f.id;
        renderKitInspector();
      });
      card.addEventListener('click', () => {
        inspectedFighter = f.id;
        renderKitInspector();
        if (isLockedColumn) return;
        sound.select();
        onSelect(f.id);
        syncShowcase();
        renderAllCards();
      });
      container.appendChild(card);
    }
  }

  function renderAllCards() {
  const p1Locked = uiMode === 'online' && net.role === 'guest';
  const p2Locked = uiMode === 'online' && net.role === 'host';
  renderCards(
    'p1-cards',
    selectedP1,
    selectedP1Skin,
    p1Locked,
    (id) => {
      selectedP1 = id;
      if (uiMode === 'online' && net.role === 'host') {
        net.send({ type: 'lobby_select', fighter: id });
      }
    },
    () => {
      selectedP1Skin = selectedP1Skin === 'default' ? 'magalhaes' : 'default';
    }
  );
    renderCards(
      'p2-cards',
      selectedP2,
      selectedP2Skin,
      p2Locked,
      (id) => {
        selectedP2 = id;
        if (uiMode === 'online' && net.role === 'guest') {
          guestReady = false;
          net.send({ type: 'lobby_select', fighter: id });
          updateLobbyUiState();
        }
      },
      () => {
        selectedP2Skin = selectedP2Skin === 'default' ? 'magalhaes' : 'default';
      }
    );
  }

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
      net.send({ type: 'start_match', p1: selectedP1, p2: selectedP2 });
      sound.awaken();
      showHud();
      game.startMatch({
        p1: selectedP1,
        p2: selectedP2,
        difficulty: selectedDiff,
        mode: 'online_host',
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
      difficulty: selectedDiff,
      mode: uiMode === 'training' ? 'training' : 'ai',
    });
  }

  fightBtn.addEventListener('click', launchMatch);

  rematchBtn.addEventListener('click', () => {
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
    game.stopMatch();
    showMenu();
  });

  document.getElementById('btn-menu-small')?.addEventListener('click', () => {
    sound.select();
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

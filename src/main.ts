import './style.css';
import { Difficulty, FighterId } from './types';
import { FIGHTER_LIST } from './fighters/configs';
import { BattleGame } from './game';
import { NetManager } from './net';
import { sound } from './audio';
import { PreviewPose, PreviewVfx, runModelPreview, runVfxPreview } from './preview';

// 4-angle model preview OR VFX Bloom preview route
const params = new URLSearchParams(window.location.search);
const previewModel = params.get('model') as FighterId | null;
const previewVfx = params.get('vfx') as PreviewVfx | null;
if (previewVfx) {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  runVfxPreview(canvas, previewVfx);
} else if (previewModel && (previewModel === 'gojo' || previewModel === 'whitebeard' || previewModel === 'simon')) {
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
let selectedDiff: Difficulty = 'normal';
let uiMode: 'ai' | 'training' | 'online' = 'ai';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const menuOverlay = document.getElementById('menu-overlay')!;
const hudEl = document.getElementById('hud')!;
const koOverlay = document.getElementById('ko-overlay')!;
const onlinePanel = document.getElementById('online-panel')!;
const onlineStatus = document.getElementById('online-status')!;
const roomCodeBox = document.getElementById('room-code-box')!;
const roomCodeValue = document.getElementById('room-code-value')!;
const inputRoomCode = document.getElementById('input-room-code') as HTMLInputElement;
const fightBtn = document.getElementById('btn-fight') as HTMLButtonElement;

const net = new NetManager();

function showMenu() {
  menuOverlay.classList.remove('hidden');
  menuOverlay.classList.add('active');
  hudEl.classList.add('hidden');
  koOverlay.classList.add('hidden');
}

function showHud() {
  menuOverlay.classList.add('hidden');
  menuOverlay.classList.remove('active');
  koOverlay.classList.add('hidden');
  hudEl.classList.remove('hidden');
}

function showKO(winner: string, subtitle: string) {
  const winEl = document.getElementById('ko-winner');
  const subEl = document.getElementById('ko-sub');
  if (winEl) winEl.textContent = winner;
  if (subEl) subEl.textContent = subtitle;
  koOverlay.classList.remove('hidden');
}

const game = new BattleGame(canvas, showKO, showMenu, net);

net.onStatus = (text, isReady) => {
  onlineStatus.textContent = text;
  onlineStatus.style.color = isReady ? '#4ade80' : '#38bdf8';
  if (net.role === 'host' && net.roomCode) {
    roomCodeBox.classList.remove('hidden');
    roomCodeValue.textContent = net.roomCode;
  }
  updateFightButtonState();
};

net.onMessage = (msg) => {
  if (msg.type === 'lobby_select') {
    if (net.role === 'host') selectedP2 = msg.fighter;
    else if (net.role === 'guest') selectedP1 = msg.fighter;
    renderAllCards();
    return;
  }
  if (msg.type === 'start_match' && net.role === 'guest') {
    selectedP1 = msg.p1;
    selectedP2 = msg.p2;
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
  game.stopMatch();
  showMenu();
  updateFightButtonState();
};

function updateFightButtonState() {
  if (uiMode === 'ai' || uiMode === 'training') {
    fightBtn.disabled = false;
    fightBtn.textContent = uiMode === 'training' ? 'TREINAR!' : 'LUTA!';
    fightBtn.style.opacity = '1';
    return;
  }
  if (net.role === 'host' && net.connected) {
    fightBtn.disabled = false;
    fightBtn.textContent = 'INICIAR LUTA ONLINE!';
    fightBtn.style.opacity = '1';
  } else if (net.role === 'guest' && net.connected) {
    fightBtn.disabled = true;
    fightBtn.textContent = 'AGUARDANDO HOST...';
    fightBtn.style.opacity = '0.65';
  } else {
    fightBtn.disabled = true;
    fightBtn.textContent = 'CONECTE UMA SALA';
    fightBtn.style.opacity = '0.5';
  }
}

function renderCards(containerId: string, current: FighterId, onSelect: (id: FighterId) => void) {
  const container = document.getElementById(containerId)!;
  container.innerHTML = '';
  for (const f of FIGHTER_LIST) {
    const card = document.createElement('button');
    card.className = `fighter-card ${f.id === current ? 'selected' : ''}`;
    card.style.setProperty('--accent', f.primaryColor);
    card.style.setProperty('--accent2', f.secondaryColor);
    card.innerHTML = `
      <div class="card-top">
        <span class="card-anime">${f.anime}</span>
        <span class="card-hp">${f.maxHp} HP • ${(f.maxHp / 800).toFixed(1).replace('.0', '')} BARRAS</span>
      </div>
      <div class="card-name">${f.name}</div>
      <div class="card-desc">${f.tagline}</div>
      <div class="card-ult"><strong>ULT:</strong> ${f.ultimate.shortName}</div>
    `;
    card.addEventListener('click', () => {
      sound.select();
      onSelect(f.id);
      renderAllCards();
    });
    container.appendChild(card);
  }
}

function renderAllCards() {
  renderCards('p1-cards', selectedP1, (id) => {
    if (uiMode === 'online' && net.role === 'guest') return; // Guest picks P2
    selectedP1 = id;
    if (uiMode === 'online' && net.role === 'host') {
      net.send({ type: 'lobby_select', fighter: id });
    }
  });
  renderCards('p2-cards', selectedP2, (id) => {
    if (uiMode === 'online' && net.role === 'host') return; // Host picks P1
    selectedP2 = id;
    if (uiMode === 'online' && net.role === 'guest') {
      net.send({ type: 'lobby_select', fighter: id });
    }
  });
}

renderAllCards();
updateFightButtonState();

// Mode Tabs (VS IA vs TREINO vs ONLINE P2P)
document.querySelectorAll<HTMLButtonElement>('.mode-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    sound.select();
    uiMode = tab.dataset.mode as 'ai' | 'training' | 'online';
    document.querySelectorAll('.mode-tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    onlinePanel.classList.toggle('hidden', uiMode !== 'online');
    if (uiMode !== 'online') {
      net.disconnect();
      roomCodeBox.classList.add('hidden');
    }
    updateFightButtonState();
  });
});

document.getElementById('btn-create-room')?.addEventListener('click', () => {
  sound.select();
  net.createRoom();
});

document.getElementById('btn-join-room')?.addEventListener('click', () => {
  sound.select();
  net.joinRoom(inputRoomCode.value);
});

document.getElementById('btn-copy-code')?.addEventListener('click', () => {
  if (net.roomCode) {
    navigator.clipboard?.writeText(net.roomCode).catch(() => {});
    onlineStatus.textContent = `Código ${net.roomCode} copiado! Mande pro seu amigo.`;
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
    if (net.role !== 'host' || !net.connected) return;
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
    difficulty: selectedDiff,
    mode: uiMode === 'training' ? 'training' : 'ai',
  });
}

fightBtn.addEventListener('click', launchMatch);
document.getElementById('btn-rematch')?.addEventListener('click', launchMatch);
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
}

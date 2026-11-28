import './style.css';
import { Difficulty, FighterId } from './types';
import { FIGHTER_LIST } from './fighters/configs';
import { BattleGame } from './game';
import { sound } from './audio';

let selectedP1: FighterId = 'gojo';
let selectedP2: FighterId = 'whitebeard';
let selectedDiff: Difficulty = 'normal';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const menuOverlay = document.getElementById('menu-overlay')!;
const hudEl = document.getElementById('hud')!;
const koOverlay = document.getElementById('ko-overlay')!;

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

const game = new BattleGame(canvas, showKO, showMenu);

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
        <span class="card-hp">${f.maxHp} HP</span>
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
  renderCards('p1-cards', selectedP1, (id) => (selectedP1 = id));
  renderCards('p2-cards', selectedP2, (id) => (selectedP2 = id));
}

renderAllCards();

document.querySelectorAll<HTMLButtonElement>('.diff-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.select();
    selectedDiff = btn.dataset.diff as Difficulty;
    document.querySelectorAll('.diff-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

function launchMatch() {
  sound.awaken();
  showHud();
  game.startMatch({
    p1: selectedP1,
    p2: selectedP2,
    difficulty: selectedDiff,
  });
}

document.getElementById('btn-fight')?.addEventListener('click', launchMatch);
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

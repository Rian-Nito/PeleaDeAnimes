import { FIGHTER_CONFIGS } from '../fighters/configs';
import { getPortraitUrl } from './portraits';
import type { EventSeries, EventTeam } from '../engine/tournamentPresentation';

export function renderEventCard(series: EventSeries, teams: [EventTeam, EventTeam], spectator: boolean) {
  const card = document.getElementById('event-intro');
  const board = document.getElementById('event-board');
  if (!card || !board) return;
  const score = `${series.format.toUpperCase()} · ${series.score.join(' — ')}`;
  card.querySelector('.event-intro-score')!.textContent = `Luta ${series.game} · ${score}`;
  board.querySelector('.event-board-score')!.textContent = score;
  for (const side of [0, 1] as const) {
    const team = teams[side];
    const info = card.querySelector<HTMLElement>(`[data-event-team="${side}"]`)!;
    const leader = info.querySelector<HTMLImageElement>('.event-leader')!;
    const assist = info.querySelector<HTMLImageElement>('.event-assist')!;
    leader.src = getPortraitUrl(team.leader, team.skin);
    assist.src = getPortraitUrl(team.assist);
    info.querySelector('.event-player')!.textContent = team.player;
    info.querySelector('.event-fighter')!.textContent = FIGHTER_CONFIGS[team.leader].name;
    info.querySelector('.event-support-name')!.textContent = FIGHTER_CONFIGS[team.assist].name;
    board.querySelector(`[data-event-player="${side}"]`)!.textContent = team.player;
  }
  const hud = document.getElementById('hud')!;
  const toggle = document.querySelector<HTMLButtonElement>('#event-broadcast-toggle')!;
  toggle.hidden = !spectator;
  toggle.setAttribute('aria-pressed', String(spectator && hud.classList.contains('broadcast-view')));
}

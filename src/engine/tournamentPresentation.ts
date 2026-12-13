import type { FighterId, FighterSkin } from '../types';

export type EventTeam = {
  player: string;
  leader: FighterId;
  assist: FighterId;
  skin: FighterSkin;
};

export interface EventSeries {
  format: 'ft2' | 'ft3';
  score: [number, number];
  players: [string, string];
  game: number;
}

export const EVENT_INTRO_SECONDS = 2;
export const FINISH_SECONDS = 0.8;
export const FINISH_VISUAL_RATE = 0.25;

export const MIRROR_PALETTES: Record<FighterId, string> = {
  gojo: 'mv_palette_crimson', whitebeard: 'mv_palette_arctic', simon: 'mv_palette_sunset',
  itadori: 'mv_palette_ocean', gyro: 'mv_palette_imperial', sasuke: 'mv_palette_emerald',
};

type LogEntry = { tick: number; side: 0 | 1; kind: string; data?: unknown };

export class MatchInputLog {
  private readonly entries: LogEntry[] = [];
  private readonly motion: [string, string] = ['', ''];
  private tick = 0;
  private readonly limit = 40_000;
  private dropped = 0;

  constructor(private readonly series: EventSeries, private readonly teams: [EventTeam, EventTeam]) {}

  advance() { this.tick++; }

  record(side: 0 | 1, kind: string, data?: unknown) {
    if (this.entries.length < this.limit) this.entries.push({ tick: this.tick, side, kind, data });
    else this.dropped++;
  }

  recordMotion(side: 0 | 1, x: number, z: number, guard: boolean) {
    const vector = [Math.round(x * 100), Math.round(z * 100), guard ? 1 : 0];
    const key = vector.join(',');
    if (this.motion[side] === key) return;
    this.motion[side] = key;
    this.record(side, 'movement', vector);
  }

  serialize() {
    return JSON.stringify({
      version: 1, tickRate: 60, series: this.series, teams: this.teams, dropped: this.dropped, entries: this.entries,
    });
  }
}

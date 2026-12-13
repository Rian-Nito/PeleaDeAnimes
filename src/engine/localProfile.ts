import type { FighterId } from '../types';
import type { BoxId } from '../cosmetics/multiverseLoot';

export const FIGHTER_IDS: readonly FighterId[] = ['gojo', 'whitebeard', 'simon', 'itadori', 'gyro', 'sasuke'];
export const MAX_LOCAL_XP = Math.floor(Number.MAX_SAFE_INTEGER / 4);
const dayFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });

export function profileDay(now: Date) { return dayFormatter.format(now); }

export function profileWeek(day: string) {
  const monday = new Date(day + 'T12:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  return monday.toISOString().slice(0, 10);
}

export function cycleIndex(day: string) { return Math.floor(Date.parse(day + 'T00:00:00Z') / 86_400_000); }

export function safeCount(value: unknown, max = Number.MAX_SAFE_INTEGER) {
  return typeof value === 'number' && Number.isSafeInteger(value) ? Math.max(0, Math.min(max, value)) : 0;
}

export function validDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
}

export function xpForNextLevel(level: number) { return Math.min(500, 250 + Math.max(0, level - 9) * 25); }

export function xpAtLevel(level: number) {
  const steps = Math.max(0, level - 1);
  const rising = Math.max(0, Math.min(9, steps - 9));
  return 250 * Math.min(steps, 9) + rising * 250 + 25 * rising * (rising + 1) / 2 + Math.max(0, steps - 18) * 500;
}

export function localLevel(xp: number) {
  xp = safeCount(xp, MAX_LOCAL_XP);
  let level = 1 + Math.floor(Math.max(0, xp - xpAtLevel(19)) / 500);
  if (xp >= xpAtLevel(19)) level += 18;
  else while (xp >= xpAtLevel(level + 1)) level++;
  return { level, currentXp: xp - xpAtLevel(level), nextLevelXp: xpForNextLevel(level) };
}

export function migrateLegacyXp(xp: number) {
  const original = safeCount(xp, MAX_LOCAL_XP);
  const level = 1 + Math.floor(original / 250);
  return Math.min(MAX_LOCAL_XP, xpAtLevel(level) + Math.floor((original % 250) * xpForNextLevel(level) / 250));
}

export const LEVEL_REWARDS = [
  { level: 3, label: 'Emblema Lutador Promissor' },
  { level: 5, label: 'Paleta Carmesim', item: 'mv_palette_crimson' },
  { level: 10, label: 'Uma peça à escolha' },
  { level: 15, label: 'Emblema Imperador Crossover e Caixa Prata', box: 'silver' },
  { level: 25, label: 'Um cosmético à escolha' },
] as const satisfies readonly { level: number; label: string; item?: string; box?: BoxId }[];

export type ProfileMode = 'ai' | 'expedition' | 'online';
export const PROFILE_MODES: readonly ProfileMode[] = ['ai', 'expedition', 'online'];
export const PROFILE_MODE_NAMES: Record<ProfileMode, string> = { ai: 'Contra a IA', expedition: 'Multiverso', online: 'Online casual' };
type Results = { matches: number; wins: number };
export type FighterMilestones = { signature: boolean; awakenedWin: boolean; drills: number };
export interface LocalProfile {
  version: 1;
  legacyXp: number;
  levels: number[];
  choices: Partial<Record<10 | 25, string>>;
  modes: Record<ProfileMode, Results>;
  fighters: Partial<Record<FighterId, Results>>;
  trails: Partial<Record<FighterId, FighterMilestones>>;
  trailRewards: FighterId[];
  clears: string[];
  day: string;
  pveXp: number;
  repeats: Record<string, number>;
  week: string;
  weeklyWins: number;
  weeklyModes: ProfileMode[];
  weeklyStages: string[];
  weeklyPaid: number[];
}

const readResults = (row?: Results) => ({ matches: safeCount(row?.matches), wins: Math.min(safeCount(row?.wins), safeCount(row?.matches)) });
const worldKey = /^tower_[a-z0-9_]+$/;
const stageKey = /^tower_[a-z0-9_]+:[1-9]\d*$/;
const unique = <T>(values: T[]) => [...new Set(values)];
const readKeys = (values: unknown, pattern: RegExp) => Array.isArray(values)
  ? unique(values.filter((value): value is string => typeof value === 'string' && pattern.test(value))) : [];

export function readLocalProfile(raw?: Partial<LocalProfile>, now = new Date()): LocalProfile {
  const today = profileDay(now);
  const day = validDay(raw?.day) && raw.day >= today ? raw.day : today;
  const currentWeek = profileWeek(day);
  const week = validDay(raw?.week) && raw.week >= currentWeek ? raw.week : currentWeek;
  const keepDay = raw?.day === day;
  const keepWeek = raw?.week === week;
  const choices: LocalProfile['choices'] = {};
  for (const level of [10, 25] as const) {
    const item = raw?.choices?.[level];
    if (typeof item === 'string' && /^[a-z0-9_]+$/.test(item)) choices[level] = item;
  }
  const fighters: LocalProfile['fighters'] = {};
  const trails: LocalProfile['trails'] = {};
  for (const id of FIGHTER_IDS) {
    const stats = raw?.fighters?.[id];
    if (stats) fighters[id] = readResults(stats);
    const trail = raw?.trails?.[id];
    if (trail) trails[id] = { signature: trail.signature === true, awakenedWin: trail.awakenedWin === true, drills: safeCount(trail.drills, 7) };
  }
  return {
    version: 1, legacyXp: safeCount(raw?.legacyXp),
    levels: Array.isArray(raw?.levels) ? unique(raw.levels.filter(n => LEVEL_REWARDS.some(reward => reward.level === n))) : [],
    choices, fighters, trails, clears: readKeys(raw?.clears, worldKey),
    trailRewards: Array.isArray(raw?.trailRewards) ? FIGHTER_IDS.filter(id => raw.trailRewards?.includes(id)) : [],
    modes: { ai: readResults(raw?.modes?.ai), expedition: readResults(raw?.modes?.expedition), online: readResults(raw?.modes?.online) },
    day, pveXp: keepDay ? safeCount(raw?.pveXp, 400) : 0,
    repeats: keepDay ? Object.fromEntries(Object.entries(raw?.repeats ?? {}).filter(([key]) => /^[a-z0-9_:.-]{1,100}$/.test(key)).map(([key, count]) => [key, safeCount(count, 6)])) : {},
    week, weeklyWins: keepWeek ? safeCount(raw?.weeklyWins, 8) : 0,
    weeklyStages: keepWeek ? readKeys(raw?.weeklyStages, stageKey) : [],
    weeklyModes: keepWeek && Array.isArray(raw?.weeklyModes) ? PROFILE_MODES.filter(mode => raw.weeklyModes?.includes(mode)) : [],
    weeklyPaid: keepWeek && Array.isArray(raw?.weeklyPaid) ? unique(raw.weeklyPaid.filter(n => n === 0 || n === 1)) : [],
  };
}

export interface MatchObservation {
  participated: boolean;
  grabs: number;
  signature: FighterId[];
  awakened: FighterId[];
}

export function blankObservation(): MatchObservation {
  return { participated: false, grabs: 0, signature: [], awakened: [] };
}

export function weeklyMissions(profile: LocalProfile) {
  const week = Math.floor(cycleIndex(profile.week) / 7);
  const winGoal = week % 2 === 0 ? 6 : 8;
  const stageGoal = week % 2 === 0 ? 4 : 3;
  return [
    { label: `Vença ${winGoal} lutas em dois modos`, progress: `${Math.min(winGoal, profile.weeklyWins)}/${winGoal} lutas · ${Math.min(2, profile.weeklyModes.length)}/2 modos`, done: profile.weeklyWins >= winGoal && profile.weeklyModes.length >= 2, xp: 250 },
    { label: `Vença ${stageGoal} etapas diferentes`, progress: `${Math.min(stageGoal, profile.weeklyStages.length)}/${stageGoal}`, done: profile.weeklyStages.length >= stageGoal, xp: 200 },
  ];
}

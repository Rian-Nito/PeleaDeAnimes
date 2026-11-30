import { Difficulty, FighterId, MatchMode } from './types';

const STORAGE_KEY = 'ab3d_progression_v1';

export interface PlayerProgression {
  xp: number;
  totalWins: number;
  totalMatches: number;
  bestStreak: number;
  fighterWins: Record<FighterId, number>;
}

export interface SessionScoreboard {
  p1Wins: number;
  p2Wins: number;
  currentStreak: number;
  streakHolder: 'p1' | 'p2' | null;
}

const RANK_TIERS = [
  { minLevel: 1, title: 'Novato da Arena', color: '#94a3b8' },
  { minLevel: 3, title: 'Lutador Promissor', color: '#38bdf8' },
  { minLevel: 6, title: 'Guerreiro Classe S', color: '#10b981' },
  { minLevel: 10, title: 'Comandante Supremo', color: '#a855f7' },
  { minLevel: 15, title: 'Imperador Crossover', color: '#f59e0b' },
  { minLevel: 22, title: 'Lenda dos Animes', color: '#ef4444' },
];

export const XP_PER_LEVEL = 250;

export function loadProgression(): PlayerProgression {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerProgression>;
      return {
        xp: parsed.xp ?? 0,
        totalWins: parsed.totalWins ?? 0,
        totalMatches: parsed.totalMatches ?? 0,
        bestStreak: parsed.bestStreak ?? 0,
        fighterWins: {
          gojo: parsed.fighterWins?.gojo ?? 0,
          whitebeard: parsed.fighterWins?.whitebeard ?? 0,
          simon: parsed.fighterWins?.simon ?? 0,
          itadori: parsed.fighterWins?.itadori ?? 0,
        },
      };
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
  return {
    xp: 0,
    totalWins: 0,
    totalMatches: 0,
    bestStreak: 0,
    fighterWins: { gojo: 0, whitebeard: 0, simon: 0, itadori: 0 },
  };
}

export function saveProgression(prog: PlayerProgression) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prog));
  } catch {
    // ignore storage errors
  }
}

export function getLevelInfo(xp: number): {
  level: number;
  currentXp: number;
  nextLevelXp: number;
  pct: number;
  rankTitle: string;
  rankColor: string;
} {
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const currentXp = xp % XP_PER_LEVEL;
  let rank = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (level >= tier.minLevel) rank = tier;
  }
  return {
    level,
    currentXp,
    nextLevelXp: XP_PER_LEVEL,
    pct: Math.min(100, Math.round((currentXp / XP_PER_LEVEL) * 100)),
    rankTitle: rank.title,
    rankColor: rank.color,
  };
}

export function recordMatchOutcome(
  prog: PlayerProgression,
  session: SessionScoreboard,
  opts: {
    winnerSlot: 0 | 1;
    localSlot: 0 | 1;
    p1Fighter: FighterId;
    p2Fighter: FighterId;
    mode: MatchMode;
    difficulty: Difficulty;
  }
): { xpGained: number; leveledUp: boolean; newLevel: number } {
  const prevLevel = getLevelInfo(prog.xp).level;

  if (opts.winnerSlot === 0) {
    session.p1Wins++;
    session.currentStreak = session.streakHolder === 'p1' ? session.currentStreak + 1 : 1;
    session.streakHolder = 'p1';
  } else {
    session.p2Wins++;
    session.currentStreak = session.streakHolder === 'p2' ? session.currentStreak + 1 : 1;
    session.streakHolder = 'p2';
  }

  const localWon = opts.winnerSlot === opts.localSlot;
  const localFighter = opts.localSlot === 0 ? opts.p1Fighter : opts.p2Fighter;

  prog.totalMatches++;
  let xpGained = 45; // Participation base XP

  if (localWon) {
    prog.totalWins++;
    prog.fighterWins[localFighter] = (prog.fighterWins[localFighter] ?? 0) + 1;
    xpGained = 120;
    if (opts.mode === 'ai' && opts.difficulty === 'hard') xpGained += 40;
    else if (opts.mode === 'online_host' || opts.mode === 'online_guest') xpGained += 35;
    if (session.currentStreak >= 2) {
      xpGained += Math.min(75, (session.currentStreak - 1) * 20);
    }
    if (session.currentStreak > prog.bestStreak) {
      prog.bestStreak = session.currentStreak;
    }
  }

  prog.xp += xpGained;
  saveProgression(prog);

  const newLevel = getLevelInfo(prog.xp).level;
  return {
    xpGained,
    leveledUp: newLevel > prevLevel,
    newLevel,
  };
}
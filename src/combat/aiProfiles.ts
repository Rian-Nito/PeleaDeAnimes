import type { FighterId } from '../types';

interface FighterAIProfile {
  spacing: number;
  ranged: number;
  dash: number;
  awakenDistance: number;
  saveStormAboveEnemyHp: number;
  coverWithAssist: boolean;
  preferMeleeAtReach?: boolean;
  interceptDash?: boolean;
}

export const FIGHTER_AI_PROFILES: Record<FighterId, FighterAIProfile> = {
  gojo: { spacing: 3.2, ranged: 7, dash: 11, awakenDistance: 8, saveStormAboveEnemyHp: 0.5, coverWithAssist: true },
  whitebeard: { spacing: 4.1, ranged: 4.4, dash: 9.5, awakenDistance: 6.5, saveStormAboveEnemyHp: 0.5, coverWithAssist: true, preferMeleeAtReach: true, interceptDash: true },
  simon: { spacing: 2.8, ranged: 2.8, dash: 9, awakenDistance: 6.5, saveStormAboveEnemyHp: 0.45, coverWithAssist: false },
  itadori: { spacing: 2.9, ranged: 2.9, dash: 8.5, awakenDistance: 6, saveStormAboveEnemyHp: 0.55, coverWithAssist: false, interceptDash: true },
  gyro: { spacing: 3.2, ranged: 7.5, dash: 12, awakenDistance: 8, saveStormAboveEnemyHp: 0.45, coverWithAssist: true },
  sasuke: { spacing: 2.9, ranged: 4, dash: 10, awakenDistance: 7, saveStormAboveEnemyHp: 0.8, coverWithAssist: false },
};

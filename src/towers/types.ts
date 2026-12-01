import { Difficulty, FighterId } from '../types';

export type TowerModifierId =
  | 'none'
  | 'storm_surge'
  | 'heavy_impact'
  | 'guard_pressure'
  | 'awakened_boss';

export interface TowerModifier {
  id: TowerModifierId;
  label: string;
  description: string;
  accentColor: string;
  /** Multiplicador de ganho de barra Storm para ambos ou alvo */
  stormGainMult?: number;
  /** Multiplicador de dano em golpes pesados */
  heavyDamageMult?: number;
  /** Multiplicador de dano de guarda (quebra de postura mais rápida) */
  guardDamageMult?: number;
  /** Se verdadeiro, o oponente inicia já em Awakening na luta */
  opponentStartsAwakened?: boolean;
}

export interface TowerStage {
  stageNumber: number;
  title: string;
  opponentId: FighterId;
  difficulty: Difficulty;
  modifierId: TowerModifierId;
  isFinalBoss?: boolean;
  /** Multiplicador opcional de HP do oponente (ex: 1.25 no boss final) */
  opponentHpMult?: number;
  /** Multiplicador opcional de dano do oponente */
  opponentDamageMult?: number;
}

export interface TowerDefinition {
  id: string;
  name: string;
  subtitle: string;
  themeColor: string;
  /** Tempo restante de rotação/janela da torre (em segundos, visual tipo MK11) */
  rotationSeconds: number;
  recommendedFighter?: FighterId;
  rewardGearIds: string[];
  bonusXpOnClear: number;
  stages: TowerStage[];
}

export interface TowerRunState {
  towerId: string;
  currentStageIndex: number;
  winsInRun: number;
  attemptsUsed: number;
  completed: boolean;
  claimedGearIds: string[];
  bonusXpAwarded: number;
}
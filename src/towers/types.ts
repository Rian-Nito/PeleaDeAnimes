import { Difficulty, FighterId, FighterSkin, TowerFighterEffects, TowerModifierId } from '../types';

export type { TowerModifierId } from '../types';

export interface TowerModifier {
  id: TowerModifierId;
  label: string;
  icon: string;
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
  /** Puxa suavemente ambos os lutadores para o ponto médio da arena. */
  magnetism?: boolean;
  mirrorControls?: boolean;
  elasticGravity?: boolean;
  stormShuffle?: boolean;
  fighter?: FighterId;
  rarity?: 'rare' | 'epic' | 'legendary';
  fighterEffects?: TowerFighterEffects;
}

export interface TowerStage {
  stageNumber: number;
  title: string;
  opponentId: FighterId;
  opponentSkin?: FighterSkin;
  difficulty: Difficulty;
  modifierId: TowerModifierId;
  isFinalBoss?: boolean;
  controlResistant?: boolean;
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
  permanent?: boolean;
  arenaRadius?: number;
  blackFlashFinisher?: boolean;
  recommendedFighter?: FighterId;
  rewardGearIds: string[];
  rewardSkin?: Exclude<FighterSkin, 'default'>;
  bonusXpOnClear: number;
  stages: TowerStage[];
  /** Pool de modificadores reais sorteados uma vez por andar e mantidos na revanche. */
  modifierPool?: TowerModifierId[];
  /** One anomaly is independently selected at the beginning of each round. */
  roundAnomalyPool?: TowerModifierId[];
}

export interface TowerRunState {
  towerId: string;
  currentStageIndex: number;
  activeModifierId: TowerModifierId;
  playerModifierId?: TowerModifierId;
  winsInRun: number;
  attemptsUsed: number;
  completed: boolean;
  claimedGearIds: string[];
  bonusXpAwarded: number;
  rotationXpMultiplier: number;
}

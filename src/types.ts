export type FighterId = 'gojo' | 'whitebeard' | 'simon' | 'itadori';

export type ComboRoute = 'neutral' | 'up' | 'down';

export interface ComboCancelWindow {
  afterStartup: number;
  duration: number;
  toSkill?: boolean;
  toDash?: boolean;
  toM1?: boolean;
  requiresHit: boolean;
}

export interface ComboStepData {
  startupMultiplier: number;
  totalMultiplier: number;
  hitstunMultiplier: number;
  guardDamageMultiplier: number;
  hitboxRadius: number;
  knockbackX: number;
  knockbackY: number;
  whiffRecovery: number;
  blockRecovery: number;
  blockPushback: number;
  cancelWindow?: ComboCancelWindow;
}

export interface ComboRouteData {
  steps: [ComboStepData, ComboStepData, ComboStepData, ComboStepData];
}

export type Difficulty = 'easy' | 'normal' | 'hard';

export type FighterSkin = 'default' | 'magalhaes';

export interface ActiveTowerStageRules {
  towerId: string;
  stageNumber: number;
  totalStages: number;
  stageTitle: string;
  modifierLabel: string;
  isFinalBoss?: boolean;
  opponentHpMult?: number;
  opponentDamageMult?: number;
  stormGainMult?: number;
  heavyDamageMult?: number;
  guardDamageMult?: number;
  opponentStartsAwakened?: boolean;
}

export interface MatchConfig {
  p1: FighterId;
  p2: FighterId;
  p1Skin?: FighterSkin;
  p2Skin?: FighterSkin;
  p1AssistId?: FighterId;
  p2AssistId?: FighterId;
  difficulty: Difficulty;
  mode?: MatchMode;
  p1Loadout?: FighterLoadout; p2Loadout?: FighterLoadout;
  towerRules?: ActiveTowerStageRules;
}

export type GearSlot = 'head' | 'torso' | 'body' | 'weapon';
export type GearRarity = 'common' | 'rare' | 'epic' | 'mythic';

export interface GearItem {
  id: string;
  fighterId: FighterId;
  slot: GearSlot;
  name: string;
  setName: string;
  rarity: GearRarity;
  colorHex: number;
  secondaryHex?: number;
  emissiveHex?: number;
  metalness?: number;
  roughness?: number;
  /** ID opcional em GEAR_MESH_FACTORIES para substituir a geometria 3D padrão do slot */
  meshId?: string;
}

export type FighterLoadout = Record<GearSlot, string | null>;
export interface SkillDef {
  id: string;
  name: string;
  cooldown: number;
  damage: number;
  range: number;
  hitbox: HitboxDefinition;
  projectileRadius?: number;
  description: string;
  color: number;
  startup: number;
  recovery: number;
}

export type HitboxDefinition =
  | { shape: 'sphere'; radius: number; offsetY?: number }
  | { shape: 'capsule'; radius: number; range: number; offsetY?: number };

export interface FrameData {
  lightStartup: number;
  lightTotal: number;
  heavyStartup: number;
  heavyTotal: number;
  hitstunLight: number;
  guardDamageLight: number;
  guardDamageHeavy: number;
  meleeRange: number;
  hasBrawlerArmor?: boolean;
}
export interface UltimateDef {
  name: string;
  shortName: string;
  quote: string;
  damage: number;
  duration: number;
  colorHex: number;
  hitbox: HitboxDefinition;
}
export interface FighterConfig {
  id: FighterId;
  name: string;
  anime: string;
  title: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  accentHex: number;
  secondaryHex: number;
  maxHp: number;
  moveSpeed: number;
  scale: number;
  attackDamage: number;
  frameData: FrameData;
  attackRoutes: Record<ComboRoute, ComboRouteData>;
  skills: [SkillDef, SkillDef, SkillDef, SkillDef];
  awakenedSkills?: [SkillDef, SkillDef, SkillDef, SkillDef];
  awakening: {
    name: string;
    quote: string;
    duration: number;
    speedMult: number;
    damageMult: number;
    cooldownMult: number;
    colorHex: number;
  };
  ultimate: UltimateDef;
  awakenedUltimate?: UltimateDef;
}

export type ActionState =
  | 'idle'
  | 'move'
  | 'jump'
  | 'dash'
  | 'attack'
  | 'skill'
  | 'ultimate'
  | 'awakening'
  | 'block'
  | 'hitstun'
  | 'knockdown'
  | 'getup';

export type MatchMode = 'ai' | 'training' | 'online_host' | 'online_guest';

export type TrainingDummyMode = 'stand' | 'block' | 'counter' | 'attack';

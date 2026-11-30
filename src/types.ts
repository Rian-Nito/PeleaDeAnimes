export type FighterId = 'gojo' | 'whitebeard' | 'simon' | 'itadori';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type FighterSkin = 'default' | 'magalhaes';

export interface MatchConfig {
  p1: FighterId;
  p2: FighterId;
  p1Skin?: FighterSkin;
  p2Skin?: FighterSkin;
  difficulty: Difficulty;
  mode?: MatchMode;
  p1Loadout?: FighterLoadout; p2Loadout?: FighterLoadout;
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
  /** Permite alternar peças especiais do rig (ex: óculos e barra de supino do Magalhães) */
  variantTag?: 'default' | 'magal';
}

export type FighterLoadout = Record<GearSlot, string | null>;
export interface SkillDef {
  id: string;
  name: string;
  cooldown: number;
  damage: number;
  range: number;
  description: string;
  color: number;
  startup: number;
  recovery: number;
}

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


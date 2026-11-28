export type FighterId = 'gojo' | 'whitebeard' | 'simon';

export type Difficulty = 'training' | 'easy' | 'normal' | 'hard';

export interface SkillDef {
  id: string;
  name: string;
  cooldown: number;
  damage: number;
  range: number;
  description: string;
  color: number;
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
  attackRange: number;
  skills: [SkillDef, SkillDef, SkillDef, SkillDef];
  awakening: {
    name: string;
    quote: string;
    duration: number;
    speedMult: number;
    damageMult: number;
    cooldownMult: number;
    colorHex: number;
    skills?: [SkillDef, SkillDef, SkillDef, SkillDef];
  };
  ultimate: {
    name: string;
    shortName: string;
    quote: string;
    damage: number;
    duration: number;
    colorHex: number;
  };
}

export type ActionState =
  | 'idle'
  | 'move'
  | 'jump'
  | 'dash'
  | 'attack'
  | 'block'
  | 'hitstun'
  | 'knockdown'
  | 'skill'
  | 'awakening'
  | 'ultimate';

export interface MatchConfig {
  p1: FighterId;
  p2: FighterId;
  difficulty: Difficulty;
}

import type { PaletteChannels } from './cosmetics/paletteChannels';

export type FighterId = 'gojo' | 'whitebeard' | 'simon' | 'itadori' | 'gyro' | 'sasuke';

export type TowerModifierId =
  | 'none'
  | 'storm_surge'
  | 'heavy_impact'
  | 'guard_pressure'
  | 'awakened_boss'
  | 'magnetism'
  | 'mirror_controls'
  | 'elastic_gravity'
  | 'storm_shuffle'
  | 'uchiha_reflexes'
  | 'perfect_lightning'
  | 'dragons_breath'
  | 'serpent_vitality'
  | 'curse_amplification'
  | 'heavenly_wrath';

export interface TowerFighterEffects {
  insightSeconds?: number;
  perfectChargeDamageMult?: number;
  fireRadiusMult?: number;
  healingMult?: number;
  awakeningStormGainMult?: number;
  preparedUltimateDamageMult?: number;
}

export type ComboRoute = 'neutral' | 'up' | 'down';
export type CombatToastCue = 'combat_insight';

export interface ComboCancelWindow {
  afterStartup: number;
  afterEvent?: string;
  duration: number;
  toSkill?: boolean;
  toDash?: boolean;
  toM1?: boolean;
  toAssist?: boolean;
  toUltimate?: boolean;
  ultimateAfterStartup?: number;
  m1RequiresHit?: boolean;
  afterConfirmedEvent?: boolean;
  dashRequiresAirborneTarget?: boolean;
  requiresHit: boolean;
}

export interface ComboHitEvent {
  id: string;
  /** Fraction of the interval between startup and the end of the step. */
  at: number;
  /** Active window in seconds. Without a duration, sample once on entry. */
  activeFor?: number;
  weight: number;
  hitbox?: HitboxDefinition;
  knockbackScale?: number;
  swingScale?: number;
  swingTilt?: number;
  swingYaw?: number;
  impactSparks?: number;
  impactEffect?: 'divergent' | 'blackFlash' | 'cursedPulse' | 'repulsion' | 'seismic' | 'spiralDrive' | 'blueDraw'
    | 'serpentBind' | 'senbon' | 'hebiKick' | 'hebiRead' | 'hebiLightning';
  hitstop?: number;
  feelScale?: number;
  reachBonus?: number;
  /** True also permits held guard to continue the string. Clean requires a confirmed hit. */
  requiresPriorHit?: boolean | 'clean';
}

export type ComboPose = {
  lift: number;
  pitch: number;
  twist: number;
  lean: number;
  leftArm: number;
  rightArm: number;
  leftElbow: number;
  rightElbow: number;
  leftLeg: number;
  rightLeg: number;
  leftKnee: number;
  rightKnee: number;
  leftShoulderRoll?: number;
  rightShoulderRoll?: number;
  leftShoulderYaw?: number;
  rightShoulderYaw?: number;
  headPitch?: number;
  headYaw?: number;
  headRoll?: number;
  leftHipRoll?: number;
  rightHipRoll?: number;
  weaponPitch?: number;
  weaponYaw?: number;
  weaponRoll?: number;
};

export interface ComboPoseKey {
  /** -1 is the start of anticipation, 0 the first active instant, 1 the end of recovery. */
  at: number;
  pose: ComboPose;
}

export type GrabPhase = 'attempt' | 'throw' | 'recover';

export interface GrabDefinition {
  name: string;
  impact?: 'repulsion' | 'quake' | 'drill' | 'spin' | 'lightning';
  presentation: {
    contact: { at: number; height: number; toward: number; material: 'blunt' | 'drill' | 'spin' | 'elemental' };
    camera: { orbit: number; distance: number; height: number };
  };
  reach: number;
  radius: number;
  stepSpeed: number;
  windupTurnRate: number;
  attemptRange: number;
  inputBuffer: number;
  windup: readonly ComboPoseKey[];
  attacker: readonly ComboPoseKey[];
  defender: readonly ComboPoseKey[];
  recovery: readonly ComboPoseKey[];
  motion: readonly { at: number; forward: number; side: number; gap: number; turn: number }[];
}

export interface ComboStepData {
  finisherName?: string;
  bufferTime?: number;
  hits?: readonly ComboHitEvent[];
  poseKeys?: readonly ComboPoseKey[];
  motion?: readonly { at: number; forward: number; side: number; ease?: 'smooth' }[];
  motionTracking?: {
    turnRate: number;
    maxTurn: number;
    maxDistance: number;
    maxHeightGap: number;
    desiredDistance: number;
    catchUpSpeed: number;
    orbitConfirmedTarget?: boolean;
  };
  groundHop?: { height: number; peakAt: number };
  startupMultiplier: number;
  totalMultiplier: number;
  hitstunMultiplier: number;
  damageMultiplier?: number;
  guardDamageMultiplier: number;
  hitboxRadius: number;
  knockbackX: number;
  knockbackY: number;
  whiffRecovery: number;
  hitRecoveryCap?: number;
  blockRecovery: number;
  blockPushback: number;
  cancelWindow?: ComboCancelWindow;
}

export interface ComboRouteData {
  steps: [ComboStepData, ComboStepData, ComboStepData, ComboStepData];
}

export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert';

export interface FighterAIWeights {
  aggression: number;
  patience: number;
  defense: number;
  punishment: number;
  aerial: number;
  risk: number;
}

export type FighterSkin = 'default' | 'magalhaes' | 'gojo_glb';

export interface ActiveTowerStageRules {
  towerId: string;
  stageNumber: number;
  totalStages: number;
  stageTitle: string;
  modifierLabel: string;
  modifierId?: TowerModifierId;
  modifierIcon?: string;
  modifierDescription?: string;
  isFinalBoss?: boolean;
  playerModifierId?: TowerModifierId;
  opponentResistsControl?: boolean;
  opponentHpMult?: number;
  opponentDamageMult?: number;
  stormGainMult?: number;
  heavyDamageMult?: number;
  guardDamageMult?: number;
  opponentStartsAwakened?: boolean;
  magnetism?: boolean;
  arenaRadius?: number;
  blackFlashFinisher?: boolean;
  roundAnomalyPool?: TowerModifierId[];
  roundAnomalyId?: TowerModifierId;
  roundAnomalyLabel?: string;
  roundAnomalyIcon?: string;
  roundAnomalyDescription?: string;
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
  localFighterSlot?: 0 | 1 | null;
  p1Loadout?: FighterLoadout; p2Loadout?: FighterLoadout;
  towerRules?: ActiveTowerStageRules;
  eventSeries?: import('./engine/tournamentPresentation').EventSeries;
}

export type GearSlot = 'head' | 'torso' | 'body' | 'weapon' | 'hair' | 'palette' | 'power' | 'powerStyle' | 'mount' | 'steelBall';
export type GearRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'mythic';

export interface GearItem {
  id: string;
  fighterId: FighterId | 'universal';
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
  accentHex?: number;
  description?: string;
  channels?: PaletteChannels;
  awakeningChannels?: PaletteChannels;
}

export type FighterLoadout = Record<'head' | 'torso' | 'body' | 'weapon', string | null>
  & Partial<Record<'hair' | 'palette' | 'power' | 'powerStyle' | 'mount' | 'steelBall', string | null>>
  & { inheritedPalettes?: string[] };
export const SKILL_SLOT_CATEGORY = ['offense', 'utility', 'engage', 'signature'] as const;
export type SkillCategory = (typeof SKILL_SLOT_CATEGORY)[number];
export type SkillTag = 'damage' | 'multi-hit' | 'combo-starter' | 'combo-extender' | 'finisher' | 'counter' |
  'defense' | 'mobility' | 'grab' | 'projectile' | 'area-control' | 'guard-break';

export type ChargeTier = 'quick' | 'perfect' | 'full';
export interface ChargedStrike {
  damageMult: number;
  knockback: number;
  hitstun: number;
  hitstop: number;
  recovery: number;
  canExtend: boolean;
}
export interface SkillCharge {
  minimum: number;
  tapReleaseTime?: number;
  towerPerfectBonus?: boolean;
  perfectFrom: number;
  perfectThrough: number;
  maximum: number;
  insightMargin: number;
  walkMult: number;
  abortRecovery: number;
  advanceDistance: number;
  turnRate: number;
  maxBufferedProgress: number;
  strike: Record<ChargeTier, ChargedStrike>;
}

export interface SkillDef {
  id: string;
  category: SkillCategory;
  hudName?: string;
  tags: readonly SkillTag[];
  name: string;
  cooldown: number;
  damage: number;
  range: number;
  hitbox: HitboxDefinition;
  projectileRadius?: number;
  skillCommitment?: 'grounded';
  groundOnly?: boolean;
  stationary?: boolean;
  recoveryCancel?: 'hit-m1' | 'none';
  resumeM1After?: number;
  charge?: SkillCharge;
  projectileGuardDuration?: number;
  hitstun?: number;
  knockback?: number;
  groundLungeSpeed?: number;
  description: string;
  color: number;
  startup: number;
  firstContactDelay?: number;
  cursedInsightStartup?: number;
  regeneration?: { channel: number; damageReduction: number; missingRatio: number; maxRatio: number };
  hoverStartup?: { liftSpeed: number; releaseFallSpeed: number };
  steadyAir?: number;
  approachStartup?: { distance: number; turnRate: number; airTrack?: { gap: number; speed: number } };
  followupBuffer?: number;
  noUltimateCancel?: boolean;
  ultimateOnHit?: boolean;
  recovery: number;
}

export type HitboxDefinition =
  | { shape: 'sphere'; radius: number; offsetY?: number }
  | { shape: 'capsule'; radius: number; range: number; offsetY?: number; lateralScale?: number };

export interface FrameData {
  lightStartup: number;
  lightTotal: number;
  heavyStartup: number;
  heavyTotal: number;
  hitstunLight: number;
  guardDamageLight: number;
  guardDamageHeavy: number;
  meleeRange: number;
  heavyBrawler?: boolean;
}
export interface UltimateDef {
  description: string;
  name: string;
  shortName: string;
  quote: string;
  damage: number;
  duration: number;
  colorHex: number;
  hitbox: HitboxDefinition;
}
export type UltimateSelection = 'standard' | 'maximum';
export type UltimateOpeningStyle = 'domain_pulse' | 'sky_rend' | 'drill_dash' | 'kokusen_combo' | 'manda_eiso';
export type UltimateCinematicStyle =
  | 'gojo_domain'
  | 'whitebeard_tsunami'
  | 'simon_giga_drill'
  | 'sukuna_shrine' | 'gyro_rotation' | 'kirin';
export interface UltimateSequenceConfig {
  openingStyle: UltimateOpeningStyle;
  cinematicStyle: UltimateCinematicStyle;
  baseStartup: number;
  awakenedStartup: number;
  baseOpeningHitbox: HitboxDefinition;
  baseTargetRange?: number;
  awakenedOpeningHitbox: HitboxDefinition;
  baseOpeningDamage: number;
  baseFollowup?: {
    duration: number;
    hits: readonly ComboHitEvent[];
    poses: readonly ComboPoseKey[];
    hitstun: number;
    knockback: number;
  };
  awakenedOpeningDamage: number;
  guardDamage: number;
  baseHitstun: number;
  awakenedOpeningHitstun: number;
  cinematicHitstun: number;
  baseRecovery: number;
  baseWhiffRecovery: number;
  awakenedWhiffRecovery: number;
  cinematicDuration: number;
  baseOpeningKnockback: number;
  awakenedOpeningKnockback: number;
  openingVerticalKnockback: number;
  baseOpeningVerticalKnockback?: number;
  cinematicKnockback: number;
  cinematicVerticalKnockback: number;
}
export type AssistActionKind = 'hollow_purple' | 'air_shatter' | 'drill_barrage' | 'black_flash' | 'golden_spin' | 'hebi_dragon_barrage';
export interface AssistConfig {
  action: AssistActionKind;
  arrival: 'hold' | 'approach';
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  guardDamage: number;
  hitstun: number;
  range: number;
  hitboxRadius: number;
  knockback: number;
  knockbackY: number;
  heavy?: boolean;
  secondHitDelay?: number;
  secondHitDamageMult?: number;
}
export interface FighterConfig {
  aiWeights?: { base: FighterAIWeights; awakened: FighterAIWeights };
  id: FighterId;
  finisherTone: { startHz: number; endHz: number; seconds: number; wave: OscillatorType };
  name: string;
  anime: string;
  title: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  accentHex: number;
  secondaryHex: number;
  maxHp: number;
  damageTakenMult?: number;
  moveSpeed: number;
  dashSpeedMult?: number;
  formsPending?: boolean;
  ultimatesPending?: boolean;
  splitStormUltimates?: { standardCost: number; maximumCost: number | 'awakening' };
  atmosphericPreparationDuration?: number;
  restrictM1Assist?: boolean;
  combatInsight?: {
    duration: number;
    color: number;
    starter: ComboStepData;
  };
  cursedSeal?: {
    threshold: number;
    damageBonus: number;
    moveBonus: number;
    glideDuration: number;
    glideGravity: number;
    glideFallSpeed: number;
    wingDashSpeed: number;
    insight: { duration: number; interval: number; color: number; starter: ComboStepData };
  };
  scale: number;
  attackDamage: number;
  frameData: FrameData;
  attackRoutes: Record<ComboRoute, ComboRouteData>;
  awakenedAttackRoutes?: Record<ComboRoute, ComboRouteData>;
  awakenedAerialCombo?: readonly [ComboStepData, ComboStepData];
  aerialCombo?: readonly [ComboStepData, ComboStepData];
  aerialSlamName?: string;
  grab?: GrabDefinition;
  m1ComboMode?: 'finisherInput';
  skills: [SkillDef, SkillDef, SkillDef, SkillDef];
  assistConfig: AssistConfig;
  ultimateSequence: UltimateSequenceConfig;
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
  | 'roll'
  | 'attack'
  | 'skill'
  | 'ultimate'
  | 'awakening'
  | 'block'
  | 'hitstun'
  | 'knockdown'
  | 'getup'
  | 'grab'
  | 'captured';

export type MatchMode = 'ai' | 'training' | 'online_host' | 'online_guest' | 'online_spectator';

export type TrainingDummyMode = 'stand' | 'block' | 'block_after_hit' | 'counter' | 'attack' | 'jump' | 'parry' | 'backdash';

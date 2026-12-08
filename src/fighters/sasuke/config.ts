import type { FighterConfig, SkillDef } from '../../types';
import { cursedPredictiveSlash, sasukeAerial, sasukeAwakenedAerial, sasukeAwakenedRoutes,
  sasukeFrameData, sasukeInsight, sasukeRoutes } from './combo';

const hitbox = { shape: 'capsule', range: 0, radius: 0 } as const;
const capsule = (range: number, radius: number, offsetY: number) => ({ shape: 'capsule' as const, range, radius, offsetY });
const manda = { name: 'MANDA: EMBOSCADA SUBTERRÂNEA', shortName: 'Manda', quote: '', damage: 225, duration: 1.40,
  description: 'Marca uma área no chão e lança com uma mordida ascendente. Custa 50 Storm.',
  colorHex: 0x9a6cc4, hitbox: { shape: 'sphere' as const, radius: 3.7, offsetY: 1.15 } };
const kirin = { name: 'KIRIN: FÚRIA DOS CÉUS', shortName: 'Kirin', quote: 'Desça, Kirin.', damage: 335, duration: 7.5,
  description: 'Disponível durante o Selo nível 2. Encerra a forma na tentativa. Chidori Eisō precisa acertar para chamar Kirin.',
  colorHex: 0xa9d8ff, hitbox: { shape: 'sphere' as const, radius: 6.8, offsetY: 1.0 } };
export const hebiUltTuning = {
  manda: { range: 15, radius: manda.hitbox.radius, guardDamage: 44, hitstop: 0.095 },
  kirin: { aimTime: 0.21, aimRate: 0.88, preparedMult: 1.10, secondaryMult: 0.45, riseLock: 0.45,
    hitstop: 0.14, resistantDelay: 0.33 },
};

export const hebiTuning = {
  chidori: { guardDamage: 19 },
  shuriken: { angles: [-0.15, 0, 0.15], secondSpread: 0.55, interval: 0.12,
    speed: 34, height: 1.42, muzzle: 0.57, limit: 3, stunLimit: 0.53, guardDamage: 4, hitstop: 0.02 },
  serpent: { duration: 1.2, speed: 14.5, turnRate: 0.95, maxTurn: 0.52,
    interval: 0.19, resistantHitLimit: 2, weights: [1, 0.60, 0.40], push: [5.2, 7.6, 19],
    hitstun: [0.30, 0.34, 0.62], hitstop: [0.031, 0.038, 0.073], guardDamage: [10, 6, 4],
    hitRecovery: 0.52, blockRecovery: 0.54 },
  dragons: { angles: [-0.045, 0, 0.045], interval: 0.18, recovery: 0.22, speed: 30, height: 1.52, muzzle: 0.70,
    guardDamage: 10, knockback: [4.5, 6, 16], stun: [0.31, 0.31, 0.46], hitstop: 0.045 },
  onyx: { groundDuration: 1.40, airDuration: 1.10, whiff: 0.48, blocked: 0.42,
    ground: { intervals: [0, 0.19, 0.48], shares: [0.15, 0.15, 0.70] },
    air: { intervals: [0, 0.30], shares: [0.28, 0.72] },
  },
  predator: { approach: 0.31, speed: 16.8, turnRate: 2.2, maxTurn: 0.50, whiff: 0.52, block: 0.44,
    capture: 0.60, second: 0.28, gap: 1.42, slamStun: 0.85, hitRecovery: 0.27, middleShare: 0.20, openingShare: 0.24 },
  descent: { speed: 33, lanes: [-1, 1, 0], fanAngle: 0.22, laneOffset: 0.8,
    centralRadius: 2.0, outerRadius: 4.6, outerDamage: 0.60,
    muzzle: 0.75, height: 1.0, minimumFall: 0.31, maxFall: 0.82, hitstop: 0.09 },
};

const dragonBarrage: SkillDef = {
  id: 'hebi_dragon_barrage', name: 'Rajada do Grande Dragão', hudName: 'Dragões',
  category: 'signature', tags: ['damage', 'projectile', 'multi-hit'], cooldown: 12.5,
  damage: 60, range: 32, hitbox: capsule(32, 0.72, 1.52), projectileRadius: 0.72,
  color: 0xff6b35, startup: 0.47,
  recovery: hebiTuning.dragons.interval * (hebiTuning.dragons.angles.length - 1) + hebiTuning.dragons.recovery,
  stationary: true, recoveryCancel: 'none',
  description: 'Firme a postura e dispare três dragões sem rastreamento. O primeiro disparo prepara a atmosfera para Kirin.',
};

export const sasukeConfig: FighterConfig = {
  aiWeights: {
    base: { aggression: 0.60, patience: 0.85, defense: 0.80, punishment: 0.90, aerial: 0.35, risk: 0.40 },
    awakened: { aggression: 0.90, patience: 0.55, defense: 0.65, punishment: 0.90, aerial: 0.95, risk: 0.75 },
  },
  id: 'sasuke', name: 'SASUKE UCHIHA (HEBI)', anime: 'Naruto Shippuden',
  title: 'O Duelista Prodígio', tagline: 'Esgrima técnica, finalizadores direcionais e punição com Sharingan.',
  primaryColor: '#93c5fd', secondaryColor: '#79619b', accentHex: 0x93c5fd, secondaryHex: 0x798cff,
  maxHp: 2400, damageTakenMult: 1.06, moveSpeed: 13 * 1.05, attackDamage: 62, dashSpeedMult: 1.05, scale: 0.98,
  frameData: sasukeFrameData, attackRoutes: sasukeRoutes, aerialCombo: sasukeAerial,
  m1ComboMode: 'finisherInput', restrictM1Assist: true, combatInsight: sasukeInsight,
  splitStormUltimates: { standardCost: 50, maximumCost: 'awakening' },
  awakenedAttackRoutes: sasukeAwakenedRoutes, awakenedAerialCombo: sasukeAwakenedAerial,
  cursedSeal: {
    threshold: 50, damageBonus: 0.08, moveBonus: 0.05,
    glideDuration: 2, glideGravity: 0.22, glideFallSpeed: 2.4, wingDashSpeed: 1.10,
    insight: { duration: 5, interval: 6, color: 0xc084fc, starter: cursedPredictiveSlash },
  },
  atmosphericPreparationDuration: 20,
  finisherTone: { startHz: 860, endHz: 154, seconds: 0.14, wave: 'triangle' },
  skills: [
    {
      id: 'hebi_chidori', name: 'Chidori: Golpe Crítico', hudName: 'Chidori',
      category: 'offense', tags: ['damage', 'combo-extender'], cooldown: 9.5,
      damage: 112, range: 5.1, hitbox: capsule(2.55, 0.72, 1.37),
      color: 0x89d9ff, startup: 0.15, recovery: 0.40, firstContactDelay: 0.38,
      groundOnly: true, recoveryCancel: 'hit-m1',
      description: 'Toque para investir com Chidori Rápido. Segure para mirar enquanto caminha e solte em Perfeito ou Máximo.',
      charge: {
        minimum: 0.45, tapReleaseTime: 0.23, towerPerfectBonus: true, perfectFrom: 0.75, perfectThrough: 1.05, maximum: 1.90,
        insightMargin: 0.10, walkMult: 0.33, abortRecovery: 0.22, advanceDistance: 2.05, turnRate: 3.4,
        maxBufferedProgress: 0.32,
        strike: {
          quick: { damageMult: 0.78, knockback: 2.8, hitstun: 0.41, hitstop: 0.043, recovery: 0.30, canExtend: true },
          perfect: { damageMult: 1, knockback: 7.6, hitstun: 0.47, hitstop: 0.064, recovery: 0.39, canExtend: true },
          full: { damageMult: 1.20, knockback: 22, hitstun: 0.69, hitstop: 0.092, recovery: 0.61, canExtend: false },
        },
      },
    },
    {
      id: 'hebi_shuriken', name: 'Rajada de Shurikens Uchiha', hudName: 'Shurikens',
      category: 'utility', tags: ['projectile', 'multi-hit', 'combo-extender'], cooldown: 8,
      damage: 21, range: 22, hitbox: capsule(22, 0.23, 1.42), projectileRadius: 0.23,
      color: 0xc6d5e8, startup: 0.25, recovery: 0.43, hitstun: 0.34, knockback: 0.7,
      recoveryCancel: 'hit-m1', resumeM1After: 2, ultimateOnHit: true,
      description: 'Lance dois leques de três shurikens. O segundo é mais fechado. Um acerto após Fluxo Uchiha permite retomar no terceiro M1.',
    },
    {
      id: 'hebi_serpent_rush', name: 'Invocação: Investida Serpente', hudName: 'Serpente',
      category: 'engage', tags: ['mobility', 'damage', 'multi-hit'], cooldown: 10.5,
      damage: 56, range: 19, hitbox: capsule(1.95, 0.86, 1.08),
      color: 0xa39480, startup: 0.37, recovery: hebiTuning.serpent.duration + 0.22,
      groundOnly: true, stationary: true, recoveryCancel: 'none',
      description: 'Invoque uma serpente e avance com direção limitada. Até três impactos. A parede encerra a investida.',
    },
    dragonBarrage,
  ],
  awakening: { name: 'Marca da Maldição Liberada', quote: 'Vou decidir esta luta.', duration: 16, speedMult: 1.12,
    damageMult: 1.10, cooldownMult: 1, colorHex: 0x79619b },
  awakenedSkills: [
    {
      id: 'hebi_onyx', category: 'offense', name: 'Chidori Ônix: Ruptura', hudName: 'Ônix',
      tags: ['damage', 'multi-hit', 'finisher'], cooldown: 9.5, damage: 155, range: 3.45,
      hitbox: capsule(2.67, 0.76, 1.32), color: 0x8470d4, startup: 0.18, recovery: 0.60, firstContactDelay: 0.36,
      cursedInsightStartup: 0.12, stationary: true, recoveryCancel: 'none', steadyAir: 0.43,
      approachStartup: { distance: 1.58, turnRate: 2.9, airTrack: { gap: 3.8, speed: 8 } },
      charge: {
        tapReleaseTime: 0.18, minimum: 0.32, perfectFrom: 0.62, perfectThrough: 0.94, maximum: 1.55,
        insightMargin: 0, walkMult: 0.26, abortRecovery: 0.22, advanceDistance: 0, turnRate: 0, maxBufferedProgress: 0.26,
        strike: {
          quick: { damageMult: 0.95, knockback: 22, hitstun: 0.72, hitstop: 0.093, recovery: 0.60, canExtend: false },
          perfect: { damageMult: 1, knockback: 22, hitstun: 0.72, hitstop: 0.093, recovery: 0.60, canExtend: false },
          full: { damageMult: 1.12, knockback: 22, hitstun: 0.72, hitstop: 0.093, recovery: 0.60, canExtend: false },
        },
      },
      description: 'Toque ou carregue e solte para avançar. O primeiro acerto confirma três contatos no chão ou dois no ar.',
    },
    {
      id: 'hebi_rebirth', category: 'utility', name: 'Renascimento da Serpente', hudName: 'Renascimento',
      tags: ['defense'], cooldown: 30, damage: 0, range: 0, hitbox, color: 0xb6a2c8,
      startup: 0.3, recovery: 3.3, stationary: true, recoveryCancel: 'none',
      regeneration: { channel: 3, damageReduction: 0.70, missingRatio: 0.20, maxRatio: 0.12 },
      description: 'Canalize por três segundos para recuperar vida. Reduz dano durante o canal. Um uso por despertar.',
    },
    {
      id: 'hebi_predator', category: 'engage', name: 'Predador Amaldiçoado', hudName: 'Predador',
      tags: ['damage', 'mobility', 'multi-hit', 'finisher'], cooldown: 10.5, damage: 160, range: 7.5,
      hitbox: capsule(2.55, 0.84, 1.30), color: 0xa894e4, startup: 0.45, recovery: 1.25,
      cursedInsightStartup: 0.30, stationary: true, recoveryCancel: 'none', steadyAir: 0.38,
      description: 'Avance com as asas. Só um acerto limpo captura o alvo e termina em queda.',
    },
    {
      id: 'hebi_descent', category: 'signature', name: 'Descida do Dragão Negro', hudName: 'Dragão Negro',
      tags: ['damage', 'projectile', 'area-control'], cooldown: 12, damage: 158, range: 28,
      hitbox: capsule(28, 0.96, 1.35), projectileRadius: 0.96, color: 0xf97644, startup: 0.45, recovery: 0.60,
      stationary: true, recoveryCancel: 'none', hoverStartup: { liftSpeed: 7.4, releaseFallSpeed: 2.65 },
      description: 'Dispare três dragões próximos em diagonal. Cada alvo recebe dano de uma explosão. A borda causa 60%.',
    },
  ],
  ultimate: manda,
  awakenedUltimate: kirin,
  ultimateSequence: {
    openingStyle: 'manda_eiso', cinematicStyle: 'kirin', baseOpeningHitbox: manda.hitbox,
    baseTargetRange: hebiUltTuning.manda.range,
    awakenedOpeningHitbox: capsule(7.6, 0.84, 1.47),
    baseStartup: 0.65, awakenedStartup: 0.40, baseOpeningDamage: manda.damage,
    awakenedOpeningDamage: 22, guardDamage: 55, baseHitstun: 1.18, awakenedOpeningHitstun: 0.53, cinematicHitstun: 1.02,
    baseRecovery: 0.75, baseWhiffRecovery: 0.95, awakenedWhiffRecovery: 1.20, cinematicDuration: kirin.duration,
    baseOpeningKnockback: 4.4, awakenedOpeningKnockback: 0, openingVerticalKnockback: 0, baseOpeningVerticalKnockback: 4.1,
    cinematicKnockback: 6.8, cinematicVerticalKnockback: -2.9,
  },
  assistConfig: { action: 'hebi_dragon_barrage', arrival: 'hold', startup: dragonBarrage.startup,
    active: hebiTuning.dragons.interval * (hebiTuning.dragons.angles.length - 1), recovery: hebiTuning.dragons.recovery,
    damage: dragonBarrage.damage, guardDamage: hebiTuning.dragons.guardDamage, hitstun: hebiTuning.dragons.stun[0],
    range: dragonBarrage.range, hitboxRadius: dragonBarrage.hitbox.radius, knockback: hebiTuning.dragons.knockback[0], knockbackY: 0 },
};

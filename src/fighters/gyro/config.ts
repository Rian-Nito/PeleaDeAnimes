import type { FighterConfig, SkillDef } from '../../types';

const green = 0x56d69a;
const gold = 0xffc04e;
const sphere = (radius: number) => ({ shape: 'sphere' as const, radius });

export const gyroTuning = {
  inventory: 2, fieldLimit: 8, lifespan: 30, warning: 5, repeat: 2,
  radius: 0.72, gravity: 24, friction: 5, pickup: 1.2,
  guideDuration: 4, guideSpeed: 17, guideTurn: 5,
  guidePassRadius: 3.2, guideHookSpeed: 13, guideHookTurn: 7,
  recallSpeed: 23, recallRadiusMultiplier: 2, recallRiseMultiplier: 1.3, contactDamage: 18, contactInterval: 0.36,
  groundContactRepeat: 0.9, groundSpinRadius: 1.12, groundSpinRise: 1.55,
  ricochetTriggerRadius: 2.4, ricochetTriggerHeight: 3.6,
  ricochetSpeed: 21, ricochetDuration: 1.25, ricochetTurn: 4, ricochetDamage: 35,
  refreshRicochet: true, goldenSpeed: 33, goldenRange: 30,
  mountedSpeed: 1.35, mountedReach: 1.08, mountedHurtboxScale: 1.38, mountedSteering: 0.72, riderHeight: 1.28, dismountImpulse: 12,
  awakenedRadius: 1.25, awakenedSpeed: 1.18, agingDuration: 3, agingSpeed: 0.85,
  barrageBalls: 6, barrageInterval: 0.12,
  goldenSetupDamage: 28, goldenSetupScale: 1.25, goldenBarrageSpeed: 24,
  guideCeiling: 12, lessonSpeed: 38, lessonRange: 12,
} as const;

export const gyroGoldenBarrage = {
  name: 'Golden Barrage', shortName: 'Golden Barrage',
  description: 'Dispara seis Steel Balls douradas na direção do alvo e deixa vórtices no chão.',
};

const skills: FighterConfig['skills'] = [
  { id: 'guided_spin', category: 'offense', tags: ['projectile', 'area-control'], name: 'Guided Spin',
    cooldown: 8, damage: 58, range: 24, hitbox: sphere(0.72), color: green, startup: 0.22, recovery: 0.25,
    description: 'Segure para guiar a Steel Ball. Ao passar perto do alvo, ela faz a curva de volta. Solte para deixá-la cair.' },
  { id: 'resonant_recall', category: 'utility', tags: ['combo-extender', 'area-control'], name: 'Resonant Recall',
    cooldown: 18, damage: 26, range: 24, hitbox: sphere(gyroTuning.groundSpinRadius * gyroTuning.recallRadiusMultiplier), color: green, startup: 0.28, recovery: 0.35,
    description: 'Chame todas as bolas posicionadas. O retorno amplia o raio de contato.' },
  { id: 'valkyrie_ride', category: 'engage', tags: ['mobility'], name: 'Valkyrie Ride',
    cooldown: 15, damage: 0, range: 18, hitbox: sphere(1), color: green, startup: 0.32, recovery: 0.42,
    skillCommitment: 'grounded', description: 'Monte Valkyrie para cavalgar mais rápido. Pressione novamente para desmontar.' },
  { id: 'golden_spin', category: 'signature', tags: ['projectile', 'finisher'], name: 'Golden Spin',
    cooldown: 20, damage: 138, range: gyroTuning.goldenRange, hitbox: sphere(0.82), color: gold, startup: 0.34, recovery: 0.52,
    description: 'Lance uma bola dourada que rebate as Steel Balls no chão quando passa perto delas.' },
];

function golden(skill: SkillDef, name: string): SkillDef {
  return { ...skill, name, color: gold };
}

export function createGyroConfig(attackRoutes: FighterConfig['attackRoutes']): FighterConfig {
  return {
    id: 'gyro', name: 'GYRO ZEPPELI', anime: 'Steel Ball Run', title: 'Mestre da Rotação',
    tagline: 'Prepare a arena com Steel Balls e avance com Valkyrie.',
    primaryColor: '#56d69a', secondaryColor: '#412b57', accentHex: green, secondaryHex: 0x412b57,
    maxHp: 1900, moveSpeed: 12.1, scale: 1, attackDamage: 48,
    frameData: { lightStartup: 0.14, lightTotal: 0.37, heavyStartup: 0.24, heavyTotal: 0.57,
      hitstunLight: 0.42, guardDamageLight: 12, guardDamageHeavy: 24, meleeRange: 3.65 },
    attackRoutes, m1ComboMode: 'finisherInput', skills,
    awakenedSkills: [golden(skills[0], 'Golden Guided Spin'), golden(skills[1], 'Golden Resonant Recall'),
      skills[2], golden(skills[3], 'Ball Breaker')],
    awakening: { name: 'Ball Breaker', quote: 'A Rotação Áurea!', duration: 18,
      speedMult: 1, damageMult: 1.12, cooldownMult: 1, colorHex: gold },
    assistConfig: { action: 'golden_spin', arrival: 'hold', startup: 0.32, active: 0.1, recovery: 0.45,
      damage: 66, guardDamage: 18, hitstun: 0.42, range: 24, hitboxRadius: 0.82, knockback: 12, knockbackY: 0, heavy: true },
    ultimate: { name: 'Spin Barrage', shortName: 'Spin Barrage', quote: 'Vamos, Valkyrie!',
      description: 'Barragem de Steel Balls. Montado, executa Lesson 5.', damage: 230, duration: 1.2, colorHex: green, hitbox: sphere(4) },
    awakenedUltimate: { name: 'Infinite Rotation', shortName: 'Infinite Rotation', quote: 'A rotação não termina.',
      description: 'Avança montado e executa Infinite Rotation ao confirmar o acerto.', damage: 350, duration: 1.85, colorHex: gold, hitbox: sphere(5) },
    ultimateSequence: {
      openingStyle: 'drill_dash', cinematicStyle: 'gyro_rotation', baseStartup: 0.32, awakenedStartup: 0.44,
      baseOpeningHitbox: sphere(4), awakenedOpeningHitbox: sphere(4), baseOpeningDamage: 230, awakenedOpeningDamage: 32,
      guardDamage: 48, baseHitstun: 0.75, awakenedOpeningHitstun: 0.85, cinematicHitstun: 2.1,
      baseRecovery: 0.65, baseWhiffRecovery: 1.35, awakenedWhiffRecovery: 1.75, cinematicDuration: 1.85,
      baseOpeningKnockback: 23, awakenedOpeningKnockback: 7, openingVerticalKnockback: 0,
      cinematicKnockback: 28, cinematicVerticalKnockback: 1,
    },
  };
}

import { createGyroCombo } from './combo';
import { createAerialFollowup } from '../aerialFollowup';
import type { FighterConfig, SkillDef } from '../../types';

const green = 0x56d69a;
const gold = 0xffc04e;
const sphere = (radius: number) => ({ shape: 'sphere' as const, radius });
const capsule = (range: number, radius: number) => ({ shape: 'capsule' as const, range, radius });

export const gyroTuning = {
  inventory: 2, fieldLimit: 8, lifespan: 30, warning: 5, repeat: 2,
  radius: 0.72, gravity: 24, friction: 5, pickup: 1.2,
  guideDuration: 4, guideSpeed: 22, guideTurn: 5,
  guideMinDistance: 7.5, divePause: 0.05, diveSpeed: 42,
  guidePassRadius: 3.2, guideHookSpeed: 13, guideHookTurn: 7,
  recallSpeed: 23, recallRadiusMultiplier: 2, recallRiseMultiplier: 1.3, contactDamage: 30, contactInterval: 0.36,
  groundContactRepeat: 0.36, groundSpinRadius: 1.12, groundSpinRise: 1.55,
  groundedSpinRepeat: 0.24, groundedSpinEjectHits: 3, groundedSpinReset: 0.36, downHitRecovery: 0.32,
  ricochetTriggerRadius: 2.4, ricochetTriggerHeight: 3.6,
  ricochetSpeed: 21, ricochetDuration: 1.25, ricochetTurn: 4, ricochetDamage: 52,
  refreshRicochet: true, goldenSpeed: 33, goldenRange: 30,
  goldenKnockback: 44, goldenLift: 4.4, goldenHitstun: 0.78,
  assistGoldenAimTime: 0.24, assistGoldenTracking: 5, assistGoldenCone: 0.65,
  guidedKnockback: 24, guidedHitstun: 0.70,
  recallKnockback: 16, recallHitstun: 0.68,
  ricochetKnockback: 10, ricochetHitstun: 0.39,
  mountedSpeed: 1.35, mountedReach: 1.08, mountedHurtboxScale: 1.38, mountedSteering: 0.72, riderHeight: 1.28, dismountImpulse: 12,
  mountStartup: 0.18, mountRushDuration: 0.36, mountRushSpeed: 34, mountRushEndSpeed: 10,
  mountInvulnerability: 0.18,
  awakenedRadius: 1.25, awakenedSpeed: 1.18, agingDuration: 3, agingSpeed: 0.85,
  barrageBalls: 6, barrageInterval: 0.12,
  goldenSetupDamage: 38, goldenSetupScale: 1.25, goldenBarrageSpeed: 24,
  guideCeiling: 12, lessonSpeed: 42, lessonRange: 14, lessonSalvoCount: 3, lessonSalvoInterval: 0.07,
} as const;

export const gyroGoldenBarrage = {
  name: 'Barragem Áurea', shortName: 'Barragem Áurea',
  description: 'Dispara seis Steel Balls douradas na direção do alvo e deixa vórtices no chão.',
};

const skills: FighterConfig['skills'] = [
  { id: 'guided_spin', category: 'offense', tags: ['projectile', 'area-control'], name: 'Rotação Guiada',
    cooldown: 8, damage: 88, range: 24, hitbox: sphere(0.72), color: green, startup: 0.22, recovery: 0.25,
    description: 'Segure para guiar a Steel Ball. Ao passar perto do alvo, ela faz a curva de volta. Solte para deixá-la cair. Acertar libera Gyro para perseguir.' },
  { id: 'resonant_recall', category: 'utility', tags: ['combo-extender', 'area-control'], name: 'Retorno Ressonante',
    cooldown: 10, damage: 62, range: 24, hitbox: sphere(gyroTuning.groundSpinRadius * gyroTuning.recallRadiusMultiplier), color: green, startup: 0.28, recovery: 0.35,
    description: 'Chame todas as bolas posicionadas. Cada retorno que acerta puxa o adversário em sua direção.' },
  { id: 'valkyrie_ride', category: 'engage', tags: ['mobility'], name: 'Cavalgada Valkyrie',
    cooldown: 11, damage: 0, range: 18, hitbox: sphere(1), color: green, startup: 0.32, recovery: 0.42,
    skillCommitment: 'grounded', description: 'Monte e arranque na direção em que estava andando, com proteção breve ao subir. Pressione novamente para desmontar.' },
  { id: 'golden_spin', category: 'signature', tags: ['projectile', 'finisher'], name: 'Rotação Áurea',
    cooldown: 13, damage: 138, range: gyroTuning.goldenRange, hitbox: sphere(0.82), color: gold, startup: 0.34, recovery: 0.52,
    description: 'Lance uma bola dourada que rebate as Steel Balls no chão quando passa perto delas.' },
];

function golden(skill: SkillDef, name: string): SkillDef {
  return {
    ...skill,
    name,
    color: gold,
    startup: Number((skill.startup * 0.80).toFixed(2)),
    cooldown: Number((skill.cooldown * 0.80).toFixed(1)),
    damage: Math.round(skill.damage * 1.12),
  };
}

export function createGyroConfig(baseRoutes: FighterConfig['attackRoutes']): FighterConfig {
  const attackRoutes = createGyroCombo(baseRoutes);
  const [first, second, third, slam] = attackRoutes.down.steps;
  return {
    id: 'gyro', name: 'GYRO ZEPPELI', anime: 'Steel Ball Run', title: 'Mestre da Rotação',
    finisherTone: { startHz: 325, endHz: 740, seconds: 0.21, wave: 'triangle' },
    tagline: 'Prepare a arena com Steel Balls e avance com Valkyrie.',
    primaryColor: '#56d69a', secondaryColor: '#412b57', accentHex: green, secondaryHex: 0x412b57,
    maxHp: 2400, damageTakenMult: 1.0, moveSpeed: 12.1, scale: 1, attackDamage: 48,
    frameData: { lightStartup: 0.14, lightTotal: 0.37, heavyStartup: 0.24, heavyTotal: 0.57,
      hitstunLight: 0.42, guardDamageLight: 12, guardDamageHeavy: 24, meleeRange: 3.2 },
    attackRoutes: { ...attackRoutes, down: { steps: [first, second, third, { ...slam, hitRecoveryCap: gyroTuning.downHitRecovery }] } },
    aerialCombo: createAerialFollowup(attackRoutes, 'Spin Descendente'),
    m1ComboMode: 'finisherInput', skills,
    awakenedSkills: [golden(skills[0], 'Rotação Guiada Áurea'), golden(skills[1], 'Retorno Ressonante Áureo'),
      skills[2], golden(skills[3], 'Ball Breaker')],
    awakening: { name: 'Ball Breaker', quote: 'A Rotação Áurea!', duration: 18,
      speedMult: 1, damageMult: 1.12, cooldownMult: 1, colorHex: gold },
    assistConfig: { action: 'golden_spin', arrival: 'hold', startup: 0.32, active: 0.1, recovery: 0.45,
      damage: 66, guardDamage: 18, hitstun: 0.56, range: 24, hitboxRadius: 1.25, knockback: 25, knockbackY: 0, heavy: true },
    ultimate: { name: 'Barragem Espiral', shortName: 'Barragem Espiral', quote: 'Vamos, Valkyrie!',
      description: 'Salva de Esferas de Aço em linha reta tensa (14m). Sem Ball Breaker na Forma Base.', damage: 230, duration: 1.2, colorHex: green, hitbox: capsule(14, 1.45) },
    awakenedUltimate: { name: 'Rotação Infinita', shortName: 'Rotação Infinita', quote: 'A rotação não termina.',
      description: 'Salva dourada em linha reta (14m) que invoca o Ball Breaker ao confirmar.', damage: 335, duration: 1.85, colorHex: gold, hitbox: capsule(14, 1.85) },
    ultimateSequence: {
      openingStyle: 'drill_dash', cinematicStyle: 'gyro_rotation', baseStartup: 0.30, awakenedStartup: 0.38,
      baseOpeningHitbox: capsule(14, 1.45), awakenedOpeningHitbox: capsule(14, 1.85), baseOpeningDamage: 230, awakenedOpeningDamage: 30,
      guardDamage: 48, baseHitstun: 0.75, awakenedOpeningHitstun: 0.85, cinematicHitstun: 2.1,
      baseRecovery: 0.65, baseWhiffRecovery: 1.05, awakenedWhiffRecovery: 1.30, cinematicDuration: 1.85,
      baseOpeningKnockback: 23, awakenedOpeningKnockback: 7, openingVerticalKnockback: 0,
      cinematicKnockback: 28, cinematicVerticalKnockback: 1,
    },
  };
}

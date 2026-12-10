import type { ComboHitEvent, ComboPose, ComboRouteData, ComboRoute, ComboStepData, FrameData } from '../../types';

export const sasukeFrameData: FrameData = {
  lightStartup: 0.14, lightTotal: 0.55, heavyStartup: 0.26, heavyTotal: 0.95,
  hitstunLight: 0.42, guardDamageLight: 12, guardDamageHeavy: 24, meleeRange: 3.5,
};

const ready: ComboPose = {
  lift: -0.09, pitch: 0.12, twist: -0.22, lean: 0,
  rightArm: -0.48, rightElbow: -0.95, leftArm: -0.38, leftElbow: -0.92,
  leftLeg: -0.37, rightLeg: 0.22, leftKnee: 0.57, rightKnee: 0.38,
  weaponPitch: -0.16,
};
const coil = { twist: 0.86, rightArm: -1.34, rightElbow: -1.4, rightShoulderRoll: 0.67, leftLeg: -0.54, weaponPitch: 0.50 };
const cut = { twist: -1.01, pitch: 0.31, rightArm: -1.7, rightElbow: -0.15, rightShoulderRoll: -0.71,
  rightLeg: 0.49, weaponPitch: -0.56, weaponYaw: -0.32 };
const reverse = { twist: 1.15, lean: -0.20, rightArm: -1.49, rightShoulderRoll: 0.75,
  rightElbow: -0.24, rightLeg: -0.44, weaponPitch: -0.32, weaponYaw: 0.47 };
const kick = { twist: 0.62, lift: -0.15, pitch: -0.22, rightLeg: -1.78, rightKnee: 0.15, rightHipRoll: -0.42 };
const thrust = { pitch: 0.47, twist: -0.34, rightArm: -1.55, rightElbow: -0.08,
  leftArm: 0.65, leftLeg: -0.6, weaponPitch: -0.65, weaponYaw: 0 };
const pose = (at: number, channels?: Partial<ComboPose>) => ({ at, pose: { ...ready, ...channels } });
const move = (at: number, forward: number, side = 0) => ({ at, forward, side, ease: 'smooth' as const });
const capsule = (range: number, radius: number, offsetY: number) => ({ shape: 'capsule' as const, range, radius, offsetY });
const drawVolume = capsule(2.75, 0.68, 1.38);
const hit = (id: string, at: number, weight: number, rest: Partial<ComboHitEvent> = {}): ComboHitEvent =>
  ({ id, at, weight, hitstop: 0.025, knockbackScale: 0.38, swingScale: 1.38, swingTilt: 1.02, activeFor: 0.025, ...rest });
const electric = { impactEffect: 'hebiLightning', impactSparks: 12 } as const;
const tracking = {
  turnRate: 2.1, maxTurn: 0.30, maxDistance: 3.9, maxHeightGap: 1.25,
  desiredDistance: 1.8, catchUpSpeed: 1.8, orbitConfirmedTarget: true,
};

const step = (overrides: Partial<ComboStepData>): ComboStepData => ({
  startupMultiplier: 1, totalMultiplier: 1, hitstunMultiplier: 1,
  guardDamageMultiplier: 1, hitboxRadius: 0.76, knockbackX: 1.8, knockbackY: 0,
  whiffRecovery: 0.12, blockRecovery: 0.34, blockPushback: 8,
  motionTracking: tracking, ...overrides,
});
const link = (afterEvent: string, afterStartup: number, duration: number, intermediate = false) => ({
  afterEvent, afterStartup, duration, requiresHit: true, m1RequiresHit: true, toM1: true, toSkill: true,
  toDash: intermediate, toAssist: intermediate, toUltimate: true, ultimateAfterStartup: 0,
});

const quickDraw = step({
  hitstunMultiplier: 1.45, bufferTime: 0.44,
  hits: [hit('quickDraw', 0, 1, { hitbox: drawVolume })],
  motion: [move(0.26, 0.73), move(0.44, 0.95)],
  poseKeys: [pose(-1), pose(-0.42, coil), pose(0, cut), pose(0.29, cut), pose(1)],
  cancelWindow: link('quickDraw', 0.10, 0.14),
});

const predictiveSlash = step({
  ...quickDraw, hitstunMultiplier: 1.68,
  hits: [hit('predictiveSlash', 0, 1, { hitbox: { ...drawVolume, range: drawVolume.range + 0.26 }, impactSparks: 12, impactEffect: 'hebiRead' })],
  motion: [move(0.26, 0.73, 0.32), move(0.44, 0.95, 0.36)],
  poseKeys: [pose(-1), pose(-0.42, { ...coil, lean: -0.22 }), pose(0, { ...cut, lean: 0.17 }), pose(0.29, cut), pose(1)],
  cancelWindow: link('predictiveSlash', 0.10, 0.14),
});

export const sasukeInsight = {
  duration: 3, color: 0xef4444, starter: predictiveSlash,
};

const uchihaFlow = step({
  startupMultiplier: 1.05, totalMultiplier: 0.78 / 0.55, hitstunMultiplier: 2.50, bufferTime: 0.56,
  hits: [
    hit('sweep', 0, 0.36, { hitbox: capsule(2.85, 0.72, 1.48), swingTilt: 1.58, swingYaw: -0.26 }),
    hit('sideKick', 0.34, 0.25, { hitbox: capsule(2.45, 0.68, 1.18), swingScale: 0, impactEffect: 'hebiKick', requiresPriorHit: true }),
    hit('pivotCut', 0.65, 0.39, { hitbox: capsule(2.95, 0.74, 1.34),
      requiresPriorHit: true, swingScale: 1.81, swingTilt: 2.11, swingYaw: 0.26, hitstop: 0.034 }),
  ],
  motion: [move(0.15, 0.48, -0.31), move(0.44, 0.62, -0.52), move(0.71, 1.07, 0.09)],
  poseKeys: [pose(-1, cut), pose(-0.45, coil), pose(0, reverse), pose(0.20, coil), pose(0.34, kick),
    pose(0.48, reverse), pose(0.65, cut), pose(0.79, cut), pose(1)],
  cancelWindow: link('pivotCut', 0.08, 0.14, true),
});

const lightningDance = step({
  startupMultiplier: 1.08, totalMultiplier: 0.94 / 0.55, hitstunMultiplier: 2.75, bufferTime: 0.70,
  hits: [
    hit('firstCut', 0, 0.24, { ...electric, hitbox: capsule(2.85, 0.70, 1.42) }),
    hit('crossCut', 0.30, 0.23, { ...electric, hitbox: capsule(2.90, 0.72, 1.48), swingTilt: 2.24, swingYaw: -0.31, requiresPriorHit: true }),
    hit('returnCut', 0.56, 0.23, { ...electric, hitbox: capsule(2.90, 0.72, 1.32), swingTilt: 0.73, swingYaw: 0.36, requiresPriorHit: true }),
    hit('thrust', 0.76, 0.30, { ...electric, hitbox: capsule(3.10, 0.66, 1.43), swingTilt: 0.15, requiresPriorHit: true, hitstop: 0.038 }),
  ],
  motion: [move(0.12, 0.40), move(0.39, 0.68, 0.27), move(0.61, 0.97, -0.30), move(0.80, 1.52)],
  poseKeys: [pose(-1, cut), pose(-0.37, coil), pose(0, cut), pose(0.15, coil), pose(0.30, reverse),
    pose(0.44, reverse), pose(0.56, cut), pose(0.65, coil), pose(0.76, thrust), pose(0.87, thrust), pose(1)],
  cancelWindow: link('thrust', 0.08, 0.15, true),
});

const rising = { ...kick, rightLeg: -2.1, pitch: -0.38, twist: -0.48 };
const senbon = { ...thrust, pitch: -0.1, leftArm: -1.95, leftElbow: -0.16 };
const bind = { ...coil, leftArm: -1.53, leftElbow: -0.14, pitch: 0.34 };
const slam = { ...thrust, lift: -0.35, pitch: 0.60, leftArm: -0.68, leftKnee: 1.1 };

const finishers: Record<ComboRoute, ComboStepData> = {
  neutral: step({
    finisherName: 'Corte Relampejante',
    hitstunMultiplier: 1.05, knockbackX: 31, knockbackY: 5,
    hits: [hit('thunderExecution', 0, 1, { ...electric, hitbox: capsule(3.30, 0.82, 1.4),
      knockbackScale: 1, hitstop: 0.1, swingScale: 2.9, swingTilt: 0.72 })],
    motion: [move(0.27, 0.78), move(0.49, 1.03)],
    poseKeys: [pose(-1, thrust), pose(-0.33, coil), pose(0, reverse), pose(0.42, reverse), pose(1)],
  }),
  up: step({
    finisherName: 'Senbon Ascendente',
    bufferTime: 0.66,
    totalMultiplier: 1.05 / 0.95, hitstunMultiplier: 1.44, damageMultiplier: 0.74, knockbackX: 4, knockbackY: 18,
    hits: [hit('risingKick', 0, 0.35, { hitbox: capsule(1.85, 0.68, 1.44), swingScale: 0, impactEffect: 'hebiKick', knockbackScale: 0.12 }),
      hit('senbon', 0.31, 0.65, { impactEffect: 'senbon', impactSparks: 14,
        hitbox: capsule(3.25, 0.56, 1.65), requiresPriorHit: 'clean', knockbackScale: 1, hitstop: 0.06, swingScale: 0 })],
    motion: [move(0.25, 0.72), move(0.51, 0.95)],
    poseKeys: [pose(-1, thrust), pose(-0.4, coil), pose(0, rising), pose(0.31, senbon), pose(0.54, senbon), pose(1)],
    cancelWindow: { afterEvent: 'senbon', afterStartup: 0.14, duration: 0.19,
      requiresHit: true, afterConfirmedEvent: true, dashRequiresAirborneTarget: true,
      toSkill: true, toDash: true, toAssist: true },
  }),
  down: step({
    finisherName: 'Queda da Serpente',
    totalMultiplier: 1.15 / 0.95, hitstunMultiplier: 1.60, damageMultiplier: 0.89, knockbackX: 4, knockbackY: -24,
    hits: [hit('serpentBind', 0, 0.30, { hitbox: capsule(2.48, 0.65, 1.18),
      swingScale: 0, knockbackScale: 0, impactEffect: 'serpentBind' }),
      hit('serpentSlam', 0.36, 0.70, { hitbox: capsule(2.65, 0.72, 0.86),
        requiresPriorHit: 'clean', knockbackScale: 1, hitstop: 0.12, swingScale: 0 })],
    motion: [move(0.23, 0.68), move(0.55, 0.88)],
    poseKeys: [pose(-1, thrust), pose(-0.35, coil), pose(0, bind), pose(0.18, bind), pose(0.36, slam), pose(0.61, slam), pose(1)],
  }),
};

const groundRoute = (route: ComboRoute): ComboRouteData =>
  ({ steps: [quickDraw, uchihaFlow, lightningDance, finishers[route]] });

export const sasukeRoutes = { neutral: groundRoute('neutral'), up: groundRoute('up'), down: groundRoute('down') };

export const sasukeAerial: readonly [ComboStepData, ComboStepData] = [
  step({
    ...quickDraw, startupMultiplier: 0.75, totalMultiplier: 0.42 / 0.55,
    hitstunMultiplier: 1.25, hitboxRadius: 1.23, knockbackX: 2.2, bufferTime: 0.22,
    hits: [hit('quickDraw', 0, 1, { hitbox: capsule(3.15, 1.23, 1.25) })],
    cancelWindow: { ...link('quickDraw', 0.035, 0.12), toSkill: false, toUltimate: false },
  }),
  step({
    ...finishers.down, finisherName: 'Corte Aéreo Descendente', startupMultiplier: 0.6, totalMultiplier: 0.60 / 0.95,
    hitstunMultiplier: 1, damageMultiplier: 0.66, hitboxRadius: 1.24,
    hits: [hit('aerialCut', 0, 1, { knockbackScale: 1, hitstop: 0.06 })],
    poseKeys: [pose(-1, cut), pose(-0.36, coil), pose(0, slam), pose(0.33, slam), pose(1)],
  }),
];

const wingLeft = { ...reverse, leftArm: -1.12, leftShoulderRoll: -0.88, twist: 1.15, lean: -0.23 };
const wingRight = { ...cut, rightArm: -0.48, leftArm: -1.15, rightShoulderRoll: 0.86, twist: -1.15, lean: 0.24 };
const dark = { impactSparks: 13, impactEffect: 'hebiLightning' } as const;
const wingCut = step({
  ...quickDraw, totalMultiplier: 0.65 / 0.55, hitstunMultiplier: 1.58, bufferTime: 0.48,
  hits: [hit('cursedDraw', 0, 0.54, { hitbox: drawVolume }),
    hit('leftWing', 0.43, 0.46, { swingScale: 1.44, hitbox: capsule(2.40, 0.68, 1.44), requiresPriorHit: true })],
  motion: [move(0.23, 0.77), move(0.59, 1.16, 0.19)],
  poseKeys: [pose(-1), pose(-0.42, coil), pose(0, cut), pose(0.20, reverse), pose(0.43, wingLeft), pose(0.67, wingLeft), pose(1)],
  cancelWindow: link('leftWing', 0.13, 0.13),
});
export const cursedPredictiveSlash = step({
  ...wingCut, hitstunMultiplier: 1.76,
  hits: [hit('cursedRead', 0, 0.54, { hitbox: { ...drawVolume, range: 2.41 }, impactEffect: 'hebiRead' }),
    hit('leftWing', 0.43, 0.46, { ...dark, hitbox: capsule(2.62, 0.68, 1.44), requiresPriorHit: true, swingScale: 1.55 })],
  motion: [move(0.23, 0.77, 0.32), move(0.59, 1.16, 0.39)],
  poseKeys: [pose(-1), pose(-0.42, { ...coil, lean: -0.22 }), pose(0, { ...cut, lean: 0.17 }),
    pose(0.20, reverse), pose(0.43, wingLeft), pose(0.67, wingLeft), pose(1)],
});
const predatoryFlow = step({
  ...uchihaFlow, totalMultiplier: 1 / 0.55, hitstunMultiplier: 2.55,
  hits: [hit('sweep', 0, 0.36, { hitbox: capsule(2.3, 0.62, 1.48) }),
    hit('knee', 0.33, 0.25, { hitbox: capsule(1.64, 0.6, 1.25), requiresPriorHit: true, swingScale: 0, impactEffect: 'hebiKick' }),
    hit('rightWing', 0.65, 0.39, { hitbox: capsule(2.44, 0.72, 1.36), requiresPriorHit: true, swingScale: 1.64 })],
  poseKeys: [pose(-1, cut), pose(-0.42, coil), pose(0, reverse), pose(0.18, coil),
    pose(0.33, { ...kick, rightKnee: 1.55 }), pose(0.51, coil), pose(0.65, wingRight), pose(1)],
  cancelWindow: link('rightWing', 0.12, 0.16, true),
});
const darkDance = step({
  ...lightningDance, totalMultiplier: 1.50 / 0.55, hitstunMultiplier: 4.02,
  hits: [
    hit('darkCut', 0, 0.18, { ...dark, hitbox: capsule(2.28, 0.60, 1.41) }),
    hit('darkCross', 0.24, 0.18, { ...dark, hitbox: capsule(2.36, 0.63, 1.43), swingTilt: 2.18, swingYaw: -0.32, requiresPriorHit: true }),
    hit('wingDrive', 0.45, 0.21, { hitbox: capsule(2.44, 0.74, 1.39), requiresPriorHit: true }),
    hit('spinKick', 0.63, 0.18, { hitbox: capsule(1.88, 0.63, 1.18), requiresPriorHit: true, swingScale: 0, impactEffect: 'hebiKick' }),
    hit('onyxThrust', 0.80, 0.25, { ...dark, hitbox: capsule(2.65, 0.53, 1.41), requiresPriorHit: true, hitstop: 0.047 }),
  ],
  poseKeys: [pose(-1, wingRight), pose(-0.36, coil), pose(0, cut), pose(0.12, coil), pose(0.24, reverse),
    pose(0.45, wingLeft), pose(0.63, kick), pose(0.73, coil), pose(0.8, thrust), pose(1)],
  cancelWindow: link('onyxThrust', 0.075, 0.145, true),
});

const cursedEnders: Record<ComboRoute, ComboStepData> = {
  neutral: step({
    ...finishers.neutral, finisherName: 'Corte Ônix', hitstunMultiplier: 1.23, knockbackX: 33,
    hits: [hit('onyxCut', 0, 0.42, { ...dark, hitbox: capsule(2.66, 0.68, 1.43) }),
      hit('closingWing', 0.35, 0.58, { hitbox: capsule(2.78, 0.76, 1.36), requiresPriorHit: true,
        swingScale: 2.39, hitstop: 0.105, knockbackScale: 1 })],
    poseKeys: [pose(-1, thrust), pose(-0.4, coil), pose(0, reverse), pose(0.35, wingRight), pose(1)],
  }),
  up: step({
    ...finishers.up, finisherName: 'Ascensão Amaldiçoada', totalMultiplier: 1, knockbackY: 18,
    hits: [hit('ascension', 0, 1, { ...dark, hitbox: capsule(2.55, 0.78, 1.52), knockbackScale: 1, hitstop: 0.07 })],
    poseKeys: [pose(-1, thrust), pose(-0.42, coil), pose(0, { ...wingLeft, pitch: -0.41 }), pose(0.52, wingLeft), pose(1)],
    cancelWindow: { ...finishers.up.cancelWindow!, afterEvent: 'ascension', afterStartup: 0.12 },
  }),
  down: step({
    ...finishers.down, finisherName: 'Queda Alada', totalMultiplier: 1, hitstunMultiplier: 1.5,
    hits: [hit('wingLift', 0, 0.32, { hitbox: capsule(2.42, 0.68, 1.34), knockbackScale: 0 }),
      hit('wingSlam', 0.36, 0.68, { ...dark, hitbox: capsule(2.55, 0.73, 1.0),
        requiresPriorHit: 'clean', knockbackScale: 1, hitstop: 0.12 })],
    poseKeys: [pose(-1, thrust), pose(-0.3, coil), pose(0, wingLeft), pose(0.36, { ...wingRight, ...slam }), pose(1)],
  }),
};
const cursedRoute = (route: ComboRoute): ComboRouteData =>
  ({ steps: [wingCut, predatoryFlow, darkDance, cursedEnders[route]] });
export const sasukeAwakenedRoutes = { neutral: cursedRoute('neutral'), up: cursedRoute('up'), down: cursedRoute('down') };
export const sasukeAwakenedAerial: readonly [ComboStepData, ComboStepData] = [
  step({ ...sasukeAerial[0], hitstunMultiplier: 1.68,
    hits: [hit('airWing', 0, 1, { ...dark, hitbox: capsule(3.15, 1.23, 1.25) })],
    cancelWindow: { ...link('airWing', 0.035, 0.18), toUltimate: false },
    poseKeys: [pose(-1, coil), pose(0, wingLeft), pose(0.27, wingLeft), pose(1)] }),
  step({ ...sasukeAerial[1], finisherName: 'Anjo Caído', hits: [hit('airFallenAngel', 0, 1, { ...dark, knockbackScale: 1, hitstop: 0.085 })],
    poseKeys: [pose(-1, thrust), pose(-0.36, wingLeft), pose(0, { ...wingRight, ...slam }), pose(1)] }),
];

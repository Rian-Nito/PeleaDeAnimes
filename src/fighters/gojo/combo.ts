import type { ComboPose, ComboPoseKey, ComboRoute, ComboRouteData, ComboStepData } from '../../types';

const stance: ComboPose = {
  lift: -0.05, pitch: 0.02, twist: -0.15, lean: 0,
  leftArm: -0.43, rightArm: -0.18, leftElbow: -0.85, rightElbow: -0.75,
  leftLeg: -0.22, rightLeg: 0.19, leftKnee: 0.42, rightKnee: 0.34,
};

function pose(at: number, channels: Partial<ComboPose> = {}): ComboPoseKey {
  return { at, pose: { ...stance, ...channels } };
}

function strike(id: string, range: number, radius: number, height: number, swingScale: number, impactSparks: number) {
  return {
    id, at: 0, weight: 1, swingScale, impactSparks,
    hitbox: { shape: 'capsule' as const, range, radius, offsetY: height },
  };
}

export const gojoSkillChoreography: Readonly<Partial<Record<string, {
  poses: readonly ComboPoseKey[];
  motion: NonNullable<ComboStepData['motion']>;
  windupTurnRate?: number;
}>>> = {
  blue: {
    poses: [
      pose(-1),
      pose(-0.45, { lift: -0.12, twist: -0.48, leftArm: -1.25, leftElbow: -1.21, rightLeg: 0.32 }),
      pose(0, { lift: -0.1, pitch: 0.16, twist: 0.53, leftArm: -1.64, leftElbow: -0.28, leftLeg: -0.55 }),
      pose(0.11, { pitch: -0.1, leftArm: -1.18, leftElbow: -1.28, rightKnee: 0.67 }),
      pose(0.24),
    ],
    motion: [{ at: -1, forward: 0, side: 0 }, { at: 0, forward: 0.12, side: -0.42, ease: 'smooth' }],
  },
  red: {
    poses: [
      pose(-1),
      pose(-0.46, { lift: -0.17, twist: 0.52, rightArm: -0.85, rightElbow: -1.59, rightKnee: 0.61 }),
      pose(0, { lift: -0.09, pitch: 0.33, twist: -0.42, rightArm: -1.82, rightElbow: -0.07, leftLeg: -0.61 }),
      pose(0.10, { pitch: -0.16, twist: -0.29, rightArm: -1.41, rightElbow: -0.24, rightKnee: 0.72 }),
      pose(0.26),
    ],
    motion: [{ at: -1, forward: 0, side: 0 }, { at: 0, forward: 0.06, side: 0.36, ease: 'smooth' },
      { at: 0.12, forward: -0.22, side: 0.41, ease: 'smooth' }],
  },
  purple: {
    poses: [
      pose(-1),
      pose(-0.65, { lift: -0.18, rightArm: -1.31, leftArm: -1.23, rightShoulderRoll: 0.49, leftShoulderRoll: -0.56 }),
      pose(-0.22, { lift: -0.23, rightArm: -1.45, leftArm: -1.42, rightElbow: -1.06, leftElbow: -0.99 }),
      pose(0, { lift: -0.12, pitch: 0.22, rightArm: -1.74, leftArm: -1.69, rightElbow: -0.09, leftElbow: -0.11 }),
      pose(0.18, { lift: -0.17, pitch: -0.12, rightArm: -1.56, leftArm: -1.43, rightKnee: 0.94 }),
      pose(0.41),
    ],
    motion: [{ at: -1, forward: 0, side: 0 }, { at: -0.38, forward: -0.13, side: -0.26, ease: 'smooth' },
      { at: 0.17, forward: -0.37, side: -0.26, ease: 'smooth' }],
  },
  teleport: {
    poses: [
      pose(-1),
      pose(-0.4, { lift: -0.23, pitch: 0.21, twist: 0.49, rightArm: -0.2, rightElbow: -1.66, leftKnee: 0.95 }),
      pose(0, { lift: -0.05, pitch: 0.29, twist: -0.62, rightArm: -1.66, rightElbow: -0.19, leftLeg: -0.52 }),
      pose(0.24),
    ],
    motion: [{ at: -1, forward: 0, side: 0 }, { at: 0, forward: -0.1, side: 0.32, ease: 'smooth' }],
  },
};

const opener: readonly Partial<ComboStepData>[] = [
  {
    hits: [{ ...strike('leadPalm', 3.05, 0.72, 1.48, 0.44, 4), hitstop: 0.04 }],
    totalMultiplier: 1.35, bufferTime: 0.38,
    cancelWindow: { afterStartup: 0.08, duration: 0.16, requiresHit: true, toM1: true },
    knockbackX: 3.8,
    motion: [
      { at: 0.16, forward: -0.09, side: -0.17, ease: 'smooth' },
      { at: 0.39, forward: 0.91, side: -0.63, ease: 'smooth' },
      { at: 0.66, forward: 1.15, side: -0.57, ease: 'smooth' },
    ],
    poseKeys: [
      pose(-1),
      pose(-0.46, { twist: -0.61, leftArm: -0.92, leftElbow: -1.25, leftShoulderRoll: -0.37, rightLeg: 0.39 }),
      pose(0, { lift: -0.08, pitch: 0.17, twist: 0.47, leftArm: -1.58, leftElbow: -0.19,
        leftShoulderRoll: 0.17, rightArm: -0.54, leftLeg: -0.52 }),
      pose(0.27, { twist: 0.39, leftArm: -1.32, leftElbow: -0.37, leftLeg: -0.43 }),
      pose(1),
    ],
  },
  {
    totalMultiplier: 2.15, hitstunMultiplier: 1.45, bufferTime: 0.58,
    cancelWindow: { afterEvent: 'backhand', afterStartup: 0.09, duration: 0.16, requiresHit: true, toM1: true, toSkill: true, toDash: true },
    hits: [{ ...strike('checkingKick', 3.15, 0.74, 1.14, 0.55, 5), weight: 0.46, hitstop: 0.043 },
      { ...strike('backhand', 3.05, 0.76, 1.62, 0.48, 5), at: 0.43, weight: 0.54, requiresPriorHit: true, hitstop: 0.055 }],
    knockbackX: 4.2,
    motion: [
      { at: 0.14, forward: 0.08, side: 0.27, ease: 'smooth' },
      { at: 0.35, forward: 0.83, side: 1.14, ease: 'smooth' },
      { at: 0.62, forward: 1.08, side: 1.19, ease: 'smooth' },
    ],
    poseKeys: [
      pose(-1, { leftArm: -1.32, twist: 0.34 }),
      pose(-0.48, { lift: -0.19, pitch: -0.15, twist: 0.36, lean: 0.16,
        rightLeg: -0.83, rightKnee: 1.41, leftShoulderRoll: -0.45 }),
      pose(0, { lift: 0.02, pitch: -0.32, twist: 0.21, lean: 0.29,
        rightLeg: -1.69, rightKnee: 0.1, rightHipRoll: 0.21, leftArm: 0.17 }),
      pose(0.21, { pitch: -0.21, rightLeg: -1.23, rightKnee: 0.44, rightHipRoll: 0.16 }),
      pose(0.32, { twist: 0.78, rightElbow: -1.45, rightLeg: -0.46, leftKnee: 0.72 }),
      pose(0.43, { twist: -0.64, rightArm: -1.58, rightElbow: -0.24, rightShoulderRoll: 0.58, leftLeg: -0.42 }),
      pose(1),
    ],
  },
  {
    startupMultiplier: 1.05,
    totalMultiplier: 2.45, hitstunMultiplier: 2.0, bufferTime: 0.68,
    cancelWindow: { afterEvent: 'spatialPalm', afterStartup: 0.07, duration: 0.17, requiresHit: true, toM1: true },
    hits: [{ ...strike('pivotElbow', 3.00, 0.78, 1.41, 0.51, 5), weight: 0.36, hitstop: 0.045 },
      { ...strike('blueDraw', 3.25, 0.80, 1.38, 0, 4), at: 0.26, weight: 0.22, knockbackScale: -0.55,
        impactEffect: 'blueDraw', hitstop: 0.032, requiresPriorHit: true },
      { ...strike('spatialPalm', 3.15, 0.80, 1.52, 0.64, 7), at: 0.59, weight: 0.42, hitstop: 0.068, requiresPriorHit: true }],
    knockbackX: 3.7,
    motion: [
      { at: 0.12, forward: 0.08, side: -0.43, ease: 'smooth' },
      { at: 0.36, forward: 0.76, side: -0.96, ease: 'smooth' },
      { at: 0.67, forward: 1.18, side: -0.84, ease: 'smooth' },
    ],
    poseKeys: [
      pose(-1, { pitch: -0.13, rightLeg: -0.56 }),
      pose(-0.41, { lift: -0.2, pitch: 0.18, twist: 1.01, rightArm: -1.11,
        rightShoulderRoll: 0.87, rightElbow: -1.9 }),
      pose(0, { lift: -0.18, pitch: 0.37, twist: -1.13, lean: -0.24,
        rightArm: -1.31, rightElbow: -1.68, rightShoulderRoll: -0.39, leftLeg: -0.62 }),
      pose(0.26, { pitch: -0.09, twist: -0.36, leftArm: -1.55, leftElbow: -0.27, rightArm: -0.75 }),
      pose(0.43, { pitch: -0.16, twist: 0.50, leftArm: -0.95, leftElbow: -1.64, rightKnee: 0.70 }),
      pose(0.59, { pitch: 0.24, twist: -0.62, rightArm: -1.78, rightElbow: -0.08, leftLeg: -0.64 }),
      pose(1),
    ],
  },
];

const finishers: Record<ComboRoute, Partial<ComboStepData>> = {
  neutral: {
    finisherName: 'Palmas de Repulsão',
    hitstunMultiplier: 1.1,
    hits: [{ ...strike('repellingPalm', 3.45, 0.86, 1.42, 0.73, 9), hitstop: 0.112, impactEffect: 'repulsion' }],
    motion: [
      { at: 0.19, forward: -0.13, side: 0.13, ease: 'smooth' },
      { at: 0.38, forward: 1.28, side: 0.61, ease: 'smooth' },
      { at: 0.61, forward: 1.49, side: 0.7, ease: 'smooth' },
    ],
    poseKeys: [
      pose(-1, { twist: -0.72, pitch: 0.22 }),
      pose(-0.37, { lift: -0.2, twist: -0.51, pitch: -0.14, leftArm: -1.21, rightArm: -1.17,
        leftElbow: -1.52, rightElbow: -1.49, leftShoulderRoll: -0.38, rightShoulderRoll: 0.43 }),
      pose(0, { pitch: 0.34, twist: 0.31, leftArm: -1.67, rightArm: -1.5,
        leftElbow: -0.1, rightElbow: -0.15, leftLeg: -0.62 }),
      pose(0.26, { pitch: 0.22, leftArm: -1.51, rightArm: -1.35, leftElbow: -0.22, rightElbow: -0.45 }),
      pose(1),
    ],
  },
  up: {
    finisherName: 'Chute Ascendente',
    cancelWindow: { afterEvent: 'risingKick', afterStartup: 0.13, duration: 0.16,
      toDash: true, requiresHit: true, afterConfirmedEvent: true, dashRequiresAirborneTarget: true },
    hitstunMultiplier: 1.12,
    hits: [{ ...strike('risingKick', 3.35, 0.86, 1.75, 0.79, 9), hitstop: 0.104, impactEffect: 'repulsion' }],
    motion: [
      { at: 0.19, forward: 0.11, side: -0.25, ease: 'smooth' },
      { at: 0.41, forward: 1.1, side: -0.58, ease: 'smooth' },
      { at: 0.65, forward: 1.37, side: -0.61, ease: 'smooth' },
    ],
    poseKeys: [
      pose(-1),
      pose(-0.43, { lift: -0.19, pitch: 0.28, twist: -0.43, leftKnee: 0.95, rightLeg: -0.9, rightKnee: 1.51 }),
      pose(0, { lift: 0.16, pitch: -0.43, lean: 0.21, rightLeg: -2.31, rightKnee: 0.12,
        rightHipRoll: 0.38, leftLeg: 0.21, leftArm: 0.45 }),
      pose(0.22, { lift: 0.08, pitch: -0.3, rightLeg: -1.93, rightKnee: 0.24, rightHipRoll: 0.24 }),
      pose(1),
    ],
  },
  down: {
    finisherName: 'Varrida Espacial',
    hitstunMultiplier: 1.12,
    hits: [{ ...strike('sweepingHeel', 3.40, 0.90, 0.78, 0.82, 8), hitstop: 0.109, impactEffect: 'repulsion' }],
    motion: [
      { at: 0.16, forward: 0.03, side: 0.27, ease: 'smooth' },
      { at: 0.38, forward: 0.97, side: 0.78, ease: 'smooth' },
      { at: 0.63, forward: 1.38, side: 0.9, ease: 'smooth' },
    ],
    poseKeys: [
      pose(-1),
      pose(-0.42, { lift: -0.17, twist: 0.95, leftLeg: -0.87, leftKnee: 1.38,
        leftHipRoll: -0.44, rightShoulderRoll: 0.58 }),
      pose(0, { lift: -0.28, pitch: 0.48, twist: -0.73, lean: 0.44, leftLeg: -0.93,
        leftKnee: 0.12, leftHipRoll: -0.73, rightKnee: 1.37, leftShoulderRoll: -0.61 }),
      pose(0.31, { lift: -0.31, pitch: 0.37, twist: -1.22, leftHipRoll: -0.42, rightKnee: 1.38 }),
      pose(1),
    ],
  },
};

export const gojoAerialCombo: readonly [ComboStepData, ComboStepData] = [
  {
    startupMultiplier: 0.92, totalMultiplier: 1.05, hitstunMultiplier: 0.95,
    hitboxRadius: 1.12, guardDamageMultiplier: 0.9, knockbackX: 2.2, knockbackY: 1,
    whiffRecovery: 0.11, blockRecovery: 0.22, blockPushback: 8,
    cancelWindow: { afterEvent: 'airPalm', afterStartup: 0.035, duration: 0.14, toM1: true,
      requiresHit: true, m1RequiresHit: true },
    hits: [{ ...strike('airPalm', 3.05, 1.12, 1.18, 0.55, 6), hitstop: 0.05 }],
    motion: [{ at: 0.28, forward: 0.68, side: 0.03, ease: 'smooth' }, { at: 0.60, forward: 0.82, side: 0.05 }],
    poseKeys: [pose(-1), pose(-0.42, { twist: -0.44, rightArm: -0.82, rightElbow: -1.43, leftKnee: 0.95 }),
      pose(0, { pitch: 0.16, twist: 0.35, rightArm: -1.78, rightElbow: -0.13, leftKnee: 0.83 }),
      pose(0.28, { rightArm: -1.25, rightElbow: -0.56, leftArm: -0.91, leftKnee: 0.72 }), pose(1)],
  },
  {
    finisherName: 'Repulsão Descendente',
    startupMultiplier: 0.88, totalMultiplier: 0.97, hitstunMultiplier: 1.0,
    hitboxRadius: 1.24, guardDamageMultiplier: 1, knockbackX: 4, knockbackY: -29,
    whiffRecovery: 0.19, blockRecovery: 0.29, blockPushback: 9,
    hits: [{ ...strike('airRepulsion', 3.24, 1.24, 1.06, 0.80, 10), hitstop: 0.106, impactEffect: 'repulsion' }],
    motion: [{ at: 0.34, forward: 0.68, side: 0, ease: 'smooth' }, { at: 0.62, forward: 0.88, side: 0 }],
    poseKeys: [pose(-1), pose(-0.43, { lift: 0.07, pitch: -0.30, leftArm: -1.41, rightArm: -1.40,
      leftElbow: -1.42, rightElbow: -1.44, rightKnee: 0.94 }),
      pose(0, { lift: 0.03, pitch: 0.67, leftArm: -1.43, rightArm: -1.52, leftElbow: -0.09, rightElbow: -0.12,
        rightKnee: 0.70 }), pose(0.31, { pitch: 0.34, leftArm: -1.25, rightArm: -1.40 }), pose(1)],
  },
];

export function createGojoComboRoutes(routes: Record<ComboRoute, ComboRouteData>): Record<ComboRoute, ComboRouteData> {
  const [first, second, third, neutralFinisher] = routes.neutral.steps;
  const base = [
    { ...first, ...opener[0] },
    { ...second, ...opener[1] },
    { ...third, ...opener[2] },
  ] as const;
  return {
    neutral: { steps: [...base, { ...neutralFinisher, ...finishers.neutral }] },
    up: { steps: [...base, { ...routes.up.steps[3], ...finishers.up }] },
    down: { steps: [...base, { ...routes.down.steps[3], ...finishers.down }] },
  };
}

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

const opener: readonly Partial<ComboStepData>[] = [
  {
    hits: [strike('leadPalm', 3.55, 0.74, 1.48, 0.44, 4)],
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
    totalMultiplier: 1.12,
    hits: [strike('checkingKick', 3.68, 0.77, 1.14, 0.55, 5)],
    knockbackX: 4.2,
    motion: [
      { at: 0.14, forward: 0.08, side: 0.27, ease: 'smooth' },
      { at: 0.35, forward: 0.83, side: 0.92, ease: 'smooth' },
      { at: 0.62, forward: 1.08, side: 0.97, ease: 'smooth' },
    ],
    poseKeys: [
      pose(-1, { leftArm: -1.32, twist: 0.34 }),
      pose(-0.48, { lift: -0.19, pitch: -0.15, twist: 0.36, lean: 0.16,
        rightLeg: -0.83, rightKnee: 1.41, leftShoulderRoll: -0.45 }),
      pose(0, { lift: 0.02, pitch: -0.32, twist: 0.21, lean: 0.29,
        rightLeg: -1.69, rightKnee: 0.1, rightHipRoll: 0.21, leftArm: 0.17 }),
      pose(0.21, { pitch: -0.21, rightLeg: -1.23, rightKnee: 0.44, rightHipRoll: 0.16 }),
      pose(1),
    ],
  },
  {
    startupMultiplier: 1.1,
    totalMultiplier: 1.18,
    bufferTime: 0.25,
    cancelWindow: { afterStartup: 0.05, duration: 0.1, requiresHit: true, toM1: true },
    hits: [strike('pivotElbow', 3.42, 0.84, 1.41, 0.51, 5)],
    knockbackX: 3.7,
    motion: [
      { at: 0.16, forward: 0.05, side: -0.35, ease: 'smooth' },
      { at: 0.36, forward: 0.76, side: -0.96, ease: 'smooth' },
      { at: 0.67, forward: 1.18, side: -0.84, ease: 'smooth' },
    ],
    poseKeys: [
      pose(-1, { pitch: -0.13, rightLeg: -0.56 }),
      pose(-0.41, { lift: -0.2, pitch: 0.18, twist: 1.01, rightArm: -1.11,
        rightShoulderRoll: 0.87, rightElbow: -1.9 }),
      pose(0, { lift: -0.18, pitch: 0.37, twist: -1.13, lean: -0.24,
        rightArm: -1.31, rightElbow: -1.68, rightShoulderRoll: -0.39, leftLeg: -0.62 }),
      pose(0.25, { pitch: 0.28, twist: -0.9, rightArm: -1.13, rightElbow: -1.49, leftLeg: -0.49 }),
      pose(1),
    ],
  },
];

const finishers: Record<ComboRoute, Partial<ComboStepData>> = {
  neutral: {
    hits: [strike('repellingPalm', 3.85, 0.92, 1.42, 0.73, 9)],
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
    hits: [strike('risingKick', 3.62, 0.9, 1.75, 0.79, 9)],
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
    hits: [strike('sweepingHeel', 3.69, 0.98, 0.78, 0.82, 8)],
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

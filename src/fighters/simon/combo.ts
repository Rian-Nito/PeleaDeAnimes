import type { ComboPose, ComboPoseKey, ComboRoute, ComboRouteData, ComboStepData } from '../../types';

const guard: ComboPose = {
  lift: -0.13, pitch: 0.18, twist: -0.24, lean: 0.06,
  leftArm: -0.56, rightArm: -0.28, leftElbow: -1.22, rightElbow: -1.42,
  leftLeg: -0.34, rightLeg: 0.38, leftKnee: 0.64, rightKnee: 0.34,
};
const coil: Partial<ComboPose> = {
  lift: -0.29, pitch: 0.30, twist: -0.59, lean: -0.23,
  rightArm: 0.31, rightElbow: -1.66, leftArm: -0.84, leftLeg: 0.23, rightLeg: -0.57, rightKnee: 0.96,
};
const thrust: Partial<ComboPose> = {
  lift: -0.15, pitch: 0.37, twist: -0.18, lean: 0.09,
  rightArm: -1.79, rightElbow: -0.17, leftArm: 0.33, leftLeg: -0.64, rightLeg: 0.60, leftKnee: 0.83,
};
const sweep: Partial<ComboPose> = {
  lift: -0.20, pitch: 0.23, twist: 0.69, lean: 0.30,
  rightArm: -1.30, rightShoulderRoll: -0.42, rightElbow: -0.49,
  leftArm: 0.26, rightLeg: -0.59, leftLeg: 0.53, rightKnee: 0.85,
};
const knee: Partial<ComboPose> = {
  lift: 0.08, pitch: -0.29, twist: -0.36, lean: 0.24, rightArm: 0.72,
  leftArm: -1.32, leftElbow: -0.58, rightLeg: -1.94, rightKnee: 1.82, leftLeg: 0.28, leftKnee: 0.33,
};
const elbow: Partial<ComboPose> = {
  lift: -0.32, pitch: 0.52, twist: -0.93, lean: -0.18, leftArm: -0.91,
  leftShoulderRoll: 0.15, leftElbow: -2.0, rightArm: 0.52, rightElbow: -1.5,
  leftLeg: -0.82, leftKnee: 1.1, rightLeg: 0.48, rightHipRoll: 0.28,
};
const planted: Partial<ComboPose> = {
  ...coil, lift: -0.40, pitch: 0.42, rightLeg: -0.88, rightKnee: 1.37, leftLeg: 0.72, leftHipRoll: -0.29,
};
const pose = (at: number, channels: Partial<ComboPose> = {}): ComboPoseKey => ({ at, pose: { ...guard, ...channels } });
const move = (at: number, forward: number) => ({ at, forward, side: 0, ease: 'smooth' as const });
const contact = (range: number, radius: number, offsetY: number, lateralScale: number) =>
  ({ shape: 'capsule' as const, range, radius, offsetY, lateralScale });

const boreTap = 0.37;
const crossCut = 0.40;
const drillRecast = 0.23;
const drillBurst = 0.53;
const tracking: NonNullable<ComboStepData['motionTracking']> = {
  turnRate: 5.4, maxTurn: 0.95, maxDistance: 3.8, maxHeightGap: 1.2,
  desiredDistance: 1.95, catchUpSpeed: 2.1, orbitConfirmedTarget: true,
};
const opening: readonly Partial<ComboStepData>[] = [
  {
    startupMultiplier: 2.70, totalMultiplier: 2.60, hitstunMultiplier: 1.66, bufferTime: 0.64,
    knockbackX: 6.4,
    hits: [
      { id: 'stepInPalm', at: 0, weight: 0.40, hitstop: 0.033, knockbackScale: 0.45,
        hitbox: contact(2.50, 0.75, 1.52, 1.50), swingScale: 0, impactSparks: 4 },
      { id: 'boosterJab', at: boreTap, weight: 0.60, requiresPriorHit: true, hitstop: 0.050,
        hitbox: contact(3.05, 0.68, 1.28, 1.30), swingScale: 0, impactEffect: 'spiralDrive' },
    ],
    motion: [move(0.10, 0.06), move(0.30, 1.00), move(0.46, 1.00),
      move(0.56, 1.42)],
    poseKeys: [pose(-1), pose(-0.67, { ...coil, leftLeg: -0.80, leftHipRoll: -0.40 }),
      pose(0, { ...sweep, twist: -0.61, lean: -0.16, leftArm: -1.73, leftElbow: -0.16,
        rightArm: 0.60, leftLeg: -0.85, rightLeg: 0.68, leftKnee: 0.96 }),
      pose(0.17, planted), pose(boreTap, thrust), pose(0.66, thrust), pose(1)],
  },
  {
    startupMultiplier: 2.72, totalMultiplier: 2.98, hitstunMultiplier: 1.90, bufferTime: 0.74,
    knockbackX: 6.9, groundHop: { height: 0.59, peakAt: 0.73 },
    hits: [
      { id: 'bankingKnee', at: 0, weight: 0.44, knockbackScale: 0.46, hitstop: 0.038, swingScale: 0,
        hitbox: contact(2.65, 0.78, 0.98, 1.52), impactSparks: 6 },
      { id: 'returnBore', at: crossCut, weight: 0.56, requiresPriorHit: true, hitstop: 0.059,
        hitbox: contact(2.85, 0.82, 1.65, 1.60), swingScale: 1.35 },
    ],
    motion: [move(0.08, 0.08), move(0.26, 0.95), move(0.46, 0.95),
      move(0.56, 1.28)],
    poseKeys: [pose(-1, thrust), pose(-0.59, { ...coil, lean: 0.15, rightLeg: -0.84 }),
      pose(0, knee), pose(0.19, { ...planted, lean: 0.16, twist: -1.15 }), pose(crossCut, sweep),
      pose(0.71, sweep), pose(1)],
  },
  {
    startupMultiplier: 3.00, totalMultiplier: 4.10, hitstunMultiplier: 2.75, bufferTime: 1.00,
    knockbackX: 7.3,
    hits: [
      { id: 'pivotElbow', at: 0, weight: 0.28, knockbackScale: 0.48, hitstop: 0.034, feelScale: 0.70,
        hitbox: contact(2.60, 0.78, 1.50, 1.55), swingScale: 0, impactSparks: 5 },
      { id: 'lowBore', at: drillRecast, weight: 0.29, knockbackScale: 0.55,
        requiresPriorHit: true, hitstop: 0.032, swingScale: 0, feelScale: 0.72,
        hitbox: contact(2.95, 0.76, 0.90, 1.45), impactEffect: 'spiralDrive' },
      { id: 'spiralBurst', at: drillBurst, weight: 0.43, requiresPriorHit: true, hitstop: 0.071,
        impactSparks: 9, hitbox: contact(3.32, 0.85, 1.48, 1.52), impactEffect: 'spiralDrive', swingScale: 0 },
    ],
    motion: [move(0.09, 0.12), move(0.21, 0.77), move(0.32, 0.77),
      move(0.40, 1.04), move(0.51, 1.04), move(0.63, 2.26)],
    poseKeys: [pose(-1, sweep), pose(-0.64, { ...coil, twist: 0.87, leftArm: 0.42 }),
      pose(0, elbow), pose(0.11, planted),
      pose(drillRecast, { ...thrust, lift: -0.43, rightArm: -0.98, pitch: 0.61, lean: -0.25 }),
      pose(0.38, { ...planted, twist: -0.49, rightElbow: -1.26, leftArm: -1.25, leftElbow: -0.82 }),
      pose(drillBurst, { ...thrust, lift: -0.02, pitch: 0.32, rightArm: -2.03, leftKnee: 1.04 }),
      pose(0.76, thrust), pose(1)],
  },
];

const rising: Partial<ComboPose> = {
  ...thrust, lift: 0.13, pitch: -0.35, twist: -0.23, rightArm: -2.33, leftLeg: -0.93, leftKnee: 1.12,
};
const diving: Partial<ComboPose> = {
  ...thrust, lift: -0.37, pitch: 0.64, rightArm: -0.69, rightElbow: -0.26, leftKnee: 1.19,
};
const finishers: Record<ComboRoute, Partial<ComboStepData>> = {
  neutral: {
    startupMultiplier: 1.90, totalMultiplier: 1.72,
    hits: [{ id: 'spiralPiledriver', at: 0, weight: 1, swingScale: 2.25, hitstop: 0.116, impactEffect: 'spiralDrive' }],
    motion: [move(0.20, 0), move(0.30, 0.25), move(0.42, 1.44), move(0.54, 1.58)],
    poseKeys: [pose(-1, thrust), pose(-0.56, { ...coil, lean: 0.22 }),
      pose(0, { ...thrust, pitch: 0.49, rightArm: -2.0 }), pose(0.28, thrust), pose(0.56, coil), pose(1)],
  },
  up: {
    startupMultiplier: 1.92, totalMultiplier: 1.64,
    hits: [{ id: 'risingSpiral', at: 0, weight: 1, swingScale: 2.15, hitstop: 0.105, impactEffect: 'spiralDrive' }],
    motion: [move(0.17, 0.18), move(0.30, 0.44), move(0.43, 1.57), move(0.67, 1.90)],
    poseKeys: [pose(-1, thrust), pose(-0.39, { ...coil, lift: -0.40 }), pose(0, rising),
      pose(0.22, { ...rising, lift: 0.06 }), pose(0.58, { ...coil, lift: -0.22 }), pose(1)],
  },
  down: {
    startupMultiplier: 1.98, totalMultiplier: 1.67, hitRecoveryCap: 0.42,
    groundHop: { height: 0.68, peakAt: 0.60 },
    hits: [{ id: 'groundBore', at: 0, weight: 1, swingScale: 2.27, hitstop: 0.118, impactEffect: 'spiralDrive' }],
    motion: [move(0.16, 0.18), move(0.30, 0.67), move(0.43, 1.55), move(0.67, 1.86)],
    poseKeys: [pose(-1, thrust), pose(-0.40, { ...rising, rightArm: -2.86 }), pose(0, diving),
      pose(0.28, diving), pose(0.59, coil), pose(1)],
  },
};

export const simonComboSpiral = {
  opening: { from: 0.24, to: 0.59, radius: 0.26, length: 0.72 },
  cross: { from: 0.28, to: 0.63, radius: 0.32, length: 0.91 },
  drill: { from: 0.15, to: 0.78, radius: 0.40, length: 1.22 },
  finisher: { from: -0.36, to: 0.44, radius: 0.66, length: 1.65 },
};

export function createSimonComboRoutes(routes: Record<ComboRoute, ComboRouteData>): Record<ComboRoute, ComboRouteData> {
  const author = (route: ComboRoute): ComboRouteData => {
    const [first, second, third] = routes.neutral.steps;
    const stage = (base: ComboStepData, index: number): ComboStepData => ({
      ...base, motionTracking: tracking, ...opening[index],
      cancelWindow: {
        ...base.cancelWindow!, afterStartup: [0.073, 0.088, 0.062][index], duration: 0.16,
        afterEvent: opening[index].hits?.at(-1)?.id,
      },
    });
    const finisher = { ...routes[route].steps[3], ...finishers[route],
      motionTracking: { ...tracking, maxTurn: 1.12 } };
    return { steps: [stage(first, 0), stage(second, 1), stage(third, 2), finisher] };
  };
  return { neutral: author('neutral'), up: author('up'), down: author('down') };
}

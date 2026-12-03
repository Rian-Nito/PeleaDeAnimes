import type { ComboPose, ComboPoseKey, ComboRouteData, ComboStepData } from '../../types';

export const guard: ComboPose = {
  lift: -0.08, pitch: 0.07, twist: 0.24, lean: 0,
  leftArm: -0.52, rightArm: -0.36, leftElbow: -1.2, rightElbow: -1.1,
  leftLeg: -0.35, rightLeg: 0.28, leftKnee: 0.6, rightKnee: 0.45,
};

export function pose(at: number, channels: Partial<ComboPose> = {}): ComboPoseKey {
  return { at, pose: { ...guard, ...channels } };
}

export const kickLanding: Partial<ComboPose> = {
  lift: -0.23, pitch: 0.31, twist: 0.61, lean: 0.16,
  rightArm: 0.24, rightElbow: -1.25, leftArm: -0.93,
  leftLeg: -0.63, leftKnee: 1.04, rightLeg: 0.27, rightKnee: 0.84,
};

export const groundedMotionTracking: NonNullable<ComboStepData['motionTracking']> = {
  turnRate: 120 * Math.PI / 180,
  maxTurn: Math.PI / 10,
  maxDistance: 3.8,
  maxHeightGap: 1.25,
  desiredDistance: 1.85,
  catchUpSpeed: 1.8,
};

export function applyChoreography(
  route: ComboRouteData,
  choreography: readonly Partial<ComboStepData>[]
): ComboRouteData {
  const apply = (step: ComboStepData, index: number): ComboStepData => {
    const authored = choreography[index];
    const lastImpact = authored.hits?.at(-1);
    const cancelWindow = authored.cancelWindow ?? step.cancelWindow;
    return {
      ...step,
      motionTracking: authored.motion ? groundedMotionTracking : undefined,
      ...authored,
      cancelWindow: cancelWindow && { ...cancelWindow, afterEvent: lastImpact?.id },
    };
  };
  const [first, second, third, finisher] = route.steps;
  return { steps: [apply(first, 0), apply(second, 1), apply(third, 2), apply(finisher, 3)] };
}

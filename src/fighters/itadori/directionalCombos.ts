import { confirmedLauncherDash } from '../aerialFollowup';
import type { ComboHitEvent, ComboStepData } from '../../types';
import { groundedMotionTracking, kickLanding, pose } from './comboAuthoring';

function contact(id: string, range: number, radius: number, offsetY: number, swingScale: number): ComboHitEvent {
  return { id, at: 0, weight: 1, hitbox: { shape: 'capsule', range, radius, offsetY, lateralScale: 1.2 }, swingScale };
}

const launcher: Partial<ComboStepData> = {
  finisherName: 'Gancho Ascendente',
  motionTracking: groundedMotionTracking,
  totalMultiplier: 1.39,
  hitstunMultiplier: 1.05,
  bufferTime: 0.46,
  cancelWindow: confirmedLauncherDash('launchUppercut', 0.13, 0.16),
  hits: [{ ...contact('launchUppercut', 3.67, 1.0, 1.58, 0.86), impactSparks: 9, impactEffect: 'cursedPulse', hitstop: 0.095 }],
  motion: [{ at: 0.17, forward: 0.24, side: 0 }, { at: 0.37, forward: 1.34, side: 0 },
    { at: 0.56, forward: 1.49, side: 0 }],
  poseKeys: [
    pose(-1, kickLanding),
    pose(-0.38, { lift: -0.34, pitch: 0.38, twist: 0.72, rightArm: 0.54, rightElbow: -1.53, leftKnee: 1.16 }),
    pose(0, { lift: 0.12, pitch: -0.18, twist: -0.46, rightArm: -2.64, rightElbow: -0.17, leftLeg: -0.58 }),
    pose(0.27, { lift: 0.17, pitch: -0.22, rightArm: -2.82, rightElbow: -0.14, rightLeg: 0.51 }),
    pose(0.63, { lift: -0.16, pitch: 0.23, leftKnee: 1.02 }),
    pose(1),
  ],
};

const slam: Partial<ComboStepData> = {
  finisherName: 'Kokusen Descendente',
  motionTracking: groundedMotionTracking,
  startupMultiplier: 1.35,
  totalMultiplier: 1.44,
  groundHop: { height: 0.95, peakAt: 0.56 },
  hits: [{
    ...contact('fallingBlackFlash', 3.55, 1.0, 0.92, 0.64),
    impactEffect: 'blackFlash',
    impactSparks: 8,
    hitstop: 0.11,
  }],
  motion: [{ at: 0.18, forward: 0.34, side: 0 }, { at: 0.41, forward: 1.18, side: 0 },
    { at: 0.57, forward: 1.27, side: 0 }],
  poseKeys: [
    pose(-1, kickLanding),
    pose(-0.72, { lift: -0.24, pitch: 0.32, rightArm: 0.35, rightElbow: -1.5, leftKnee: 1.12 }),
    pose(-0.44, { lift: 0.04, pitch: -0.22, twist: 0.65, rightArm: -2.5, rightElbow: -1.35, leftLeg: -1.07, leftKnee: 1.4 }),
    pose(-0.19, { lift: 0.04, pitch: 0.18, twist: 0.46, rightArm: -2.1, rightElbow: -0.9, rightLeg: 0.51 }),
    pose(0, { lift: -0.31, pitch: 0.68, twist: -0.5, rightArm: -0.86, rightElbow: -0.09, leftKnee: 1.12, rightKnee: 1.02 }),
    pose(0.44, { lift: -0.27, pitch: 0.49, rightArm: -0.73, rightElbow: -0.43, leftKnee: 1.09 }),
    pose(1),
  ],
};

export function choreographItadoriLauncher(step: ComboStepData): ComboStepData {
  return { ...step, ...launcher };
}

export function choreographItadoriSlam(step: ComboStepData): ComboStepData {
  return { ...step, ...slam };
}

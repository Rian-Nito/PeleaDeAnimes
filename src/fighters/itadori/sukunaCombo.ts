import { confirmedLauncherDash } from '../aerialFollowup';
import type { ComboRoute, ComboRouteData, ComboStepData } from '../../types';
import { applyChoreography, groundedMotionTracking, pose } from './comboAuthoring';

const upright = (at: number, channels: Partial<Parameters<typeof pose>[1]> = {}) => pose(at, {
  lift: 0, pitch: 0.04, twist: -0.14, leftArm: -0.18, rightArm: -0.15,
  leftElbow: -0.38, rightElbow: -0.35, leftLeg: -0.16, rightLeg: 0.14,
  leftKnee: 0.27, rightKnee: 0.24, ...channels,
});

const sukunaNeutralSteps: readonly Partial<ComboStepData>[] = [
  {
    startupMultiplier: 1.04,
    totalMultiplier: 1.30,
    bufferTime: 0.30,
    cancelWindow: { afterStartup: 0.05, duration: 0.16, toM1: true, toSkill: true, requiresHit: true },
    hits: [{
      id: 'dismantleFlick', at: 0, weight: 1, swingScale: 1.35, swingTilt: 1.35, impactSparks: 7, hitstop: 0.042,
      hitbox: { shape: 'capsule', range: 3.15, radius: 0.78, lateralScale: 1.3, offsetY: 1.44 },
    }],
    motion: [{ at: 0.15, forward: 0.45, side: 0.1, ease: 'smooth' }, { at: 0.5, forward: 0.95, side: 0.12, ease: 'smooth' }],
    poseKeys: [
      upright(-1),
      upright(-0.42, { twist: 0.72, rightArm: -0.65, rightElbow: -1.7, rightShoulderRoll: -0.45 }),
      upright(0, { pitch: 0.24, twist: -0.78, rightArm: -1.58, rightElbow: -0.14, rightShoulderRoll: -0.88 }),
      upright(0.32, { pitch: 0.18, twist: -0.95, rightArm: -1.25, rightShoulderRoll: -1.02 }),
      upright(1),
    ],
  },
  {
    startupMultiplier: 1.12,
    totalMultiplier: 1.72,
    hitstunMultiplier: 1.15,
    bufferTime: 0.42,
    cancelWindow: { afterStartup: 0, duration: 0.17, toM1: true, toSkill: true, toDash: true, requiresHit: true },
    hits: [
      { id: 'crossSlash', at: 0, weight: 0.46, knockbackScale: 0.2, swingScale: 1.45, swingTilt: 1.85, impactSparks: 6, hitstop: 0.032,
        hitbox: { shape: 'capsule', range: 3.2, radius: 0.8, lateralScale: 1.3, offsetY: 1.42 } },
      { id: 'reverseCleave', at: 0.42, weight: 0.54, swingScale: 1.65, swingTilt: 1.15, impactSparks: 8, hitstop: 0.056,
        hitbox: { shape: 'capsule', range: 3.3, radius: 0.82, lateralScale: 1.32, offsetY: 1.35 } },
    ],
    motion: [{ at: 0.22, forward: 0.55, side: -0.25, ease: 'smooth' }, { at: 0.58, forward: 1.25, side: 0.15, ease: 'smooth' }],
    poseKeys: [
      upright(-1, { twist: -0.78, rightArm: -1.58 }),
      upright(-0.38, { twist: -0.95, leftArm: -0.75, leftElbow: -1.55, leftShoulderRoll: 0.52 }),
      upright(0, { pitch: 0.26, twist: 0.85, leftArm: -1.62, leftElbow: -0.16, leftShoulderRoll: 0.88 }),
      upright(0.42, { pitch: 0.3, twist: -0.92, rightArm: -1.68, rightElbow: -0.12, rightShoulderRoll: -0.92 }),
      upright(0.75, { twist: -0.45, rightArm: -1.1 }),
      upright(1),
    ],
  },
  {
    startupMultiplier: 1.18,
    totalMultiplier: 1.88,
    hitstunMultiplier: 1.55,
    bufferTime: 0.48,
    cancelWindow: { afterStartup: 0.07, duration: 0.17, toM1: true, toSkill: true, toDash: true, requiresHit: true },
    hits: [
      { id: 'twinRend', at: 0, weight: 0.42, knockbackScale: 0.18, swingScale: 1.55, swingTilt: 1.55, impactSparks: 7, hitstop: 0.036,
        hitbox: { shape: 'capsule', range: 3.25, radius: 0.84, lateralScale: 1.34, offsetY: 1.36 } },
      { id: 'gutCleave', at: 0.36, weight: 0.58, swingScale: 1.9, swingTilt: 1.35, impactSparks: 9, hitstop: 0.064,
        hitbox: { shape: 'capsule', range: 3.4, radius: 0.9, lateralScale: 1.34, offsetY: 1.28 } },
    ],
    motion: [{ at: 0.18, forward: 0.55, side: 0.18, ease: 'smooth' }, { at: 0.56, forward: 1.35, side: -0.1, ease: 'smooth' }],
    poseKeys: [
      upright(-1, { twist: -0.82, rightArm: -1.5 }),
      upright(-0.45, { lift: -0.16, twist: 0.9, leftArm: -0.95, rightArm: -0.95, leftElbow: -1.55, rightElbow: -1.55 }),
      upright(0, { pitch: 0.32, twist: -0.45, leftArm: -1.5, rightArm: -1.5, leftShoulderRoll: 1.1, rightShoulderRoll: -1.1 }),
      upright(0.36, { pitch: 0.38, twist: 0.88, leftArm: -1.72, leftElbow: -0.1, rightArm: 0.35 }),
      upright(0.7, { pitch: 0.18, twist: 0.3 }),
      upright(1),
    ],
  },
  {
    startupMultiplier: 0.98,
    totalMultiplier: 1.52,
    hitstunMultiplier: 1.15,
    finisherName: 'Desmantelar Cruzado',
    hits: [
      { id: 'xDismantle', at: 0, weight: 0.45, knockbackScale: 0.1, swingScale: 2.2, swingTilt: 0.85, impactSparks: 8, hitstop: 0.045,
        hitbox: { shape: 'capsule', range: 3.7, radius: 0.92, lateralScale: 1.35, offsetY: 1.38 } },
      { id: 'xDismantleCross', at: 0.38, weight: 0.55, swingScale: 2.5, swingTilt: 2.25, requiresPriorHit: true, impactSparks: 12, hitstop: 0.105,
        hitbox: { shape: 'capsule', range: 3.85, radius: 0.98, lateralScale: 1.35, offsetY: 1.38 } },
    ],
    motion: [{ at: 0.18, forward: 0.65, side: 0, ease: 'smooth' }, { at: 0.48, forward: 1.45, side: 0, ease: 'smooth' }],
    poseKeys: [
      upright(-1),
      upright(-0.4, { lift: -0.2, twist: 0.9, leftArm: -1.0, rightArm: -1.0, leftElbow: -1.65, rightElbow: -1.65 }),
      upright(0, { pitch: 0.42, twist: -0.75, rightArm: -1.75, leftArm: -1.35, rightShoulderRoll: -0.95 }),
      upright(0.38, { pitch: 0.48, twist: 0.85, leftArm: -1.8, rightArm: -1.1, leftShoulderRoll: 1.15, rightShoulderRoll: -1.15 }),
      upright(0.75, { pitch: 0.15, twist: 0.2 }),
      upright(1),
    ],
  },
];

const sukunaLauncher: Partial<ComboStepData> = {
  finisherName: 'Clivar Ascendente',
  motionTracking: groundedMotionTracking,
  totalMultiplier: 1.36,
  hitstunMultiplier: 1.08,
  bufferTime: 0.46,
  cancelWindow: confirmedLauncherDash('risingCleave', 0.12, 0.17),
  hits: [{
    id: 'risingCleave', at: 0, weight: 1, swingScale: 2.3, swingTilt: 0.25, impactSparks: 11, hitstop: 0.095,
    hitbox: { shape: 'capsule', range: 3.75, radius: 1.0, lateralScale: 1.25, offsetY: 1.58 },
  }],
  motion: [{ at: 0.16, forward: 0.45, side: 0 }, { at: 0.48, forward: 1.42, side: 0 }],
  poseKeys: [
    upright(-1),
    upright(-0.38, { lift: -0.26, pitch: 0.35, twist: 0.78, rightArm: 0.45, rightElbow: -1.45 }),
    upright(0, { lift: 0.14, pitch: -0.22, twist: -0.58, rightArm: -2.65, rightElbow: -0.14 }),
    upright(0.45, { lift: 0.06, pitch: -0.12, rightArm: -2.35 }),
    upright(1),
  ],
};

const sukunaSlam: Partial<ComboStepData> = {
  finisherName: 'Clivar Descendente',
  motionTracking: groundedMotionTracking,
  startupMultiplier: 1.25,
  totalMultiplier: 1.42,
  groundHop: { height: 0.85, peakAt: 0.54 },
  hits: [{
    id: 'shredSlam', at: 0, weight: 1, swingScale: 2.4, swingTilt: 2.6, impactSparks: 12, hitstop: 0.11,
    hitbox: { shape: 'capsule', range: 3.7, radius: 1.05, lateralScale: 1.28, offsetY: 0.95 },
  }],
  motion: [{ at: 0.18, forward: 0.5, side: 0 }, { at: 0.52, forward: 1.32, side: 0 }],
  poseKeys: [
    upright(-1),
    upright(-0.45, { lift: 0.08, pitch: -0.24, leftArm: -2.4, rightArm: -2.4, leftElbow: -0.4, rightElbow: -0.4 }),
    upright(0, { lift: -0.28, pitch: 0.65, leftArm: -0.82, rightArm: -0.82, leftElbow: -0.1, rightElbow: -0.1 }),
    upright(0.5, { lift: -0.2, pitch: 0.42 }),
    upright(1),
  ],
};

export function createSukunaAttackRoutes(baseRoutes: Record<ComboRoute, ComboRouteData>): Record<ComboRoute, ComboRouteData> {
  const neutral = applyChoreography(baseRoutes.neutral, sukunaNeutralSteps);
  const [first, second, third] = neutral.steps;
  return {
    neutral,
    up: { steps: [first, second, third, { ...baseRoutes.up.steps[3], ...sukunaLauncher }] },
    down: { steps: [first, second, third, { ...baseRoutes.down.steps[3], ...sukunaSlam }] },
  };
}

import type { ComboStepData } from '../../types';
import { pose } from './comboAuthoring';

export const itadoriAerialCombo: readonly [ComboStepData, ComboStepData] = [
  {
    startupMultiplier: 0.96,
    totalMultiplier: 1.04,
    hitstunMultiplier: 0.8,
    guardDamageMultiplier: 0.9,
    hitboxRadius: 1.25,
    knockbackX: 2.2,
    knockbackY: 0.6,
    whiffRecovery: 0.1,
    blockRecovery: 0.2,
    blockPushback: 8,
    cancelWindow: { afterStartup: 0.025, duration: 0.12, toM1: true, requiresHit: true },
    hits: [{
      id: 'airKnee', at: 0, weight: 1, swingScale: 0.42, impactSparks: 4,
      hitbox: { shape: 'capsule', radius: 1.25, range: 3.2, offsetY: 1.16 },
    }],
    motion: [{ at: 0.32, forward: 0.62, side: 0.08 }, { at: 0.64, forward: 0.88, side: 0.08 }],
    poseKeys: [
      pose(-1, { pitch: 0.18, leftLeg: -0.74, rightLeg: 0.45, rightKnee: 1.22 }),
      pose(-0.4, { twist: 0.47, leftArm: -1.34, leftShoulderRoll: -0.47, rightKnee: 1.5 }),
      pose(0, { pitch: -0.22, twist: -0.36, rightLeg: -1.89, rightKnee: 2.17, leftLeg: 0.4,
        leftArm: -1.26, rightArm: 0.46, rightShoulderRoll: 0.47 }),
      pose(0.23, { pitch: -0.16, rightLeg: -1.67, rightKnee: 1.9, leftLeg: 0.3 }),
      pose(1, { leftLeg: -0.65, rightLeg: 0.3, rightKnee: 1.15 }),
    ],
  },
  {
    finisherName: 'Martelo Aéreo',
    startupMultiplier: 0.8,
    totalMultiplier: 0.92,
    hitstunMultiplier: 0.9,
    guardDamageMultiplier: 1,
    hitboxRadius: 1.26,
    knockbackX: 3.5,
    knockbackY: -30,
    whiffRecovery: 0.2,
    blockRecovery: 0.28,
    blockPushback: 9,
    hits: [{
      id: 'airHammer', at: 0, weight: 1, swingScale: 0.62, impactSparks: 9,
      hitbox: { shape: 'capsule', radius: 1.26, range: 3.25, offsetY: 0.98 },
    }],
    motion: [{ at: 0.39, forward: 0.72, side: 0 }, { at: 0.62, forward: 0.98, side: 0 }],
    poseKeys: [
      pose(-1, { pitch: -0.16, leftLeg: -0.95, rightKnee: 1.38 }),
      pose(-0.42, { lift: 0.12, pitch: -0.31, leftArm: -2.65, rightArm: -2.58, leftElbow: -1.15,
        rightElbow: -1.18, leftKnee: 1.31, rightKnee: 1.48 }),
      pose(0, { lift: -0.2, pitch: 0.69, leftArm: -0.78, rightArm: -0.85, leftElbow: -0.13,
        rightElbow: -0.12, leftLeg: 0.19, rightLeg: 0.52 }),
      pose(0.28, { lift: -0.19, pitch: 0.55, leftArm: -0.53, rightArm: -0.6, leftElbow: -0.32, rightElbow: -0.34 }),
      pose(1),
    ],
  },
];

import type { ComboRouteData, ComboStepData } from '../../types';
import { applyChoreography, guard, pose } from './comboAuthoring';

const kneeContact = 0.49;
const echoContact = 0.37;

const choreography: readonly Partial<ComboStepData>[] = [
  {
    startupMultiplier: 1.21,
    totalMultiplier: 1.24,
    hits: [{
      id: 'straight', at: 0, weight: 1, swingScale: 0.38, impactSparks: 4,
      hitbox: { shape: 'capsule', range: 2.55, radius: 0.64, lateralScale: 1.42, offsetY: 1.44 },
    }],
    motion: [{ at: 0.14, forward: 0.12, side: 0 }, { at: 0.36, forward: 0.88, side: 0.16 },
      { at: 0.62, forward: 1.1, side: 0.16 }],
    poseKeys: [
      pose(-1),
      pose(-0.45, { lift: -0.2, pitch: -0.06, twist: 0.74, rightArm: 0.33, rightShoulderRoll: 0.42,
        rightElbow: -1.7, rightLeg: 0.6, rightHipRoll: 0.18 }),
      pose(0, { lift: -0.14, pitch: 0.42, twist: -0.53, rightArm: -1.69, rightShoulderRoll: -0.17,
        rightElbow: -0.08, leftArm: -0.82, leftElbow: -1.66, leftLeg: -0.71 }),
      pose(0.18, { lift: -0.16, pitch: 0.45, twist: -0.61, rightArm: -1.63, rightElbow: -0.12,
        leftArm: -0.76, leftElbow: -1.56, leftLeg: -0.69 }),
      pose(1),
    ],
  },
  {
    startupMultiplier: 1.32,
    totalMultiplier: 1.55,
    hitstunMultiplier: 0.88,
    bufferTime: 0.33,
    hits: [
      { id: 'hook', at: 0, weight: 0.44, knockbackScale: 0.2, swingScale: 0.46, impactSparks: 3,
        hitbox: { shape: 'capsule', range: 2.5, radius: 0.67, lateralScale: 1.43, offsetY: 1.35 } },
      { id: 'knee', at: kneeContact, weight: 0.56, swingScale: 0.38, impactSparks: 4,
        hitbox: { shape: 'capsule', range: 2.8, radius: 0.74, lateralScale: 1.42, offsetY: 1.05 } },
    ],
    motion: [{ at: 0.3, forward: 0.63, side: -0.57 }, { at: 0.65, forward: 1.49, side: -0.42 }],
    poseKeys: [
      pose(-1, { twist: -0.38, rightArm: -1.5, rightElbow: -0.25 }),
      pose(-0.42, { lift: -0.27, twist: -0.8, lean: 0.22, leftArm: -1.05, leftShoulderRoll: -0.96,
        leftElbow: -1.46, rightShoulderRoll: 0.13 }),
      pose(0, { pitch: 0.23, twist: 0.9, lean: -0.21, leftArm: -1.42, leftShoulderRoll: 0.55, leftElbow: -1.23 }),
      pose(0.16, { lift: -0.22, pitch: 0.31, twist: 0.55, leftLeg: -0.54, rightLeg: 0.38, rightKnee: 0.83 }),
      pose(kneeContact, { lift: 0.1, pitch: -0.21, twist: -0.29, leftArm: -1.41, rightArm: -0.92,
        leftShoulderRoll: -0.39, rightShoulderRoll: 0.36, rightLeg: -2.04, rightKnee: 2.15, leftLeg: 0.21 }),
      pose(0.54, { lift: 0.06, pitch: -0.13, rightLeg: -1.72, rightKnee: 1.89, leftArm: -1.27 }),
      pose(0.73, { lift: -0.13, rightLeg: -0.85, rightKnee: 1.15 }),
      pose(1),
    ],
  },
  {
    startupMultiplier: 1.49,
    totalMultiplier: 1.8,
    hitstunMultiplier: 0.94,
    bufferTime: 0.28,
    cancelWindow: { afterStartup: 0.075, duration: 0.1, toM1: true, requiresHit: true },
    hits: [
      { id: 'roundhouse', at: 0, weight: 1, swingScale: 0.63, impactSparks: 5,
        hitbox: { shape: 'capsule', range: 2.78, radius: 1.04, offsetY: 1.23 } },
    ],
    motion: [{ at: 0.16, forward: 0.15, side: 0.34 }, { at: 0.32, forward: 0.61, side: 0.64 },
      { at: 0.68, forward: 1.4, side: 0.76 }],
    poseKeys: [
      pose(-1, { pitch: -0.12, rightLeg: -0.7, rightKnee: 1.15, leftShoulderRoll: -0.42 }),
      pose(-0.48, { lift: -0.22, twist: -1.05, lean: -0.27, rightLeg: -0.96, rightKnee: 1.61,
        rightHipRoll: 0.46, leftShoulderRoll: -0.75, rightShoulderRoll: 0.65 }),
      pose(0, { lift: 0.13, twist: 0.48, lean: -0.55, rightLeg: -1.44, rightKnee: 0.13,
        rightHipRoll: 0.67, leftArm: 0.19, leftShoulderRoll: -0.97, rightShoulderRoll: 0.49 }),
      pose(0.12, { lift: 0.07, twist: 1.35, lean: -0.43, rightLeg: -1.29, rightKnee: 0.24,
        rightHipRoll: 0.58, leftShoulderRoll: -0.87 }),
      pose(0.25, { lift: 0.02, twist: Math.PI, lean: 0.22, rightLeg: -0.6, rightKnee: 1.06,
        leftLeg: -0.69, leftKnee: 1.06, rightHipRoll: 0.22 }),
      pose(0.48, { lift: -0.12, twist: Math.PI * 2 + 0.12, lean: 0.24, leftLeg: -0.58, leftKnee: 0.74, rightArm: 0.34 }),
      pose(0.72, { lift: -0.18, twist: Math.PI * 2 + 0.35, pitch: 0.32, leftKnee: 0.95 }),
      pose(1, { twist: Math.PI * 2 + guard.twist }),
    ],
  },
  {
    startupMultiplier: 1.1,
    hits: [
      { id: 'divergentPunch', at: 0, weight: 0.55, knockbackScale: 0.08, swingScale: 0.56, impactSparks: 5,
        hitbox: { shape: 'capsule', range: 3.45, radius: 0.85, lateralScale: 1.32, offsetY: 1.36 } },
      { id: 'divergentEcho', at: echoContact, weight: 0.45, impactEffect: 'divergent', swingScale: 0, requiresPriorHit: true, impactSparks: 10,
        hitbox: { shape: 'capsule', range: 3.66, radius: 0.94, lateralScale: 1.28, offsetY: 1.36 } },
    ],
    motion: [{ at: 0.22, forward: 0.35, side: 0 }, { at: 0.42, forward: 1.38, side: 0 },
      { at: 0.63, forward: 1.62, side: 0 }],
    poseKeys: [
      pose(-1, { lift: -0.12, pitch: 0.23, leftLeg: -0.7 }),
      pose(-0.42, { lift: -0.26, pitch: 0.19, twist: 0.85, rightArm: 0.5, rightElbow: -1.52, leftKnee: 0.91 }),
      pose(0, { lift: -0.08, pitch: 0.51, twist: -0.6, rightArm: -1.84, rightElbow: -0.08, leftLeg: -0.64 }),
      pose(0.18, { lift: -0.14, pitch: 0.46, twist: -0.49, rightArm: -1.66, rightElbow: -0.28, leftLeg: -0.65 }),
      pose(echoContact, { lift: -0.16, pitch: 0.58, twist: -0.75, rightArm: -1.8, rightElbow: -0.1, leftLeg: -0.69 }),
      pose(0.57, { lift: -0.25, pitch: 0.29, twist: -0.26, rightElbow: -0.74, leftKnee: 1.07 }),
      pose(1),
    ],
  },
];

export function choreographItadoriNeutral(route: ComboRouteData): ComboRouteData {
  return applyChoreography(route, choreography);
}

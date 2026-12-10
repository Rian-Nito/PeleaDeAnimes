import type { ComboRouteData, ComboStepData } from '../../types';
import { applyChoreography, kickLanding, pose } from './comboAuthoring';

const kneeContact = 0.44;
const roundhouseContact = 0.36;
const echoContact = 0.48;

const choreography: readonly Partial<ComboStepData>[] = [
  {
    startupMultiplier: 1.08,
    totalMultiplier: 1.32,
    bufferTime: 0.3,
    cancelWindow: { afterStartup: 0.06, duration: 0.16, toM1: true, toSkill: true, requiresHit: true },
    hits: [{
      id: 'straight', at: 0, weight: 1, swingScale: 0.43, impactSparks: 5, hitstop: 0.045,
      hitbox: { shape: 'capsule', range: 2.85, radius: 0.72, lateralScale: 1.32, offsetY: 1.44 },
    }],
    motion: [{ at: 0.12, forward: 0.12, side: 0 }, { at: 0.31, forward: 0.88, side: 0.16, ease: 'smooth' },
      { at: 0.54, forward: 1.1, side: 0.16, ease: 'smooth' }],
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
    startupMultiplier: 1.18,
    totalMultiplier: 1.78,
    hitstunMultiplier: 1.12,
    bufferTime: 0.42,
    cancelWindow: { afterStartup: 0, duration: 0.17, toM1: true, toSkill: true, toDash: true, requiresHit: true },
    hits: [
      { id: 'hook', at: 0, weight: 0.44, knockbackScale: 0.2, swingScale: 0.46, impactSparks: 4, hitstop: 0.03,
        hitbox: { shape: 'capsule', range: 2.85, radius: 0.74, lateralScale: 1.32, offsetY: 1.35 } },
      { id: 'knee', at: kneeContact, weight: 0.56, swingScale: 0.52, impactSparks: 6,
        hitstop: 0.06, impactEffect: 'cursedPulse',
        hitbox: { shape: 'capsule', range: 3.05, radius: 0.78, lateralScale: 1.32, offsetY: 1.05 } },
    ],
    motion: [{ at: 0.24, forward: 0.63, side: -0.57, ease: 'smooth' },
      { at: 0.4, forward: 0.76, side: -0.63 }, { at: 0.61, forward: 1.49, side: -0.42, ease: 'smooth' }],
    poseKeys: [
      pose(-1, { lift: -0.16, pitch: 0.45, twist: -0.61, rightArm: -1.63, rightElbow: -0.12,
        leftArm: -0.76, leftElbow: -1.56, leftLeg: -0.69 }),
      pose(-0.42, { lift: -0.27, twist: -0.8, lean: 0.22, leftArm: -1.05, leftShoulderRoll: -0.96,
        leftElbow: -1.46, rightShoulderRoll: 0.13 }),
      pose(0, { pitch: 0.23, twist: 0.9, lean: -0.21, leftArm: -1.42, leftShoulderRoll: 0.55, leftElbow: -1.23 }),
      pose(0.24, { lift: -0.29, pitch: 0.31, twist: 0.55, leftLeg: -0.54, leftKnee: 0.91,
        rightLeg: 0.38, rightKnee: 1.06, rightElbow: -1.43 }),
      pose(kneeContact, { lift: 0.1, pitch: -0.21, twist: -0.29, leftArm: -1.41, rightArm: -0.92,
        leftShoulderRoll: -0.39, rightShoulderRoll: 0.36, rightLeg: -2.04, rightKnee: 2.15, leftLeg: 0.21 }),
      pose(0.54, { lift: 0.06, pitch: -0.13, rightLeg: -1.72, rightKnee: 1.89, leftArm: -1.27 }),
      pose(0.73, { lift: -0.13, rightLeg: -0.85, rightKnee: 1.15 }),
      pose(1),
    ],
  },
  {
    startupMultiplier: 1.25,
    totalMultiplier: 1.98,
    hitstunMultiplier: 1.55,
    bufferTime: 0.48,
    cancelWindow: { afterStartup: 0.08, duration: 0.17, toM1: true, toSkill: true, toDash: true, requiresHit: true },
    hits: [
      { id: 'elbowCheck', at: 0, weight: 0.38, knockbackScale: 0.2, swingScale: 0.48, impactSparks: 4, hitstop: 0.035,
        hitbox: { shape: 'capsule', range: 2.9, radius: 0.78, lateralScale: 1.32, offsetY: 1.32 } },
      { id: 'roundhouse', at: roundhouseContact, weight: 0.62, swingScale: 0.76, impactSparks: 6,
        impactEffect: 'cursedPulse', hitstop: 0.065,
        hitbox: { shape: 'capsule', range: 3.1, radius: 0.94, offsetY: 1.23 } },
    ],
    motion: [{ at: 0.12, forward: 0.35, side: 0.28, ease: 'smooth' },
      { at: 0.24, forward: 0.68, side: 0.48 }, { at: 0.38, forward: 1.15, side: 0.66 },
      { at: 0.62, forward: 1.46, side: 0.72, ease: 'smooth' }],
    poseKeys: [
      pose(-1, { lift: 0.06, pitch: -0.13, rightLeg: -1.72, rightKnee: 1.89, leftArm: -1.27 }),
      pose(-0.55, { lift: -0.26, pitch: 0.3, twist: -0.68, lean: -0.2, leftLeg: -0.51, leftKnee: 1.16,
        rightArm: -0.89, rightElbow: -1.66, rightLeg: 0.35, rightKnee: 0.74 }),
      pose(0, { lift: -0.18, pitch: 0.36, twist: 0.72, lean: -0.18, leftArm: -1.38, leftElbow: -1.55,
        rightArm: 0.25, rightElbow: -1.4 }),
      pose(0.18, { lift: -0.22, twist: -1.05, lean: -0.27, rightLeg: -0.96, rightKnee: 1.61,
        rightHipRoll: 0.46, leftShoulderRoll: -0.75, rightShoulderRoll: 0.65 }),
      pose(roundhouseContact, { lift: 0.13, twist: 0.48, lean: -0.55, rightLeg: -1.44, rightKnee: 0.13,
        rightHipRoll: 0.67, leftArm: 0.19, leftShoulderRoll: -0.97, rightShoulderRoll: 0.49 }),
      pose(0.46, { lift: 0.07, twist: 1.35, lean: -0.43, rightLeg: -1.29, rightKnee: 0.24,
        rightHipRoll: 0.58, leftShoulderRoll: -0.87 }),
      pose(0.62, kickLanding),
      pose(0.82, { lift: -0.16, pitch: 0.19, leftLeg: -0.44, leftKnee: 0.76 }),
      pose(1),
    ],
  },
  {
    startupMultiplier: 1.0,
    totalMultiplier: 1.56,
    hitstunMultiplier: 1.15,
    finisherName: 'Punho Divergente',
    hits: [
      { id: 'divergentPunch', at: 0, weight: 0.55, knockbackScale: 0.08, swingScale: 0.56, impactSparks: 5,
        hitbox: { shape: 'capsule', range: 3.45, radius: 0.85, lateralScale: 1.32, offsetY: 1.36 } },
      { id: 'divergentEcho', at: echoContact, weight: 0.45, impactEffect: 'divergent', swingScale: 0,
        requiresPriorHit: true, impactSparks: 10, hitstop: 0.112,
        hitbox: { shape: 'capsule', range: 3.66, radius: 0.94, lateralScale: 1.28, offsetY: 1.36 } },
    ],
    motion: [{ at: 0.17, forward: 0.23, side: 0, ease: 'smooth' }, { at: 0.33, forward: 1.38, side: 0 },
      { at: 0.45, forward: 1.62, side: 0, ease: 'smooth' }],
    poseKeys: [
      pose(-1, kickLanding),
      pose(-0.42, { lift: -0.26, pitch: 0.19, twist: 0.85, rightArm: 0.5, rightElbow: -1.52, leftKnee: 0.91 }),
      pose(0, { lift: -0.08, pitch: 0.51, twist: -0.6, rightArm: -1.84, rightElbow: -0.08, leftLeg: -0.64 }),
      pose(0.32, { lift: -0.19, pitch: 0.37, twist: -0.39, rightArm: -1.59, rightElbow: -0.36,
        leftLeg: -0.72, leftKnee: 0.9 }),
      pose(echoContact, { lift: -0.12, pitch: 0.62, twist: -0.91, rightArm: -1.84, rightElbow: -0.1,
        leftLeg: -0.69, leftKnee: 0.71 }),
      pose(0.68, { lift: -0.25, pitch: 0.29, twist: -0.26, rightElbow: -0.74, leftKnee: 1.07 }),
      pose(1),
    ],
  },
];

export function choreographItadoriNeutral(route: ComboRouteData): ComboRouteData {
  return applyChoreography(route, choreography);
}

import type { ComboHitEvent } from '../../types';
import { pose } from './comboAuthoring';

const second = 0.24;
const final = 0.54;

export const kokusenBarrage = {
  duration: 0.82,
  hitstun: 0.46,
  knockback: 18,
  hits: [
    { id: 'left_cross', at: second / 0.82, weight: 70 },
    { id: 'right_finisher', at: final / 0.82, weight: 110 },
  ] satisfies readonly ComboHitEvent[],
  poses: [
    pose(-1), pose(-0.34, { lift: -0.3, twist: 0.83, rightArm: 0.58, rightElbow: -1.5, leftKnee: 0.86 }),
    pose(0, { pitch: 0.38, twist: -0.82, rightArm: -1.65, rightElbow: -0.1, rightLeg: 0.64 }),
    pose(0.12, { lift: -0.24, twist: -0.62, leftArm: 0.48, leftElbow: -1.55, leftKnee: 0.74 }),
    pose(second, { pitch: 0.32, twist: 0.82, leftArm: -1.62, leftElbow: -0.12, leftLeg: 0.66 }),
    pose(0.37, { lift: -0.33, twist: 1.06, rightArm: 0.71, rightElbow: -1.64, rightKnee: 0.95 }),
    pose(final, { pitch: 0.51, twist: -1.01, rightArm: -1.81, rightElbow: -0.08, leftLeg: -0.6, rightLeg: 0.84 }),
    pose(0.62, { pitch: 0.39, twist: -0.84, rightArm: -1.56, rightElbow: -0.29 }), pose(0.8),
  ],
};

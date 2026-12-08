import type { ComboPoseKey, ComboStepData } from '../../types';
import { pose } from './comboAuthoring';

export const SKILL_BEATS = {
  divergent: [0.05, 0.21],
  rush: [0.048, 0.145, 0.265],
  flash: 0.085,
  cleave: 0.08,
} as const;

type Motion = NonNullable<ComboStepData['motion']>;
type Choreography = { poses: readonly ComboPoseKey[]; motion: Motion; windupTurnRate?: number };

function motion(...points: Array<[time: number, forward: number, side: number]>): Motion {
  return [{ at: -1, forward: 0, side: 0 }, ...points.map(([at, forward, side]) =>
    ({ at, forward, side, ease: 'smooth' as const }))];
}

const upright = (at: number, channels: Partial<ComboPoseKey['pose']> = {}) => pose(at, {
  lift: 0, pitch: 0, twist: -0.14, leftArm: -0.16, rightArm: -0.13,
  leftElbow: -0.38, rightElbow: -0.35, leftLeg: -0.16, rightLeg: 0.14,
  leftKnee: 0.27, rightKnee: 0.24, ...channels,
});

export const itadoriSkillChoreography: Readonly<Partial<Record<string, Choreography>>> = {
  divergent_fist: {
    windupTurnRate: 1.78,
    motion: motion([-0.58, -0.14, 0.19], [-0.18, 0.35, 0.18], [SKILL_BEATS.divergent[0], 1.65, 0.06],
      [0.22, 1.73, 0.06], [0.32, 1.81, 0]),
    poses: [pose(-1), pose(-0.42, { lift: -0.28, twist: 0.92, lean: -0.18, rightArm: 0.65,
      rightElbow: -1.62, leftLeg: -0.62, rightKnee: 0.88 }),
    pose(SKILL_BEATS.divergent[0], { pitch: 0.34, twist: -0.65, rightArm: -1.57,
      rightElbow: -0.08, rightLeg: 0.7, leftKnee: 0.81 }),
    pose(0.155, { lift: -0.22, pitch: 0.16, twist: -0.35, rightArm: -1.32, rightElbow: -0.45, leftKnee: 1.03 }),
    pose(SKILL_BEATS.divergent[1], { pitch: 0.43, twist: -0.91, rightArm: -1.73,
      rightElbow: -0.16, leftArm: 0.2, leftElbow: -1.42 }), pose(0.365)],
  },
  manji_kick: {
    motion: motion([-0.46, -0.22, -0.36], [0, 0.35, -0.5], [0.22, 0.51, -0.42]),
    poses: [pose(-1),
    pose(-0.82, { lift: -0.35, pitch: -0.24, twist: 0.92, lean: 0.28,
      rightLeg: -0.8, rightKnee: 1.6, leftKnee: 0.98, rightShoulderRoll: -0.55 }),
    pose(-0.18, { lift: -0.35, pitch: -0.24, twist: 0.92, lean: 0.28,
      rightLeg: -0.8, rightKnee: 1.6, leftKnee: 0.98, rightShoulderRoll: -0.55 }),
    pose(0, { lift: 0.16, pitch: -0.38, twist: -0.93, lean: 0.41, rightLeg: -1.8,
      rightKnee: 0.13, rightHipRoll: -0.52, leftArm: 0.42, rightArm: 0.41,
      leftShoulderRoll: 0.65, rightShoulderRoll: -0.62 }),
    pose(0.083, { lift: 0.09, twist: -1.29, rightLeg: -1.65, rightKnee: 0.22, lean: 0.27 }),
    pose(0.23, { lift: -0.21, twist: -0.53, leftKnee: 0.82, rightKnee: 0.62 }), pose(0.35)],
  },
  cursed_rush: {
    windupTurnRate: 1.72,
    motion: motion([-0.28, 0.62, 0.12], [SKILL_BEATS.rush[0], 1.75, 0.02],
      [0.11, 1.95, -0.04], [SKILL_BEATS.rush[1], 2.45, -0.14], [0.25, 2.75, -0.18],
      [SKILL_BEATS.rush[2], 3.25, -0.06], [0.42, 3.45, 0]),
    poses: [pose(-1), pose(-0.29, { lift: -0.25, pitch: 0.44, twist: -0.55, leftArm: 0.52,
      leftElbow: -1.44, leftLeg: -0.83, rightLeg: 0.84 }),
    pose(SKILL_BEATS.rush[0], { pitch: 0.34, twist: 0.72, leftArm: -1.6, leftElbow: -0.1,
      leftLeg: 0.46, rightLeg: -0.69, rightKnee: 0.78 }),
    pose(0.11, { lift: -0.24, twist: 0.63, rightArm: 0.48, rightElbow: -1.72, rightKnee: 1.01 }),
    pose(SKILL_BEATS.rush[1], { pitch: 0.36, twist: -0.83, rightArm: -1.76, rightElbow: -0.06,
      leftLeg: -0.58, leftKnee: 0.87, rightLeg: 0.56 }),
    pose(0.25, { lift: -0.14, pitch: 0.04, twist: -0.35, lean: 0.06, leftLeg: -0.78,
      leftKnee: 1.38, rightLeg: -0.28, rightKnee: 0.72, rightArm: 0.31, leftArm: -0.57 }),
    pose(SKILL_BEATS.rush[2], { lift: 0.07, twist: 0.68, pitch: -0.06, lean: 0.1, leftLeg: -1.43,
      leftKnee: 0.18, leftHipRoll: 0.17, rightLeg: 0.08, rightKnee: 0.31, rightShoulderRoll: -0.44 }),
    pose(0.388, { lift: -0.17, pitch: 0.09, leftLeg: -0.56, leftKnee: 0.94, rightKnee: 0.67 }), pose(0.47)],
  },
  black_flash: {
    windupTurnRate: 0.72,
    motion: motion([-0.5, -0.24, 0.18], [-0.08, 0.21, 0.15], [SKILL_BEATS.flash, 1.94, -0.06], [0.21, 2.27, -0.15]),
    poses: [pose(-1), pose(-0.49, { lift: -0.37, pitch: 0.21, twist: 1.08, lean: -0.26,
      rightArm: 0.86, rightElbow: -1.8, leftLeg: -0.66, rightKnee: 1.1 }),
    pose(0, { lift: -0.26, pitch: 0.37, twist: 0.84, rightArm: 0.64, rightElbow: -1.56,
      leftLeg: -0.79, rightLeg: 0.72 }),
    pose(SKILL_BEATS.flash, { lift: -0.11, pitch: 0.47, twist: -0.95, lean: 0.13,
      rightArm: -1.83, rightElbow: -0.08, leftArm: 0.51, leftLeg: -0.57, rightLeg: 0.91 }),
    pose(0.2, { lift: -0.17, pitch: 0.49, twist: -1.03, rightArm: -1.68, rightElbow: -0.25, rightLeg: 0.63 }),
    pose(0.32, { lift: -0.23, twist: -0.34, rightElbow: -1.56, rightKnee: 0.91 }), pose(0.43)],
  },
  dismantle: {
    motion: motion([-0.21, 0.05, 0.49], [0.13, 0.14, 0.61]),
    poses: [upright(-1), upright(-0.34, { twist: 0.68, lean: -0.12, rightArm: -0.69,
      rightElbow: -1.94, rightShoulderRoll: -0.47, rightLeg: 0.36 }),
    upright(0, { twist: -0.63, rightArm: -1.45, rightElbow: -0.2, rightShoulderRoll: -0.93,
      leftArm: 0.22, leftLeg: -0.35, rightKnee: 0.47 }),
    upright(0.093, { twist: -0.92, rightArm: -1.12, rightShoulderRoll: -1.08 }), upright(0.22)],
  },
  cleave: {
    motion: motion([-0.24, 0.51, -0.22], [SKILL_BEATS.cleave, 2.05, -0.52], [0.19, 2.36, -0.59]),
    poses: [upright(-1), upright(-0.26, { lift: -0.26, pitch: 0.35, twist: -0.78,
      leftArm: 0.58, leftElbow: -1.37, leftShoulderRoll: 0.64, leftLeg: -0.73, rightLeg: 0.62 }),
    upright(SKILL_BEATS.cleave, { lift: -0.1, pitch: 0.38, twist: 0.88, leftArm: -1.52,
      leftElbow: -0.21, leftShoulderRoll: 0.28, rightArm: 0.44, rightLeg: 0.71 }),
    upright(0.15, { twist: 1.03, pitch: 0.32, leftArm: -0.97, leftShoulderRoll: 0.92,
      leftKnee: 0.67 }), upright(0.27)],
  },
  sukuna_rush: {
    motion: motion([-0.4, -0.28, -0.27], [0, 0.43, 0.31], [0.13, 0.61, 0.43]),
    poses: [upright(-1), upright(-0.24, { lift: -0.38, twist: 1.17, pitch: 0.2,
      leftArm: -0.95, rightArm: -0.72, leftElbow: -1.64, rightElbow: -1.77,
      leftLeg: -0.57, rightLeg: 0.61, leftKnee: 0.98, rightKnee: 0.96 }),
    upright(0, { lift: -0.11, twist: -0.45, pitch: 0.27, leftArm: -0.81, rightArm: -0.83,
      leftShoulderRoll: 1.36, rightShoulderRoll: -1.36, leftElbow: -0.12, rightElbow: -0.12 }),
    upright(0.12, { twist: -0.75, leftShoulderRoll: 0.98, rightShoulderRoll: -0.98, leftLeg: -0.42 }), upright(0.31)],
  },
  fuga_arrow: {
    motion: motion([-0.56, -0.24, -0.48], [-0.07, -0.34, -0.55], [0, -0.19, -0.49], [0.12, -0.82, -0.54]),
    poses: [upright(-1), upright(-0.56, { lift: -0.13, twist: 0.53, leftArm: -1.33, rightArm: -1.26,
      leftElbow: -0.68, rightElbow: -1.67, leftLeg: -0.52, rightLeg: 0.57 }),
    upright(-0.12, { lift: -0.17, twist: 0.96, lean: -0.12, leftArm: -1.56, rightArm: -1.32,
      leftElbow: -0.16, rightElbow: -2.05, rightShoulderRoll: -1.04, rightLeg: 0.64, leftKnee: 0.64 }),
    upright(0, { lift: -0.16, twist: 0.67, pitch: 0.21, leftArm: -1.67, rightArm: 0.13,
      rightShoulderRoll: -0.73, rightElbow: -0.84, leftElbow: -0.17, leftLeg: -0.6, rightLeg: 0.58 }),
    upright(0.106, { lift: -0.3, twist: 0.52, pitch: -0.24, leftArm: -1.17, rightArm: 0.28,
      leftLeg: -0.43, rightKnee: 1.04 }), upright(0.28, { lift: -0.1, leftArm: -0.56 }), upright(0.4)],
  },
};

export function skillPoseTime(elapsed: number, startup: number) {
  return elapsed < startup ? elapsed / startup - 1 : elapsed - startup;
}

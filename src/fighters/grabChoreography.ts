import type { ComboPose, FighterId, GrabDefinition } from '../types';
import { pose } from './itadori/comboAuthoring';

type AuthoredGrab = Pick<GrabDefinition, 'name' | 'impact' | 'attacker' | 'defender' | 'motion'> & {
  reachPose: Partial<ComboPose>;
};

function grab({ reachPose, ...choreography }: AuthoredGrab): GrabDefinition {
  const release = choreography.attacker.at(-1)!;
  return {
    reach: 1.61, radius: 0.46, stepSpeed: 8.8, windupTurnRate: 1.16, attemptRange: 4, inputBuffer: 0.14,
    windup: [pose(0), pose(0.55, { ...reachPose, leftLeg: -0.56, rightLeg: 0.42 }), pose(1, reachPose)],
    recovery: [{ ...release, at: 0 }, pose(1)],
    ...choreography,
  };
}

const path = (at: number, forward: number, side: number, gap: number, turn: number) =>
  ({ at, forward, side, gap, turn });

const gojoReach = { pitch: 0.18, twist: -0.27, rightArm: -1.65, rightElbow: -0.26 };
const whitebeardReach = { lift: -0.28, pitch: 0.34, leftArm: -1.6, leftElbow: -0.15, rightArm: -1.15 };
const simonReach = { lift: -0.23, pitch: 0.39, twist: 0.34, leftArm: -1.5, leftElbow: -0.31 };
const gyroReach = { pitch: 0.28, twist: -0.53, leftArm: -1.55, rightArm: -0.64, leftElbow: -0.26 };
const sasukeReach = { lift: -0.21, pitch: 0.46, twist: 0.47, leftArm: -1.52, rightArm: 0.18, weaponPitch: 0.70 };

export const rosterGrabs: Record<Exclude<FighterId, 'itadori'>, GrabDefinition> = {
  gojo: grab({
    name: 'Repulsão à queima-roupa', impact: 'repulsion', reachPose: gojoReach,
    attacker: [pose(0, gojoReach),
      pose(0.42, { pitch: -0.16, twist: 0.58, rightArm: -0.92, rightElbow: -1.56, leftArm: 0.18 }),
      pose(0.78, { pitch: 0.20, twist: -0.61, rightArm: -1.68, rightElbow: -0.12, leftLeg: -0.34 }),
      pose(1, { pitch: 0.22, rightArm: -1.62, rightElbow: -0.16 })],
    defender: [pose(0), pose(0.45, { pitch: 0.52, lift: 0.22, leftArm: -1.45, rightArm: -1.51 }),
      pose(1, { pitch: -0.73, lift: 0.19, rightArm: -1.68, leftKnee: 1.04 })],
    motion: [path(0, 0, 0, 1.42, 0), path(0.43, -0.30, 0.28, 1.32, -0.45), path(1, -0.20, 0.42, 2.20, 0.08)],
  }),
  whitebeard: grab({
    name: 'Arremesso sísmico', impact: 'quake', reachPose: whitebeardReach,
    attacker: [pose(0, whitebeardReach),
      pose(0.42, { lift: 0.1, pitch: -0.31, leftArm: -2.58, rightArm: -2.21, rightKnee: 0.54 }),
      pose(0.65, { pitch: -0.46, leftArm: -2.91, rightArm: -2.24, leftLeg: -0.38 }),
      pose(1, { lift: -0.38, pitch: 0.76, leftArm: -1.40, rightArm: -1.47, leftKnee: 1.19 })],
    defender: [pose(0), pose(0.53, { lift: 1.30, pitch: -0.86, leftLeg: -0.83, rightLeg: -0.78, leftKnee: 1.11 }),
      pose(1, { lift: -0.64, pitch: 1.33, rightArm: -1.73, leftArm: -1.71 })],
    motion: [path(0, 0, 0, 1.54, 0), path(0.55, 0.26, 0, 1.29, 0.34), path(1, 0.76, -0.14, 1.86, 0.42)],
  }),
  simon: grab({
    name: 'Projeção em espiral', impact: 'drill', reachPose: simonReach,
    attacker: [pose(0, simonReach),
      pose(0.34, { lift: -0.31, pitch: 0.22, twist: -1.28, leftArm: -1.38, leftElbow: -0.92, rightLeg: -0.51 }),
      pose(0.72, { pitch: 0.07, twist: 1.46, leftArm: -1.86, rightArm: -1.31, rightShoulderRoll: 0.48 }),
      pose(1, { lift: -0.20, pitch: 0.42, leftArm: -1.63, rightArm: -1.76, leftLeg: -0.72 })],
    defender: [pose(0), pose(0.51, { pitch: 0.18, lean: 0.79, lift: 0.31, rightLeg: -0.54, leftKnee: 1.29 }),
      pose(1, { pitch: -0.41, lean: -0.67, rightArm: -1.60, rightKnee: 1.20 })],
    motion: [path(0, 0, 0, 1.42, 0), path(0.36, 0.23, 0.42, 1.21, 1.21),
      path(0.72, 0.68, 0.59, 1.37, 2.95), path(1, 1.26, 0.60, 1.79, 3.83)],
  }),
  gyro: grab({
    name: 'Giro de rédea', impact: 'spin', reachPose: gyroReach,
    attacker: [pose(0, gyroReach),
      pose(0.38, { pitch: -0.10, twist: 1.07, lean: -0.31, leftArm: -1.41, rightArm: 0.31, rightElbow: -1.14 }),
      pose(0.72, { twist: -1.12, pitch: 0.24, leftArm: -1.13, rightArm: -1.48, rightElbow: -0.58 }),
      pose(1, { lean: 0.33, pitch: 0.36, rightArm: -1.71, rightElbow: -0.14, leftLeg: -0.49 })],
    defender: [pose(0), pose(0.48, { lift: 0.32, lean: -0.76, twist: 0.61, leftArm: -1.72 }),
      pose(1, { lift: 0.24, pitch: -0.67, lean: 0.59, rightArm: -1.59, leftLeg: -0.64 })],
    motion: [path(0, 0, 0, 1.43, 0), path(0.41, -0.10, -0.67, 1.37, -0.86),
      path(0.72, 0.31, -1.01, 1.49, -1.57), path(1, 0.69, -1.20, 1.90, -2.18)],
  }),
  sasuke: grab({
    name: 'Projeção relâmpago', impact: 'lightning', reachPose: sasukeReach,
    attacker: [pose(0, sasukeReach),
      pose(0.36, { lift: -0.32, pitch: 0.17, twist: -1.08, leftArm: -1.48, rightArm: 0.28, weaponPitch: 0.92 }),
      pose(0.69, { lift: -0.17, pitch: 0.52, twist: 1.02, leftArm: -1.74, rightArm: -0.95, weaponPitch: 0.40 }),
      pose(1, { lift: -0.27, pitch: 0.61, twist: -0.45, leftArm: -1.61, rightArm: 0.27, leftKnee: 0.92 })],
    defender: [pose(0), pose(0.51, { lift: 0.68, pitch: 0.83, lean: 0.54, rightLeg: -0.62, leftKnee: 0.96 }),
      pose(1, { lift: -0.24, pitch: 0.96, lean: -0.44, leftArm: -1.61 })],
    motion: [path(0, 0, 0, 1.42, 0), path(0.37, 0.13, 0.55, 1.35, 1.17),
      path(0.67, 0.54, 0.88, 1.33, 2.31), path(1, 0.91, 0.68, 1.83, 2.64)],
  }),
};

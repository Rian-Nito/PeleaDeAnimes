import type { ComboPose, FighterId, GrabDefinition } from '../types';
import { pose } from './itadori/comboAuthoring';

type AuthoredGrab = Pick<GrabDefinition, 'name' | 'impact' | 'attacker' | 'defender' | 'motion' | 'presentation'> & {
  windup: GrabDefinition['windup'];
  settle: Partial<ComboPose>;
};

function grab({ settle, ...choreography }: AuthoredGrab): GrabDefinition {
  const release = choreography.attacker.at(-1)!;
  return {
    reach: 1.61, radius: 0.46, stepSpeed: 8.8, windupTurnRate: 1.16, attemptRange: 4, inputBuffer: 0.14,
    recovery: [{ ...release, at: 0 }, pose(0.42, settle), pose(1)],
    ...choreography,
  };
}

const path = (at: number, forward: number, side: number, gap: number, turn: number) =>
  ({ at, forward, side, gap, turn });

const gojoReach = { pitch: 0.16, twist: -0.26, rightArm: -1.64, rightElbow: -0.32, leftLeg: -0.42 };
const whitebeardReach = { lift: -0.22, pitch: 0.31, leftArm: -1.58, leftElbow: -0.24, rightArm: -1.11, leftKnee: 0.62 };
const simonReach = { lift: -0.28, pitch: 0.36, twist: 0.31, leftArm: -1.51, leftElbow: -0.40, leftLeg: -0.55 };
const gyroReach = { pitch: 0.20, twist: -0.50, leftArm: -1.47, rightArm: 0.23, leftElbow: -0.33 };
const sasukeReach = { lift: -0.19, pitch: 0.42, twist: 0.42, leftArm: -1.53, leftElbow: -0.28, rightArm: 0.20, weaponPitch: 0.70 };

export const rosterGrabs: Record<Exclude<FighterId, 'itadori'>, GrabDefinition> = {
  gojo: grab({
    name: 'Repulsão à queima-roupa', impact: 'repulsion',
    presentation: { contact: { at: 0.48, height: 1.48, toward: 0.77, material: 'elemental' },
      camera: { orbit: 0.93, distance: 7.5, height: 3.25 } },
    windup: [pose(0), pose(0.45, { twist: 0.29, rightArm: -0.54, rightElbow: -1.14, leftLeg: -0.32 }), pose(1, gojoReach)],
    attacker: [pose(0, gojoReach),
      pose(0.18, { lift: -0.06, twist: 0.26, rightArm: -1.15, rightElbow: -1.26, headRoll: -0.10, leftArm: 0.28 }),
      pose(0.44, { pitch: -0.16, twist: 0.49, rightArm: -0.92, rightElbow: -1.49, leftArm: 0.21, leftLeg: -0.21 }),
      pose(0.72, { pitch: 0.10, twist: -0.18, rightArm: -1.42, rightElbow: -0.59, rightLeg: 0.37 }),
      pose(0.91, { pitch: 0.24, twist: -0.52, rightArm: -1.69, rightElbow: -0.17, leftLeg: -0.34 }),
      pose(1, { pitch: 0.19, twist: -0.29, rightArm: -1.61, rightElbow: -0.25, rightLeg: 0.22 })],
    defender: [pose(0, { pitch: -0.04, rightArm: -0.55, rightElbow: -1.10 }),
      pose(0.22, { pitch: 0.37, lift: -0.10, leftArm: -0.95, rightArm: -1.11, leftKnee: 0.78 }),
      pose(0.48, { pitch: 0.55, lift: 0.17, rightArm: -1.50, leftArm: -1.40, rightKnee: 0.82 }),
      pose(0.75, { pitch: 0.21, lift: 0.20, rightArm: -1.56, rightKnee: 0.91 }),
      pose(1, { pitch: -0.73, lean: -0.13, lift: 0.24, rightArm: -1.53, leftArm: -1.24, leftKnee: 1.06 })],
    settle: { pitch: 0.11, rightArm: -0.73, rightElbow: -0.81, leftLeg: -0.19 },
    motion: [path(0, 0, 0, 1.42, 0), path(0.28, -0.26, 0.18, 1.22, -0.37),
      path(0.64, -0.31, 0.29, 1.33, -0.41), path(0.88, -0.22, 0.38, 1.93, -0.03), path(1, -0.20, 0.42, 2.20, 0.08)],
  }),
  whitebeard: grab({
    name: 'Arremesso sísmico', impact: 'quake',
    presentation: { contact: { at: 0.58, height: 2.24, toward: 0.84, material: 'blunt' },
      camera: { orbit: 1.02, distance: 9.1, height: 4.0 } },
    windup: [pose(0), pose(0.56, { lift: -0.26, pitch: 0.12, twist: -0.28, leftArm: -0.62,
      rightArm: -0.85, leftLeg: -0.54, rightKnee: 0.81 }), pose(1, whitebeardReach)],
    attacker: [pose(0, whitebeardReach),
      pose(0.23, { lift: -0.22, pitch: 0.21, leftArm: -1.85, leftElbow: -1.28, rightArm: -1.72, rightKnee: 0.90 }),
      pose(0.48, { lift: -0.05, pitch: -0.30, leftArm: -2.52, rightArm: -2.18, leftLeg: -0.35 }),
      pose(0.68, { pitch: -0.41, leftArm: -2.84, rightArm: -2.26, leftKnee: 0.54, headPitch: -0.15 }),
      pose(0.90, { lift: -0.33, pitch: 0.69, leftArm: -1.52, rightArm: -1.49, leftKnee: 1.12 }),
      pose(1, { lift: -0.30, pitch: 0.62, leftArm: -1.36, rightArm: -1.43, leftKnee: 1.04 })],
    defender: [pose(0, { pitch: 0.14, leftArm: -0.62, rightArm: -1.04 }),
      pose(0.25, { lift: 0.42, pitch: -0.32, leftLeg: -0.56, rightKnee: 0.81 }),
      pose(0.53, { lift: 1.32, pitch: -0.78, leftLeg: -0.84, rightLeg: -0.77, leftKnee: 1.13 }),
      pose(0.68, { lift: 1.39, pitch: -0.49, lean: 0.15, rightArm: -1.56, rightKnee: 1.04 }),
      pose(0.91, { lift: 0.21, pitch: 1.20, leftArm: -1.66, rightArm: -1.61, leftKnee: 1.09 }),
      pose(1, { lift: 0.04, pitch: 1.16, rightArm: -1.57, leftArm: -1.51, leftKnee: 0.94 })],
    settle: { lift: -0.19, pitch: 0.35, leftArm: -0.71, rightArm: -0.89, leftKnee: 0.69 },
    motion: [path(0, 0, 0, 1.54, 0), path(0.23, 0.08, 0, 1.35, 0.12),
      path(0.60, 0.25, 0, 1.29, 0.34), path(0.86, 0.69, -0.09, 1.63, 0.39), path(1, 0.76, -0.14, 1.86, 0.42)],
  }),
  simon: grab({
    name: 'Projeção em espiral', impact: 'drill',
    presentation: { contact: { at: 0.55, height: 1.39, toward: 0.76, material: 'drill' },
      camera: { orbit: 0.80, distance: 8.75, height: 3.65 } },
    windup: [pose(0), pose(0.52, { lift: -0.30, twist: -0.57, leftArm: -1.0, leftElbow: -1.17,
      leftLeg: -0.45, rightKnee: 0.84 }), pose(1, simonReach)],
    attacker: [pose(0, simonReach),
      pose(0.24, { lift: -0.27, pitch: 0.18, twist: -0.74, leftArm: -1.23, leftElbow: -1.12, rightLeg: -0.52 }),
      pose(0.45, { lift: -0.19, pitch: 0.23, twist: -1.18, leftArm: -1.28, rightArm: -0.83, rightKnee: 0.88 }),
      pose(0.70, { pitch: 0.21, twist: 1.23, leftArm: -1.74, rightArm: -1.27, rightShoulderRoll: 0.42 }),
      pose(0.89, { pitch: 0.43, twist: 0.31, leftArm: -1.69, rightArm: -1.74, leftLeg: -0.72 }),
      pose(1, { lift: -0.18, pitch: 0.39, leftArm: -1.53, rightArm: -1.66, leftLeg: -0.61 })],
    defender: [pose(0, { pitch: 0.09, leftArm: -0.72, rightArm: -1.02 }),
      pose(0.26, { pitch: 0.38, lean: 0.29, lift: 0.06, rightKnee: 0.74 }),
      pose(0.52, { pitch: 0.18, lean: 0.72, lift: 0.35, rightLeg: -0.55, leftKnee: 1.29 }),
      pose(0.76, { pitch: -0.48, lean: 0.28, lift: 0.39, leftArm: -1.56, rightKnee: 1.07 }),
      pose(1, { pitch: -0.50, lean: -0.58, lift: 0.23, rightArm: -1.55, rightKnee: 1.12 })],
    settle: { lift: -0.14, pitch: 0.24, rightArm: -1.03, rightElbow: -0.84, leftLeg: -0.32 },
    motion: [path(0, 0, 0, 1.42, 0), path(0.25, 0.14, 0.31, 1.25, 0.60),
      path(0.48, 0.42, 0.55, 1.23, 1.89), path(0.76, 0.82, 0.66, 1.38, 3.17), path(1, 1.26, 0.60, 1.79, 3.83)],
  }),
  gyro: grab({
    name: 'Giro de rédea', impact: 'spin',
    presentation: { contact: { at: 0.59, height: 1.47, toward: 0.80, material: 'spin' },
      camera: { orbit: 1.01, distance: 8.4, height: 3.45 } },
    windup: [pose(0), pose(0.49, { lean: -0.22, twist: 0.36, rightArm: 0.42, rightElbow: -1.06, leftLeg: -0.40 }), pose(1, gyroReach)],
    attacker: [pose(0, gyroReach),
      pose(0.23, { lift: -0.17, twist: 0.66, lean: -0.25, leftArm: -1.52, rightElbow: -0.96, leftKnee: 0.77 }),
      pose(0.47, { twist: 0.88, lean: -0.27, leftArm: -1.34, rightArm: 0.39, rightElbow: -1.13, rightHipRoll: 0.24 }),
      pose(0.69, { twist: -0.98, pitch: 0.18, leftArm: -1.02, rightArm: -1.49, rightElbow: -0.58 }),
      pose(0.90, { lean: 0.34, pitch: 0.33, rightArm: -1.71, rightElbow: -0.18, leftLeg: -0.48 }),
      pose(1, { lean: 0.28, pitch: 0.26, rightArm: -1.58, rightElbow: -0.24, leftLeg: -0.40 })],
    defender: [pose(0, { pitch: 0.08, leftArm: -1.02, rightArm: -0.78 }),
      pose(0.27, { lift: 0.15, lean: -0.37, twist: 0.31, rightLeg: -0.40, leftKnee: 0.86 }),
      pose(0.53, { lift: 0.40, lean: -0.72, twist: 0.62, leftArm: -1.55, rightKnee: 0.99 }),
      pose(0.76, { lift: 0.37, lean: 0.21, pitch: -0.36, rightArm: -1.66, leftLeg: -0.49 }),
      pose(1, { lift: 0.22, pitch: -0.65, lean: 0.53, rightArm: -1.47, leftLeg: -0.60 })],
    settle: { lift: -0.10, lean: 0.14, rightArm: -0.83, rightElbow: -1.16, leftLeg: -0.22 },
    motion: [path(0, 0, 0, 1.43, 0), path(0.30, -0.12, -0.46, 1.30, -0.58),
      path(0.59, 0.01, -1.00, 1.34, -1.28), path(0.86, 0.49, -1.15, 1.66, -1.98), path(1, 0.69, -1.20, 1.90, -2.18)],
  }),
  sasuke: grab({
    name: 'Projeção relâmpago', impact: 'lightning',
    presentation: { contact: { at: 0.64, height: 1.82, toward: 0.79, material: 'elemental' },
      camera: { orbit: 0.86, distance: 8.25, height: 3.55 } },
    windup: [pose(0), pose(0.40, { lift: -0.12, twist: -0.44, leftArm: -0.71, leftElbow: -1.20,
      leftLeg: -0.55, weaponPitch: 0.82 }), pose(1, sasukeReach)],
    attacker: [pose(0, sasukeReach),
      pose(0.19, { lift: -0.19, pitch: 0.22, leftArm: -1.31, leftElbow: -0.92, rightArm: 0.33, weaponPitch: 0.81 }),
      pose(0.42, { lift: -0.31, pitch: 0.15, twist: -0.95, leftArm: -1.47, rightArm: 0.27, weaponPitch: 0.94 }),
      pose(0.67, { lift: -0.12, pitch: 0.46, twist: 0.84, leftArm: -1.69, rightArm: -0.96, weaponPitch: 0.42 }),
      pose(0.89, { lift: -0.28, pitch: 0.57, leftArm: -1.64, rightArm: 0.25, leftKnee: 0.92, weaponPitch: 0.65 }),
      pose(1, { lift: -0.23, pitch: 0.51, twist: -0.30, leftArm: -1.48, rightArm: 0.23, leftKnee: 0.82, weaponPitch: 0.63 })],
    defender: [pose(0, { pitch: 0.13, rightArm: -0.92, leftArm: -0.72 }),
      pose(0.24, { pitch: 0.32, lift: 0.12, leftKnee: 0.78 }),
      pose(0.52, { lift: 0.70, pitch: 0.75, lean: 0.46, rightLeg: -0.56, leftKnee: 1.04 }),
      pose(0.72, { lift: 0.45, pitch: 0.91, lean: 0.16, leftArm: -1.48, rightKnee: 0.88 }),
      pose(1, { lift: 0.07, pitch: 1.04, lean: -0.41, leftArm: -1.51, rightArm: -1.31 })],
    settle: { lift: -0.12, pitch: 0.25, leftArm: -0.75, leftElbow: -1.09, leftKnee: 0.68, weaponPitch: 0.29 },
    motion: [path(0, 0, 0, 1.42, 0), path(0.29, 0.08, 0.40, 1.28, 0.79),
      path(0.58, 0.44, 0.85, 1.30, 2.00), path(0.82, 0.74, 0.78, 1.52, 2.52), path(1, 0.91, 0.68, 1.83, 2.64)],
  }),
};

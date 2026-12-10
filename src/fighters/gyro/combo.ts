import { confirmedLauncherDash } from '../aerialFollowup';
import type { ComboPose, ComboPoseKey, ComboRoute, ComboRouteData, ComboStepData } from '../../types';

const stance: ComboPose = {
  lift: -0.08, pitch: 0.08, twist: 0.25, lean: 0,
  rightArm: -0.55, rightElbow: -1.32, leftArm: -0.63, leftElbow: -0.82,
  leftLeg: -0.28, rightLeg: 0.21, leftKnee: 0.51, rightKnee: 0.33,
};
const cup = { twist: 0.59, rightArm: -0.82, rightElbow: -1.85, rightShoulderRoll: 0.42, leftLeg: -0.44 };
const brush = { pitch: 0.14, twist: -0.55, rightArm: -1.43, rightElbow: -0.32, rightShoulderRoll: -0.39 };
const brace = { lift: -0.24, twist: -0.74, leftArm: -1.33, leftElbow: -0.34, rightArm: 0.27, rightKnee: 0.88 };
const release = { pitch: 0.29, twist: -0.81, rightArm: -1.68, rightElbow: -0.12, leftLeg: -0.66, leftKnee: 0.79 };
export const spinReturnBeat = 0.24;
const pose = (at: number, channels: Partial<ComboPose> = {}): ComboPoseKey => ({ at, pose: { ...stance, ...channels } });
const move = (at: number, forward: number, side = 0) => ({ at, forward, side, ease: 'smooth' as const });
const opening: Partial<ComboStepData>[] = [
  {
    totalMultiplier: 1.55, hitstunMultiplier: 1.25, bufferTime: 0.44,
    hits: [{ id: 'wristCheck', at: 0, weight: 0.42, swingScale: 0, knockbackScale: 0.25, hitstop: 0.034, reachBonus: 0.24 },
      { id: 'rollingKnuckle', at: 0.40, weight: 0.58, requiresPriorHit: true, swingScale: 0.83, hitstop: 0.055 }],
    motion: [move(0.20, 1.05, 0.12), move(0.44, 1.05, 0.12), move(0.57, 1.48, 0.19)],
    poseKeys: [pose(-1), pose(-0.45, cup), pose(0, brush), pose(0.22, cup), pose(0.40, release), pose(0.68, release), pose(1)],
  },
  {
    totalMultiplier: 1.52, bufferTime: 0.42, hitstunMultiplier: 1.12,
    hits: [{ id: 'pivotBackhand', at: 0, weight: 1, swingScale: 1.31, hitstop: 0.066 }],
    motion: [move(0.12, 0.12, -0.22), move(0.27, 0.86, -0.55), move(0.59, 1.20, -0.58)],
    poseKeys: [pose(-1, release), pose(-0.38, { ...cup, twist: 1.14, rightKnee: 0.9 }),
      pose(0, brace), pose(0.36, { ...brace, twist: -0.96 }), pose(1)],
  },
  {
    startupMultiplier: 1.15, totalMultiplier: 2.45, hitstunMultiplier: 1.95, bufferTime: 0.72,
    hits: [{ id: 'lowSweep', at: 0, weight: 0.32, swingScale: 0.74, knockbackScale: 0.24, hitstop: 0.04 },
      { id: 'returnArc', at: spinReturnBeat, weight: 0.30, requiresPriorHit: true, swingScale: 1.18, hitstop: 0.045 },
      { id: 'spinDrive', at: 0.56, weight: 0.38, requiresPriorHit: true, swingScale: 1.58, hitstop: 0.068 }],
    motion: [move(0.17, 0.87, 0.19), move(0.39, 1.14, 0.39), move(0.52, 1.14, 0.39), move(0.65, 1.85, 0.39)],
    poseKeys: [pose(-1, brace), pose(-0.47, cup), pose(0, { ...brush, lift: -0.30, pitch: 0.5 }),
      pose(0.24, { ...cup, twist: 0.96, rightArm: -1.58, leftArm: 0.33 }), pose(0.40, cup),
      pose(0.56, release), pose(0.77, release), pose(1)],
  },
];
const finisherNames: Record<ComboRoute, string> = {
  neutral: 'Impacto Rotacional', up: 'Rotação Ascendente', down: 'Cravada do Spin',
};

const endings: Record<ComboRoute, Partial<ComboPose>> = {
  neutral: release,
  up: { ...release, pitch: -0.29, rightArm: -2.58, leftKnee: 1.02 },
  down: { ...release, pitch: 0.61, lift: -0.32, rightArm: -0.82, leftKnee: 1.18 },
};
export function createGyroCombo(routes: Record<ComboRoute, ComboRouteData>): typeof routes {
  const stage = (index: number): ComboStepData => {
    const base = routes.neutral.steps[index];
    const data = opening[index];
    return { ...base, ...data, cancelWindow: { ...base.cancelWindow, requiresHit: true, toM1: true,
      afterStartup: index === 1 ? 0.16 : 0.08, duration: 0.18, afterEvent: data.hits?.at(-1)?.id } };
  };
  const branch = (route: ComboRoute): ComboRouteData => ({ steps: [stage(0), stage(1), stage(2), {
    ...routes[route].steps[3],
    finisherName: finisherNames[route],
    ...(route === 'up' && { bufferTime: 0.48, cancelWindow: confirmedLauncherDash('spinRelease') }),
    hits: [{ id: 'spinRelease', at: 0, weight: 1, swingScale: 2.65, hitstop: 0.12 }],
    motion: [move(0.20, 0.16), move(0.43, 1.37), move(0.61, 1.60)],
    poseKeys: [pose(-1, release), pose(-0.38, route === 'down' ? { ...cup, rightArm: -2.7 } : cup),
      pose(0, endings[route]), pose(0.38, endings[route]), pose(1)],
  }] });
  return { neutral: branch('neutral'), up: branch('up'), down: branch('down') };
}

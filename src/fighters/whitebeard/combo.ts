import { confirmedLauncherDash } from '../aerialFollowup';
import type { ComboPose, ComboPoseKey, ComboRoute, ComboRouteData, ComboStepData } from '../../types';

type Motion = NonNullable<ComboStepData['motion']>;
const step = (at: number, forward: number, side: number): Motion[number] => ({ at, forward, side, ease: 'smooth' });

const haftContact = 0.34;
const quakePunch = 0.20;
const quakeRelease = 0.42;
const stance: ComboPose = {
  lift: -0.04, pitch: -0.04, twist: 0.18, lean: 0,
  leftArm: -0.22, rightArm: -0.28, leftElbow: -0.76, rightElbow: -0.44,
  leftLeg: -0.15, rightLeg: 0.15, leftKnee: 0.24, rightKnee: 0.22,
  leftHipRoll: -0.11, rightHipRoll: 0.11,
  leftShoulderRoll: -0.26, rightShoulderRoll: 0.24,
  weaponPitch: 0.72, weaponYaw: 0.14, weaponRoll: -0.08,
};
const pose = (at: number, channels: Partial<ComboPose> = {}): ComboPoseKey => ({ at, pose: { ...stance, ...channels } });
const crossCut: Partial<ComboPose> = {
  lift: -0.16, pitch: 0.23, twist: 1.10, lean: 0.1, leftArm: -0.53, rightArm: -1.38,
  rightShoulderRoll: -0.55, rightElbow: -0.24, leftLeg: -0.52, rightLeg: 0.45,
  leftKnee: 0.8, weaponPitch: 1.52, weaponYaw: 0.28, weaponRoll: -1.18,
};
const haftBrace: Partial<ComboPose> = {
  lift: -0.18, pitch: 0.27, twist: -0.36, leftArm: -1.24, rightArm: -1.46, leftElbow: -0.32,
  rightElbow: -0.67, leftLeg: 0.2, rightLeg: -0.52, rightKnee: 0.86,
  weaponPitch: 1.7, weaponYaw: -0.35, weaponRoll: 0.24,
};
const releasedQuake: Partial<ComboPose> = {
  lift: -0.18, pitch: 0.29, twist: -0.98, lean: -0.12, leftArm: -1.71, leftElbow: -0.11,
  rightArm: 0.36, rightElbow: -0.68, leftLeg: -0.57, rightLeg: 0.46, leftKnee: 0.82,
  weaponPitch: 1.27, weaponYaw: 0.1, weaponRoll: -0.22,
};
const overhead: Partial<ComboPose> = {
  lift: 0.03, pitch: -0.31, twist: -0.45, leftArm: -2.48, rightArm: -2.77,
  leftElbow: -0.51, rightElbow: -0.34, leftLeg: -0.37, rightLeg: 0.43, leftKnee: 0.66,
  weaponPitch: 0.57, weaponYaw: 0, weaponRoll: -0.17,
};

const pressure: readonly Partial<ComboStepData>[] = [
  {
    bufferTime: 0.46,
    hits: [{ id: 'bisentoCleave', at: 0, weight: 1, reachBonus: 0.38, swingScale: 2.15, hitstop: 0.075 }],
    motion: [step(0.16, 0.12, -0.13), step(0.48, 1.24, -0.38), step(0.72, 1.48, -0.36)],
    poseKeys: [
      pose(-1), pose(-0.29, { lift: -0.15, twist: -1.15, rightArm: -1.32, rightShoulderRoll: 0.76,
        leftLeg: -0.42, leftKnee: 0.7, weaponPitch: 1.58, weaponYaw: -0.12, weaponRoll: -1.02 }),
      pose(0, crossCut), pose(0.42, crossCut), pose(1),
    ],
  },
  {
    bufferTime: 0.60,
    hits: [
      { id: 'returnCut', at: 0, weight: 0.65, reachBonus: 0.38, swingScale: 2.45, hitstop: 0.055,
        feelScale: 0.65, knockbackScale: 0.22 },
      { id: 'haftThrust', at: haftContact, weight: 0.35, reachBonus: 0.18, swingScale: 0, hitstop: 0.075,
        impactSparks: 6, requiresPriorHit: true },
    ],
    motion: [step(0.17, 0.11, 0.12), step(0.47, 1.18, 0.37), step(0.65, 1.73, 0.54), step(0.77, 1.84, 0.48)],
    poseKeys: [
      pose(-1, crossCut),
      pose(-0.32, { ...crossCut, lift: -0.22, twist: 1.27, rightElbow: -0.72 }),
      pose(0, { pitch: -0.16, twist: -1.06, rightArm: -2.05, rightShoulderRoll: 0.7,
        rightElbow: -0.19, leftLeg: 0.29, rightLeg: -0.51, weaponPitch: 1.31, weaponYaw: 0.25, weaponRoll: 0.52 }),
      pose(0.17, { lift: -0.23, twist: -0.74, rightArm: -1.05, rightElbow: -1.06,
        leftArm: -0.94, weaponPitch: 1.68, weaponYaw: -0.2, weaponRoll: 0.16 }),
      pose(haftContact, haftBrace), pose(0.65, haftBrace), pose(1),
    ],
  },
  {
    bufferTime: 0.58,
    hitstunMultiplier: 1.08,
    hits: [
      { id: 'shoulderDrive', at: 0, weight: 0.28, knockbackScale: 0.13, swingScale: 0, feelScale: 0.52, impactSparks: 4 },
      { id: 'quakeFist', at: quakePunch, weight: 0.47, knockbackScale: 0.14, swingScale: 0,
        feelScale: 0.7, impactSparks: 7, requiresPriorHit: true },
      { id: 'quakeRupture', at: quakeRelease, weight: 0.25, hitstop: 0.09, impactSparks: 9, requiresPriorHit: true },
    ],
    motion: [step(0.14, 0.13, -0.1), step(0.46, 1.24, -0.21), step(0.61, 1.55, -0.13),
      step(0.72, 1.82, 0.02), step(0.83, 1.88, 0.02)],
    poseKeys: [
      pose(-1, haftBrace),
      pose(-0.33, { lift: -0.25, pitch: 0.20, twist: 0.65, leftArm: 0.28, leftElbow: -1.58,
        rightArm: -0.54, rightElbow: -1.2, leftLeg: 0.3, rightLeg: -0.46, weaponPitch: 1.18, weaponRoll: 0.35 }),
      pose(0, { lift: -0.21, pitch: 0.44, twist: 0.39, lean: -0.15, leftArm: -0.58, leftElbow: -1.46,
        rightArm: 0.30, leftLeg: -0.60, rightLeg: 0.44, leftKnee: 0.92, weaponPitch: 1.32, weaponRoll: 0.18 }),
      pose(quakePunch, { ...releasedQuake, twist: -0.74, leftArm: -1.54, leftElbow: -0.24 }),
      pose(0.32, { ...releasedQuake, lift: -0.23, pitch: 0.12, twist: -0.44, leftElbow: -0.62 }),
      pose(quakeRelease, releasedQuake), pose(0.64, releasedQuake), pose(1),
    ],
  },
];

const openings: readonly number[] = [0.085, 0.07, 0.025];
const finishers: Record<ComboRoute, Partial<ComboStepData>> = {
  neutral: {
    finisherName: 'Guilhotina Sísmica',
    hits: [{ id: 'quakeGuillotine', at: 0, weight: 1, reachBonus: 0.4, swingScale: 3.5, hitstop: 0.136, impactEffect: 'seismic' }],
    motion: [step(0.2, 0.13, -0.08), step(0.51, 1.44, -0.23), step(0.69, 1.68, -0.23)],
    poseKeys: [pose(-1, releasedQuake), pose(-0.25, overhead),
      pose(0, { ...crossCut, pitch: 0.44, leftArm: -1.28, rightArm: -1.14, weaponPitch: 1.68, weaponRoll: -0.35 }),
      pose(0.34, { ...crossCut, lift: -0.22, pitch: 0.3 }), pose(1)],
  },
  up: {
    finisherName: 'Ruptura Ascendente',
    bufferTime: 0.48,
    cancelWindow: confirmedLauncherDash('skyQuake'),
    hits: [{ id: 'skyQuake', at: 0, weight: 1, reachBonus: 0.4, swingScale: 3.25, hitstop: 0.121, impactEffect: 'seismic' }],
    motion: [step(0.18, 0.12, 0.09), step(0.52, 1.49, 0.18), step(0.72, 1.65, 0.17)],
    poseKeys: [pose(-1, releasedQuake), pose(-0.32, { ...overhead, lift: -0.26, rightArm: -0.92, weaponPitch: 1.8 }),
      pose(0, { ...overhead, pitch: -0.38, twist: 0.59, rightArm: -2.68, leftArm: -1.79, weaponPitch: 0.85 }),
      pose(0.32, { ...overhead, twist: 0.43, rightArm: -2.21, weaponPitch: 0.94 }), pose(1)],
  },
  down: {
    finisherName: 'Impacto Tectônico',
    hits: [{ id: 'tectonicSlam', at: 0, weight: 1, reachBonus: 0.2, swingScale: 3.15, hitstop: 0.14, impactEffect: 'seismic' }],
    motion: [step(0.19, 0.12, 0.07), step(0.5, 1.38, 0.15), step(0.68, 1.58, 0.14)],
    poseKeys: [pose(-1, releasedQuake), pose(-0.24, overhead),
      pose(0, { ...haftBrace, lift: -0.33, pitch: 0.66, twist: 0.22, rightArm: -0.65, leftArm: -0.82,
        leftLeg: -0.74, rightLeg: 0.41, leftKnee: 1.08, weaponPitch: 1.87 }),
      pose(0.28, { ...haftBrace, lift: -0.27, pitch: 0.47, rightArm: -0.65, weaponPitch: 1.66 }), pose(1)],
  },
};

export function createWhitebeardComboRoutes(routes: Record<ComboRoute, ComboRouteData>): Record<ComboRoute, ComboRouteData> {
  const choreograph = (route: ComboRoute): ComboRouteData => {
    const author = (base: ComboStepData, index: number): ComboStepData => {
      const authored = pressure[index];
      const cancelWindow = base.cancelWindow && {
        ...base.cancelWindow, afterStartup: openings[index], afterEvent: authored.hits?.at(-1)?.id,
      };
      return { ...base, ...authored, cancelWindow };
    };
    const [first, second, third, finisher] = routes[route].steps;
    return { steps: [author(first, 0), author(second, 1), author(third, 2), { ...finisher, ...finishers[route] }] };
  };
  return { neutral: choreograph('neutral'), up: choreograph('up'), down: choreograph('down') };
}

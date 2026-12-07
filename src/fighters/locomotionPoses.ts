import * as THREE from 'three';
import type { FighterId } from '../types';
import type { GroundGait } from '../combat/locomotion';
import type { FighterRig } from './models';

export interface LocomotionPoseContext {
  fighterId: FighterId;
  elapsed: number;
  awakened: boolean;
  targetBodyY: number;
  dt: number;
  gait?: GroundGait;
}

interface IdleProfile {
  breathRate: number;
  breathAmp: number;
  bodyY: number;
  bodyRot: [number, number, number];
  headRot: [number, number, number];
  leftArm: [number, number, number];
  leftForearm: [number, number, number];
  rightArm: [number, number, number];
  rightForearm: [number, number, number];
  leftLeg: [number, number, number];
  leftShin: number;
  rightLeg: [number, number, number];
  rightShin: number;
}

interface DashProfile {
  bodyY: number;
  bodyRot: [number, number, number];
  headRot: [number, number, number];
  leftArm: [number, number, number];
  leftForearm: [number, number, number];
  rightArm: [number, number, number];
  rightForearm: [number, number, number];
  leftLeg: number;
  leftShin: number;
  rightLeg: number;
  rightShin: number;
}

const IDLE_PROFILES: Record<Exclude<FighterId, 'whitebeard'>, IdleProfile> = {
  // Gojo: postura relaxada e soberana, peso atrás, mão esquerda no quadril e direita solta
  gojo: {
    breathRate: 2.5,
    breathAmp: 0.022,
    bodyY: -0.05,
    bodyRot: [-0.03, 0.22, -0.04],
    headRot: [0.05, -0.18, -0.05],
    leftArm: [0.16, 0.22, 0.22],
    leftForearm: [-0.95, 0, -0.25],
    rightArm: [-0.34, -0.14, -0.12],
    rightForearm: [-0.72, 0, 0.14],
    leftLeg: [-0.18, 0, -0.08],
    leftShin: 0.28,
    rightLeg: [0.14, 0, 0.08],
    rightShin: 0.22,
  },
  // Itadori: guarda baixa explosiva de boxeador/brawler de rua, punhos altos perto do queixo
  itadori: {
    breathRate: 4.8,
    breathAmp: 0.045,
    bodyY: -0.13,
    bodyRot: [0.14, 0.42, 0.02],
    headRot: [-0.1, -0.34, 0],
    leftArm: [-0.88, -0.28, 0.22],
    leftForearm: [-1.52, 0, 0.28],
    rightArm: [-0.72, 0.26, -0.24],
    rightForearm: [-1.62, 0, -0.24],
    leftLeg: [-0.42, 0, -0.14],
    leftShin: 0.72,
    rightLeg: [0.36, 0, 0.14],
    rightShin: 0.56,
  },
  // Sasuke: perfil lateral frio de espadachim, mão direita firme na Kusanagi, esquerda à frente
  sasuke: {
    breathRate: 2.8,
    breathAmp: 0.02,
    bodyY: -0.07,
    bodyRot: [0.04, -0.48, 0],
    headRot: [0.03, 0.42, 0.03],
    leftArm: [-0.42, -0.12, 0.16],
    leftForearm: [-0.88, 0, 0.14],
    rightArm: [0.22, 0.16, -0.18],
    rightForearm: [-0.62, 0, -0.08],
    leftLeg: [-0.24, 0, -0.1],
    leftShin: 0.4,
    rightLeg: [0.26, 0, 0.12],
    rightShin: 0.34,
  },
  // Simon: base heroica aberta com a broca espiral apontada pronta e punho esquerdo no peito
  simon: {
    breathRate: 3.6,
    breathAmp: 0.032,
    bodyY: -0.09,
    bodyRot: [0.08, 0.34, 0],
    headRot: [-0.04, -0.28, 0.04],
    leftArm: [-0.64, -0.18, 0.24],
    leftForearm: [-1.36, 0, 0.22],
    rightArm: [-0.92, 0.14, -0.2],
    rightForearm: [-0.54, 0, -0.12],
    leftLeg: [-0.32, 0, -0.16],
    leftShin: 0.54,
    rightLeg: [0.28, 0, 0.16],
    rightShin: 0.42,
  },
  // Gyro: postura confiante estilo pistoleiro JoJo, mão direita pronta na Steel Ball do quadril
  gyro: {
    breathRate: 3.1,
    breathAmp: 0.026,
    bodyY: -0.06,
    bodyRot: [-0.05, 0.36, 0.05],
    headRot: [0.07, -0.3, -0.06],
    leftArm: [-0.26, -0.18, 0.28],
    leftForearm: [-0.74, 0, 0.16],
    rightArm: [0.18, 0.14, -0.24],
    rightForearm: [-1.08, 0, -0.18],
    leftLeg: [-0.22, 0, -0.12],
    leftShin: 0.36,
    rightLeg: [0.2, 0, 0.12],
    rightShin: 0.3,
  },
};

const DASH_PROFILES: Record<Exclude<FighterId, 'whitebeard'>, DashProfile> = {
  // Gojo: deslize soberano quase ereto com mão direita à frente controlando o espaço
  gojo: {
    bodyY: -0.06,
    bodyRot: [0.18, 0.28, -0.04],
    headRot: [-0.14, -0.22, 0],
    leftArm: [0.42, 0.12, 0.22],
    leftForearm: [-0.55, 0, 0],
    rightArm: [-1.05, 0.1, -0.14],
    rightForearm: [-0.36, 0, 0],
    leftLeg: -0.38,
    leftShin: 0.68,
    rightLeg: 0.42,
    rightShin: 0.52,
  },
  // Itadori: arrancada explosiva de velocista (bombeamento assimétrico de braços, zero Naruto-run)
  itadori: {
    bodyY: -0.16,
    bodyRot: [0.36, -0.24, 0.04],
    headRot: [-0.26, 0.2, 0],
    leftArm: [-1.08, -0.18, 0.18],
    leftForearm: [-1.42, 0, 0.18],
    rightArm: [0.68, 0.14, -0.2],
    rightForearm: [-1.18, 0, -0.14],
    leftLeg: -0.62,
    leftShin: 0.98,
    rightLeg: 0.64,
    rightShin: 0.66,
  },
  // Sasuke: investida shinobi baixa com Kusanagi sacada rente ao quadril e mão esquerda liderando
  sasuke: {
    bodyY: -0.15,
    bodyRot: [0.38, -0.44, 0],
    headRot: [-0.28, 0.38, 0],
    leftArm: [-0.88, -0.24, 0.16],
    leftForearm: [-0.52, 0, 0.14],
    rightArm: [0.82, 0.22, -0.26],
    rightForearm: [-0.42, 0, -0.12],
    leftLeg: -0.54,
    leftShin: 0.88,
    rightLeg: 0.58,
    rightShin: 0.62,
  },
  // Simon: investida espiral com a broca apontada à frente como lança
  simon: {
    bodyY: -0.13,
    bodyRot: [0.32, 0.42, 0],
    headRot: [-0.22, -0.34, 0],
    leftArm: [0.58, 0.16, 0.28],
    leftForearm: [-0.95, 0, 0.12],
    rightArm: [-1.48, 0.14, -0.12],
    rightForearm: [-0.18, 0, 0],
    leftLeg: -0.52,
    leftShin: 0.84,
    rightLeg: 0.56,
    rightShin: 0.58,
  },
  // Gyro: corrida ágil de cowboy/atirador com braço direito armado para lançar a Steel Ball
  gyro: {
    bodyY: -0.11,
    bodyRot: [0.26, -0.34, 0.05],
    headRot: [-0.18, 0.28, -0.04],
    leftArm: [-0.72, -0.2, 0.22],
    leftForearm: [-0.88, 0, 0.16],
    rightArm: [0.46, -0.18, -0.28],
    rightForearm: [-1.24, 0, -0.14],
    leftLeg: -0.48,
    leftShin: 0.8,
    rightLeg: 0.52,
    rightShin: 0.56,
  },
};

function lerpVec3(euler: THREE.Euler, target: readonly [number, number, number], k: number) {
  euler.x = THREE.MathUtils.lerp(euler.x, target[0], k);
  euler.y = THREE.MathUtils.lerp(euler.y, target[1], k);
  euler.z = THREE.MathUtils.lerp(euler.z, target[2], k);
}

export function applyCharacterIdlePose(rig: FighterRig, ctx: LocomotionPoseContext) {
  const id = ctx.fighterId === 'whitebeard' ? 'itadori' : ctx.fighterId;
  const p = IDLE_PROFILES[id];
  const k = 1 - Math.exp(-16 * ctx.dt);
  const breath = Math.sin(ctx.elapsed * p.breathRate);
  const bob = breath * p.breathAmp;

  rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, ctx.targetBodyY + p.bodyY + bob, k);
  lerpVec3(rig.body.rotation, p.bodyRot, k);
  lerpVec3(rig.head.rotation, [p.headRot[0] - bob * 0.6, p.headRot[1], p.headRot[2]], k);

  lerpVec3(rig.leftArm.rotation, [p.leftArm[0] + bob * 1.1, p.leftArm[1], p.leftArm[2]], k);
  lerpVec3(rig.leftForearm.rotation, p.leftForearm, k);
  lerpVec3(rig.rightArm.rotation, [p.rightArm[0] - bob * 0.9, p.rightArm[1], p.rightArm[2]], k);
  lerpVec3(rig.rightForearm.rotation, p.rightForearm, k);

  lerpVec3(rig.leftLeg.rotation, p.leftLeg, k);
  rig.leftShin.rotation.x = THREE.MathUtils.lerp(rig.leftShin.rotation.x, p.leftShin, k);
  lerpVec3(rig.rightLeg.rotation, p.rightLeg, k);
  rig.rightShin.rotation.x = THREE.MathUtils.lerp(rig.rightShin.rotation.x, p.rightShin, k);
}

export function applyCharacterWalkPose(rig: FighterRig, ctx: LocomotionPoseContext, gait: GroundGait) {
  const id = ctx.fighterId === 'whitebeard' ? 'itadori' : ctx.fighterId;
  const idle = IDLE_PROFILES[id];
  const k = 1 - Math.exp(-22 * ctx.dt);
  const strideScale = id === 'gojo' ? 0.72 : id === 'itadori' ? 0.96 : id === 'sasuke' ? 0.88 : 0.85;
  const swing = gait.forwardStride * strideScale;
  const lateral = gait.sideStride * 0.32;
  const kneeStride = swing + (id === 'gojo' ? lateral * 1.15 : 0);

  rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, ctx.targetBodyY + idle.bodyY + gait.bounce * 0.11, k);
  rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, idle.bodyRot[0] + gait.forwardLean * 0.16, k);
  rig.body.rotation.y = THREE.MathUtils.lerp(rig.body.rotation.y, idle.bodyRot[1] * (1 - gait.amount * 0.65), k);
  rig.body.rotation.z = THREE.MathUtils.lerp(rig.body.rotation.z, -gait.sideLean * 0.14, k);

  lerpVec3(rig.head.rotation, [-gait.forwardLean * 0.1, idle.headRot[1] * (1 - gait.amount * 0.5), 0], k);

  rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, swing, k);
  rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, -swing, k);
  rig.leftLeg.rotation.z = THREE.MathUtils.lerp(rig.leftLeg.rotation.z, -0.1 - lateral, k);
  rig.rightLeg.rotation.z = THREE.MathUtils.lerp(rig.rightLeg.rotation.z, 0.1 - lateral, k);
  rig.leftShin.rotation.x = THREE.MathUtils.lerp(rig.leftShin.rotation.x, Math.max(0.15, -kneeStride * 0.9 + 0.35), k);
  rig.rightShin.rotation.x = THREE.MathUtils.lerp(rig.rightShin.rotation.x, Math.max(0.15, kneeStride * 0.9 + 0.35), k);

  // Braços mantêm assinatura do personagem durante a caminhada (ex: Sasuke segura Kusanagi, Simon mantém broca erguida)
  const rightSwingMult = id === 'sasuke' || id === 'simon' ? 0.25 : 0.62;
  lerpVec3(rig.leftArm.rotation, [idle.leftArm[0] - swing * 0.58, idle.leftArm[1], idle.leftArm[2]], k);
  lerpVec3(rig.rightArm.rotation, [idle.rightArm[0] + swing * rightSwingMult, idle.rightArm[1], idle.rightArm[2]], k);
  lerpVec3(rig.leftForearm.rotation, idle.leftForearm, k);
  lerpVec3(rig.rightForearm.rotation, idle.rightForearm, k);
}

export function applyCharacterDashPose(rig: FighterRig, ctx: LocomotionPoseContext) {
  const id = ctx.fighterId === 'whitebeard' ? 'itadori' : ctx.fighterId;
  const d = DASH_PROFILES[id];
  const k = 1 - Math.exp(-22 * ctx.dt);

  rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, ctx.targetBodyY + d.bodyY, k);
  lerpVec3(rig.body.rotation, d.bodyRot, k);
  lerpVec3(rig.head.rotation, d.headRot, k);

  lerpVec3(rig.leftArm.rotation, d.leftArm, k);
  lerpVec3(rig.leftForearm.rotation, d.leftForearm, k);
  lerpVec3(rig.rightArm.rotation, d.rightArm, k);
  lerpVec3(rig.rightForearm.rotation, d.rightForearm, k);

  rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, d.leftLeg, k);
  rig.leftShin.rotation.x = THREE.MathUtils.lerp(rig.leftShin.rotation.x, d.leftShin, k);
  rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, d.rightLeg, k);
  rig.rightShin.rotation.x = THREE.MathUtils.lerp(rig.rightShin.rotation.x, d.rightShin, k);
}

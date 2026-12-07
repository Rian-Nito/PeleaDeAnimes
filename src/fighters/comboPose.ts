import { MathUtils } from 'three';
import type { ComboPoseKey } from '../types';
import type { FighterRig } from './models';

type PoseRig = Pick<FighterRig, 'body' | 'leftArm' | 'rightArm' | 'leftForearm' | 'rightForearm' |
  'leftLeg' | 'rightLeg' | 'leftShin' | 'rightShin' | 'weapon'> & Partial<Pick<FighterRig, 'head'>>;

function martialSegmentEase(phase: number, fromAt: number, toAt: number): number {
  const span = Math.max(1e-4, toAt - fromAt);
  const u = MathUtils.clamp((phase - fromAt) / span, 0, 1);

  // Entrada para o frame ativo (at === 0): aceleração explosiva com snap seco no impacto
  if (toAt <= 0.02 && toAt >= -0.02) {
    return u * u * u;
  }

  // Saída imediata do frame ativo: hold pose firme nos primeiros ~14% antes de recolher
  if (fromAt >= -0.02 && fromAt <= 0.05 && toAt > 0.05) {
    const hold = 0.14;
    if (u <= hold) return 0;
    const rem = (u - hold) / (1 - hold);
    return 1 - Math.pow(1 - rem, 2.2);
  }

  // Antecipação inicial ou recuperação: transição controlada sem overshoot
  return MathUtils.smoothstep(phase, fromAt, toAt);
}

export function animateComboPose(
  rig: FighterRig,
  keys: readonly ComboPoseKey[],
  elapsed: number,
  startup: number,
  duration: number,
  dt: number,
  response?: number,
) {
  const phase = elapsed < startup
    ? elapsed / Math.max(0.001, startup) - 1
    : Math.min(1, (elapsed - startup) / Math.max(0.001, duration - startup));
  animatePoseAt(rig, keys, phase, dt, response);
}

export function animatePoseAt(rig: PoseRig, keys: readonly ComboPoseKey[], phase: number, dt: number, response = 90) {
  const nextIndex = keys.findIndex((key) => key.at >= phase);
  const next = keys[nextIndex] ?? keys[keys.length - 1];
  const previous = nextIndex > 0 ? keys[nextIndex - 1] : next;
  const progress = previous === next ? 1 : martialSegmentEase(phase, previous.at, next.at);

  // Snap explosivo especificamente na entrada do golpe ativo (at ~ 0)
  const inImpactWindow = phase >= -0.08 && phase <= 0.09;
  const effectiveResponse = inImpactWindow ? Math.max(response, 175) : response;
  const blend = 1 - Math.exp(-effectiveResponse * dt);

  const a = previous.pose;
  const b = next.pose;
  const sample = (channel: keyof typeof a) => MathUtils.lerp(a[channel] ?? 0, b[channel] ?? 0, progress);
  const apply = (current: number, channel: keyof typeof a) => MathUtils.lerp(current, sample(channel), blend);
  const { body, head, leftArm, rightArm, leftForearm, rightForearm, leftLeg, rightLeg, leftShin, rightShin } = rig;

  body.position.y = apply(body.position.y, 'lift');
  body.rotation.x = apply(body.rotation.x, 'pitch');
  const turn = sample('twist') - body.rotation.y;
  const yaw = body.rotation.y + Math.atan2(Math.sin(turn), Math.cos(turn)) * blend;
  body.rotation.y = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  body.rotation.z = apply(body.rotation.z, 'lean');
  leftArm.rotation.x = apply(leftArm.rotation.x, 'leftArm');
  rightArm.rotation.x = apply(rightArm.rotation.x, 'rightArm');
  leftArm.rotation.y = apply(leftArm.rotation.y, 'leftShoulderYaw');
  rightArm.rotation.y = apply(rightArm.rotation.y, 'rightShoulderYaw');
  leftArm.rotation.z = apply(leftArm.rotation.z, 'leftShoulderRoll');
  rightArm.rotation.z = apply(rightArm.rotation.z, 'rightShoulderRoll');
  leftForearm.rotation.x = apply(leftForearm.rotation.x, 'leftElbow');
  rightForearm.rotation.x = apply(rightForearm.rotation.x, 'rightElbow');
  leftForearm.rotation.z = MathUtils.lerp(leftForearm.rotation.z, 0, blend);
  rightForearm.rotation.z = MathUtils.lerp(rightForearm.rotation.z, 0, blend);
  leftLeg.rotation.x = apply(leftLeg.rotation.x, 'leftLeg');
  rightLeg.rotation.x = apply(rightLeg.rotation.x, 'rightLeg');
  leftShin.rotation.x = apply(leftShin.rotation.x, 'leftKnee');
  rightShin.rotation.x = apply(rightShin.rotation.x, 'rightKnee');
  leftLeg.rotation.z = apply(leftLeg.rotation.z, 'leftHipRoll');
  rightLeg.rotation.z = apply(rightLeg.rotation.z, 'rightHipRoll');
  if (head) {
    head.rotation.x = apply(head.rotation.x, 'headPitch');
    head.rotation.y = apply(head.rotation.y, 'headYaw');
    head.rotation.z = apply(head.rotation.z, 'headRoll');
  }
  if (rig.weapon && (a.weaponPitch !== undefined || b.weaponPitch !== undefined)) {
    rig.weapon.rotation.x = apply(rig.weapon.rotation.x, 'weaponPitch');
    rig.weapon.rotation.y = apply(rig.weapon.rotation.y, 'weaponYaw');
    rig.weapon.rotation.z = apply(rig.weapon.rotation.z, 'weaponRoll');
  }
}

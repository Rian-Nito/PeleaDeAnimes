import { MathUtils, type Vector3 } from 'three';
import type { ActionState } from '../types';
import { stabilizeRigHips, type FighterRig } from './models';

export type ImpactResponse = 'hit' | 'block' | 'guardBreak';
type ReactionKind = ImpactResponse | 'heavy' | 'launch' | 'slam';

const poses = {
  hit:        { duration: 0.13, pitch: -0.36, drop: 0.09, roll: 0.28, arm: -0.72, elbow: -1.10, knee: 0.64, spread: 0.17 },
  heavy:      { duration: 0.18, pitch: -0.72, drop: 0.21, roll: 0.44, arm: -0.90, elbow: -0.76, knee: 0.90, spread: 0.26 },
  launch:     { duration: 0.19, pitch: -0.96, drop: 0.02, roll: 0.34, arm: -1.54, elbow: -0.58, knee: 1.04, spread: 0.29 },
  slam:       { duration: 0.18, pitch: 0.78, drop: 0.23, roll: 0.31, arm: -1.14, elbow: -1.44, knee: 1.25, spread: 0.15 },
  block:      { duration: 0.14, pitch: -0.21, drop: 0.20, roll: 0.18, arm: -1.22, elbow: -1.53, knee: 0.87, spread: 0.36 },
  guardBreak: { duration: 0.23, pitch: -0.58, drop: 0.27, roll: 0.40, arm: -0.35, elbow: -0.68, knee: 1.08, spread: 0.46 },
} satisfies Record<ReactionKind, {
  duration: number; pitch: number; drop: number; roll: number; arm: number; elbow: number; knee: number; spread: number;
}>;

export interface HitReaction {
  kind: ReactionKind;
  duration: number;
  side: number;
  fromBehind: boolean;
}

export function createHitReaction(response: ImpactResponse, velocity: Vector3, yaw: number, state: ActionState): HitReaction {
  const kind = response !== 'hit' ? response
    : velocity.y <= -8 ? 'slam'
    : velocity.y >= 10 ? 'launch'
    : state === 'knockdown' ? 'heavy'
    : 'hit';
  const sine = Math.sin(yaw);
  const cosine = Math.cos(yaw);
  const side = MathUtils.clamp((velocity.x * cosine - velocity.z * sine) / Math.max(4, Math.hypot(velocity.x, velocity.z)), -1, 1);
  return { kind, duration: poses[kind].duration, side, fromBehind: velocity.x * sine + velocity.z * cosine > 1 };
}

export function applyHitReaction(rig: FighterRig, reaction: HitReaction, remaining: number, grounded: boolean, dt: number) {
  const { body, head, leftArm, rightArm, leftForearm, rightForearm, leftLeg, rightLeg, leftShin, rightShin, hips } = rig;
  const pose = poses[reaction.kind];
  const life = MathUtils.smoothstep(remaining / reaction.duration, 0, 0.76);
  const block = reaction.kind === 'block';
  const weight = 0.52 + 0.48 * life;
  const side = reaction.side * weight;
  const pitch = reaction.fromBehind && reaction.kind === 'hit' ? -pose.pitch : pose.pitch;
  const blend = life > 0.99 ? 1 : 1 - Math.exp(-22 * dt);
  const set = (current: number, target: number) => MathUtils.lerp(current, target, blend);

  body.position.y = set(body.position.y, -pose.drop * weight);
  body.rotation.set(set(body.rotation.x, pitch * weight), set(body.rotation.y, side * 0.34),
    set(body.rotation.z, -pose.roll * side));
  head.rotation.set(set(head.rotation.x, -pitch * 0.34), set(head.rotation.y, -side * 0.27), set(head.rotation.z, side * 0.16));
  leftArm.rotation.set(set(leftArm.rotation.x, pose.arm - Math.max(0, side) * 0.39),
    set(leftArm.rotation.y, block ? -0.48 : side * 0.18), set(leftArm.rotation.z, pose.spread));
  rightArm.rotation.set(set(rightArm.rotation.x, pose.arm - Math.max(0, -side) * 0.39),
    set(rightArm.rotation.y, block ? 0.48 : side * 0.18), set(rightArm.rotation.z, -pose.spread));
  leftForearm.rotation.set(set(leftForearm.rotation.x, pose.elbow), 0, set(leftForearm.rotation.z, block ? 0.50 : 0.08));
  rightForearm.rotation.set(set(rightForearm.rotation.x, pose.elbow * 0.89), 0, set(rightForearm.rotation.z, block ? -0.50 : -0.08));
  leftLeg.rotation.set(set(leftLeg.rotation.x, -pose.knee * 0.52), 0, set(leftLeg.rotation.z, 0.13 + Math.max(0, side) * 0.17));
  rightLeg.rotation.set(set(rightLeg.rotation.x, (grounded ? 0.19 : -0.32) * pose.knee), 0,
    set(rightLeg.rotation.z, -0.13 + Math.min(0, side) * 0.17));
  leftShin.rotation.x = set(leftShin.rotation.x, pose.knee);
  rightShin.rotation.x = set(rightShin.rotation.x, pose.knee * 0.68);
  stabilizeRigHips(rig, grounded);
  if (hips && !grounded) hips.rotation.set(-pitch * 0.23 * weight, -side * 0.20, side * 0.16);
}

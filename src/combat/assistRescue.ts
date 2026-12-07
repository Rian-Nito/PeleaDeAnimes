import { MathUtils, Vector3 } from 'three';
import type { Fighter } from './fighter';
import { animatePoseAt } from '../fighters/comboPose';
import type { ComboPoseKey } from '../types';

export const ASSIST_RESCUE_DURATION = 0.46;
type Point = [number, number, number];
export interface AssistRescuePath {
  start: Point;
  end: Point;
}

const carrierPose: ComboPoseKey[] = [
  { at: 0, pose: { lift: 0, pitch: 0.2, twist: 0, lean: 0, leftArm: -0.65, rightArm: -0.7, leftElbow: -0.6, rightElbow: -0.6, leftLeg: -0.4, rightLeg: 0.22, leftKnee: 0.35, rightKnee: 0.48 } },
  { at: 0.4, pose: { lift: -0.07, pitch: 0.12, twist: -0.14, lean: 0.08, leftArm: -0.95, rightArm: -1.18, leftElbow: -1.1, rightElbow: -0.95, leftLeg: -0.2, rightLeg: 0.25, leftKnee: 0.38, rightKnee: 0.65 } },
  { at: 1, pose: { lift: 0, pitch: 0.18, twist: 0, lean: 0, leftArm: -0.5, rightArm: -0.5, leftElbow: -0.6, rightElbow: -0.6, leftLeg: 0.2, rightLeg: -0.5, leftKnee: 0.42, rightKnee: 0.3 } },
];
const carriedPose: ComboPoseKey[] = [
  { at: 0, pose: { lift: 0, pitch: -0.07, twist: 0, lean: 0, leftArm: -0.3, rightArm: -0.25, leftElbow: -0.42, rightElbow: -0.5, leftLeg: -0.34, rightLeg: -0.2, leftKnee: 0.47, rightKnee: 0.37 } },
  { at: 0.42, pose: { lift: 0, pitch: -0.22, twist: 0.16, lean: -1.27, leftArm: -0.7, rightArm: -0.9, leftElbow: -0.75, rightElbow: -0.95, leftLeg: -0.52, rightLeg: -0.38, leftKnee: 0.66, rightKnee: 0.58 } },
  { at: 1, pose: { lift: 0, pitch: 0.04, twist: 0, lean: 0, leftArm: -0.32, rightArm: -0.42, leftElbow: -0.45, rightElbow: -0.48, leftLeg: -0.23, rightLeg: 0.12, leftKnee: 0.32, rightKnee: 0.32 } },
];

function clampHorizontal(point: Vector3, radius: number) {
  const distance = Math.hypot(point.x, point.z);
  if (distance > radius) {
    point.x *= radius / distance;
    point.z *= radius / distance;
  }
  return point;
}

export function planAssistRescue(owner: Fighter, attacker: Fighter): AssistRescuePath {
  const radius = owner.arenaRadius - 1.2;
  const start = clampHorizontal(owner.position.clone(), radius);
  const away = start.clone().sub(attacker.position).setY(0);
  if (away.lengthSq() < 0.01) away.set(-Math.sin(owner.yaw), 0, -Math.cos(owner.yaw));
  away.normalize();
  const end = start.clone();
  const gap = start.clone().sub(attacker.position).setY(0);
  let best = -Infinity;
  for (const angle of [0, 0.65, -0.65, 1.2, -1.2, 1.57, -1.57]) {
    const direction = new Vector3(
      away.x * Math.cos(angle) - away.z * Math.sin(angle), 0,
      away.x * Math.sin(angle) + away.z * Math.cos(angle)
    );
    const destination = clampHorizontal(start.clone().addScaledVector(direction, 4), radius);
    const offset = destination.clone().sub(start);
    const separation = offset.dot(away);
    const travelSquared = offset.lengthSq();
    if (travelSquared <= 1e-8) continue;
    const closestPoint = MathUtils.clamp(-gap.dot(offset) / travelSquared, 0, 1);
    const closestGap = gap.clone().addScaledVector(offset, closestPoint).length();
    if (closestGap < Math.min(gap.length(), 1.4) - 0.015) continue;
    const score = offset.length() + separation * 0.35;
    if (score > best) {
      best = score;
      end.copy(destination);
    }
  }
  return { start: start.toArray(), end: end.toArray() };
}

export class AssistRescue {
  private elapsed = 0;
  private readonly start: Vector3;
  private readonly end: Vector3;
  private readonly direction: Vector3;
  private readonly side: Vector3;
  private readonly yaw: number;
  private readonly center = new Vector3();
  private readonly carrier = new Vector3();

  constructor(readonly slot: 0 | 1, path: AssistRescuePath) {
    this.start = new Vector3().fromArray(path.start);
    this.end = new Vector3().fromArray(path.end);
    this.direction = this.end.clone().sub(this.start).normalize();
    this.side = new Vector3(this.direction.z, 0, -this.direction.x);
    this.yaw = Math.atan2(this.direction.x, this.direction.z);
  }

  advance(dt: number, owner: Fighter, assist: Fighter, authoritative: boolean) {
    this.elapsed = Math.min(ASSIST_RESCUE_DURATION, this.elapsed + dt);
    const t = this.elapsed / ASSIST_RESCUE_DURATION;
    const pickup = MathUtils.smoothstep(t, 0.16, 0.40);
    const carry = MathUtils.smoothstep(t, 0.39, 0.93);
    const lowered = MathUtils.smoothstep(t, 0.84, 1);
    const hold = pickup * (1 - lowered);
    const center = this.center.copy(this.start).lerp(this.end, carry);
    const carrier = this.carrier.copy(center).addScaledVector(this.direction, 1.35 * (1 - pickup) - 0.34 * pickup);
    carrier.addScaledVector(this.side, 0.58 * (1 - pickup));
    carrier.y += 0.2 * (1 - pickup) + Math.sin(carry * Math.PI) * 0.35;
    clampHorizontal(carrier, owner.arenaRadius - 1.2);
    const carried = center.addScaledVector(this.side, 0.24 * hold);
    carried.y += 0.65 * hold + Math.sin(carry * Math.PI) * 0.35;
    clampHorizontal(carried, owner.arenaRadius - 1.2);
    if (authoritative) {
      owner.position.copy(carried);
      owner.onGround = carried.y <= 0.01;
      assist.position.copy(carrier);
    }
    owner.rig.root.position.copy(carried);
    assist.rig.root.position.copy(carrier);
    assist.rig.root.rotation.y = this.yaw;
    assist.rig.root.visible = true;
    animatePoseAt(assist.rig, carrierPose, t, dt);
    if (t >= 0.16) animatePoseAt(owner.rig, carriedPose, t, dt);
    assist.rig.updateImportedVisual?.(dt, assist.awakened);
    owner.rig.updateImportedVisual?.(dt, owner.awakened);
    return t >= 1;
  }
}

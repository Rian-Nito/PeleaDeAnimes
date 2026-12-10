import * as THREE from 'three';
import type { HitboxDefinition } from '../types';

export interface CollisionVolume {
  start: THREE.Vector3;
  end: THREE.Vector3;
  radius: number;
  lateralScale?: number;
  side?: THREE.Vector3;
  swept?: boolean;
}

let collisionObserver: ((volume: CollisionVolume) => void) | undefined;

export function observeCollisionTests(observer: (volume: CollisionVolume) => void, run: () => void) {
  const previous = collisionObserver;
  collisionObserver = observer;
  try { run(); } finally { collisionObserver = previous; }
}

export function createHurtbox(position: THREE.Vector3, scale: number): CollisionVolume {
  const radius = 0.58 * scale;
  const height = 2.45 * scale;
  return {
    start: position.clone().add(new THREE.Vector3(0, radius, 0)),
    end: position.clone().add(new THREE.Vector3(0, height - radius, 0)),
    radius,
  };
}

export function sphereHitboxIntersectsFighter(
  center: THREE.Vector3,
  radius: number,
  targetPosition: THREE.Vector3,
  targetScale: number
): boolean {
  const hurtbox = createHurtbox(targetPosition, targetScale);
  collisionObserver?.({ start: center, end: center, radius });
  const closestY = THREE.MathUtils.clamp(center.y, hurtbox.start.y, hurtbox.end.y);
  const dx = center.x - targetPosition.x;
  const dy = center.y - closestY;
  const dz = center.z - targetPosition.z;
  const combinedRadius = radius + hurtbox.radius;
  return dx * dx + dy * dy + dz * dz <= combinedRadius * combinedRadius;
}

export function segmentHitboxIntersectsFighter(
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  targetPosition: THREE.Vector3,
  targetScale: number,
  swept = false
): boolean {
  const hurtbox = createHurtbox(targetPosition, targetScale);
  collisionObserver?.({ start, end, radius, swept });
  const combinedRadius = radius + hurtbox.radius;
  return (
    segmentDistanceSquared(start, end, hurtbox.start, hurtbox.end) <=
    combinedRadius * combinedRadius
  );
}

function segmentDistanceSquared(
  p1: THREE.Vector3,
  q1: THREE.Vector3,
  p2: THREE.Vector3,
  q2: THREE.Vector3
): number {
  const d1 = q1.clone().sub(p1);
  const d2 = q2.clone().sub(p2);
  const r = p1.clone().sub(p2);
  const a = d1.dot(d1);
  const e = d2.dot(d2);
  const f = d2.dot(r);
  let s: number;
  let t: number;

  if (a <= Number.EPSILON && e <= Number.EPSILON) return r.lengthSq();
  if (a <= Number.EPSILON) {
    s = 0;
    t = THREE.MathUtils.clamp(f / e, 0, 1);
  } else {
    const c = d1.dot(r);
    if (e <= Number.EPSILON) {
      t = 0;
      s = THREE.MathUtils.clamp(-c / a, 0, 1);
    } else {
      const b = d1.dot(d2);
      const denominator = a * e - b * b;
      s = denominator !== 0 ? THREE.MathUtils.clamp((b * f - c * e) / denominator, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = THREE.MathUtils.clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = THREE.MathUtils.clamp((b - c) / a, 0, 1);
      }
    }
  }

  const closest = r.addScaledVector(d1, s).addScaledVector(d2, -t);
  return closest.lengthSq();
}

export function hitboxIntersectsFighter(
  hitbox: HitboxDefinition,
  attackerPosition: THREE.Vector3,
  attackerYaw: number,
  attackerScale: number,
  targetPosition: THREE.Vector3,
  targetScale: number
): boolean {
  const originY = hitbox.offsetY ?? 1.25 * attackerScale;

  if (hitbox.shape === 'sphere') {
    const center = attackerPosition.clone().add(new THREE.Vector3(0, originY, 0));
    return sphereHitboxIntersectsFighter(center, hitbox.radius, targetPosition, targetScale);
  }

  const forward = new THREE.Vector3(Math.sin(attackerYaw), 0, Math.cos(attackerYaw));
  const start = attackerPosition
    .clone()
    .add(new THREE.Vector3(0, originY, 0))
    .addScaledVector(forward, 0.6 * attackerScale);
  const end = attackerPosition
    .clone()
    .add(new THREE.Vector3(0, originY, 0))
    .addScaledVector(forward, hitbox.range);
  if (hitbox.lateralScale === undefined) {
    return segmentHitboxIntersectsFighter(start, end, hitbox.radius, targetPosition, targetScale);
  }

  // Test an elliptical cross-section by compressing only the target's side offset.
  const right = new THREE.Vector3(forward.z, 0, -forward.x);
  const lateral = (targetPosition.x - attackerPosition.x) * right.x +
    (targetPosition.z - attackerPosition.z) * right.z;
  const adjustedTarget = targetPosition.clone().addScaledVector(right, lateral * (1 / hitbox.lateralScale - 1));
  const hurtbox = createHurtbox(adjustedTarget, targetScale);
  const radius = hitbox.radius + hurtbox.radius;
  collisionObserver?.({ start, end, radius, side: right, lateralScale: hitbox.lateralScale });
  return segmentDistanceSquared(start, end, hurtbox.start, hurtbox.end) <= radius * radius;
}

/** Visual contact on the defender's capsule, after an authored hitbox resolves. */
export function meleeContactPoint(
  hitbox: HitboxDefinition,
  attacker: THREE.Vector3,
  yaw: number,
  attackerScale: number,
  defender: THREE.Vector3,
  defenderScale: number,
): THREE.Vector3 {
  const axis = attacker.clone();
  axis.y += hitbox.offsetY ?? 1.25 * attackerScale;
  if (hitbox.shape === 'capsule') {
    const forwardX = Math.sin(yaw);
    const forwardZ = Math.cos(yaw);
    const start = 0.6 * attackerScale;
    const projection = (defender.x - attacker.x) * forwardX + (defender.z - attacker.z) * forwardZ;
    const reach = THREE.MathUtils.clamp(projection, Math.min(start, hitbox.range), Math.max(start, hitbox.range));
    axis.x += forwardX * reach;
    axis.z += forwardZ * reach;
  }

  const hurtbox = createHurtbox(defender, defenderScale);
  const contact = defender.clone();
  contact.y = THREE.MathUtils.clamp(axis.y, hurtbox.start.y, hurtbox.end.y);
  const offset = axis.sub(contact).clampLength(0, hurtbox.radius);
  return contact.add(offset);
}

export function sweptHitboxIntersectsFighter(
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  targetPosition: THREE.Vector3,
  targetScale: number
): boolean {
  return segmentHitboxIntersectsFighter(start, end, radius, targetPosition, targetScale, true);
}

/** First intersection of a swept point with a sphere centered at zero. */
export function sweptSphereContact(start: THREE.Vector3, end: THREE.Vector3, radius: number): number | null {
  const gap = start.lengthSq() - radius * radius;
  if (gap <= 0) return 0;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dz = end.z - start.z;
  const travelSq = dx * dx + dy * dy + dz * dz;
  const projection = start.x * dx + start.y * dy + start.z * dz;
  const discriminant = projection * projection - travelSq * gap;
  if (travelSq === 0 || projection >= 0 || discriminant < 0) return null;
  const contact = (-projection - Math.sqrt(discriminant)) / travelSq;
  return contact >= 0 && contact <= 1 ? contact : null;
}

/** First contact of a moving sphere with the fighter's vertical capsule. */
export function sweptFighterContact(start: THREE.Vector3, end: THREE.Vector3, radius: number,
  targetPosition: THREE.Vector3, targetScale: number): number | null {
  const hurtbox = createHurtbox(targetPosition, targetScale);
  const combined = radius + hurtbox.radius;
  collisionObserver?.({ start, end, radius, swept: true });
  const contactWithCap = (center: THREE.Vector3) =>
    sweptSphereContact(start.clone().sub(center), end.clone().sub(center), combined);
  const lowerCap = contactWithCap(hurtbox.start);
  const upperCap = contactWithCap(hurtbox.end);
  const side = sweptSphereContact(start.clone().sub(targetPosition).setY(0),
    end.clone().sub(targetPosition).setY(0), combined);
  const height = side === null ? Infinity : THREE.MathUtils.lerp(start.y, end.y, side);
  const cylinder = side !== null && height >= hurtbox.start.y && height <= hurtbox.end.y ? side : Infinity;
  const first = Math.min(lowerCap ?? Infinity, upperCap ?? Infinity, cylinder);
  return Number.isFinite(first) ? first : null;
}

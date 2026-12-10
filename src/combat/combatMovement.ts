import type { Vector3 } from 'three';

const MIN_LOCK_DISTANCE = 0.65;

export class CharacterMoveHeading {
  private heading?: number;

  resolve(facing: number, moving: boolean): number {
    if (!moving) {
      this.reset();
      return facing;
    }
    return this.heading ??= facing;
  }

  reset() {
    this.heading = undefined;
  }
}

export function targetHeading(position: Vector3, target: Vector3, fallback: number): number {
  const x = target.x - position.x;
  const z = target.z - position.z;
  return Math.hypot(x, z) >= MIN_LOCK_DISTANCE ? Math.atan2(x, z) : fallback;
}

export function headingDelta(current: number, target: number): number {
  const delta = target - current;
  return Math.atan2(Math.sin(delta), Math.cos(delta));
}

export function advanceCameraHeading(current: number, target: number, dt: number): number {
  const angle = headingDelta(current, target);
  const maxTurn = 5.5 * dt;
  const step = angle * (1 - Math.exp(-18 * dt));
  return current + Math.max(-maxTurn, Math.min(maxTurn, step));
}

export function limitBodyApproach(
  position: Vector3,
  velocity: Vector3,
  opponent: Vector3,
  radius: number,
  height: number,
  dt: number
): void {
  const x = position.x - opponent.x;
  const z = position.z - opponent.z;
  const dx = velocity.x * dt;
  const dz = velocity.z * dt;
  const along = x * dx + z * dz;
  const travelSq = dx * dx + dz * dz;
  if (along >= 0 || travelSq === 0) return;

  const gap = x * x + z * z - radius * radius;
  const discriminant = along * along - travelSq * gap;
  if (discriminant < 0) return;
  const fraction = gap <= 0 ? 0 : (-along - Math.sqrt(discriminant)) / travelSq;
  if (fraction > 1 || Math.abs(position.y + velocity.y * dt * fraction - opponent.y) >= height) return;

  // Move to contact, then use the remainder of the tick to slide along the tangent.
  const contactX = x + dx * fraction;
  const contactZ = z + dz * fraction;
  const contactDistance = Math.hypot(contactX, contactZ);
  if (contactDistance < 0.000001) return;
  const nx = contactX / contactDistance;
  const nz = contactZ / contactDistance;
  const inward = Math.min(0, velocity.x * nx + velocity.z * nz);
  velocity.x -= inward * nx * (1 - fraction);
  velocity.z -= inward * nz * (1 - fraction);
}

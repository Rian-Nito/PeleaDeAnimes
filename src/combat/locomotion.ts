import type { Vector3 } from 'three';
import { MOVEMENT_TUNING } from './combatTuning';

const { locomotion: tuning } = MOVEMENT_TUNING;

export function locomotionBlend(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

export function steerLocomotion(
  velocity: Vector3,
  direction: Vector3,
  speed: number,
  grounded: boolean,
  dt: number
): boolean {
  const length = Math.hypot(direction.x, direction.z);
  const moving = length > tuning.inputDeadzone;
  if (!grounded && !moving) return false;

  const targetSpeed = grounded ? speed : speed * tuning.airSpeedMultiplier;
  const x = moving ? direction.x / length * targetSpeed : 0;
  const z = moving ? direction.z / length * targetSpeed : 0;
  const reversing = velocity.x * x + velocity.z * z < 0;
  let rate: number = tuning.groundAccelerationRate;
  if (!grounded) rate = tuning.airSteeringRate;
  else if (!moving) rate = tuning.groundBrakeRate;
  else if (reversing) rate = tuning.groundReversalRate;
  const blend = locomotionBlend(rate, dt);
  velocity.x += (x - velocity.x) * blend;
  velocity.z += (z - velocity.z) * blend;
  return moving;
}

export function turnLocomotion(yaw: number, target: number, dt: number): number {
  const difference = target - yaw;
  return yaw + Math.atan2(Math.sin(difference), Math.cos(difference)) * locomotionBlend(tuning.groundTurnRate, dt);
}

export interface GroundGait {
  amount: number;
  forwardStride: number;
  sideStride: number;
  forwardLean: number;
  sideLean: number;
  bounce: number;
}

export class LocomotionGait {
  private phase = 0;

  public sample(velocity: Vector3, yaw: number, baseSpeed: number, cadence: number, dt: number): GroundGait | undefined {
    const speed = Math.hypot(velocity.x, velocity.z);
    const amount = Math.min(1, speed / baseSpeed);
    if (amount < 0.035) return undefined;

    this.phase = (this.phase + speed / baseSpeed * cadence * dt) % (2 * Math.PI);
    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);
    const forward = (velocity.x * sinYaw + velocity.z * cosYaw) / speed;
    const side = (velocity.x * cosYaw - velocity.z * sinYaw) / speed;
    const stride = Math.sin(this.phase) * Math.sqrt(amount);
    return {
      amount,
      forwardStride: stride * forward,
      sideStride: stride * side,
      forwardLean: forward * amount,
      sideLean: side * amount,
      bounce: Math.abs(Math.cos(this.phase)) * amount,
    };
  }
}

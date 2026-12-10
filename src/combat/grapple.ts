import { MathUtils, Vector3 } from 'three';
import type { GrabDefinition } from '../types';
import type { Fighter } from './fighter';

export const GRAB_STARTUP = 15 / 60;
export const GRAB_ACTIVE = 8 / 60;
export const GRAB_WHIFF_RECOVERY = 37 / 60;
export const GRAB_THROW_DURATION = 45 / 60;
export const GRAB_RECOVERY = 18 / 60;
export const GRAB_DAMAGE = 108;
export const GRAB_RELEASE_POSE_DURATION = 3 / 60;

export function isGroundedGrabPair(attacker: Fighter, defender: Fighter): boolean {
  return attacker.state === 'grab' && attacker.grabPhase === 'throw' &&
    defender.state === 'captured' && defender.grabPhase === 'throw' &&
    !defender.grabIsSkillCapture && attacker.grabId === defender.grabId;
}

export function sampleGrabPath(
  motion: GrabDefinition['motion'], progress: number, origin: Vector3, heading: number,
  initialGap: number, arenaLimit: number
) {
  const nextIndex = motion.findIndex((key) => key.at >= progress);
  const next = motion[nextIndex] ?? motion[motion.length - 1];
  const previous = motion[Math.max(0, nextIndex - 1)] ?? next;
  const t = previous === next || nextIndex < 0 ? 1 : MathUtils.smoothstep(progress, previous.at, next.at);
  const forward = MathUtils.lerp(previous.forward, next.forward, t);
  const side = MathUtils.lerp(previous.side, next.side, t);
  const gap = MathUtils.lerp(initialGap, MathUtils.lerp(previous.gap, next.gap, t),
    MathUtils.smoothstep(progress, 0, 0.2));
  const yaw = heading + MathUtils.lerp(previous.turn, next.turn, t);
  const attacker = new Vector3(
    origin.x + Math.sin(heading) * forward - Math.cos(heading) * side, 0,
    origin.z + Math.cos(heading) * forward + Math.sin(heading) * side
  );
  const defender = new Vector3(attacker.x + Math.sin(yaw) * gap, 0, attacker.z + Math.cos(yaw) * gap);
  const center = attacker.clone().lerp(defender, 0.5);
  const radius = Math.max(0, arenaLimit - gap * 0.5);
  if (center.lengthSq() > radius * radius) {
    const correction = center.clone().setLength(radius).sub(center);
    attacker.add(correction);
    defender.add(correction);
  }
  return { attacker, defender, yaw };
}

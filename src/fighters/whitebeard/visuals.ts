import { SpringBone } from '../../rendering/techArt';
import { WhitebeardAwakeningHandle } from './awakening';

export function updateWhitebeardVisuals(
  springs: SpringBone[],
  awakening: WhitebeardAwakeningHandle,
  dt: number,
  elapsed: number,
  awakened: boolean
): void {
  for (const s of springs) {
    s.update(dt, elapsed, awakened ? 1.0 : 0.25);
  }
  awakening.updateAwakeningVisuals(dt, elapsed, awakened);
}
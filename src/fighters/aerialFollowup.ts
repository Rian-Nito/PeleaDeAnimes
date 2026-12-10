import type { ComboCancelWindow, ComboRoute, ComboRouteData, ComboStepData } from '../types';

export function confirmedLauncherDash(afterEvent: string, afterStartup = 0.13, duration = 0.18): ComboCancelWindow {
  return { afterEvent, afterStartup, duration, toDash: true, requiresHit: true,
    afterConfirmedEvent: true, dashRequiresAirborneTarget: true };
}

export function createAerialFollowup(
  routes: Record<ComboRoute, ComboRouteData>, finisherName: string,
  entry: { totalMultiplier: number; hitstunMultiplier: number; cancelDuration: number } = {
    totalMultiplier: 1.10, hitstunMultiplier: 1.25, cancelDuration: 0.16,
  },
): readonly [ComboStepData, ComboStepData] {
  const strike = routes.neutral.steps[0];
  const slam = routes.down.steps[3];
  const attack = (base: ComboStepData, id: string, finish: boolean): ComboStepData => {
    const impact = base.hits?.[0];
    return {
      startupMultiplier: finish ? 0.9 : 0.92,
      totalMultiplier: finish ? 1 : entry.totalMultiplier,
      hitstunMultiplier: finish ? 1 : entry.hitstunMultiplier,
      guardDamageMultiplier: finish ? 1.05 : 0.9,
      hitboxRadius: finish ? 1.24 : 1.12,
      knockbackX: finish ? 4 : 2.2,
      knockbackY: finish ? -29 : 1,
      whiffRecovery: finish ? 0.19 : 0.12,
      blockRecovery: finish ? 0.30 : 0.22,
      blockPushback: finish ? 9 : 8,
      finisherName: finish ? finisherName : undefined,
      bufferTime: finish ? undefined : 0.28,
      cancelWindow: finish ? undefined : {
        afterEvent: id, afterStartup: 0.035, duration: entry.cancelDuration, toM1: true, requiresHit: true, m1RequiresHit: true,
      },
      hits: [{
        id, at: 0, weight: 1, swingScale: impact?.swingScale, impactEffect: impact?.impactEffect,
        hitstop: finish ? 0.10 : 0.05,
        hitbox: { shape: 'capsule', range: finish ? 3.35 : 3.2, radius: finish ? 1.24 : 1.12, offsetY: 1.14 },
      }],
      motion: [{ at: 0.31, forward: 0.63, side: 0, ease: 'smooth' }, { at: 0.62, forward: 0.82, side: 0 }],
      poseKeys: base.poseKeys,
    };
  };
  return [attack(strike, 'airStrike', false), attack(slam, 'airSlam', true)];
}

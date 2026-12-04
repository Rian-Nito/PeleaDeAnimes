import type { ChargeTier, SkillCharge } from '../../types';

const TIME_EPSILON = 1e-8;

export function selectChargeTier(charge: SkillCharge, elapsed: number, insight: boolean): ChargeTier | undefined {
  if (elapsed + TIME_EPSILON < charge.minimum) return undefined;
  const margin = insight ? charge.insightMargin : 0;
  if (elapsed + TIME_EPSILON < charge.perfectFrom - margin) return 'quick';
  return elapsed <= charge.perfectThrough + margin + TIME_EPSILON ? 'perfect' : 'full';
}

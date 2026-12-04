import type { FighterConfig } from '../../types';

type SealConfig = NonNullable<FighterConfig['cursedSeal']>;

export class HebiAwakening {
  public wingDashSpent = false;
  public glideRemaining: number;
  public gliding = false;
  public insightLock = 0;
  public rebirthUsed = false;
  public groundedReady = true;

  constructor(public readonly config: SealConfig) {
    this.glideRemaining = config.glideDuration;
  }

  public intensity(storm: number) {
    return Math.max(0, Math.min(1, (storm - this.config.threshold) / (100 - this.config.threshold)));
  }

  public resetForm() {
    this.insightLock = 0;
    this.rebirthUsed = false;
    this.gliding = false;
  }

  public land() {
    this.wingDashSpent = false;
    this.glideRemaining = this.config.glideDuration;
    this.gliding = false;
    this.groundedReady = true;
  }
}

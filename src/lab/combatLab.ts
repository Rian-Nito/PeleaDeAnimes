export type LabCounter = 'm1' | 'skill1' | 'skill2' | 'skill3' | 'skill4' | 'grab';
export type LabWakeup = 'normal' | 'left' | 'right' | 'back' | 'random';
export type LabCharges = 0 | 1 | 2 | 'infinite';
export type LabStorm = 'normal' | 'infinite' | 0 | 25 | 50 | 75 | 100;
export type LabHealth = 'normal' | 'regen' | 'infinite';

export class CombatLab {
  charges: LabCharges = 2;
  storm: LabStorm = 'infinite';
  health: LabHealth = 'regen';
  initialHealth = 100;
  infiniteGuard = false;
  initialGuard = 100;
  wakeup: LabWakeup = 'normal';
  counterAfterBlock = false;
  response: LabCounter = 'm1';
  guardWindow = 0;
  pendingBlockResponse = false;

  resetReaction() {
    this.guardWindow = 0;
    this.pendingBlockResponse = false;
  }

  observeContact(blocked: boolean) {
    if (blocked && this.counterAfterBlock) this.pendingBlockResponse = true;
    if (!blocked || this.guardWindow > 0) this.guardWindow = 1.3;
  }

  advance(dt: number, exchangeActive: boolean) {
    if (!exchangeActive) this.guardWindow = Math.max(0, this.guardWindow - dt);
  }
}

export interface LabScenario {
  dummy: import('../types').TrainingDummyMode;
  distance: number;
  location: 'center' | 'wall';
  targetState: 'ground' | 'air' | 'down';
  wakeup: LabWakeup;
  response: LabCounter;
  counterAfterBlock: boolean;
  charges: LabCharges;
  storm: LabStorm;
  health: LabHealth;
  zeroCd: boolean;
}

const freeLab: LabScenario = {
  dummy: 'stand', distance: 10, location: 'center', targetState: 'ground',
  wakeup: 'normal', response: 'm1', counterAfterBlock: false, charges: 2,
  storm: 'infinite', health: 'regen', zeroCd: false,
};

export const LAB_SCENARIOS = {
  free: freeLab,
  combo: { ...freeLab, distance: 4, dummy: 'block_after_hit', zeroCd: true, health: 'infinite' },
  defense: { ...freeLab, distance: 4, dummy: 'attack' },
  movement: { ...freeLab, distance: 22.627, dummy: 'backdash', targetState: 'air' },
  wakeup: { ...freeLab, distance: 4, location: 'wall', targetState: 'down', wakeup: 'random' },
  punish: { ...freeLab, distance: 4, dummy: 'block', counterAfterBlock: true },
  resources: { ...freeLab, distance: 4, dummy: 'block_after_hit', storm: 25, charges: 1 },
  assist: { ...freeLab, dummy: 'attack', storm: 'normal', charges: 2 },
} satisfies Record<string, LabScenario>;

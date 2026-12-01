import { FighterLoadout, GearSlot } from '../../types';
import { GearSlotRegistry } from './GearSlotRegistry';

const ALL_SLOTS: GearSlot[] = ['head', 'torso', 'weapon'];

/**
 * Manages equipment visibility and loadout application using semantic GearSlotRegistry
 * references instead of traversing the entire Three.js hierarchy.
 */
export class AppearanceManager {
  constructor(private readonly registry: GearSlotRegistry) {}

  public applyLoadout(loadout?: FighterLoadout): void {
    for (const slot of ALL_SLOTS) {
      const hasCustom = Boolean(loadout?.[slot]);
      this.registry.setSlotVisible(slot, !hasCustom);
    }
  }
}

import * as THREE from 'three';
import { GearSlot } from '../../types';

/**
 * Stores semantic references to character gear slots registered during model construction,
 * avoiding repeated full-tree traversals when swapping equipment or loadouts.
 */
export class GearSlotRegistry {
  private readonly slots = new Map<GearSlot, THREE.Object3D[]>();

  public register(slot: GearSlot, ...objects: THREE.Object3D[]): this {
    const list = this.slots.get(slot) ?? [];
    for (const obj of objects) {
      if (!list.includes(obj)) list.push(obj);
    }
    this.slots.set(slot, list);
    return this;
  }

  public get(slot: GearSlot): readonly THREE.Object3D[] {
    return this.slots.get(slot) ?? [];
  }

  public setSlotVisible(slot: GearSlot, visible: boolean): void {
    for (const obj of this.get(slot)) {
      obj.visible = visible;
    }
  }
}

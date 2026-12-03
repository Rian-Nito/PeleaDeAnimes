import type { GearSlot } from '../types';

export type PaletteChannel =
  | 'skin.base' | 'hair.primary' | 'hair.secondary' | 'eyes.iris' | 'eyes.sclera' | 'eyes.pupil'
  | 'face.brows' | 'face.marks' | 'facialHair.primary' | 'headAccessory.primary' | 'headAccessory.details'
  | 'blindfold.fabric' | 'blindfold.details' | 'glasses.frame' | 'glasses.lens' | 'hat.primary' | 'hat.details'
  | 'mask.primary' | 'mask.details' | 'upperBody.primary' | 'upperBody.secondary' | 'upperBody.details'
  | 'collar.primary' | 'sleeves.primary' | 'armor.primary' | 'armor.details'
  | 'lowerBody.primary' | 'lowerBody.details' | 'belt.primary' | 'footwear.primary' | 'footwear.details'
  | 'gloves.primary' | 'gloves.details' | 'weapon.blade' | 'weapon.handle' | 'weapon.details'
  | 'equipment.primary' | 'equipment.details' | 'accessory.primary' | 'accessory.details'
  | 'mount.primary' | 'mount.details' | 'mount.coat' | 'mount.hooves' | 'power.decorative'
  | 'awakening.trim' | 'awakening.weapon' | 'awakening.mount';

export interface PaletteTint {
  color?: number;
  emissive?: number;
  metalness?: number;
  roughness?: number;
}

export type PaletteChannels = Partial<Record<PaletteChannel, number | PaletteTint>>;

export const SLOT_CHANNELS: Record<GearSlot, readonly [PaletteChannel, PaletteChannel]> = {
  hair: ['hair.primary', 'hair.secondary'],
  head: ['headAccessory.primary', 'headAccessory.details'],
  torso: ['upperBody.primary', 'upperBody.details'],
  body: ['lowerBody.primary', 'lowerBody.details'],
  weapon: ['equipment.primary', 'equipment.details'],
  steelBall: ['equipment.primary', 'equipment.details'],
  power: ['power.decorative', 'power.decorative'],
  powerStyle: ['power.decorative', 'power.decorative'],
  mount: ['mount.primary', 'mount.details'],
  palette: ['accessory.primary', 'accessory.details'],
};

export function readTint(channels: PaletteChannels, channel: PaletteChannel | undefined): PaletteTint | undefined {
  const value = channel && channels[channel];
  return typeof value === 'number' ? { color: value } : value || undefined;
}

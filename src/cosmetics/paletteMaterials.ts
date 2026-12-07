import * as THREE from 'three';
import { createFaceDecalTexture } from '../rendering/textures';
import type { GearSlot } from '../types';
import type { FighterRig } from '../fighters/models';
import { readTint, SLOT_CHANNELS, type PaletteChannel, type PaletteChannels, type PaletteTint } from './paletteChannels';

type ColorMaterial = THREE.Material & {
  color: THREE.Color;
  emissive?: THREE.Color;
  metalness?: number;
  roughness?: number;
  map?: THREE.Texture | null;
};

const copies = new WeakMap<THREE.Mesh, {
  source: ColorMaterial;
  copy: ColorMaterial;
  decalKey?: string;
}>();

export function paletteOriginalMaterial(mesh: THREE.Mesh) {
  return copies.get(mesh)?.source;
}

export function getPaletteChannel(mesh: THREE.Mesh, slot: GearSlot | null): PaletteChannel | undefined {
  if (mesh.userData.paletteChannel) return mesh.userData.paletteChannel as PaletteChannel;
  if (mesh.userData.isSkin) return 'skin.base';
  return slot ? SLOT_CHANNELS[slot][mesh.userData.isSecondary ? 1 : 0] : undefined;
}

export function inheritsFormColor(mesh: THREE.Mesh, rig: FighterRig) {
  for (let obj: THREE.Object3D | null = mesh; obj; obj = obj.parent) {
    if (obj.userData.keepFormColor || obj === rig.sixEyes) return true;
    if (obj === rig.auraGroup && mesh.userData.paletteChannel !== 'power.decorative') return true;
  }
  return false;
}

export function applyPaletteMesh(mesh: THREE.Mesh, tint: PaletteTint, palette: PaletteChannels) {
  let entry = copies.get(mesh);
  const source = (entry?.source ?? mesh.material) as ColorMaterial;
  if (!source?.color || source.side === THREE.BackSide) return;
  const face = mesh.userData.faceDecal;
  const brows = face ? readTint(palette, 'face.brows')?.color : undefined;
  const marks = face ? readTint(palette, 'face.marks')?.color : undefined;
  const decalKey = brows !== undefined || marks !== undefined ? `${brows}/${marks}` : undefined;
  const needsStyle = face ? decalKey !== undefined
    : tint.color !== undefined || tint.emissive !== undefined || tint.roughness !== undefined || tint.metalness !== undefined;

  if (!needsStyle) {
    if (entry) {
      if (entry.copy.map !== source.map) entry.copy.map?.dispose();
      entry.copy.dispose();
      mesh.material = source;
      copies.delete(mesh);
    }
    return;
  }
  if (!entry) {
    const copy = source.clone();
    delete copy.userData.__sharedAsset;
    entry = { source, copy };
    copies.set(mesh, entry);
    mesh.material = copy;
  }
  const { copy } = entry;
  if (face) {
    if (entry.decalKey !== decalKey) {
      if (copy.map !== source.map) copy.map?.dispose();
      copy.map = createFaceDecalTexture(face, { brows, marks });
      entry.decalKey = decalKey;
    }
    return;
  }
  if (tint.color === undefined) copy.color.copy(source.color);
  else copy.color.setHex(tint.color);
  if (copy.emissive && source.emissive) {
    if (tint.emissive === undefined) copy.emissive.copy(source.emissive);
    else copy.emissive.setHex(tint.emissive);
  }
  if (typeof source.metalness === 'number') copy.metalness = tint.metalness ?? source.metalness;
  if (typeof source.roughness === 'number') copy.roughness = tint.roughness ?? source.roughness;
}

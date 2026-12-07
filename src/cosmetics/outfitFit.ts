import type { Object3D } from 'three';
import type { ExpansionAppearance } from './expansionCatalog';
import type { FighterRig } from '../fighters/models';

const faceFit: Partial<Record<FighterRig['fighterId'], { eyes: number; front: number; brim: number }>> = {
  gojo: { eyes: .024, front: .273, brim: .39 },
  itadori: { eyes: .024, front: .281, brim: .335 },
  whitebeard: { eyes: .024, front: .333, brim: .305 },
  gyro: { eyes: .274, front: .248, brim: .438 },
  simon: { eyes: .024, front: .280, brim: .343 },
};

export function faceOutfitFit(rig: FighterRig) {
  return faceFit[rig.fighterId] ?? { eyes: .024, front: .272, brim: .31 };
}

export function fitOutfitSocket(rig: FighterRig, parent: Object3D, root: Object3D, kind: ExpansionAppearance['kind']) {
  if (rig.fighterId !== 'whitebeard') return;
  if (parent === rig.body && kind === 'coat') root.scale.set(1.60, 1, 1.49);
  else if (parent === rig.leftArm || parent === rig.rightArm) root.scale.set(1.45, 1.11, 1.45);
  else if (parent === rig.head) root.scale.set(1.09, 1, 1.02);
  else if (kind === 'legs') root.scale.set(1.24, 1, 1.19);
}

/** Ground plane in local shin space on the neutral rig. */
export function footwearFloor(rig: FighterRig, shin = rig.leftShin) {
  const hip = shin === rig.leftShin ? rig.leftLeg : rig.rightLeg;
  return -hip.position.y - shin.position.y;
}

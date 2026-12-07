import * as THREE from 'three';
import { addNormalOutline, mergeParts } from '../rendering/techArt';
import { FighterRig } from '../fighters/models';
import { buildFighterArcadeHair } from '../fighters/shared/arcadeHair';
import { MULTIVERSE_MESHES } from './multiverseMeshes';
import { REWORK_MESHES } from './legacyMeshes';
import { EXPANSION_MESHES, mountSteelBall } from './expansionMeshes';
import { ARMILLARY_BALL_ID } from '../fighters/gyro/steelBallVisual';
import type { AwakeningAttachment } from './awakeningAppearance';
import { chamferedBlock, chamferedProfile } from '../fighters/shared/chamferedProfile';

export interface MountedGearHandle {
  /** Objetos raiz adicionados ao rig para remoção/dispose automático ao desequipar */
  roots: THREE.Object3D[];
  replaced?: THREE.Object3D[];
  awakening?: AwakeningAttachment;
  keepsBlindfold?: boolean;
  onRemove?: () => void;
  /** Callback opcional por frame (ex: girar hélice, pulsar aura) */
  onUpdate?: (dt: number, elapsed: number) => void;
}

export type GearMeshFactory = (rig: FighterRig) => MountedGearHandle;

function flatMat(color: number, emissive = 0x000000, emissiveIntensity = 0) {
  return new THREE.MeshPhongMaterial({
    color,
    emissive,
    emissiveIntensity,
    flatShading: true,
    shininess: 8,
  });
}

export const GEAR_MESH_FACTORIES: Record<string, GearMeshFactory> = {
  ...MULTIVERSE_MESHES,
  ...REWORK_MESHES,
  ...EXPANSION_MESHES,
  [ARMILLARY_BALL_ID]: rig => mountSteelBall(rig, ARMILLARY_BALL_ID),
  // Cabeça Magalhães: cabelo escuro + óculos + cavanhaque
  wb_magal_head: (rig) => {
    const group = new THREE.Group();
    group.userData.gearSlot = 'head';

    const hairParts: Parameters<typeof mergeParts>[0] = rig.legacyVisual ? [
      { geo: new THREE.SphereGeometry(0.328, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), pos: [0, 0.08, -0.02] },
      { geo: new THREE.DodecahedronGeometry(0.16, 0), pos: [-0.14, 0.24, 0.14] },
      { geo: new THREE.DodecahedronGeometry(0.17, 0), pos: [0.02, 0.27, 0.16] },
      { geo: new THREE.DodecahedronGeometry(0.15, 0), pos: [0.16, 0.22, 0.13] },
      { geo: new THREE.DodecahedronGeometry(0.18, 0), pos: [0, 0.28, -0.06] },
    ] : [];
    const hairMesh = new THREE.Mesh(rig.legacyVisual ? mergeParts(hairParts) : buildFighterArcadeHair('magalhaes'), flatMat(rig.legacyVisual ? 0x1c1917 : 0x2f2927));
    hairMesh.userData.paletteChannel = 'hair.primary';
    hairMesh.castShadow = true;

    const glassesGeo = mergeParts([
      { geo: new THREE.TorusGeometry(0.075, 0.011, 6, 12), pos: [-0.105, 0.015, 0.305] },
      { geo: new THREE.TorusGeometry(0.075, 0.011, 6, 12), pos: [0.105, 0.015, 0.305] },
      { geo: new THREE.BoxGeometry(0.07, 0.014, 0.014), pos: [0, 0.025, 0.305] },
      { geo: new THREE.BoxGeometry(0.012, 0.014, 0.24), pos: [-0.185, 0.02, 0.19] },
      { geo: new THREE.BoxGeometry(0.012, 0.014, 0.24), pos: [0.185, 0.02, 0.19] },
    ]);
    const glassesMesh = new THREE.Mesh(glassesGeo, flatMat(0x09090b));
    glassesMesh.userData.paletteChannel = 'glasses.frame';
    glassesMesh.userData.isSecondary = true;

    const goateeGeo = mergeParts([
      { geo: chamferedBlock(.16, .028, .04), pos: [0, -.085, .285] },
      { geo: chamferedBlock(.13, .075, .05), pos: [0, -.21, .245] },
    ]);
    const goateeMesh = new THREE.Mesh(goateeGeo, flatMat(0x271c19));
    goateeMesh.userData.paletteChannel = 'facialHair.primary';
    goateeMesh.userData.isSecondary = true;

    group.add(rig.legacyVisual ? addNormalOutline(hairMesh, 0.016) : hairMesh, glassesMesh, goateeMesh);
    rig.head.add(group);
    return { roots: [group] };
  },

  // Torso Magalhães: camiseta oversized + mangas curtas nos braços
  wb_magal_torso: (rig) => {
    const shirtMat = flatMat(0xe4e4e7, 0x334155, 0.05);
    const torsoGroup = new THREE.Group();
    torsoGroup.userData.gearSlot = 'torso';

    const pts = [
      new THREE.Vector2(0.0, 1.05),
      new THREE.Vector2(0.45, 1.05),
      new THREE.Vector2(rig.legacyVisual ? 0.44 : 0.49, 1.38),
      new THREE.Vector2(0.64, 1.98),
      new THREE.Vector2(0.6, 2.16),
      new THREE.Vector2(0.25, 2.22),
      new THREE.Vector2(0.0, 2.22),
    ];
    const torsoGeo = rig.legacyVisual ? new THREE.LatheGeometry(pts, 12).scale(1.1, 1, .66) : chamferedProfile([
      [1.04, .506, .312, .112], [1.12, .534, .338, .119],
      [1.44, .571, .346, .112, -.013], [1.97, .747, .418, .131, -.015],
      [2.13, .677, .363, .125, -.016], [2.255, .267, .203, .075, -.022],
    ]);
    const torsoMesh = new THREE.Mesh(torsoGeo, shirtMat);
    torsoMesh.userData.paletteChannel = 'upperBody.primary';
    torsoMesh.castShadow = true;
    torsoGroup.add(rig.legacyVisual ? addNormalOutline(torsoMesh, 0.02) : torsoMesh);
    rig.body.add(torsoGroup);

    const roots: THREE.Object3D[] = [torsoGroup];
    for (const arm of [rig.leftArm, rig.rightArm]) {
      const sleeveGeo = rig.legacyVisual ? new THREE.CylinderGeometry(.228, .21, .44, 12) : chamferedProfile([
        [-.206, .211, .193, .060], [-.171, .239, .223, .065],
        [-.046, .279, .244, .069], [.157, .248, .237, .065],
        [.282, .215, .201, .062], [.355, .155, .149, .054],
      ]);
      const sleeve = new THREE.Mesh(sleeveGeo, shirtMat);
      if (rig.legacyVisual) addNormalOutline(sleeve, 0.018);
      sleeve.position.y = -0.2;
      sleeve.userData.gearSlot = 'torso';
      sleeve.userData.paletteChannel = 'sleeves.primary';
      arm.add(sleeve);
      roots.push(sleeve);
    }

    return { roots };
  },

  // Arma Magalhães: Barra Olímpica de Supino
  wb_magal_weapon: (rig) => {
    const pivot = rig.weapon!;
    const replaced = [...pivot.children];
    const barbell = new THREE.Group();
    barbell.userData.gearSlot = 'weapon';

    const barMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 2.65, 10),
      flatMat(0xd1d5db, 0x64748b, 0.25)
    );
    barMesh.position.y = 0.55;
    barMesh.userData.paletteChannel = 'weapon.handle';

    const platesGeo = mergeParts([
      { geo: new THREE.CylinderGeometry(0.32, 0.32, 0.09, 14), pos: [0, 1.62, 0] },
      { geo: new THREE.CylinderGeometry(0.28, 0.28, 0.08, 14), pos: [0, 1.74, 0] },
      { geo: new THREE.CylinderGeometry(0.32, 0.32, 0.09, 14), pos: [0, -0.52, 0] },
      { geo: new THREE.CylinderGeometry(0.28, 0.28, 0.08, 14), pos: [0, -0.64, 0] },
    ]);
    const platesMesh = new THREE.Mesh(platesGeo, flatMat(0x1f2937));
    platesMesh.userData.isSecondary = true;
    platesMesh.userData.paletteChannel = 'weapon.details';

    barbell.add(addNormalOutline(barMesh, 0.014), addNormalOutline(platesMesh, 0.018));
    pivot.add(barbell);

    return { roots: [barbell], replaced };
  },
};

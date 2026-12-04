import * as THREE from 'three';
import { GearSlot } from '../../types';
import { SpringBone } from '../../techArt';
import { disposeObject3D } from '../../vfxShaders';
import { CharacterContext, CharacterModel, ModelProvider } from '../core';
import {
  addNormalOutline,
  buildAnimeHead,
  buildArticulatedLimb,
  mergeParts,
  tagPart,
  toonMat,
} from '../shared';
import { blockyBoot, blockyGrip, blockySegments } from '../shared/blockyLimbs';
import { chamferedProfile } from '../shared/chamferedProfile';
import { createWhitebeardAwakening, WhitebeardAwakeningHandle } from './awakening';
import { updateWhitebeardVisuals } from './visuals';

export interface WhitebeardRigAssembly {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  leftForearm: THREE.Group;
  rightArm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  leftShin: THREE.Group;
  rightLeg: THREE.Group;
  rightShin: THREE.Group;
  weapon: THREE.Object3D;
  awakening: WhitebeardAwakeningHandle;
  springs: SpringBone[];
}

function crescentMustache() {
  const outline = new THREE.Shape([
    new THREE.Vector2(-.485, .084), new THREE.Vector2(-.305, -.013), new THREE.Vector2(-.125, -.055),
    new THREE.Vector2(0, -.063), new THREE.Vector2(.125, -.055), new THREE.Vector2(.305, -.013),
    new THREE.Vector2(.485, .084), new THREE.Vector2(.360, -.041), new THREE.Vector2(.234, -.112),
    new THREE.Vector2(.108, -.146), new THREE.Vector2(-.108, -.146), new THREE.Vector2(-.234, -.112),
    new THREE.Vector2(-.360, -.041),
  ]);
  const geometry = new THREE.ExtrudeGeometry(outline, { depth: .036, bevelSize: .014, bevelThickness: .013, bevelSegments: 1 });
  const points = geometry.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const side = Math.abs(points.getX(i)) / .485;
    points.setZ(i, points.getZ(i) + .29 - .119 * side * side);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function bisentoBlade() {
  const blade = new THREE.Shape([
    new THREE.Vector2(-.046, 1.55), new THREE.Vector2(-.153, 1.83), new THREE.Vector2(-.157, 2.05),
    new THREE.Vector2(-.055, 2.27), new THREE.Vector2(.244, 2.54), new THREE.Vector2(.153, 2.27),
    new THREE.Vector2(.082, 2.05), new THREE.Vector2(.096, 1.83), new THREE.Vector2(.047, 1.55),
  ]);
  return new THREE.ExtrudeGeometry(blade, { depth: .030, bevelSize: .018, bevelThickness: .013, bevelSegments: 1 })
    .translate(0, 0, -.015).rotateY(Math.PI / 2);
}

export function buildWhitebeardRig(scale = 1.0, legacyVisual = false): WhitebeardRigAssembly {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const springs: SpringBone[] = [];
  const blocky = !legacyVisual;

  const skinMat = legacyVisual
    ? toonMat(0xeab692)
    : new THREE.MeshStandardMaterial({ color: 0xdca781, roughness: 0.92 });
  const coatMat = toonMat(0xf8fafc, 0x334155, 0.06, THREE.DoubleSide);
  const goldMat = toonMat(0xf59e0b, 0x92400e, 0.25);
  const pantsMat = toonMat(legacyVisual ? 0x1f2937 : 0x344058);
  const bandanaMat = toonMat(0x0b0f1a);
  const mustacheMat = toonMat(0xffffff, 0xe2e8f0, 0.2);
  const sashMat = toonMat(0xb91c1c, 0x450a0a, 0.14);
  const leatherBoot = toonMat(0x451a03);

  // --- 1. TORSO BASE ---
  const defaultTorsoGroup = new THREE.Group();
  defaultTorsoGroup.name = 'whitebeard-base-torso';
  tagPart(defaultTorsoGroup, 'torso', { isDefaultMesh: true });

  const torsoPts = [
    new THREE.Vector2(0.0, 1.05),
    new THREE.Vector2(0.46, 1.05),
    new THREE.Vector2(0.45, 1.38),
    new THREE.Vector2(0.68, 1.98),
    new THREE.Vector2(0.64, 2.2),
    new THREE.Vector2(0.26, 2.26),
    new THREE.Vector2(0.0, 2.26),
  ];
  const torsoLathe = blocky ? chamferedProfile([
    [1.05, .464, .286, .120, -.013], [1.35, .513, .296, .115, -.011],
    [1.60, .597, .342, .135, .008], [1.89, .762, .461, .153, -.005],
    [2.055, .777, .410, .143, -.014], [2.19, .657, .332, .133, -.035],
    [2.26, .283, .204, .085, -.030],
  ]) : new THREE.LatheGeometry(torsoPts, 16).scale(1.12, 1, .65);
  const torsoMerged = legacyVisual ? mergeParts([
    { geo: torsoLathe },
    { geo: new THREE.SphereGeometry(0.3, 12, 10), pos: [-0.26, 1.88, 0.24], scale: [1.05, 0.72, 0.62] },
    { geo: new THREE.SphereGeometry(0.3, 12, 10), pos: [0.26, 1.88, 0.24], scale: [1.05, 0.72, 0.62] },
  ]) : torsoLathe;
  const torsoMesh = new THREE.Mesh(torsoMerged, skinMat);
  torsoMesh.castShadow = true;
  tagPart(torsoMesh, 'torso', { isSkin: true });
  defaultTorsoGroup.add(legacyVisual ? addNormalOutline(torsoMesh, 0.022) : torsoMesh);

  const scar = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.62, 4, 6), toonMat(0x991b1b));
  scar.position.set(0.04, 1.78, legacyVisual ? 0.42 : 0.467);
  scar.rotation.z = -0.55;
  tagPart(scar, 'torso', { isSkin: true, paletteChannel: 'face.marks' });
  defaultTorsoGroup.add(scar);

  const sashGeo = blocky ? chamferedProfile([
    [-.14, .522, .327, .098], [-.11, .558, .344, .104], [.102, .533, .337, .099], [.14, .518, .326, .102],
  ]) : new THREE.CylinderGeometry(.49, .52, .28, 16).scale(1.1, 1, .68);
  const sash = new THREE.Mesh(sashGeo, sashMat);
  sash.position.y = 1.06;
  tagPart(sash, 'torso', { isSecondary: true });
  defaultTorsoGroup.add(addNormalOutline(sash, 0.02));

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.12), goldMat);
  buckle.position.set(0, 1.06, 0.36);
  tagPart(buckle, 'torso', { isSecondary: true });
  defaultTorsoGroup.add(buckle);

  const coatPivot = new THREE.Group();
  coatPivot.position.set(0, 2.22, -0.18);
  const coatParts: Parameters<typeof mergeParts>[0] = [
    {
      geo: new THREE.CylinderGeometry(0.68, legacyVisual ? 1.02 : 0.9, 1.78, blocky ? 8 : 16, legacyVisual ? 1 : 4, true, Math.PI * 0.62, Math.PI * 0.76),
      pos: [0, -0.9, 0.14],
    },
    { geo: new THREE.CylinderGeometry(0.14, 0.19, 0.85, 10), pos: [-0.74, -0.44, -0.14], rot: [0.16, 0, -0.22] },
    { geo: new THREE.CylinderGeometry(0.14, 0.19, 0.85, 10), pos: [0.74, -0.44, -0.14], rot: [0.16, 0, 0.22] },
  ];
  const coatMesh = new THREE.Mesh(mergeParts(coatParts), coatMat);
  if (!legacyVisual) {
    const positions = coatMesh.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      const y = positions.getY(i);
      const z = positions.getZ(i);
      positions.setZ(i, z + Math.sin(x * 16) * Math.max(0, -y - 0.35) * 0.045);
    }
    coatMesh.geometry.computeVertexNormals();
  }
  coatMesh.castShadow = true;
  tagPart(coatMesh, 'torso');
  coatPivot.add(addNormalOutline(coatMesh, 0.022));
  defaultTorsoGroup.add(coatPivot);
  springs.push(
    new SpringBone(coatPivot, {
      axis: 'x',
      restAngle: 0.08,
      stiffness: 55,
      damping: 8,
      minAngle: -0.1,
      maxAngle: 0.65,
    })
  );

  const epGeo = mergeParts([
    { geo: new THREE.CylinderGeometry(0.22, 0.25, 0.14, 12), pos: [-0.72, 2.24, -0.04] },
    { geo: new THREE.CylinderGeometry(0.22, 0.25, 0.14, 12), pos: [0.72, 2.24, -0.04] },
  ]);
  const epMesh = new THREE.Mesh(epGeo, goldMat);
  tagPart(epMesh, 'torso', { isSecondary: true, paletteChannel: 'armor.details' });
  defaultTorsoGroup.add(addNormalOutline(epMesh, 0.02));
  body.add(defaultTorsoGroup);

  // --- 2. CABEÇA BASE ---
  const { headGroup } = buildAnimeHead('whitebeard', skinMat, 0x1e293b, .31, !legacyVisual, !legacyVisual,
    blocky ? chamferedProfile([
      [-.293, .129, .089, .041, .051], [-.239, .202, .173, .063, .031],
      [-.136, .255, .229, .077, .023], [.033, .282, .247, .092, .001],
      [.145, .290, .239, .100, -.019], [.260, .181, .155, .066, -.023],
      [.307, .075, .079, .038, -.019],
    ]) : undefined);
  const head = headGroup;
  head.position.set(0, 2.52, 0);
  body.add(head);

  const defaultHeadGroup = new THREE.Group();
  tagPart(defaultHeadGroup, 'head', { isDefaultMesh: true });

  const bandana = new THREE.Mesh(
    blocky ? chamferedProfile([
      [.051, .298, .240, .102, -.009], [.095, .312, .251, .108, -.012],
      [.206, .253, .221, .099, -.024], [.284, .160, .145, .059, -.033],
      [.319, .060, .060, .025, -.032],
    ]) : new THREE.SphereGeometry(0.325, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.44),
    bandanaMat
  );
  bandana.position.y = 0.09;
  bandana.name = 'whitebeard-base-bandana';
  tagPart(bandana, 'head', { paletteChannel: 'hat.primary' });
  defaultHeadGroup.add(addNormalOutline(bandana, 0.018));

  const mustacheCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.46, 0.06, 0.18),
    new THREE.Vector3(-0.26, -0.09, 0.29),
    new THREE.Vector3(0.0, -0.105, 0.31),
    new THREE.Vector3(0.26, -0.09, 0.29),
    new THREE.Vector3(0.46, 0.06, 0.18),
  ]);
  const mustachePivot = new THREE.Group();
  const mustacheMesh = new THREE.Mesh(blocky ? crescentMustache()
    : new THREE.TubeGeometry(mustacheCurve, 22, 0.055, 8, false), mustacheMat);
  tagPart(mustacheMesh, 'head', { isSecondary: true, paletteChannel: 'facialHair.primary' });
  mustachePivot.add(addNormalOutline(mustacheMesh, 0.016));
  defaultHeadGroup.add(mustachePivot);
  springs.push(
    new SpringBone(mustachePivot, {
      axis: 'x',
      restAngle: 0,
      stiffness: 120,
      damping: 12,
      minAngle: -0.1,
      maxAngle: 0.12,
    })
  );
  head.add(defaultHeadGroup);

  // --- 3. BRAÇOS ---
  const titanArm = blocky ? blockySegments(.52, .228, .171, .141, .95, .060,
    { upper: 1.15, lower: 1.09, offset: .015 }) : undefined;
  const lA = buildArticulatedLimb(skinMat, skinMat, skinMat, 0.21, 0.165, 0.135, 1.04, false, false, 'body', {
    sculptedProfileSegments: legacyVisual ? undefined : 12, arcadeShape: !legacyVisual,
    upperIsSkin: true,
    lowerIsSkin: true,
    endIsSkin: true,
    geometry: titanArm && { ...titanArm, end: blockyGrip(.143, .200, .084, false) },
  });
  const rA = buildArticulatedLimb(skinMat, skinMat, skinMat, 0.21, 0.165, 0.135, 1.04, false, true, 'body', {
    sculptedProfileSegments: legacyVisual ? undefined : 12, arcadeShape: !legacyVisual,
    upperIsSkin: true,
    lowerIsSkin: true,
    endIsSkin: true,
    geometry: titanArm && { ...titanArm, end: blockyGrip(.143, .200, .084, true) },
  });
  const leftArm = lA.upperGroup;
  const leftForearm = lA.lowerGroup;
  const rightArm = rA.upperGroup;
  const rightForearm = rA.lowerGroup;
  leftArm.position.set(-0.75, 2.06, 0);
  rightArm.position.set(0.75, 2.06, 0);
  body.add(leftArm, rightArm);

  // --- 4. ARMA BASE (BISENTO) ---
  const bisento = new THREE.Group();
  tagPart(bisento, 'weapon');

  const poleGeo = mergeParts([
    { geo: new THREE.CylinderGeometry(0.045, 0.045, 2.55, 10), pos: [0, 0.35, 0] },
    { geo: new THREE.TorusGeometry(0.14, 0.04, 8, 14), pos: [0, 1.56, 0] },
  ]);
  const poleMesh = new THREE.Mesh(poleGeo, goldMat);
  tagPart(poleMesh, 'weapon', { isSecondary: true, paletteChannel: 'weapon.handle' });

  const bladeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.58, 0),
    new THREE.Vector3(0, 1.88, 0.1),
    new THREE.Vector3(0, 2.22, 0.02),
    new THREE.Vector3(0, 2.48, -0.18),
  ]);
  const bladeMesh = new THREE.Mesh(
    blocky ? bisentoBlade() : new THREE.TubeGeometry(bladeCurve, 14, 0.085, 6, false),
    toonMat(0xf1f5f9, 0x94a3b8, 0.28)
  );
  if (!blocky) bladeMesh.scale.set(0.35, 1.0, 1.2);
  tagPart(bladeMesh, 'weapon', { paletteChannel: 'weapon.blade' });

  const tasselPivot = new THREE.Group();
  tasselPivot.position.set(0, 1.5, 0.08);
  const tasselMesh = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 8), sashMat);
  tasselMesh.position.y = -0.16;
  tagPart(tasselMesh, 'weapon', { isSecondary: true, paletteChannel: 'weapon.details' });
  tasselPivot.add(tasselMesh);
  springs.push(
    new SpringBone(tasselPivot, {
      axis: 'x',
      restAngle: 0.1,
      stiffness: 70,
      damping: 7,
      minAngle: -0.6,
      maxAngle: 0.8,
    })
  );

  bisento.add(addNormalOutline(poleMesh, 0.016), addNormalOutline(bladeMesh, 0.016), tasselPivot);
  bisento.position.set(0, -0.48, 0.1);
  bisento.rotation.set(0.95, 0, -0.22);
  rightForearm.add(bisento);

  // --- 5. PERNAS BASE ---
  const titanLeg = blocky ? {
    ...blockySegments(.49, .204, .156, .143, .94, .056, { upper: 1.14, lower: 1.12, offset: .011 }),
    end: blockyBoot(-.493, .132, .208, .227, .099, .126),
  } : undefined;
  const lL = buildArticulatedLimb(pantsMat, pantsMat, leatherBoot, 0.195, 0.155, 0.135, 0.98, true, false, 'body', {
    sculptedProfileSegments: legacyVisual ? undefined : 10, arcadeShape: !legacyVisual,
    endIsSecondary: true,
    geometry: titanLeg,
  });
  const rL = buildArticulatedLimb(pantsMat, pantsMat, leatherBoot, 0.195, 0.155, 0.135, 0.98, true, true, 'body', {
    sculptedProfileSegments: legacyVisual ? undefined : 10, arcadeShape: !legacyVisual,
    endIsSecondary: true,
    geometry: titanLeg,
  });
  const leftLeg = lL.upperGroup;
  const leftShin = lL.lowerGroup;
  const rightLeg = rL.upperGroup;
  const rightShin = rL.lowerGroup;
  leftLeg.position.set(-0.27, 0.98, 0);
  rightLeg.position.set(0.27, 0.98, 0);
  tagPart(leftLeg, 'body');
  tagPart(rightLeg, 'body');
  body.add(leftLeg, rightLeg);

  const awakening = createWhitebeardAwakening(0xf59e0b, leftForearm, rightForearm);
  root.add(awakening.auraGroup);
  root.scale.setScalar(scale);

  return {
    root,
    body,
    head,
    leftArm,
    leftForearm,
    rightArm,
    rightForearm,
    leftLeg,
    leftShin,
    rightLeg,
    rightShin,
    weapon: bisento,
    awakening,
    springs,
  };
}

export interface WhitebeardCharacterModel extends CharacterModel {
  readonly assembly: WhitebeardRigAssembly;
  readonly mountedMeshIds: Partial<Record<GearSlot, string | null>>;
}

export function createWhitebeardModel(context: CharacterContext): WhitebeardCharacterModel {
  const assembly = buildWhitebeardRig(context.scale);
  const mountedMeshIds: Partial<Record<GearSlot, string | null>> = {};

  return {
    kind: 'procedural',
    root: assembly.root,
    body: assembly.body,
    head: assembly.head,
    auraGroup: assembly.awakening.auraGroup,
    weapon: assembly.weapon,
    assembly,
    mountedMeshIds,
    dispose: () => {
      disposeObject3D(assembly.root);
    },
  };
}

export class WhitebeardModelProvider implements ModelProvider {
  public readonly kind = 'procedural' as const;

  public canProvide(_definition: unknown, context: CharacterContext): boolean {
    return context.fighterId === 'whitebeard';
  }

  public provide(_definition: unknown, context: CharacterContext): WhitebeardCharacterModel {
    return createWhitebeardModel(context);
  }
}

export function runWhitebeardVisualUpdate(
  model: CharacterModel,
  dt: number,
  elapsed: number,
  awakened: boolean
): void {
  const wbModel = model as WhitebeardCharacterModel;
  if (!wbModel.assembly) return;
  updateWhitebeardVisuals(wbModel.assembly.springs, wbModel.assembly.awakening, dt, elapsed, awakened);
}

export function setWhitebeardAwakenedState(model: CharacterModel, active: boolean): void {
  const wbModel = model as WhitebeardCharacterModel;
  if (!wbModel.assembly) return;
  wbModel.assembly.awakening.setAwakened(active);
}

import * as THREE from 'three';
import { FighterId, GearSlot } from '../../types';
import { createFaceDecalTexture, getToonGradient } from '../../rendering/textures';
import type { PaletteChannel } from '../../cosmetics/paletteChannels';
import {
  addNormalOutline,
  createSculptedHandGeometry,
  mergeParts,
} from '../../rendering/techArt';

export interface PartTagOptions {
  isSkin?: boolean;
  isSecondary?: boolean;
  isDefaultMesh?: boolean;
  energyOnlyWhenEquipped?: boolean;
  paletteChannel?: PaletteChannel;
}

export interface ArticulatedLimbOptions {
  upperSlot?: GearSlot;
  upperIsSkin?: boolean;
  lowerIsSkin?: boolean;
  endIsSkin?: boolean;
  endIsSecondary?: boolean;
  sculptedProfileSegments?: number;
  arcadeShape?: boolean;
  geometry?: { upper: THREE.BufferGeometry; lower: THREE.BufferGeometry; end: THREE.BufferGeometry };
}

export function toonMat(
  color: number,
  emissive = 0x000000,
  emissiveIntensity = 0,
  side: THREE.Side = THREE.FrontSide,
  flatShading = false
) {
  if (flatShading) {
    return new THREE.MeshPhongMaterial({
      color,
      emissive,
      emissiveIntensity,
      side,
      flatShading: true,
      shininess: 8,
    });
  }
  return new THREE.MeshToonMaterial({
    color,
    emissive,
    emissiveIntensity,
    gradientMap: getToonGradient(),
    side,
  });
}

export function tagPart<T extends THREE.Object3D>(
  obj: T,
  slot: GearSlot,
  opts?: PartTagOptions
): T {
  obj.userData.gearSlot = slot;
  if (opts?.isSkin) obj.userData.isSkin = true;
  if (opts?.isSecondary) obj.userData.isSecondary = true;
  if (opts?.isDefaultMesh) obj.userData.isDefaultMesh = true;
  if (opts?.energyOnlyWhenEquipped) obj.userData.energyOnlyWhenEquipped = true;
  if (opts?.paletteChannel) obj.userData.paletteChannel = opts.paletteChannel;
  return obj;
}

export function inferMeshSlot(obj: THREE.Object3D): GearSlot | null {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    if (curr.userData?.gearSlot) return curr.userData.gearSlot as GearSlot;
    curr = curr.parent;
  }
  return null;
}

export function buildArticulatedLimb(
  upperMat: THREE.Material,
  lowerMat: THREE.Material,
  endMat: THREE.Material,
  rTop: number,
  rMid: number,
  rBot: number,
  len: number,
  isLeg: boolean,
  isRight: boolean,
  slot: GearSlot = 'body',
  opts?: ArticulatedLimbOptions
): { upperGroup: THREE.Group; lowerGroup: THREE.Group; upperMesh: THREE.Mesh; lowerMesh: THREE.Mesh; endMesh: THREE.Mesh } {
  const upperGroup = new THREE.Group();
  const half = len * 0.5;

  const profileSegments = opts?.sculptedProfileSegments;
  const upperGeo = opts?.geometry?.upper ?? (profileSegments ? new THREE.LatheGeometry([
    new THREE.Vector2(0, -half - rMid * 0.4),
    new THREE.Vector2(rMid * (opts?.arcadeShape ? 0.92 : 0.78), -half - rMid * 0.18),
    new THREE.Vector2(rMid, -half * 0.82),
    new THREE.Vector2(rTop * 1.1, -half * 0.36),
    new THREE.Vector2(rTop, 0),
    new THREE.Vector2(rTop * 0.72, rTop * 0.65),
    new THREE.Vector2(0, rTop * 0.8),
  ], profileSegments) : mergeParts([
    { geo: new THREE.SphereGeometry(rTop * 1.06, 10, 8), pos: [0, 0, 0] },
    { geo: new THREE.CylinderGeometry(rTop, rMid, half, 12), pos: [0, -half * 0.5, 0] },
  ]));
  const upperMesh = new THREE.Mesh(upperGeo, upperMat);
  upperMesh.castShadow = true;
  tagPart(upperMesh, opts?.upperSlot ?? slot, { isSkin: opts?.upperIsSkin,
    paletteChannel: opts?.upperIsSkin ? 'skin.base' : isLeg ? 'lowerBody.primary' : 'sleeves.primary' });
  upperGroup.add(opts?.arcadeShape ? upperMesh : addNormalOutline(upperMesh, profileSegments ? 0.009 : 0.02));

  const lowerGroup = new THREE.Group();
  lowerGroup.position.y = -half;
  upperGroup.add(lowerGroup);

  const lowerGeo = opts?.geometry?.lower ?? (profileSegments ? new THREE.LatheGeometry([
    new THREE.Vector2(0, -half * 0.95),
    new THREE.Vector2(rBot, -half * 0.87),
    new THREE.Vector2(rBot * 0.96, -half * 0.68),
    new THREE.Vector2(rMid * 1.02, -half * 0.30),
    new THREE.Vector2(rMid * (opts?.arcadeShape ? 0.95 : 0.91), 0),
    new THREE.Vector2(rMid * 0.62, rMid * 0.60),
    new THREE.Vector2(0, rMid * 0.69),
  ], profileSegments) : mergeParts([
    { geo: new THREE.SphereGeometry(rMid * 1.02, 10, 8), pos: [0, 0, 0] },
    { geo: new THREE.CylinderGeometry(rMid, rBot, half * 0.88, 12), pos: [0, -half * 0.44, 0] },
  ]));
  const lowerMesh = new THREE.Mesh(lowerGeo, lowerMat);
  lowerMesh.castShadow = true;
  tagPart(lowerMesh, slot, { isSkin: opts?.lowerIsSkin,
    paletteChannel: opts?.lowerIsSkin ? 'skin.base' : isLeg ? 'lowerBody.primary' : 'sleeves.primary' });
  lowerGroup.add(opts?.arcadeShape ? lowerMesh : addNormalOutline(lowerMesh, profileSegments ? 0.009 : 0.02));

  if (isLeg) {
    const bootGeo = opts?.geometry?.end ?? (opts?.arcadeShape ? createArcadeBoot(half, rBot) : mergeParts([
      { geo: new THREE.CylinderGeometry(rBot * 1.22, rBot * 1.1, 0.14, 10), pos: [0, -half * 0.72, 0] },
      { geo: new THREE.CapsuleGeometry(rBot * 1.12, 0.22, 6, 10), pos: [0, -half * 0.92, 0.11], rot: [Math.PI / 2, 0, 0] },
    ]));
    const bootMesh = new THREE.Mesh(bootGeo, endMat);
    bootMesh.castShadow = true;
    tagPart(bootMesh, slot, { isSkin: opts?.endIsSkin, isSecondary: opts?.endIsSecondary, paletteChannel: 'footwear.primary' });
    lowerGroup.add(opts?.arcadeShape ? bootMesh : addNormalOutline(bootMesh, 0.02));
    return { upperGroup, lowerGroup, upperMesh, lowerMesh, endMesh: bootMesh };
  } else {
    const handScale = rBot / 0.095;
    const handGeo = opts?.geometry?.end ?? createSculptedHandGeometry(handScale, isRight);
    const handMesh = new THREE.Mesh(handGeo, endMat);
    handMesh.position.y = -half * 0.88;
    handMesh.castShadow = true;
    tagPart(handMesh, slot, { isSkin: opts?.endIsSkin, isSecondary: opts?.endIsSecondary,
      paletteChannel: opts?.endIsSkin ? 'skin.base' : 'gloves.primary' });
    lowerGroup.add(opts?.arcadeShape ? handMesh : addNormalOutline(handMesh, 0.016));
    return { upperGroup, lowerGroup, upperMesh, lowerMesh, endMesh: handMesh };
  }
}

function createArcadeBoot(half: number, ankleRadius: number) {
  const footprint = new THREE.Shape([
    new THREE.Vector2(-0.067, 0.07), new THREE.Vector2(0.067, 0.07),
    new THREE.Vector2(0.084, -0.12), new THREE.Vector2(0.061, -0.215),
    new THREE.Vector2(-0.063, -0.22), new THREE.Vector2(-0.087, -0.16),
  ]);
  const boot = new THREE.ExtrudeGeometry(footprint, {
    depth: 0.09, bevelThickness: 0.018, bevelSize: 0.012, bevelSegments: 1, steps: 1,
  });
  boot.rotateX(-Math.PI * 0.5);
  const footprintScale = Math.min(1.48, ankleRadius / 0.077);
  boot.scale(footprintScale, Math.sqrt(footprintScale), footprintScale);
  boot.translate(0, -half * 0.96, 0);
  return boot;
}

export function buildAnimeHead(
  id: FighterId,
  skinMat: THREE.Material,
  irisColor: number,
  radius = 0.3,
  angular = false,
  definedJaw = false,
  skullGeometry?: THREE.BufferGeometry,
): { headGroup: THREE.Group; eyesGroup: THREE.Group } {
  const headGroup = new THREE.Group();

  const headPts = [
    new THREE.Vector2(0.0, -radius * 0.98),
    new THREE.Vector2(radius * (definedJaw ? 0.54 : 0.44), -radius * 0.85),
    new THREE.Vector2(radius * (definedJaw ? 0.85 : 0.8), -radius * 0.45),
    new THREE.Vector2(radius * 0.95, 0.05),
    new THREE.Vector2(radius * 0.93, radius * 0.55),
    new THREE.Vector2(radius * 0.65, radius * 0.92),
    new THREE.Vector2(0.0, radius * 1.02),
  ];
  const skullGeo = skullGeometry ?? new THREE.LatheGeometry(headPts, angular ? 10 : 18);
  const skull = new THREE.Mesh(skullGeo, skinMat);
  skull.castShadow = true;
  tagPart(skull, 'head', { isSkin: true });
  headGroup.add(definedJaw ? skull : addNormalOutline(skull, 0.02));

  const decalTex = createFaceDecalTexture(id);
  const decalGeo = new THREE.CylinderGeometry(
    radius * 0.99,
    radius * 0.88,
    radius * 1.55,
    14,
    1,
    true,
    -Math.PI * 0.34,
    Math.PI * 0.68
  );
  const decalMat = new THREE.MeshBasicMaterial({
    map: decalTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const decalMesh = new THREE.Mesh(decalGeo, decalMat);
  decalMesh.userData.faceDecal = id;
  decalMesh.position.set(0, -radius * 0.04, 0.008);
  tagPart(decalMesh, 'head', { isSkin: true });
  headGroup.add(decalMesh);

  const eyesGroup = new THREE.Group();
  tagPart(eyesGroup, 'head', { isSkin: true });
  const scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const irisMat = new THREE.MeshBasicMaterial({ color: irisColor });
  const pupilMat = new THREE.MeshBasicMaterial({ color: id === 'gojo' ? 0xe0f2fe : 0x0f172a });

  const scleraGeo = mergeParts([
    { geo: new THREE.SphereGeometry(0.052, 8, 8), pos: [-0.105, 0.015, radius * 0.89], scale: [1.25, 0.72, 0.35] },
    { geo: new THREE.SphereGeometry(0.052, 8, 8), pos: [0.105, 0.015, radius * 0.89], scale: [1.25, 0.72, 0.35] },
  ]);
  const irisGeo = mergeParts([
    { geo: new THREE.SphereGeometry(0.032, 8, 8), pos: [-0.102, 0.015, radius * 0.915], scale: [1.0, 0.95, 0.35] },
    { geo: new THREE.SphereGeometry(0.032, 8, 8), pos: [0.102, 0.015, radius * 0.915], scale: [1.0, 0.95, 0.35] },
  ]);
  const pupilGeo = mergeParts([
    { geo: new THREE.SphereGeometry(0.015, 6, 6), pos: [-0.102, 0.015, radius * 0.93], scale: [1.0, 1.0, 0.35] },
    { geo: new THREE.SphereGeometry(0.015, 6, 6), pos: [0.102, 0.015, radius * 0.93], scale: [1.0, 1.0, 0.35] },
  ]);
  if (definedJaw && radius < 0.27) {
    irisGeo.translate(0, 0, 0.009);
    pupilGeo.translate(0, 0, 0.014);
  }
  eyesGroup.add(
    tagPart(new THREE.Mesh(scleraGeo, scleraMat), 'head', { paletteChannel: 'eyes.sclera' }),
    tagPart(new THREE.Mesh(irisGeo, irisMat), 'head', { paletteChannel: 'eyes.iris' }),
    tagPart(new THREE.Mesh(pupilGeo, pupilMat), 'head', { paletteChannel: 'eyes.pupil' }),
  );
  headGroup.add(eyesGroup);

  return { headGroup, eyesGroup };
}

export function applyUniformInkOutlines(
  root: THREE.Object3D,
  thickness = 0.013,
  color = 0x090b10,
): void {
  const skipChannels = new Set(['eyes.sclera', 'eyes.iris', 'eyes.pupil']);
  const candidates: THREE.Mesh[] = [];

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.renderOrder === -1) return;
    if (obj.userData.faceDecal || obj.userData.insightEyes || obj.userData.skipOutline) return;
    if (skipChannels.has(obj.userData.paletteChannel)) return;
    if (obj.children.some((c) => c instanceof THREE.Mesh && c.renderOrder === -1)) return;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const hasTransparentOrShader = mats.some(
      (m) =>
        !m ||
        m.transparent ||
        m.blending === THREE.AdditiveBlending ||
        m instanceof THREE.ShaderMaterial,
    );
    if (hasTransparentOrShader) return;

    if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
    const radius = obj.geometry.boundingSphere?.radius ?? 0;
    if (radius < 0.085) return;

    candidates.push(obj);
  });

  for (const mesh of candidates) {
    addNormalOutline(mesh, thickness, color);
  }
}

export { addNormalOutline, createSculptedHandGeometry, mergeParts };

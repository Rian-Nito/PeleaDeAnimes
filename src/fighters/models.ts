import * as THREE from 'three';
import { FighterId, FighterLoadout, GearSlot } from '../types';
import { createFaceDecalTexture, getToonGradient } from '../textures';
import {
  addNormalOutline,
  createSculptedHandGeometry,
  mergeParts,
  SpringBone,
} from '../techArt';
import { createEnergyShaderMaterial } from '../vfxShaders';
import { getGearById } from '../progression';

export interface FighterRig {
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
  auraGroup: THREE.Group;
  weapon?: THREE.Object3D;
  blindfold?: THREE.Object3D;
  sixEyes?: THREE.Object3D;
  quakeFists?: THREE.Object3D[];
  spiralDrill?: THREE.Object3D;
  awakeningExtras: THREE.Object3D[];
  setAwakened: (active: boolean) => void;
  updateVisuals: (dt: number, elapsed: number, awakened: boolean) => void;
}

function toonMat(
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

function tagPart<T extends THREE.Object3D>(
  obj: T,
  slot: GearSlot,
  opts?: {
    isSkin?: boolean;
    isSecondary?: boolean;
    variant?: 'default' | 'magal';
    energyOnlyWhenEquipped?: boolean;
  }
): T {
  obj.userData.gearSlot = slot;
  if (opts?.isSkin) obj.userData.isSkin = true;
  if (opts?.isSecondary) obj.userData.isSecondary = true;
  if (opts?.variant) obj.userData.variant = opts.variant;
  if (opts?.energyOnlyWhenEquipped) obj.userData.energyOnlyWhenEquipped = true;
  return obj;
}

function inferMeshSlot(obj: THREE.Object3D): GearSlot | null {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    if (curr.userData?.gearSlot) return curr.userData.gearSlot as GearSlot;
    curr = curr.parent;
  }
  return null;
}

export function applyFighterLoadout(rig: FighterRig, loadout?: FighterLoadout): void {
  const slotMap = {
    head: getGearById(loadout?.head ?? null),
    torso: getGearById(loadout?.torso ?? null),
    body: getGearById(loadout?.body ?? null),
    weapon: getGearById(loadout?.weapon ?? null),
  };

  rig.root.traverse((obj) => {
    const slot = inferMeshSlot(obj);
    if (!slot) return;

    // Alterna malhas exclusivas Magalhães vs Padrão por slot
    if (obj.userData?.variant) {
      const wantMagal = slotMap[slot]?.variantTag === 'magal';
      obj.visible = obj.userData.variant === (wantMagal ? 'magal' : 'default');
    }

    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.userData?.isSkin) return;

    const rawMat = obj.material as THREE.Material & {
      color?: THREE.Color;
      emissive?: THREE.Color;
      metalness?: number;
      roughness?: number;
      side?: THREE.Side;
    };
    // Ignora contornos cel-shading (BackSide preto)
    if (!rawMat || rawMat.side === THREE.BackSide || !rawMat.color) return;

    // Clona o material na 1ª vez para que pintar o torso nunca vaze para pernas/braços
    if (!obj.userData.matCloned) {
      obj.material = rawMat.clone();
      obj.userData.matCloned = true;
    }
    const mat = obj.material as typeof rawMat;

    if (obj.userData.origColor === undefined) {
      obj.userData.origColor = mat.color!.getHex();
      if (mat.emissive) {
        obj.userData.origEmissive = mat.emissive.getHex();
      }
    }

    const equipped = slotMap[slot];

    // Orbes de energia nos punhos (Gojo/Itadori) aparecem ao equipar item de arma/energia
    if (obj.userData.energyOnlyWhenEquipped) {
      obj.visible = Boolean(equipped);
    }

    if (!equipped) {
      mat.color!.setHex(obj.userData.origColor);
      if (mat.emissive && obj.userData.origEmissive !== undefined) {
        mat.emissive.setHex(obj.userData.origEmissive);
      }
      return;
    }

    const targetHex =
      obj.userData.isSecondary && equipped.secondaryHex !== undefined
        ? equipped.secondaryHex
        : equipped.colorHex;
    mat.color!.setHex(targetHex);

    if (mat.emissive) {
      if (equipped.emissiveHex !== undefined) {
        mat.emissive.setHex(equipped.emissiveHex);
      } else if (obj.userData.origEmissive !== undefined) {
        mat.emissive.setHex(obj.userData.origEmissive);
      }
    }
    if (typeof mat.metalness === 'number' && equipped.metalness !== undefined) {
      mat.metalness = equipped.metalness;
    }
    if (typeof mat.roughness === 'number' && equipped.roughness !== undefined) {
      mat.roughness = equipped.roughness;
    }
  });
}

function buildArticulatedLimb(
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
  opts?: {
    upperIsSkin?: boolean;
    lowerIsSkin?: boolean;
    endIsSkin?: boolean;
    endIsSecondary?: boolean;
  }
): { upperGroup: THREE.Group; lowerGroup: THREE.Group } {
  const upperGroup = new THREE.Group();
  const half = len * 0.5;

  const upperGeo = mergeParts([
    { geo: new THREE.SphereGeometry(rTop * 1.06, 10, 8), pos: [0, 0, 0] },
    { geo: new THREE.CylinderGeometry(rTop, rMid, half, 12), pos: [0, -half * 0.5, 0] },
  ]);
  const upperMesh = new THREE.Mesh(upperGeo, upperMat);
  upperMesh.castShadow = true;
  tagPart(upperMesh, slot, { isSkin: opts?.upperIsSkin });
  upperGroup.add(addNormalOutline(upperMesh, 0.02));

  const lowerGroup = new THREE.Group();
  lowerGroup.position.y = -half;
  upperGroup.add(lowerGroup);

  const lowerGeo = mergeParts([
    { geo: new THREE.SphereGeometry(rMid * 1.02, 10, 8), pos: [0, 0, 0] },
    { geo: new THREE.CylinderGeometry(rMid, rBot, half * 0.88, 12), pos: [0, -half * 0.44, 0] },
  ]);
  const lowerMesh = new THREE.Mesh(lowerGeo, lowerMat);
  lowerMesh.castShadow = true;
  tagPart(lowerMesh, slot, { isSkin: opts?.lowerIsSkin });
  lowerGroup.add(addNormalOutline(lowerMesh, 0.02));

  if (isLeg) {
    const bootGeo = mergeParts([
      { geo: new THREE.CylinderGeometry(rBot * 1.22, rBot * 1.1, 0.14, 10), pos: [0, -half * 0.72, 0] },
      { geo: new THREE.CapsuleGeometry(rBot * 1.12, 0.22, 6, 10), pos: [0, -half * 0.92, 0.11], rot: [Math.PI / 2, 0, 0] },
    ]);
    const bootMesh = new THREE.Mesh(bootGeo, endMat);
    bootMesh.castShadow = true;
    tagPart(bootMesh, slot, { isSkin: opts?.endIsSkin, isSecondary: opts?.endIsSecondary });
    lowerGroup.add(addNormalOutline(bootMesh, 0.02));
  } else {
    const handScale = rBot / 0.095;
    const handGeo = createSculptedHandGeometry(handScale, isRight);
    const handMesh = new THREE.Mesh(handGeo, endMat);
    handMesh.position.y = -half * 0.88;
    handMesh.castShadow = true;
    tagPart(handMesh, slot, { isSkin: opts?.endIsSkin, isSecondary: opts?.endIsSecondary });
    lowerGroup.add(addNormalOutline(handMesh, 0.016));
  }

  return { upperGroup, lowerGroup };
}

function buildTekkenLimb(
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
  opts?: {
    upperSlot?: GearSlot;
    upperIsSkin?: boolean;
    lowerIsSkin?: boolean;
    endIsSkin?: boolean;
    endIsSecondary?: boolean;
  }
): {
  upperGroup: THREE.Group;
  lowerGroup: THREE.Group;
  upperMesh: THREE.Object3D;
  lowerMesh: THREE.Object3D;
  endMesh: THREE.Object3D;
} {
  const upperGroup = new THREE.Group();
  const half = len * 0.5;

  const upperGeo = mergeParts([
    { geo: new THREE.OctahedronGeometry(rTop * 1.08, 0), pos: [0, 0.01, 0], scale: [1.05, 0.95, 1.0] },
    { geo: new THREE.CylinderGeometry(rTop * 1.04, rMid * 0.96, half, 6), pos: [0, -half * 0.5, 0] },
  ]);
  const upperRaw = new THREE.Mesh(upperGeo, upperMat);
  tagPart(upperRaw, opts?.upperSlot ?? slot, { isSkin: opts?.upperIsSkin });
  const upperMesh = addNormalOutline(upperRaw, 0.018);
  upperMesh.castShadow = true;
  upperGroup.add(upperMesh);

  const lowerGroup = new THREE.Group();
  lowerGroup.position.y = -half;
  upperGroup.add(lowerGroup);

  const lowerGeo = mergeParts([
    { geo: new THREE.OctahedronGeometry(rMid * 0.98, 0), pos: [0, 0, 0] },
    { geo: new THREE.CylinderGeometry(rMid * 1.05, rBot, half * 0.88, 6), pos: [0, -half * 0.44, 0] },
  ]);
  const lowerRaw = new THREE.Mesh(lowerGeo, lowerMat);
  tagPart(lowerRaw, slot, { isSkin: opts?.lowerIsSkin });
  const lowerMesh = addNormalOutline(lowerRaw, 0.018);
  lowerMesh.castShadow = true;
  lowerGroup.add(lowerMesh);

  let endMesh: THREE.Object3D;
  if (isLeg) {
    const shoeGeo = mergeParts([
      { geo: new THREE.BoxGeometry(rBot * 2.1, 0.13, 0.34), pos: [0, -half * 0.91, 0.09] },
      { geo: new THREE.CylinderGeometry(rBot * 1.15, rBot * 1.08, 0.14, 6), pos: [0, -half * 0.76, 0] },
    ]);
    const shoeRaw = new THREE.Mesh(shoeGeo, endMat);
    tagPart(shoeRaw, slot, { isSkin: opts?.endIsSkin, isSecondary: opts?.endIsSecondary });
    endMesh = addNormalOutline(shoeRaw, 0.018);
    endMesh.castShadow = true;
    lowerGroup.add(endMesh);
  } else {
    const handScale = rBot / 0.092;
    const handGeo = createSculptedHandGeometry(handScale, isRight);
    const hand = new THREE.Mesh(handGeo, endMat);
    hand.position.y = -half * 0.88;
    hand.castShadow = true;
    tagPart(hand, slot, { isSkin: opts?.endIsSkin, isSecondary: opts?.endIsSecondary });
    endMesh = addNormalOutline(hand, 0.015);
    lowerGroup.add(endMesh);
  }

  return { upperGroup, lowerGroup, upperMesh, lowerMesh, endMesh };
}

function buildAnimeHead(
  id: FighterId,
  skinMat: THREE.Material,
  irisColor: number,
  radius = 0.3,
  angular = false
): { headGroup: THREE.Group; eyesGroup: THREE.Group } {
  const headGroup = new THREE.Group();

  const headPts = [
    new THREE.Vector2(0.0, -radius * 0.98),
    new THREE.Vector2(radius * 0.44, -radius * 0.85),
    new THREE.Vector2(radius * 0.8, -radius * 0.45),
    new THREE.Vector2(radius * 0.95, 0.05),
    new THREE.Vector2(radius * 0.93, radius * 0.55),
    new THREE.Vector2(radius * 0.65, radius * 0.92),
    new THREE.Vector2(0.0, radius * 1.02),
  ];
  const skullGeo = new THREE.LatheGeometry(headPts, angular ? 10 : 18);
  const skull = new THREE.Mesh(skullGeo, skinMat);
  skull.castShadow = true;
  tagPart(skull, 'head', { isSkin: true });
  headGroup.add(addNormalOutline(skull, 0.02));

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
  eyesGroup.add(new THREE.Mesh(scleraGeo, scleraMat), new THREE.Mesh(irisGeo, irisMat), new THREE.Mesh(pupilGeo, pupilMat));
  headGroup.add(eyesGroup);

  return { headGroup, eyesGroup };
}

export function buildFighterRig(
  id: FighterId,
  scale = 1.0,
  skin: 'default' | 'magalhaes' = 'default'
): FighterRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const auraGroup = new THREE.Group();
  const awakeningExtras: THREE.Object3D[] = [];
  const springs: SpringBone[] = [];
  const baseFormParts: THREE.Object3D[] = [];
  const awakenedFormParts: THREE.Object3D[] = [];
  root.add(auraGroup);

  const auraColor =
    id === 'gojo'
      ? 0x38bdf8
      : id === 'whitebeard'
        ? 0xf59e0b
        : id === 'itadori'
          ? 0xdc2626
          : 0x10b981;

  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.8, 36),
    new THREE.MeshBasicMaterial({
      color: auraColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.08;
  auraGroup.add(auraRing);

  const auraShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.38, 3.05, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: auraColor,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  auraShell.position.y = 1.55;
  auraGroup.add(auraShell);
  auraGroup.visible = false;

  const skinMat = toonMat(
    id === 'whitebeard' ? 0xeab692 : id === 'gojo' ? 0xfae0cf : id === 'itadori' ? 0xf7c9a6 : 0xf4c5a3,
    0x000000,
    0,
    THREE.FrontSide,
    id === 'itadori'
  );
  const bootMat = toonMat(0x111827);

  let head!: THREE.Group;
  let leftArm!: THREE.Group;
  let leftForearm!: THREE.Group;
  let rightArm!: THREE.Group;
  let rightForearm!: THREE.Group;
  let leftLeg!: THREE.Group;
  let leftShin!: THREE.Group;
  let rightLeg!: THREE.Group;
  let rightShin!: THREE.Group;

  let blindfold: THREE.Object3D | undefined;
  let sixEyes: THREE.Object3D | undefined;
  let quakeFists: THREE.Object3D[] | undefined;
  let spiralDrill: THREE.Object3D | undefined;
  let weapon: THREE.Object3D | undefined;

  if (id === 'gojo') {
    const suitMat = toonMat(0x24315e, 0x0f172a, 0.12);
    const coatSideMat = toonMat(0x24315e, 0x0f172a, 0.12, THREE.DoubleSide);
    const goldMat = toonMat(0xfbbf24, 0x92400e, 0.25);
    const hairMat = toonMat(0xf8fafc, 0xbae6fd, 0.22);
    const blindMat = toonMat(0x10131e);

    const torsoPts = [
      new THREE.Vector2(0.0, 1.05),
      new THREE.Vector2(0.35, 1.05),
      new THREE.Vector2(0.32, 1.38),
      new THREE.Vector2(0.46, 1.92),
      new THREE.Vector2(0.44, 2.04),
      new THREE.Vector2(0.24, 2.08),
      new THREE.Vector2(0.25, 2.28),
      new THREE.Vector2(0.0, 2.28),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 16);
    torsoGeo.scale(1.06, 1.0, 0.64);
    const torsoMesh = new THREE.Mesh(torsoGeo, suitMat);
    torsoMesh.castShadow = true;
    tagPart(torsoMesh, 'torso');
    body.add(addNormalOutline(torsoMesh, 0.022));

    const button = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 8), goldMat);
    button.position.set(0.09, 2.1, 0.23);
    tagPart(button, 'torso', { isSecondary: true });
    body.add(button);

    const coatPivot = new THREE.Group();
    coatPivot.position.set(0, 1.12, 0);
    const skirtGeo = new THREE.CylinderGeometry(0.35, 0.5, 0.52, 16, 1, true);
    skirtGeo.scale(1.06, 1.0, 0.68);
    const skirtMesh = new THREE.Mesh(skirtGeo, coatSideMat);
    skirtMesh.position.y = -0.24;
    tagPart(skirtMesh, 'torso');
    coatPivot.add(addNormalOutline(skirtMesh, 0.02));
    body.add(coatPivot);
    springs.push(new SpringBone(coatPivot, { axis: 'x', restAngle: 0.04, stiffness: 80, damping: 10, minAngle: -0.25, maxAngle: 0.35 }));

    const { headGroup, eyesGroup } = buildAnimeHead('gojo', skinMat, 0x38bdf8, 0.3);
    head = headGroup;
    head.position.set(0, 2.46, 0);
    body.add(head);
    sixEyes = eyesGroup;
    sixEyes.visible = false;

    const blindGeo = new THREE.CylinderGeometry(0.315, 0.305, 0.165, 18);
    blindfold = new THREE.Mesh(blindGeo, blindMat);
    blindfold.position.set(0, 0.02, 0.005);
    tagPart(blindfold, 'head', { isSecondary: true });
    head.add(blindfold);

    const hairParts: Parameters<typeof mergeParts>[0] = [
      { geo: new THREE.SphereGeometry(0.318, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), pos: [0, 0.11, -0.01] },
    ];
    for (let i = 0; i < 14; i++) {
      const layer = i < 9 ? 0 : 1;
      const angle = (i / (layer === 0 ? 9 : 5)) * Math.PI * 2 + layer * 0.45;
      const r = layer === 0 ? 0.2 : 0.09;
      const tilt = layer === 0 ? 0.68 : 0.32;
      hairParts.push({
        geo: new THREE.ConeGeometry(0.115, layer === 0 ? 0.42 : 0.48, 6),
        pos: [Math.cos(angle) * r, 0.33 + layer * 0.1, Math.sin(angle) * r - 0.02],
        rot: [Math.sin(angle) * tilt, 0, -Math.cos(angle) * tilt],
      });
    }
    const hairPivot = new THREE.Group();
    const hairMesh = new THREE.Mesh(mergeParts(hairParts), hairMat);
    hairMesh.castShadow = true;
    tagPart(hairMesh, 'head');
    hairPivot.add(addNormalOutline(hairMesh, 0.018));
    head.add(hairPivot);
    springs.push(new SpringBone(hairPivot, { axis: 'x', restAngle: 0, stiffness: 95, damping: 11, minAngle: -0.15, maxAngle: 0.18 }));

    const lA = buildArticulatedLimb(suitMat, suitMat, skinMat, 0.135, 0.11, 0.09, 0.96, false, false, 'body', { endIsSkin: true });
    const rA = buildArticulatedLimb(suitMat, suitMat, skinMat, 0.135, 0.11, 0.09, 0.96, false, true, 'body', { endIsSkin: true });
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    leftArm.position.set(-0.5, 1.96, 0);
    rightArm.position.set(0.5, 1.96, 0);
    body.add(leftArm, rightArm);

    // Esferas de energia amaldiçoada nos punhos (slot: weapon)
    const handOrbL = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending })
    );
    handOrbL.position.set(0, -0.45, 0.05);
    handOrbL.visible = false;
    tagPart(handOrbL, 'weapon', { energyOnlyWhenEquipped: true });
    leftForearm.add(handOrbL);

    const handOrbR = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending })
    );
    handOrbR.position.set(0, -0.45, 0.05);
    handOrbR.visible = false;
    tagPart(handOrbR, 'weapon', { energyOnlyWhenEquipped: true });
    rightForearm.add(handOrbR);
    weapon = handOrbR;

    const lL = buildArticulatedLimb(suitMat, suitMat, bootMat, 0.155, 0.125, 0.105, 0.98, true, false, 'body', { endIsSecondary: true });
    const rL = buildArticulatedLimb(suitMat, suitMat, bootMat, 0.155, 0.125, 0.105, 0.98, true, true, 'body', { endIsSecondary: true });
    leftLeg = lL.upperGroup; leftShin = lL.lowerGroup;
    rightLeg = rL.upperGroup; rightShin = rL.lowerGroup;
    leftLeg.position.set(-0.2, 0.98, 0);
    rightLeg.position.set(0.2, 0.98, 0);
    body.add(leftLeg, rightLeg);

    const orbBlue = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 14), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    const orbRed = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 14), new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
    const infRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.35, 0.045, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending })
    );
    infRing.position.y = 1.6;
    infRing.rotation.x = Math.PI / 2.4;
    tagPart(orbBlue, 'weapon');
    tagPart(orbRed, 'weapon');
    tagPart(infRing, 'weapon');
    auraGroup.add(orbBlue, orbRed, infRing);
    awakeningExtras.push(orbBlue, orbRed, infRing);
  } else if (id === 'whitebeard') {
    // =========================================================================
    // BARBA BRANCA + PEÇAS MODULARES MAGALHÃES (HEAD / TORSO / BODY / WEAPON)
    // =========================================================================
    const isInitialMagal = skin === 'magalhaes';

    const coatMat = toonMat(0xf8fafc, 0x334155, 0.06, THREE.DoubleSide);
    const goldMat = toonMat(0xf59e0b, 0x92400e, 0.25);
    const pantsMat = toonMat(0x1f2937);
    const bandanaMat = toonMat(0x0b0f1a);
    const mustacheMat = toonMat(0xffffff, 0xe2e8f0, 0.2);
    const sashMat = toonMat(0xb91c1c, 0x450a0a, 0.14);
    const leatherBoot = toonMat(0x451a03);

    // Materiais Magalhães
    const shirtMat = toonMat(0xe4e4e7, 0x334155, 0.05, THREE.FrontSide, true);
    const shortsMat = toonMat(0x18181b, 0x000000, 0, THREE.FrontSide, true);
    const gymShoeMat = toonMat(0x27272a, 0x09090b, 0.08, THREE.FrontSide, true);
    const magalHairMat = toonMat(0x1c1917, 0x000000, 0, THREE.FrontSide, true);
    const beardMat = toonMat(0x271c19, 0x000000, 0, THREE.FrontSide, true);
    const glassesFrameMat = toonMat(0x09090b);
    const chromeMat = toonMat(0xd1d5db, 0x64748b, 0.25);
    const plateMat = toonMat(0x1f2937, 0x000000, 0, THREE.FrontSide, true);

    // --- 1. TORSO PADRÃO vs TORSO MAGALHÃES ---
    const defaultTorsoGroup = new THREE.Group();
    tagPart(defaultTorsoGroup, 'torso', { variant: 'default' });
    defaultTorsoGroup.visible = !isInitialMagal;

    const torsoPts = [
      new THREE.Vector2(0.0, 1.05),
      new THREE.Vector2(0.46, 1.05),
      new THREE.Vector2(0.45, 1.38),
      new THREE.Vector2(0.68, 1.98),
      new THREE.Vector2(0.64, 2.2),
      new THREE.Vector2(0.26, 2.26),
      new THREE.Vector2(0.0, 2.26),
    ];
    const torsoLathe = new THREE.LatheGeometry(torsoPts, 16);
    torsoLathe.scale(1.12, 1.0, 0.65);
    const torsoMerged = mergeParts([
      { geo: torsoLathe },
      { geo: new THREE.SphereGeometry(0.3, 12, 10), pos: [-0.26, 1.88, 0.24], scale: [1.05, 0.72, 0.62] },
      { geo: new THREE.SphereGeometry(0.3, 12, 10), pos: [0.26, 1.88, 0.24], scale: [1.05, 0.72, 0.62] },
    ]);
    const torsoMesh = new THREE.Mesh(torsoMerged, skinMat);
    torsoMesh.castShadow = true;
    tagPart(torsoMesh, 'torso', { isSkin: true });
    defaultTorsoGroup.add(addNormalOutline(torsoMesh, 0.022));

    const scar = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.62, 4, 6), toonMat(0x991b1b));
    scar.position.set(0.04, 1.78, 0.42);
    scar.rotation.z = -0.55;
    tagPart(scar, 'torso', { isSkin: true });
    defaultTorsoGroup.add(scar);

    const sashGeo = new THREE.CylinderGeometry(0.49, 0.52, 0.28, 16);
    sashGeo.scale(1.1, 1, 0.68);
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
        geo: new THREE.CylinderGeometry(0.68, 1.02, 1.78, 16, 1, true, Math.PI * 0.62, Math.PI * 0.76),
        pos: [0, -0.9, 0.14],
      },
      { geo: new THREE.CylinderGeometry(0.14, 0.19, 0.85, 10), pos: [-0.74, -0.44, -0.14], rot: [0.16, 0, -0.22] },
      { geo: new THREE.CylinderGeometry(0.14, 0.19, 0.85, 10), pos: [0.74, -0.44, -0.14], rot: [0.16, 0, 0.22] },
    ];
    const coatMesh = new THREE.Mesh(mergeParts(coatParts), coatMat);
    coatMesh.castShadow = true;
    tagPart(coatMesh, 'torso');
    coatPivot.add(addNormalOutline(coatMesh, 0.022));
    defaultTorsoGroup.add(coatPivot);
    springs.push(new SpringBone(coatPivot, { axis: 'x', restAngle: 0.08, stiffness: 55, damping: 8, minAngle: -0.1, maxAngle: 0.65 }));

    const epGeo = mergeParts([
      { geo: new THREE.CylinderGeometry(0.22, 0.25, 0.14, 12), pos: [-0.72, 2.24, -0.04] },
      { geo: new THREE.CylinderGeometry(0.22, 0.25, 0.14, 12), pos: [0.72, 2.24, -0.04] },
    ]);
    const epMesh = new THREE.Mesh(epGeo, goldMat);
    tagPart(epMesh, 'torso', { isSecondary: true });
    defaultTorsoGroup.add(addNormalOutline(epMesh, 0.02));
    body.add(defaultTorsoGroup);

    // Torso Magalhães (Camiseta Oversized)
    const magalTorsoGroup = new THREE.Group();
    tagPart(magalTorsoGroup, 'torso', { variant: 'magal' });
    magalTorsoGroup.visible = isInitialMagal;

    const magalTorsoPts = [
      new THREE.Vector2(0.0, 1.05),
      new THREE.Vector2(0.45, 1.05),
      new THREE.Vector2(0.44, 1.38),
      new THREE.Vector2(0.64, 1.98),
      new THREE.Vector2(0.6, 2.16),
      new THREE.Vector2(0.25, 2.22),
      new THREE.Vector2(0.0, 2.22),
    ];
    const magalTorsoGeo = new THREE.LatheGeometry(magalTorsoPts, 12);
    magalTorsoGeo.scale(1.1, 1.0, 0.66);
    const magalTorsoMesh = new THREE.Mesh(magalTorsoGeo, shirtMat);
    magalTorsoMesh.castShadow = true;
    tagPart(magalTorsoMesh, 'torso');
    magalTorsoGroup.add(addNormalOutline(magalTorsoMesh, 0.02));

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.24, 10), skinMat);
    neck.position.y = 2.28;
    tagPart(neck, 'torso', { isSkin: true });
    magalTorsoGroup.add(neck);
    body.add(magalTorsoGroup);

    // --- 2. CABEÇA PADRÃO vs CABEÇA MAGALHÃES ---
    const { headGroup } = buildAnimeHead('whitebeard', skinMat, 0x1e293b, 0.31);
    head = headGroup;
    head.position.set(0, 2.52, 0);
    body.add(head);

    // Cabeça Padrão (Bandana + Bigode Crescente)
    const defaultHeadGroup = new THREE.Group();
    tagPart(defaultHeadGroup, 'head', { variant: 'default' });
    defaultHeadGroup.visible = !isInitialMagal;

    const bandana = new THREE.Mesh(
      new THREE.SphereGeometry(0.325, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.44),
      bandanaMat
    );
    bandana.position.y = 0.09;
    tagPart(bandana, 'head');
    defaultHeadGroup.add(addNormalOutline(bandana, 0.018));

    const mustacheCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.46, 0.06, 0.18),
      new THREE.Vector3(-0.26, -0.09, 0.29),
      new THREE.Vector3(0.0, -0.105, 0.31),
      new THREE.Vector3(0.26, -0.09, 0.29),
      new THREE.Vector3(0.46, 0.06, 0.18),
    ]);
    const mustachePivot = new THREE.Group();
    const mustacheMesh = new THREE.Mesh(new THREE.TubeGeometry(mustacheCurve, 22, 0.055, 8, false), mustacheMat);
    tagPart(mustacheMesh, 'head', { isSecondary: true });
    mustachePivot.add(addNormalOutline(mustacheMesh, 0.016));
    defaultHeadGroup.add(mustachePivot);
    springs.push(new SpringBone(mustachePivot, { axis: 'x', restAngle: 0, stiffness: 120, damping: 12, minAngle: -0.1, maxAngle: 0.12 }));
    head.add(defaultHeadGroup);

    // Cabeça Magalhães (Cabelo Escuro + Óculos + Cavanhaque)
    const magalHeadGroup = new THREE.Group();
    tagPart(magalHeadGroup, 'head', { variant: 'magal' });
    magalHeadGroup.visible = isInitialMagal;

    const magalHairParts: Parameters<typeof mergeParts>[0] = [
      { geo: new THREE.SphereGeometry(0.328, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), pos: [0, 0.08, -0.02] },
      { geo: new THREE.DodecahedronGeometry(0.16, 0), pos: [-0.14, 0.24, 0.14] },
      { geo: new THREE.DodecahedronGeometry(0.17, 0), pos: [0.02, 0.27, 0.16] },
      { geo: new THREE.DodecahedronGeometry(0.15, 0), pos: [0.16, 0.22, 0.13] },
      { geo: new THREE.DodecahedronGeometry(0.18, 0), pos: [0, 0.28, -0.06] },
    ];
    const magalHairMesh = new THREE.Mesh(mergeParts(magalHairParts), magalHairMat);
    magalHairMesh.castShadow = true;
    tagPart(magalHairMesh, 'head');
    magalHeadGroup.add(addNormalOutline(magalHairMesh, 0.016));

    const glassesGeo = mergeParts([
      { geo: new THREE.TorusGeometry(0.075, 0.011, 6, 12), pos: [-0.105, 0.015, 0.305] },
      { geo: new THREE.TorusGeometry(0.075, 0.011, 6, 12), pos: [0.105, 0.015, 0.305] },
      { geo: new THREE.BoxGeometry(0.07, 0.014, 0.014), pos: [0, 0.025, 0.305] },
      { geo: new THREE.BoxGeometry(0.012, 0.014, 0.24), pos: [-0.185, 0.02, 0.19] },
      { geo: new THREE.BoxGeometry(0.012, 0.014, 0.24), pos: [0.185, 0.02, 0.19] },
    ]);
    const glassesMesh = new THREE.Mesh(glassesGeo, glassesFrameMat);
    tagPart(glassesMesh, 'head', { isSecondary: true });
    magalHeadGroup.add(glassesMesh);

    const goateeGeo = mergeParts([
      { geo: new THREE.BoxGeometry(0.16, 0.028, 0.04), pos: [0, -0.085, 0.285] },
      { geo: new THREE.BoxGeometry(0.13, 0.075, 0.05), pos: [0, -0.21, 0.245] },
    ]);
    const goateeMesh = new THREE.Mesh(goateeGeo, beardMat);
    tagPart(goateeMesh, 'head', { isSecondary: true });
    magalHeadGroup.add(goateeMesh);
    head.add(magalHeadGroup);

    // --- 3. BRAÇOS (Pele + Mangas Oversized quando Torso Magalhães equipado) ---
    const lA = buildArticulatedLimb(skinMat, skinMat, skinMat, 0.21, 0.165, 0.135, 1.04, false, false, 'body', {
      upperIsSkin: true,
      lowerIsSkin: true,
      endIsSkin: true,
    });
    const rA = buildArticulatedLimb(skinMat, skinMat, skinMat, 0.21, 0.165, 0.135, 1.04, false, true, 'body', {
      upperIsSkin: true,
      lowerIsSkin: true,
      endIsSkin: true,
    });
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    leftArm.position.set(-0.75, 2.06, 0);
    rightArm.position.set(0.75, 2.06, 0);
    body.add(leftArm, rightArm);

    for (const armGrp of [leftArm, rightArm]) {
      const sleeveGeo = new THREE.CylinderGeometry(0.228, 0.21, 0.44, 12);
      const sleeveMesh = new THREE.Mesh(sleeveGeo, shirtMat);
      sleeveMesh.position.y = -0.2;
      tagPart(sleeveMesh, 'torso', { variant: 'magal' });
      const sleeveOutlined = addNormalOutline(sleeveMesh, 0.018);
      tagPart(sleeveOutlined, 'torso', { variant: 'magal' });
      sleeveOutlined.visible = isInitialMagal;
      armGrp.add(sleeveOutlined);
    }

    // --- 4. ARMA PADRÃO (BISENTO) vs ARMA MAGALHÃES (BARRA OLÍMPICA) ---
    const bisento = new THREE.Group();
    tagPart(bisento, 'weapon', { variant: 'default' });
    bisento.visible = !isInitialMagal;

    const poleGeo = mergeParts([
      { geo: new THREE.CylinderGeometry(0.045, 0.045, 2.55, 10), pos: [0, 0.35, 0] },
      { geo: new THREE.TorusGeometry(0.14, 0.04, 8, 14), pos: [0, 1.56, 0] },
    ]);
    const poleMesh = new THREE.Mesh(poleGeo, goldMat);
    tagPart(poleMesh, 'weapon', { isSecondary: true });

    const bladeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.58, 0),
      new THREE.Vector3(0, 1.88, 0.1),
      new THREE.Vector3(0, 2.22, 0.02),
      new THREE.Vector3(0, 2.48, -0.18),
    ]);
    const bladeMesh = new THREE.Mesh(
      new THREE.TubeGeometry(bladeCurve, 14, 0.085, 6, false),
      toonMat(0xf1f5f9, 0x94a3b8, 0.28)
    );
    bladeMesh.scale.set(0.35, 1.0, 1.2);
    tagPart(bladeMesh, 'weapon');

    const tasselPivot = new THREE.Group();
    tasselPivot.position.set(0, 1.5, 0.08);
    const tasselMesh = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 8), sashMat);
    tasselMesh.position.y = -0.16;
    tagPart(tasselMesh, 'weapon', { isSecondary: true });
    tasselPivot.add(tasselMesh);
    springs.push(new SpringBone(tasselPivot, { axis: 'x', restAngle: 0.1, stiffness: 70, damping: 7, minAngle: -0.6, maxAngle: 0.8 }));

    bisento.add(addNormalOutline(poleMesh, 0.016), addNormalOutline(bladeMesh, 0.016), tasselPivot);
    bisento.position.set(0, -0.48, 0.1);
    bisento.rotation.set(0.95, 0, -0.22);
    rightForearm.add(bisento);

    // Barra Olímpica de Supino (Magalhães)
    const barbell = new THREE.Group();
    tagPart(barbell, 'weapon', { variant: 'magal' });
    barbell.visible = isInitialMagal;

    const barMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 2.65, 10), chromeMat);
    barMesh.position.y = 0.55;
    tagPart(barMesh, 'weapon');

    const platesGeo = mergeParts([
      { geo: new THREE.CylinderGeometry(0.32, 0.32, 0.09, 14), pos: [0, 1.62, 0] },
      { geo: new THREE.CylinderGeometry(0.28, 0.28, 0.08, 14), pos: [0, 1.74, 0] },
      { geo: new THREE.CylinderGeometry(0.32, 0.32, 0.09, 14), pos: [0, -0.52, 0] },
      { geo: new THREE.CylinderGeometry(0.28, 0.28, 0.08, 14), pos: [0, -0.64, 0] },
    ]);
    const platesMesh = new THREE.Mesh(platesGeo, plateMat);
    tagPart(platesMesh, 'weapon', { isSecondary: true });
    barbell.add(addNormalOutline(barMesh, 0.014), addNormalOutline(platesMesh, 0.018));
    barbell.position.set(0, -0.48, 0.1);
    barbell.rotation.set(0.95, 0, -0.22);
    rightForearm.add(barbell);
    weapon = bisento;

    // Bolhas de tremor Gura-Gura nos punhos no Awakening
    const qMat = createEnergyShaderMaterial(0x7dd3fc, 0xffffff, 1.45, THREE.DoubleSide);
    qMat.uniforms.uOpacity.value = 0.78;
    const qGeo = new THREE.SphereGeometry(0.38, 18, 14);
    const qL = new THREE.Mesh(qGeo, qMat);
    qL.position.set(0, -0.48, 0.02);
    qL.visible = false;
    leftForearm.add(qL);
    const qR = new THREE.Mesh(qGeo, qMat);
    qR.position.set(0, -0.48, 0.02);
    qR.visible = false;
    rightForearm.add(qR);
    quakeFists = [qL, qR];

    // --- 5. PERNAS PADRÃO (Calça + Bota) vs CORPO MAGALHÃES (Bermuda + Tênis) ---
    const lL = buildArticulatedLimb(pantsMat, pantsMat, leatherBoot, 0.195, 0.155, 0.135, 0.98, true, false, 'body', {
      endIsSecondary: true,
    });
    const rL = buildArticulatedLimb(pantsMat, pantsMat, leatherBoot, 0.195, 0.155, 0.135, 0.98, true, true, 'body', {
      endIsSecondary: true,
    });
    leftLeg = lL.upperGroup; leftShin = lL.lowerGroup;
    rightLeg = rL.upperGroup; rightShin = rL.lowerGroup;
    leftLeg.position.set(-0.27, 0.98, 0);
    rightLeg.position.set(0.27, 0.98, 0);
    tagPart(leftLeg, 'body', { variant: 'default' });
    tagPart(rightLeg, 'body', { variant: 'default' });
    leftLeg.visible = !isInitialMagal;
    rightLeg.visible = !isInitialMagal;
    body.add(leftLeg, rightLeg);

    // Pernas Magalhães sobrepostas (sincronizadas no updateVisuals)
    const lLMagal = buildArticulatedLimb(shortsMat, skinMat, gymShoeMat, 0.195, 0.15, 0.13, 0.98, true, false, 'body', {
      lowerIsSkin: true,
      endIsSecondary: true,
    });
    const rLMagal = buildArticulatedLimb(shortsMat, skinMat, gymShoeMat, 0.195, 0.15, 0.13, 0.98, true, true, 'body', {
      lowerIsSkin: true,
      endIsSecondary: true,
    });
    lLMagal.upperGroup.position.set(-0.27, 0.98, 0);
    rLMagal.upperGroup.position.set(0.27, 0.98, 0);
    tagPart(lLMagal.upperGroup, 'body', { variant: 'magal' });
    tagPart(rLMagal.upperGroup, 'body', { variant: 'magal' });
    lLMagal.upperGroup.visible = isInitialMagal;
    rLMagal.upperGroup.visible = isInitialMagal;
    body.add(lLMagal.upperGroup, rLMagal.upperGroup);

    // Espelha rotação das pernas principais nas pernas Magalhães
    const syncMagalLegs = () => {
      lLMagal.upperGroup.rotation.copy(leftLeg.rotation);
      lLMagal.lowerGroup.rotation.copy(leftShin.rotation);
      rLMagal.upperGroup.rotation.copy(rightLeg.rotation);
      rLMagal.lowerGroup.rotation.copy(rightShin.rotation);
    };
    awakeningExtras.push({ userData: { syncMagalLegs } } as unknown as THREE.Object3D);
  } else if (id === 'itadori') {
    const hoodieMat = toonMat(0x1b1d24, 0x090a0f, 0.08, THREE.FrontSide, true);
    const hoodieInnerMat = toonMat(0x4b5563, 0x000000, 0, THREE.DoubleSide, true);
    const zipperMat = toonMat(0x9ca3af, 0x374151, 0.15, THREE.FrontSide, true);
    const redAccentMat = toonMat(0xdc2626, 0x7f1d1d, 0.25, THREE.FrontSide, true);
    const pantsMat = toonMat(0x14161c, 0x000000, 0, THREE.FrontSide, true);
    const sneakerMat = toonMat(0xdc2626, 0x450a0a, 0.1, THREE.FrontSide, true);
    const pinkHairMat = toonMat(0xf29ca3, 0x9d174d, 0.12, THREE.FrontSide, true);
    const undercutMat = toonMat(0x18181b, 0x000000, 0, THREE.FrontSide, true);

    const kimonoMat = toonMat(0xeef2f6, 0x334155, 0.06, THREE.DoubleSide, true);
    const navyTrimMat = toonMat(0x171d2e, 0x090d16, 0.12, THREE.DoubleSide, true);
    const tattooMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const sukunaEyeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const clawMat = toonMat(0x0f0f12, 0x450a0a, 0.2, THREE.FrontSide, true);

    const itadoriTorsoGroup = new THREE.Group();
    const hoodiePts = [
      new THREE.Vector2(0.0, 1.02),
      new THREE.Vector2(0.36, 1.02),
      new THREE.Vector2(0.33, 1.32),
      new THREE.Vector2(0.46, 1.9),
      new THREE.Vector2(0.42, 2.02),
      new THREE.Vector2(0.22, 2.08),
      new THREE.Vector2(0.0, 2.08),
    ];
    const hoodieGeo = new THREE.LatheGeometry(hoodiePts, 8);
    hoodieGeo.scale(1.06, 1.0, 0.66);
    const hoodieMesh = new THREE.Mesh(hoodieGeo, hoodieMat);
    hoodieMesh.castShadow = true;
    tagPart(hoodieMesh, 'torso');
    itadoriTorsoGroup.add(addNormalOutline(hoodieMesh, 0.02));

    const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.96, 0.04), zipperMat);
    zipper.position.set(0, 1.54, 0.295);
    tagPart(zipper, 'torso', { isSecondary: true });
    itadoriTorsoGroup.add(zipper);

    const hoodOuterGeo = new THREE.CylinderGeometry(0.36, 0.3, 0.28, 8, 1, true);
    hoodOuterGeo.scale(1.12, 1.0, 0.92);
    const hoodOuter = new THREE.Mesh(hoodOuterGeo, hoodieMat);
    hoodOuter.position.set(0, 2.12, -0.04);
    tagPart(hoodOuter, 'torso');
    const hoodInner = new THREE.Mesh(hoodOuterGeo, hoodieInnerMat);
    hoodInner.scale.set(0.94, 0.96, 0.94);
    hoodInner.position.set(0, 2.12, -0.04);
    tagPart(hoodInner, 'torso', { isSecondary: true });
    const drawstringsGeo = mergeParts([
      { geo: new THREE.TorusGeometry(0.032, 0.011, 5, 8), pos: [-0.1, 1.98, 0.27] },
      { geo: new THREE.TorusGeometry(0.032, 0.011, 5, 8), pos: [0.1, 1.98, 0.27] },
    ]);
    const drawstrings = new THREE.Mesh(drawstringsGeo, redAccentMat);
    tagPart(drawstrings, 'torso', { isSecondary: true });
    itadoriTorsoGroup.add(addNormalOutline(hoodOuter, 0.018), hoodInner, drawstrings);
    body.add(itadoriTorsoGroup);
    baseFormParts.push(itadoriTorsoGroup);

    const sukunaTorsoGroup = new THREE.Group();
    const kimonoGeo = new THREE.LatheGeometry(hoodiePts, 8);
    kimonoGeo.scale(1.09, 1.0, 0.68);
    const kimonoMesh = new THREE.Mesh(kimonoGeo, kimonoMat);
    kimonoMesh.castShadow = true;
    tagPart(kimonoMesh, 'torso');
    sukunaTorsoGroup.add(addNormalOutline(kimonoMesh, 0.02));

    const lapelGeo = mergeParts([
      { geo: new THREE.BoxGeometry(0.11, 0.95, 0.08), pos: [0.06, 1.58, 0.28], rot: [0, 0, -0.34] },
      { geo: new THREE.CylinderGeometry(0.38, 0.39, 0.24, 8), pos: [0, 1.15, 0], scale: [1.1, 1, 0.72] },
    ]);
    const lapelMesh = new THREE.Mesh(lapelGeo, navyTrimMat);
    tagPart(lapelMesh, 'torso', { isSecondary: true });
    sukunaTorsoGroup.add(addNormalOutline(lapelMesh, 0.018));

    const scarfGeo = mergeParts([
      { geo: new THREE.TorusGeometry(0.28, 0.085, 6, 8), pos: [0, 2.08, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(0.25, 0.075, 6, 8), pos: [0, 2.18, -0.01], rot: [Math.PI / 2, 0, 0.1] },
    ]);
    const scarfMesh = new THREE.Mesh(scarfGeo, navyTrimMat);
    tagPart(scarfMesh, 'torso', { isSecondary: true });
    sukunaTorsoGroup.add(addNormalOutline(scarfMesh, 0.018));

    const kimonoSkirtPivot = new THREE.Group();
    kimonoSkirtPivot.position.set(0, 1.08, 0);
    const kimonoSkirtGeo = new THREE.CylinderGeometry(0.38, 0.56, 0.92, 8, 1, true);
    kimonoSkirtGeo.scale(1.08, 1.0, 0.7);
    const kimonoSkirtMesh = new THREE.Mesh(kimonoSkirtGeo, kimonoMat);
    kimonoSkirtMesh.position.y = -0.45;
    kimonoSkirtMesh.castShadow = true;
    tagPart(kimonoSkirtMesh, 'torso');

    const sashTail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.88, 0.04), navyTrimMat);
    sashTail.position.set(-0.08, -0.44, 0.34);
    sashTail.rotation.z = 0.08;
    tagPart(sashTail, 'torso', { isSecondary: true });
    kimonoSkirtPivot.add(addNormalOutline(kimonoSkirtMesh, 0.02), addNormalOutline(sashTail, 0.014));
    sukunaTorsoGroup.add(kimonoSkirtPivot);
    springs.push(
      new SpringBone(kimonoSkirtPivot, { axis: 'x', restAngle: 0.04, stiffness: 65, damping: 9, minAngle: -0.25, maxAngle: 0.4 })
    );

    sukunaTorsoGroup.visible = false;
    body.add(sukunaTorsoGroup);
    awakenedFormParts.push(sukunaTorsoGroup);

    const { headGroup } = buildAnimeHead('itadori', skinMat, 0x92400e, 0.295, true);
    head = headGroup;
    head.position.set(0, 2.44, 0);
    body.add(head);

    const undercut = new THREE.Mesh(
      new THREE.SphereGeometry(0.298, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      undercutMat
    );
    undercut.position.set(0, 0.05, -0.02);
    tagPart(undercut, 'head', { isSecondary: true });
    head.add(undercut);

    const itadoriHairParts: Parameters<typeof mergeParts>[0] = [
      { geo: new THREE.SphereGeometry(0.312, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.44), pos: [0, 0.11, -0.01] },
    ];
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      itadoriHairParts.push({
        geo: new THREE.ConeGeometry(0.11, 0.34, 4),
        pos: [Math.cos(angle) * 0.19, 0.3 + (i % 2) * 0.05, Math.sin(angle) * 0.19 - 0.01],
        rot: [Math.sin(angle) * 0.58, 0, -Math.cos(angle) * 0.58],
      });
    }
    const itadoriHairRaw = new THREE.Mesh(mergeParts(itadoriHairParts), pinkHairMat);
    tagPart(itadoriHairRaw, 'head');
    const itadoriHair = addNormalOutline(itadoriHairRaw, 0.016);
    itadoriHair.castShadow = true;
    head.add(itadoriHair);
    baseFormParts.push(itadoriHair);

    const sukunaHeadGroup = new THREE.Group();
    const sukunaHairParts: Parameters<typeof mergeParts>[0] = [
      { geo: new THREE.SphereGeometry(0.31, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), pos: [0, 0.12, -0.03] },
    ];
    for (let i = 0; i < 11; i++) {
      const spread = ((i / 10) - 0.5) * 2.2;
      sukunaHairParts.push({
        geo: new THREE.ConeGeometry(0.115, 0.42, 4),
        pos: [Math.sin(spread) * 0.22, 0.33 + (1 - Math.abs(spread) * 0.3) * 0.08, -0.08 - Math.cos(spread) * 0.12],
        rot: [-0.85, 0, -spread * 0.45],
      });
    }
    const sukunaHairRaw = new THREE.Mesh(mergeParts(sukunaHairParts), pinkHairMat);
    tagPart(sukunaHairRaw, 'head');
    const sukunaHair = addNormalOutline(sukunaHairRaw, 0.016);
    sukunaHair.castShadow = true;
    sukunaHeadGroup.add(sukunaHair);

    const marksGeo = mergeParts([
      { geo: new THREE.BoxGeometry(0.18, 0.025, 0.02), pos: [0, 0.13, 0.285] },
      { geo: new THREE.BoxGeometry(0.14, 0.022, 0.02), pos: [0, 0.03, 0.295] },
      { geo: new THREE.BoxGeometry(0.14, 0.022, 0.02), pos: [-0.15, -0.06, 0.25], rot: [0, -0.45, -0.25] },
      { geo: new THREE.BoxGeometry(0.14, 0.022, 0.02), pos: [0.15, -0.06, 0.25], rot: [0, 0.45, 0.25] },
    ]);
    const extraEyesGeo = mergeParts([
      { geo: new THREE.SphereGeometry(0.028, 6, 6), pos: [-0.11, -0.045, 0.285], scale: [1.3, 0.55, 0.4] },
      { geo: new THREE.SphereGeometry(0.028, 6, 6), pos: [0.11, -0.045, 0.285], scale: [1.3, 0.55, 0.4] },
    ]);
    const marksMesh = new THREE.Mesh(marksGeo, tattooMat);
    tagPart(marksMesh, 'head', { isSecondary: true });
    sukunaHeadGroup.add(marksMesh, new THREE.Mesh(extraEyesGeo, sukunaEyeMat));
    sukunaHeadGroup.visible = false;
    head.add(sukunaHeadGroup);
    awakenedFormParts.push(sukunaHeadGroup);

    const lA = buildTekkenLimb(hoodieMat, skinMat, skinMat, 0.14, 0.11, 0.09, 0.94, false, false, 'body', {
      upperSlot: 'torso',
      lowerIsSkin: true,
      endIsSkin: true,
    });
    const rA = buildTekkenLimb(hoodieMat, skinMat, skinMat, 0.14, 0.11, 0.09, 0.94, false, true, 'body', {
      upperSlot: 'torso',
      lowerIsSkin: true,
      endIsSkin: true,
    });
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    leftArm.position.set(-0.49, 1.94, 0);
    rightArm.position.set(0.49, 1.94, 0);
    body.add(leftArm, rightArm);
    baseFormParts.push(lA.upperMesh, rA.upperMesh);

    // Aura de energia amaldiçoada nos punhos (slot: weapon)
    for (const forearm of [leftForearm, rightForearm]) {
      const fistEnergy = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending })
      );
      fistEnergy.position.set(0, -0.44, 0.03);
      fistEnergy.visible = false;
      tagPart(fistEnergy, 'weapon', { energyOnlyWhenEquipped: true });
      forearm.add(fistEnergy);
      if (forearm === rightForearm) weapon = fistEnergy;
    }

    const makeSukunaSleeve = (armGroup: THREE.Group, forearmGroup: THREE.Group) => {
      const upperRaw = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.23, 0.48, 6), kimonoMat);
      tagPart(upperRaw, 'torso');
      const upperSleeve = addNormalOutline(upperRaw, 0.018);
      upperSleeve.position.y = -0.23;
      upperSleeve.castShadow = true;
      upperSleeve.visible = false;
      armGroup.add(upperSleeve);
      awakenedFormParts.push(upperSleeve);

      const cuffRaw = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.3, 6, 1, true), kimonoMat);
      tagPart(cuffRaw, 'torso');
      const wideCuff = addNormalOutline(cuffRaw, 0.016);
      wideCuff.position.y = -0.14;
      wideCuff.visible = false;
      forearmGroup.add(wideCuff);
      awakenedFormParts.push(wideCuff);

      const wristMark = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.016, 5, 8), tattooMat);
      wristMark.rotation.x = Math.PI / 2;
      wristMark.position.y = -0.34;
      wristMark.visible = false;
      tagPart(wristMark, 'body', { isSecondary: true });
      forearmGroup.add(wristMark);
      awakenedFormParts.push(wristMark);

      const clawMesh = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 5), clawMat);
      clawMesh.rotation.x = Math.PI;
      clawMesh.position.set(0, -0.5, 0.02);
      clawMesh.visible = false;
      tagPart(clawMesh, 'body', { isSecondary: true });
      forearmGroup.add(clawMesh);
      awakenedFormParts.push(clawMesh);
    };
    makeSukunaSleeve(leftArm, leftForearm);
    makeSukunaSleeve(rightArm, rightForearm);

    const lL = buildTekkenLimb(pantsMat, pantsMat, sneakerMat, 0.155, 0.125, 0.105, 0.96, true, false, 'body', {
      endIsSecondary: true,
    });
    const rL = buildTekkenLimb(pantsMat, pantsMat, sneakerMat, 0.155, 0.125, 0.105, 0.96, true, true, 'body', {
      endIsSecondary: true,
    });
    leftLeg = lL.upperGroup; leftShin = lL.lowerGroup;
    rightLeg = rL.upperGroup; rightShin = rL.lowerGroup;
    leftLeg.position.set(-0.2, 0.96, 0);
    rightLeg.position.set(0.2, 0.96, 0);
    body.add(leftLeg, rightLeg);
    baseFormParts.push(lL.endMesh, rL.endMesh);

    const makeSukunaSandal = (shinGroup: THREE.Group) => {
      const sandalGeo = mergeParts([
        { geo: new THREE.BoxGeometry(0.22, 0.06, 0.34), pos: [0, -0.45, 0.08] },
        { geo: new THREE.CylinderGeometry(0.11, 0.1, 0.14, 6), pos: [0, -0.36, 0] },
      ]);
      const sandalRaw = new THREE.Mesh(sandalGeo, navyTrimMat);
      tagPart(sandalRaw, 'body', { isSecondary: true });
      const sandal = addNormalOutline(sandalRaw, 0.016);
      sandal.visible = false;
      shinGroup.add(sandal);
      awakenedFormParts.push(sandal);
    };
    makeSukunaSandal(leftShin);
    makeSukunaSandal(rightShin);

    for (let i = 0; i < 2; i++) {
      const slashRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.32 + i * 0.28, 0.045, 6, 20),
        new THREE.MeshBasicMaterial({
          color: i === 0 ? 0xef4444 : 0x18181b,
          transparent: true,
          opacity: 0.85,
          blending: i === 0 ? THREE.AdditiveBlending : THREE.NormalBlending,
        })
      );
      slashRing.position.y = 1.55;
      slashRing.rotation.x = Math.PI / 2.6 + i * 0.85;
      if (i === 0) tagPart(slashRing, 'weapon');
      auraGroup.add(slashRing);
      awakeningExtras.push(slashRing);
    }
  } else {
    // SIMON (Tengen Toppa Gurren Lagann)
    const jacketMat = toonMat(0x2563eb, 0x1e3a8a, 0.14);
    const capeMat = toonMat(0xdc2626, 0x7f1d1d, 0.2, THREE.DoubleSide);
    const goldMat = toonMat(0xfacc15, 0xca8a04, 0.28);
    const hairMat = toonMat(0x1e3a8a, 0x1d4ed8, 0.16);
    const glassesMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const drillMat = toonMat(0x10b981, 0x059669, 0.8);

    const torsoPts = [
      new THREE.Vector2(0.0, 1.0),
      new THREE.Vector2(0.35, 1.0),
      new THREE.Vector2(0.32, 1.35),
      new THREE.Vector2(0.45, 1.9),
      new THREE.Vector2(0.42, 2.0),
      new THREE.Vector2(0.24, 2.04),
      new THREE.Vector2(0.0, 2.04),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 16);
    torsoGeo.scale(1.04, 1.0, 0.65);
    const torsoMesh = new THREE.Mesh(torsoGeo, jacketMat);
    torsoMesh.castShadow = true;
    tagPart(torsoMesh, 'torso');
    body.add(addNormalOutline(torsoMesh, 0.02));

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.25, 0.16, 14, 1, true), capeMat);
    collar.position.y = 2.06;
    tagPart(collar, 'torso', { isSecondary: true });
    body.add(collar);

    const coreDrill = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.24, 8), drillMat);
    coreDrill.rotation.x = Math.PI;
    coreDrill.position.set(0, 1.66, 0.29);
    tagPart(coreDrill, 'weapon');
    body.add(coreDrill);

    const capePivot = new THREE.Group();
    capePivot.position.set(0, 2.02, -0.18);
    const capeGeo = new THREE.CylinderGeometry(0.42, 0.86, 1.56, 16, 1, true, Math.PI * 0.66, Math.PI * 0.68);
    const capeMesh = new THREE.Mesh(capeGeo, capeMat);
    capeMesh.position.set(0, -0.78, 0.16);
    capeMesh.castShadow = true;
    tagPart(capeMesh, 'torso', { isSecondary: true });
    capePivot.add(addNormalOutline(capeMesh, 0.02));

    const trimGeo = new THREE.CylinderGeometry(0.855, 0.875, 0.09, 16, 1, true, Math.PI * 0.66, Math.PI * 0.68);
    const trimMesh = new THREE.Mesh(trimGeo, goldMat);
    trimMesh.position.set(0, -1.52, 0.16);
    tagPart(trimMesh, 'torso', { isSecondary: true });
    capePivot.add(trimMesh);

    body.add(capePivot);
    springs.push(new SpringBone(capePivot, { axis: 'x', restAngle: 0.1, stiffness: 52, damping: 7.5, minAngle: -0.1, maxAngle: 0.72 }));

    const { headGroup } = buildAnimeHead('simon', skinMat, 0x10b981, 0.29);
    head = headGroup;
    head.position.set(0, 2.38, 0);
    body.add(head);

    const glassesGeo = mergeParts([
      { geo: new THREE.ConeGeometry(0.13, 0.36, 3), pos: [-0.17, 0.025, 0.285], rot: [0, 0, Math.PI * 0.36] },
      { geo: new THREE.ConeGeometry(0.13, 0.36, 3), pos: [0.17, 0.025, 0.285], rot: [0, 0, -Math.PI * 0.36] },
    ]);
    const glassesMesh = new THREE.Mesh(glassesGeo, glassesMat);
    tagPart(glassesMesh, 'head', { isSecondary: true });
    head.add(addNormalOutline(glassesMesh, 0.012));

    const hairParts: Parameters<typeof mergeParts>[0] = [
      { geo: new THREE.SphereGeometry(0.305, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), pos: [0, 0.1, -0.01] },
    ];
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      hairParts.push({
        geo: new THREE.ConeGeometry(0.11, 0.38, 5),
        pos: [Math.cos(angle) * 0.2, 0.3 + (i % 2) * 0.07, Math.sin(angle) * 0.2 - 0.02],
        rot: [Math.sin(angle) * 0.65, 0, -Math.cos(angle) * 0.65],
      });
    }
    const hairMesh = new THREE.Mesh(mergeParts(hairParts), hairMat);
    hairMesh.castShadow = true;
    tagPart(hairMesh, 'head');
    head.add(addNormalOutline(hairMesh, 0.018));

    const lA = buildArticulatedLimb(jacketMat, jacketMat, bootMat, 0.135, 0.11, 0.09, 0.9, false, false, 'body', {
      endIsSecondary: true,
    });
    const rA = buildArticulatedLimb(jacketMat, jacketMat, bootMat, 0.135, 0.11, 0.09, 0.9, false, true, 'body', {
      endIsSecondary: true,
    });
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    leftArm.position.set(-0.48, 1.9, 0);
    rightArm.position.set(0.48, 1.9, 0);
    body.add(leftArm, rightArm);

    const drillGroup = new THREE.Group();
    const drillCone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.78, 10), drillMat);
    drillCone.rotation.x = Math.PI;
    drillCone.position.y = -0.39;
    tagPart(drillCone, 'weapon');
    drillGroup.add(addNormalOutline(drillCone, 0.016));

    const drillRingsGeo = mergeParts([
      { geo: new THREE.TorusGeometry(0.2, 0.028, 6, 14), pos: [0, -0.1, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(0.15, 0.024, 6, 14), pos: [0, -0.32, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(0.09, 0.02, 6, 14), pos: [0, -0.54, 0], rot: [Math.PI / 2, 0, 0] },
    ]);
    const drillRingsMesh = new THREE.Mesh(
      drillRingsGeo,
      new THREE.MeshBasicMaterial({ color: 0x6ee7b7, blending: THREE.AdditiveBlending })
    );
    tagPart(drillRingsMesh, 'weapon', { isSecondary: true });
    drillGroup.add(drillRingsMesh);
    drillGroup.position.set(0, -0.44, 0.04);
    rightForearm.add(drillGroup);
    spiralDrill = drillGroup;
    weapon = drillGroup;

    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.4 + i * 0.32, 0.055, 8, 24),
        new THREE.MeshBasicMaterial({
          color: 0x34d399,
          transparent: true,
          opacity: 0.8,
          blending: THREE.AdditiveBlending,
        })
      );
      ring.position.y = 1.6;
      ring.rotation.x = Math.PI / 3 + i * 0.7;
      tagPart(ring, 'weapon');
      auraGroup.add(ring);
      awakeningExtras.push(ring);
    }

    const lL = buildArticulatedLimb(toonMat(0x111827), toonMat(0x111827), capeMat, 0.145, 0.12, 0.1, 0.96, true, false, 'body', {
      endIsSecondary: true,
    });
    const rL = buildArticulatedLimb(toonMat(0x111827), toonMat(0x111827), capeMat, 0.145, 0.12, 0.1, 0.96, true, true, 'body', {
      endIsSecondary: true,
    });
    leftLeg = lL.upperGroup; leftShin = lL.lowerGroup;
    rightLeg = rL.upperGroup; rightShin = rL.lowerGroup;
    leftLeg.position.set(-0.19, 0.96, 0);
    rightLeg.position.set(0.19, 0.96, 0);
    body.add(leftLeg, rightLeg);
  }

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
    auraGroup,
    weapon,
    blindfold,
    sixEyes,
    quakeFists,
    spiralDrill,
    awakeningExtras,
    setAwakened(active: boolean) {
      auraGroup.visible = active;
      if (blindfold && sixEyes) {
        blindfold.visible = !active;
        sixEyes.visible = active;
      }
      if (quakeFists) {
        quakeFists.forEach((q) => (q.visible = active));
      }
      if (spiralDrill) {
        spiralDrill.scale.setScalar(active ? 1.55 : 1.0);
      }
      for (const p of baseFormParts) p.visible = !active;
      for (const p of awakenedFormParts) p.visible = active;
    },
    updateVisuals(dt: number, elapsed: number, awakened: boolean) {
      for (const s of springs) {
        s.update(dt, elapsed, awakened ? 1.0 : 0.25);
      }

      // Sincroniza pernas Magalhães caso estejam visíveis
      for (const extra of awakeningExtras) {
        if (typeof extra.userData?.syncMagalLegs === 'function') {
          extra.userData.syncMagalLegs();
        }
      }

      if (spiralDrill) {
        spiralDrill.rotation.y += dt * (awakened ? 22 : 9);
      }
      if (quakeFists && quakeFists.length > 0) {
        const qShader = (quakeFists[0] as THREE.Mesh).material as THREE.ShaderMaterial;
        if (qShader.uniforms?.uTime) {
          qShader.uniforms.uTime.value = elapsed * 1.4;
        }
      }
      if (awakened) {
        auraRing.rotation.z += dt * 3.5;
        auraShell.rotation.y -= dt * 2.5;
        const pulse = 1 + Math.sin(elapsed * 12) * 0.08;
        auraShell.scale.set(pulse, 1, pulse);
        if (id === 'gojo' && awakeningExtras.length >= 3) {
          awakeningExtras[0].position.set(
            Math.cos(elapsed * 3.5) * 1.3,
            2.15 + Math.sin(elapsed * 5) * 0.2,
            Math.sin(elapsed * 3.5) * 1.3
          );
          awakeningExtras[1].position.set(
            Math.cos(elapsed * 3.5 + Math.PI) * 1.3,
            2.15 + Math.cos(elapsed * 5) * 0.2,
            Math.sin(elapsed * 3.5 + Math.PI) * 1.3
          );
          awakeningExtras[2].rotation.z += dt * 3;
        }
        if (id === 'simon' || id === 'itadori') {
          awakeningExtras.forEach((ring, i) => {
            ring.rotation.z += dt * (4.5 + i * 2);
            ring.rotation.y += dt * (2.5 - i);
          });
        }
        if (quakeFists) {
          quakeFists.forEach((q) => {
            q.rotation.x += dt * 5;
            q.rotation.y += dt * 6;
          });
        }
      }
    },
  };
}
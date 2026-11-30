import * as THREE from 'three';
import { FighterId } from '../types';
import { createFaceDecalTexture, getToonGradient } from '../textures';
import {
  addNormalOutline,
  createSculptedHandGeometry,
  mergeParts,
  SpringBone,
} from '../techArt';
import { createEnergyShaderMaterial } from '../vfxShaders';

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

/**
- E + G: Builds a 2-bone articulated limb with merged segment geometries + sculpted 4-finger/thumb hand or boot.
- Keeps draw calls ultra-low (~4 draw calls per limb including normal-extruded outlines!).
 */
function buildArticulatedLimb(
  upperMat: THREE.Material,
  lowerMat: THREE.Material,
  endMat: THREE.Material,
  rTop: number,
  rMid: number,
  rBot: number,
  len: number,
  isLeg: boolean,
  isRight: boolean
): { upperGroup: THREE.Group; lowerGroup: THREE.Group } {
  const upperGroup = new THREE.Group();
  const half = len * 0.5;

  // Merge shoulder/hip joint + upper segment into 1 mesh
  const upperGeo = mergeParts([
    { geo: new THREE.SphereGeometry(rTop * 1.06, 10, 8), pos: [0, 0, 0] },
    { geo: new THREE.CylinderGeometry(rTop, rMid, half, 12), pos: [0, -half * 0.5, 0] },
  ]);
  const upperMesh = new THREE.Mesh(upperGeo, upperMat);
  upperMesh.castShadow = true;
  upperGroup.add(addNormalOutline(upperMesh, 0.02));

  // Elbow / Knee joint pivot
  const lowerGroup = new THREE.Group();
  lowerGroup.position.y = -half;
  upperGroup.add(lowerGroup);

  const lowerGeo = mergeParts([
    { geo: new THREE.SphereGeometry(rMid * 1.02, 10, 8), pos: [0, 0, 0] },
    { geo: new THREE.CylinderGeometry(rMid, rBot, half * 0.88, 12), pos: [0, -half * 0.44, 0] },
  ]);
  const lowerMesh = new THREE.Mesh(lowerGeo, lowerMat);
  lowerMesh.castShadow = true;
  lowerGroup.add(addNormalOutline(lowerMesh, 0.02));

  if (isLeg) {
    const bootGeo = mergeParts([
      { geo: new THREE.CylinderGeometry(rBot * 1.22, rBot * 1.1, 0.14, 10), pos: [0, -half * 0.72, 0] },
      { geo: new THREE.CapsuleGeometry(rBot * 1.12, 0.22, 6, 10), pos: [0, -half * 0.92, 0.11], rot: [Math.PI / 2, 0, 0] },
    ]);
    const bootMesh = new THREE.Mesh(bootGeo, endMat);
    bootMesh.castShadow = true;
    lowerGroup.add(addNormalOutline(bootMesh, 0.02));
  } else {
    // Sculpted anime hand (palm + 4 fingers + thumb) merged into 1 mesh!
    const handScale = rBot / 0.095;
    const handGeo = createSculptedHandGeometry(handScale, isRight);
    const handMesh = new THREE.Mesh(handGeo, endMat);
    handMesh.position.y = -half * 0.88;
    handMesh.castShadow = true;
    lowerGroup.add(addNormalOutline(handMesh, 0.016));
  }

  return { upperGroup, lowerGroup };
}

/**
 * Retro PS1/PS2 Tekken-style angular low-poly limb (6-sided faceted segments + sharp silhouette).
 * Returns the groups AND the individual meshes so forms (Itadori -> Sukuna) can swap cleanly.
 */
function buildTekkenLimb(
  upperMat: THREE.Material,
  lowerMat: THREE.Material,
  endMat: THREE.Material,
  rTop: number,
  rMid: number,
  rBot: number,
  len: number,
  isLeg: boolean,
  isRight: boolean
): {
  upperGroup: THREE.Group;
  lowerGroup: THREE.Group;
  upperMesh: THREE.Object3D;
  lowerMesh: THREE.Object3D;
  endMesh: THREE.Object3D;
} {
  const upperGroup = new THREE.Group();
  const half = len * 0.5;

  // Faceted deltoid/hip + tapered hexagonal segment (classic Tekken 3 / PS2 silhouette)
  const upperGeo = mergeParts([
    { geo: new THREE.OctahedronGeometry(rTop * 1.08, 0), pos: [0, 0.01, 0], scale: [1.05, 0.95, 1.0] },
    { geo: new THREE.CylinderGeometry(rTop * 1.04, rMid * 0.96, half, 6), pos: [0, -half * 0.5, 0] },
  ]);
  const upperMesh = addNormalOutline(new THREE.Mesh(upperGeo, upperMat), 0.018);
  upperMesh.castShadow = true;
  upperGroup.add(upperMesh);

  const lowerGroup = new THREE.Group();
  lowerGroup.position.y = -half;
  upperGroup.add(lowerGroup);

  const lowerGeo = mergeParts([
    { geo: new THREE.OctahedronGeometry(rMid * 0.98, 0), pos: [0, 0, 0] },
    { geo: new THREE.CylinderGeometry(rMid * 1.05, rBot, half * 0.88, 6), pos: [0, -half * 0.44, 0] },
  ]);
  const lowerMesh = addNormalOutline(new THREE.Mesh(lowerGeo, lowerMat), 0.018);
  lowerMesh.castShadow = true;
  lowerGroup.add(lowerMesh);

  let endMesh: THREE.Object3D;
  if (isLeg) {
    // Angular fighting-game sneaker / foot
    const shoeGeo = mergeParts([
      { geo: new THREE.BoxGeometry(rBot * 2.1, 0.13, 0.34), pos: [0, -half * 0.91, 0.09] },
      { geo: new THREE.CylinderGeometry(rBot * 1.15, rBot * 1.08, 0.14, 6), pos: [0, -half * 0.76, 0] },
    ]);
    endMesh = addNormalOutline(new THREE.Mesh(shoeGeo, endMat), 0.018);
    endMesh.castShadow = true;
    lowerGroup.add(endMesh);
  } else {
    const handScale = rBot / 0.092;
    const handGeo = createSculptedHandGeometry(handScale, isRight);
    const hand = new THREE.Mesh(handGeo, endMat);
    hand.position.y = -half * 0.88;
    hand.castShadow = true;
    endMesh = addNormalOutline(hand, 0.015);
    lowerGroup.add(endMesh);
  }

  return { upperGroup, lowerGroup, upperMesh, lowerMesh, endMesh };
}

/**
- D: Builds a sculpted anime head with a curved 512x512 face decal plane + separate 3D eye meshes!
 */
function buildAnimeHead(
  id: FighterId,
  skinMat: THREE.Material,
  irisColor: number,
  radius = 0.3,
  angular = false
): { headGroup: THREE.Group; eyesGroup: THREE.Group } {
  const headGroup = new THREE.Group();

  // Sculpted head + jawline using LatheGeometry (narrower chin, fuller cranium!)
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
  headGroup.add(addNormalOutline(skull, 0.02));

  // Curved 512x512 Face Decal Plane hugging the front (+Z) of the face cleanly!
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
  headGroup.add(decalMesh);

  // Separate 3D Eye Meshes (white sclera + colored iris + pupil) cleanly below hairline/bandana!
  const eyesGroup = new THREE.Group();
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
    // Richer indigo Jujutsu uniform so silhouette & cel-shading pop cleanly!
    const suitMat = toonMat(0x24315e, 0x0f172a, 0.12);
    const coatSideMat = toonMat(0x24315e, 0x0f172a, 0.12, THREE.DoubleSide);
    const goldMat = toonMat(0xfbbf24, 0x92400e, 0.25);
    const hairMat = toonMat(0xf8fafc, 0xbae6fd, 0.22);
    const blindMat = toonMat(0x10131e);

    // Sculpted LatheGeometry Jujutsu Torso + High Collar merged!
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
    body.add(addNormalOutline(torsoMesh, 0.022));

    // Gold collar button
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 8), goldMat);
    button.position.set(0.09, 2.1, 0.23);
    body.add(button);

    // Lower flared Jujutsu coat skirt on a SpringBone (subtle secondary motion!)
    const coatPivot = new THREE.Group();
    coatPivot.position.set(0, 1.12, 0);
    const skirtGeo = new THREE.CylinderGeometry(0.35, 0.5, 0.52, 16, 1, true);
    skirtGeo.scale(1.06, 1.0, 0.68);
    const skirtMesh = new THREE.Mesh(skirtGeo, coatSideMat);
    skirtMesh.position.y = -0.24;
    coatPivot.add(addNormalOutline(skirtMesh, 0.02));
    body.add(coatPivot);
    springs.push(new SpringBone(coatPivot, { axis: 'x', restAngle: 0.04, stiffness: 80, damping: 10, minAngle: -0.25, maxAngle: 0.35 }));

    // Head + 512px Face Decal + 3D Six Eyes
    const { headGroup, eyesGroup } = buildAnimeHead('gojo', skinMat, 0x38bdf8, 0.3);
    head = headGroup;
    head.position.set(0, 2.46, 0);
    body.add(head);
    sixEyes = eyesGroup;
    sixEyes.visible = false;

    // Clean sleek black blindfold (zero hair spikes poking through!)
    const blindGeo = new THREE.CylinderGeometry(0.315, 0.305, 0.165, 18);
    blindfold = new THREE.Mesh(blindGeo, blindMat);
    blindfold.position.set(0, 0.02, 0.005);
    head.add(blindfold);

    // Sculpted layered spiky white anime hair — ALL MERGED into 1 single mesh, strictly ABOVE y = 0.12!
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
    hairPivot.add(addNormalOutline(hairMesh, 0.018));
    head.add(hairPivot);
    springs.push(new SpringBone(hairPivot, { axis: 'x', restAngle: 0, stiffness: 95, damping: 11, minAngle: -0.15, maxAngle: 0.18 }));

    // Articulated Limbs + Sculpted Hands
    const lA = buildArticulatedLimb(suitMat, suitMat, skinMat, 0.135, 0.11, 0.09, 0.96, false, false);
    const rA = buildArticulatedLimb(suitMat, suitMat, skinMat, 0.135, 0.11, 0.09, 0.96, false, true);
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    leftArm.position.set(-0.5, 1.96, 0);
    rightArm.position.set(0.5, 1.96, 0);
    body.add(leftArm, rightArm);

    const lL = buildArticulatedLimb(suitMat, suitMat, bootMat, 0.155, 0.125, 0.105, 0.98, true, false);
    const rL = buildArticulatedLimb(suitMat, suitMat, bootMat, 0.155, 0.125, 0.105, 0.98, true, true);
    leftLeg = lL.upperGroup; leftShin = lL.lowerGroup;
    rightLeg = rL.upperGroup; rightShin = rL.lowerGroup;
    leftLeg.position.set(-0.2, 0.98, 0);
    rightLeg.position.set(0.2, 0.98, 0);
    body.add(leftLeg, rightLeg);

    // Awakening extras: orbiting Blue & Red Cursed Energy orbs + Infinity ring
    const orbBlue = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 14), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    const orbRed = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 14), new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
    const infRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.35, 0.045, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending })
    );
    infRing.position.y = 1.6;
    infRing.rotation.x = Math.PI / 2.4;
    auraGroup.add(orbBlue, orbRed, infRing);
    awakeningExtras.push(orbBlue, orbRed, infRing);
  } else if (id === 'whitebeard' && skin === 'magalhaes') {
    // =========================================================================
    // SKIN BARBA BRANCA: MAGALHÃES (MODO ACADEMIA)
    // =========================================================================
    const shirtMat = toonMat(0xf1f5f9, 0x334155, 0.05, THREE.FrontSide, true);
    const shortsMat = toonMat(0x111827, 0x000000, 0, THREE.FrontSide, true);
    const gymShoeMat = toonMat(0x18181b, 0x09090b, 0.08, THREE.FrontSide, true);
    const hairMat = toonMat(0x1c1917, 0x000000, 0, THREE.FrontSide, true);
    const beardMat = toonMat(0x271c19, 0x000000, 0, THREE.FrontSide, true);
    const glassesFrameMat = toonMat(0x18181b);
    const chromeMat = toonMat(0xd1d5db, 0x64748b, 0.25);
    const plateMat = toonMat(0x1f2937, 0x000000, 0, THREE.FrontSide, true);

    // Torso atlético de camiseta branca
    const torsoPts = [
      new THREE.Vector2(0.0, 1.05),
      new THREE.Vector2(0.42, 1.05),
      new THREE.Vector2(0.4, 1.38),
      new THREE.Vector2(0.56, 1.96),
      new THREE.Vector2(0.52, 2.12),
      new THREE.Vector2(0.24, 2.18),
      new THREE.Vector2(0.0, 2.18),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 10);
    torsoGeo.scale(1.08, 1.0, 0.66);
    const torsoMesh = new THREE.Mesh(torsoGeo, shirtMat);
    torsoMesh.castShadow = true;
    body.add(addNormalOutline(torsoMesh, 0.02));

    // Pescoço
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.24, 8), skinMat);
    neck.position.y = 2.26;
    body.add(neck);

    // Cabeça
    const { headGroup } = buildAnimeHead('whitebeard', skinMat, 0x292524, 0.3, true);
    head = headGroup;
    head.position.set(0, 2.5, 0);
    body.add(head);

    // Cabelo escuro volumoso com franja bagunçada
    const hairParts: Parameters<typeof mergeParts>[0] = [
      { geo: new THREE.SphereGeometry(0.325, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), pos: [0, 0.08, -0.02] },
      { geo: new THREE.DodecahedronGeometry(0.16, 0), pos: [-0.14, 0.24, 0.14] },
      { geo: new THREE.DodecahedronGeometry(0.17, 0), pos: [0.02, 0.27, 0.16] },
      { geo: new THREE.DodecahedronGeometry(0.15, 0), pos: [0.16, 0.22, 0.13] },
      { geo: new THREE.DodecahedronGeometry(0.18, 0), pos: [0, 0.28, -0.06] },
    ];
    const hairMesh = addNormalOutline(new THREE.Mesh(mergeParts(hairParts), hairMat), 0.016);
    hairMesh.castShadow = true;
    head.add(hairMesh);

    // Óculos de armação fina escura
    const glassesGeo = mergeParts([
      { geo: new THREE.TorusGeometry(0.075, 0.011, 6, 12), pos: [-0.105, 0.015, 0.295] },
      { geo: new THREE.TorusGeometry(0.075, 0.011, 6, 12), pos: [0.105, 0.015, 0.295] },
      { geo: new THREE.BoxGeometry(0.07, 0.014, 0.014), pos: [0, 0.025, 0.295] },
      { geo: new THREE.BoxGeometry(0.012, 0.014, 0.24), pos: [-0.185, 0.02, 0.18] },
      { geo: new THREE.BoxGeometry(0.012, 0.014, 0.24), pos: [0.185, 0.02, 0.18] },
    ]);
    head.add(new THREE.Mesh(glassesGeo, glassesFrameMat));

    // Bigode + cavanhaque
    const goateeGeo = mergeParts([
      { geo: new THREE.BoxGeometry(0.16, 0.028, 0.04), pos: [0, -0.085, 0.275] },
      { geo: new THREE.BoxGeometry(0.13, 0.075, 0.05), pos: [0, -0.21, 0.235] },
    ]);
    head.add(new THREE.Mesh(goateeGeo, beardMat));

    // Braços: manga curta branca em cima + antebraço de pele à mostra
    const lA = buildTekkenLimb(shirtMat, skinMat, skinMat, 0.17, 0.135, 0.11, 1.0, false, false);
    const rA = buildTekkenLimb(shirtMat, skinMat, skinMat, 0.17, 0.135, 0.11, 1.0, false, true);
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    leftArm.position.set(-0.62, 2.0, 0);
    rightArm.position.set(0.62, 2.0, 0);
    body.add(leftArm, rightArm);

    // Arma no lugar da Bisento: Barra Olímpica com Anilhas Pesadas!
    const barbell = new THREE.Group();
    const barGeo = new THREE.CylinderGeometry(0.036, 0.036, 2.65, 10);
    const barMesh = new THREE.Mesh(barGeo, chromeMat);
    barMesh.position.y = 0.55;

    const platesGeo = mergeParts([
      // Anilhas da ponta superior
      { geo: new THREE.CylinderGeometry(0.32, 0.32, 0.09, 14), pos: [0, 1.62, 0] },
      { geo: new THREE.CylinderGeometry(0.28, 0.28, 0.08, 14), pos: [0, 1.74, 0] },
      // Anilhas da ponta inferior
      { geo: new THREE.CylinderGeometry(0.32, 0.32, 0.09, 14), pos: [0, -0.52, 0] },
      { geo: new THREE.CylinderGeometry(0.28, 0.28, 0.08, 14), pos: [0, -0.64, 0] },
    ]);
    const platesMesh = new THREE.Mesh(platesGeo, plateMat);
    barbell.add(addNormalOutline(barMesh, 0.014), addNormalOutline(platesMesh, 0.018));
    barbell.position.set(0, -0.48, 0.1);
    barbell.rotation.set(0.95, 0, -0.22);
    rightForearm.add(barbell);
    weapon = barbell;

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

    // Pernas: shorts preto em cima + panturrilha à mostra + tênis preto
    const lL = buildTekkenLimb(shortsMat, skinMat, gymShoeMat, 0.175, 0.135, 0.115, 0.98, true, false);
    const rL = buildTekkenLimb(shortsMat, skinMat, gymShoeMat, 0.175, 0.135, 0.115, 0.98, true, true);
    leftLeg = lL.upperGroup; leftShin = lL.lowerGroup;
    rightLeg = rL.upperGroup; rightShin = rL.lowerGroup;
    leftLeg.position.set(-0.24, 0.98, 0);
    rightLeg.position.set(0.24, 0.98, 0);
    body.add(leftLeg, rightLeg);
  } else if (id === 'whitebeard') {
    const coatMat = toonMat(0xf8fafc, 0x334155, 0.06, THREE.DoubleSide);
    const goldMat = toonMat(0xf59e0b, 0x92400e, 0.25);
    const pantsMat = toonMat(0x1f2937);
    const bandanaMat = toonMat(0x0b0f1a);
    const mustacheMat = toonMat(0xffffff, 0xe2e8f0, 0.2);
    const sashMat = toonMat(0xb91c1c, 0x450a0a, 0.14);
    const leatherBoot = toonMat(0x451a03);

    // Sculpted Heroic V-Tapered Muscular Torso (LatheGeometry + pecs merged!)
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
    body.add(addNormalOutline(torsoMesh, 0.022));

    // Chest scar + Yonko crimson sash + gold buckle
    const scar = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.62, 4, 6), toonMat(0x991b1b));
    scar.position.set(0.04, 1.78, 0.42);
    scar.rotation.z = -0.55;
    body.add(scar);

    const sashGeo = new THREE.CylinderGeometry(0.49, 0.52, 0.28, 16);
    sashGeo.scale(1.1, 1, 0.68);
    const sash = new THREE.Mesh(sashGeo, sashMat);
    sash.position.y = 1.06;
    body.add(addNormalOutline(sash, 0.02));
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.12), goldMat);
    buckle.position.set(0, 1.06, 0.36);
    body.add(buckle);

    // Draped DoubleSide Yonko Captain Coat snugly attached to shoulders + SpringBone physics!
    const coatPivot = new THREE.Group();
    coatPivot.position.set(0, 2.22, -0.18);
    const coatParts: Parameters<typeof mergeParts>[0] = [
      // Main flowing back cape (anchored directly at shoulder pivot y = 0!)
      {
        geo: new THREE.CylinderGeometry(0.68, 1.02, 1.78, 16, 1, true, Math.PI * 0.62, Math.PI * 0.76),
        pos: [0, -0.9, 0.14],
      },
      // Attached empty sleeves hanging neatly from shoulders
      { geo: new THREE.CylinderGeometry(0.14, 0.19, 0.85, 10), pos: [-0.74, -0.44, -0.14], rot: [0.16, 0, -0.22] },
      { geo: new THREE.CylinderGeometry(0.14, 0.19, 0.85, 10), pos: [0.74, -0.44, -0.14], rot: [0.16, 0, 0.22] },
    ];
    const coatMesh = new THREE.Mesh(mergeParts(coatParts), coatMat);
    coatMesh.castShadow = true;
    coatPivot.add(addNormalOutline(coatMesh, 0.022));
    body.add(coatPivot);
    springs.push(new SpringBone(coatPivot, { axis: 'x', restAngle: 0.08, stiffness: 55, damping: 8, minAngle: -0.1, maxAngle: 0.65 }));

    // Gold epaulets merged into 1 draw call
    const epGeo = mergeParts([
      { geo: new THREE.CylinderGeometry(0.22, 0.25, 0.14, 12), pos: [-0.72, 2.24, -0.04] },
      { geo: new THREE.CylinderGeometry(0.22, 0.25, 0.14, 12), pos: [0.72, 2.24, -0.04] },
    ]);
    body.add(addNormalOutline(new THREE.Mesh(epGeo, goldMat), 0.02));

    // Rugged Head + 512px Face Decal + Fierce Visible Eyes!
    const { headGroup } = buildAnimeHead('whitebeard', skinMat, 0x1e293b, 0.31);
    head = headGroup;
    head.position.set(0, 2.52, 0);
    body.add(head);

    // Bandana cleanly ABOVE brows (y >= 0.10) + spring bandana tails
    const bandana = new THREE.Mesh(
      new THREE.SphereGeometry(0.325, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.44),
      bandanaMat
    );
    bandana.position.y = 0.09;
    head.add(addNormalOutline(bandana, 0.018));

    // E. Iconic Curved Crescent White Mustache sculpted with TubeGeometry right under the nose (NEVER blocking eyes!)
    const mustacheCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.46, 0.06, 0.18),
      new THREE.Vector3(-0.26, -0.09, 0.29),
      new THREE.Vector3(0.0, -0.105, 0.31),
      new THREE.Vector3(0.26, -0.09, 0.29),
      new THREE.Vector3(0.46, 0.06, 0.18),
    ]);
    const mustachePivot = new THREE.Group();
    const mustacheMesh = new THREE.Mesh(new THREE.TubeGeometry(mustacheCurve, 22, 0.055, 8, false), mustacheMat);
    mustachePivot.add(addNormalOutline(mustacheMesh, 0.016));
    head.add(mustachePivot);
    springs.push(new SpringBone(mustachePivot, { axis: 'x', restAngle: 0, stiffness: 120, damping: 12, minAngle: -0.1, maxAngle: 0.12 }));

    // Muscular Articulated Arms + Sculpted Hands
    const lA = buildArticulatedLimb(skinMat, skinMat, skinMat, 0.21, 0.165, 0.135, 1.04, false, false);
    const rA = buildArticulatedLimb(skinMat, skinMat, skinMat, 0.21, 0.165, 0.135, 1.04, false, true);
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    leftArm.position.set(-0.75, 2.06, 0);
    rightArm.position.set(0.75, 2.06, 0);
    body.add(leftArm, rightArm);

    // Ornate Murakumogiri (Bisento) — curved steel blade cleanly seated on the gold ring!
    const bisento = new THREE.Group();
    const poleGeo = mergeParts([
      { geo: new THREE.CylinderGeometry(0.045, 0.045, 2.55, 10), pos: [0, 0.35, 0] },
      { geo: new THREE.TorusGeometry(0.14, 0.04, 8, 14), pos: [0, 1.56, 0] },
    ]);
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

    const tasselPivot = new THREE.Group();
    tasselPivot.position.set(0, 1.5, 0.08);
    const tasselMesh = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 8), sashMat);
    tasselMesh.position.y = -0.16;
    tasselPivot.add(tasselMesh);
    springs.push(new SpringBone(tasselPivot, { axis: 'x', restAngle: 0.1, stiffness: 70, damping: 7, minAngle: -0.6, maxAngle: 0.8 }));

    bisento.add(addNormalOutline(new THREE.Mesh(poleGeo, goldMat), 0.016), addNormalOutline(bladeMesh, 0.016), tasselPivot);
    bisento.position.set(0, -0.48, 0.1);
    bisento.rotation.set(0.95, 0, -0.22); // Held heroically across forward-diagonal!
    rightForearm.add(bisento);
    weapon = bisento;

    // Authentic Anime Gura-Gura Compression Bubble on fists (live Fresnel+FBM tremor aura instead of raw wireframe!)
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

    const lL = buildArticulatedLimb(pantsMat, pantsMat, leatherBoot, 0.195, 0.155, 0.135, 0.98, true, false);
    const rL = buildArticulatedLimb(pantsMat, pantsMat, leatherBoot, 0.195, 0.155, 0.135, 0.98, true, true);
    leftLeg = lL.upperGroup; leftShin = lL.lowerGroup;
    rightLeg = rL.upperGroup; rightShin = rL.lowerGroup;
    leftLeg.position.set(-0.27, 0.98, 0);
    rightLeg.position.set(0.27, 0.98, 0);
    body.add(leftLeg, rightLeg);
  } else if (id === 'itadori') {
    // =========================================================================
    // ITADORI YUJI (BASE) -> RYOMEN SUKUNA (AWAKENING)
    // Retro 3D Fighting Game (Tekken 3 / PS2) Angular Low-Poly Aesthetic
    // =========================================================================
    const hoodieMat = toonMat(0x1b1d24, 0x090a0f, 0.08, THREE.FrontSide, true);
    const hoodieInnerMat = toonMat(0x4b5563, 0x000000, 0, THREE.DoubleSide, true);
    const zipperMat = toonMat(0x9ca3af, 0x374151, 0.15, THREE.FrontSide, true);
    const redAccentMat = toonMat(0xdc2626, 0x7f1d1d, 0.25, THREE.FrontSide, true);
    const pantsMat = toonMat(0x14161c, 0x000000, 0, THREE.FrontSide, true);
    const sneakerMat = toonMat(0xdc2626, 0x450a0a, 0.1, THREE.FrontSide, true);
    const pinkHairMat = toonMat(0xf29ca3, 0x9d174d, 0.12, THREE.FrontSide, true);
    const undercutMat = toonMat(0x18181b, 0x000000, 0, THREE.FrontSide, true);

    // Sukuna Materials
    const kimonoMat = toonMat(0xeef2f6, 0x334155, 0.06, THREE.DoubleSide, true);
    const navyTrimMat = toonMat(0x171d2e, 0x090d16, 0.12, THREE.DoubleSide, true);
    const tattooMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const sukunaEyeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const clawMat = toonMat(0x0f0f12, 0x450a0a, 0.2, THREE.FrontSide, true);

    // --- 1. TORSO: ITADORI BLACK ZIP-UP HOODIE (Angular V-Taper) ---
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
    itadoriTorsoGroup.add(addNormalOutline(hoodieMesh, 0.02));

    // Grey center zipper line
    const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.96, 0.04), zipperMat);
    zipper.position.set(0, 1.54, 0.295);
    itadoriTorsoGroup.add(zipper);

    // Structured open hood around neck (black outer + grey inner + red drawstring loops)
    const hoodOuterGeo = new THREE.CylinderGeometry(0.36, 0.3, 0.28, 8, 1, true);
    hoodOuterGeo.scale(1.12, 1.0, 0.92);
    const hoodOuter = new THREE.Mesh(hoodOuterGeo, hoodieMat);
    hoodOuter.position.set(0, 2.12, -0.04);
    const hoodInner = new THREE.Mesh(hoodOuterGeo, hoodieInnerMat);
    hoodInner.scale.set(0.94, 0.96, 0.94);
    hoodInner.position.set(0, 2.12, -0.04);
    const drawstringsGeo = mergeParts([
      { geo: new THREE.TorusGeometry(0.032, 0.011, 5, 8), pos: [-0.1, 1.98, 0.27] },
      { geo: new THREE.TorusGeometry(0.032, 0.011, 5, 8), pos: [0.1, 1.98, 0.27] },
    ]);
    itadoriTorsoGroup.add(
      addNormalOutline(hoodOuter, 0.018),
      hoodInner,
      new THREE.Mesh(drawstringsGeo, redAccentMat)
    );
    body.add(itadoriTorsoGroup);
    baseFormParts.push(itadoriTorsoGroup);

    // --- 2. TORSO: SUKUNA WHITE KIMONO + NAVY SCARF + OBI SASH ---
    const sukunaTorsoGroup = new THREE.Group();
    const kimonoGeo = new THREE.LatheGeometry(hoodiePts, 8);
    kimonoGeo.scale(1.09, 1.0, 0.68);
    const kimonoMesh = new THREE.Mesh(kimonoGeo, kimonoMat);
    kimonoMesh.castShadow = true;
    sukunaTorsoGroup.add(addNormalOutline(kimonoMesh, 0.02));

    // Diagonal navy kimono lapel + dark obi waist sash
    const lapelGeo = mergeParts([
      { geo: new THREE.BoxGeometry(0.11, 0.95, 0.08), pos: [0.06, 1.58, 0.28], rot: [0, 0, -0.34] },
      { geo: new THREE.CylinderGeometry(0.38, 0.39, 0.24, 8), pos: [0, 1.15, 0], scale: [1.1, 1, 0.72] },
    ]);
    sukunaTorsoGroup.add(addNormalOutline(new THREE.Mesh(lapelGeo, navyTrimMat), 0.018));

    // Chunky folded dark navy scarf around Sukuna's neck
    const scarfGeo = mergeParts([
      { geo: new THREE.TorusGeometry(0.28, 0.085, 6, 8), pos: [0, 2.08, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(0.25, 0.075, 6, 8), pos: [0, 2.18, -0.01], rot: [Math.PI / 2, 0, 0.1] },
    ]);
    sukunaTorsoGroup.add(addNormalOutline(new THREE.Mesh(scarfGeo, navyTrimMat), 0.018));

    // Flowing white kimono lower skirt + hanging navy sash tail on SpringBone
    const kimonoSkirtPivot = new THREE.Group();
    kimonoSkirtPivot.position.set(0, 1.08, 0);
    const kimonoSkirtGeo = new THREE.CylinderGeometry(0.38, 0.56, 0.92, 8, 1, true);
    kimonoSkirtGeo.scale(1.08, 1.0, 0.7);
    const kimonoSkirtMesh = new THREE.Mesh(kimonoSkirtGeo, kimonoMat);
    kimonoSkirtMesh.position.y = -0.45;
    kimonoSkirtMesh.castShadow = true;

    const sashTail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.88, 0.04), navyTrimMat);
    sashTail.position.set(-0.08, -0.44, 0.34);
    sashTail.rotation.z = 0.08;
    kimonoSkirtPivot.add(addNormalOutline(kimonoSkirtMesh, 0.02), addNormalOutline(sashTail, 0.014));
    sukunaTorsoGroup.add(kimonoSkirtPivot);
    springs.push(
      new SpringBone(kimonoSkirtPivot, { axis: 'x', restAngle: 0.04, stiffness: 65, damping: 9, minAngle: -0.25, maxAngle: 0.4 })
    );

    sukunaTorsoGroup.visible = false;
    body.add(sukunaTorsoGroup);
    awakenedFormParts.push(sukunaTorsoGroup);

    // --- 3. HEAD: SHARED ANGULAR SKULL + ITADORI HAIR vs SUKUNA SWEPT HAIR & TATTOOS ---
    const { headGroup } = buildAnimeHead('itadori', skinMat, 0x92400e, 0.295, true);
    head = headGroup;
    head.position.set(0, 2.44, 0);
    body.add(head);

    // Dark undercut cap shared by both forms
    const undercut = new THREE.Mesh(
      new THREE.SphereGeometry(0.298, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      undercutMat
    );
    undercut.position.set(0, 0.05, -0.02);
    head.add(undercut);

    // Itadori Spiky Forward-Leaning Pink Hair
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
    const itadoriHair = addNormalOutline(new THREE.Mesh(mergeParts(itadoriHairParts), pinkHairMat), 0.016);
    itadoriHair.castShadow = true;
    head.add(itadoriHair);
    baseFormParts.push(itadoriHair);

    // Sukuna Swept-Back Sharp Pink Hair + Facial Tattoos + Extra Red Eyes
    const sukunaHeadGroup = new THREE.Group();
    const sukunaHairParts: Parameters<typeof mergeParts>[0] = [
      { geo: new THREE.SphereGeometry(0.31, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), pos: [0, 0.12, -0.03] },
    ];
    for (let i = 0; i < 11; i++) {
      const spread = ((i / 10) - 0.5) * 2.2;
      sukunaHairParts.push({
        geo: new THREE.ConeGeometry(0.115, 0.42, 4),
        pos: [Math.sin(spread) * 0.22, 0.33 + (1 - Math.abs(spread) * 0.3) * 0.08, -0.08 - Math.cos(spread) * 0.12],
        rot: [-0.85, 0, -spread * 0.45], // Swept sharply backwards!
      });
    }
    const sukunaHair = addNormalOutline(new THREE.Mesh(mergeParts(sukunaHairParts), pinkHairMat), 0.016);
    sukunaHair.castShadow = true;
    sukunaHeadGroup.add(sukunaHair);

    // 3D Black Sukuna Facial Marks (forehead, nose bridge, cheeks) + 2nd pair of glowing red eyes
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
    sukunaHeadGroup.add(new THREE.Mesh(marksGeo, tattooMat), new THREE.Mesh(extraEyesGeo, sukunaEyeMat));
    sukunaHeadGroup.visible = false;
    head.add(sukunaHeadGroup);
    awakenedFormParts.push(sukunaHeadGroup);

    // --- 4. ARMS: ITADORI ROLLED-UP HOODIE SLEEVES vs SUKUNA WIDE KIMONO SLEEVES ---
    // Base limbs (black upper hoodie sleeve, bare forearm, skin hand)
    const lA = buildTekkenLimb(hoodieMat, skinMat, skinMat, 0.14, 0.11, 0.09, 0.94, false, false);
    const rA = buildTekkenLimb(hoodieMat, skinMat, skinMat, 0.14, 0.11, 0.09, 0.94, false, true);
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    leftArm.position.set(-0.49, 1.94, 0);
    rightArm.position.set(0.49, 1.94, 0);
    body.add(leftArm, rightArm);
    baseFormParts.push(lA.upperMesh, rA.upperMesh);

    // Sukuna Wide Kimono Sleeves + Dark Wrist Rings + Sharp Claws
    const makeSukunaSleeve = (armGroup: THREE.Group, forearmGroup: THREE.Group) => {
      const upperSleeve = addNormalOutline(
        new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.23, 0.48, 6), kimonoMat),
        0.018
      );
      upperSleeve.position.y = -0.23;
      upperSleeve.castShadow = true;
      upperSleeve.visible = false;
      armGroup.add(upperSleeve);
      awakenedFormParts.push(upperSleeve);

      const wideCuff = addNormalOutline(
        new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.3, 6, 1, true), kimonoMat),
        0.016
      );
      wideCuff.position.y = -0.14;
      wideCuff.visible = false;
      forearmGroup.add(wideCuff);
      awakenedFormParts.push(wideCuff);

      const wristMark = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.016, 5, 8), tattooMat);
      wristMark.rotation.x = Math.PI / 2;
      wristMark.position.y = -0.34;
      wristMark.visible = false;
      forearmGroup.add(wristMark);
      awakenedFormParts.push(wristMark);

      // Subtle cursed claw tips on Sukuna's hands
      const clawMesh = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 5), clawMat);
      clawMesh.rotation.x = Math.PI;
      clawMesh.position.set(0, -0.5, 0.02);
      clawMesh.visible = false;
      forearmGroup.add(clawMesh);
      awakenedFormParts.push(clawMesh);
    };
    makeSukunaSleeve(leftArm, leftForearm);
    makeSukunaSleeve(rightArm, rightForearm);

    // --- 5. LEGS: ITADORI BAGGY PANTS & RED SNEAKERS vs SUKUNA TABI & SANDALS ---
    const lL = buildTekkenLimb(pantsMat, pantsMat, sneakerMat, 0.155, 0.125, 0.105, 0.96, true, false);
    const rL = buildTekkenLimb(pantsMat, pantsMat, sneakerMat, 0.155, 0.125, 0.105, 0.96, true, true);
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
      const sandal = addNormalOutline(new THREE.Mesh(sandalGeo, navyTrimMat), 0.016);
      sandal.visible = false;
      shinGroup.add(sandal);
      awakenedFormParts.push(sandal);
    };
    makeSukunaSandal(leftShin);
    makeSukunaSandal(rightShin);

    // --- 6. SUKUNA AWAKENING AURA EXTRAS (Malevolent Crimson & Black Slashing Rings) ---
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

    // Sculpted LatheGeometry Dai-Gurren Jacket Torso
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
    body.add(addNormalOutline(torsoMesh, 0.02));

    // Collar cleanly at neck base (NEVER covering chin/mouth!)
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.25, 0.16, 14, 1, true), capeMat);
    collar.position.y = 2.06;
    body.add(collar);

    // Glowing Core Drill pendant on chest
    const coreDrill = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.24, 8), drillMat);
    coreDrill.rotation.x = Math.PI;
    coreDrill.position.set(0, 1.66, 0.29);
    body.add(coreDrill);

    // Flowing DoubleSide Red Gurren Cape attached snugly to shoulders + gold trim properly on BACK hem!
    const capePivot = new THREE.Group();
    capePivot.position.set(0, 2.02, -0.18);
    const capeGeo = new THREE.CylinderGeometry(0.42, 0.86, 1.56, 16, 1, true, Math.PI * 0.66, Math.PI * 0.68);
    const capeMesh = new THREE.Mesh(capeGeo, capeMat);
    capeMesh.position.set(0, -0.78, 0.16);
    capeMesh.castShadow = true;
    capePivot.add(addNormalOutline(capeMesh, 0.02));

    // Gold trim along the exact BACK bottom arc of the cape (ZERO floating yellow banana in front!)
    const trimGeo = new THREE.CylinderGeometry(0.855, 0.875, 0.09, 16, 1, true, Math.PI * 0.66, Math.PI * 0.68);
    const trimMesh = new THREE.Mesh(trimGeo, goldMat);
    trimMesh.position.set(0, -1.52, 0.16);
    capePivot.add(trimMesh);

    body.add(capePivot);
    springs.push(new SpringBone(capePivot, { axis: 'x', restAngle: 0.1, stiffness: 52, damping: 7.5, minAngle: -0.1, maxAngle: 0.72 }));

    // Sculpted Head + 512px Face Decal + Kamina Star Sunglasses + Merged Spiky Blue Hair!
    const { headGroup } = buildAnimeHead('simon', skinMat, 0x10b981, 0.29);
    head = headGroup;
    head.position.set(0, 2.38, 0);
    body.add(head);

    // Iconic Sharp Red Kamina Star Sunglasses merged into 1 mesh
    const glassesGeo = mergeParts([
      { geo: new THREE.ConeGeometry(0.13, 0.36, 3), pos: [-0.17, 0.025, 0.285], rot: [0, 0, Math.PI * 0.36] },
      { geo: new THREE.ConeGeometry(0.13, 0.36, 3), pos: [0.17, 0.025, 0.285], rot: [0, 0, -Math.PI * 0.36] },
    ]);
    head.add(addNormalOutline(new THREE.Mesh(glassesGeo, glassesMat), 0.012));

    // All 14 spiky dark-blue hair tufts MERGED into 1 single mesh, cleanly above brows!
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
    head.add(addNormalOutline(hairMesh, 0.018));

    // Articulated Limbs + Sculpted Hands
    const lA = buildArticulatedLimb(jacketMat, jacketMat, bootMat, 0.135, 0.11, 0.09, 0.9, false, false);
    const rA = buildArticulatedLimb(jacketMat, jacketMat, bootMat, 0.135, 0.11, 0.09, 0.9, false, true);
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    leftArm.position.set(-0.48, 1.9, 0);
    rightArm.position.set(0.48, 1.9, 0);
    body.add(leftArm, rightArm);

    // Sleek, Proportional Helical Emerald Spiral Energy Drill (merged rings + cone!)
    const drillGroup = new THREE.Group();
    const drillCone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.78, 10), drillMat);
    drillCone.rotation.x = Math.PI;
    drillCone.position.y = -0.39;
    drillGroup.add(addNormalOutline(drillCone, 0.016));

    const drillRingsGeo = mergeParts([
      { geo: new THREE.TorusGeometry(0.2, 0.028, 6, 14), pos: [0, -0.1, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(0.15, 0.024, 6, 14), pos: [0, -0.32, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(0.09, 0.02, 6, 14), pos: [0, -0.54, 0], rot: [Math.PI / 2, 0, 0] },
    ]);
    drillGroup.add(
      new THREE.Mesh(drillRingsGeo, new THREE.MeshBasicMaterial({ color: 0x6ee7b7, blending: THREE.AdditiveBlending }))
    );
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
      auraGroup.add(ring);
      awakeningExtras.push(ring);
    }

    const lL = buildArticulatedLimb(toonMat(0x111827), toonMat(0x111827), capeMat, 0.145, 0.12, 0.1, 0.96, true, false);
    const rL = buildArticulatedLimb(toonMat(0x111827), toonMat(0x111827), capeMat, 0.145, 0.12, 0.1, 0.96, true, true);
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
      // Form swap (Itadori -> Sukuna)
      for (const p of baseFormParts) p.visible = !active;
      for (const p of awakenedFormParts) p.visible = active;
    },
    updateVisuals(dt: number, elapsed: number, awakened: boolean) {
      // C. Update Secondary Spring Physics (cape, coat, tassel, mustache, hair)
      for (const s of springs) {
        s.update(dt, elapsed, awakened ? 1.0 : 0.25);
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
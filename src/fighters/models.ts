import * as THREE from 'three';
import { FighterId } from '../types';
import { createFaceTexture, getToonGradient } from '../textures';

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

const OUTLINE_MAT = new THREE.MeshBasicMaterial({
  color: 0x0b0d14,
  side: THREE.BackSide,
});

function toonMat(color: number, emissive = 0x000000, emissiveIntensity = 0) {
  return new THREE.MeshToonMaterial({
    color,
    emissive,
    emissiveIntensity,
    gradientMap: getToonGradient(),
  });
}

function withOutline(mesh: THREE.Mesh, thickness = 1.06): THREE.Mesh {
  const outline = new THREE.Mesh(mesh.geometry, OUTLINE_MAT);
  outline.scale.setScalar(thickness);
  mesh.add(outline);
  return mesh;
}

/**
 * Builds a true 2-bone articulated limb (upper -> elbow/knee joint -> lower -> fist/boot)
 * so fighters bend knees & elbows naturally like PS2 / Naruto Storm / Toshinden!
 */
function buildArticulatedLimb(
  upperMat: THREE.Material,
  lowerMat: THREE.Material,
  endMat: THREE.Material,
  rTop: number,
  rMid: number,
  rBot: number,
  len: number,
  isLeg: boolean
): { upperGroup: THREE.Group; lowerGroup: THREE.Group } {
  const upperGroup = new THREE.Group();
  const half = len * 0.5;

  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(rTop * 1.08, 12, 10), upperMat);
  shoulder.castShadow = true;
  upperGroup.add(withOutline(shoulder, 1.07));

  const upperMesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rMid, half, 12), upperMat);
  upperMesh.position.y = -half * 0.5;
  upperMesh.castShadow = true;
  upperGroup.add(withOutline(upperMesh, 1.07));

  // Elbow / Knee joint pivot!
  const lowerGroup = new THREE.Group();
  lowerGroup.position.y = -half;
  upperGroup.add(lowerGroup);

  const midJoint = new THREE.Mesh(new THREE.SphereGeometry(rMid * 1.04, 10, 8), lowerMat);
  lowerGroup.add(midJoint);

  const lowerMesh = new THREE.Mesh(new THREE.CylinderGeometry(rMid, rBot, half * 0.9, 12), lowerMat);
  lowerMesh.position.y = -half * 0.45;
  lowerMesh.castShadow = true;
  lowerGroup.add(withOutline(lowerMesh, 1.07));

  if (isLeg) {
    // Stylized anime fighter boot with cuff
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(rBot * 1.24, rBot * 1.12, 0.14, 12), endMat);
    cuff.position.y = -half * 0.72;
    lowerGroup.add(cuff);

    const boot = new THREE.Mesh(new THREE.CapsuleGeometry(rBot * 1.15, 0.24, 6, 10), endMat);
    boot.rotation.x = Math.PI / 2;
    boot.position.set(0, -half * 0.92, 0.11);
    boot.castShadow = true;
    lowerGroup.add(withOutline(boot, 1.08));
  } else {
    const fist = new THREE.Mesh(new THREE.SphereGeometry(rBot * 1.28, 10, 10), endMat);
    fist.position.y = -half * 0.94;
    fist.castShadow = true;
    lowerGroup.add(withOutline(fist, 1.08));
  }

  return { upperGroup, lowerGroup };
}

export function buildFighterRig(id: FighterId, scale = 1.0): FighterRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const head = new THREE.Group();
  const auraGroup = new THREE.Group();
  const awakeningExtras: THREE.Object3D[] = [];
  root.add(auraGroup);

  const auraColor = id === 'gojo' ? 0x38bdf8 : id === 'whitebeard' ? 0xf59e0b : 0x10b981;
  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.8, 40),
    new THREE.MeshBasicMaterial({
      color: auraColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.08;
  auraGroup.add(auraRing);

  const auraShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.38, 3.05, 18, 1, true),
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

  const skinMat = toonMat(id === 'whitebeard' ? 0xeab692 : id === 'gojo' ? 0xfae0cf : 0xf4c5a3);
  const faceMat = new THREE.MeshToonMaterial({
    map: createFaceTexture(id),
    gradientMap: getToonGradient(),
  });
  const bootMat = toonMat(0x111827);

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
    const suitMat = toonMat(0x161c36, 0x0b1026, 0.12);
    const goldMat = toonMat(0xfbbf24, 0x92400e, 0.2);
    const hairMat = toonMat(0xf8fafc, 0xbae6fd, 0.24);
    const blindMat = toonMat(0x090b12);

    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.34, 1.05, 14), suitMat);
    chest.scale.set(1.06, 1, 0.62);
    chest.position.y = 1.56;
    chest.castShadow = true;
    body.add(withOutline(chest, 1.05));

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.26, 14), suitMat);
    collar.position.y = 2.16;
    body.add(withOutline(collar, 1.06));
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), goldMat);
    button.position.set(0.08, 2.08, 0.27);
    body.add(button);

    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.46, 0.44, 14), suitMat);
    waist.scale.set(1.04, 1, 0.66);
    waist.position.y = 0.98;
    body.add(withOutline(waist, 1.05));

    head.position.set(0, 2.42, 0);
    body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.31, 18, 16), faceMat);
    skull.rotation.y = -Math.PI / 2; // Aligns face U=0.5 directly to +Z!
    skull.scale.set(0.95, 1.06, 0.95);
    skull.castShadow = true;
    head.add(withOutline(skull, 1.06));

    blindfold = new THREE.Mesh(new THREE.CylinderGeometry(0.328, 0.328, 0.19, 18), blindMat);
    blindfold.position.set(0, 0.04, 0);
    head.add(blindfold);

    sixEyes = new THREE.Group();
    const eyeGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (const side of [-1, 1]) {
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), eyeGlowMat);
      glow.position.set(side * 0.11, 0.04, 0.285);
      sixEyes.add(glow);
    }
    sixEyes.visible = false;
    head.add(sixEyes);

    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.33, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
    hairCap.position.y = 0.07;
    head.add(hairCap);
    for (let i = 0; i < 16; i++) {
      const layer = i < 10 ? 0 : 1;
      const angle = (i / (layer === 0 ? 10 : 6)) * Math.PI * 2 + layer * 0.4;
      const r = layer === 0 ? 0.22 : 0.1;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, layer === 0 ? 0.44 : 0.52, 6), hairMat);
      spike.position.set(Math.cos(angle) * r, 0.34 + layer * 0.12, Math.sin(angle) * r);
      spike.rotation.z = -Math.cos(angle) * (layer === 0 ? 0.55 : 0.25);
      spike.rotation.x = Math.sin(angle) * (layer === 0 ? 0.55 : 0.25);
      head.add(withOutline(spike, 1.08));
    }

    const lA = buildArticulatedLimb(suitMat, suitMat, skinMat, 0.14, 0.115, 0.095, 0.96, false);
    const rA = buildArticulatedLimb(suitMat, suitMat, skinMat, 0.14, 0.115, 0.095, 0.96, false);
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    leftArm.position.set(-0.54, 1.98, 0);
    rightArm.position.set(0.54, 1.98, 0);
    body.add(leftArm, rightArm);

    const lL = buildArticulatedLimb(suitMat, suitMat, bootMat, 0.16, 0.13, 0.105, 0.98, true);
    const rL = buildArticulatedLimb(suitMat, suitMat, bootMat, 0.16, 0.13, 0.105, 0.98, true);
    leftLeg = lL.upperGroup; leftShin = lL.lowerGroup;
    rightLeg = rL.upperGroup; rightShin = rL.lowerGroup;
    leftLeg.position.set(-0.2, 0.98, 0);
    rightLeg.position.set(0.2, 0.98, 0);
    body.add(leftLeg, rightLeg);

    const orbBlue = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    const orbRed = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
    const infRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.35, 0.045, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending })
    );
    infRing.position.y = 1.6;
    infRing.rotation.x = Math.PI / 2.4;
    auraGroup.add(orbBlue, orbRed, infRing);
    awakeningExtras.push(orbBlue, orbRed, infRing);
  } else if (id === 'whitebeard') {
    const coatMat = toonMat(0xf8fafc, 0x334155, 0.06);
    const goldMat = toonMat(0xf59e0b, 0x92400e, 0.22);
    const pantsMat = toonMat(0x1f2937);
    const bandanaMat = toonMat(0x0b0f1a);
    const mustacheMat = toonMat(0xffffff, 0xe2e8f0, 0.2);
    const sashMat = toonMat(0xb91c1c, 0x450a0a, 0.12);
    const leatherBoot = toonMat(0x451a03);

    const upperTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.46, 1.15, 16), skinMat);
    upperTorso.scale.set(1.12, 1, 0.66);
    upperTorso.position.y = 1.66;
    upperTorso.castShadow = true;
    body.add(withOutline(upperTorso, 1.05));

    for (const side of [-1, 1]) {
      const pec = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), skinMat);
      pec.scale.set(1.05, 0.72, 0.65);
      pec.position.set(side * 0.26, 1.88, 0.24);
      body.add(pec);
    }

    const scarMat = toonMat(0x991b1b);
    const scar1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.66, 4, 6), scarMat);
    scar1.position.set(0.04, 1.78, 0.41);
    scar1.rotation.z = -0.55;
    body.add(scar1);

    const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.51, 0.28, 16), sashMat);
    sash.scale.set(1.1, 1, 0.68);
    sash.position.y = 1.06;
    body.add(withOutline(sash, 1.05));
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.12), goldMat);
    buckle.position.set(0, 1.06, 0.36);
    body.add(buckle);

    const capeBack = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 1.08, 1.85, 14, 1, true, Math.PI * 0.65, Math.PI * 0.7), coatMat);
    capeBack.position.set(0, 1.38, -0.05);
    capeBack.castShadow = true;
    body.add(capeBack);
    for (const side of [-1, 1]) {
      const ep = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.14, 12), goldMat);
      ep.position.set(side * 0.76, 2.26, -0.04);
      body.add(withOutline(ep, 1.07));
      const emptySleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.85, 10), coatMat);
      emptySleeve.position.set(side * 0.86, 1.78, -0.32);
      emptySleeve.rotation.z = side * 0.22;
      emptySleeve.rotation.x = 0.2;
      body.add(withOutline(emptySleeve, 1.06));
    }

    head.position.set(0, 2.52, 0);
    body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 16), faceMat);
    skull.rotation.y = -Math.PI / 2;
    skull.scale.set(0.98, 1.08, 0.96);
    skull.castShadow = true;
    head.add(withOutline(skull, 1.06));

    const bandana = new THREE.Mesh(new THREE.SphereGeometry(0.335, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), bandanaMat);
    bandana.position.y = 0.04;
    head.add(withOutline(bandana, 1.05));

    const mustache = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.075, 10, 22, Math.PI * 0.92), mustacheMat);
    mustache.position.set(0, 0.28, 0.31);
    mustache.rotation.z = Math.PI * 1.04;
    head.add(withOutline(mustache, 1.08));

    const lA = buildArticulatedLimb(skinMat, skinMat, skinMat, 0.22, 0.17, 0.14, 1.06, false);
    const rA = buildArticulatedLimb(skinMat, skinMat, skinMat, 0.22, 0.17, 0.14, 1.06, false);
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    leftArm.position.set(-0.78, 2.08, 0);
    rightArm.position.set(0.78, 2.08, 0);
    body.add(leftArm, rightArm);

    // Ornate Murakumogiri (Bisento) attached to right forearm!
    const bisento = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 3.8, 10), goldMat);
    pole.position.y = 0.4;
    const blade = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.09, 8, 18, Math.PI * 0.55), toonMat(0xf1f5f9, 0x94a3b8, 0.25));
    blade.position.set(0, 2.35, -0.36);
    blade.rotation.y = Math.PI / 2;
    blade.rotation.z = -0.35;
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.045, 8, 16), goldMat);
    guard.position.set(0, 1.95, 0);
    const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.35, 8), sashMat);
    tassel.position.set(0, 1.75, 0.14);
    bisento.add(withOutline(pole, 1.08), withOutline(blade, 1.08), guard, tassel);
    bisento.position.set(0, -0.45, 0.16);
    bisento.rotation.x = Math.PI * 0.42;
    rightForearm.add(bisento);
    weapon = bisento;

    const qMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.75,
      wireframe: true,
      blending: THREE.AdditiveBlending,
    });
    const qL = new THREE.Mesh(new THREE.IcosahedronGeometry(0.46, 1), qMat);
    qL.position.set(0, -0.5, 0);
    qL.visible = false;
    leftForearm.add(qL);
    const qR = qL.clone();
    rightForearm.add(qR);
    quakeFists = [qL, qR];

    const lL = buildArticulatedLimb(pantsMat, pantsMat, leatherBoot, 0.2, 0.16, 0.14, 0.98, true);
    const rL = buildArticulatedLimb(pantsMat, pantsMat, leatherBoot, 0.2, 0.16, 0.14, 0.98, true);
    leftLeg = lL.upperGroup; leftShin = lL.lowerGroup;
    rightLeg = rL.upperGroup; rightShin = rL.lowerGroup;
    leftLeg.position.set(-0.28, 0.98, 0);
    rightLeg.position.set(0.28, 0.98, 0);
    body.add(leftLeg, rightLeg);
  } else {
    // SIMON (Tengen Toppa Gurren Lagann)
    const jacketMat = toonMat(0x2563eb, 0x1e3a8a, 0.12);
    const capeMat = toonMat(0xdc2626, 0x7f1d1d, 0.2);
    const goldMat = toonMat(0xfacc15, 0xca8a04, 0.25);
    const hairMat = toonMat(0x1e3a8a, 0x1d4ed8, 0.15);
    const glassesMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const drillMat = toonMat(0x10b981, 0x059669, 0.75);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.34, 1.0, 14), jacketMat);
    torso.scale.set(1.04, 1, 0.64);
    torso.position.y = 1.5;
    torso.castShadow = true;
    body.add(withOutline(torso, 1.05));

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.24, 12, 1, true), capeMat);
    collar.position.y = 2.08;
    body.add(collar);

    const coreDrill = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 8), drillMat);
    coreDrill.rotation.x = Math.PI;
    coreDrill.position.set(0, 1.66, 0.3);
    body.add(coreDrill);

    const cape = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.9, 1.62, 14, 1, true, Math.PI * 0.68, Math.PI * 0.64), capeMat);
    cape.position.set(0, 1.32, -0.06);
    cape.castShadow = true;
    body.add(cape);
    const capeTrim = new THREE.Mesh(new THREE.TorusGeometry(0.89, 0.042, 6, 18, Math.PI * 0.64), goldMat);
    capeTrim.rotation.x = Math.PI / 2;
    capeTrim.rotation.z = Math.PI * 0.18;
    capeTrim.position.set(0, 0.52, -0.06);
    body.add(capeTrim);

    head.position.set(0, 2.34, 0);
    body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 16), faceMat);
    skull.rotation.y = -Math.PI / 2;
    skull.scale.set(0.95, 1.04, 0.94);
    skull.castShadow = true;
    head.add(withOutline(skull, 1.06));

    const glasses = new THREE.Group();
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.46, 3), glassesMat);
      wing.rotation.z = -side * Math.PI * 0.36;
      wing.position.set(side * 0.21, 0.06, 0.28);
      glasses.add(wing);
    }
    head.add(glasses);

    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
    hairCap.position.y = 0.06;
    head.add(hairCap);
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 5), hairMat);
      spike.position.set(Math.cos(angle) * 0.22, 0.32 + (i % 2) * 0.08, Math.sin(angle) * 0.22);
      spike.rotation.z = -Math.cos(angle) * 0.65;
      spike.rotation.x = Math.sin(angle) * 0.65;
      head.add(withOutline(spike, 1.08));
    }

    const lA = buildArticulatedLimb(jacketMat, jacketMat, bootMat, 0.14, 0.115, 0.095, 0.9, false);
    const rA = buildArticulatedLimb(jacketMat, jacketMat, bootMat, 0.14, 0.115, 0.095, 0.9, false);
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    leftArm.position.set(-0.52, 1.92, 0);
    rightArm.position.set(0.52, 1.92, 0);
    body.add(leftArm, rightArm);

    // Helical Emerald Spiral Energy Drill on Right Forearm!
    const drillGroup = new THREE.Group();
    const drillCone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.25, 10), drillMat);
    drillCone.rotation.x = Math.PI;
    drillCone.position.y = -0.6;
    drillGroup.add(withOutline(drillCone, 1.07));
    for (let r = 0; r < 3; r++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.34 - r * 0.08, 0.045, 6, 16),
        new THREE.MeshBasicMaterial({ color: 0x6ee7b7, blending: THREE.AdditiveBlending })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.15 - r * 0.3;
      drillGroup.add(ring);
    }
    drillGroup.position.set(0, -0.42, 0.08);
    rightForearm.add(drillGroup);
    spiralDrill = drillGroup;
    weapon = drillGroup;

    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.4 + i * 0.32, 0.055, 8, 28),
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

    const lL = buildArticulatedLimb(toonMat(0x111827), toonMat(0x111827), capeMat, 0.15, 0.125, 0.105, 0.96, true);
    const rL = buildArticulatedLimb(toonMat(0x111827), toonMat(0x111827), capeMat, 0.15, 0.125, 0.105, 0.96, true);
    leftLeg = lL.upperGroup; leftShin = lL.lowerGroup;
    rightLeg = rL.upperGroup; rightShin = rL.lowerGroup;
    leftLeg.position.set(-0.2, 0.96, 0);
    rightLeg.position.set(0.2, 0.96, 0);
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
        spiralDrill.scale.setScalar(active ? 1.65 : 1.0);
      }
    },
    updateVisuals(dt: number, elapsed: number, awakened: boolean) {
      if (spiralDrill) {
        spiralDrill.rotation.y += dt * (awakened ? 20 : 8);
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
        if (id === 'simon') {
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

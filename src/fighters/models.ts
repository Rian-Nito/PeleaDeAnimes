import * as THREE from 'three';
import { FighterId } from '../types';

export interface FighterRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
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

function makeMat(color: number, emissive = 0x000000, emissiveIntensity = 0, roughness = 0.55, metalness = 0.15) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity,
    roughness,
    metalness,
  });
}

export function buildFighterRig(id: FighterId, scale = 1.0): FighterRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const head = new THREE.Group();
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();
  const auraGroup = new THREE.Group();
  const awakeningExtras: THREE.Object3D[] = [];

  root.add(auraGroup);

  // Base aura ring on ground (hidden until awakened)
  const auraRingGeo = new THREE.RingGeometry(0.9, 1.55, 32);
  const auraColor = id === 'gojo' ? 0x38bdf8 : id === 'whitebeard' ? 0xf59e0b : 0x10b981;
  const auraRingMat = new THREE.MeshBasicMaterial({
    color: auraColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const auraRing = new THREE.Mesh(auraRingGeo, auraRingMat);
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.08;
  auraGroup.add(auraRing);

  // Vertical energy flames/pillars around awakened fighter
  const auraShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.25, 2.8, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: auraColor,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  auraShell.position.y = 1.5;
  auraGroup.add(auraShell);
  auraGroup.visible = false;

  // Skin / base materials
  const skinMat = makeMat(0xf5c8a8, 0, 0, 0.7, 0.05);

  let blindfold: THREE.Object3D | undefined;
  let sixEyes: THREE.Object3D | undefined;
  let quakeFists: THREE.Object3D[] | undefined;
  let spiralDrill: THREE.Object3D | undefined;
  let weapon: THREE.Object3D | undefined;

  if (id === 'gojo') {
    const suitMat = makeMat(0x141829, 0x0b1024, 0.15, 0.6, 0.2);
    const hairMat = makeMat(0xf1f5f9, 0xbae6fd, 0.22, 0.4, 0.1);
    const blindMat = makeMat(0x090b10, 0, 0, 0.8, 0.1);

    // Torso (slim dark Jujutsu jacket + high collar)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.12, 0.46), suitMat);
    torso.position.y = 1.52;
    torso.castShadow = true;
    body.add(torso);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.24, 12), suitMat);
    collar.position.y = 2.15;
    body.add(collar);

    // Head
    head.position.set(0, 2.38, 0);
    body.add(head);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.54), skinMat);
    skull.castShadow = true;
    head.add(skull);

    // Blindfold (removed in Awakening!)
    blindfold = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.58), blindMat);
    blindfold.position.set(0, 0.05, 0.01);
    head.add(blindfold);

    // Six Eyes (glowing bright cyan, visible when blindfold is off)
    sixEyes = new THREE.Group();
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.05), eyeMat);
    leftEye.position.set(-0.13, 0.05, 0.28);
    const rightEye = leftEye.clone();
    rightEye.position.x = 0.13;
    sixEyes.add(leftEye, rightEye);
    sixEyes.visible = false;
    head.add(sixEyes);

    // Spiky white hair
    const hairBase = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.6), hairMat);
    hairBase.position.y = 0.28;
    head.add(hairBase);
    for (let i = 0; i < 9; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.42, 5), hairMat);
      const angle = (i / 9) * Math.PI * 2;
      spike.position.set(Math.cos(angle) * 0.2, 0.45 + (i % 2) * 0.07, Math.sin(angle) * 0.2);
      spike.rotation.z = -Math.cos(angle) * 0.45;
      spike.rotation.x = Math.sin(angle) * 0.45;
      head.add(spike);
    }

    // Arms
    leftArm.position.set(-0.58, 1.98, 0);
    rightArm.position.set(0.58, 1.98, 0);
    body.add(leftArm, rightArm);
    const armMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.92, 0.28), suitMat);
    armMeshL.position.y = -0.38;
    armMeshL.castShadow = true;
    leftArm.add(armMeshL);
    const handL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.24), skinMat);
    handL.position.y = -0.88;
    leftArm.add(handL);

    const armMeshR = armMeshL.clone();
    rightArm.add(armMeshR);
    const handR = handL.clone();
    rightArm.add(handR);

    // Legs
    leftLeg.position.set(-0.22, 0.96, 0);
    rightLeg.position.set(0.22, 0.96, 0);
    body.add(leftLeg, rightLeg);
    const legMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.96, 0.34), suitMat);
    legMeshL.position.y = -0.48;
    legMeshL.castShadow = true;
    leftLeg.add(legMeshL);
    const legMeshR = legMeshL.clone();
    rightLeg.add(legMeshR);

    // Awakening extra: orbiting Blue & Red orbs
    const orbBlue = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    orbBlue.position.set(1.2, 2.2, 0);
    const orbRed = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e })
    );
    orbRed.position.set(-1.2, 2.2, 0);
    auraGroup.add(orbBlue, orbRed);
    awakeningExtras.push(orbBlue, orbRed);
  } else if (id === 'whitebeard') {
    const coatMat = makeMat(0xf8fafc, 0x334155, 0.08, 0.5, 0.1);
    const goldMat = makeMat(0xf59e0b, 0x92400e, 0.25, 0.35, 0.65);
    const pantsMat = makeMat(0x1e293b, 0, 0, 0.7, 0.1);
    const bandanaMat = makeMat(0x0f172a, 0, 0, 0.8, 0.1);
    const mustacheMat = makeMat(0xffffff, 0xe2e8f0, 0.2, 0.4, 0.1);

    // Broad muscular shirtless torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.25, 0.62), skinMat);
    torso.position.y = 1.6;
    torso.castShadow = true;
    body.add(torso);

    // Iconic chest scar
    const scarMat = makeMat(0xb91c1c, 0x7f1d1d, 0.1);
    const scar = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.06, 0.05), scarMat);
    scar.position.set(0, 1.75, 0.31);
    scar.rotation.z = -0.35;
    body.add(scar);

    // Sash belt
    const sash = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.24, 0.66), makeMat(0xb91c1c));
    sash.position.y = 1.05;
    body.add(sash);

    // Draped Captain Coat on back + gold epaulets
    const cape = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.75, 0.18), coatMat);
    cape.position.set(0, 1.38, -0.38);
    cape.rotation.x = 0.09;
    cape.castShadow = true;
    body.add(cape);

    const epL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.42), goldMat);
    epL.position.set(-0.68, 2.24, -0.05);
    const epR = epL.clone();
    epR.position.x = 0.68;
    body.add(epL, epR);

    // Head
    head.position.set(0, 2.52, 0);
    body.add(head);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.62, 0.56), skinMat);
    skull.castShadow = true;
    head.add(skull);

    // Bandana
    const bandana = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.26, 0.6), bandanaMat);
    bandana.position.y = 0.24;
    head.add(bandana);

    // Iconic Giant White Crescent Mustache!
    const mustacheGroup = new THREE.Group();
    mustacheGroup.position.set(0, -0.1, 0.32);
    const mLeft = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.72, 6), mustacheMat);
    mLeft.rotation.z = Math.PI * 0.62;
    mLeft.position.set(-0.34, 0.08, 0);
    const mRight = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.72, 6), mustacheMat);
    mRight.rotation.z = -Math.PI * 0.62;
    mRight.position.set(0.34, 0.08, 0);
    mustacheGroup.add(mLeft, mRight);
    head.add(mustacheGroup);

    // Arms (muscular)
    leftArm.position.set(-0.78, 2.08, 0);
    rightArm.position.set(0.78, 2.08, 0);
    body.add(leftArm, rightArm);

    const armMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.05, 0.38), skinMat);
    armMeshL.position.y = -0.45;
    armMeshL.castShadow = true;
    leftArm.add(armMeshL);
    const armMeshR = armMeshL.clone();
    rightArm.add(armMeshR);

    // Bisento (Murakumogiri) in Right Hand
    const bisento = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 3.6, 8), goldMat);
    pole.position.y = 0.4;
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 1.05, 0.28),
      makeMat(0xe2e8f0, 0x94a3b8, 0.25, 0.2, 0.85)
    );
    blade.position.set(0, 2.45, 0.06);
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 6, 12), goldMat);
    guard.position.set(0, 1.9, 0);
    bisento.add(pole, blade, guard);
    bisento.position.set(0, -0.82, 0.25);
    bisento.rotation.x = Math.PI * 0.42;
    rightArm.add(bisento);
    weapon = bisento;

    // Awakening Quake Spheres on Fists
    const qMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.65,
      wireframe: true,
    });
    const qL = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), qMat);
    qL.position.set(0, -0.95, 0);
    qL.visible = false;
    leftArm.add(qL);
    const qR = qL.clone();
    rightArm.add(qR);
    quakeFists = [qL, qR];

    // Legs
    leftLeg.position.set(-0.3, 0.96, 0);
    rightLeg.position.set(0.3, 0.96, 0);
    body.add(leftLeg, rightLeg);
    const legMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.96, 0.42), pantsMat);
    legMeshL.position.y = -0.48;
    legMeshL.castShadow = true;
    leftLeg.add(legMeshL);
    const legMeshR = legMeshL.clone();
    rightLeg.add(legMeshR);
  } else {
    // SIMON (Tengen Toppa Gurren Lagann)
    const jacketMat = makeMat(0x1d4ed8, 0x1e3a8a, 0.15, 0.5, 0.2);
    const capeMat = makeMat(0xdc2626, 0x7f1d1d, 0.2, 0.5, 0.1);
    const hairMat = makeMat(0x1e3a8a, 0x1d4ed8, 0.15, 0.5, 0.1);
    const glassesMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const drillMat = makeMat(0x10b981, 0x059669, 0.75, 0.25, 0.5);

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.05, 0.46), jacketMat);
    torso.position.y = 1.48;
    torso.castShadow = true;
    body.add(torso);

    // Glowing Core Drill necklace on chest
    const coreDrill = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 6), drillMat);
    coreDrill.rotation.x = Math.PI;
    coreDrill.position.set(0, 1.65, 0.28);
    body.add(coreDrill);

    // Iconic Flowing Red Gurren Cape
    const cape = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.55, 0.1), capeMat);
    cape.position.set(0, 1.32, -0.32);
    cape.rotation.x = 0.16;
    cape.castShadow = true;
    body.add(cape);

    // Head
    head.position.set(0, 2.3, 0);
    body.add(head);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.54, 0.52), skinMat);
    skull.castShadow = true;
    head.add(skull);

    // Iconic Red Star/Triangle Kamina Sunglasses
    const glasses = new THREE.Group();
    const gL = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 3), glassesMat);
    gL.rotation.z = Math.PI * 0.35;
    gL.position.set(-0.2, 0.06, 0.28);
    const gR = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 3), glassesMat);
    gR.rotation.z = -Math.PI * 0.35;
    gR.position.set(0.2, 0.06, 0.28);
    glasses.add(gL, gR);
    head.add(glasses);

    // Spiky dark-blue hair
    const hairBase = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.22, 0.58), hairMat);
    hairBase.position.y = 0.26;
    head.add(hairBase);
    for (let i = 0; i < 8; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 5), hairMat);
      const angle = (i / 8) * Math.PI * 2;
      spike.position.set(Math.cos(angle) * 0.22, 0.4, Math.sin(angle) * 0.22);
      spike.rotation.z = -Math.cos(angle) * 0.6;
      spike.rotation.x = Math.sin(angle) * 0.6;
      head.add(spike);
    }

    // Arms
    leftArm.position.set(-0.56, 1.92, 0);
    rightArm.position.set(0.56, 1.92, 0);
    body.add(leftArm, rightArm);

    const armMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.88, 0.28), jacketMat);
    armMeshL.position.y = -0.36;
    armMeshL.castShadow = true;
    leftArm.add(armMeshL);
    const armMeshR = armMeshL.clone();
    rightArm.add(armMeshR);

    // Spiral Energy Drill attached to Right Forearm!
    const drillGroup = new THREE.Group();
    const drillCone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.15, 8), drillMat);
    drillCone.rotation.x = Math.PI;
    drillCone.position.y = -0.55;
    const drillRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.34, 0.05, 6, 12),
      new THREE.MeshBasicMaterial({ color: 0x34d399 })
    );
    drillRing.rotation.x = Math.PI / 2;
    drillGroup.add(drillCone, drillRing);
    drillGroup.position.set(0, -0.78, 0.08);
    rightArm.add(drillGroup);
    spiralDrill = drillGroup;
    weapon = drillGroup;

    // Awakening extra: orbiting spiral rings
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.35 + i * 0.3, 0.05, 8, 24),
        new THREE.MeshBasicMaterial({
          color: 0x34d399,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
        })
      );
      ring.position.y = 1.6;
      ring.rotation.x = Math.PI / 3 + i * 0.7;
      auraGroup.add(ring);
      awakeningExtras.push(ring);
    }

    // Legs
    leftLeg.position.set(-0.22, 0.94, 0);
    rightLeg.position.set(0.22, 0.94, 0);
    body.add(leftLeg, rightLeg);
    const legMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.94, 0.32), makeMat(0x0f172a));
    legMeshL.position.y = -0.47;
    legMeshL.castShadow = true;
    leftLeg.add(legMeshL);
    const legMeshR = legMeshL.clone();
    rightLeg.add(legMeshR);
  }

  root.scale.setScalar(scale);

  return {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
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
    },
    updateVisuals(dt: number, elapsed: number, awakened: boolean) {
      if (spiralDrill) {
        spiralDrill.rotation.y += dt * (awakened ? 18 : 7);
      }
      if (awakened) {
        auraRing.rotation.z += dt * 3.5;
        auraShell.rotation.y -= dt * 2.5;
        const pulse = 1 + Math.sin(elapsed * 12) * 0.08;
        auraShell.scale.set(pulse, 1, pulse);
        if (id === 'gojo' && awakeningExtras.length >= 2) {
          awakeningExtras[0].position.set(
            Math.cos(elapsed * 3.5) * 1.25,
            2.1 + Math.sin(elapsed * 5) * 0.2,
            Math.sin(elapsed * 3.5) * 1.25
          );
          awakeningExtras[1].position.set(
            Math.cos(elapsed * 3.5 + Math.PI) * 1.25,
            2.1 + Math.cos(elapsed * 5) * 0.2,
            Math.sin(elapsed * 3.5 + Math.PI) * 1.25
          );
        }
        if (id === 'simon') {
          awakeningExtras.forEach((ring, i) => {
            ring.rotation.z += dt * (4 + i * 2);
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

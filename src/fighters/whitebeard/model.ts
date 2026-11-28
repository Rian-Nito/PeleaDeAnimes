import * as THREE from 'three';
import { createBaseRig, FighterRig, makeMat } from '../rig';

export function buildWhitebeardRig(scale = 1.28): FighterRig {
  const {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    auraGroup,
    skinMat,
    updateBaseAura,
  } = createBaseRig(0xf59e0b);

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
  const quakeFists = [qL, qR];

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
    weapon: bisento,
    setAwakened(active: boolean) {
      auraGroup.visible = active;
      quakeFists.forEach((q) => (q.visible = active));
    },
    updateVisuals(dt: number, elapsed: number, awakened: boolean) {
      if (!awakened) return;
      updateBaseAura(dt, elapsed);
      quakeFists.forEach((q) => {
        q.rotation.x += dt * 5;
        q.rotation.y += dt * 6;
      });
    },
  };
}

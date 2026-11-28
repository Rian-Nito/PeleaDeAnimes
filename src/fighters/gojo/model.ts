import * as THREE from 'three';
import { createBaseRig, FighterRig, makeMat } from '../rig';

export function buildGojoRig(scale = 1.0): FighterRig {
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
  } = createBaseRig(0x38bdf8);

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
  const blindfold = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.58), blindMat);
  blindfold.position.set(0, 0.05, 0.01);
  head.add(blindfold);

  // Six Eyes (glowing bright cyan, visible when blindfold is off)
  const sixEyes = new THREE.Group();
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
    setAwakened(active: boolean) {
      auraGroup.visible = active;
      blindfold.visible = !active;
      sixEyes.visible = active;
    },
    updateVisuals(dt: number, elapsed: number, awakened: boolean) {
      if (!awakened) return;
      updateBaseAura(dt, elapsed);
      orbBlue.position.set(
        Math.cos(elapsed * 3.5) * 1.25,
        2.1 + Math.sin(elapsed * 5) * 0.2,
        Math.sin(elapsed * 3.5) * 1.25
      );
      orbRed.position.set(
        Math.cos(elapsed * 3.5 + Math.PI) * 1.25,
        2.1 + Math.cos(elapsed * 5) * 0.2,
        Math.sin(elapsed * 3.5 + Math.PI) * 1.25
      );
    },
  };
}

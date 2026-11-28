import * as THREE from 'three';
import { createBaseRig, FighterRig, makeMat } from '../rig';

export function buildSimonRig(scale = 0.96): FighterRig {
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
  } = createBaseRig(0x10b981);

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
  const spiralDrill = new THREE.Group();
  const drillCone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.15, 8), drillMat);
  drillCone.rotation.x = Math.PI;
  drillCone.position.y = -0.55;
  const drillRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.34, 0.05, 6, 12),
    new THREE.MeshBasicMaterial({ color: 0x34d399 })
  );
  drillRing.rotation.x = Math.PI / 2;
  spiralDrill.add(drillCone, drillRing);
  spiralDrill.position.set(0, -0.78, 0.08);
  rightArm.add(spiralDrill);

  // Awakening extra: orbiting spiral rings
  const spiralRings: THREE.Mesh[] = [];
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
    spiralRings.push(ring);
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
    weapon: spiralDrill,
    setAwakened(active: boolean) {
      auraGroup.visible = active;
      spiralDrill.scale.setScalar(active ? 1.55 : 1.0);
    },
    updateVisuals(dt: number, elapsed: number, awakened: boolean) {
      spiralDrill.rotation.y += dt * (awakened ? 18 : 7);
      if (!awakened) return;
      updateBaseAura(dt, elapsed);
      spiralRings.forEach((ring, i) => {
        ring.rotation.z += dt * (4 + i * 2);
        ring.rotation.y += dt * (2.5 - i);
      });
    },
  };
}

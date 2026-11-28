import * as THREE from 'three';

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
  setAwakened: (active: boolean) => void;
  updateVisuals: (dt: number, elapsed: number, awakened: boolean) => void;
}

export interface BaseRigParts {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  auraGroup: THREE.Group;
  skinMat: THREE.MeshStandardMaterial;
  updateBaseAura: (dt: number, elapsed: number) => void;
}

export function makeMat(
  color: number,
  emissive = 0x000000,
  emissiveIntensity = 0,
  roughness = 0.55,
  metalness = 0.15
) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity,
    roughness,
    metalness,
  });
}

/** Creates shared skeleton groups, skin material, and ground/shell awakening aura. */
export function createBaseRig(auraColor: number): BaseRigParts {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const head = new THREE.Group();
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();
  const auraGroup = new THREE.Group();
  root.add(auraGroup);

  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1.55, 32),
    new THREE.MeshBasicMaterial({
      color: auraColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.08;
  auraGroup.add(auraRing);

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

  const skinMat = makeMat(0xf5c8a8, 0, 0, 0.7, 0.05);

  return {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    auraGroup,
    skinMat,
    updateBaseAura(dt: number, elapsed: number) {
      auraRing.rotation.z += dt * 3.5;
      auraShell.rotation.y -= dt * 2.5;
      const pulse = 1 + Math.sin(elapsed * 12) * 0.08;
      auraShell.scale.set(pulse, 1, pulse);
    },
  };
}

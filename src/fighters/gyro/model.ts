import * as THREE from 'three';
import { buildArticulatedLimb, tagPart, toonMat } from '../shared';
import type { PaletteChannel } from '../paletteChannels';
import type { FighterRig } from '../models';

export function poseValkyrieRiderLegs(rig: Pick<FighterRig, 'leftLeg' | 'rightLeg' | 'leftShin' | 'rightShin'>) {
  rig.leftLeg.rotation.x = rig.rightLeg.rotation.x = -0.75;
  rig.leftShin.rotation.x = rig.rightShin.rotation.x = 0.85;
}

export function buildGyro(body: THREE.Group) {
  const coat = toonMat(0x523864);
  const green = toonMat(0x56d69a);
  const skin = toonMat(0xe7b289);
  const hair = toonMat(0xd9a854);
  const leather = toonMat(0x332638);
  const horse = toonMat(0xa77855);
  function part(parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number,
    channel?: PaletteChannel) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    if (channel) mesh.userData.paletteChannel = channel;
    parent.add(mesh);
    return mesh;
  }
  const torso = tagPart(part(body, new THREE.CapsuleGeometry(0.37, 0.62, 3, 8), coat, 0, 1.55, 0), 'torso');
  torso.name = 'gyro-base-torso';
  torso.scale.z = 0.68;
  part(body, new THREE.BoxGeometry(0.66, 0.13, 0.49), leather, 0, 1.15, 0, 'belt.primary');
  for (const side of [-1, 1]) {
    part(body, new THREE.IcosahedronGeometry(0.16, 1), green, side * 0.38, 1.16, 0.09, 'equipment.details');
    for (let i = 0; i < 3; i++) {
      part(body, new THREE.SphereGeometry(0.061, 8, 6), green, side * 0.13, 1.41 + i * 0.18, 0.25, 'upperBody.details');
    }
  }

  const head = new THREE.Group();
  head.position.y = 2.08;
  body.add(head);
  part(head, new THREE.SphereGeometry(0.25, 12, 8), skin, 0, 0.24, 0, 'skin.base').scale.y = 1.18;
  const baseHair = new THREE.Group();
  baseHair.name = 'gyro-base-hair';
  head.add(baseHair);
  part(baseHair, new THREE.CapsuleGeometry(0.22, 0.33, 3, 8), hair, 0, 0.12, -0.14, 'hair.primary');
  const hat = new THREE.Group();
  hat.name = 'gyro-base-hat';
  head.add(hat);
  part(hat, new THREE.CylinderGeometry(0.42, 0.41, 0.067, 14), leather, 0, 0.44, 0, 'hat.primary');
  part(hat, new THREE.CylinderGeometry(0.22, 0.29, 0.25, 12), coat, 0, 0.57, 0, 'hat.primary');
  part(hat, new THREE.CylinderGeometry(0.275, 0.29, 0.07, 12), green, 0, 0.49, 0, 'hat.details');
  for (const side of [-1, 1]) {
    part(head, new THREE.BoxGeometry(0.08, 0.036, 0.035), leather, side * 0.10, 0.28, 0.233, 'eyes.iris');
    part(baseHair, new THREE.CapsuleGeometry(0.07, 0.33, 3, 6), hair, side * 0.23, 0.10, -0.02, 'hair.secondary');
  }
  const arm = (side: number) => {
    const limb = buildArticulatedLimb(coat, coat, skin, 0.13, 0.105, 0.09, 0.91, false, side > 0, 'torso', { endIsSkin: true });
    limb.upperMesh.name = 'base-outfit-sleeve';
    limb.upperGroup.position.set(side * 0.42, 1.96, 0);
    body.add(limb.upperGroup);
    return limb;
  };
  const leg = (side: number) => {
    const limb = buildArticulatedLimb(leather, leather, coat, 0.15, 0.12, 0.1, 1.02, true, side > 0, 'body');
    limb.upperGroup.position.set(side * 0.19, 1.02, 0);
    body.add(limb.upperGroup);
    return limb;
  };
  const left = arm(-1), right = arm(1), leftLeg = leg(-1), rightLeg = leg(1);
  const handBall = part(right.lowerGroup, new THREE.IcosahedronGeometry(0.14, 1), green, 0.05, -0.42, 0.04, 'equipment.primary');
  handBall.visible = false;
  const mount = new THREE.Group();
  mount.visible = false;
  part(mount, new THREE.SphereGeometry(1, 10, 8), horse, 0, 1.12, -0.22, 'mount.coat').scale.set(0.51, 0.51, 1.02);
  part(mount, new THREE.BoxGeometry(0.76, 0.17, 0.8), coat, 0, 1.55, -0.21, 'mount.primary').name = 'valkyrie-base-saddle';
  part(mount, new THREE.CapsuleGeometry(0.29, 0.53, 3, 8), horse, 0, 1.58, 0.57, 'mount.coat').rotation.x = 0.53;
  part(mount, new THREE.BoxGeometry(0.42, 0.41, 0.66), horse, 0, 2.04, 0.92, 'mount.coat').rotation.x = 0.24;
  const limbs: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    part(mount, new THREE.ConeGeometry(0.10, 0.28, 5), horse, side * 0.14, 2.33, 0.76, 'mount.coat');
    for (const z of [-0.82, 0.42]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.33, 1.05, z);
      mount.add(pivot);
      part(pivot, new THREE.CylinderGeometry(0.14, 0.09, 0.91, 6), horse, 0, -0.45, 0, 'mount.coat');
      part(pivot, new THREE.BoxGeometry(0.22, 0.17, 0.24), leather, 0, -0.94, 0.03, 'mount.hooves');
      limbs.push(pivot);
    }
  }
  const breaker = new THREE.Group();
  breaker.position.set(0.85, 1.85, -0.36);
  breaker.visible = false;
  const amber = new THREE.MeshBasicMaterial({ color: 0xffc04e, transparent: true, opacity: 0.72 });
  part(breaker, new THREE.IcosahedronGeometry(0.23, 0), amber, 0, 0.57, 0).scale.y = 1.35;
  part(breaker, new THREE.ConeGeometry(0.34, 0.73, 7), amber, 0, 0.08, 0).rotation.z = Math.PI;
  part(breaker, new THREE.TorusGeometry(0.48, 0.034, 6, 20), amber, 0, 0.31, 0).rotation.y = 0.7;
  body.add(breaker);
  const tail = part(mount, new THREE.CapsuleGeometry(0.09, 0.64, 3, 6), leather, 0, 0.96, -1.3, 'mount.details');
  tail.rotation.x = 0.33;
  body.position.y = 0;
  return {
    head, mount, limbs, breaker, handBall, riderPivot: new THREE.Group(),
    leftArm: left.upperGroup, leftForearm: left.lowerGroup, rightArm: right.upperGroup, rightForearm: right.lowerGroup,
    leftLeg: leftLeg.upperGroup, leftShin: leftLeg.lowerGroup, rightLeg: rightLeg.upperGroup, rightShin: rightLeg.lowerGroup,
  };
}

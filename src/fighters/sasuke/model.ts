import * as THREE from 'three';
import { buildAnimeHead, buildArticulatedLimb, tagPart, toonMat } from '../shared';
import { buildArcadeHair } from '../shared/arcadeHair';

export function buildSasuke(body: THREE.Group) {
  const skin = toonMat(0xcfa78e);
  const cloth = toonMat(0xe2e2df, 0, 0, THREE.FrontSide, true);
  const pants = toonMat(0x30374c);
  const rope = toonMat(0x79619b);
  const hair = toonMat(0x202330, 0, 0, THREE.FrontSide, true);
  const wrap = toonMat(0x191923);
  const steel = toonMat(0xc9d8ea);
  function part(parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material,
    x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  tagPart(part(body, new THREE.CylinderGeometry(0.355, 0.28, 0.71, 8), cloth, 0, 1.55, 0), 'torso').scale.z = 0.63;
  tagPart(part(body, new THREE.SphereGeometry(0.27, 8, 6), skin, 0, 1.78, 0.14), 'torso', { isSkin: true })
    .scale.set(0.62, 0.9, 0.45);
  tagPart(part(body, new THREE.CylinderGeometry(0.29, 0.32, 0.25, 8), pants, 0, 1.06, 0), 'body').scale.z = 0.74;
  const belt = part(body, new THREE.TorusGeometry(0.31, 0.07, 6, 20), rope, 0, 1.18, 0);
  belt.rotation.x = Math.PI / 2;
  belt.scale.y = 0.81;
  for (const side of [-1, 1]) {
    const collar = part(body, new THREE.BoxGeometry(0.11, 0.46, 0.11), cloth, side * 0.18, 1.82, 0.19);
    collar.rotation.z = -side * 0.39;
    const knot = part(body, new THREE.TorusGeometry(0.13, 0.055, 6, 12), rope, side * 0.12, 1.15, -0.27);
    knot.rotation.z = side * 0.43;
  }

  const { headGroup: head, eyesGroup } = buildAnimeHead('sasuke', skin, 0xb91c1c, 0.275, true);
  head.position.y = 2.14;
  body.add(head);
  const hairShape = buildArcadeHair([
    { root: [-0.10, 0.25, 0.18], shoulder: [-0.23, 0.17, 0.25], tip: [-0.28, -0.14, 0.20], width: 0.075, depth: 0.042 },
    { root: [-0.035, 0.27, 0.19], shoulder: [-0.12, 0.19, 0.277], tip: [-0.17, 0.066, 0.27], width: 0.057, depth: 0.041 },
    { root: [0.04, 0.27, 0.18], shoulder: [0.14, 0.18, 0.277], tip: [0.21, -0.16, 0.25], width: 0.072, depth: 0.048 },
    { root: [0.15, 0.24, 0.13], shoulder: [0.26, 0.10, 0.223], tip: [0.295, -0.19, 0.14], width: 0.06, depth: 0.044 },
    { root: [-0.17, 0.22, -0.08], shoulder: [-0.25, 0.25, -0.18], tip: [-0.36, 0.31, -0.36], width: 0.083, depth: 0.056 },
    { root: [-0.07, 0.25, -0.1], shoulder: [-0.124, 0.31, -0.23], tip: [-0.24, 0.40, -0.43], width: 0.095, depth: 0.061 },
    { root: [0.06, 0.25, -0.11], shoulder: [0.08, 0.27, -0.24], tip: [0.12, 0.35, -0.44], width: 0.092, depth: 0.063 },
    { root: [0.19, 0.18, -0.10], shoulder: [0.24, 0.17, -0.24], tip: [0.36, 0.18, -0.40], width: 0.084, depth: 0.055 },
  ], 0.305, 0.261, 0.09);
  const baseHair = tagPart(part(head, hairShape, hair, 0, 0, 0), 'hair', { isDefaultMesh: true });
  baseHair.name = 'hebi-base-hair';

  const arm = (side: number) => {
    const limb = buildArticulatedLimb(cloth, wrap, skin, 0.145, 0.108, 0.081, 0.7, false, side > 0,
      'torso', { endIsSkin: true, sculptedProfileSegments: 8 });
    limb.upperGroup.position.set(side * 0.38, 1.83, 0);
    body.add(limb.upperGroup);
    return limb;
  };
  const leg = (side: number) => {
    const limb = buildArticulatedLimb(pants, pants, wrap, 0.153, 0.117, 0.094, 0.94, true, side > 0,
      'body', { sculptedProfileSegments: 8 });
    limb.upperGroup.position.set(side * 0.17, 0.94, 0);
    body.add(limb.upperGroup);
    return limb;
  };
  const left = arm(-1), right = arm(1), leftLeg = leg(-1), rightLeg = leg(1);
  const weapon = new THREE.Group();
  tagPart(weapon, 'weapon', { isDefaultMesh: true });
  weapon.position.set(0, -0.32, 0.075);
  right.lowerGroup.add(weapon);
  part(weapon, new THREE.BoxGeometry(0.12, 0.24, 0.105), wrap, 0, -0.05, 0);
  part(weapon, new THREE.BoxGeometry(0.18, 0.046, 0.13), steel, 0, -0.17, 0);
  part(weapon, new THREE.CylinderGeometry(0.055, 0.035, 0.97, 4), steel, 0, -0.68, 0).scale.z = 0.42;
  const tip = part(weapon, new THREE.ConeGeometry(0.035, 0.11, 4), steel, 0, -1.22, 0);
  tip.rotation.x = Math.PI;
  tip.scale.z = 0.42;

  const insightEyes = new THREE.Group();
  insightEyes.visible = false;
  const eyeRing = new THREE.RingGeometry(0.023, 0.033, 16);
  const glow = new THREE.MeshBasicMaterial({ color: 0xff6666 });
  const tomoe = new THREE.CircleGeometry(0.005, 7);
  const ink = new THREE.MeshBasicMaterial({ color: 0x181019 });
  for (const side of [-1, 1]) {
    part(insightEyes, eyeRing, glow, side * 0.102, 0.015, 0.265);
    for (let i = 0; i < 3; i++) {
      const angle = -Math.PI / 2 + i * Math.PI * 2 / 3;
      part(eyesGroup, tomoe, ink, side * 0.102 + Math.cos(angle) * 0.021,
        0.015 + Math.sin(angle) * 0.021, 0.264);
    }
  }
  head.add(insightEyes);

  const marks = new THREE.MeshBasicMaterial({ color: 0x26162e, side: THREE.DoubleSide });
  const fleck = new THREE.CircleGeometry(0.058, 3);
  const regions = [
    { at: 50, groups: [{ parent: body, x: 0.13, y: 1.92, z: 0.24 }] },
    { at: 65, groups: [{ parent: head, x: 0.147, y: -0.10, z: 0.224 }, { parent: left.upperGroup, x: 0, y: 0.02, z: 0.14 }] },
    { at: 80, groups: [{ parent: body, x: 0.18, y: 1.57, z: 0.23 }, { parent: right.lowerGroup, x: 0, y: -0.1, z: 0.09 }] },
    { at: 90, groups: [{ parent: left.lowerGroup, x: -0.02, y: -0.18, z: 0.10 }, { parent: leftLeg.upperGroup, x: 0.04, y: -0.12, z: 0.15 }] },
    { at: 100, groups: [{ parent: rightLeg.upperGroup, x: -0.01, y: -0.16, z: 0.16 }, { parent: head, x: -0.12, y: 0.12, z: 0.26 }] },
  ].map(({ at, groups }) => ({ at, meshes: groups.flatMap(({ parent, x, y, z }) =>
    [-1, 0, 1].map(index => {
      const mesh = part(parent, fleck, marks, x + index * 0.036, y - Math.abs(index) * 0.044, z);
      mesh.rotation.z = index * 0.8;
      mesh.scale.set(0.68, 1.18, 1);
      mesh.castShadow = false;
      mesh.visible = false;
      mesh.userData.keepFormColor = true;
      return mesh;
    })) }));

  const longHair = new THREE.Group();
  longHair.name = 'hebi-cursed-hair';
  head.add(longHair);
  const longSpike = new THREE.ConeGeometry(0.095, 0.51, 4);
  for (const x of [-0.23, -0.14, -0.05, 0.05, 0.14, 0.23]) {
    const spike = part(longHair, longSpike, hair, x, -0.07 + Math.abs(x) * 0.4, -0.26);
    spike.rotation.set(-2.57, x, x * 2.8);
  }

  const wingMaterial = toonMat(0x726469, 0, 0, THREE.FrontSide, true);
  const palmGeo = new THREE.IcosahedronGeometry(0.54, 0);
  const fingerGeo = new THREE.CapsuleGeometry(0.095, 0.67, 3, 6);
  const nails = toonMat(0x453841);
  const nailGeo = new THREE.ConeGeometry(0.081, 0.31, 4);
  const wings = [-1, 1].map(side => {
    const wing = new THREE.Group();
    wing.name = side < 0 ? 'hebi-wing-left' : 'hebi-wing-right';
    wing.userData.keepFormColor = true;
    wing.position.set(side * 0.33, 1.68, -0.26);
    const joint = part(wing, new THREE.CapsuleGeometry(0.22, 0.62, 3, 6), wingMaterial, side * 0.35, 0.23, -0.10);
    joint.rotation.z = -side * 1.04;
    const palm = part(wing, palmGeo, wingMaterial, side * 0.77, 0.46, -0.10);
    palm.scale.set(1.38, 0.9, 0.42);
    for (let i = 0; i < 5; i++) {
      const digit = new THREE.Group();
      digit.position.set(side * (0.84 + i * 0.15), 0.26 + i * 0.13, -0.10);
      digit.rotation.z = side * (-1.48 + i * 0.37);
      digit.scale.setScalar(0.62 + 0.10 * i);
      part(digit, fingerGeo, wingMaterial, 0, 0.48, 0);
      part(digit, nailGeo, nails, 0, 0.91, 0.015);
      wing.add(digit);
    }
    body.add(wing);
    wing.visible = false;
    return { side, wing };
  });
  longHair.visible = false;
  const updateHebiForm = (storm: number, awakened: boolean, motion: number, folded: boolean) => {
    skin.color.setHex(awakened ? 0x8f797d : 0xcfa78e);
    hair.color.setHex(awakened ? 0x59647e : 0x202330);
    longHair.visible = awakened;
    for (const region of regions) {
      for (const mark of region.meshes) mark.visible = awakened || storm + 1e-8 >= region.at;
    }
    for (const { side, wing } of wings) {
      wing.visible = awakened;
      if (awakened) {
        wing.rotation.y = side * (folded ? 1.18 : -0.17 + motion * 0.37);
        wing.rotation.z = side * (folded ? 1.01 : 0.17 + motion * 0.30);
      }
    }
  };

  return { head, weapon, insightEyes, updateHebiForm, leftArm: left.upperGroup, leftForearm: left.lowerGroup,
    rightArm: right.upperGroup, rightForearm: right.lowerGroup, leftLeg: leftLeg.upperGroup,
    leftShin: leftLeg.lowerGroup, rightLeg: rightLeg.upperGroup, rightShin: rightLeg.lowerGroup };
}

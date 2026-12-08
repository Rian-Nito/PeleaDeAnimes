import * as THREE from 'three';
import { buildAnimeHead, buildArticulatedLimb, tagPart, toonMat } from '../shared';
import { blockyBoot, blockyGrip, blockySegments } from '../shared/blockyLimbs';
import { chamferedProfile } from '../shared/chamferedProfile';
import type { PaletteChannel } from '../../cosmetics/paletteChannels';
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
  const saddle = toonMat(0x523864);
  function part(parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number,
    channel?: PaletteChannel) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    if (channel) mesh.userData.paletteChannel = channel;
    parent.add(mesh);
    return mesh;
  }
  const torso = tagPart(new THREE.Group(), 'torso');
  torso.name = 'gyro-base-torso';
  body.add(torso);
  part(torso, chamferedProfile([
    [-.658, .185, .135, .067, -.015], [-.454, .320, .219, .072, -.013],
    [-.278, .297, .196, .063, -.021], [-.079, .339, .219, .079, -.018],
    [.234, .406, .246, .086, -.016], [.419, .393, .219, .074, -.018],
    [.502, .260, .181, .077, -.025], [.56, .162, .129, .055, -.020],
  ]), coat, 0, 1.55, 0, 'upperBody.primary');
  part(torso, chamferedProfile([
    [-.065, .325, .226, .076], [-.047, .337, .242, .077], [.049, .337, .240, .073], [.065, .324, .227, .073],
  ]), leather, 0, 1.15, 0, 'belt.primary');
  const beltBalls = new THREE.Group();
  beltBalls.name = 'gyro-base-belt-balls';
  body.add(beltBalls);
  for (const side of [-1, 1]) {
    part(beltBalls, new THREE.IcosahedronGeometry(.16, 1), green, side * .38, 1.16, .09, 'equipment.details');
    for (let i = 0; i < 3; i++) {
      part(torso, new THREE.SphereGeometry(.061, 8, 6), green, side * .13, 1.41 + i * .18, .25, 'upperBody.details');
    }
  }

  const head = new THREE.Group();
  head.position.y = 2.08;
  body.add(head);
  const gyroSkullGeo = chamferedProfile([
    [-.278, .090, .093, .041, .033], [-.204, .158, .172, .047, .024],
    [-.099, .205, .204, .057, .022], [.044, .231, .218, .066, .002],
    [.165, .208, .209, .070, -.015], [.255, .148, .140, .056, -.022],
  ]);
  const { headGroup: gyroFaceHead } = buildAnimeHead('gyro', skin, 0x10b981, 0.258, true, true, gyroSkullGeo);
  gyroFaceHead.position.y = 0.24;
  head.add(gyroFaceHead);
  const baseHair = new THREE.Group();
  baseHair.name = 'gyro-base-hair';
  head.add(baseHair);
  part(baseHair, chamferedProfile([
    [-.286, .140, .114, .053, -.068], [-.165, .203, .156, .065, -.045],
    [-.026, .218, .167, .069, -.024], [.166, .230, .171, .067],
    [.294, .197, .148, .067], [.35, .112, .096, .045],
  ]), hair, 0, .12, -.14, 'hair.primary');
  const hat = new THREE.Group();
  hat.name = 'gyro-base-hat';
  head.add(hat);
  const brim = chamferedProfile([
    [-.029, .397, .353, .136, .018], [-.011, .426, .373, .141, .021],
    [.024, .429, .376, .145, .019], [.042, .403, .351, .135, .016],
  ]);
  const brimPoints = brim.getAttribute('position');
  for (let i = 0; i < brimPoints.count; i++) {
    brimPoints.setY(i, brimPoints.getY(i) + .084 * (Math.abs(brimPoints.getX(i)) / .429) ** 2);
  }
  brim.computeVertexNormals();
  part(hat, brim, leather, 0, .44, 0, 'hat.primary');
  part(hat, chamferedProfile([
    [-.123, .268, .251, .099], [.034, .243, .220, .093, -.011],
    [.108, .205, .191, .075, -.012], [.129, .160, .162, .066, -.012],
  ]), coat, 0, .57, 0, 'hat.primary');
  part(hat, chamferedProfile([
    [-.035, .285, .270, .094], [.031, .265, .247, .086, -.004],
  ]), green, 0, .518, 0, 'hat.details');
  for (const side of [-1, 1]) {
    part(baseHair, chamferedProfile([
      [-.222, .026, .019, .011, -.039, side * .071], [-.13, .060, .048, .026, -.018, side * .038],
      [.054, .065, .067, .029], [.179, .048, .055, .025, -.014, -side * .020],
    ]), hair, side * .23, .10, -.02, 'hair.secondary');
  }
  const riderArm = blockySegments(.455, .138, .105, .090, .87, .045,
    { upper: 1.01, lower: 1.04, offset: -.011 });
  const arm = (side: number) => {
    const limb = buildArticulatedLimb(coat, coat, skin, .13, .105, .09, .91, false, side > 0, 'torso', {
      endIsSkin: true, arcadeShape: true,
      geometry: { ...riderArm, end: blockyGrip(.084, .143, .054, side > 0) },
    });
    limb.upperMesh.name = 'base-outfit-sleeve';
    limb.upperGroup.position.set(side * 0.42, 1.96, 0);
    body.add(limb.upperGroup);
    return limb;
  };
  const riderLeg = {
    ...blockySegments(.51, .155, .118, .097, .88, .032, { upper: 1.02, lower: 1.04, offset: -.009 }),
    end: blockyBoot(-.51, .105, .176, .229, .093, .084),
  };
  const leg = (side: number) => {
    const limb = buildArticulatedLimb(leather, leather, coat, .15, .12, .1, 1.02, true, side > 0, 'body', {
      arcadeShape: true, geometry: riderLeg,
    });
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
  part(mount, new THREE.BoxGeometry(0.76, 0.17, 0.8), saddle, 0, 1.55, -0.21, 'mount.primary').name = 'valkyrie-base-saddle';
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
  breaker.position.set(0.88, 1.92, -0.32);
  breaker.visible = false;
  const amber = new THREE.MeshBasicMaterial({ color: 0xffc04e, transparent: true, opacity: 0.84 });
  const emerald = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.78 });
  part(breaker, new THREE.IcosahedronGeometry(0.28, 0), amber, 0, 0.62, 0).scale.y = 1.38;
  part(breaker, new THREE.ConeGeometry(0.42, 0.86, 7), amber, 0, 0.08, 0).rotation.z = Math.PI;
  const ringA = part(breaker, new THREE.TorusGeometry(0.58, 0.042, 6, 20), amber, 0, 0.34, 0);
  ringA.rotation.y = 0.7;
  const ringB = part(breaker, new THREE.TorusGeometry(0.46, 0.036, 6, 18), emerald, 0, 0.34, 0);
  ringB.rotation.x = Math.PI / 2.6;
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

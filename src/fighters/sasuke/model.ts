import * as THREE from 'three';
import { buildAnimeHead, buildArticulatedLimb, tagPart, toonMat } from '../shared';
import { buildArcadeHair } from '../shared/arcadeHair';
import { blockyBoot, blockyGrip, blockySegments } from '../shared/blockyLimbs';
import { chamferedProfile } from '../shared/chamferedProfile';

export function buildSasuke(body: THREE.Group) {
  const skin = toonMat(0xcfa78e);
  const cloth = new THREE.MeshStandardMaterial({ color: 0xe2e2df, roughness: .96 });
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

  tagPart(part(body, chamferedProfile([
    [-.355, .277, .154, .064, -.012], [-.285, .300, .177, .060, -.011],
    [-.090, .291, .172, .073, -.012], [.130, .354, .205, .071, -.016],
    [.293, .368, .210, .066, -.019], [.370, .219, .173, .052, -.020],
  ]), cloth, 0, 1.55, 0), 'torso').name = 'sasuke-base-torso';
  tagPart(part(body, chamferedProfile([
    [-.200, .030, .042, .013, .018], [-.091, .091, .075, .029, .028],
    [.067, .131, .085, .041, .017], [.189, .133, .073, .043, .006],
    [.247, .094, .048, .034, -.015],
  ]), skin, 0, 1.78, .14), 'torso', { isSkin: true }).name = 'sasuke-base-shirt-opening';
  tagPart(part(body, chamferedProfile([
    [-.127, .305, .184, .078], [-.062, .321, .219, .078], [.122, .292, .199, .069],
  ]), pants, 0, 1.06, 0), 'body').name = 'sasuke-base-pelvis';
  const belt = tagPart(part(body, new THREE.TorusGeometry(.31, .07, 6, 20), rope, 0, 1.18, 0),
    'body', { paletteChannel: 'belt.primary' });
  belt.rotation.x = Math.PI / 2;
  belt.scale.y = 0.81;
  belt.name = 'sasuke-base-belt';
  for (const side of [-1, 1]) {
    const collar = tagPart(part(body, chamferedProfile([
      [-.229, .043, .035, .015], [-.113, .052, .051, .017],
      [.136, .064, .056, .014, -.012], [.227, .047, .037, .013, -.027],
    ]), cloth, side * .18, 1.82, .19), 'torso', { paletteChannel: 'collar.primary' });
    collar.rotation.z = -side * 0.39;
    collar.name = 'sasuke-base-lapel';
    const knot = tagPart(part(body, new THREE.TorusGeometry(.13, .055, 6, 12), rope, side * .12, 1.15, -.27),
      'body', { paletteChannel: 'belt.primary' });
    knot.rotation.z = side * 0.43;
    knot.name = 'sasuke-base-belt';
  }

  const { headGroup: head, eyesGroup } = buildAnimeHead('sasuke', skin, 0xb91c1c, .275, true, true,
    chamferedProfile([
      [-.269, .067, .086, .034, .042], [-.216, .139, .157, .047, .037], [-.115, .204, .205, .069, .016],
      [.026, .246, .224, .076, .003], [.154, .234, .209, .086, -.014], [.245, .154, .151, .065, -.016],
      [.271, .067, .077, .034, -.019],
    ]));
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

  const hebiArm = blockySegments(.35, .138, .106, .077, .85, .035,
    { upper: 1.09, lower: 1.04, offset: -.013 });
  const arm = (side: number) => {
    const limb = buildArticulatedLimb(cloth, wrap, skin, 0.145, 0.108, 0.081, 0.7, false, side > 0,
      'torso', { endIsSkin: true, arcadeShape: true,
        geometry: { ...hebiArm, end: blockyGrip(.073, .116, .050, side > 0) } });
    limb.upperGroup.position.set(side * 0.38, 1.83, 0);
    limb.upperMesh.name = 'base-outfit-sleeve';
    body.add(limb.upperGroup);
    return limb;
  };
  const hebiLeg = {
    ...blockySegments(.47, .154, .110, .094, .89, .042, { upper: 1.10, lower: 1.01, offset: -.009 }),
    end: blockyBoot(-.468, .098, .161, .160, .081, .087),
  };
  const leg = (side: number) => {
    const limb = buildArticulatedLimb(pants, pants, wrap, 0.153, 0.117, 0.094, 0.94, true, side > 0,
      'body', { arcadeShape: true, geometry: hebiLeg });
    limb.upperGroup.position.set(side * 0.17, 0.94, 0);
    body.add(limb.upperGroup);
    return limb;
  };
  const left = arm(-1), right = arm(1), leftLeg = leg(-1), rightLeg = leg(1);
  const weapon = new THREE.Group();
  tagPart(weapon, 'weapon', { isDefaultMesh: true });
  weapon.position.set(0, -0.32, 0.075);
  right.lowerGroup.add(weapon);
  tagPart(part(weapon, new THREE.BoxGeometry(.12, .24, .105), wrap, 0, -.05, 0),
    'weapon', { paletteChannel: 'weapon.handle' });
  tagPart(part(weapon, new THREE.BoxGeometry(.18, .046, .13), steel, 0, -.17, 0),
    'weapon', { paletteChannel: 'weapon.details' });
  tagPart(part(weapon, chamferedProfile([
    [-.487, .031, .012, .006, -.007], [-.291, .037, .016, .007, -.004],
    [.403, .053, .020, .009], [.488, .045, .020, .008],
  ]), steel, 0, -.68, 0), 'weapon', { paletteChannel: 'weapon.blade' });
  const tip = tagPart(part(weapon, new THREE.ConeGeometry(.035, .11, 4), steel, 0, -1.22, 0),
    'weapon', { paletteChannel: 'weapon.blade' });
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
  const fingerGeo = chamferedProfile([
    [-.421, .042, .039, .018], [-.272, .080, .066, .029],
    [.054, .094, .075, .031], [.273, .081, .071, .033], [.418, .045, .047, .019],
  ]);
  const nails = toonMat(0x453841);
  const nailGeo = new THREE.ConeGeometry(0.081, 0.31, 4);
  const wings = [-1, 1].map(side => {
    const wing = new THREE.Group();
    wing.name = side < 0 ? 'hebi-wing-left' : 'hebi-wing-right';
    wing.userData.keepFormColor = true;
    wing.position.set(side * 0.33, 1.68, -0.26);
    const joint = part(wing, chamferedProfile([
      [-.52, .076, .084, .040], [-.34, .159, .138, .064],
      [.077, .223, .173, .068], [.31, .191, .156, .065], [.51, .075, .075, .034],
    ]), wingMaterial, side * .35, .23, -.10);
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

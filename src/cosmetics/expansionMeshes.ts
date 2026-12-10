import * as THREE from 'three';
import type { GearMeshFactory, MountedGearHandle } from './gearMeshes';
import type { FighterRig } from '../fighters/models';
import type { PaletteChannel } from './paletteChannels';
import {
  EXPANSION_PIECES, type AccessoryPattern, type CoatPattern, type ExpansionItem, type FistPattern,
  type HeadPattern, type LegPattern, type MountPattern, type WeaponPattern,
} from './expansionCatalog';
import { createBallSurface, getSteelBallStyle } from '../fighters/gyro/steelBallVisual';
import { inferMeshSlot, mergeParts } from '../fighters/shared';
import { chamferedBand, chamferedBlock, chamferedProfile } from '../fighters/shared/chamferedProfile';
import { faceOutfitFit, fitOutfitSocket, footwearFloor } from './outfitFit';

type Point = [number, number];
type Band = [height: number, width: number, depth: number];
type Add = (geo: THREE.BufferGeometry, channel: PaletteChannel, x: number, y: number, z: number, detail?: boolean) => THREE.Mesh;
type Socket = (parent: THREE.Object3D) => Add;

// Each garment opens at its own waist or hem and follows the pivots of the existing rig.
const COATS: Record<CoatPattern, readonly [number, number, number, number, number, number]> = {
  // hem height, hem width, waist width, chest width, collar height, sleeve width
  apron: [-.88, .37, .32, .40, .11, .13], poncho: [-.77, .66, .53, .47, .16, .17],
  parka: [-.94, .43, .43, .49, .22, .19], racing: [-.47, .33, .29, .41, .075, .134],
  asymmetric: [-.93, .51, .32, .47, .15, .158], duster: [-1.07, .51, .36, .42, .13, .15],
  ceremony: [-.93, .46, .35, .48, .25, .16], plate: [-.53, .39, .31, .49, .18, .182],
  panels: [-.89, .43, .32, .48, .20, .152], tattered: [-.99, .53, .36, .45, .16, .153],
  sunburst: [-1.01, .57, .34, .49, .23, .164], hoodie: [-.66, .39, .38, .43, .16, .153],
  jersey: [-.56, .36, .35, .42, .045, .137], bomber: [-.47, .38, .43, .48, .09, .165],
  zipper: [-.60, .38, .34, .43, .13, .147], yukata: [-.97, .51, .36, .43, .06, .183],
  oversized: [-.72, .47, .44, .52, .12, .182], ring: [-.53, .36, .33, .40, .04, .13],
  gakuran: [-1.02, .48, .34, .44, .19, .143], shibuya: [-.64, .39, .34, .44, .13, .146],
  tactical: [-.59, .40, .36, .46, .10, .152], oni: [-.76, .42, .36, .49, .11, .165],
  heian: [-.99, .52, .35, .49, .24, .188], bound: [-.75, .40, .37, .46, .17, .163],
  hebi_disciple: [-.62, .34, .31, .395, .12, .162],
  hebi_taka: [-1.48, .51, .35, .427, .245, .18],
  hebi_dark: [-1.04, .46, .32, .418, .15, .162],
  hebi_crimson: [-.74, .368, .305, .411, .19, .157],
};

const LEGS: Record<LegPattern, readonly [number, number, number, number, number, number]> = {
  // hip, knee, ankle, boot height, sole width, toe length
  medical: [.16, .126, .109, .095, .211, .32], travel: [.169, .128, .103, .19, .235, .34],
  winter: [.190, .156, .129, .29, .278, .385], race: [.158, .118, .100, .19, .202, .325],
  flared: [.161, .126, .175, .095, .24, .34], chaps: [.181, .142, .119, .245, .247, .37],
  ceremony: [.172, .14, .108, .260, .23, .35], plate: [.185, .149, .121, .27, .253, .36],
  servo: [.179, .13, .103, .235, .237, .367], ragged: [.180, .145, .127, .22, .249, .36],
  golden: [.174, .132, .119, .269, .238, .362], denim: [.160, .122, .111, .097, .215, .332],
  track: [.175, .147, .108, .093, .222, .34], casual: [.165, .127, .103, .11, .246, .354],
  jogger: [.167, .134, .088, .132, .214, .355], sandals: [.186, .151, .138, .071, .216, .34],
  cargo: [.192, .159, .127, .145, .265, .389], shorts: [.176, .153, .110, .15, .212, .304],
  school: [.170, .143, .118, .165, .234, .363], torn: [.177, .134, .117, .163, .244, .364],
  tactical: [.190, .153, .127, .256, .253, .371], hakama: [.197, .210, .188, .069, .227, .345],
  wrap: [.173, .139, .119, .225, .244, .351],
};

const tube = (top: number, bottom: number, height: number, sides = 8) => new THREE.CylinderGeometry(top, bottom, height, sides);
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const gem = (r: number) => new THREE.OctahedronGeometry(r);
const ring = (r: number, thickness = .015, sides = 10) => new THREE.TorusGeometry(r, thickness, 4, sides);
const TAU = Math.PI * 2;

function plate(points: Point[], depth = .032, bevel = .009) {
  return new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 2,
  });
}

function shell(bands: readonly Band[], sides = 10, start = 0, sweep = TAU, ragged = 0, lean = 0) {
  const positions: number[] = [];
  for (const [row, [h, w, d]] of bands.entries()) for (let i = 0; i <= sides; i++) {
    const a = start + sweep * i / sides;
    const edge = row === 0 ? ragged * (.63 * Math.sin(a * 5) + .37 * Math.cos(a * 3)) : 0;
    const x = Math.sin(a);
    const z = Math.cos(a);
    // Keep facets on the chest and sides while retaining the open cut of the pattern.
    const section = sides >= 7 ? .73 : 1;
    positions.push(Math.sign(x) * Math.abs(x) ** section * w, h + edge + x * lean,
      Math.sign(z) * Math.abs(z) ** section * d);
  }
  const indices: number[] = [];
  for (let j = 0; j < bands.length - 1; j++) for (let i = 0; i < sides; i++) {
    const n = j * (sides + 1) + i;
    indices.push(n, n + 1, n + sides + 1, n + 1, n + sides + 2, n + sides + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addTwo(pivots: THREE.Object3D[], socket: Socket, build: (add: Add, side: number) => void) {
  pivots.forEach((pivot, i) => build(socket(pivot), i === 0 ? -1 : 1));
}

const coatCuts: Record<string, 'prism' | 'workshop' | 'executioner'> = {
  mvx_gojo_prism_guard_torso: 'prism',
  mvx_simon_engineer_torso: 'workshop',
  mvx_gyro_executioner_torso: 'executioner',
};

// Authored dimensions separate outfits with related construction techniques at match distance.
const tailoredCoats: Record<string, typeof COATS[CoatPattern]> = {
  mvx_gojo_astral_regent_torso: [-.82, .44, .34, .48, .31, .15],
  mvx_gyro_infinite_torso: [-1.01, .64, .37, .49, .23, .17],
  mvx_gyro_surgeon_torso: [-.78, .34, .31, .39, .18, .142],
  mvx_simon_miner_torso: [-.61, .43, .35, .44, .09, .15],
  mvx_whitebeard_leviathan_torso: [-.90, .57, .41, .53, .19, .182],
  mvx_gyro_specter_torso: [-1.04, .46, .32, .45, .23, .146],
};

const tailoredLegs: Record<string, typeof LEGS[LegPattern]> = {
  mvx_gyro_executioner_body: [.193,.14,.119,.18,.242,.357],
  mvx_gojo_astral_regent_body: [.157,.117,.103,.30,.209,.332],
  mvx_gyro_specter_body: [.165,.148,.111,.18,.218,.330],
  mvx_whitebeard_leviathan_body: [.196,.153,.142,.31,.261,.379],
  mvx_itadori_imprisoned_body: [.182,.155,.119,.165,.244,.348],
  mvx_sasuke_crimson_body: [.171,.132,.096,.24,.211,.326],
  mvx_itadori_paradise_body: [.165,.127,.103,.11,.246,.354],
  mvx_gojo_teacher_body: [.174,.141,.115,.09,.211,.304],
  mvx_gojo_prism_guard_body: [.151,.122,.110,.30,.213,.328],
  mvx_simon_engineer_body: [.191,.153,.131,.16,.265,.356],
  mvx_whitebeard_deckhand_body: [.181,.142,.113,.25,.253,.369],
  mvx_simon_miner_body: [.167,.131,.116,.13,.243,.340],
};

function coat(rig: FighterRig, socket: Socket, pattern: CoatPattern, replaced: THREE.Object3D[], itemId: string) {
  const original = rig.body.getObjectByName(`${rig.fighterId}-base-torso`);
  if (original) replaced.push(original);
  else rig.body.traverse(part => {
    if (part.userData.isDefaultMesh && inferMeshSlot(part) === 'torso') replaced.push(part);
  });
  if (rig.fighterId === 'sasuke') {
    replaced.push(...rig.body.children.filter(part => part.name === 'sasuke-base-lapel'
      || (part.name === 'sasuke-base-shirt-opening' && pattern !== 'hebi_disciple')));
  }
  if (pattern !== 'poncho') {
    for (const arm of [rig.leftArm, rig.rightArm]) {
      const sleeve = arm.getObjectByName('base-outfit-sleeve');
      if (sleeve) replaced.push(sleeve);
    }
  }
  const add = socket(rig.body);
  const y = rig.leftArm.position.y;
  const cut = coatCuts[itemId];
  const [hem, waistEdge, waist, chest, neck, sleeve] = tailoredCoats[itemId] ?? COATS[pattern];
  const silhouetteHem = cut === 'executioner' ? -.96 : cut === 'workshop' ? -.60 : hem;
  const gyro = rig.fighterId === 'gyro';
  const depth = rig.fighterId === 'sasuke' ? .255 : gyro ? .267 : .308;
  const long = silhouetteHem < -.84;
  const damaged = ['shibuya', 'tattered', 'racing', 'hebi_dark'].includes(pattern);
  const parted = ['duster', 'gakuran', 'oversized', 'zipper', 'asymmetric', 'hebi_disciple', 'hebi_dark'].includes(pattern);
  const bodyChannel: PaletteChannel = pattern === 'ring' ? 'skin.base' : 'upperBody.primary';
  const profile: Band[] = [
    [Math.max(-.62, silhouetteHem), long ? waist + .034 : waistEdge, depth * .83],
    [-.39, waist, depth * .89], [-.12, chest, depth], [.047, chest * .92, depth * .87],
    [.145, .173 + neck * .19, depth * .53],
  ];
  if (pattern === 'poncho') {
    add(shell([[hem, waistEdge, .346], [-.30, .545, .344], [-.035, chest, .287], [.164, .173, .142]],
      12, .12, TAU - .24, .065, .087), 'upperBody.primary', 0, y, 0);
    add(shell([[hem + .011, .66, .348], [hem + .068, .647, .346]], 12, .12, TAU - .24, .065, .087),
      'upperBody.details', 0, y, .004, true);
  } else {
    const opening = pattern === 'hebi_disciple' ? .40 : parted ? .07 : 0;
    add(shell(profile, 12, opening, TAU - 2 * opening, damaged ? .054 : 0),
      bodyChannel, 0, y, 0);
    if (pattern !== 'ring' && neck > .055) add(shell([[0, .246, .18], [neck, .171, .144]], 10, .24, TAU - .48),
      'collar.primary', 0, y + .103, -.025, pattern === 'parka');
  }
  const hip = rig.leftLeg.position.y;
  const insetTop = y + Math.max(-.62, silhouetteHem) + .092;
  const hipWidth = Math.abs(rig.leftLeg.position.x) + .097;
  add(shell([
    [hip - .128, hipWidth * .84, depth * .62],
    [hip - .038, hipWidth, depth * .73],
    [hip + .104, Math.min(hipWidth, waist * .98), depth * .83],
    [insetTop, waist * .94, depth * .87],
  ], 12), bodyChannel, 0, 0, -.006);

  if (long) {
    const tails: Band[] = [[silhouetteHem - .013, waistEdge, depth * .98], [-.68, waist + .077, depth * .92], [-.48, waist + .017, depth * .88]];
    for (const side of [-1, 1]) {
      const angle = side > 0 ? .47 : Math.PI + .074;
      const delta = (pattern === 'asymmetric' || pattern === 'hebi_dark') && side < 0 ? .16 : 0;
      add(shell(tails, pattern === 'sunburst' ? 9 : 5, angle, 2.54, damaged ? .124 : .029, delta),
        pattern === 'heian' || pattern === 'sunburst' ? 'upperBody.secondary' : 'upperBody.primary', 0, y, -.008,
        pattern === 'heian' || pattern === 'sunburst');
    }
  }

  if (pattern !== 'ring') addTwo([rig.leftArm, rig.rightArm], socket, (arm, side) => {
    const short = pattern === 'jersey' || pattern === 'apron';
    const reach = -Math.abs((side < 0 ? rig.leftForearm : rig.rightForearm).position.y);
    const lower = Math.max(reach + .036, pattern === 'poncho' ? -.226 : short ? -.169 : -.43);
    arm(shell([[lower, sleeve * 1.04, sleeve], [Math.max(lower + .026, -.145), sleeve * 1.03, sleeve * .95],
      [.051, sleeve * .96, sleeve * .94], [.116, sleeve * .42, sleeve * .38]],
    8, 0, TAU, damaged ? .065 : 0, side * (pattern === 'yukata' ? .028 : 0)), 'sleeves.primary', 0, 0, 0);
    if (cut === 'prism') {
      arm(plate([[-.16,.035],[-.05,.102],[.13,.075],[.22,-.018],[.072,-.060],[-.108,-.03]], .10, .016),
        'armor.primary', 0, .046, .041).rotation.z = side * .2;
    } else if (cut === 'workshop') {
      for (const tier of [0, 1]) {
        arm(plate([[-.112,.021],[.087,.041],[.123,-.042],[-.081,-.056]], .052, .01),
          tier ? 'armor.primary' : 'armor.details', side * .04, -.055 - tier * .093, sleeve * .80, tier === 0)
          .rotation.y = side * .42;
      }
    } else if (cut !== 'executioner' && ['plate', 'panels', 'ceremony', 'oni', 'sunburst'].includes(pattern)) {
      const shoulder = arm(new THREE.DodecahedronGeometry(sleeve * (pattern === 'ceremony' ? 1.19 : 1.35)),
        'armor.primary', side * .035, .025, 0);
      shoulder.scale.set(1.14, pattern === 'ceremony' ? .81 : .56, 1.03);
      arm(plate([[-.12, .027], [.12, .027], [.096, -.028], [-.06, -.034]]), 'armor.details', 0, -.032, sleeve * 1.06, true);
    }
    if (pattern === 'parka' || pattern === 'racing') arm(chamferedBand(sleeve * 1.05, sleeve, .068, .046, 1.06),
      'upperBody.details', 0, lower + .025, 0, true);
  });
  else addTwo([rig.leftArm, rig.rightArm], socket, arm => {
    arm(shell([[-.455, .111, .112], [-.216, .142, .139], [.001, .148, .145], [.079, .107, .102]], 9),
      'skin.base', 0, 0, 0);
  });

  const front = depth - .008;
  if (itemId === 'mvx_simon_miner_torso') {
    add(plate([[-.20,.05],[.20,.05],[.17,-.13],[-.19,-.13]], .068),
      'equipment.primary', 0, y - .395, front + .006, true);
    add(plate([[-.023,.12],[.019,.12],[.028,-.075],[-.023,-.08]], .028),
      'equipment.details', .121, y - .366, front + .073).rotation.z = -.29;
  } else if (itemId === 'mvx_whitebeard_leviathan_torso') {
    for (const side of [-1, 1]) {
      add(plate([[-.17,.028],[-.06,.083],[.163,.045],[.098,-.071],[-.142,-.089]], .090),
        'armor.primary', side * .37, y - .026, -.018).rotation.set(.32, 0, side * -.42);
    }
  }
  if (['apron', 'asymmetric', 'duster', 'yukata', 'heian', 'oni', 'gakuran', 'hebi_disciple', 'hebi_crimson'].includes(pattern)) {
    const length = pattern === 'gakuran' ? .55 : pattern === 'yukata' || pattern === 'heian' ? .49 : .39;
    for (const side of [-1, 1]) {
      const lapel = add(plate([[-.094, length * .53], [.069, length * .5], [.034, -length * .46],
        [-.053, -length * .55]], .026), 'upperBody.details', side * .13, y - .169, front, true);
      lapel.rotation.set(.04, side * .13, side * (pattern === 'gakuran' ? .18 : .52));
    }
  }
  if (pattern === 'hebi_taka') {
    const cloud: Point[] = [[-.132, -.018], [-.149, .025], [-.121, .056], [-.078, .057],
      [-.077, .091], [-.038, .115], [.012, .1], [.038, .057], [.094, .067],
      [.141, .038], [.148, -.009], [.114, -.047], [.038, -.052], [-.003, -.034],
      [-.059, -.087], [-.11, -.083], [-.084, -.045]];
    for (const [x, height, z] of [[.132, -.272, front -.002], [.284, -.935, front * .80]]) {
      const emblem = add(plate(cloud, .008, .003), 'upperBody.details', x, y + height, z, true);
      emblem.rotation.y = Math.sign(x) * .24;
    }
    add(box(.024, .50, .015), 'upperBody.details', 0, y - .236, front + .015, true);
  } else if (pattern === 'hebi_dark') {
    add(plate([[-.069, .118], [.124, .087], [.16, -.092], [-.074, -.047]], .038),
      'armor.primary', -.237, y - .066, front, true).rotation.z = -.28;
  } else if (pattern === 'hebi_crimson') {
    add(plate([[-.092, 0], [0, .064], [.092, 0], [0, -.064]], .025),
      'upperBody.details', 0, y - .418, front + .022, true);
  }
  if (['hoodie', 'zipper', 'shibuya', 'parka'].includes(pattern)) {
    const hood = add(shell([[-.104, .176, .109], [.032, .225, .183], [.169, .177, .118], [.221, .047, .059]],
      8, .49, TAU - .98), 'collar.primary', 0, y + .12, -.205);
    hood.rotation.x = pattern === 'parka' ? -.29 : -.36;
    hood.userData.expansionHood = pattern !== 'parka';
  }
  if (['hoodie', 'tactical', 'apron', 'parka', 'bomber', 'zipper', 'racing'].includes(pattern)) for (const side of [-1, 1]) {
    add(plate([[-.092, .064], [.092, .064], [.073, -.059], [-.076, -.058]], .036),
      'upperBody.secondary', side * .177, y - .354, front - .024, true).rotation.y = side * .27;
  }
  if (['zipper', 'bomber', 'tactical', 'shibuya', 'gakuran'].includes(pattern)) {
    add(box(.018, .438, .021), 'upperBody.details', 0, y - .196, front + .026, true).userData.expansionClosure = true;
    add(box(.045, .065, .033), 'upperBody.details', 0, y -.020, front + .04, true).userData.expansionClosure = true;
  }
  if (cut === 'prism') {
    add(plate([[-.26,.082],[-.116,.04],[0,-.025],[.116,.04],[.26,.082],[.105,-.095],[0,-.151],[-.105,-.095]], .037),
      'armor.details', 0, y - .153, front + .015, true);
  } else if (cut === 'workshop') {
    for (const side of [-1, 1]) {
      add(plate([[-.105,.116],[.104,.116],[.105,-.12],[-.103,-.12]], .046),
        'armor.primary', side * .133, y - .246, front + .007);
      add(plate([[-.034,.092],[.036,.092],[.036,-.077],[-.034,-.077]], .045),
        'equipment.details', side * .133, y - .238, front + .048, true);
    }
  } else if (cut === 'executioner') {
    add(plate([[-.085,.193],[.085,.193],[.157,-.235],[.01,-.288],[-.157,-.235]], .031),
      'upperBody.details', 0, y - .328, front + .026, true);
  } else if (['plate', 'panels', 'tactical', 'racing', 'oni', 'bound', 'sunburst', 'jersey', 'ceremony'].includes(pattern)) {
    const panels = pattern === 'panels' || pattern === 'bound' ? 3 : 1;
    for (let i = 0; i < panels; i++) {
      const width = .249 - i * .021;
      add(plate([[-width, .105], [width, .105], [width * .87, -.048], [0, -.094], [-width * .87, -.048]],
        pattern === 'plate' ? .083 : .033),
      pattern === 'jersey' ? 'upperBody.details' : 'armor.primary', 0, y -.154 - i * .114, front + .008, i % 2 === 1);
    }
  }
  if (['heian', 'yukata', 'bound', 'ring', 'oni'].includes(pattern)) {
    add(shell([[0, .402, .272], [.09, .391, .271]], 12), 'belt.primary', 0, y - .561, 0, true);
    add(plate([[-.076, .047], [.076, .047], [.061, -.051], [-.061, -.051]]),
      'accessory.details', 0, y - .51, .267, true);
  }
  if (pattern === 'bound' || pattern === 'oversized') {
    for (let i = -2; i <= 2; i++) add(ring(.037, .01, 7), 'accessory.details',
      i * .061, y -.302 - .031 * (2 - Math.abs(i)), front + .071, true).rotation.y = i % 2 ? 1 : 0;
    if (pattern === 'bound') add(plate([[-.08, .097], [.074, .086], [.075, -.093], [-.073, -.111]]),
      'armor.details', 0, y - .244, front + .095, true).userData.expansionClosure = true;
  }
  if (cut !== 'executioner' && (pattern === 'sunburst' || pattern === 'ceremony')) for (const side of [-1, 1]) {
      add(ring(.078, .017, 8), 'upperBody.details', side * .218, y - .069, front + .043, true);
    add(gem(.051), 'upperBody.details', side * .218, y - .069, front + .052, true);
  }
}

function footwear(add: Add, floor: number, channel: PaletteChannel, w: number, length: number, height: number) {
  const shape: Point[] = [[-w * .41, -.06], [w * .41, -.06], [w * .5, length * .41],
    [w * .41, length * .68], [-w * .34, length * .72], [-w * .49, length * .52]];
  const sole = plate(shape.map(([x, z]) => [x, -z]), .041, .009).rotateX(-Math.PI / 2);
  add(sole, 'footwear.details', 0, floor + .009, 0, true);
  const vamp = plate(shape.map(([x, z]) => [x * .92, -z * .91]), Math.min(.12, height * .61), .014)
    .rotateX(-Math.PI / 2);
  add(vamp, channel, 0, floor + .045, 0);
}

function legs(rig: FighterRig, socket: Socket, pattern: LegPattern, replaced: THREE.Object3D[], itemId: string) {
  const [hip, knee, ankle, boot, sole, toe] = tailoredLegs[itemId] ?? LEGS[pattern];
  const shorts = pattern === 'shorts' || pattern === 'track';
  const torn = pattern === 'torn' || pattern === 'ragged';
  const greave = ['plate', 'servo', 'tactical', 'ceremony', 'winter', 'golden'].includes(pattern);
  const pivots = [rig.leftLeg, rig.rightLeg, rig.leftShin, rig.rightShin];
  for (const pivot of pivots) replaced.push(...pivot.children.filter(child => child instanceof THREE.Mesh));
  if (rig.fighterId === 'sasuke') {
    replaced.push(...rig.body.children.filter(part => part.name === 'sasuke-base-pelvis' || part.name === 'sasuke-base-belt'));
    const add = socket(rig.body);
    add(chamferedProfile([
      [0, .30, .187, .077], [.073, .32, .219, .078], [.237, .293, .199, .069],
    ]), 'lowerBody.primary', 0, rig.leftLeg.position.y, 0);
    if (pattern === 'sandals') {
      const rope = add(ring(.314, .055, 14), 'belt.primary', 0, 1.18, 0, true);
      rope.rotation.x = Math.PI / 2;
      rope.scale.y = .81;
      for (const side of [-1, 1]) {
        add(ring(.119, .043, 9), 'belt.primary', side * .109, 1.153, -.258, true).rotation.z = side * .43;
      }
    }
  }
  addTwo([rig.leftLeg, rig.rightLeg], socket, (add, side) => {
    const len = Math.abs((side < 0 ? rig.leftShin : rig.rightShin).position.y);
    if (shorts) {
      add(tube(.147, .121, len * .76), 'skin.base', 0, -len * .64, 0);
      add(shell([[len * -.63, knee * 1.12, knee], [-.09, hip, hip * .86], [.055, hip * .78, hip * .75]], 9),
        'lowerBody.primary', 0, 0, 0);
      add(shell([[len * -.63, knee * 1.13, knee * 1.012], [len * -.55, knee * 1.13, knee]], 9),
        'lowerBody.details', 0, 0, 0, true);
    } else {
      add(shell([[-len * 1.04, knee, knee * .87], [-len * .53, hip * .99, hip * .93],
        [.003, hip, hip * .87], [.068, hip * .64, hip * .69]], 10, 0, TAU, torn ? .028 : .006),
      'lowerBody.primary', 0, 0, 0);
    }
    if (['cargo', 'chaps', 'tactical', 'ceremony', 'golden', 'plate'].includes(pattern)) {
      const pouch = add(plate([[-.076, .111], [.075, .096], [.099, -.099], [-.075, -.123]], .061),
        pattern === 'chaps' ? 'lowerBody.details' : 'belt.primary',
      side * hip * .72, -.17, hip * .47, true);
      pouch.rotation.y = side * .74;
      add(box(.078, .042, .039), 'equipment.details', side * hip * .99, -.096, hip * .72, true).rotation.y = side * .74;
    }
    if (pattern === 'chaps') add(plate([[-.038, .12], [.065, .12], [.064, -.211], [.025, -.235], [-.067, -.159]]),
      'lowerBody.details', side * .112, -.25, hip * .60, true).rotation.y = side * .69;
    if (itemId === 'mvx_gyro_executioner_body') add(plate([[-.082,.097],[.078,.076],[.062,-.121],[-.043,-.145]], .046),
      'equipment.primary', side * .167, -.15, .04).rotation.y = side * .58;
  });
  addTwo([rig.leftShin, rig.rightShin], socket, (add, side) => {
    const shin = side < 0 ? rig.leftShin : rig.rightShin;
    const len = Math.abs(shin.position.y);
    const floor = footwearFloor(rig, shin);
    add(shell([[-len * .91, ankle, ankle * .88], [-len * .48, (ankle + knee) * .53, (ankle + knee) * .46],
      [.039, knee * .97, knee * .93]], 9, 0, TAU, torn ? .031 : 0), shorts ? 'skin.base' : 'lowerBody.primary', 0, 0, 0);
    footwear(add, floor, 'footwear.primary', sole, toe, boot);
    if (pattern === 'sandals' || pattern === 'hakama') {
      for (const x of [-1, 1]) add(box(.045, .113, .032), 'footwear.details',
        x * .036, floor + .111, .157, true).rotation.z = x * .48;
    } else {
      add(shell([[floor + .045, ankle * 1.06, ankle * 1.03], [floor + boot, ankle * (greave ? 1.24 : 1.13), ankle * 1.06]], 9),
        'footwear.primary', 0, 0, 0);
      if (greave || ['race', 'torn', 'ragged', 'wrap'].includes(pattern)) {
        const silhouette: Point[] = itemId === 'mvx_gojo_prism_guard_body' || itemId === 'mvx_gojo_astral_regent_body'
          ? [[-ankle * .66,.186],[ankle * .66,.186],[ankle * .85,-.022],[0,-.165],[-ankle * .78,-.051]]
          : itemId === 'mvx_simon_engineer_body' || itemId === 'mvx_whitebeard_leviathan_body'
            ? [[-ankle,.071],[ankle,.112],[ankle,.002],[ankle * .70,-.112],[-ankle,-.104]]
            : [[-ankle * .83,.122],[0,.168],[ankle * .83,.122],[ankle * .63,-.105],[0,-.133],[-ankle * .63,-.105]];
        add(plate(silhouette, .037),
        'footwear.details', 0, -len * .476, ankle * .94, true);
      }
      if (pattern === 'chaps') add(gem(.061), 'equipment.details', .022 * side, -len * .82, -.096, true).scale.z = 1.49;
    }
  });
}

function hat(add: Add, style: string, y: number) {
  const brimWidths: Record<string, number> = { desert: .50, longbrim: .55, cowboy: .462, tracker: .475, worn: .492 };
  const broad = style in brimWidths;
  const high = ['topper', 'sheriff', 'orbit'].includes(style);
  const rad = brimWidths[style] ?? (style === 'racer' ? .379 : .429);
  const faces = style === 'tricorn' ? 3 : ['orbit', 'visor', 'knight'].includes(style) ? 8 : 12;
  const brim = add(shell([[0, .268, .235], [.014, rad, rad * .84], [.048, rad * .95, rad * .805]],
    faces, 0, TAU, style === 'worn' ? .067 : style === 'cowboy' ? .042 : .016,
  style === 'tracker' ? .087 : broad ? .04 : .01), 'hat.primary', 0, y, 0);
  brim.rotation.z = style === 'asymmetric' ? .14 : -.03;
  add(shell([[0, .273, .229], [.07, .25, .217], [high ? .277 : .163, high ? .235 : .181, .174],
    [high ? .306 : .183, 0, 0]], faces), 'hat.primary', 0, y + .028, -.016);
  add(shell([[0, .274, .232], [.047, .262, .223]], faces), 'hat.details', 0, y + .044, -.011, true);
  if (['orbit', 'sheriff', 'knight', 'tricorn', 'winter'].includes(style)) {
    add(ring(style === 'orbit' ? .081 : .048, .011, 8), 'hat.details', 0, y + .121, .223, true);
    add(gem(style === 'knight' ? .042 : .027), 'hat.details', 0, y + .124, .236, true);
  }
}

function facegear(socket: Add, style: string, y: number, z: number) {
  const add: Add = (...args) => {
    const mesh = socket(...args);
    mesh.userData.expansionFacewear = true;
    return mesh;
  };
  if (['visor', 'pilot', 'sport', 'goggles', 'slit', 'monocle'].includes(style)) {
    const monocle = style === 'monocle';
    for (const side of monocle ? [-1] : [-1, 1]) {
      const lens = style === 'visor' || style === 'slit'
        ? plate([[-.097, .045], [.098, .059], [.079, -.039], [-.073, -.04]], .022)
        : new THREE.CircleGeometry(.069, monocle ? 10 : 6);
      const mesh = add(lens, 'glasses.lens', side * .099, y, z, true);
      mesh.rotation.y = side * .19;
      add(ring(.075, .015, monocle ? 10 : 6), 'glasses.frame', side * .101, y, z + .008).rotation.y = side * .19;
    }
    if (!monocle) add(box(.069, .023, .025), 'glasses.frame', 0, y, z);
    return;
  }
  if (['tape', 'scar'].includes(style)) {
    for (const side of [-1, 1]) {
      const mesh = add(plate([[-.066, .024], [.067, .017], [.047, -.017], [-.074, -.019]], .009, .001),
        style === 'scar' ? 'face.marks' : 'headAccessory.primary', side * .122, y - .084, z - .006,
      style === 'scar');
      mesh.rotation.set(0, side * .38, side * (style === 'scar' ? .48 : .26));
    }
    return;
  }
  const cloth = ['scrub', 'tracker', 'tactical'].includes(style);
  const bottom = style === 'oni' ? -.188 : cloth ? -.106 : -.132;
  const top = style === 'oni' ? .091 : cloth ? .024 : .053;
  add(plate([[-.193, top], [-.109, top + .035], [0, top + .019], [.109, top + .035], [.193, top],
    [.151, bottom * .46], [.083, bottom], [-.083, bottom], [-.151, bottom * .46]], .036),
  'mask.primary', 0, y - .043, z + .001);
  for (const side of [-1, 1]) {
    if (cloth) add(plate([[-.071, .022], [.074, .009], [.048, -.013], [-.074, -.004]], .011),
      'mask.details', side * .084, y -.076, z + .039, true).rotation.y = side * .26;
    else if (style === 'oni' || style === 'specter') {
      const tusk = add(new THREE.ConeGeometry(.041, .158, 5), 'mask.details', side * .135, y -.051, z + .055, true);
      tusk.rotation.z = side * -.38;
    }
  }
  if (style === 'seal') add(plate([[-.061, .042], [.069, .041], [.068, -.06], [-.062, -.07]], .018),
    'mask.details', 0, y - .071, z + .041, true);
}

function hair(rig: FighterRig, socket: Socket, pattern: string, replaced: THREE.Object3D[]) {
  const original = rig.head.getObjectByName(`${rig.fighterId}-base-hair`);
  if (original) replaced.push(original);
  // The alternate Sukuna hair is replaced by this hair's own awakened sweep.
  const sukuna = rig.head.getObjectByName('itadori-awakened-hair');
  if (sukuna) replaced.push(sukuna);
  const add = socket(rig.head);
  const gyro = rig.fighterId === 'gyro';
  const height = gyro ? .265 : .07;
  const slim = pattern === 'undercut' || pattern === 'slick' || pattern === 'swept';
  add(chamferedProfile([
    [height, slim ? .228 : .271, .218, .081, -.015], [height + .075, .277, .242, .094, -.011],
    [height + .179, slim ? .225 : .251, .216, .088, -.032],
    [height + .237, .121, .148, .067, -.047],
  ]), 'hair.primary', 0, 0, -.019);
  const locks: [Parameters<typeof mergeParts>[0], Parameters<typeof mergeParts>[0]] = [[], []];
  for (let i = -3; i <= 3; i++) {
    const high = pattern === 'spiked' || pattern === 'messy';
    const tip = (high ? .167 : .103) + (pattern === 'messy' ? (i % 3) * .016 : 0);
    const width = high ? .083 : .068;
    locks[i % 3 === 0 ? 1 : 0].push({
      geo: chamferedProfile([
        [-.076, width * .71, .041, .018], [.016, width, .049, .021],
        [tip * .58, width * .48, .029, .012, -.029], [tip, .010, .012, .005, -.057],
      ]),
      pos: [i * .060, height + .151 + (3 - Math.abs(i)) * .023, slim ? -.081 : .039 - Math.abs(i) * .013],
      rot: [slim ? -.83 : high ? -.12 : .30, 0, i * (high ? -.18 : -.09)],
    });
  }
  for (const [index, parts] of locks.entries()) {
    add(mergeParts(parts), index ? 'hair.secondary' : 'hair.primary', 0, 0, 0, index === 1);
    for (const { geo } of parts) geo.dispose();
  }
  if (!gyro) return;
  const tails = pattern === 'tail' ? [0] : [-1, 1];
  for (const side of tails) {
    const segments = pattern === 'braids' ? 5 : pattern === 'tied' ? 3 : 2;
    for (let i = 0; i < segments; i++) {
      const geo = pattern === 'braids' ? new THREE.DodecahedronGeometry(.058 - i * .004) : tube(.063, .052, .192, 6);
      const mesh = add(geo, i === segments - 1 ? 'hair.secondary' : 'hair.primary',
        side * (.198 + i * .011), height -.113 - i * (pattern === 'braids' ? .083 : .087), -.159 - i * .021, i === segments - 1);
      mesh.rotation.set(-.29, 0, side * -.14);
      if (pattern === 'braids') mesh.scale.y = 1.27;
    }
  }
}

function head(rig: FighterRig, socket: Socket, pattern: HeadPattern | AccessoryPattern, replaced: THREE.Object3D[], itemId: string) {
  if (pattern === 'slick') return hair(rig, socket, pattern, replaced);
  const gyro = rig.fighterId === 'gyro';
  const fit = faceOutfitFit(rig);
  const { eyes: faceY, front: faceZ, brim: hatHeight } = fit;
  const add = socket(rig.head);
  if (itemId === 'mvx_gojo_astral_regent_head') {
    const crescent = add(new THREE.TorusGeometry(.283,.027,5,18,Math.PI * 1.44), 'headAccessory.details', 0, hatHeight + .009, -.11, true);
    crescent.rotation.set(-.29, .11, -.75);
    add(gem(.072), 'headAccessory.primary', .206, hatHeight + .17, -.057).scale.y = 1.55;
    return;
  }
  if (itemId === 'mvx_whitebeard_imperial_head' || itemId === 'mvx_sasuke_crimson_head') {
    const crest: Point[] = itemId === 'mvx_whitebeard_imperial_head'
      ? [[-.194,-.026],[-.179,.038],[-.104,.074],[0,.131],[.104,.074],[.179,.038],[.194,-.026]]
      : [[-.143,.026],[.101,.042],[.145,.014],[.087,-.031],[-.12,-.025]];
    add(shell([[faceY+.075,.273,.237],[faceY+.132,.264,.234]],10), 'headAccessory.primary',0,0,.015);
    add(plate(crest,.023), 'headAccessory.details',0,faceY+.119,faceZ-.005,true);
    return;
  }
  const hats = ['desert', 'winter', 'racer', 'tricorn', 'tracker', 'knight', 'orbit', 'sheriff', 'cowboy', 'longbrim', 'worn', 'topper'];
  if (gyro && (hats.includes(pattern) || ['scrub', 'hood', 'visor', 'specter'].includes(pattern))) {
    const original = rig.head.getObjectByName('gyro-base-hat');
    if (original) replaced.push(original);
  }
  if (hats.includes(pattern) || (gyro && (pattern === 'visor' || pattern === 'specter'))) {
    hat(add, pattern, hatHeight);
    if (pattern === 'winter') {
      for (const side of [-1, 1]) add(plate([[-.103, .066], [.103, .069], [.071, -.126], [-.066, -.142]], .092),
        'hat.details', side * .244, hatHeight - .10, -.076, true).rotation.y = side * .75;
    } else if (['tracker', 'visor', 'specter', 'racer'].includes(pattern)) {
      facegear(add, pattern === 'racer' ? 'pilot' : pattern, faceY, faceZ);
    }
  } else if (pattern === 'hood' || pattern === 'scrub') {
    const covered = pattern === 'hood';
    const shift = gyro ? 0 : -.183 + (hatHeight - .335);
    add(shell([[covered ? .124 : .403, covered ? .303 : .283, covered ? .264 : .241],
      [.496, .289, .271], [.618, .169, .162], [.651, .002, .001]], 9, covered ? .79 : .10,
      covered ? TAU - 1.58 : TAU - .20), 'hat.primary', 0, shift, -.021);
    if (covered) add(shell([[.014, .288, .232], [.128, .245, .241]], 9, .41, TAU - .82),
      'collar.primary', 0, shift, -.032, true);
    else facegear(add, 'scrub', faceY, faceZ);
  } else if (['sweatband', 'street', 'festival', 'ring', 'heian'].includes(pattern)) {
    add(shell([[faceY + .063, .278, .244], [faceY + .108, .266, .244]], 11, 0, TAU, .008, .014),
      'headAccessory.primary', 0, 0, .013);
    if (pattern === 'heian' || pattern === 'festival') {
      for (let i = -2; i <= 2; i++) add(gem(.042 - Math.abs(i) * .006), 'headAccessory.details',
        i * .062, faceY + .093, faceZ - i * i * .008, true);
    }
    if (rig.fighterId === 'sasuke' && pattern === 'street') {
      add(chamferedBlock(.159, .052, .024), 'headAccessory.details', 0, faceY + .089, faceZ + .01, true);
    }
    if (pattern === 'ring') add(box(.113, .04, .029), 'mask.details', 0, faceY -.163, faceZ -.024, true);
  } else facegear(add, pattern, faceY, faceZ);
}

function buildWeapon(rig: FighterRig, socket: Socket, pattern: WeaponPattern, replaced: THREE.Object3D[]) {
  const pivot = rig.weapon!;
  replaced.push(...pivot.children);
  const add = socket(pivot);
  if (rig.fighterId === 'sasuke') {
    const dark = pattern === 'kusanagi_dark';
    const taka = pattern === 'kusanagi_taka';
    const crimson = pattern === 'kusanagi_crimson';
    const blade = add(chamferedProfile([
      [-1.24, .004, .005, .002, -.015], [-1.125, .037, .012, .006, -.008],
      [-.23, .047, .019, .009], [-.175, .041, .019, .007],
    ]), 'weapon.blade', 0, 0, 0);
    (blade.material as THREE.MeshPhongMaterial).color.setHex(dark ? 0x62607c : crimson ? 0xffa8a2 : 0xbecddd);
    add(chamferedBlock(.104, .241, .092), 'weapon.handle', 0, -.049, 0, dark || taka);
    const guard = add(taka || crimson ? tube(crimson ? .105 : .089, .091, .039, crimson ? 4 : 8)
      : chamferedBlock(dark ? .223 : .176, .045, .124), 'weapon.details', 0, -.173, 0, true);
    if (dark) guard.rotation.z = -.28;
    if (crimson) guard.rotation.y = Math.PI / 4;
    for (let i = 0; i < (taka ? 3 : 2); i++) {
      add(chamferedBand(.057, .052, .027, .011, .9), 'weapon.details', 0, .028 - i * .068, 0, true)
        .rotation.z = dark ? -.25 : .25;
    }
    return;
  }
  if (rig.fighterId === 'whitebeard') {
    const shapes: Record<'twin' | 'imperial' | 'anchor', Point[]> = {
      twin: [[-.085, -.24], [-.31, -.02], [-.43, .52], [-.14, .29], [.03, .54], [.247, .39], [.23, .08], [.075, -.24]],
      imperial: [[-.12, -.27], [-.37, .12], [-.43, .48], [-.24, .61], [.15, .55], [.36, .40], [.23, .02], [.095, -.27]],
      anchor: [[-.13, -.24], [-.41, .07], [-.47, .51], [-.22, .36], [-.09, .08], [.14, .13], [.27, .46], [.45, .54], [.38, .07], [.11, -.24]],
    };
    const silhouette = pattern === 'imperial' || pattern === 'anchor' ? pattern : 'twin';
    add(tube(.047, .046, 2.58), 'weapon.handle', 0, .49, 0);
    add(plate(shapes[silhouette], .074, .014), 'weapon.blade', 0, 1.68, -.037, true);
    add(gem(.107), 'weapon.details', 0, -.76, 0, true).scale.y = 1.35;
    for (let i = 0; i < (silhouette === 'imperial' ? 4 : 2); i++) {
      add(tube(.073 + i * .006, .076, .052, 8), 'weapon.details', 0, 1.32 + i * .078, 0, true);
    }
    if (silhouette === 'anchor') add(ring(.139, .024, 10), 'weapon.details', 0, 1.55, 0, true).rotation.y = .65;
    if (silhouette === 'twin') add(plate([[0, -.14], [.25, .06], [.31, .38], [.092, .19]], .041),
      'weapon.details', 0, 1.54, .051);
    return;
  }
  const stages = pattern === 'piston' ? 2 : pattern === 'segmented' ? 3 : 4;
  for (let i = 0; i < stages; i++) {
    const entry = i / stages;
    const exit = (i + 1) / stages;
    add(tube(.207 * (1 - entry), .207 * (1 - exit), .78 / stages * (pattern === 'segmented' ? .83 : .99),
      pattern === 'piston' ? 8 : pattern === 'segmented' ? 5 : 10), 'weapon.blade', 0, -.78 * (entry + exit) / 2, 0, i % 2 === 1);
    if (pattern === 'helix') {
      const arc = add(new THREE.TorusGeometry(.209 * (1 - entry), .017, 5, 18, 4.15),
        'weapon.details', 0, -.78 * entry - .035, 0, true);
      arc.rotation.set(Math.PI / 2, 0, i * 1.61);
    } else if (pattern === 'segmented') {
      const flange = add(tube(.225 * (1 - entry), .195 * (1 - entry), .035, 5),
        'weapon.details', 0, -.78 * entry - .055, 0, true);
      flange.rotation.y = i * .31;
    }
  }
  if (pattern === 'piston') for (let i = 0; i < 3; i++) {
    const angle = i * TAU / 3;
    const strut = add(tube(.032, .024, .3, 6), 'weapon.details', Math.sin(angle) * .167, -.24, Math.cos(angle) * .167, true);
    strut.rotation.set(Math.cos(angle) * .24, 0, -Math.sin(angle) * .24);
  }
}

function fists(rig: FighterRig, socket: Socket, pattern: FistPattern, itemId: string) {
  addTwo([rig.leftForearm, rig.rightForearm], socket, (add, side) => {
    if (itemId === 'mvx_gojo_seals_astral') {
      for (const [y, radius] of [[-.41,.14],[-.24,.12]]) {
        const orbit = add(new THREE.TorusGeometry(radius,.021,5,13,Math.PI*1.62), 'gloves.details',0,y,0,true);
        orbit.rotation.set(Math.PI/2,.22*side,side*.8);
      }
      add(gem(.074), 'equipment.details', side*.092,-.32,.098,true).scale.y = 1.48;
      return;
    }
    const cloth = pattern === 'training' || pattern === 'exorcist' || pattern === 'talismans';
    const light = pattern === 'mma' || pattern === 'training';
    const fore = cloth ? .111 : .129;
    const lower = -.443;
    const upper = light ? -.333 : -.195;
    add(chamferedBand(fore * 1.06, fore, upper - lower, .037, 1.10), 'gloves.primary', 0, (lower + upper) * .5, 0);
    const count = pattern === 'training' ? 4 : pattern === 'chains' ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const y = -.394 + i * (light ? .041 : .059);
      if (pattern === 'chains') {
        for (let j = 0; j < 6; j++) {
          const a = j * TAU / 6;
          add(ring(.039, .008, 8), 'gloves.details', Math.sin(a) * .137, y, Math.cos(a) * .137, true)
            .rotation.set(Math.PI / 2, a, j % 2 ? .39 : -.25);
        }
      } else if (cloth) {
        add(shell([[y, fore * 1.043, fore * 1.027], [y + .039, fore * 1.031, fore * 1.04]], 9,
          .07, TAU - .18, .006, (i % 2 ? 1 : -1) * .013), 'gloves.details', 0, 0, 0, true);
      } else {
        add(plate([[-.092, .055], [.088, .064], [.103, -.028], [.049, -.061], [-.082, -.051]], .043),
          'gloves.details', 0, y, .097 + i * .019, true).rotation.z = side * (i % 2 ? .14 : -.14);
      }
    }
    if (['talismans', 'chains', 'exorcist'].includes(pattern)) add(plate([[-.049, .065], [.055, .058], [.042, -.066], [-.051, -.077]]),
      'equipment.details', 0, -.304, .152, true).rotation.z = side * .16;
    if (pattern === 'cyber' || pattern === 'calamity') for (let i = -1; i <= 1; i++) {
      const rail = add(plate([[-.021, .079], [.021, .067], [.029, -.055], [-.019, -.082]], .031),
        'equipment.details', i * .054, -.278, .141, true);
      rail.rotation.z = i * (pattern === 'calamity' ? .37 : .19);
    }
  });
}

function ride(rig: FighterRig, socket: Socket, pattern: MountPattern, replaced: THREE.Object3D[]) {
  const mount = rig.mount!;
  const original = mount.getObjectByName('valkyrie-base-saddle');
  if (original) replaced.push(original);
  const add = socket(mount);
  const royal = ['royal', 'golden', 'spectral'].includes(pattern);
  const race = pattern === 'racing';
  const width = race ? .298 : royal ? .468 : .398;
  const cape = pattern === 'spectral' ? .132 : royal ? .041 : .014;
  const saddle = add(chamferedProfile([
    [-cape * .35, width * .88, race ? .323 : .507, .112],
    [.032, width, race ? .342 : .55, .117],
    [.145, width * .94, .39, .108], [.195, width * .78, .306, .093],
  ]), 'mount.primary', 0, 1.475, -.201);
  saddle.rotation.z = .01;
  for (const side of [-1, 1]) {
    const panel = add(plate([[-.28, .14], [.28, .14], [.29, -.084], [.101, -.173],
      [.026, pattern === 'spectral' ? -.269 : -.186], [-.192, -.158], [-.311, -.087]], .064),
    'mount.primary', side * width, 1.392, -.225);
    panel.rotation.y = side * Math.PI / 2;
    if (race || pattern === 'cyber') {
      add(chamferedBlock(.087, .071, .56), 'mount.details', side * (width + .062), 1.427, -.217, true);
      add(box(.109, .095, .21), 'mount.details', side * (width + .095), 1.231, -.09, true);
    } else if (!royal) {
      const bag = add(plate([[-.178, .103], [.171, .103], [.147, -.14], [-.135, -.146]], pattern === 'hunter' ? .184 : .129, .028),
        'mount.details', side * (width + .057), 1.368, -.437, true);
      bag.rotation.y = side * Math.PI / 2;
      add(box(.053, .162, .057), 'mount.primary', side * (width + .181), 1.401, -.435, true);
    } else {
      add(ring(pattern === 'golden' ? .151 : .112, .022, pattern === 'royal' ? 10 : 7), 'mount.details',
        side * (width + .077), 1.4, -.232, true).rotation.y = Math.PI / 2;
    }
  }
  if (royal || pattern === 'cyber') {
    add(plate([[-.242, .091], [-.167, .201], [0, .157], [.167, .201], [.242, .091], [.174, -.213],
      [0, -.329], [-.174, -.213]], .068, .015), 'mount.primary', 0, 2.03, 1.172).rotation.x = -.24;
    add(gem(.114), 'mount.details', 0, 2.104, 1.24, true).scale.set(.68, 1.34, .55);
  } else if (pattern === 'hunter') {
    add(tube(.11, .11, .62), 'mount.details', 0, 1.63, -.714, true).rotation.z = Math.PI / 2;
  }
}

function mountPiece(rig: FighterRig, item: ExpansionItem): MountedGearHandle {
  if (item.appearance.kind === 'ball') return mountSteelBall(rig, item.id);
  const roots: THREE.Group[] = [];
  const replaced: THREE.Object3D[] = [];
  const materials = new Map<string, THREE.MeshPhongMaterial>();
  const skin = rig.fighterId === 'itadori' ? 0xf4c5aa : 0xe7b289;
  const socket: Socket = parent => {
    const group = new THREE.Group();
    group.name = item.id;
    parent.add(group);
    roots.push(group);
    fitOutfitSocket(rig, parent, group, item.appearance.kind);
    return (geo, channel, x, y, z, detail = false) => {
      const key = `${channel}/${detail}`;
      let mat = materials.get(key);
      if (!mat) {
        mat = new THREE.MeshPhongMaterial({ color: channel === 'skin.base' ? skin : detail ? item.secondaryHex : item.colorHex,
          flatShading: true, side: THREE.DoubleSide, specular: detail ? 0x202020 : 0x0c0c0c,
          shininess: detail ? 16 : 8 });
        materials.set(key, mat);
      }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.paletteChannel = channel;
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      group.add(mesh);
      return mesh;
    };
  };

  const style = item.appearance;
  switch (style.kind) {
    case 'coat': coat(rig, socket, style.pattern, replaced, item.id); break;
    case 'legs': legs(rig, socket, style.pattern, replaced, item.id); break;
    case 'head':
    case 'accessory': head(rig, socket, style.pattern, replaced, item.id); break;
    case 'hair': hair(rig, socket, style.pattern, replaced); break;
    case 'fists': fists(rig, socket, style.pattern, item.id); break;
    case 'weapon': buildWeapon(rig, socket, style.pattern, replaced); break;
    case 'mount': ride(rig, socket, style.pattern, replaced); break;
  }
  if (item.slot === 'head') {
    const defaultPiece = rig.head.getObjectByName(rig.fighterId === 'whitebeard' ? 'whitebeard-base-bandana' : 'simon-base-goggles');
    if (defaultPiece && (rig.fighterId === 'whitebeard' || style.pattern !== 'festival')) replaced.push(defaultPiece);
  }
  const keepsBlindfold = item.slot === 'head' && rig.fighterId === 'gojo' && !roots.some(root =>
    root.children.some(child => child.userData.expansionFacewear));
  return { roots, replaced, keepsBlindfold };
}

export function mountSteelBall(rig: FighterRig, id: string): MountedGearHandle {
  const look = getSteelBallStyle(id)!;
  const hand = rig.handBall!;
  const layers = hand.layers.mask;
  const makeBall = (name: string, radius: number) => {
    const group = new THREE.Group();
    group.name = name;
    const core = new THREE.Mesh(createBallSurface(look.pattern, radius),
      new THREE.MeshPhongMaterial({ color: look.color, flatShading: true, shininess: 15, side: THREE.DoubleSide }));
    core.userData.paletteChannel = 'equipment.primary';
    group.add(core);
    return group;
  };
  const held = makeBall(id, .14);
  hand.add(held);
  hand.layers.disable(0);
  const holsters = [rig.leftLeg, rig.rightLeg].map((leg, i) => {
    const indicator = makeBall(`${id}-coldre-${i}`, .092);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(.101, .074, .071, 8, 1, true),
      new THREE.MeshPhongMaterial({ color: look.details, flatShading: true, side: THREE.DoubleSide }));
    rim.position.y = -.037;
    rim.userData.paletteChannel = 'belt.primary';
    indicator.add(rim);
    indicator.position.set((i === 0 ? -1 : 1) * .185, -.137, .071);
    leg.add(indicator);
    return indicator;
  });
  rig.holsteredSteelBalls = holsters;
  const baseBeltBalls = rig.body.getObjectByName('gyro-base-belt-balls');
  return {
    roots: [held, ...holsters],
    replaced: baseBeltBalls ? [baseBeltBalls] : undefined,
    onRemove: () => {
      hand.layers.mask = layers;
      rig.holsteredSteelBalls = undefined;
    },
  };
}

export const EXPANSION_MESHES: Record<string, GearMeshFactory> = Object.fromEntries(
  EXPANSION_PIECES.map(item => [item.id, (rig: FighterRig) => mountPiece(rig, item)]),
);

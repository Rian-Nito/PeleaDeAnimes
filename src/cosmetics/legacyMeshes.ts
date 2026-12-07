import * as THREE from 'three';
import type { GearMeshFactory, MountedGearHandle } from './gearMeshes';
import type { FighterRig } from '../fighters/models';
import { RECOLOR_MIGRATIONS, type RecolorId } from './legacyAppearance';
import type { PaletteChannel } from './paletteChannels';
import { footwearFloor } from './outfitFit';
import { chamferedBand, chamferedBlock, chamferedProfile } from '../fighters/shared/chamferedProfile';

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const tube = (top: number, base: number, h: number, sides = 8) => new THREE.CylinderGeometry(top, base, h, sides);
const diamond = (r: number) => new THREE.OctahedronGeometry(r);
const ring = (r: number, thick = 0.023, sides = 12) => new THREE.TorusGeometry(r, thick, 4, sides);
const horizontal = Math.PI / 2;

function plate(points: [number, number][], depth = 0.035) {
  return new THREE.ExtrudeGeometry(new THREE.Shape(points.map(point => new THREE.Vector2(...point))),
    { depth, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.012, bevelThickness: 0.009, curveSegments: 2 });
}

function mount(rig: FighterRig, id: RecolorId, base: number, detail: number): MountedGearHandle {
  const roots: THREE.Group[] = [];
  const replaced: THREE.Object3D[] = [];
  const materials = new Map<PaletteChannel, THREE.MeshPhongMaterial>();
  type Add = ReturnType<typeof socket>;

  function socket(parent: THREE.Object3D) {
    const group = new THREE.Group();
    group.name = id;
    parent.add(group);
    roots.push(group);
    return (geometry: THREE.BufferGeometry, channel: PaletteChannel, x: number, y: number, z: number,
      trim = false) => {
      let material = materials.get(channel);
      if (!material) {
        const color = channel === 'skin.base' ? 0xdca781 : trim ? detail : base;
        material = new THREE.MeshPhongMaterial({ color, flatShading: true, specular: trim ? 0x222222 : 0x0d0d0d,
          shininess: trim ? 19 : 8 });
        materials.set(channel, material);
      }
      const mesh = new THREE.Mesh(geometry, material);
      mesh.userData.paletteChannel = channel;
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      group.add(mesh);
      return mesh;
    };
  }

  function both(pivots: THREE.Object3D[], build: (add: Add, side: number) => void) {
    pivots.forEach((pivot, i) => build(socket(pivot), i === 0 ? -1 : 1));
  }

  function visorBase() {
    const goggles = rig.head.getObjectByName('simon-base-goggles');
    if (goggles) replaced.push(goggles);
    return socket(rig.head);
  }

  function cuffs(r: number, length: number, build: (add: Add, side: number) => void) {
    both([rig.leftForearm, rig.rightForearm], (add, side) => {
      add(chamferedBand(r, r * .90, length, r * .29, 1.08), 'gloves.primary', 0, -.33, 0);
      build(add, side);
    });
  }

  function legCovers(r: number, y: number, h: number, sides: number, build: (add: Add, side: number) => void) {
    both([rig.leftShin, rig.rightShin], (add, side) => {
      const floor = footwearFloor(rig, side < 0 ? rig.leftShin : rig.rightShin);
      const anchored: Add = (geometry, channel, x, height, z, trim) =>
        add(geometry, channel, x, height + floor + .48, z, trim);
      anchored(chamferedBand(r, r * .89, h, r * (sides === 6 ? .29 : .36), 1.08), 'footwear.primary', 0, y, 0);
      build(anchored, side);
    });
  }

  switch (id) {
    case 'wb_magal_body': {
      for (const limb of [rig.leftLeg, rig.rightLeg, rig.leftShin, rig.rightShin]) {
        replaced.push(...limb.children.filter(part => part instanceof THREE.Mesh));
      }
      both([rig.leftLeg, rig.rightLeg], (add) => {
        add(tube(.190, .145, .32, 8), 'skin.base', 0, -.36, 0).scale.z = .88;
        add(chamferedProfile([[-.185, .224, .195, .065], [-.071, .234, .197, .067],
          [.098, .239, .200, .069], [.185, .216, .182, .063]]), 'lowerBody.primary', 0, -.14, 0);
        add(chamferedBand(.229, .201, .047, .063, 1.03), 'lowerBody.details', 0, -.335, 0, true);
      });
      both([rig.leftShin, rig.rightShin], (add) => {
        add(tube(.155, .116, .423, 8), 'skin.base', 0, -.181, 0);
        add(chamferedBlock(.31, .073, .359), 'footwear.details', 0, footwearFloor(rig) + .0365, .081, true);
        add(plate([[-.142, -.04], [.142, -.04], [.11, .072], [-.098, .11]], .168), 'footwear.primary', 0, -.389, .082);
      });
      break;
    }
    case 'wb_admiral_head': {
      const cap = rig.head.getObjectByName('whitebeard-base-bandana');
      if (cap) replaced.push(cap);
      const add = socket(rig.head);
      add(tube(0.293, 0.347, 0.205, 9), 'hat.primary', 0, 0.26, 0);
      add(tube(0.347, 0.347, 0.055, 9), 'hat.details', 0, 0.185, 0, true);
      add(tube(0.321, 0.36, 0.044, 10), 'hat.details', 0, .14, .19, true).scale.set(1, 1, .56);
      add(diamond(0.078), 'hat.details', 0, 0.253, 0.302, true).scale.x = 1.46;
      break;
    }
    case 'wb_magma_head': {
      const cap = rig.head.getObjectByName('whitebeard-base-bandana');
      if (cap) replaced.push(cap);
      const add = socket(rig.head);
      add(tube(.32, .36, .19, 6), 'hat.primary', 0, .24, -.02);
      for (const side of [-1, 1]) {
        const horn = add(plate([[0, -.17], [.19, -.04], [.22, .29], [.065, .12]], .09),
          'hat.details', side * .25, .19, .004, true);
        horn.rotation.y = side === 1 ? .4 : Math.PI - .4;
        add(diamond(.114), 'armor.primary', side * .34, .06, .08).scale.y = 1.5;
      }
      break;
    }
    case 'gojo_crimson_head': {
      const add = socket(rig.head);
      add(plate([[-.235, .09], [-.15, .14], [0, .06], [.15, .14], [.235, .09],
        [.205, -.067], [0, -.18], [-.205, -.067]]), 'mask.primary', 0, -.019, .24);
      for (const side of [-1, 1]) {
        add(plate([[0, 0], [.123, .041], [.102, -.012], [.024, -.051]]), 'mask.details',
          side * .103, .032, .287, true).rotation.y = side === 1 ? .09 : Math.PI - .09;
      }
      break;
    }
    case 'gojo_cyber_head': {
      const add = socket(rig.head);
      const shape: [number, number][] = [[-.25, .091], [.25, .091], [.18, -.09], [-.18, -.09]];
      add(plate(shape, .06), 'glasses.frame', 0, .035, .212);
      add(plate(shape.map(([x, y]) => [x * .89, y * .63]), .016), 'glasses.lens', 0, .034, .279, true);
      for (const side of [-1, 1]) {
        add(box(.08, .13, .18), 'glasses.frame', side * .223, .035, .143).rotation.y = side * .31;
      }
      break;
    }
    case 'simon_anti_head': {
      const add = visorBase();
      add(plate([[-.255, .082], [.255, .082], [.195, -.092], [.09, -.193], [-.09, -.193], [-.195, -.092]]),
        'mask.primary', 0, -.018, .249);
      add(plate([[-.19, .031], [0, .005], [.19, .031], [.13, -.027], [0, -.044], [-.13, -.027]]), 'glasses.lens',
        0, .042, .296, true);
      break;
    }
    case 'simon_gold_head': {
      const add = visorBase();
      add(plate([[-.266, .02], [-.19, .185], [-.115, .098], [0, .24], [.115, .098], [.19, .185], [.266, .02],
        [.16, -.01], [-.16, -.01]]), 'hat.details', 0, .061, .222, true);
      for (const side of [-1, 1]) {
        add(plate([[-.077, 0], [0, .061], [.077, 0], [0, -.061]]),
          'glasses.lens', side * .104, .025, .298, true);
        add(box(.045, .047, .199), 'glasses.frame', side * .216, .035, .163);
      }
      break;
    }
    case 'itadori_heian_head': {
      const add = socket(rig.head);
      add(tube(.26, .271, .071, 10), 'headAccessory.primary', 0, .125, -.002);
      for (let i = -2; i <= 2; i++) {
        add(diamond(.055 - Math.abs(i) * .007), 'headAccessory.details', i * .066, .123, .274 - i * i * .009, true);
      }
      for (const side of [-1, 1]) add(box(.035, .24, .045), 'headAccessory.details', side * .257, -.012, .035, true);
      break;
    }
    case 'itadori_special_head': {
      const add = socket(rig.head);
      const wrap = add(tube(.268, .277, .117, 11), 'headAccessory.primary', 0, .105, -.008);
      wrap.rotation.z = -.13;
      add(plate([[-.087, .033], [.026, .064], [.083, -.022], [-.064, -.042]]),
        'headAccessory.details', -.06, .083, .277, true);
      for (let i = 0; i < 2; i++) add(box(.056, .21, .029), 'headAccessory.primary', .272 + i * .018, .013, -.047 - i * .044).rotation.z = .42 + i * .34;
      break;
    }
    case 'wb_admiral_torso':
    case 'wb_magma_torso':
    case 'gojo_crimson_torso':
    case 'gojo_cyber_torso':
    case 'simon_anti_torso':
    case 'simon_gold_torso':
    case 'itadori_heian_torso':
    case 'itadori_special_torso': {
      const add = socket(rig.body);
      const shoulderY = rig.leftArm.position.y;
      const whitebeard = rig.fighterId === 'whitebeard';
      const front = whitebeard ? .47 : .355;
      const baseCollar = rig.body.getObjectByName('gojo-base-collar');
      if (baseCollar) replaced.push(baseCollar);
      add(chamferedBand(whitebeard ? .44 : .30, whitebeard ? .33 : .229,
        id === 'gojo_cyber_torso' ? .28 : .18, whitebeard ? .112 : .080, .73),
        'collar.primary', 0, shoulderY + .22, -.05);
      for (const side of [-1, 1]) {
        const panel = add(plate([[-.15, .22], [.17, .19], [.13, -.27], [-.12, -.34]]),
          'upperBody.primary', side * (whitebeard ? .28 : .172), shoulderY - .25, front - .04);
        panel.rotation.y = side * .23;
        add(box(.10, .44, .058), 'upperBody.details', side * .17, shoulderY - .065, front + .013, true).rotation.z = side * .5;
      }
      if (id === 'wb_admiral_torso' || id === 'wb_magma_torso' || id === 'simon_anti_torso' || id === 'simon_gold_torso') {
        const imperial = id === 'wb_admiral_torso' || id === 'simon_gold_torso';
        const width = whitebeard ? .36 : .24;
        both([rig.leftArm, rig.rightArm], (arm, side) => {
          const shoulder = arm(imperial ? new THREE.DodecahedronGeometry(width) : diamond(width * 1.22),
            'armor.primary', side * .055, .112, 0);
          shoulder.scale.set(1.17, imperial ? .44 : .72, 1);
          if (imperial) for (let j = -2; j <= 2; j++) {
            arm(tube(.027, .037, .125, 5), 'armor.details', j * .071, -.025, width * .78, true);
          }
        });
        for (const side of [-1, 1]) {
          const outline: [number, number][] = id === 'wb_magma_torso'
            ? [[-width, .35], [width, .35], [width, -.58], [.15, -.44], [.09, -.65],
              [-.02, -.4], [-.17, -.58], [-width * .85, -.34]]
            : [[-width, .35], [width, .35], [width * .91, -.48],
              [.05, imperial ? -.53 : -.67], [-width * .88, -.45]];
          const tail = add(plate(outline, .045),
            'upperBody.secondary', side * width * .9, shoulderY - .65, whitebeard ? -.51 : -.32, true);
          tail.rotation.y = side * .33;
          tail.rotation.z = side * (imperial ? .08 : .19);
        }
        if (id === 'simon_gold_torso') {
          add(ring(.188, .041, 8), 'upperBody.details', 0, shoulderY - .15, front + .01, true);
          add(diamond(.116), 'armor.details', 0, shoulderY - .15, front + .043, true);
        }
      } else if (id === 'gojo_cyber_torso') {
        for (let i = 0; i < 4; i++) {
          add(chamferedBlock(.50 - i * .044, .126, .117), 'armor.primary', 0, shoulderY - .026 - i * .142, -.302 - i * .011);
          add(box(.27 - i * .022, .036, .036), 'armor.details', 0, shoulderY - .026 - i * .142, -.373 - i * .012, true);
        }
        for (const side of [-1, 1]) add(box(.23, .69, .08), 'upperBody.secondary', side * .19, shoulderY - .87, -.249, true).rotation.z = side * .2;
      } else if (id === 'itadori_special_torso') {
        add(box(.55, .098, .086), 'upperBody.secondary', 0, shoulderY - .15, front, true);
        for (const side of [-1, 1]) {
          add(box(.19, .196, .117), 'upperBody.primary', side * .183, shoulderY - .42, front - .002);
          add(plate([[-.102, .028], [.102, .028], [.077, -.016], [0, -.053], [-.077, -.016]]),
            'upperBody.details', side * .183, shoulderY - .343, front + .067, true);
        }
      } else {
        const heian = id === 'itadori_heian_torso';
        for (const side of [-1, 1]) {
          const tail = add(plate([[-.17, .35], [.17, .35], [.213, -.14], [.115, -.27],
            [.027, heian ? -.14 : -.31], [-.08, -.21], [-.218, -.29]], .029),
            'upperBody.secondary', side * .198, shoulderY - .80, -.28, true);
          tail.rotation.z = side * (heian ? .28 : .13) + (heian ? 0 : .23);
        }
        if (heian) both([rig.leftArm, rig.rightArm], (arm) => {
          arm(tube(.17, .229, .38, 7), 'sleeves.primary', 0, -.171, 0);
        });
      }
      break;
    }
    case 'gojo_crimson_body': {
      both([rig.leftLeg, rig.rightLeg], (leg, side) => {
        leg(box(.238, .093, .225), 'belt.primary', side * .038, -.128, .03, true).rotation.z = side * -.21;
      });
      both([rig.leftShin, rig.rightShin], (leg, side) => {
        leg(plate([[-.143, .08], [.143, .08], [.06, -.133], [-.038, -.163]]),
          'lowerBody.details', side * .012, -.032, .152, true).rotation.z = side * .11;
      });
      break;
    }
    case 'itadori_heian_body': {
      both([rig.leftLeg, rig.rightLeg], (leg, side) => {
        leg(tube(.169, .248, .408, 6), 'lowerBody.primary', 0, -.183, 0).scale.z = .86;
        for (const x of [-.105, 0, .105]) {
          leg(box(.031, .346, .059), 'lowerBody.details', x, -.192, .17 - Math.abs(x) * .29, true).rotation.z = x * -2 + side * .04;
        }
      });
      break;
    }
    case 'wb_admiral_body':
    case 'wb_magma_body':
    case 'gojo_cyber_body':
    case 'simon_anti_body':
    case 'simon_gold_body':
    case 'itadori_special_body': {
      const whitebeard = rig.fighterId === 'whitebeard';
      const r = whitebeard ? .229 : .143;
      const heavy = id === 'wb_magma_body' || id === 'itadori_special_body';
      const exotic = id === 'simon_anti_body' || id === 'gojo_cyber_body';
      const isCaptain = id === 'wb_admiral_body';
      legCovers(r, isCaptain ? -.23 : -.30, isCaptain ? .37 : heavy ? .22 : .28, heavy ? 6 : 8, (add, side) => {
        if (exotic) {
          for (const x of [-1, 1]) {
            add(tube(.036, .053, .33, 5), 'footwear.details', x * r, -.28, -.077, true).rotation.x = .28;
            if (id === 'simon_anti_body') add(plate([[0, .20], [.079, -.13], [-.048, -.067]]),
              'footwear.details', x * r * .78, -.24, -.11, true).rotation.y = x * .65;
          }
        } else if (heavy) {
          const toe = add(diamond(r * 1.035), 'footwear.details', side * .022, -.37, r * .86, true);
          toe.scale.set(1.05, 1.3, .55);
          add(chamferedBlock(r * 1.8, .083, .22), 'footwear.details', 0, -.4385, .156, true);
        } else {
          add(ring(r * 1.04, .022, 10), 'footwear.details', 0, -.096, 0, true).rotation.x = horizontal;
          add(plate([[-r * .49, .105], [r * .49, .105], [r * .38, -.053], [0, -.101], [-r * .38, -.053]]),
            'footwear.details', 0, -.255, r * .94, true);
        }
      });
      break;
    }
    case 'wb_admiral_weapon':
    case 'wb_magma_weapon': {
      const parent = rig.weapon!;
      replaced.push(...parent.children);
      const add = socket(parent);
      const magma = id === 'wb_magma_weapon';
      add(tube(.041, .043, 2.58, 7), 'weapon.handle', 0, .55, 0);
      const blade = magma
        ? [[-.12, -.20], [-.34, .12], [-.23, .17], [-.37, .43], [-.19, .415], [-.22, .62],
          [.02, .39], [.249, .53], [.22, .20], [.14, -.21]]
        : [[-.093, -.20], [-.34, .085], [-.388, .62], [-.232, .43], [-.053, .35], [.156, .305],
          [.234, .124], [.147, -.155]];
      add(plate(blade as [number, number][], .067), 'weapon.blade', 0, 1.66, -.034, true);
      if (magma) for (let j = 0; j < 5; j++) add(tube(.066, .064, .033, 6), 'weapon.details', 0, .25 + j * .095, 0, true);
      else add(plate([[-.157, .063], [-.142, -.085], [0, -.169], [.142, -.085], [.157, .063],
        [.055, -.013], [0, -.065], [-.055, -.013]]), 'weapon.details', 0, -.71, 0, true);
      break;
    }
    case 'simon_anti_weapon':
    case 'simon_gold_weapon': {
      const parent = rig.spiralDrill!;
      replaced.push(...parent.children);
      const add = socket(parent);
      const golden = id === 'simon_gold_weapon';
      add(tube(.155, .024, .72, golden ? 8 : 4), 'weapon.blade', 0, -.36, 0);
      for (let j = 0; j < (golden ? 4 : 3); j++) {
        add(ring(.209 - j * .045, golden ? .034 : .022, golden ? 10 : 5), 'weapon.details', 0, -.105 - j * .151, 0, true)
          .rotation.set(horizontal, golden ? .08 : j * .29, j * .56);
      }
      for (let k = 0; k < (golden ? 6 : 3); k++) {
        const a = k * Math.PI / (golden ? 3 : 1.5);
        add(diamond(golden ? .09 : .12), 'weapon.handle', Math.sin(a) * .157, golden ? -.09 : -.32, Math.cos(a) * .157)
          .rotation.set(.65, a, golden ? .08 : .52);
      }
      break;
    }
    case 'gojo_crimson_weapon':
      cuffs(.126, .114, (add) => {
        add(ring(.153, .031, 7), 'equipment.primary', 0, -.357, 0).rotation.x = horizontal;
        for (let k = 0; k < 5; k++) {
          const a = k * (2 * Math.PI / 5);
          add(diamond(.052), 'equipment.details', Math.sin(a) * .168, -.382, Math.cos(a) * .168, true).scale.y = 1.65;
        }
      });
      break;
    case 'gojo_cyber_weapon':
      cuffs(.133, .27, (add, side) => {
        for (let i = -1; i <= 1; i++) {
          const rail = add(plate([[-.025, .17], [.027, .17], [.04, -.19], [-.04, -.10]], .049),
            'equipment.details', i * .073, -.31, .105 - Math.abs(i) * .032, true);
          rail.rotation.z = side * .13;
        }
      });
      break;
    case 'itadori_heian_weapon':
    case 'itadori_special_weapon': {
      const heian = id === 'itadori_heian_weapon';
      cuffs(heian ? .139 : .151, heian ? .195 : .27, (add) => {
        add(plate([[-.123, .12], [.091, .149], [.139, .039], [.099, -.149], [-.101, -.131], [-.142, -.046]]),
          'gloves.details', 0, -.326, .119, true);
        for (let k = -1; k <= 1; k++) {
          const fin = add(diamond(heian ? .055 : .068), 'equipment.details', k * .071, heian ? -.423 : -.344, .164, true);
          fin.scale.y = heian ? 1.2 : 2;
        }
      });
      break;
    }
  }
  return { roots, replaced };
}

export const REWORK_MESHES: Record<string, GearMeshFactory> = Object.fromEntries(RECOLOR_MIGRATIONS.map(({ model }) =>
  [model.id, (rig: FighterRig) => mount(rig, model.id as RecolorId, model.colorHex, model.secondaryHex!)]));

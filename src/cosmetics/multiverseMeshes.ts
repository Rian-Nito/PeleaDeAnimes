import * as THREE from 'three';
import type { FighterRig } from '../fighters/models';
import type { GearMeshFactory, MountedGearHandle } from './gearMeshes';
import { MULTIVERSE_PIECES } from './multiverseCatalog';
import { ARMILLARY_BALL_ID } from '../fighters/gyro/steelBallVisual';
import { getExpansionItem } from './expansionCatalog';
import { SLOT_CHANNELS, type PaletteChannel } from './paletteChannels';
import { footwearFloor } from './outfitFit';
import { chamferedBand, chamferedBlock } from '../fighters/shared/chamferedProfile';

const material = (color: number) => new THREE.MeshPhongMaterial({ color, flatShading: true, shininess: 14, specular: 0x171717 });
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const tube = (top: number, bottom: number, length: number, sides = 8) =>
  new THREE.CylinderGeometry(top, bottom, length, sides);

function mount(rig: FighterRig, id: string): MountedGearHandle {
  const item = MULTIVERSE_PIECES.find((piece) => piece.id === id)!;
  const roots: THREE.Group[] = [];
  const replaced: THREE.Object3D[] = [];
  const primary = material(item.colorHex);
  const trim = material(item.secondaryHex!);
  function at(parent: THREE.Object3D) {
    const group = new THREE.Group();
    group.name = id;
    parent.add(group);
    roots.push(group);
    return (geo: THREE.BufferGeometry, x: number, y: number, z: number, detail = false,
      channel: PaletteChannel = SLOT_CHANNELS[item.slot][detail ? 1 : 0]) => {
      const mesh = new THREE.Mesh(geo, detail ? trim : primary);
      mesh.position.set(x, y, z);
      mesh.userData.paletteChannel = channel;
      mesh.castShadow = item.slot !== 'power';
      group.add(mesh);
      return mesh;
    };
  }
  switch (id) {
    case 'mv_gojo_wind':
    case 'mv_gojo_fringe': {
      const hair = rig.head.getObjectByName('gojo-base-hair')!;
      replaced.push(hair);
      const add = at(hair.parent!);
      const wind = id === 'mv_gojo_wind';
      add(new THREE.SphereGeometry(0.25, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.52), 0, 0.065, -0.014);
      for (let i = -3; i <= 3; i++) {
        const sweep = i * 0.069;
        const crown = add(new THREE.ConeGeometry(wind ? 0.096 : 0.088, wind ? 0.43 : 0.26, 5),
          sweep, 0.19 + (3 - Math.abs(i)) * 0.025, -0.04 + (i % 2) * 0.055, i === -3);
        crown.rotation.set(wind ? -0.52 : 0.36, 0, -i * 0.24 + (wind ? 0 : 0.28));
        if (!wind) {
          const fringe = add(new THREE.ConeGeometry(0.075, 0.22 + i * 0.025, 4),
            sweep, 0.13, 0.182 + (3 - Math.abs(i)) * 0.013);
          fringe.rotation.set(2.75, 0, 0.37);
        }
      }
      break;
    }
    case 'mv_gojo_wrap': {
      const add = at(rig.head);
      add(chamferedBand(.274, .251, .118, .085, .98), 0, .035, .009, false, 'blindfold.fabric');
      add(new THREE.OctahedronGeometry(0.08), -0.263, 0.026, -0.037, true, 'blindfold.details');
      add(box(0.045, 0.22, 0.027), -0.291, -0.055, -0.09, false, 'blindfold.fabric').rotation.z = -0.23;
      add(box(0.034, 0.18, 0.019), -0.276, -0.07, -0.056, true, 'blindfold.details').rotation.z = 0.21;
      break;
    }
    case 'mv_gojo_specs':
    case 'mv_simon_goggles': {
      const gojo = id === 'mv_gojo_specs';
      const add = at(rig.head);
      const z = gojo ? 0.277 : 0.282;
      const y = gojo ? 0.019 : 0.031;
      const radius = gojo ? 0.076 : 0.085;
      if (!gojo) {
        const base = rig.head.getObjectByName('simon-base-goggles');
        if (base) replaced.push(base);
      }
      for (const side of [-1, 1]) {
        add(new THREE.CircleGeometry(radius, gojo ? 16 : 6), side * 0.105, y, z, false, 'glasses.lens');
        add(new THREE.TorusGeometry(radius, 0.013, 5, gojo ? 16 : 6), side * 0.105, y, z + 0.004, true, 'glasses.frame');
        add(box(0.018, 0.024, 0.18), side * 0.19, y + 0.016, z - 0.083, false, 'glasses.frame');
      }
      add(box(0.077, 0.021, 0.019), 0, y + 0.025, z, true, 'glasses.frame');
      break;
    }
    case 'mv_gojo_collar':
    case 'mv_gyro_coat': {
      const gojo = id === 'mv_gojo_collar';
      const baseCollar = gojo && rig.body.getObjectByName('gojo-base-collar');
      if (baseCollar) replaced.push(baseCollar);
      const add = at(rig.body);
      const y = gojo ? 2.04 : 1.82;
      const front = gojo ? 0.323 : 0.274;
      add(chamferedBand(.308, .229, .235, .071, .73), 0, y + .16, -.032, false, 'collar.primary');
      for (const side of [-1, 1]) {
        add(box(0.17, 0.49, 0.052), side * 0.17, y - 0.11, front, true).rotation.z = side * 0.43;
        add(box(0.29, 0.81, 0.093), side * 0.19, gojo ? 1.2 : 1.06, -0.235).rotation.z = side * 0.18;
      }
      break;
    }
    case 'mv_gojo_cyber':
    case 'mv_itadori_vest': {
      const cyber = id === 'mv_gojo_cyber';
      const add = at(rig.body);
      const y = cyber ? 1.82 : 1.73;
      const front = cyber ? .328 : .326;
      for (const side of [-1, 1]) {
        const plate = add(new THREE.CylinderGeometry(0.235, 0.167, 0.44, 6), side * 0.195, y, front - 0.04);
        plate.scale.z = 0.36;
        plate.rotation.z = -side * 0.14;
        add(box(0.185, 0.065, 0.046), side * 0.18, y - 0.12, front + 0.046, true);
        if (!cyber) add(box(0.21, 0.165, 0.125), side * 0.2, 1.45, front);
      }
      if (cyber) for (const arm of [rig.leftArm, rig.rightArm]) {
        const pauldron = at(arm)(new THREE.DodecahedronGeometry(0.223), 0, 0.01, 0.01, true, 'armor.details');
        pauldron.scale.set(1.03, 0.63, 0.89);
      }
      break;
    }
    case 'mv_gojo_greaves':
    case 'mv_wb_boots':
    case 'mv_itadori_knees':
    case 'mv_simon_boots': {
      const captain = id === 'mv_wb_boots';
      const knee = id === 'mv_itadori_knees';
      const simon = id === 'mv_simon_boots';
      for (const shin of [rig.leftShin, rig.rightShin]) {
        const add = at(shin);
        const floor = footwearFloor(rig, shin);
        const y = knee ? -.045 : floor + (captain ? .17 : .23);
        const r = captain ? 0.235 : 0.15;
        add(chamferedBand(r, r * .91, knee ? .16 : .29, r * .34, 1.16),
          0, y, 0, false, knee ? 'lowerBody.primary' : 'footwear.primary');
        const plate = add(new THREE.OctahedronGeometry(r), 0, y, r * 0.94, true, knee ? 'lowerBody.details' : 'footwear.details');
        plate.scale.set(1, knee ? 0.68 : 1.45, 0.39);
        if (captain) add(chamferedBlock(.43, .12, .24), 0, floor + .06, .16, true, 'footwear.details');
        if (simon) for (const side of [-1, 1]) {
          add(tube(0.033, 0.033, 0.37, 6), side * 0.139, y, 0.06, true);
        }
      }
      break;
    }
    case 'mv_gojo_cuffs':
    case 'mv_itadori_gauntlet':
    case 'mv_gyro_spurs': {
      const gyro = id === 'mv_gyro_spurs';
      const armor = id === 'mv_itadori_gauntlet';
      for (const forearm of gyro ? [rig.leftForearm] : [rig.leftForearm, rig.rightForearm]) {
        const add = at(forearm);
        add(chamferedBand(armor ? .136 : .116, armor ? .119 : .107, armor ? .252 : .16, .039, 1.16),
          0, -.33, 0, false, armor ? 'gloves.primary' : 'accessory.primary');
        add(chamferedBand(.135, .119, .037, .043), 0, -.39, 0, true, armor ? 'gloves.details' : 'accessory.details');
        if (armor) for (const x of [-0.062, 0, 0.062]) {
          add(new THREE.OctahedronGeometry(0.071), x, -0.355, 0.107, true).scale.y = 1.55;
        }
        if (gyro) add(new THREE.TorusGeometry(0.089, 0.019, 5, 9), 0, -0.31, 0.12, true);
      }
      break;
    }
    case 'mv_gojo_orbit': {
      const add = at(rig.auraGroup);
      const ring = add(new THREE.TorusGeometry(0.64, 0.018, 5, 32), 0, 2.85, 0, true);
      ring.rotation.x = 1.22;
      for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3;
        const star = add(new THREE.OctahedronGeometry(0.078), Math.cos(angle) * 0.7, 2.85, Math.sin(angle) * 0.7);
        star.scale.y = 1.65;
      }
      return { roots, onUpdate: (dt) => { roots[0].rotation.y += dt * 1.35; } };
    }
    case 'mv_wb_crown':
    case 'mv_itadori_band':
    case 'mv_gyro_hat': {
      const add = at(rig.head);
      if (id === 'mv_gyro_hat') {
        const base = rig.head.getObjectByName('gyro-base-hat');
        if (base) replaced.push(base);
        add(tube(0.47, 0.39, 0.065, 10), 0, 0.44, 0, false, 'hat.primary');
        add(tube(0.21, 0.29, 0.31, 6), 0, 0.59, 0, false, 'hat.primary');
        add(tube(0.26, 0.302, 0.061, 6), 0, 0.5, 0, true, 'hat.details');
        for (const side of [-1, 1]) {
          add(box(0.092, 0.099, 0.49), side * 0.375, 0.47, -0.018, false, 'hat.primary').rotation.y = side * 0.19;
        }
      } else if (id === 'mv_wb_crown') {
        add(chamferedBand(.345, .286, .095, .109, .98), 0, .152, 0, false, 'hat.primary');
        for (const x of [-0.22, 0, 0.22]) {
          add(new THREE.OctahedronGeometry(0.087), x, 0.194, x === 0 ? 0.331 : 0.249, true, 'hat.details').scale.y = 1.46;
        }
      } else {
        add(tube(0.278, 0.279, 0.076, 12), 0, 0.078, 0);
        add(box(0.16, 0.028, 0.019), 0, 0.079, 0.277, true);
        add(box(0.045, 0.18, 0.034), 0.248, 0.006, -0.095).rotation.z = 0.29;
      }
      break;
    }
    case 'mv_wb_epaulettes': {
      for (const arm of [rig.leftArm, rig.rightArm]) {
        const add = at(arm);
        add(new THREE.DodecahedronGeometry(0.34), 0, 0.13, 0).scale.set(1.02, 0.49, 1.1);
        for (let i = -2; i <= 2; i++) {
          add(tube(0.028, 0.033, 0.15, 5), i * 0.091, 0.02, 0.28 - i * i * 0.014, true);
        }
      }
      break;
    }
    case 'mv_wb_bisento': {
      const socket = rig.weapon!;
      replaced.push(...socket.children);
      const add = at(socket);
      add(tube(0.039, 0.048, 2.6), 0, 0.55, 0, false, 'weapon.handle');
      add(new THREE.OctahedronGeometry(0.12), 0, -0.73, 0, true, 'weapon.details');
      const contour = new THREE.Shape();
      contour.moveTo(-0.1, -0.25);
      contour.quadraticCurveTo(-0.34, 0.05, -0.38, 0.61);
      contour.lineTo(-0.11, 0.37);
      contour.lineTo(0.035, 0.56);
      contour.lineTo(0.12, 0.18);
      contour.quadraticCurveTo(0.26, 0.46, 0.39, 0.49);
      contour.quadraticCurveTo(0.39, 0.105, 0.1, -0.25);
      contour.closePath();
      add(new THREE.ExtrudeGeometry(contour, { depth: 0.055, bevelThickness: 0.018, bevelSize: 0.017,
        bevelSegments: 1, curveSegments: 5 }), 0, 1.67, -0.027, true, 'weapon.blade');
      add(tube(0.092, 0.062, 0.18, 6), 0, 1.44, 0);
      break;
    }
    case 'mv_simon_flight': {
      const add = at(rig.body);
      for (const side of [-1, 1]) {
        add(box(0.09, 0.51, 0.055), side * 0.18, 1.68, 0.28, true).rotation.z = side * -0.35;
        add(tube(0.095, 0.12, 0.35, 6), side * 0.18, 1.7, -0.31);
      }
      add(box(0.34, 0.42, 0.22), 0, 1.7, -0.28);
      add(box(0.161, 0.107, 0.07), 0, 1.51, 0.298);
      break;
    }
    case 'mv_simon_drill': {
      const socket = rig.spiralDrill!;
      replaced.push(...socket.children);
      const add = at(socket);
      add(tube(0.214, 0.13, 0.22, 6), 0, -0.11, 0, false, 'weapon.handle');
      add(tube(0.16, 0.08, 0.25, 6), 0, -0.335, 0, true, 'weapon.details');
      add(tube(0.089, 0, 0.35, 6), 0, -0.605, 0, false, 'weapon.blade');
      for (let i = 0; i < 3; i++) {
        const a = i * 2 * Math.PI / 3;
        const fin = add(new THREE.OctahedronGeometry(0.12), Math.sin(a) * 0.161, -0.26, Math.cos(a) * 0.161, true);
        fin.scale.set(0.63, 1.78, 0.67);
        fin.rotation.y = a;
      }
      break;
    }
    case 'mv_gyro_holster': {
      for (const leg of [rig.leftLeg, rig.rightLeg]) {
        const side = Math.sign(leg.position.x);
        const add = at(leg);
        add(box(0.15, 0.27, 0.165), side * 0.15, -0.115, 0.026).rotation.z = -side * 0.23;
        add(box(0.173, 0.064, 0.192), side * 0.145, -0.016, 0.034, true);
      }
      break;
    }
    case 'mv_gyro_saddle': {
      const base = rig.mount!.getObjectByName('valkyrie-base-saddle');
      if (base) replaced.push(base);
      const add = at(rig.mount!);
      add(chamferedBlock(.78, .20, .79), 0, 1.58, -.202);
      for (const side of [-1, 1]) {
        add(chamferedBlock(.114, .35, .481), side * .442, 1.4, -.333).rotation.z = side * .25;
        add(chamferedBlock(.134, .078, .487), side * .439, 1.55, -.333, true);
      }
      break;
    }
  }
  return { roots, replaced };
}

export const MULTIVERSE_MESHES: Record<string, GearMeshFactory> = Object.fromEntries(
  MULTIVERSE_PIECES.filter(item => item.id !== ARMILLARY_BALL_ID && !getExpansionItem(item.id))
    .map(item => [item.id, (rig: FighterRig) => mount(rig, item.id)]),
);

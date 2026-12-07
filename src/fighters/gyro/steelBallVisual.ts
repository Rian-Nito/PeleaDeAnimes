import * as THREE from 'three';
import { mergeParts } from '../shared';
import { getExpansionItem, type BallPattern } from '../../cosmetics/expansionCatalog';

export const ARMILLARY_BALL_ID = 'mv_gyro_ball';
export type SteelBallPattern = BallPattern | 'armillary';

export function getSteelBallStyle(id: string | null | undefined) {
  if (id === ARMILLARY_BALL_ID) return { pattern: 'armillary' as const, color: 0x526783, details: 0xdfc284 };
  const item = id && getExpansionItem(id);
  if (item && item.appearance.kind === 'ball') return {
    pattern: item.appearance.pattern, color: item.colorHex, details: item.secondaryHex!,
  };
}

export function createArmillaryAwakening(radius: number) {
  return mergeParts([
    { geo: new THREE.TorusGeometry(radius, radius * .051, 4, 12, Math.PI * 1.4), pos: [0, 0, 0], rot: [.42, 0, 0] },
    { geo: new THREE.TorusGeometry(radius, radius * .051, 4, 12, Math.PI * 1.4), pos: [0, 0, 0], rot: [-.42, Math.PI / 2, .82] },
    { geo: new THREE.OctahedronGeometry(radius * .17), pos: [0, radius * .86, 0], scale: [.78, 1.42, .78] },
    { geo: new THREE.OctahedronGeometry(radius * .17), pos: [0, -radius * .86, 0], scale: [.78, 1.42, .78] },
  ]);
}

export function createArmillaryBall(radius: number) {
  return mergeParts([
    { geo: new THREE.IcosahedronGeometry(radius * 0.85, 0), pos: [0, 0, 0] },
    ...([0, Math.PI / 3, -Math.PI / 3] as const).map((tilt) => ({
      geo: new THREE.TorusGeometry(radius * 0.92, radius * 0.044, 5, 12),
      pos: [0, 0, 0] as [number, number, number],
      rot: [tilt, Math.PI / 3, 0] as [number, number, number],
    })),
  ]);
}

export function createBallSurface(pattern: SteelBallPattern, r: number) {
  if (pattern === 'armillary') return createArmillaryBall(r);
  const parts: Parameters<typeof mergeParts>[0] = [];
  switch (pattern) {
    case 'braced':
      parts.push({ geo: new THREE.IcosahedronGeometry(r * .94, 1), pos: [0, 0, 0] });
      for (let i = -1; i <= 1; i++) parts.push({
        geo: new THREE.TorusGeometry(r * (.94 - .12 * Math.abs(i)), r * .045, 4, 12),
        pos: [0, i * r * .40, 0], rot: [Math.PI / 2, 0, 0],
      });
      break;
    case 'segment':
    case 'cyber':
      parts.push({ geo: new THREE.IcosahedronGeometry(r * .69), pos: [0, 0, 0] });
      for (let i = 0; i < 4; i++) parts.push({
        geo: new THREE.SphereGeometry(r * .97, pattern === 'segment' ? 6 : 3, 4,
          i * Math.PI / 2 + .106, 1.345, .3, Math.PI - .60), pos: [0, 0, 0],
      });
      if (pattern === 'cyber') for (const sign of [-1, 1]) parts.push({
        geo: new THREE.CylinderGeometry(.33 * r, .39 * r, .15 * r, 6),
        pos: [0, sign * .79 * r, 0], rot: [sign > 0 ? 0 : Math.PI, 0, 0],
      });
      break;
    case 'gear':
      parts.push({ geo: new THREE.DodecahedronGeometry(r * .777), pos: [0, 0, 0] });
      for (const tilt of [0, Math.PI / 2]) {
        parts.push({ geo: new THREE.TorusGeometry(r * .818, r * .082, 4, 10), pos: [0, 0, 0], rot: [tilt, 0, 0] });
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4;
          parts.push({ geo: new THREE.BoxGeometry(r * .21, r * .23, r * .132),
            pos: [Math.sin(a) * r * .824, Math.cos(a) * r * .824 * Math.cos(tilt), Math.cos(a) * r * .824 * Math.sin(tilt)],
            rot: [tilt, 0, -a] });
        }
      }
      break;
    case 'polyhedral':
      parts.push({ geo: new THREE.DodecahedronGeometry(r * .94), pos: [0, 0, 0], rot: [.29, .15, .25] });
      for (const sign of [-1, 1]) parts.push({
        geo: new THREE.CylinderGeometry(.32 * r, .47 * r, .20 * r, 5),
        pos: [0, sign * .69 * r, 0], rot: [sign > 0 ? 0 : Math.PI, Math.PI / 5, 0],
      });
      break;
    case 'royal':
      parts.push({ geo: new THREE.IcosahedronGeometry(r * .815, 1), pos: [0, 0, 0] });
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        parts.push({ geo: new THREE.OctahedronGeometry(r * .34),
          pos: [Math.sin(a) * r * .655, 0, Math.cos(a) * r * .655], scale: [.46, 1.44, .48], rot: [.401, a, .266] });
      }
      break;
    case 'infinite':
      parts.push({ geo: new THREE.DodecahedronGeometry(r * .58), pos: [0, 0, 0], rot: [.13, .63, 0] });
      for (let i = 0; i < 3; i++) parts.push({
        geo: new THREE.TorusGeometry(r * (.92 - i * .116), r * .053, 5, 15, Math.PI * (1.47 + i * .18)),
        pos: [0, 0, 0], rot: [.21 + i * .43, i * .99, i * 1.68],
      });
      break;
  }
  return mergeParts(parts);
}

export function createBallAwakening(pattern: SteelBallPattern, r: number) {
  if (pattern === 'armillary') return createArmillaryAwakening(r);
  const count = pattern === 'infinite' ? 3 : pattern === 'royal' || pattern === 'cyber' ? 2 : 1;
  const parts: Parameters<typeof mergeParts>[0] = [];
  for (let i = 0; i < count; i++) {
    parts.push({
      geo: new THREE.TorusGeometry(r * (.99 - i * .104), r * .034, 4, 14, Math.PI * (pattern === 'infinite' ? 1.62 : 1.26)),
      pos: [0, 0, 0], rot: [.68 - i * .43, i * Math.PI / 3, i * 1.22],
    });
    if (pattern === 'infinite' || pattern === 'royal') parts.push({
      geo: new THREE.OctahedronGeometry(r * .117), pos: [0, r * (.81 - i * .134), 0], scale: [.68, 1.82, .68],
    });
  }
  return mergeParts(parts);
}

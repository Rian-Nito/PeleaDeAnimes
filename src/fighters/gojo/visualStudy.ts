import * as THREE from 'three';
import { buildArcadeHair, type HairLock } from '../shared/arcadeHair';

export type GojoVisualStudy = 'arcade' | 'arcade-v2' | 'low-poly' | 'toon';

export function studyMaterial(study: GojoVisualStudy, color: number, flatShading = false) {
  if (study === 'toon') {
    const gradient = new THREE.DataTexture(new Uint8Array([65, 150, 255]), 3, 1, THREE.RedFormat);
    gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
    gradient.needsUpdate = true;
    return new THREE.MeshToonMaterial({ color, gradientMap: gradient });
  }
  return new THREE.MeshStandardMaterial({
    color, roughness: 0.92, flatShading: study === 'arcade' || flatShading,
  });
}

export function arcadeV2Hair() {
  const locks: HairLock[] = [
    { root: [-0.14, 0.135, 0.17], shoulder: [-0.17, 0.264, 0.17], tip: [-0.25, 0.32, 0.13], width: 0.092, depth: 0.054 },
    { root: [-0.065, 0.147, 0.206], shoulder: [-0.066, 0.305, 0.183], tip: [-0.19, 0.414, 0.085], width: 0.095, depth: 0.065 },
    { root: [0.035, 0.147, 0.228], shoulder: [0.058, 0.319, 0.175], tip: [-0.035, 0.466, 0.033], width: 0.104, depth: 0.062 },
    { root: [0.142, 0.134, 0.174], shoulder: [0.188, 0.291, 0.128], tip: [0.13, 0.422, -0.059], width: 0.095, depth: 0.056 },
    { root: [0.204, 0.112, 0.081], shoulder: [0.251, 0.233, 0.035], tip: [0.264, 0.327, -0.112], width: 0.079, depth: 0.052 },
    { root: [-0.191, 0.131, 0.045], shoulder: [-0.245, 0.236, -0.017], tip: [-0.251, 0.319, -0.169], width: 0.088, depth: 0.05 },
    { root: [-0.108, 0.22, 0.024], shoulder: [-0.088, 0.362, -0.076], tip: [-0.157, 0.435, -0.229], width: 0.105, depth: 0.065 },
    { root: [0.077, 0.237, 0.015], shoulder: [0.12, 0.358, -0.097], tip: [0.063, 0.395, -0.284], width: 0.113, depth: 0.062 },
    { root: [0.137, 0.18, -0.101], shoulder: [0.197, 0.268, -0.184], tip: [0.162, 0.288, -0.31], width: 0.093, depth: 0.053 },
    { root: [-0.114, 0.148, -0.106], shoulder: [-0.148, 0.213, -0.206], tip: [-0.172, 0.222, -0.308], width: 0.095, depth: 0.052 },
  ];
  return buildArcadeHair(locks, 0.269, 0.274, 0.092);
}

export function arcadeV2Jacket() {
  const profile = [
    [0.337, 1.24], [0.331, 1.34], [0.297, 1.48],
    [0.344, 1.68], [0.431, 1.92], [0.465, 2.10], [0.405, 2.18],
    [0.205, 2.23], [0.176, 2.30], [0.181, 2.407], [0.142, 2.407], [0.137, 2.29],
  ].map(([radius, height]) => new THREE.Vector2(radius, height));
  const geometry = new THREE.LatheGeometry(profile, 16);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const azimuth = Math.atan2(x, z);
    const fold = Math.sin(azimuth * 5 + y * 18) * (y < 1.69 ? 0.011 : 0.004);
    const hem = Math.max(0, 1 - (y - 1.24) / 0.12);
    const split = Math.max(0, 1 - Math.abs(azimuth) / 0.43) * hem * 0.082;
    const depth = y >= 2.29 ? 0.9 : 0.68;
    positions.setXYZ(i, x * 1.03, y + split, z * depth + Math.cos(azimuth) * fold);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// A connected crown. Uneven crests, shallow valleys and swept intermediate rings
// give the locks thickness without adding separate objects to the scalp.
export function studyHair(arcade: boolean): THREE.BufferGeometry {
  const crests = arcade
    ? [0.51, 0.38, 0.42, 0.34, 0.48, 0.57, 0.43]
    : [0.52, 0.40, 0.46, 0.37, 0.44, 0.50, 0.55, 0.47];
  const segments = crests.length * 2;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring < 4; ring++) {
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const front = Math.cos(angle);
      const peak = i % 2 === 0;
      const crest = crests[Math.floor(i / 2)];
      const radius = [0.299, 0.317, peak ? 0.239 + 0.032 * front : 0.153, 0.086][ring];
      const y = [
        0.09 + 0.054 * front + (peak ? -0.009 : 0.008),
        0.217 + 0.026 * front + (peak ? 0.026 : 0),
        peak ? crest : 0.32, 0.385,
      ][ring];
      const sweep = ring * (arcade ? 0.12 : 0.19);
      positions.push(
        Math.sin(angle + sweep) * radius + ring * 0.028,
        y,
        Math.cos(angle + sweep) * radius - ring * 0.04,
      );
      if (ring === 0) continue;
      const current = ring * segments + i;
      const next = ring * segments + (i + 1) % segments;
      indices.push(current - segments, next - segments, current, current, next - segments, next);
    }
  }
  const center = positions.length / 3;
  positions.push(0.10, 0.415, -0.14);
  for (let i = 0; i < segments; i++) {
    indices.push(3 * segments + i, 3 * segments + (i + 1) % segments, center);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

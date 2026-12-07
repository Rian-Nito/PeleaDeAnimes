import * as THREE from 'three';
import { mergeParts } from '../../rendering/techArt';

export type HairLock = {
  root: [number, number, number];
  shoulder: [number, number, number];
  tip: [number, number, number];
  width: number;
  depth: number;
};

function sweptLock({ root, shoulder, tip, width, depth }: HairLock) {
  const anchor = new THREE.Vector3(root[0] * 0.76, root[1] - 0.024, root[2] * 0.76);
  const path = new THREE.CatmullRomCurve3([anchor, new THREE.Vector3(...shoulder), new THREE.Vector3(...tip)]);
  const sections = [0, 0.28, 0.57, 0.79, 0.93];
  const widths = [0.46, 1, 0.79, 0.43, 0.16];
  const sides = 6;
  const vertices: number[] = [];
  const indices: number[] = [];
  for (const [row, t] of sections.entries()) {
    const point = path.getPoint(t);
    const tangent = path.getTangent(t);
    const across = tangent.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
    const outward = across.clone().cross(tangent).normalize();
    for (let i = 0; i < sides; i++) {
      const theta = i * Math.PI * 2 / sides;
      const vertex = point.clone()
        .addScaledVector(across, Math.cos(theta) * width * widths[row])
        .addScaledVector(outward, Math.sin(theta) * depth * widths[row]);
      vertices.push(vertex.x, vertex.y, vertex.z);
      const here = row * sides + i;
      const next = row * sides + (i + 1) % sides;
      if (row > 0) indices.push(here - sides, here, next - sides, next - sides, here, next);
    }
  }
  const tipIndex = vertices.length / 3;
  vertices.push(...tip);
  const rootIndex = vertices.length / 3;
  vertices.push(anchor.x, anchor.y, anchor.z);
  for (let i = 0; i < sides; i++) {
    const last = (sections.length - 1) * sides;
    indices.push(last + i, tipIndex, last + (i + 1) % sides);
    indices.push(i, (i + 1) % sides, rootIndex);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildArcadeHair(locks: HairLock[], radius: number, height: number, base: number) {
  const cap = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.56);
  cap.scale(radius, height, radius * 0.98);
  cap.translate(0, base, -0.022);
  const sections = [cap, ...locks.map(sweptLock)];
  const geometry = mergeParts(sections.map(geo => ({ geo })));
  sections.forEach(section => section.dispose());
  return geometry;
}

const hairProfiles = {
  itadori: { height: 0.238, sweep: -0.035, lift: 0.20, width: 0.072, radius: 0.321, offset: 0.115 },
  sukuna: { height: 0.25, sweep: -0.17, lift: 0.251, width: 0.082, radius: 0.321, offset: 0.106 },
  simon: { height: 0.251, sweep: -0.092, lift: 0.28, width: 0.086, radius: 0.316, offset: 0.084 },
  magalhaes: { height: 0.253, sweep: -0.1, lift: 0.225, width: 0.092, radius: 0.338, offset: 0.106 },
};

export function buildFighterArcadeHair(style: keyof typeof hairProfiles) {
  const { height, sweep, lift, width, radius, offset } = hairProfiles[style];
  const locks: HairLock[] = [
    { root: [-0.18, 0.13, 0.15], shoulder: [-0.19, 0.25, 0.18], tip: [-0.25, 0.17 + lift * 0.68, 0.19 + sweep], width, depth: 0.045 },
    { root: [-0.085, 0.15, 0.21], shoulder: [-0.10, 0.26, 0.204], tip: [-0.15, 0.19 + lift, 0.167 + sweep], width, depth: 0.057 },
    { root: [0.035, 0.14, 0.215], shoulder: [0.028, 0.26, 0.22], tip: [-0.04, 0.18 + lift * 0.85, 0.177 + sweep], width, depth: 0.052 },
    { root: [0.145, 0.125, 0.185], shoulder: [0.159, 0.24, 0.18], tip: [0.12, 0.17 + lift * 0.68, 0.18 + sweep], width, depth: 0.049 },
    { root: [0.19, 0.142, 0.06], shoulder: [0.221, 0.25, 0.05], tip: [0.245, 0.16 + lift * 0.83, -0.01 + sweep], width, depth: 0.054 },
    { root: [-0.17, 0.15, 0.025], shoulder: [-0.18, 0.262, -0.01], tip: [-0.235, 0.18 + lift * 0.79, -0.046 + sweep], width, depth: 0.054 },
    { root: [-0.064, 0.18, -0.014], shoulder: [-0.071, 0.271, -0.078], tip: [-0.114, 0.19 + lift * 0.93, -0.13 + sweep], width: width * 1.1, depth: 0.068 },
    { root: [0.082, 0.16, -0.085], shoulder: [0.102, 0.239, -0.14], tip: [0.11, 0.14 + lift * 0.77, -0.176 + sweep], width: width * 1.04, depth: 0.057 },
  ];
  return buildArcadeHair(locks, radius, height, offset);
}

import * as THREE from 'three';

/** A horizontal octagon with independent width, depth, chamfer and centre. */
export type ChamferedSection = readonly [
  y: number, halfWidth: number, halfDepth: number, corner: number,
  centerZ?: number, centerX?: number,
];

/** Open-sided band around a socket, with a thicker lip and an inner return. */
export function chamferedBand(width: number, depth: number, height: number, edge: number, taper = 1) {
  const half = height * .5;
  const lip = Math.min(.014, height * .18);
  const wall = Math.min(.014, width * .25, depth * .25);
  return chamferedProfile([
    [-half, width - wall, depth - wall, edge],
    [-half + lip, width, depth, edge],
    [half - lip, width * taper, depth * taper, edge],
    [half, width * taper - wall, depth * taper - wall, edge],
    [half - lip, width * taper - wall * 1.6, depth * taper - wall * 1.6, edge],
    [-half + lip, width - wall * 1.6, depth - wall * 1.6, edge],
    [-half, width - wall, depth - wall, edge],
  ], false);
}

export function chamferedBlock(width: number, height: number, depth: number) {
  const bevel = Math.min(width, height, depth) * .17;
  const edge = Math.min(width, depth) * .21;
  return chamferedProfile([
    [-height * .5, width * .5 - bevel, depth * .5 - bevel, edge * .72],
    [-height * .5 + bevel, width * .5, depth * .5, edge],
    [height * .5 - bevel, width * .5, depth * .5, edge],
    [height * .5, width * .5 - bevel, depth * .5 - bevel, edge * .72],
  ]);
}

/** Sections run from bottom to top, or return down the inside of an open collar. */
export function chamferedProfile(sections: readonly ChamferedSection[], capped = true): THREE.BufferGeometry {
  const rings = sections.map(([y, x, z, corner, centerZ = 0, centerX = 0]) => [
    [-x + corner, y, z], [x - corner, y, z], [x, y, z - corner], [x, y, -z + corner],
    [x - corner, y, -z], [-x + corner, y, -z], [-x, y, -z + corner], [-x, y, z - corner],
  ].map(([px, py, pz]) => [px + centerX, py, pz + centerZ]));

  const positions: number[] = [];
  const indices: number[] = [];
  // Share normals along each strip. The chamfers and broad planes retain their own edges.
  for (let side = 0; side < 8; side++) {
    const start = positions.length / 3;
    for (const [row, ring] of rings.entries()) {
      positions.push(...ring[side], ...ring[(side + 1) % 8]);
      if (row === 0) continue;
      const top = start + row * 2;
      indices.push(top - 2, top - 1, top, top, top - 1, top + 1);
    }
  }
  if (capped) {
    for (const [ring, upward] of [[rings[0], false], [rings[rings.length - 1], true]] as const) {
      const start = positions.length / 3;
      for (const point of ring) positions.push(...point);
      for (let side = 1; side < 7; side++) {
        if (upward) indices.push(start, start + side, start + side + 1);
        else indices.push(start, start + side + 1, start + side);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

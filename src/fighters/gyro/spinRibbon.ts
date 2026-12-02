import * as THREE from 'three';

export function createSpinRibbon(radius: number, rise: number, turns: number, width: number) {
  const positions: number[] = [];
  const indices: number[] = [];
  const segments = 48;
  for (let i = 0; i <= segments; i++) {
    const progress = i / segments;
    const angle = progress * Math.PI * 2 * turns;
    const taper = Math.sin(progress * Math.PI) ** 0.55;
    const spread = radius * (1 - progress ** 4 * 0.9);
    const y = progress * (rise + radius);
    for (const edge of [-1, 1]) {
      positions.push(Math.cos(angle) * spread, y + edge * width * taper, Math.sin(angle) * spread);
    }
    if (i > 0) {
      const index = i * 2;
      indices.push(index - 2, index - 1, index, index, index - 1, index + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

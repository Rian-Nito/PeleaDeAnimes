import * as THREE from 'three';

export function createCursedCut(width: number, color = 0xff2949) {
  const cut = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.quadraticCurveTo(0, width * 0.12, width / 2, 0);
  shape.quadraticCurveTo(0, -width * 0.055, -width / 2, 0);
  const geometry = new THREE.ShapeGeometry(shape, 12);
  const layers = [
    { color: 0x16040d, height: 1.9, blending: THREE.NormalBlending },
    { color, height: 1.1, blending: THREE.AdditiveBlending },
    { color: 0xffeef2, height: 0.35, blending: THREE.AdditiveBlending },
  ];
  layers.forEach((layer, index) => {
    const material = new THREE.MeshBasicMaterial({
      color: layer.color, transparent: true, side: THREE.DoubleSide, depthWrite: false,
      blending: layer.blending, toneMapped: false,
    });
    const blade = new THREE.Mesh(geometry, material);
    blade.renderOrder = index;
    blade.scale.y = layer.height;
    blade.position.z = 0.025 * index;
    cut.add(blade);
  });
  return cut;
}

export function createMalevolentShrine() {
  const shrine = new THREE.Group();
  shrine.name = 'Malevolent Shrine';
  const stone = new THREE.MeshBasicMaterial({ color: 0x40313d });
  const lacquer = new THREE.MeshBasicMaterial({ color: 0x741d31 });
  const tile = new THREE.MeshBasicMaterial({ color: 0x251825, side: THREE.DoubleSide });
  const trim = new THREE.MeshBasicMaterial({ color: 0xda5257, side: THREE.DoubleSide });
  const shadow = new THREE.MeshBasicMaterial({ color: 0x10070f });
  const ivory = new THREE.MeshBasicMaterial({ color: 0xddbba5 });
  const ember = new THREE.MeshBasicMaterial({ color: 0xff5e54, toneMapped: false });

  function box(width: number, height: number, depth: number, x: number, y: number, z: number,
    material: THREE.MeshBasicMaterial) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    shrine.add(mesh);
  }

  function roof(width: number, depth: number, y: number) {
    const outline = [[-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 1]];
    const surface: number[] = [];
    const edging: number[] = [];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = outline[i];
      const [bx, bz] = outline[i + 1];
      const a = [ax * width / 2, y + 0.23, az * depth / 2];
      const b = [bx * width / 2, y + 0.23, bz * depth / 2];
      const middle = [(a[0] + b[0]) / 2, y - 0.12, (a[2] + b[2]) / 2];
      const c = [ax * width * 0.28, y + 1, az * depth * 0.25];
      const d = [bx * width * 0.28, y + 1, bz * depth * 0.25];
      surface.push(...a, ...middle, ...c, ...middle, ...d, ...c, ...middle, ...b, ...d);
      for (const [start, end] of [[a, middle], [middle, b]]) {
        const low = (point: number[]) => [point[0], point[1] - 0.13, point[2]];
        edging.push(...start, ...end, ...low(start), ...end, ...low(end), ...low(start));
      }
    }
    for (const [vertices, material] of [[surface, tile], [edging, trim]] as const) {
      const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      shrine.add(new THREE.Mesh(geometry, material));
    }
    box(width * 0.57, 0.15, depth * 0.51, 0, y + 1, 0, lacquer);
  }

  box(6.6, 0.28, 4.9, 0, 0.15, 0, stone);
  box(5.9, 0.32, 4.3, 0, 0.42, 0, stone);
  box(5.1, 2.98, 3.55, 0, 2.05, 0, lacquer);
  box(3.4, 2.25, 0.16, 0, 1.72, 1.82, shadow);
  roof(7.25, 5.2, 3.57);
  box(3.95, 0.8, 2.8, 0, 4.9, 0, lacquer);
  roof(5.8, 3.95, 5.12);
  box(2.75, 0.23, 0.42, 0, 6.2, 0, trim);
  for (const side of [-1, 1]) {
    for (const depth of [-1, 1]) {
      box(0.43, 3.0, 0.49, side * 2.32, 2.04, depth * 1.83, stone);
      box(0.78, 0.19, 0.69, side * 2.32, 3.32, depth * 1.83, trim);
    }
    box(0.8, 0.15, 0.16, side * 0.78, 2.21, 1.93, ember);
    const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.27), ember);
    flame.scale.y = 1.7;
    flame.position.set(side * 2.73, 1.45, 2.1);
    shrine.add(flame);
  }
  const toothGeometry = new THREE.ConeGeometry(0.16, 0.49, 4);
  for (let i = -4; i <= 4; i++) {
    for (const row of [-1, 1]) {
      const tooth = new THREE.Mesh(toothGeometry, ivory);
      tooth.position.set(i * 0.34, row === 1 ? 2.65 : 0.78, 1.95);
      tooth.rotation.z = row === 1 ? Math.PI : 0;
      shrine.add(tooth);
    }
  }
  return shrine;
}

export function createFlameArrow(radius: number, color: number) {
  const arrow = new THREE.Group();
  const gold = new THREE.MeshBasicMaterial({ color: 0xffedaa, toneMapped: false });
  const fire = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.86, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.19, 3.6, 8), gold);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = -0.62;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.55, 1.95, 8), fire);
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 1.15;
  arrow.add(shaft, tip);
  for (const side of [-1, 1]) {
    const feather = new THREE.Mesh(new THREE.ConeGeometry(0.21, 2.3, 5), fire);
    feather.rotation.x = Math.PI / 2;
    feather.position.set(side * 0.24, 0, -1.46);
    arrow.add(feather);
  }
  return arrow;
}

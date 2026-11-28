import * as THREE from 'three';
import { createAnimeSkyTexture, createArenaFloorTexture, getToonGradient } from './textures';

export const ARENA_RADIUS = 32;

export function buildArena(scene: THREE.Scene) {
  // Painted anime dusk sky dome (replaces dark empty void!)
  const skyTex = createAnimeSkyTexture();
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(185, 32, 20),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false })
  );
  scene.add(skyDome);

  scene.fog = new THREE.FogExp2(0x283655, 0.0042);

  // Bright, high-contrast anime fighting-game lighting
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x3b2f4a, 1.05);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff1d6, 2.1);
  sun.position.set(28, 44, 24);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 2048;
  sun.shadow.mapSize.height = 2048;
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 115;
  const d = 40;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  scene.add(sun);

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.0);
  rimLight.position.set(-30, 22, -26);
  scene.add(rimLight);

  const warmAccent = new THREE.DirectionalLight(0xf97316, 0.75);
  warmAccent.position.set(22, 10, -32);
  scene.add(warmAccent);

  // Textured cracked stone battleground platform
  const floorTex = createArenaFloorTexture();
  const floorGeo = new THREE.CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS + 3.2, 3.2, 56);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.82,
    metalness: 0.12,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -1.6;
  floor.receiveShadow = true;
  scene.add(floor);

  // Outer carved stone rim + glowing ring border
  const rimRing = new THREE.Mesh(
    new THREE.TorusGeometry(ARENA_RADIUS + 0.1, 0.35, 10, 64),
    new THREE.MeshToonMaterial({ color: 0x64748b, gradientMap: getToonGradient() })
  );
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = 0.08;
  scene.add(rimRing);

  const glowBorder = new THREE.Mesh(
    new THREE.RingGeometry(ARENA_RADIUS - 0.5, ARENA_RADIUS - 0.15, 64),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
    })
  );
  glowBorder.rotation.x = -Math.PI / 2;
  glowBorder.position.y = 0.04;
  scene.add(glowBorder);

  // Subtle translucent energy boundary curtain (gives visual context for Wall Splats without blocking view!)
  const barrierGeo = new THREE.CylinderGeometry(ARENA_RADIUS - 0.15, ARENA_RADIUS - 0.15, 2.4, 64, 1, true);
  const barrierMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.055,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const barrierWall = new THREE.Mesh(barrierGeo, barrierMat);
  barrierWall.position.y = 1.2;
  scene.add(barrierWall);

  // Stylized ruined temple pillars around the outer edge
  const toonGrad = getToonGradient();
  const pillarMat = new THREE.MeshToonMaterial({ color: 0x475569, gradientMap: toonGrad });
  const trimMat = new THREE.MeshToonMaterial({ color: 0xd97706, gradientMap: toonGrad });

  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 + 0.15;
    const dist = ARENA_RADIUS + 2.4;
    const height = 5.5 + (i % 3) * 3.2;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, height, 10), pillarMat);
    pillar.position.set(Math.cos(angle) * dist, height / 2 - 0.5, Math.sin(angle) * dist);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    scene.add(pillar);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 2.4), trimMat);
    cap.position.set(pillar.position.x, height - 0.45, pillar.position.z);
    cap.rotation.y = -angle;
    scene.add(cap);
  }

  // EPIC BACKGROUND COLOSSAL TOWER (nod to classic Battle Arena Toshinden / anime tournament arenas!)
  const towerGroup = new THREE.Group();
  const towerStone = new THREE.MeshToonMaterial({ color: 0x5c4742, gradientMap: toonGrad });
  const towerDark = new THREE.MeshBasicMaterial({ color: 0x1a1218 });
  const towerBody = new THREE.Mesh(new THREE.CylinderGeometry(9, 15, 68, 20), towerStone);
  towerBody.position.y = 26;
  towerGroup.add(towerBody);

  // Rows of arched tower windows
  for (let row = 0; row < 5; row++) {
    const y = 10 + row * 10;
    const r = 13.8 - row * 0.9;
    for (let w = 0; w < 10; w++) {
      const a = (w / 10) * Math.PI * 2;
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.6, 0.6), towerDark);
      win.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      win.lookAt(0, y, 0);
      towerGroup.add(win);
    }
  }
  const spire = new THREE.Mesh(new THREE.ConeGeometry(10.5, 16, 16), trimMat);
  spire.position.y = 68;
  towerGroup.add(spire);
  towerGroup.position.set(-24, -10, -76);
  scene.add(towerGroup);

  // Distant floating rocky islands / cliff silhouettes
  const rockMat = new THREE.MeshToonMaterial({ color: 0x3b4259, gradientMap: toonGrad });
  const islandPositions = [
    [54, 4, -68, 12],
    [-68, 8, -42, 10],
    [62, -2, 34, 11],
  ];
  for (const [x, y, z, r] of islandPositions) {
    const isl = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), rockMat);
    isl.scale.set(1.3, 0.55, 1.1);
    isl.position.set(x, y, z);
    scene.add(isl);
  }
}

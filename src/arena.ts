import * as THREE from 'three';

export const ARENA_RADIUS = 32;

export function buildArena(scene: THREE.Scene) {
  // Atmospheric fog + deep anime twilight sky
  scene.background = new THREE.Color(0x0b1022);
  scene.fog = new THREE.FogExp2(0x0b1022, 0.0085);

  // Lighting
  const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e1b4b, 0.95);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff7ed, 1.85);
  sun.position.set(24, 42, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 2048;
  sun.shadow.mapSize.height = 2048;
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 110;
  const d = 38;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  scene.add(sun);

  const rimLight = new THREE.DirectionalLight(0x6366f1, 0.9);
  rimLight.position.set(-28, 18, -24);
  scene.add(rimLight);

  // Main circular battleground platform
  const floorGeo = new THREE.CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS + 2.5, 3, 48);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x1e2438,
    roughness: 0.78,
    metalness: 0.18,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -1.5;
  floor.receiveShadow = true;
  scene.add(floor);

  // Tactical battleground grid rings on floor
  const ringRadii = [8, 18, ARENA_RADIUS - 0.4];
  ringRadii.forEach((r, idx) => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.16, r + 0.16, 64),
      new THREE.MeshBasicMaterial({
        color: idx === 2 ? 0x38bdf8 : 0x334155,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: idx === 2 ? 0.8 : 0.45,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    scene.add(ring);
  });

  // Cross lines on arena floor
  const lineMat = new THREE.MeshBasicMaterial({
    color: 0x334155,
    transparent: true,
    opacity: 0.35,
  });
  for (let i = 0; i < 4; i++) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_RADIUS * 1.95, 0.18), lineMat);
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = (i * Math.PI) / 4;
    line.position.y = 0.025;
    scene.add(line);
  }

  // Stylized broken anime battleground pillars around the outer rim
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x2a324d,
    roughness: 0.8,
    metalness: 0.2,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const dist = ARENA_RADIUS + 1.8;
    const height = 5 + (i % 3) * 3.5;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.1, height, 2.1), pillarMat);
    pillar.position.set(Math.cos(angle) * dist, height / 2 - 0.5, Math.sin(angle) * dist);
    pillar.rotation.y = -angle;
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    scene.add(pillar);

    // Glowing rune band near top of pillar
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.24, 2.22), glowMat);
    band.position.set(pillar.position.x, height - 1.4, pillar.position.z);
    band.rotation.y = -angle;
    scene.add(band);
  }

  // Floating background monoliths & stars for Storm-arena epic atmosphere
  const starGeo = new THREE.BufferGeometry();
  const starCount = 450;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.85 + 0.1);
    const r = 95 + Math.random() * 40;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi) + 10;
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.7, transparent: true, opacity: 0.85 })
  );
  scene.add(stars);
}

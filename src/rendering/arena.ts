import * as THREE from 'three';
import { createAnimeSkyTexture, createArenaFloorTexture, getToonGradient } from './textures';

export const ARENA_RADIUS = 32;

export function buildArena(scene: THREE.Scene) {
  // Painted anime dusk sky dome
  const skyTex = createAnimeSkyTexture();
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(210, 32, 20),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false })
  );
  scene.add(skyDome);

  scene.fog = new THREE.FogExp2(0x1f2740, 0.0038);

  // High-contrast urban dusk fighting-game lighting (makes cel-shaded rigs pop!)
  const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x262038, 1.08);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffedd5, 2.15);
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

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.05);
  rimLight.position.set(-30, 22, -26);
  scene.add(rimLight);

  const warmAccent = new THREE.DirectionalLight(0xf43f5e, 0.7);
  warmAccent.position.set(24, 12, -32);
  scene.add(warmAccent);

  const toonGrad = getToonGradient();
  const concreteMat = new THREE.MeshToonMaterial({ color: 0x3b4254, gradientMap: toonGrad });
  const concreteDark = new THREE.MeshToonMaterial({ color: 0x232836, gradientMap: toonGrad });
  const steelMat = new THREE.MeshToonMaterial({ color: 0x181c26, gradientMap: toonGrad });
  const hazardYellow = new THREE.MeshToonMaterial({ color: 0xfacc15, gradientMap: toonGrad });
  const crimsonAccent = new THREE.MeshToonMaterial({ color: 0xe11d48, gradientMap: toonGrad });

  // Cracked urban concrete/asphalt rooftop combat deck (top surface strictly at y = 0, radius = ARENA_RADIUS)
  const floorTex = createArenaFloorTexture();
  const floorGeo = new THREE.CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS + 2.6, 4.2, 56);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.86,
    metalness: 0.08,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -2.1;
  floor.receiveShadow = true;
  scene.add(floor);

  // Outer reinforced concrete rooftop curb + hazard rim
  const curbRing = new THREE.Mesh(
    new THREE.TorusGeometry(ARENA_RADIUS + 0.18, 0.36, 8, 56),
    concreteDark
  );
  curbRing.rotation.x = Math.PI / 2;
  curbRing.position.y = 0.06;
  scene.add(curbRing);

  // Subtle translucent tactical boundary curtain for Wall Splat spatial reading
  const barrierGeo = new THREE.CylinderGeometry(ARENA_RADIUS - 0.12, ARENA_RADIUS - 0.12, 2.2, 56, 1, true);
  const barrierMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.045,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const barrierWall = new THREE.Mesh(barrierGeo, barrierMat);
  barrierWall.position.y = 1.1;
  scene.add(barrierWall);

  // Broken urban concrete parapets, steel guardrails & exposed rebar around ARENA_RADIUS (Wall Splat context!)
  const perimeterCount = 16;
  for (let i = 0; i < perimeterCount; i++) {
    const angle = (i / perimeterCount) * Math.PI * 2 + 0.08;
    const dist = ARENA_RADIUS + 0.65;
    const px = Math.cos(angle) * dist;
    const pz = Math.sin(angle) * dist;

    // Alternating low broken concrete parapet blocks and steel guardrail posts
    if (i % 3 !== 2) {
      const segW = 4.6 + (i % 2) * 1.4;
      const segH = 1.15 + (i % 3) * 0.35;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(segW, segH, 0.65), concreteMat);
      wall.position.set(px, segH * 0.5, pz);
      wall.rotation.y = -angle + Math.PI / 2;
      wall.castShadow = true;
      wall.receiveShadow = true;
      scene.add(wall);

      // Top hazard cap strip on select parapets
      const cap = new THREE.Mesh(new THREE.BoxGeometry(segW * 0.94, 0.14, 0.72), i % 2 === 0 ? hazardYellow : concreteDark);
      cap.position.set(px, segH + 0.06, pz);
      cap.rotation.y = wall.rotation.y;
      scene.add(cap);

      // Exposed bent steel rebar rods on destroyed sections
      if (i % 2 === 1) {
        for (let r = -1; r <= 1; r++) {
          const rebar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 5), steelMat);
          rebar.position.set(px + Math.sin(angle) * r * 0.7, segH + 0.42, pz - Math.cos(angle) * r * 0.7);
          rebar.rotation.set(0.28 * r, 0, -0.22 * r);
          scene.add(rebar);
        }
      }
    } else {
      // Industrial rooftop lamp / guardrail post outside playable edge
      const postH = 4.8 + (i % 2) * 1.4;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, postH, 0.28), steelMat);
      post.position.set(px, postH * 0.5, pz);
      post.rotation.y = -angle;
      post.castShadow = true;
      scene.add(post);

      const lampHead = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.2, 0.38), crimsonAccent);
      lampHead.position.set(
        Math.cos(angle) * (dist - 0.35),
        postH - 0.15,
        Math.sin(angle) * (dist - 0.35)
      );
      lampHead.rotation.y = -angle;
      scene.add(lampHead);
    }
  }

  // Rooftop industrial HVAC units & cracked rubble outside playable rim (r = 35..38)
  const propAngles = [0.5, 1.9, 3.3, 4.7, 5.7];
  for (let i = 0; i < propAngles.length; i++) {
    const a = propAngles[i];
    const r = ARENA_RADIUS + 3.4;
    const box = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.1 + (i % 2) * 0.9, 2.4), concreteDark);
    box.position.set(Math.cos(a) * r, 1.05, Math.sin(a) * r);
    box.rotation.y = -a + 0.3;
    box.castShadow = true;
    scene.add(box);
  }

  // SHONEN URBAN SKYLINE (layered Tokyo/Shibuya skyscrapers + glowing window strips + neon panels)
  const buildingColors = [0x1c2233, 0x242c42, 0x171c2b, 0x2c3347];
  const windowWarm = new THREE.MeshBasicMaterial({ color: 0xfde68a });
  const windowCool = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
  const neonPink = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const neonGold = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const neonCyan = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const neonPool = [neonPink, neonGold, neonCyan];

  const skylineCount = 20;
  for (let i = 0; i < skylineCount; i++) {
    const angle = (i / skylineCount) * Math.PI * 2 + 0.12;
    const ring = i % 2 === 0 ? 78 : 108;
    const w = 13 + (i % 4) * 5;
    const depth = 12 + ((i + 1) % 3) * 4;
    const h = 44 + ((i * 19) % 52);

    const bMat = new THREE.MeshToonMaterial({
      color: buildingColors[i % buildingColors.length],
      gradientMap: toonGrad,
    });
    const bGroup = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), bMat);
    body.position.y = h * 0.5 - 22;
    bGroup.add(body);

    // Lit horizontal window bands facing the arena
    const bandCount = Math.min(7, Math.floor(h / 10));
    const winMat = i % 3 === 0 ? windowCool : windowWarm;
    for (let row = 0; row < bandCount; row++) {
      if ((row + i) % 3 === 1) continue;
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.78, 1.25), winMat);
      strip.position.set(0, -10 + row * 8.5, depth * 0.5 + 0.12);
      bGroup.add(strip);
    }

    // Stylized vertical anime neon sign panel on select foreground towers
    if (i % 3 === 0) {
      const sign = new THREE.Mesh(new THREE.BoxGeometry(2.4, 14, 0.5), neonPool[i % neonPool.length]);
      sign.position.set(w * 0.34, h * 0.22 - 8, depth * 0.5 + 0.35);
      bGroup.add(sign);
    }

    // Rooftop antenna spire on taller towers
    if (h > 68) {
      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 16, 6), steelMat);
      antenna.position.y = h - 14;
      bGroup.add(antenna);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), neonPink);
      beacon.position.y = h - 6;
      bGroup.add(beacon);
    }

    bGroup.position.set(Math.cos(angle) * ring, 0, Math.sin(angle) * ring);
    bGroup.lookAt(0, 0, 0);
    scene.add(bGroup);
  }
}

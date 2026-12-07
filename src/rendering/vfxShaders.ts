import * as THREE from 'three';
import { paletteOriginalMaterial } from '../cosmetics/paletteMaterials';

const SHARED_TAG = '__sharedAsset';

function markShared<T extends { userData: Record<string, unknown> }>(obj: T): T {
  obj.userData[SHARED_TAG] = true;
  return obj;
}

/** Releases the unique resources owned by one subtree or a set of detached subtrees. */
export function disposeObject3D(root: THREE.Object3D | THREE.Object3D[]) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();
  const roots = Array.isArray(root) ? root : [root];
  for (const subtree of roots) subtree.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) skeletons.add((obj as THREE.SkinnedMesh).skeleton);
    if (mesh.geometry && !mesh.geometry.userData?.[SHARED_TAG]) {
      geometries.add(mesh.geometry);
    }
    if ((obj as THREE.InstancedMesh).isInstancedMesh) (obj as THREE.InstancedMesh).dispose();
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m.userData?.[SHARED_TAG]) {
          materials.add(m);
        }
      }
      const original = paletteOriginalMaterial(mesh);
      if (original && !original.userData?.[SHARED_TAG]) materials.add(original);
    }
  });
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value?.isTexture && !value.userData?.[SHARED_TAG]) textures.add(value);
    }
    if ((material as THREE.ShaderMaterial).isShaderMaterial) {
      for (const uniform of Object.values((material as THREE.ShaderMaterial).uniforms)) {
        const value = uniform.value;
        if (value?.isTexture && !value.userData?.[SHARED_TAG]) textures.add(value);
      }
    }
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
  for (const geometry of geometries) geometry.dispose();
  for (const skeleton of skeletons) skeleton.dispose();
}

// Shared GLSL Simplex/Value Noise snippet for fast live plasma shaders
const GLSL_NOISE = `
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.05 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }
`;

/** A1. Live Anime Energy Shader (Fresnel Rim + Scrolling FBM Noise + HDR Bloom Boost) */
export function createEnergyShaderMaterial(
  colorHex: number,
  coreHex = 0xffffff,
  boost = 1.65,
  side: THREE.Side = THREE.FrontSide
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uColor: { value: new THREE.Color(colorHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uBoost: { value: boost },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      uniform vec3 uCore;
      uniform float uBoost;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      ${GLSL_NOISE}
      void main() {
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalV), normalize(vViewDir))), 2.2);
        vec2 uv1 = vUv * 4.5 + vec2(uTime * 1.4, -uTime * 1.9);
        vec2 uv2 = vUv * 7.0 + vec2(-uTime * 2.2, uTime * 1.1);
        float n = fbm(uv1) * 0.65 + fbm(uv2) * 0.35;
        float bands = smoothstep(0.28, 0.82, n);
        vec3 col = mix(uColor, uCore, clamp(fresnel * 0.9 + bands * 0.55, 0.0, 1.0)) * uBoost;
        float alpha = clamp((0.35 + fresnel * 0.75 + bands * 0.35) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Cel-stepped rising anime flame aura shader (replaces flat cone/cylinder "lampshade" auras) */
export function createAnimeAuraMaterial(colorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uCore: { value: new THREE.Color(0xffffff) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uCore;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      ${GLSL_NOISE}
      void main() {
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalV), normalize(vViewDir))), 1.7);
        vec2 flameUv = vec2(vUv.x * 7.5, vUv.y * 2.4 - uTime * 2.8);
        float n = fbm(flameUv) * 0.72 + fbm(flameUv * 2.1 + vec2(0.0, -uTime * 1.4)) * 0.28;
        float verticalMask = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.45, 0.98, vUv.y));
        float tongue = step(0.42 + vUv.y * 0.36, n);
        float innerCore = step(0.64 + vUv.y * 0.26, n) * (1.0 - vUv.y * 0.65);
        float alpha = clamp((tongue * 0.58 + fresnel * 0.42) * verticalMask, 0.0, 0.85);
        if (alpha < 0.04) discard;
        vec3 col = mix(uColor * 1.35, uCore * 1.5, clamp(innerCore + fresnel * 0.45, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** A2. Cosmic Event-Horizon Shader for Gojo's Unlimited Void Domain Expansion! */
export function createCosmicDomainMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.96 },
    },
    vertexShader: `
      varying vec3 vDir;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vDir;
      varying vec2 vUv;
      ${GLSL_NOISE}
      void main() {
        vec3 d = normalize(vDir);
        float ang = atan(d.z, d.x);
        float elev = asin(clamp(d.y, -1.0, 1.0));

        // Deep black-indigo cosmic void + swirling nebula bands
        vec2 nebUv = vec2(ang * 2.2 + uTime * 0.18, elev * 3.5);
        float neb = fbm(nebUv);
        vec3 bg = mix(vec3(0.01, 0.015, 0.05), vec3(0.11, 0.08, 0.34), smoothstep(0.35, 0.85, neb));
        bg += vec3(0.06, 0.22, 0.45) * smoothstep(0.58, 0.92, fbm(nebUv * 1.8 - uTime * 0.25));

        // Crisp pinpoint procedural starfield (two depth layers with circular falloff)
        vec2 starUv1 = vec2(ang * 48.0, elev * 48.0);
        vec2 cell1 = floor(starUv1);
        vec2 f1 = fract(starUv1) - 0.5;
        float h1 = hash(cell1);
        vec2 jitter1 = (vec2(hash(cell1 + 17.3), hash(cell1 + 53.1)) - 0.5) * 0.55;
        float dist1 = length(f1 - jitter1);
        float twinkle1 = 0.65 + 0.35 * sin(uTime * 4.5 + h1 * 40.0);
        float star1 = step(0.962, h1) * smoothstep(0.15, 0.02, dist1) * twinkle1;

        vec2 starUv2 = vec2(ang * 92.0 + 3.1, elev * 92.0 - 1.7);
        vec2 cell2 = floor(starUv2);
        vec2 f2 = fract(starUv2) - 0.5;
        float h2 = hash(cell2);
        float dist2 = length(f2);
        float star2 = step(0.976, h2) * smoothstep(0.20, 0.03, dist2);

        bg += vec3(0.85, 0.95, 1.0) * (star1 * 1.9 + star2 * 0.95);

        // Iconic Glowing Event-Horizon Black Hole Ring in the sky behind the arena (-Z)
        vec3 holeDir = normalize(vec3(0.0, 0.28, -1.0));
        float distToHole = length(d - holeDir);
        float coreBlack = smoothstep(0.18, 0.22, distToHole);
        float brightRing = exp(-pow((distToHole - 0.23) * 26.0, 2.0));
        float outerHalo = exp(-pow((distToHole - 0.28) * 7.5, 2.0));

        bg *= mix(0.02, 1.0, coreBlack);
        bg += vec3(0.7, 0.92, 1.0) * brightRing * 2.2;
        bg += vec3(0.38, 0.35, 0.98) * outerHalo * 0.95;

        gl_FragColor = vec4(bg, uOpacity);
      }
    `,
  });
}

/** A3. Helical Emerald Spiral Shader for Simon's Giga Drill Break! */
export function createSpiralDrillShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.96 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        // Rotating helical drill grooves!
        float spiral = sin((vUv.y * 28.0 + vUv.x * 18.8495) - uTime * 22.0);
        float ridge = smoothstep(0.1, 0.85, spiral);
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalV), normalize(vViewDir))), 2.0);
        vec3 deepGreen = vec3(0.02, 0.45, 0.28);
        vec3 brightSpiral = vec3(0.25, 1.55, 0.95);
        vec3 coreWhite = vec3(1.1, 1.8, 1.45);
        vec3 col = mix(deepGreen, brightSpiral, ridge);
        col = mix(col, coreWhite, clamp(fresnel * 0.85 + smoothstep(0.82, 1.0, vUv.y) * 0.6, 0.0, 1.0));
        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
}

/** A4. Animated Ocean Wave Shader for Whitebeard's Tsunamis! */
export function createWaterWaveShaderMaterial(maxHeight = 11.0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.92 },
      uMaxHeight: { value: maxHeight },
    },
    vertexShader: `
      varying vec2 vUv;
      varying float vHeight;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vHeight = position.y;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uMaxHeight;
      varying vec2 vUv;
      varying float vHeight;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      ${GLSL_NOISE}
      void main() {
        float hNorm = clamp(vHeight / max(uMaxHeight, 1.0), 0.0, 1.0);
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalV), normalize(vViewDir))), 2.2);
        float n = fbm(vUv * 4.5 + vec2(0.0, -uTime * 2.8));
        float crestFoam = smoothstep(0.76, 0.97, hNorm + (n - 0.5) * 0.22);
        float streaks = smoothstep(0.66, 0.90, fbm(vUv * vec2(10.0, 2.8) + vec2(0.0, -uTime * 4.2))) * (0.25 + hNorm * 0.55);
        vec3 deepSea = vec3(0.015, 0.14, 0.36);
        vec3 oceanBlue = vec3(0.03, 0.38, 0.68);
        vec3 cyanCrest = vec3(0.12, 0.72, 0.88);
        vec3 whiteFoam = vec3(0.86, 0.98, 1.08);
        vec3 col = mix(deepSea, oceanBlue, smoothstep(0.0, 0.65, hNorm));
        col = mix(col, cyanCrest, clamp(smoothstep(0.45, 0.92, hNorm) * 0.7 + fresnel * 0.45, 0.0, 1.0));
        col = mix(col, whiteFoam, clamp(crestFoam * 0.92 + streaks * 0.55, 0.0, 1.0));
        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
}

/** B1. Cached 512x512 Radial Shattered Air-Glass Texture (One Piece Gura-Gura no Mi!) */
let cachedGlassTex: THREE.CanvasTexture | null = null;
export function getShatteredGlassTexture(): THREE.CanvasTexture {
  if (cachedGlassTex) return cachedGlassTex;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  const cx = 256;
  const cy = 256;

  // Bright icy refraction glow in center
  const rad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 225);
  rad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  rad.addColorStop(0.22, 'rgba(186, 230, 253, 0.65)');
  rad.addColorStop(0.55, 'rgba(56, 189, 248, 0.18)');
  rad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 512, 512);

  // 16 jagged radial glass cracks shooting outward
  const rays: { angle: number; pts: [number, number][] }[] = [];
  for (let i = 0; i < 16; i++) {
    const baseAngle = (i / 16) * Math.PI * 2 + (Math.random() - 0.5) * 0.15;
    const pts: [number, number][] = [[cx, cy]];
    let r = 0;
    let ang = baseAngle;
    const maxR = 175 + Math.random() * 70;
    while (r < maxR) {
      r += 26 + Math.random() * 24;
      ang += (Math.random() - 0.5) * 0.18;
      pts.push([cx + Math.cos(ang) * r, cy + Math.sin(ang) * r]);
    }
    rays.push({ angle: baseAngle, pts });

    // Outer cyan glow stroke + crisp white razor crack core
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.75)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
  }

  // Concentric spiderweb cross-fractures connecting adjacent rays!
  for (let ring = 1; ring <= 4; ring++) {
    ctx.strokeStyle = ring <= 2 ? 'rgba(255,255,255,0.92)' : 'rgba(186,230,253,0.65)';
    ctx.lineWidth = ring <= 2 ? 2.5 : 1.6;
    ctx.beginPath();
    for (let i = 0; i <= rays.length; i++) {
      const ray = rays[i % rays.length];
      const pt = ray.pts[Math.min(ring, ray.pts.length - 1)];
      if (i === 0) ctx.moveTo(pt[0], pt[1]);
      else ctx.lineTo(pt[0], pt[1]);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedGlassTex = markShared(tex);
  return cachedGlassTex;
}

/** D. Cached 512x512 Cracked Ground Crater Decal Texture */
let cachedCraterTex: THREE.CanvasTexture | null = null;
export function getGroundCraterTexture(): THREE.CanvasTexture {
  if (cachedCraterTex) return cachedCraterTex;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  const cx = 256;
  const cy = 256;
  const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 230);
  grad.addColorStop(0, 'rgba(6, 9, 18, 0.92)');
  grad.addColorStop(0.45, 'rgba(15, 23, 42, 0.65)');
  grad.addColorStop(0.75, 'rgba(30, 41, 59, 0.22)');
  grad.addColorStop(1, 'rgba(30, 41, 59, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Jagged crater fissure cracks radiating from impact center
  for (let i = 0; i < 14; i++) {
    let ang = (i / 14) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
    let r = 24;
    ctx.strokeStyle = 'rgba(2, 6, 14, 0.95)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
    const maxR = 165 + Math.random() * 75;
    while (r < maxR) {
      r += 24 + Math.random() * 20;
      ang += (Math.random() - 0.5) * 0.25;
      ctx.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedCraterTex = markShared(tex);
  return cachedCraterTex;
}

/** B2. Real Curved "C-Profile" Tsunami Wave ExtrudeGeometry! */
export function createCurvedWaveGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Cross-section in XY (X = forward wave direction, Y = height), then extruded along width!
  shape.moveTo(-depth * 0.6, 0);
  shape.lineTo(depth * 0.5, 0);
  // Sweeping concave front wall curving up into an overhanging curling lip!
  shape.bezierCurveTo(
    depth * 0.05, height * 0.28,
    depth * 0.05, height * 0.72,
    depth * 0.68, height * 0.88
  );
  // Curling crest tip
  shape.quadraticCurveTo(depth * 0.82, height * 0.96, depth * 0.55, height);
  // Smooth sloping back of the tsunami
  shape.bezierCurveTo(
    depth * 0.1, height * 1.02,
    -depth * 0.45, height * 0.58,
    -depth * 0.6, 0
  );

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
    curveSegments: 14,
  });
  // Center width along X, wave travels along +Z!
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** B3. Jagged Zigzag Lightning Bolt TubeGeometry for Gojo's Kokusen (Black Flash)! */
export function createZigzagBoltGeometry(dir: THREE.Vector3, length: number, radius: number): THREE.BufferGeometry {
  const n = dir.clone().normalize();
  const up = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const sideA = new THREE.Vector3().crossVectors(n, up).normalize();
  const sideB = new THREE.Vector3().crossVectors(n, sideA).normalize();

  const pts: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0)];
  const segs = 6;
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const jitter = i === segs ? 0.15 : 0.75 * (1 - t * 0.35);
    const pt = n
      .clone()
      .multiplyScalar(length * t)
      .addScaledVector(sideA, (Math.random() - 0.5) * 2 * jitter)
      .addScaledVector(sideB, (Math.random() - 0.5) * 2 * jitter);
    pts.push(pt);
  }
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1);
  return new THREE.TubeGeometry(curve, 16, radius, 5, false);
}

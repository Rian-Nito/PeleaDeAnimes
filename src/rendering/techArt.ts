import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * A. Post-Processing Pipeline: RenderPass + UnrealBloomPass (high threshold so ONLY additive VFX/glows bloom) + SMAAPass + OutputPass
 */
export function createAnimeComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera
): { composer: EffectComposer; bloomPass: UnrealBloomPass; resize: (w: number, h: number) => void; dispose: () => void } {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.42, // subtle anime glow strength
    0.35, // tight radius
    0.88  // high threshold: only bright emissive/additive VFX bloom!
  );
  const smaaPass = new SMAAPass(window.innerWidth, window.innerHeight);
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(smaaPass);
  composer.addPass(outputPass);

  return {
    composer,
    bloomPass,
    resize(w: number, h: number) {
      composer.setSize(w, h);
      bloomPass.resolution.set(w, h);
    },
    dispose() {
      for (const pass of composer.passes) pass.dispose();
      composer.dispose();
    },
  };
}

/**
 * B. True Inverted-Hull Outline Material using a Vertex Shader that extrudes along vertex normals
 *    in constant world-space units (immune to non-uniform scaling or fighter scale!).
 */
const outlineMatCache = new Map<string, THREE.ShaderMaterial>();

export function getNormalOutlineMaterial(worldThickness = 0.022, colorHex = 0x0b0d14): THREE.ShaderMaterial {
  const key = `${worldThickness.toFixed(4)}_${colorHex}`;
  const cached = outlineMatCache.get(key);
  if (cached) return cached;

  const col = new THREE.Color(colorHex);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uThickness: { value: worldThickness },
      uColor: { value: col },
    },
    vertexShader: `
      uniform float uThickness;
      void main() {
        // Transform position and normal to world space so thickness is constant regardless of scale!
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vec3 worldNormal = normalize(mat3(modelMatrix) * normal);
        worldPos.xyz += worldNormal * uThickness;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
      }
    `,
  });
  mat.userData.__sharedAsset = true;
  outlineMatCache.set(key, mat);
  return mat;
}

/** Adds a constant-width normal-extruded inverted-hull outline child to a mesh. */
export function addNormalOutline(mesh: THREE.Mesh, thickness = 0.022, colorHex = 0x0b0d14): THREE.Mesh {
  const outline = new THREE.Mesh(mesh.geometry, getNormalOutlineMaterial(thickness, colorHex));
  outline.renderOrder = -1;
  mesh.add(outline);
  return mesh;
}

/**
 * C. Secondary Spring Physics (damped angular spring with angle limits)
 *    for capes, coats, tassels, mustaches, and hair tufts!
 */
export class SpringBone {
  public target: THREE.Object3D;
  public axis: 'x' | 'z';
  public restAngle: number;
  public angle: number;
  public vel = 0;
  public stiffness: number;
  public damping: number;
  public minAngle: number;
  public maxAngle: number;
  private lastWorldPos = new THREE.Vector3();
  private initialized = false;

  constructor(
    target: THREE.Object3D,
    opts: {
      axis?: 'x' | 'z';
      restAngle?: number;
      stiffness?: number;
      damping?: number;
      minAngle?: number;
      maxAngle?: number;
    } = {}
  ) {
    this.target = target;
    this.axis = opts.axis ?? 'x';
    this.restAngle = opts.restAngle ?? target.rotation[this.axis];
    this.angle = this.restAngle;
    this.stiffness = opts.stiffness ?? 65;
    this.damping = opts.damping ?? 9;
    this.minAngle = opts.minAngle ?? this.restAngle - 0.55;
    this.maxAngle = opts.maxAngle ?? this.restAngle + 0.75;
  }

  public update(dt: number, elapsed: number, windBoost = 0) {
    const clampedDt = Math.min(0.033, dt);
    const curPos = new THREE.Vector3();
    this.target.getWorldPosition(curPos);

    let impulse = 0;
    if (this.initialized) {
      const speed = curPos.distanceTo(this.lastWorldPos) / Math.max(0.004, clampedDt);
      impulse = Math.min(2.2, speed * 0.09);
    }
    this.lastWorldPos.copy(curPos);
    this.initialized = true;

    const wind = Math.sin(elapsed * 4.2 + this.restAngle * 3) * (0.04 + windBoost * 0.08);
    const goal = this.restAngle + impulse * 0.25 + wind;
    const force = (goal - this.angle) * this.stiffness - this.vel * this.damping;
    this.vel += force * clampedDt;
    this.angle = THREE.MathUtils.clamp(this.angle + this.vel * clampedDt, this.minAngle, this.maxAngle);
    this.target.rotation[this.axis] = this.angle;
  }
}

/**
 * G. Geometry Merging Helper: normalizes geometry attributes (non-indexed, position+normal+uv)
 *    and merges an array of transformed geometries into 1 draw call!
 */
export function mergeParts(
  parts: { geo: THREE.BufferGeometry; pos?: [number, number, number]; rot?: [number, number, number]; scale?: [number, number, number] }[]
): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const vPos = new THREE.Vector3();
  const vScale = new THREE.Vector3();

  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    // Strip extra attributes so mergeGeometries never mismatches
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    vPos.set(...(p.pos ?? [0, 0, 0]));
    euler.set(...(p.rot ?? [0, 0, 0]));
    q.setFromEuler(euler);
    vScale.set(...(p.scale ?? [1, 1, 1]));
    mat4.compose(vPos, q, vScale);
    g.applyMatrix4(mat4);
    prepared.push(g);
  }

  const merged = mergeGeometries(prepared, false);
  prepared.forEach((g) => g.dispose());
  return merged;
}

/**
 * E. Sculpted Stylized Anime Hand (Palm + 4 articulated curled fingers + thumb) merged into 1 single mesh!
 */
export function createSculptedHandGeometry(scale = 1.0, isRight = true): THREE.BufferGeometry {
  const s = scale;
  const side = isRight ? 1 : -1;
  const parts: { geo: THREE.BufferGeometry; pos?: [number, number, number]; rot?: [number, number, number]; scale?: [number, number, number] }[] = [
    // Palm
    { geo: new THREE.BoxGeometry(0.14 * s, 0.14 * s, 0.08 * s), pos: [0, -0.04 * s, 0] },
  ];
  // 4 fingers slightly curled forward into a martial arts fist/guard
  for (let i = 0; i < 4; i++) {
    const xOff = (-0.052 + i * 0.035) * s;
    parts.push({
      geo: new THREE.CapsuleGeometry(0.017 * s, 0.065 * s, 4, 6),
      pos: [xOff, -0.125 * s, 0.025 * s],
      rot: [0.55, 0, 0],
    });
  }
  // Thumb on inner side
  parts.push({
    geo: new THREE.CapsuleGeometry(0.019 * s, 0.055 * s, 4, 6),
    pos: [-side * 0.075 * s, -0.075 * s, 0.045 * s],
    rot: [0.35, 0, side * 0.6],
  });
  return mergeParts(parts);
}

/** Smooth animation easing helpers (Improvement F) */
export function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = Math.max(0, Math.min(1, t));
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

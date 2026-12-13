import * as THREE from 'three';
import { createSpinRibbon } from '../fighters/gyro/spinRibbon';
import { createCursedCut, createFlameArrow, createMalevolentShrine } from '../fighters/itadori/effectModels';
import { createHebiProjectile } from '../fighters/sasuke/visuals';
import type { Fighter } from '../combat/fighter';
import type { MissionCast } from '../engine/missions';
import type { FxEventPayload } from '../engine/net';
import { HitSparkBurst } from './hitSparks';
import { sound } from '../engine/audio';
import { getPowerProfile, POWER_EVENTS, resolvePowerAppearance, type PowerVisualSelection } from '../cosmetics/powerCatalog';
import { addPowerEventMotif, createPowerMotif } from '../cosmetics/powerVisual';
import {
  createCosmicDomainMaterial,
  createCurvedWaveGeometry,
  createEnergyShaderMaterial,
  createSpiralDrillShaderMaterial,
  createWaterWaveShaderMaterial,
  createZigzagBoltGeometry,
  disposeObject3D,
  getGroundCraterTexture,
  getShatteredGlassTexture,
} from './vfxShaders';

interface VfxItem {
  mesh: THREE.Object3D;
  age: number;
  maxAge: number;
  update: (dt: number, progress: number) => void;
  release?: () => void;
}

interface DynamicFlashLight {
  light: THREE.PointLight;
  age: number;
  maxAge: number;
  peakIntensity: number;
}

export interface Projectile {
  missionCast?: MissionCast;
  mesh: THREE.Object3D;
  ownerId: number; // 0 = P1, 1 = P2
  position: THREE.Vector3;
  previousPosition: THREE.Vector3;
  velocity: THREE.Vector3;
  radius: number;
  damage: number;
  knockback: number;
  pullStrength: number;
  age: number;
  maxAge: number;
  color: number;
  piercing: boolean;
  hitOnce: boolean;
  kind: 'orb' | 'beam' | 'drill' | 'slash' | 'quake' | 'wave' | 'arrow' | 'cursed_slash' | 'hebi_shuriken' | 'hebi_dragon';
  tag?: 'gojo_blue' | 'gojo_red';
  controlTime?: number;
  tickCooldown?: number;
  trailAccum?: number;
  power?: PowerVisualSelection;
  powerCue?: boolean;
  assist?: { fighter: Fighter; guardDamage: number; hitstun: number };
  impact?: {
    guardDamage: number;
    hitstun: number;
    hitstop: number;
    vertical: number;
    heavy?: boolean;
    burst?: { hits: number; cap: number; maxHitstun: number; started?: number };
    onHit?: () => void;
  };
  blast?: { innerRadius: number; outerRadius: number; outerDamage: number; hitTargets?: Set<Fighter> };
}

// Movement variants of the existing afterimage event. Append entries to keep their indices stable.
const MOVEMENT_CUE_PROFILES = {
  dashGround: { count: 8, life: 0.21, height: 0.38, length: 1.2, arcs: 1, spread: 0.74, air: false },
  dashSide: { count: 5, life: 0.17, height: 0.24, length: 0.94, arcs: 0, spread: 0.55, air: false },
  dashAir: { count: 8, life: 0.24, height: 1.04, length: 1.55, arcs: 2, spread: 0.72, air: true },
  groundTrail: { count: 4, life: 0.17, height: 0.25, length: 0.91, arcs: 0, spread: 0.43, air: false },
  airTrail: { count: 4, life: 0.22, height: 1.02, length: 1.45, arcs: 0, spread: 0.59, air: true },
  airArrival: { count: 6, life: 0.19, height: 1.02, length: 0.77, arcs: 2, spread: 0.80, air: true },
} as const;
export type MovementCue = keyof typeof MOVEMENT_CUE_PROFILES;
const MOVEMENT_CUES = Object.keys(MOVEMENT_CUE_PROFILES) as MovementCue[];

export function isDashStartEffect(event: FxEventPayload): boolean {
  const cue = event.pattern === undefined ? undefined : MOVEMENT_CUES[event.pattern];
  return event.fx === 'afterimage' && (cue === 'dashGround' || cue === 'dashSide' || cue === 'dashAir');
}

const CONTACT_SPARK_CUES = ['blunt', 'slash', 'drill', 'elemental', 'spin', 'guard', 'guardBreak', 'parry'] as const;
type ContactSparkCue = typeof CONTACT_SPARK_CUES[number];
const CONTACT_SPARK_M1_SIZE = [0.88, 0.98, 1.16, 1.40] as const;

export class VfxManager {
  private scene: THREE.Scene;
  private particleScale = 1;
  private reduceContactFlashes = false;
  private reduceMovement = false;
  private items: VfxItem[] = [];
  public projectiles: Projectile[] = [];
  public onFxSpawn?: (payload: FxEventPayload) => void;
  private domainDome: THREE.Mesh | null = null;
  private domainTimer = 0;
  private powerSelection?: PowerVisualSelection;
  private readonly sparkGeometry = new THREE.ConeGeometry(0.075, 1.55, 4).rotateX(Math.PI / 2);
  private readonly impactStarGeo = new THREE.OctahedronGeometry(0.16, 0);
  private readonly dashArcGeometry = new THREE.TorusGeometry(0.82, 0.026, 4, 16, Math.PI * 0.68);
  private readonly dashStreakGeometry = new THREE.BufferGeometry().setAttribute('position',
    new THREE.Float32BufferAttribute([
      0, 0, -1, -0.11, 0, -0.30, 0.01, 0.07, 0.24,
      0, 0, -1, 0.01, 0.07, 0.24, 0.13, 0, -0.24,
    ], 3));
  private readonly sparkPool: HitSparkBurst[] = [];

  // D. Reusable Pool of 2 Dynamic PointLights (illuminates floor & fighters on impact without spawning infinite lights!)
  private lightPool: DynamicFlashLight[] = [];
  private lightCursor = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 26, 1.6);
      light.position.set(0, -50, 0);
      this.scene.add(light);
      this.lightPool.push({ light, age: 1, maxAge: 1, peakIntensity: 0 });
    }
  }

  public setReduceContactFlashes(reduce: boolean) {
    this.reduceContactFlashes = reduce;
  }

  public setReduceMovement(reduce: boolean) {
    this.reduceMovement = reduce;
  }

  public setParticleScale(scale: number) {
    this.particleScale = Math.max(0.25, Math.min(1, scale));
  }

  private emitFx(payload: FxEventPayload) {
    const selection = this.powerSelection;
    const profile = getPowerProfile(selection?.id);
    if (selection && profile && POWER_EVENTS[profile.fighterId].includes(payload.fx)) {
      this.renderPowerEvent(selection, payload);
      payload.power = selection;
    }
    this.onFxSpawn?.(payload);
  }

  public withPower(selection: PowerVisualSelection | undefined, render: () => void) {
    const previous = this.powerSelection;
    this.powerSelection = selection;
    try { render(); }
    finally { this.powerSelection = previous; }
  }

  public renderPowerEvent(selection: PowerVisualSelection, event: FxEventPayload) {
    const motif = addPowerEventMotif(selection, event);
    if (!motif) return;
    const { root, glow, trim, fissures, emission } = motif;
    const extent = root.scale.x;
    const initialYaw = root.rotation.y;
    this.scene.add(root);
    this.items.push({ mesh: root, age: 0, maxAge: event.fx === 'awakening_power' ? .8 : .52,
      update: (_dt, progress) => {
        root.scale.setScalar(extent * (.68 + progress * .32));
        root.rotation.y = initialYaw + progress * 1.5;
        root.rotation.z = progress * .55;
        glow.opacity = emission * (1 - progress);
        trim.opacity = glow.opacity * .87;
        if (fissures) fissures.opacity = trim.opacity;
      },
    });
  }

  public spawnPowerCue(fx: 'awakening_power' | 'rotation_orbit', pos: THREE.Vector3, selection?: PowerVisualSelection) {
    if (!selection) return;
    this.withPower(selection, () => this.emitFx({ fx, x: pos.x, y: pos.y, z: pos.z }));
  }

  public spawnPowerSample(pos: THREE.Vector3, radius: number, color: number, selection?: PowerVisualSelection) {
    const root = new THREE.Group();
    root.position.copy(pos);
    const material = createEnergyShaderMaterial(color, 0xf3f8ff, 1.65);
    root.add(new THREE.Mesh(new THREE.SphereGeometry(radius * .6, 12, 10), material));
    const motif = selection && createPowerMotif(selection, radius, color);
    if (motif) root.add(motif.root);
    this.scene.add(root);
    this.items.push({ mesh: root, age: 0, maxAge: 1.1, update: (dt, progress) => {
      root.rotation.y += dt * 3;
      material.uniforms.uTime.value += dt;
      material.uniforms.uOpacity.value = 1 - progress;
      if (motif) motif.trim.opacity = motif.glow.opacity = motif.emission * (1 - progress);
      if (motif?.fissures) motif.fissures.opacity = motif.trim.opacity;
    } });
  }

  /** Triggers one of the 2 pooled dynamic PointLights at impact/explosion location! */
  public flashLight(pos: THREE.Vector3, color: number, intensity = 16, distance = 26, duration = 0.55) {
    const slot = this.lightPool[this.lightCursor % this.lightPool.length];
    this.lightCursor++;
    slot.light.color.setHex(color);
    slot.light.distance = distance;
    slot.light.position.set(pos.x, Math.max(1.6, pos.y + 0.8), pos.z);
    slot.light.intensity = intensity;
    slot.peakIntensity = intensity;
    slot.age = 0;
    slot.maxAge = duration;
  }

  public clear() {
    for (const item of this.items) {
      this.scene.remove(item.mesh);
      if (item.release) item.release();
      else disposeObject3D(item.mesh);
    }
    this.items = [];
    this.clearProjectiles();
    if (this.domainDome) {
      this.scene.remove(this.domainDome);
      disposeObject3D(this.domainDome);
      this.domainDome = null;
      this.domainTimer = 0;
    }
    for (const slot of this.lightPool) {
      slot.light.intensity = 0;
    }
  }

  public dispose() {
    this.clear();
    for (const spark of this.sparkPool) spark.dispose();
    this.sparkPool.length = 0;
    this.sparkGeometry.dispose();
    this.dashArcGeometry.dispose();
    this.dashStreakGeometry.dispose();
    for (const slot of this.lightPool) this.scene.remove(slot.light);
    this.lightPool.length = 0;
    this.onFxSpawn = undefined;
  }

  /** D. Temporary cracked ground crater decal (Downslam, Earthquake, Hollow Purple, Giga Drill!) */
  public spawnCraterDecal(pos: THREE.Vector3, radius = 6.5, duration = 4.5) {
    const mat = new THREE.MeshBasicMaterial({
      map: getGroundCraterTexture(),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI * 2;
    mesh.position.set(pos.x, 0.06, pos.z);
    this.scene.add(mesh);

    this.items.push({
      mesh,
      age: 0,
      maxAge: duration,
      update: (_dt, t) => {
        if (t > 0.72) {
          mat.opacity = Math.max(0, (1 - (t - 0.72) / 0.28) * 0.92);
        }
      },
    });
  }

  public spawnRotationOrbit(center: THREE.Vector3, duration: number) {
    const mesh = new THREE.Group();
    const geometry = new THREE.IcosahedronGeometry(0.22, 1);
    const color = new THREE.MeshBasicMaterial({ color: 0xffd167 });
    for (let i = 0; i < 6; i++) mesh.add(new THREE.Mesh(geometry, color));
    mesh.position.copy(center);
    this.scene.add(mesh);
    this.items.push({ mesh, age: 0, maxAge: duration, update: (_dt, progress) => {
      const orbit = 0.3 + (1 - progress) * 2.8;
      mesh.children.forEach((ball, index) => {
        const angle = index * Math.PI / 3 + progress * Math.PI * 5;
        ball.position.set(Math.cos(angle) * orbit, Math.sin(angle * 2 + index) * 0.65, Math.sin(angle) * orbit);
      });
    }, release: () => { geometry.dispose(); color.dispose(); } });
  }

  /** Telegraph 3D honesto (chão + volume vertical real) durante o startup de qualquer Ultimate. */
  public spawnUltimateTelegraph(
    pos: THREE.Vector3,
    yaw: number,
    color: number,
    shape: 'sphere' | 'capsule',
    rangeOrRadius: number,
    radius: number,
    duration: number
  ) {
    const safeDur = Math.max(0.08, duration);
    const originY = Math.max(0.25, pos.y);
    this.emitFx({
      fx: 'ult_telegraph',
      x: pos.x,
      y: originY,
      z: pos.z,
      yaw,
      color,
      pattern: shape === 'sphere' ? 0 : 1,
      scale: rangeOrRadius,
      tilt: radius,
      duration: safeDur,
    });

    const group = new THREE.Group();
    group.position.set(pos.x, 0, pos.z);
    group.rotation.y = yaw;

    const rimMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fillMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const volumeMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.14,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    if (shape === 'sphere') {
      const r = Math.max(0.6, rangeOrRadius);
      // Projeção no chão (anel externo + preenchimento radial)
      const rim = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.1, r - 0.18), r, 40), rimMat);
      rim.rotation.x = -Math.PI / 2;
      rim.position.y = 0.09;
      const fill = new THREE.Mesh(new THREE.CircleGeometry(r, 36), fillMat);
      fill.rotation.x = -Math.PI / 2;
      fill.position.y = 0.1;
      fill.scale.setScalar(0.08);
      // Volume vertical 3D (esfera wireframe + arco vertical mostrando altura real)
      const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), volumeMat);
      dome.position.y = originY;
      const vertArc = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.1, r - 0.14), r, 32), rimMat);
      vertArc.position.y = originY;

      group.add(rim, fill, dome, vertArc);
      this.scene.add(group);
      this.items.push({
        mesh: group,
        age: 0,
        maxAge: safeDur,
        update: (_dt, t) => {
          fill.scale.setScalar(0.08 + 0.92 * t);
          fillMat.opacity = 0.16 + t * 0.28;
          rimMat.opacity = 0.68 + Math.sin(t * Math.PI) * 0.28;
          volumeMat.opacity = 0.08 + t * 0.18;
          dome.scale.setScalar(0.92 + 0.08 * t);
          vertArc.rotation.y += 0.04;
        },
      });
      return;
    }

    const length = Math.max(1.2, rangeOrRadius);
    const width = Math.max(0.8, radius * 2);
    // Projeção no chão (faixa + barra de preenchimento)
    const border = new THREE.Mesh(new THREE.PlaneGeometry(width, length), new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    border.rotation.x = -Math.PI / 2;
    border.position.set(0, 0.09, length * 0.5);

    const fill = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.94, length), fillMat);
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(0, 0.1, 0);
    fill.scale.set(1, 0.05, 1);

    // Volume vertical 3D da cápsula (cilindro wireframe na altura real + anel frontal)
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 14, 2, true), volumeMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, originY, length * 0.5);

    const frontRing = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.1, radius - 0.12), radius, 24), rimMat);
    frontRing.position.set(0, originY, length);

    const midRing = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.1, radius - 0.1), radius, 24), rimMat);
    midRing.position.set(0, originY, length * 0.08);

    group.add(border, fill, tube, frontRing, midRing);
    this.scene.add(group);
    this.items.push({
      mesh: group,
      age: 0,
      maxAge: safeDur,
      update: (_dt, t) => {
        const progress = Math.max(0.05, t);
        fill.scale.set(1, progress, 1);
        fill.position.z = length * 0.5 * progress;
        fillMat.opacity = 0.18 + t * 0.34;
        rimMat.opacity = 0.62 + t * 0.36;
        volumeMat.opacity = 0.08 + t * 0.2;
        midRing.position.z = length * progress;
      },
    });
  }

  public spawnShockwave(pos: THREE.Vector3, color: number, maxRadius = 6, duration = 0.45) {
    this.emitFx({ fx: 'shockwave', x: pos.x, y: pos.y, z: pos.z, color, scale: maxRadius, duration });
    const group = new THREE.Group();
    const outerGeo = new THREE.RingGeometry(0.62, 0.96, 36);
    const outerMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerGeo = new THREE.RingGeometry(0.46, 0.64, 36);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(outerGeo, outerMat);
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.position.z = 0.01;
    group.add(outer, inner);
    group.position.copy(pos);
    group.position.y = Math.max(0.14, group.position.y);
    group.rotation.x = -Math.PI / 2;
    this.scene.add(group);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: duration,
      update: (_dt, t) => {
        const ease = 1 - Math.pow(1 - t, 2.4);
        group.scale.setScalar(1 + ease * maxRadius);
        outerMat.opacity = (1 - t) * 0.92;
        innerMat.opacity = Math.max(0, 1 - t * 1.45) * 0.95;
      },
    });
  }

  public spawnDivergentEcho(pos: THREE.Vector3, yaw: number, scale = 1) {
    this.emitFx({ fx: 'divergent_echo', x: pos.x, y: pos.y, z: pos.z, yaw, scale });
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = yaw;
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(0.76, 1, 32, 1, 0.18, Math.PI * 1.84),
      new THREE.MeshBasicMaterial({ color: 0x8b52ff, side: THREE.DoubleSide, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    const core = new THREE.Mesh(
      new THREE.RingGeometry(0.77, 0.91, 28),
      new THREE.MeshBasicMaterial({ color: 0xccedff, side: THREE.DoubleSide, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    outer.scale.setScalar(0.46 * scale);
    core.scale.setScalar(0.34 * scale);
    group.add(outer, core);
    this.scene.add(group);
    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.28,
      update: (_dt, t) => {
        const expansion = 1 - (1 - t) ** 3;
        outer.scale.setScalar((0.46 + 1.7 * expansion) * scale);
        core.scale.setScalar((0.34 + 0.9 * expansion) * scale);
        outer.position.z = 1.12 * expansion * scale;
        core.position.z = 0.38 * expansion * scale;
        outer.material.opacity = (1 - t) * 0.96;
        core.material.opacity = (1 - t) ** 2;
      },
    });
  }

  public spawnContactSparks(
    pos: THREE.Vector3, color: number, count: number, cue: ContactSparkCue, heavy = false, starDuration?: number, comboStep = 0,
  ) {
    const variant = comboStep * 2 + Number(heavy);
    const pattern = CONTACT_SPARK_CUES.indexOf(cue) + CONTACT_SPARK_CUES.length * variant;
    this.spawnHitSparks(pos, color, count, pattern, starDuration);
  }

  public spawnHitSparks(pos: THREE.Vector3, color: number, count = 10, pattern?: number, starDuration?: number) {
    const originalCount = Math.max(0, Math.floor(count));
    if (originalCount === 0) return;
    const event: FxEventPayload = { fx: 'sparks', x: pos.x, y: pos.y, z: pos.z, color, scale: originalCount };
    if (pattern !== undefined) event.pattern = pattern;
    if (starDuration !== undefined) event.duration = starDuration;
    this.emitFx(event);
    if (pattern !== undefined) this.playContactSpark(pos, color, originalCount, pattern, starDuration);
    const scaledCount = Math.max(2, Math.round(originalCount * this.particleScale));
    const index = this.sparkPool.findIndex((burst) => burst.capacity >= scaledCount);
    const burst = index >= 0
      ? this.sparkPool.splice(index, 1)[0]
      : new HitSparkBurst(this.sparkGeometry, Math.max(32, scaledCount));
    burst.reset(pos, color, scaledCount);
    this.scene.add(burst.mesh);

    this.items.push({
      mesh: burst.mesh,
      age: 0,
      maxAge: 0.34,
      update: (dt, t) => burst.update(dt, t),
      release: () => {
        if (this.sparkPool.length < 8) this.sparkPool.push(burst);
        else burst.dispose();
      },
    });
  }

  private playContactSpark(pos: THREE.Vector3, color: number, count: number, pattern: number, starDuration?: number) {
    const variant = Math.floor(pattern / CONTACT_SPARK_CUES.length);
    const cue = CONTACT_SPARK_CUES[pattern % CONTACT_SPARK_CUES.length];
    const heavy = variant % 2 === 1;
    const comboStep = Math.floor(variant / 2);
    if (cue === undefined) return;
    if (cue === 'guard') sound.block();
    else if (cue === 'guardBreak') {
      sound.guardBreak();
      sound.announce('guard_break');
    } else if (cue === 'parry') {
      sound.parry();
      sound.announce('parry');
    } else sound.impact(cue, heavy, comboStep);

    if (!this.reduceContactFlashes && starDuration !== undefined && starDuration > 0) {
      const size = CONTACT_SPARK_M1_SIZE[comboStep - 1] ?? (heavy ? 1.35 : 0.95);
      const scale = size * THREE.MathUtils.clamp(count / 11, 0.68, 1.06);
      this.spawnImpactStar(pos, color, scale, starDuration);
    }
  }

  /** Estrela de impacto anime com núcleo claro e raios diagonais. */
  public spawnImpactStar(pos: THREE.Vector3, color = 0xfde047, scale = 1.0, duration = 0.09) {
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.set(
      (Math.random() - 0.5) * 0.5,
      Math.random() * Math.PI * 2,
      (Math.random() - 0.5) * 0.8
    );
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfffbeb,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const accentMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const spikeScales: Array<[number, number, number, THREE.MeshBasicMaterial, number]> = [
      [0.45, 7.2, 0.45, coreMat, 0],
      [7.2, 0.45, 0.45, coreMat, 0],
      [0.45, 0.45, 7.2, coreMat, 0],
      [0.38, 5.4, 0.38, accentMat, Math.PI * 0.25],
      [5.4, 0.38, 0.38, accentMat, Math.PI * 0.25],
    ];
    for (const [sx, sy, sz, mat, rotZ] of spikeScales) {
      const m = new THREE.Mesh(this.impactStarGeo, mat);
      m.scale.set(sx, sy, sz);
      if (rotZ) m.rotation.z = rotZ;
      group.add(m);
    }
    group.scale.setScalar(scale * 0.85);
    this.scene.add(group);
    this.items.push({
      mesh: group,
      age: 0,
      maxAge: duration,
      update: (_dt, t) => {
        const pop = t < 0.25 ? 0.85 + t * 2.0 : 1.35 - (t - 0.25) * 0.85;
        group.scale.setScalar(Math.max(0.1, scale * pop));
        coreMat.opacity = Math.max(0, (1 - t) * 0.98);
        accentMat.opacity = Math.max(0, (1 - t) * 0.9);
      },
      release: () => {
        coreMat.dispose();
        accentMat.dispose();
      },
    });
  }

  public spawnMovementCue(cue: MovementCue, pos: THREE.Vector3, yaw: number, tilt: number, color: number, scale: number) {
    this.emitFx({ fx: 'afterimage', pattern: MOVEMENT_CUES.indexOf(cue), x: pos.x, y: pos.y, z: pos.z, yaw, tilt, color, scale });
    this.renderMovementCue(cue, pos, yaw, tilt, color, scale);
  }

  public replayAfterimage(pos: THREE.Vector3, event: FxEventPayload) {
    const cue = event.pattern === undefined ? undefined : MOVEMENT_CUES[event.pattern];
    if (cue) this.renderMovementCue(cue, pos, event.yaw ?? 0, event.tilt ?? 0, event.color ?? 0x38bdf8, event.scale ?? 1);
    else if (event.pattern === undefined) this.spawnAfterimage(pos, event.yaw ?? 0, event.color ?? 0x38bdf8);
  }

  private renderMovementCue(cue: MovementCue, pos: THREE.Vector3, yaw: number, tilt: number, accent: number, scale: number) {
    if (cue === 'dashGround' || cue === 'dashSide') sound.dash();
    if (cue === 'dashAir' || cue === 'airArrival') sound.dashAir(cue === 'airArrival');
    const profile = MOVEMENT_CUE_PROFILES[cue];
    const arrival = cue === 'airArrival';
    const detail = this.particleScale * (this.reduceMovement ? 0.45 : 1);
    const count = Math.max(1, Math.round(profile.count * detail));
    const group = new THREE.Group();
    group.name = cue;
    const size = THREE.MathUtils.clamp(scale, 0.6, 1.8);
    group.position.copy(pos);
    group.position.y += profile.height * size;
    group.rotation.set(tilt, yaw, 0, 'YXZ');
    group.scale.setScalar(size);

    const material = new THREE.MeshBasicMaterial({
      color: profile.air ? 0xe8f4ff : 0xc5ae94, transparent: true,
      opacity: profile.air ? 0.78 : 0.67, depthWrite: false, side: THREE.DoubleSide,
      blending: profile.air ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const decayOpacity = material.opacity * (this.reduceMovement ? 0.62 : 1);
    const streaks = new THREE.InstancedMesh(this.dashStreakGeometry, material, count);
    const transform = new THREE.Object3D();
    const tint = new THREE.Color(accent);
    const white = new THREE.Color(0xffffff);
    for (let index = 0; index < count; index++) {
      const sign = index % 2 === 0 ? 1 : -1;
      const layer = Math.floor(index / 2) / Math.max(1, Math.ceil(count / 2) - 1);
      transform.position.set(sign * (0.22 + layer * profile.spread),
        profile.air ? sign * (0.14 + layer * 0.37) : -0.11 * layer,
        -0.25 - layer * (arrival ? 0.24 : 0.72));
      transform.rotation.set(profile.air ? -0.12 + layer * 0.35 : -0.15, sign * (arrival ? 0.64 : 0.14 + layer * 0.18),
        sign * (profile.air ? 0.55 : 0.20));
      transform.scale.set(0.55 + layer * 0.33, 1, profile.length * (1 - 0.45 * layer));
      transform.updateMatrix();
      streaks.setMatrixAt(index, transform.matrix);
      streaks.setColorAt(index, index % 3 === 0 ? tint : white);
    }
    group.add(streaks);

    const arcs = this.reduceMovement ? 0 : Math.ceil(profile.arcs * this.particleScale);
    const windMaterial = arcs > 0 ? new THREE.MeshBasicMaterial({
      color: new THREE.Color(accent).lerp(new THREE.Color(0xf8fbff), 0.72),
      transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false,
    }) : undefined;
    for (let index = 0; index < arcs; index++) {
      const arc = new THREE.Mesh(this.dashArcGeometry, windMaterial);
      arc.position.z = (arrival ? 0.12 : -0.37) - index * 0.32;
      arc.rotation.z = (index % 2 === 0 ? 0.64 : 3.42) + (arrival ? 0.25 : 0);
      if (!profile.air) arc.rotation.x = -0.92;
      arc.scale.setScalar(0.77 + index * 0.22);
      group.add(arc);
    }
    this.scene.add(group);
    this.items.push({
      mesh: group, age: 0, maxAge: profile.life,
      update: (_dt, t) => {
        material.opacity = decayOpacity * (1 - t) ** 1.5;
        if (windMaterial) windMaterial.opacity = 0.55 * (1 - t) ** 2;
        streaks.position.z = -t * (arrival ? 0.12 : profile.length * 0.38);
        group.scale.set(size * (1 + t * (arrival ? 0.63 : 0.20)), size * (1 + t * 0.17), size);
      },
      release: () => {
        streaks.dispose();
        material.dispose();
        windMaterial?.dispose();
      },
    });
  }

  public spawnGyroSpinStrike(pos: THREE.Vector3, yaw: number, color: number, scale: number) {
    this.emitFx({ fx: 'gyro_spin', x: pos.x, y: pos.y, z: pos.z, yaw, color, scale });
    const mesh = new THREE.Group();
    mesh.position.copy(pos);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(Math.PI / 2, yaw, 0);
    const geometry = createSpinRibbon(0.67, 0.18, 1.28, 0.09);
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const offset of [0, Math.PI]) {
      const ribbon = new THREE.Mesh(geometry, material);
      ribbon.rotation.y = offset;
      mesh.add(ribbon);
    }
    const startScale = scale * 0.58;
    mesh.scale.setScalar(startScale);
    this.scene.add(mesh);
    this.items.push({ mesh, age: 0, maxAge: 0.22, update: (dt, progress) => {
      mesh.rotateY(dt * 16);
      mesh.scale.setScalar(startScale * (1 + progress * 0.48));
      material.opacity = 0.88 * (1 - progress);
    }, release: () => { geometry.dispose(); material.dispose(); } });
  }

  public spawnSlashArc(pos: THREE.Vector3, yaw: number, color: number, scale = 2.4, tilt?: number) {
    this.emitFx({ fx: 'slash', x: pos.x, y: pos.y, z: pos.z, yaw, color, scale, tilt });
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.order = 'YXZ';
    group.rotation.y = yaw;
    group.rotation.x = tilt ?? (Math.PI / 2 + (Math.random() - 0.5) * 0.45);
    group.scale.setScalar(scale * 0.6);

    const outerMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.95, 24, 1, -Math.PI * 0.48, Math.PI * 0.96), outerMat);
    const core = new THREE.Mesh(new THREE.RingGeometry(1.38, 1.65, 24, 1, -Math.PI * 0.42, Math.PI * 0.84), coreMat);
    group.add(outer, core);
    this.scene.add(group);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.28,
      update: (dt, t) => {
        group.scale.setScalar(scale * (0.6 + t * 0.95));
        group.rotation.z += dt * 7.5;
        outerMat.opacity = (1 - t) * 0.92;
        coreMat.opacity = (1 - t) * 0.98;
      },
    });
  }

  public spawnHebiFinisher(pos: THREE.Vector3, yaw: number, distance: number, senbon: boolean) {
    const reach = THREE.MathUtils.clamp(distance, 0.5, 6);
    this.emitFx({ fx: 'hebi_finisher', x: pos.x, y: pos.y, z: pos.z, yaw, scale: reach, pattern: senbon ? 1 : 0 });
    const mesh = new THREE.Group();
    mesh.position.copy(pos);
    mesh.rotation.y = yaw;
    const material = new THREE.MeshBasicMaterial({
      color: senbon ? 0xb1e9ff : 0xbda59a, transparent: true, depthWrite: false,
    });
    for (const side of senbon ? [-1, 0, 1] : [-1, 1]) {
      if (senbon) {
        const needle = new THREE.Mesh(new THREE.ConeGeometry(0.029, 0.64, 4), material);
        needle.rotation.x = Math.PI * 0.42;
        needle.position.x = side * 0.27;
        mesh.add(needle);
      } else {
        const path = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.36, 0, 0.28),
          new THREE.Vector3(side * 0.36, 0.19, reach * 0.5),
          new THREE.Vector3(side * 0.46, -0.16, reach * 0.83),
          new THREE.Vector3(side * 0.12, -0.28, reach),
        ]);
        mesh.add(new THREE.Mesh(new THREE.TubeGeometry(path, 12, 0.075, 5, false), material));
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.25, 5), material);
        head.rotation.x = Math.PI / 2;
        head.position.copy(path.getPoint(1));
        mesh.add(head);
        mesh.scale.z = 0.12;
      }
    }
    this.scene.add(mesh);
    this.items.push({ mesh, age: 0, maxAge: senbon ? 0.18 : 0.38, update: (_dt, t) => {
      if (senbon) {
        for (const needle of mesh.children) {
          needle.position.z = reach * t;
          needle.position.y = 0.3 * t;
        }
      } else {
        mesh.scale.z = THREE.MathUtils.smoothstep(t, 0, 0.3);
        mesh.rotation.x = THREE.MathUtils.smoothstep(t, 0.62, 1) * 0.6;
      }
      material.opacity = 1 - THREE.MathUtils.smoothstep(t, 0.6, 1);
    } });
  }

  public spawnHebiSmoke(pos: THREE.Vector3) {
    this.emitFx({ fx: 'hebi_smoke', x: pos.x, y: pos.y, z: pos.z });
    const mesh = new THREE.Group();
    mesh.position.copy(pos);
    const geometry = new THREE.IcosahedronGeometry(0.5, 0);
    const material = new THREE.MeshBasicMaterial({ color: 0xcfc4bc, opacity: 0.55, transparent: true, depthWrite: false });
    for (let index = 0; index < 7; index++) mesh.add(new THREE.Mesh(geometry, material));
    this.scene.add(mesh);
    this.items.push({ mesh, age: 0, maxAge: 0.48, update: (_dt, t) => {
      const radius = 0.22 + 1.45 * THREE.MathUtils.smoothstep(t, 0, 1);
      mesh.children.forEach((puff, index) => {
        const angle = index * Math.PI * 2 / 7;
        puff.position.set(radius * Math.sin(angle), 0.30 + t * (0.55 + (index % 3) * 0.21), radius * Math.cos(angle));
        puff.rotation.set(index + t, angle + t * 1.5, 0);
        puff.scale.setScalar(0.6 + 1.2 * t);
      });
      material.opacity = 0.55 * (1 - t);
    } });
  }

  public spawnHebiLightning(center: THREE.Vector3, yaw: number, color: number, scale: number) {
    this.emitFx({ fx: 'hebi_lightning', x: center.x, y: center.y, z: center.z, yaw, color, scale });
    const group = new THREE.Group();
    group.position.copy(center);
    group.rotation.y = yaw;
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const [side, rise] of [[-1, 0.82], [1, 0.48], [0.6, -0.67]]) {
      const direction = new THREE.Vector3(side, rise, -0.32).normalize();
      group.add(new THREE.Mesh(createZigzagBoltGeometry(direction, scale, 0.065), material));
    }
    this.scene.add(group);
    this.items.push({ mesh: group, age: 0, maxAge: 0.24, update: (_dt, t) => {
      material.opacity = 1 - t;
      group.scale.setScalar(0.82 + t * 0.45);
    } });
  }

  public spawnHebiEiso(origin: THREE.Vector3, yaw: number, reach: number) {
    sound.hebiUltimateCue('eiso');
    this.emitFx({ fx: 'hebi_eiso', x: origin.x, y: origin.y, z: origin.z, yaw, scale: reach });
    const mesh = new THREE.Group();
    mesh.position.copy(origin);
    mesh.rotation.y = yaw;
    const core = new THREE.MeshBasicMaterial({ color: 0xe2f8ff, transparent: true });
    const fringe = new THREE.MeshBasicMaterial({
      color: 0x66b8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.105, reach, 5), core);
    const sheath = new THREE.Mesh(new THREE.ConeGeometry(0.26, reach, 6), fringe);
    for (const part of [blade, sheath]) {
      part.rotation.x = Math.PI / 2;
      part.position.z = reach / 2;
      mesh.add(part);
    }
    this.scene.add(mesh);
    this.items.push({ mesh, age: 0, maxAge: 0.22, update: (_dt, t) => {
      mesh.scale.z = 0.42 + 0.58 * THREE.MathUtils.smoothstep(t, 0, 0.32);
      core.opacity = 1 - t;
      fringe.opacity = (1 - t) * 0.68;
    } });
  }

  public spawnMandaEmerge(center: THREE.Vector3, yaw: number, radius: number) {
    sound.hebiUltimateCue('manda');
    this.emitFx({ fx: 'hebi_manda', x: center.x, y: center.y, z: center.z, yaw, scale: radius });
    const mesh = new THREE.Group();
    mesh.position.copy(center);
    mesh.rotation.y = yaw;
    const skin = new THREE.MeshPhongMaterial({ color: 0x604285, flatShading: true });
    const bands = new THREE.MeshBasicMaterial({ color: 0x2c2044 });
    const eye = new THREE.MeshBasicMaterial({ color: 0xffbd56 });
    const fang = new THREE.MeshBasicMaterial({ color: 0xfff0df });
    const neck = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -4.2, -1.8), new THREE.Vector3(0, -0.4, -1.9),
      new THREE.Vector3(0, 2.55, -1.25), new THREE.Vector3(0, 3.4, 0.15),
    ]);
    mesh.add(new THREE.Mesh(new THREE.TubeGeometry(neck, 16, 0.88, 9, false), skin));
    const strip = new THREE.TorusGeometry(0.87, 0.075, 6, 12);
    for (const fraction of [0.37, 0.49, 0.62, 0.74]) {
      const segment = new THREE.Mesh(strip, bands);
      segment.position.copy(neck.getPointAt(fraction));
      segment.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), neck.getTangentAt(fraction));
      mesh.add(segment);
    }
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(1.02, 1), skin);
    head.scale.set(1.12, 0.65, 1.65);
    head.position.set(0, 3.53, 0.52);
    const jaw = new THREE.Group();
    jaw.position.set(0, 3.17, -0.14);
    const bite = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.39, 2.0), skin);
    bite.position.z = 0.93;
    jaw.add(bite);
    const fangGeo = new THREE.ConeGeometry(0.15, 0.57, 5);
    for (const side of [-1, 1]) {
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.136, 8, 6), eye);
      iris.position.set(side * 0.77, 3.73, 1.31);
      mesh.add(iris);
      const tooth = new THREE.Mesh(fangGeo, fang);
      tooth.position.set(side * 0.57, 0.28, 1.62);
      jaw.add(tooth);
    }
    mesh.add(head, jaw);
    this.scene.add(mesh);
    mesh.scale.setScalar(radius / 3.1);
    mesh.position.y -= 4.5;
    this.items.push({ mesh, age: 0, maxAge: 0.68, update: (_dt, t) => {
      const rise = THREE.MathUtils.smoothstep(t, 0, 0.25);
      const retreat = THREE.MathUtils.smoothstep(t, 0.47, 1);
      mesh.position.y = center.y - 4.5 + 5.2 * rise - 5.3 * retreat;
      jaw.rotation.x = 0.67 * (1 - THREE.MathUtils.smoothstep(t, 0.14, 0.34));
    } });
  }

  public clearKirinStorm() {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const { mesh } = this.items[i];
      if (mesh.name !== 'hebi-kirin-storm') continue;
      this.scene.remove(mesh);
      disposeObject3D(mesh);
      this.items.splice(i, 1);
    }
  }

  public spawnKirinStorm(caster: THREE.Vector3, target: THREE.Vector3, duration: number, prepared: boolean, elapsed = 0) {
    this.emitFx({ fx: 'kirin_storm', x: caster.x, y: caster.y, z: caster.z,
      tx: target.x, ty: target.y, tz: target.z, duration, pattern: prepared ? 1 : 0 });
    const scene = new THREE.Group();
    scene.name = 'hebi-kirin-storm';
    const cloud = new THREE.Group();
    cloud.position.copy(target).add(new THREE.Vector3(0, 13, 0));
    const cloudMaterial = new THREE.MeshBasicMaterial({ color: 0x2c395f, transparent: true, opacity: 0, depthWrite: false });
    const cloudGeometry = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 10; i++) {
      const angle = i * Math.PI * 0.2;
      const puff = new THREE.Mesh(cloudGeometry, cloudMaterial);
      puff.position.set(Math.cos(angle) * (2.4 + i % 3), (i % 3) * 0.48, Math.sin(angle) * 3.4);
      puff.scale.set(3.2 + i % 3, 1.0 + (i % 2) * 0.72, 2.8 + i % 2);
      cloud.add(puff);
    }
    const fire = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1),
      new THREE.MeshBasicMaterial({ color: 0xff8b37, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const launch = caster.clone().add(new THREE.Vector3(0, 1.55, 0));
    const impact = target.clone();
    fire.position.copy(launch);
    const dragon = new THREE.Group();
    dragon.visible = false;
    const charge = new THREE.MeshBasicMaterial({
      color: 0x9edcff, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0xf3fcff });
    const dragonHead = new THREE.Mesh(new THREE.IcosahedronGeometry(0.88, 1), charge);
    dragonHead.scale.set(1.25, 1.42, 0.84);
    const spine = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.6, 0), new THREE.Vector3(-0.85, 2.35, 0.45),
      new THREE.Vector3(0.92, 4.1, -0.48), new THREE.Vector3(-0.58, 7.4, 0),
    ]);
    dragon.add(dragonHead, new THREE.Mesh(new THREE.TubeGeometry(spine, 14, 0.52, 6, false), charge));
    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.26, 5), charge);
      horn.position.set(side * 0.61, 0.88, 0.08);
      horn.rotation.z = side * -0.60;
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 5), eyeMaterial);
      iris.position.set(side * 0.61, -0.19, 0.55);
      dragon.add(horn, iris);
    }
    const lightning = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(-2.2, 1.1, 0.5),
      new THREE.Vector3(-2.2, 1.1, 0.5), new THREE.Vector3(-1.2, 1.9, 0),
      new THREE.Vector3(-1.2, 1.9, 0), new THREE.Vector3(-3.1, 3.1, -0.8),
      new THREE.Vector3(0.3, 2, 0), new THREE.Vector3(2.0, 2.75, -0.5),
      new THREE.Vector3(2.0, 2.75, -0.5), new THREE.Vector3(2.9, 4.1, 0.8),
    ]), new THREE.LineBasicMaterial({ color: 0xd6f7ff, transparent: true, blending: THREE.AdditiveBlending }));
    dragon.add(lightning);
    scene.add(cloud, fire, dragon);
    this.scene.add(scene);
    const thunderAt = 0.86;
    let thunderPlayed = elapsed >= duration * thunderAt;
    const update = (_dt: number, t: number) => {
      if (t >= thunderAt && !thunderPlayed) {
        thunderPlayed = true;
        sound.hebiUltimateCue('kirin');
      }
      const clouds = THREE.MathUtils.smoothstep(t, 0.11, 0.47);
      cloudMaterial.opacity = clouds * (0.82 - 0.20 * THREE.MathUtils.smoothstep(t, 0.9, 1));
      cloud.rotation.y = t * 0.88;
      fire.visible = t < 0.29;
      fire.position.copy(launch).lerp(cloud.position, THREE.MathUtils.smoothstep(t, 0.015, 0.28));
      fire.scale.setScalar(0.82 + 1.63 * t);
      dragon.visible = t >= 0.55;
      const fall = THREE.MathUtils.smoothstep(t, 0.67, 0.995);
      dragon.position.copy(impact);
      dragon.position.y += 1.2 + (1 - fall) * 12.4;
      dragon.rotation.y = t * 4.3;
      dragon.scale.setScalar(prepared ? 1.22 : 1);
      lightning.rotation.y = t * 25;
      lightning.material.opacity = 0.55 + Math.abs(Math.sin(t * 31)) * 0.43;
    };
    update(0, elapsed / duration);
    this.items.push({ mesh: scene, age: elapsed, maxAge: duration, update });
  }

  public spawnCursedCuts(pos: THREE.Vector3, yaw: number, width: number, pattern: number) {
    this.emitFx({ fx: 'cursed_cuts', x: pos.x, y: pos.y, z: pos.z, yaw, scale: width, pattern });
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = yaw;
    const angles = pattern === 0 ? [-0.37] : pattern === 1 ? [-0.64, 0.72] :
      [-0.3, 0.77, -1.06, 0.22, -0.57, 1.12, 0.44];
    const cuts = angles.map((angle, index) => {
      const blade = createCursedCut(width * (1 - index % 3 * 0.15));
      blade.rotation.z = angle;
      blade.position.set((index % 3) * width * 0.1 - (pattern === 2 ? width * 0.1 : 0),
        (index % 4) * 0.32, -(index % 3) * width * 0.13);
      blade.visible = false;
      group.add(blade);
      return blade;
    });
    this.scene.add(group);
    const duration = pattern === 2 ? 0.64 : 0.34;
    this.items.push({
      mesh: group, age: 0, maxAge: duration,
      update: (_dt, progress) => {
        cuts.forEach((cut, index) => {
          const time = progress * duration - index * (pattern === 2 ? 0.054 : 0.06);
          cut.visible = time >= 0 && time < 0.3;
          if (!cut.visible) return;
          cut.scale.x = Math.min(1.16, 0.45 + time * 12);
          cut.scale.y = 0.7 + time * 2;
          const fade = 1 - THREE.MathUtils.smoothstep(time, 0.065, 0.3);
          for (const layer of cut.children) {
            ((layer as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = fade;
          }
        });
      },
    });
  }

  public spawnMalevolentShrine(pos: THREE.Vector3, yaw: number, duration: number) {
    this.emitFx({ fx: 'shrine', x: pos.x, y: pos.y, z: pos.z, yaw, scale: duration });
    const shrine = createMalevolentShrine();
    shrine.position.copy(pos);
    shrine.rotation.y = yaw;
    shrine.scale.y = 0.06;
    this.scene.add(shrine);
    this.flashLight(pos, 0xf43f5e, 18, 18, 0.45);
    this.items.push({
      mesh: shrine, age: 0, maxAge: duration,
      update: (_dt, progress) => {
        const rise = THREE.MathUtils.smoothstep(progress, 0, 0.25);
        const sink = THREE.MathUtils.smoothstep(progress, 0.68, 1);
        shrine.scale.y = Math.max(0.05, rise * (1 - sink));
        shrine.position.y = pos.y - sink * 0.4;
      },
    });
  }

  /** Arena Boundary Wall Splat VFX: Tangent Energy Barrier Ripple + Shattered Fracture + Sparks! */
  public spawnWallSplat(pos: THREE.Vector3, yaw: number, color = 0xf97316) {
    this.emitFx({ fx: 'wallsplat', x: pos.x, y: pos.y, z: pos.z, yaw, color });
    this.flashLight(pos, color, 18, 24, 0.45);

    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = yaw;

    const glassTex = getShatteredGlassTexture();
    const crackMat = new THREE.MeshBasicMaterial({
      map: glassTex,
      color: 0xfed7aa,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const crackPlane = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), crackMat);

    const ringOuterMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringOuter = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.55, 28), ringOuterMat);

    const ringInnerMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringInner = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.85, 24), ringInnerMat);

    group.add(crackPlane, ringOuter, ringInner);
    this.scene.add(group);
    this.spawnHitSparks(pos, color, 18);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.48,
      update: (_dt, t) => {
        const expand = 0.65 + Math.sin(t * Math.PI * 0.65) * 1.65;
        ringOuter.scale.setScalar(expand * 1.45);
        ringInner.scale.setScalar(expand * 1.15);
        crackPlane.scale.setScalar(0.8 + t * 0.45);
        const fade = Math.max(0, 1 - t);
        crackMat.opacity = fade * 0.95;
        ringOuterMat.opacity = fade * 0.9;
        ringInnerMat.opacity = fade * 0.85;
      },
    });
  }

  /** B1. Authentic One Piece Gura-Gura no Mi Shattered Air Glass (Radial Glass Crack Planes + Flash + Flying Shards!) */
  public spawnQuakeCrack(pos: THREE.Vector3, scale = 3.6) {
    this.emitFx({ fx: 'quake', x: pos.x, y: pos.y, z: pos.z, scale });
    const thematic = getPowerProfile(this.powerSelection?.id, 'whitebeard') && resolvePowerAppearance(this.powerSelection);
    const color = thematic?.color ?? 0xe0f2fe;
    const detail = thematic?.detail ?? 0xffffff;
    this.flashLight(pos, thematic?.color ?? 0xbae6fd, 18, 28, 0.5);

    const group = new THREE.Group();
    group.position.copy(pos);

    const glassTex = getShatteredGlassTexture();
    const planeMat = new THREE.MeshBasicMaterial({
      map: glassTex,
      color,
      transparent: true,
      opacity: 1.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Two crossed shattered-glass air-fracture planes so cracks read sharply from EVERY 3D camera angle!
    const crackA = new THREE.Mesh(new THREE.PlaneGeometry(scale * 1.9, scale * 1.9), planeMat);
    const crackB = new THREE.Mesh(new THREE.PlaneGeometry(scale * 1.75, scale * 1.75), planeMat.clone());
    crackB.rotation.y = Math.PI * 0.48;
    crackB.rotation.z = 0.35;

    // Bright white refraction flash core
    const coreMat = createEnergyShaderMaterial(thematic?.color ?? 0x7dd3fc, detail, 1.85);
    const coreGeometry = thematic ? new THREE.IcosahedronGeometry(scale * 0.3, thematic.shape === 'ember' ? 1 : 0)
      : new THREE.SphereGeometry(scale * 0.3, 16, 16);
    const coreSphere = new THREE.Mesh(coreGeometry, coreMat);
    group.add(crackA, crackB, coreSphere);

    // 10 jagged flying air-glass shards bursting outward
    const shards: { mesh: THREE.Mesh; vel: THREE.Vector3 }[] = [];
    const shardMat = new THREE.MeshBasicMaterial({
      color: thematic?.detail ?? 0xe0f2fe,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 3), shardMat);
      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.3) * 2,
        (Math.random() - 0.5) * 2
      ).normalize();
      s.position.copy(dir.clone().multiplyScalar(scale * 0.25));
      s.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      group.add(s);
      shards.push({ mesh: s, vel: dir.multiplyScalar(5 + Math.random() * 7) });
    }

    this.scene.add(group);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.62,
      update: (dt, t) => {
        const pop = t < 0.18 ? 0.55 + (t / 0.18) * 0.7 : 1.25 + (t - 0.18) * 0.35;
        crackA.scale.setScalar(pop);
        crackB.scale.setScalar(pop * 0.92);
        const fade = t < 0.45 ? 1.0 : Math.max(0, 1 - (t - 0.45) / 0.55);
        planeMat.opacity = fade;
        (crackB.material as THREE.MeshBasicMaterial).opacity = fade * 0.85;
        coreMat.uniforms.uTime.value += dt;
        coreMat.uniforms.uOpacity.value = Math.max(0, 1 - t * 1.6);
        coreSphere.scale.setScalar(0.8 + t * 1.4);
        shardMat.opacity = fade * 0.9;
        for (const sh of shards) {
          sh.mesh.position.addScaledVector(sh.vel, dt);
          sh.mesh.rotation.x += dt * 6;
          sh.mesh.rotation.y += dt * 5;
        }
      },
    });
  }

  public spawnAfterimage(pos: THREE.Vector3, yaw: number, color: number) {
    if (this.particleScale < 0.5) return;
    this.emitFx({ fx: 'afterimage', x: pos.x, y: pos.y, z: pos.z, yaw, color });
    const mat = createEnergyShaderMaterial(color, 0xffffff, 1.3);
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.25, 4, 8), mat);
    mesh.position.copy(pos);
    mesh.position.y += 1.2;
    mesh.rotation.y = yaw;
    this.scene.add(mesh);

    this.items.push({
      mesh,
      age: 0,
      maxAge: 0.28,
      update: (dt, t) => {
        mat.uniforms.uTime.value += dt;
        mat.uniforms.uOpacity.value = (1 - t) * 0.65;
      },
    });
  }

  public spawnGroundDrills(center: THREE.Vector3, color: number, count = 6) {
    this.emitFx({ fx: 'drills', x: center.x, y: center.y, z: center.z, color, scale: count });
    this.spawnCraterDecal(center, 6.2, 4.0);
    this.flashLight(center, color, 14, 24, 0.7);

    const group = new THREE.Group();
    group.position.copy(center);
    const drills: THREE.Mesh[] = [];
    const mats: THREE.ShaderMaterial[] = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const dist = i === 0 ? 0 : 2.5 + Math.random() * 2.2;
      const mat = createSpiralDrillShaderMaterial();
      mats.push(mat);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.7, 4.5, 12), mat);
      cone.position.set(Math.cos(angle) * dist, -2.0, Math.sin(angle) * dist);
      cone.rotation.z = (Math.random() - 0.5) * 0.32;
      group.add(cone);
      drills.push(cone);
    }
    this.scene.add(group);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.95,
      update: (dt, t) => {
        mats.forEach((m) => (m.uniforms.uTime.value += dt));
        drills.forEach((d, idx) => {
          d.rotation.y += dt * 16;
          if (t < 0.25) {
            d.position.y = -2.0 + (t / 0.25) * 4.1;
          } else if (t > 0.7) {
            const fade = (t - 0.7) / 0.3;
            d.position.y = 2.1 - fade * 3.8;
            mats[idx].uniforms.uOpacity.value = 1 - fade;
          }
        });
      },
    });
  }

  /** B4. Simon's Colossal GIGA DRILL BREAK with Rotating Helical Emerald GLSL Shader + Galaxy Energy Rings! */
  public spawnGigaDrill(startPos: THREE.Vector3, targetPos: THREE.Vector3) {
    this.emitFx({ fx: 'gigadrill', x: startPos.x, y: startPos.y, z: startPos.z, tx: targetPos.x, ty: targetPos.y, tz: targetPos.z });
    this.flashLight(targetPos, 0x10b981, 24, 38, 1.3);
    this.spawnCraterDecal(targetPos, 9.5, 5.5);

    const group = new THREE.Group();
    group.position.copy(startPos);

    const drillMat = createSpiralDrillShaderMaterial();
    const drill = new THREE.Mesh(new THREE.ConeGeometry(3.8, 12.6, 20, 4, true), drillMat);
    drill.rotation.x = Math.PI / 2;

    const auraMat = createEnergyShaderMaterial(0x10b981, 0x6ee7b7, 1.9, THREE.DoubleSide);
    const outerCone = new THREE.Mesh(new THREE.ConeGeometry(4.4, 13.0, 16, 1, true), auraMat);
    outerCone.rotation.x = Math.PI / 2;

    // Glowing Spiral Galaxy Rings orbiting the Giga Drill!
    const rings: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xffffff : 0x34d399,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4.2 - i * 1.1, 0.14, 8, 32), rMat);
      ring.position.z = -3.8 + i * 3.2;
      group.add(ring);
      rings.push(ring);
    }

    group.add(drill, outerCone);
    group.lookAt(targetPos);
    this.scene.add(group);

    const origin = startPos.clone();
    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 1.65,
      update: (dt, t) => {
        drillMat.uniforms.uTime.value += dt;
        auraMat.uniforms.uTime.value += dt;
        drill.rotation.y += dt * 18;
        outerCone.rotation.y -= dt * 12;
        rings.forEach((r, idx) => (r.rotation.z += dt * (8 + idx * 4)));
        if (t < 0.45) {
          const s = 0.25 + (t / 0.45) * 1.05;
          group.scale.setScalar(s);
        } else {
          const dive = Math.min(1, (t - 0.45) / 0.4);
          group.position.lerpVectors(origin, targetPos, dive);
          if (t > 0.84) {
            const fade = (t - 0.84) / 0.16;
            drillMat.uniforms.uOpacity.value = (1 - fade) * 0.96;
            auraMat.uniforms.uOpacity.value = 1 - fade;
            rings.forEach((r) => ((r.material as THREE.MeshBasicMaterial).opacity = (1 - fade) * 0.9));
          }
        }
      },
    });
  }

  /** A2. Gojo's Unlimited Void Domain Expansion with Starry Cosmic + Event Horizon GLSL Shader! */
  public spawnUnlimitedVoid(center: THREE.Vector3, duration = 4.5) {
    this.emitFx({ fx: 'domain', x: center.x, y: center.y, z: center.z, scale: duration });
    if (this.domainDome) {
      this.scene.remove(this.domainDome);
      disposeObject3D(this.domainDome);
    }
    const domainMat = createCosmicDomainMaterial();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(48, 36, 26), domainMat);
    dome.position.copy(center);

    // Floating cosmic horizon rings inside the domain
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(22, 0.28, 10, 64),
      new THREE.MeshBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending })
    );
    ring1.rotation.x = Math.PI / 2.4;
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(28, 0.22, 10, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending })
    );
    ring2.rotation.x = Math.PI / 2.8;
    ring2.rotation.y = Math.PI / 4;
    dome.add(ring1, ring2);

    this.scene.add(dome);
    this.domainDome = dome;
    this.domainTimer = duration;
    this.flashLight(center, 0x6366f1, 18, 42, 1.4);
  }

  public spawnEarthquakeRocks(center: THREE.Vector3) {
    this.emitFx({ fx: 'rocks', x: center.x, y: center.y, z: center.z });
    this.spawnCraterDecal(center, 8.2, 5.0);
    this.flashLight(center, 0x7dd3fc, 16, 28, 0.75);

    const group = new THREE.Group();
    group.position.copy(center);

    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.88,
      metalness: 0.12,
    });
    const fissureMat = createEnergyShaderMaterial(0x7dd3fc, 0xffffff, 1.7, THREE.DoubleSide);
    const fissure = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 16), fissureMat);
    fissure.rotation.x = -Math.PI / 2;
    fissure.position.y = 0.09;
    group.add(fissure);

    const rocks: { mesh: THREE.Mesh; side: number; targetY: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const zOff = (Math.floor(i / 2) - 2) * 2.8;
      const size = 1.0 + Math.random() * 1.1;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), rockMat);
      rock.position.set(side * (1.2 + Math.random() * 1.0), -1.8, zOff);
      rock.rotation.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
      group.add(rock);
      rocks.push({ mesh: rock, side, targetY: 1.5 + Math.random() * 1.9 });
    }

    this.scene.add(group);
    this.spawnShockwave(center, 0x7dd3fc, 15, 0.7);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 1.15,
      update: (dt, t) => {
        fissureMat.uniforms.uTime.value += dt;
        if (t < 0.35) {
          const rise = t / 0.35;
          rocks.forEach((r) => {
            r.mesh.position.y = THREE.MathUtils.lerp(-1.8, r.targetY, rise);
            r.mesh.position.x += r.side * dt * 4.5;
            r.mesh.rotation.z -= r.side * dt * 2.5;
          });
        } else {
          const fade = Math.max(0, 1 - (t - 0.35) / 0.65);
          rocks.forEach((r) => {
            r.mesh.position.y -= dt * 3.5;
            r.mesh.scale.setScalar(Math.max(0.01, fade));
          });
          fissureMat.uniforms.uOpacity.value = fade;
        }
      },
    });
  }

  /** B2. Whitebeard's Twin Curling Ocean Tsunamis using ExtrudeGeometry C-Profile + Animated Water Shader! */
  public spawnTwinTsunamis(center: THREE.Vector3, arenaRadius = 32) {
    this.emitFx({ fx: 'tsunamis', x: center.x, y: center.y, z: center.z, scale: arenaRadius });
    this.flashLight(center, 0x0ea5e9, 20, 38, 1.6);

    const makeWave = (side: -1 | 1) => {
      const g = new THREE.Group();
      const waveMat = createWaterWaveShaderMaterial(9.5);
      const waveGeo = createCurvedWaveGeometry(24, 9.5, 5.2);
      const waveMesh = new THREE.Mesh(waveGeo, waveMat);
      // Orient curling crest inward toward center!
      if (side === 1) waveMesh.rotation.y = Math.PI;
      g.add(waveMesh);

      // Spray mist along base
      const sprayMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const spray = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, 24, 10), sprayMat);
      spray.rotation.z = Math.PI / 2;
      spray.position.set(0, 0.8, side * -2.2);
      g.add(spray);

      g.position.set(center.x, 0, center.z + side * (arenaRadius * 0.85));
      this.scene.add(g);
      return { group: g, waveMat, sprayMat, startZ: g.position.z };
    };

    const waveA = makeWave(-1);
    const waveB = makeWave(1);
    let crashed = false;

    this.items.push({
      mesh: waveA.group,
      age: 0,
      maxAge: 2.1,
      update: (dt, t) => {
        waveA.waveMat.uniforms.uTime.value += dt;
        waveB.waveMat.uniforms.uTime.value += dt;
        if (t < 0.55) {
          const rush = t / 0.55;
          const ease = rush * rush;
          waveA.group.position.z = THREE.MathUtils.lerp(waveA.startZ, center.z - 1.8, ease);
          waveB.group.position.z = THREE.MathUtils.lerp(waveB.startZ, center.z + 1.8, ease);
          const hScale = 0.75 + rush * 0.5;
          waveA.group.scale.y = hScale;
          waveB.group.scale.y = hScale;
        } else {
          if (!crashed) {
            crashed = true;
            this.spawnQuakeCrack(center.clone().add(new THREE.Vector3(0, 4.5, 0)), 7.2);
            this.spawnShockwave(center, 0x38bdf8, 24, 1.0);
            this.spawnShockwave(center, 0xe0f2fe, 16, 0.75);
            this.spawnHitSparks(center.clone().add(new THREE.Vector3(0, 4, 0)), 0xbae6fd, 32);
            this.spawnCraterDecal(center, 10, 5.0);
          }
          const fade = Math.max(0, 1 - (t - 0.55) / 0.45);
          waveA.waveMat.uniforms.uOpacity.value = fade * 0.9;
          waveB.waveMat.uniforms.uOpacity.value = fade * 0.9;
          waveA.sprayMat.opacity = fade * 0.75;
          waveB.sprayMat.opacity = fade * 0.75;
          waveA.group.scale.y = 1.25 + (1 - fade) * 0.55;
          waveB.group.scale.y = 1.25 + (1 - fade) * 0.55;
        }
      },
    });

    this.items.push({
      mesh: waveB.group,
      age: 0,
      maxAge: 2.1,
      update: () => {},
    });
  }

  public spawnCataclysmPillars(center: THREE.Vector3) {
    this.emitFx({ fx: 'pillars', x: center.x, y: center.y, z: center.z });
    this.flashLight(center, 0x38bdf8, 24, 36, 1.0);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const dist = 4 + (i % 2) * 5;
      const pos = new THREE.Vector3(
        center.x + Math.cos(angle) * dist,
        0,
        center.z + Math.sin(angle) * dist
      );
      const mat = createEnergyShaderMaterial(i % 2 === 0 ? 0x0ea5e9 : 0xbae6fd, 0xffffff, 1.7, THREE.DoubleSide);
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.3, 24, 14, 1, true), mat);
      pillar.position.set(pos.x, 12, pos.z);
      this.scene.add(pillar);

      this.items.push({
        mesh: pillar,
        age: 0,
        maxAge: 1.45,
        update: (dt, t) => {
          mat.uniforms.uTime.value += dt;
          pillar.rotation.y += dt * 4;
          const s = t < 0.2 ? t / 0.2 : 1 + t * 0.35;
          pillar.scale.set(s, 1, s);
          mat.uniforms.uOpacity.value = (1 - t) * 0.9;
        },
      });
    }
    this.spawnQuakeCrack(center.clone().add(new THREE.Vector3(0, 4, 0)), 7.5);
    this.spawnShockwave(center, 0xbae6fd, 22, 1.1);
  }

  public spawnConquerorHaki(center: THREE.Vector3, radius = 15) {
    this.emitFx({ fx: 'haki', x: center.x, y: center.y, z: center.z, scale: radius });
    this.flashLight(center, 0xef4444, 22, 32, 0.7);

    const group = new THREE.Group();
    group.position.copy(center);

    const domeMat = createEnergyShaderMaterial(0xdc2626, 0x1a0308, 1.85, THREE.DoubleSide);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.6, 22, 16), domeMat);
    dome.position.y = 1.5;
    group.add(dome);

    // 12 jagged Conqueror's Haki black-and-red lightning bolts!
    const bolts: THREE.Mesh[] = [];
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const dir = new THREE.Vector3(Math.cos(angle), 0.15 + (i % 3) * 0.18, Math.sin(angle)).normalize();
      const boltMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xef4444 : 0x050206,
        transparent: true,
        opacity: 0.98,
      });
      const bolt = new THREE.Mesh(createZigzagBoltGeometry(dir, radius * 0.85, 0.12), boltMat);
      bolt.position.y = 1.6;
      group.add(bolt);
      bolts.push(bolt);
    }

    this.scene.add(group);
    this.spawnShockwave(center, 0xef4444, radius, 0.65);
    this.spawnShockwave(center, 0xf59e0b, radius * 0.72, 0.5);
    this.spawnHitSparks(center.clone().add(new THREE.Vector3(0, 2, 0)), 0xef4444, 26);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.72,
      update: (dt, t) => {
        domeMat.uniforms.uTime.value += dt;
        const s = 1 + t * (radius * 0.5);
        dome.scale.setScalar(s);
        domeMat.uniforms.uOpacity.value = (1 - t) * 0.85;
        bolts.forEach((b) => {
          b.scale.setScalar(0.5 + t * 0.85);
          (b.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t * 1.1);
        });
      },
    });
  }

  public spawnStunHalo(targetPos: THREE.Vector3, duration = 1.3) {
    this.emitFx({ fx: 'stun', x: targetPos.x, y: targetPos.y, z: targetPos.z, scale: duration });
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.09, 8, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(targetPos.x, targetPos.y + 3.4, targetPos.z);
    this.scene.add(ring);

    this.items.push({
      mesh: ring,
      age: 0,
      maxAge: duration,
      update: (dt, t) => {
        ring.rotation.z += dt * 9;
        (ring.material as THREE.MeshBasicMaterial).opacity = t > 0.75 ? (1 - t) * 4 : 0.95;
      },
    });
  }

  /** B3. Gojo's KOKUSEN (Black Flash) with True Jagged Zigzag Lightning Bolts + Crimson Glow + Black Void Core! */
  public spawnBlackFlashRays(pos: THREE.Vector3, intensity = 1, includeAccent = true) {
    this.emitFx({ fx: 'blackflash', x: pos.x, y: pos.y, z: pos.z, scale: intensity });
    this.flashLight(pos, 0xef4444, 26 * intensity, 32, 0.38 * intensity);

    const group = new THREE.Group();
    group.position.copy(pos);

    group.scale.setScalar(intensity);

    // Pitch-black cursed distortion core + blazing crimson Fresnel ring
    const blackCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x020205, transparent: true, opacity: 0.96 })
    );
    const crimsonHaloMat = createEnergyShaderMaterial(0xef4444, 0xffffff, 2.2);
    const crimsonHalo = new THREE.Mesh(new THREE.SphereGeometry(1.45, 16, 16), crimsonHaloMat);
    group.add(blackCore, crimsonHalo);

    // 10 Jagged Zigzag Lightning Bolts (black inner core + crimson HDR outer sheath!)
    const boltPairs: { inner: THREE.Mesh; outer: THREE.Mesh }[] = [];
    for (let i = 0; i < Math.ceil(9 * intensity); i++) {
      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.15) * 1.6,
        (Math.random() - 0.5) * 2
      ).normalize();
      const len = 4.5 + Math.random() * 4.5;
      const innerGeo = createZigzagBoltGeometry(dir, len, 0.075);
      const outerGeo = createZigzagBoltGeometry(dir, len, 0.14);
      const inner = new THREE.Mesh(
        innerGeo,
        new THREE.MeshBasicMaterial({ color: 0x030308, transparent: true, opacity: 1.0 })
      );
      const outer = new THREE.Mesh(
        outerGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff2244,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
        })
      );
      group.add(outer, inner);
      boltPairs.push({ inner, outer });
    }

    this.scene.add(group);
    if (includeAccent) {
      this.spawnShockwave(pos, 0xef4444, 8 * intensity, 0.33);
      this.spawnHitSparks(pos, 0xef4444, Math.round(22 * intensity));
    }

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.48,
      update: (dt, t) => {
        crimsonHaloMat.uniforms.uTime.value += dt;
        const pop = 0.65 + Math.sin(t * Math.PI * 0.75) * 0.7;
        blackCore.scale.setScalar(pop);
        crimsonHalo.scale.setScalar(pop * 1.15);
        const fade = Math.max(0, 1 - t * 1.15);
        (blackCore.material as THREE.MeshBasicMaterial).opacity = fade;
        crimsonHaloMat.uniforms.uOpacity.value = fade;
        boltPairs.forEach(({ inner, outer }) => {
          inner.scale.setScalar(0.6 + t * 0.9);
          outer.scale.setScalar(0.6 + t * 0.9);
          (inner.material as THREE.MeshBasicMaterial).opacity = fade;
          (outer.material as THREE.MeshBasicMaterial).opacity = fade * 0.92;
        });
      },
    });
  }

  public spawnPurpleErasureTrail(start: THREE.Vector3, dir: THREE.Vector3, length = 55, duration = 0.85) {
    this.emitFx({ fx: 'laser', x: start.x, y: start.y, z: start.z, tx: dir.x, ty: dir.y, tz: dir.z, scale: length });
    this.flashLight(start.clone().addScaledVector(dir, 8), 0xa855f7, 24, 38, 0.8);

    const group = new THREE.Group();
    const mid = start.clone().addScaledVector(dir, length * 0.5);
    group.position.copy(mid);
    group.lookAt(start.clone().addScaledVector(dir, length));

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
    });
    const outerMat = createEnergyShaderMaterial(0xa855f7, 0xd8b4fe, 2.0, THREE.DoubleSide);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, length, 12), coreMat);
    core.rotation.x = Math.PI / 2;
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, length, 16, 1, true), outerMat);
    outer.rotation.x = Math.PI / 2;
    group.add(core, outer);
    this.scene.add(group);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: duration,
      update: (dt, t) => {
        outerMat.uniforms.uTime.value += dt;
        const s = 1 + t * 0.65;
        outer.scale.set(s, 1, s);
        coreMat.opacity = Math.max(0, 1 - t * 1.15);
        outerMat.uniforms.uOpacity.value = Math.max(0, 1 - t);
      },
    });
  }

  /** A1. Unlimited Hollow Purple Explosion with Live Fresnel+FBM Plasma Shader + Ground Crater + Violet PointLight! */
  public spawnHollowPurpleExplosion(pos: THREE.Vector3) {
    this.emitFx({ fx: 'purple', x: pos.x, y: pos.y, z: pos.z });
    this.flashLight(pos, 0xa855f7, 28, 42, 0.95);
    this.spawnCraterDecal(pos, 10.5, 6.0);

    const group = new THREE.Group();
    group.position.copy(pos);

    const coreMat = createEnergyShaderMaterial(0xc084fc, 0xffffff, 2.2);
    const core = new THREE.Mesh(new THREE.SphereGeometry(2.4, 24, 24), coreMat);

    const outerMat = createEnergyShaderMaterial(0x7e22ce, 0xe879f9, 1.9, THREE.DoubleSide);
    const outer = new THREE.Mesh(new THREE.SphereGeometry(3.8, 28, 24), outerMat);

    // Converging Blue & Red distortion rings
    const ringBlue = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.16, 8, 36),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending })
    );
    ringBlue.rotation.x = Math.PI * 0.35;
    const ringRed = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.16, 8, 36),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending })
    );
    ringRed.rotation.x = -Math.PI * 0.35;
    ringRed.rotation.y = Math.PI * 0.4;

    group.add(core, outer, ringBlue, ringRed);
    this.scene.add(group);

    this.spawnShockwave(pos, 0xa855f7, 26, 0.95);
    this.spawnShockwave(pos, 0x38bdf8, 18, 0.7);
    this.spawnShockwave(pos, 0xf43f5e, 14, 0.55);
    this.spawnHitSparks(pos, 0xa855f7, 32);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.95,
      update: (dt, t) => {
        coreMat.uniforms.uTime.value += dt * 1.4;
        outerMat.uniforms.uTime.value += dt * 1.2;
        const s = 0.65 + Math.sin(t * Math.PI * 0.68) * 3.1;
        group.scale.setScalar(s);
        ringBlue.rotation.z += dt * 7;
        ringRed.rotation.z -= dt * 7;
        const fade = Math.max(0, 1 - t * 1.05);
        coreMat.uniforms.uOpacity.value = fade;
        outerMat.uniforms.uOpacity.value = fade * 0.92;
        (ringBlue.material as THREE.MeshBasicMaterial).opacity = fade * 0.9;
        (ringRed.material as THREE.MeshBasicMaterial).opacity = fade * 0.9;
      },
    });
  }

  public spawnProjectile(opts: {
    ownerId: number;
    position: THREE.Vector3;
    velocity: THREE.Vector3;
    radius: number;
    damage: number;
    knockback: number;
    pullStrength?: number;
    maxAge: number;
    color: number;
    piercing?: boolean;
    kind: Projectile['kind'];
    tag?: Projectile['tag'];
    assist?: Projectile['assist'];
    impact?: Projectile['impact'];
    blast?: Projectile['blast'];
    controlTime?: number;
    power?: PowerVisualSelection;
  }) {
    const profile = getPowerProfile(opts.power?.id);
    const power = profile ? opts.power : undefined;
    const powerCue = profile?.fighterId === 'gojo' || profile?.fighterId === 'itadori';
    const appearance = profile?.fighterId === 'whitebeard' && (opts.kind === 'orb' || opts.kind === 'quake')
      ? resolvePowerAppearance(power) : undefined;
    let mesh: THREE.Object3D;
    if (opts.kind === 'hebi_shuriken' || opts.kind === 'hebi_dragon') {
      mesh = createHebiProjectile(opts.kind, opts.radius, opts.color);
      mesh.lookAt(opts.velocity);
    } else if (opts.kind === 'wave') {
      // B2. Real 3D C-profile curling mini-tsunami with animated water shader!
      const g = new THREE.Group();
      const wMat = createWaterWaveShaderMaterial(opts.radius * 2.3);
      const waveMesh = new THREE.Mesh(
        createCurvedWaveGeometry(opts.radius * 2.5, opts.radius * 2.3, opts.radius * 1.4),
        wMat
      );
      g.userData.shaderMat = wMat;
      g.add(waveMesh);
      g.lookAt(opts.position.clone().add(opts.velocity));
      mesh = g;
    } else if (opts.kind === 'drill') {
      const g = new THREE.Group();
      const sMat = createSpiralDrillShaderMaterial();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(opts.radius * 0.72, opts.radius * 2.5, 12), sMat);
      cone.rotation.x = Math.PI / 2;
      g.userData.shaderMat = sMat;
      g.add(cone);
      g.lookAt(opts.position.clone().add(opts.velocity));
      mesh = g;
    } else if (opts.kind === 'arrow' || opts.kind === 'cursed_slash') {
      mesh = opts.kind === 'arrow' ? createFlameArrow(opts.radius, opts.color) : createCursedCut(opts.radius * 3.2, opts.color);
      mesh.lookAt(opts.velocity);
      if (opts.kind === 'cursed_slash') mesh.rotateZ(-0.45);
    } else if (opts.kind === 'slash') {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(opts.radius * 1.1, 0.2, 6, 18, Math.PI * 0.9),
        new THREE.MeshBasicMaterial({ color: opts.color, blending: THREE.AdditiveBlending })
      );
      arc.lookAt(opts.velocity);
      mesh = arc;
    } else if (opts.kind === 'beam') {
      // Live GLSL plasma Hollow Purple projectile!
      const g = new THREE.Group();
      const pMat = createEnergyShaderMaterial(opts.color, 0xffffff, 2.0);
      const core = new THREE.Mesh(new THREE.SphereGeometry(opts.radius * 0.75, 18, 18), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const outer = new THREE.Mesh(new THREE.SphereGeometry(opts.radius * 1.35, 22, 22), pMat);
      g.userData.shaderMat = pMat;
      g.add(core, outer);
      mesh = g;
    } else {
      // Live GLSL Fresnel+FBM Energy Orb (Blue, Red, Quake Orb!)
      const g = new THREE.Group();
      const pMat = createEnergyShaderMaterial(appearance?.color ?? opts.color, appearance?.detail ?? 0xffffff, 1.85);
      const core = new THREE.Mesh(
        appearance ? new THREE.IcosahedronGeometry(opts.radius * 0.5, 0) : new THREE.SphereGeometry(opts.radius * 0.5, 14, 14),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      const outerShape = appearance && appearance.shape !== 'ember' ? new THREE.IcosahedronGeometry(opts.radius * 1.15, 1)
        : new THREE.SphereGeometry(opts.radius * 1.15, 20, 20);
      const outer = new THREE.Mesh(outerShape, pMat);
      g.userData.shaderMat = pMat;
      g.add(core, outer);
      mesh = g;
    }

    if (power) {
      const motif = createPowerMotif(power, opts.radius, powerCue ? opts.color : undefined);
      if (motif) mesh.add(motif.root);
    }
    mesh.position.copy(opts.position);
    this.scene.add(mesh);
    if (opts.kind !== 'hebi_shuriken') this.flashLight(opts.position, opts.color, 12, 20, 0.35);

    this.projectiles.push({
      mesh,
      ownerId: opts.ownerId,
      assist: opts.assist,
      impact: opts.impact,
      blast: opts.blast,
      position: opts.position.clone(),
      previousPosition: opts.position.clone(),
      velocity: opts.velocity.clone(),
      radius: opts.radius,
      damage: opts.damage,
      knockback: opts.knockback,
      pullStrength: opts.pullStrength ?? 0,
      age: 0,
      maxAge: opts.maxAge,
      color: opts.color,
      piercing: opts.piercing ?? false,
      hitOnce: false,
      kind: opts.kind,
      tag: opts.tag,
      controlTime: opts.controlTime,
      tickCooldown: 0,
      trailAccum: 0,
      power, powerCue,
    });
  }

  private spawnTrailDot(pos: THREE.Vector3, radius: number, color: number) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.55, 8, 8), mat);
    m.position.copy(pos);
    this.scene.add(m);
    this.items.push({
      mesh: m,
      age: 0,
      maxAge: 0.22,
      update: (_dt, t) => {
        m.scale.setScalar(Math.max(0.05, 1 - t));
        mat.opacity = (1 - t) * 0.65;
      },
    });
  }

  public removeProjectilesByTag(ownerId: number, tag: Projectile['tag']) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].ownerId === ownerId && this.projectiles[i].tag === tag) {
        this.removeProjectile(i);
      }
    }
  }

  public removeProjectile(index: number) {
    const p = this.projectiles[index];
    if (!p) return;
    this.scene.remove(p.mesh);
    disposeObject3D(p.mesh);
    this.projectiles.splice(index, 1);
  }

  public clearProjectiles() {
    for (const projectile of this.projectiles) {
      this.scene.remove(projectile.mesh);
      disposeObject3D(projectile.mesh);
    }
    this.projectiles.length = 0;
  }

  public update(dt: number) {
    this.updateEffects(dt);
    this.updateProjectiles(dt);
    this.expireProjectiles();
  }

  public updateEffects(dt: number) {
    // Update pooled PointLights decay
    for (const slot of this.lightPool) {
      if (slot.age < slot.maxAge) {
        slot.age += dt;
        const t = Math.min(1, slot.age / slot.maxAge);
        slot.light.intensity = slot.peakIntensity * (1 - t) * (1 - t);
      } else if (slot.light.intensity > 0) {
        slot.light.intensity = 0;
      }
    }

    const MAX_VFX_ITEMS = 96;
    while (this.items.length > MAX_VFX_ITEMS) {
      const oldest = this.items.shift();
      if (!oldest) break;
      this.scene.remove(oldest.mesh);
      if (oldest.release) oldest.release();
      else disposeObject3D(oldest.mesh);
    }

    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      item.age += dt;
      const t = Math.min(1, item.age / item.maxAge);
      item.update(dt, t);
      if (item.age >= item.maxAge) {
        this.scene.remove(item.mesh);
        if (item.release) item.release();
        else disposeObject3D(item.mesh);
        this.items.splice(i, 1);
      }
    }

    if (this.domainDome) {
      this.domainTimer -= dt;
      const material = this.domainDome.material as THREE.ShaderMaterial;
      if (material.uniforms?.uTime) material.uniforms.uTime.value += dt;
      if (this.domainTimer <= 0) {
        this.scene.remove(this.domainDome);
        disposeObject3D(this.domainDome);
        this.domainDome = null;
      }
    }
  }

  public updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.previousPosition.copy(p.position);
      const travelTime = Math.min(dt, Math.max(0, p.maxAge - p.age));
      p.age += travelTime;
      if (p.tickCooldown && p.tickCooldown > 0) {
        p.tickCooldown = Math.max(0, p.tickCooldown - dt);
      }

      const sMat = p.mesh.userData?.shaderMat as THREE.ShaderMaterial | undefined;
      if (sMat?.uniforms?.uTime) {
        sMat.uniforms.uTime.value += dt;
      }

      // Gojo Blue: locks stationary in mid-air after controlTime (1.5s) for 4s!
      if (p.tag === 'gojo_blue' && p.controlTime !== undefined && p.age >= p.controlTime) {
        p.velocity.set(0, 0, 0);
        const pulse = 1.05 + Math.sin(p.age * 14) * 0.14;
        p.mesh.scale.setScalar(pulse);
      } else {
        p.position.addScaledVector(p.velocity, travelTime);
        // D. Energy ribbon trail behind moving projectiles!
        p.trailAccum = (p.trailAccum ?? 0) + dt;
        if (p.kind !== 'wave' && p.kind !== 'cursed_slash' && p.trailAccum >= 0.045) {
          p.trailAccum = 0;
          const trailColor = !p.powerCue ? resolvePowerAppearance(p.power)?.color : undefined;
          this.spawnTrailDot(p.position, p.radius, trailColor ?? p.color);
        }
      }

      p.mesh.position.copy(p.position);
      if (p.kind === 'drill') {
        p.mesh.rotation.z += dt * 18;
      } else if (p.kind !== 'wave' && p.kind !== 'arrow' && p.kind !== 'cursed_slash') {
        p.mesh.rotation.y += dt * 6;
      }
    }

  }

  public expireProjectiles() {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].age >= this.projectiles[i].maxAge - 1e-8) this.removeProjectile(i);
    }
  }
}

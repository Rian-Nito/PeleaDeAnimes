import * as THREE from 'three';
import { sound } from '../../engine/audio';
import type { CombatCallbacks, Fighter } from '../../combat/fighter';
import type { ComboRoute, SkillDef } from '../../types';
import type { VfxManager } from '../../rendering/vfx';
import { segmentHitboxIntersectsFighter, sweptHitboxIntersectsFighter, sweptSphereContact } from '../../combat/hitboxes';
import { gyroTuning as t } from './config';
import { createSpinRibbon } from './spinRibbon';
import { createBallAwakening, createBallSurface, getSteelBallStyle } from './steelBallVisual';
import { readTint } from '../../cosmetics/paletteChannels';
import { getRigPower } from '../models';
import { createPowerMotif } from '../../cosmetics/powerVisual';
import { disposeObject3D } from '../../rendering/vfxShaders';

type Phase = 'guided' | 'falling' | 'rolling' | 'setup' | 'recall' | 'ricochet' | 'return' | 'golden' | 'lesson' | 'breaker';
interface Ball {
  id: number;
  phase: Phase;
  mesh: THREE.Group;
  awakenedOrnament?: THREE.Mesh;
  powerMotif?: THREE.Group;
  powerKey?: string;
  velocity: THREE.Vector3;
  remaining: number;
  phaseAge: number;
  contact: number;
  damage: number;
  hit: boolean;
  startsCooldown: boolean;
  hooking?: boolean;
  goldenSetup?: boolean;
}
export interface GyroSnapshot {
  stock: number;
  mounted: boolean;
  balls: { id: number; phase: Phase; position: [number, number, number]; velocity: [number, number, number]; warning: boolean; goldenSetup?: boolean }[];
}

const radius = 0.33;
const isGroundSpin = (phase: Phase) => phase === 'setup' || phase === 'rolling';
const isGoldenSpin = (phase: Phase) => phase === 'golden' || phase === 'breaker';
const isTransient = (phase: Phase) => isGoldenSpin(phase) || phase === 'lesson';
const normal = 0x56d69a;
const golden = 0xffc04e;
const recallColor = 0x9cf1ff;
const recallRadius = t.groundSpinRadius * t.recallRadiusMultiplier;
const recallRise = t.groundSpinRise * t.recallRiseMultiplier;

export class SteelBalls {
  private readonly group = new THREE.Group();
  private readonly sphere: THREE.BufferGeometry;
  private readonly cosmeticAwakening?: THREE.BufferGeometry;
  private readonly cosmeticColor: number;
  private readonly cosmeticAccent: number;
  private readonly armillaryLight = new THREE.MeshStandardMaterial({
    color: 0xe1ba67, emissive: 0xe1ba67, emissiveIntensity: .62, metalness: .35, roughness: .44,
  });
  private readonly breakerBody = new THREE.ConeGeometry(0.44, 0.85, 7);
  private readonly spinRibbon = createSpinRibbon(t.groundSpinRadius, t.groundSpinRise, 1.6, 0.10);
  private readonly recallRibbon = createSpinRibbon(recallRadius, recallRise, 1.9, 0.16);
  private readonly spinMaterials = [normal, golden, recallColor].map(color => new THREE.MeshBasicMaterial({
    color, side: THREE.DoubleSide, transparent: true, opacity: color === recallColor ? 0.78 : 0.55, depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  private readonly ring = new THREE.TorusGeometry(radius * 1.05, 0.047, 6, 18);
  private readonly material = new THREE.MeshStandardMaterial({ color: 0x556563, metalness: 0.55, roughness: 0.4 });
  private readonly glow = new THREE.MeshBasicMaterial({ color: normal });
  private readonly gold = new THREE.MeshBasicMaterial({ color: golden });
  private groundedSpinHits = 0;
  private groundedSpinTime = 0;
  private readonly recallGlow = new THREE.MeshBasicMaterial({ color: recallColor });
  private readonly neutralGlow = new THREE.MeshBasicMaterial({ color: 0xaab6ad });
  private readonly balls: Ball[] = [];
  private sequence = 0;
  private contactLock = 0;
  private botGuideTime = 0;
  private inventory: number;
  get stock() { return this.inventory; }
  mounted = false;
  held = false;
  readonly aim = new THREE.Vector3();

  constructor(private readonly owner: Fighter, scene: THREE.Scene, private readonly assistOwner?: Fighter) {
    const ballStyle = getSteelBallStyle(owner.rig.mountedMeshIds?.steelBall);
    this.sphere = ballStyle ? createBallSurface(ballStyle.pattern, radius) : new THREE.IcosahedronGeometry(radius, 1);
    if (ballStyle) this.cosmeticAwakening = createBallAwakening(ballStyle.pattern, radius);
    this.cosmeticColor = ballStyle?.color ?? 0x556563;
    this.cosmeticAccent = ballStyle?.details ?? 0xe1ba67;
    const coreColor = readTint(owner.rig.paletteChannels ?? {}, 'equipment.primary')?.color;
    this.material.color.setHex(coreColor ?? this.cosmeticColor);
    this.inventory = assistOwner ? 0 : t.inventory;
    scene.add(this.group);
  }

  get guiding() { return this.balls.some(ball => ball.phase === 'guided'); }
  get speed() { return (this.mounted ? t.mountedSpeed : 1); }

  hasIncomingShot(target: Fighter, horizon: number): boolean {
    return this.balls.some(ball => {
      const goldenShot = isGoldenSpin(ball.phase);
      const activeFlight = ball.phase === 'guided' || (ball.phase === 'falling' && ball.damage > 0);
      if (ball.hit || ball.contact > 0 || (!goldenShot && !activeFlight && ball.phase !== 'ricochet')) return false;
      if (!goldenShot && this.contactLock > horizon) return false;
      const time = goldenShot ? Math.min(horizon, (this.assistOwner
        ? this.owner.config.assistConfig.range : t.goldenRange) / t.goldenSpeed - ball.phaseAge)
        : ball.phase === 'ricochet' ? Math.min(horizon, t.ricochetDuration - ball.phaseAge) : horizon;
      if (time <= 0) return false;
      const start = ball.mesh.position;
      const end = start.clone().addScaledVector(ball.velocity, time);
      if (ball.phase === 'falling') end.y = Math.max(radius, end.y - 0.5 * t.gravity * time ** 2);
      const scale = ball.goldenSetup ? t.goldenSetupScale : this.owner.awakened ? t.awakenedRadius : 1;
      const radiusAtContact = (goldenShot ? this.owner.config.skills[3].hitbox.radius : t.radius) * scale;
      return sweptHitboxIntersectsFighter(start, end, radiusAtContact, target.position, target.hurtboxScale);
    });
  }

  private remove(ball: Ball) {
    const index = this.balls.indexOf(ball);
    if (index < 0) return;
    if (ball.startsCooldown) this.startGuidedCooldown(ball);
    this.group.remove(ball.mesh);
    if (ball.powerMotif) disposeObject3D(ball.powerMotif);
    this.balls.splice(index, 1);
  }

  reset() {
    for (const ball of [...this.balls]) this.remove(ball);
    this.inventory = this.assistOwner ? 0 : t.inventory;
    this.contactLock = 0;
    this.groundedSpinHits = 0;
    this.groundedSpinTime = 0;
    this.botGuideTime = 0;
    this.held = false;
    this.aim.set(0, 0, 0);
    this.setMounted(false);
  }

  dispose() {
    this.reset();
    this.group.removeFromParent();
    for (const resource of [this.sphere, this.breakerBody, this.ring, this.spinRibbon, this.recallRibbon, ...this.spinMaterials, this.material, this.glow, this.gold, this.recallGlow, this.neutralGlow]) resource.dispose();
    this.cosmeticAwakening?.dispose();
    this.armillaryLight.dispose();
  }

  private setMounted(mounted: boolean) {
    this.mounted = mounted;
    if (this.owner.rig.mount) this.owner.rig.mount.visible = mounted;
    if (this.owner.rig.riderPivot) this.owner.rig.riderPivot.position.y = mounted ? t.riderHeight : 0;
  }

  dismount() {
    if (!this.mounted) return;
    this.setMounted(false);
    this.owner.skillCooldowns[2] = this.owner.config.skills[2].cooldown * this.owner.cooldownMult;
  }

  canCast(slot: number) {
    if (this.assistOwner) return false;
    if (slot === 0) return this.stock > 0 && !this.balls.some(ball => ball.startsCooldown);
    if (slot === 1) return this.balls.some(ball => ball.phase === 'setup');
    return true;
  }

  updateBotInput(enemy: Fighter, dt: number, difficulty: string) {
    this.botGuideTime = this.guiding ? this.botGuideTime + dt : 0;
    const easy = difficulty === 'easy';
    this.held = this.botGuideTime < (easy ? 0.62 : 1.15);
    this.aim.copy(enemy.position).sub(this.owner.position);
    this.aim.x += Math.sin(this.botGuideTime * 4) * (easy ? 5 : 2);
    this.aim.y += 0.3;
    this.aim.normalize();
  }

  pickupTarget() {
    if (this.stock >= t.inventory) return undefined;
    return this.balls.find(ball => ball.phase === 'setup')?.mesh.position;
  }

  private forward() {
    return new THREE.Vector3(Math.sin(this.owner.yaw), 0, Math.cos(this.owner.yaw));
  }

  private muzzle() {
    const { root, rightForearm } = this.owner.rig;
    root.position.copy(this.owner.position);
    root.rotation.y = this.owner.yaw;

    return rightForearm.localToWorld(new THREE.Vector3(0, -0.34, 0)).addScaledVector(this.forward(), 0.3);
  }

  private spawn(phase: Phase, position: THREE.Vector3, velocity: THREE.Vector3, damage = 0, id = ++this.sequence) {
    if (!isTransient(phase)) {
      const persistent = this.balls.filter(ball => !isTransient(ball.phase));
      if (persistent.length >= t.fieldLimit) this.remove(persistent[0]);
    }
    const mesh = new THREE.Group();
    const spinCore = phase === 'breaker' ? new THREE.Mesh(this.breakerBody, this.gold) : new THREE.Mesh(this.sphere, this.material);
    const wind = new THREE.Group();
    wind.visible = false;
    for (let strand = 0; strand < 3; strand++) {
      const ribbon = new THREE.Mesh(this.spinRibbon, this.spinMaterials[0]);
      ribbon.rotation.y = strand * Math.PI * 2 / 3;
      wind.add(ribbon);
    }
    mesh.add(spinCore, new THREE.Mesh(this.ring, this.glow), wind);
    const awakenedOrnament = this.cosmeticAwakening && new THREE.Mesh(this.cosmeticAwakening, this.armillaryLight);
    if (awakenedOrnament) {
      awakenedOrnament.visible = false;
      spinCore.add(awakenedOrnament);
    }
    mesh.position.copy(position);
    this.group.add(mesh);
    const ball: Ball = { id, phase, mesh, awakenedOrnament, velocity, remaining: t.lifespan,
      phaseAge: 0, contact: 0, damage, hit: false, startsCooldown: false };
    this.balls.push(ball);
    return ball;
  }

  private transition(ball: Ball, phase: Phase) {
    ball.phase = phase;
    ball.phaseAge = 0;
    ball.hit = false;
  }

  private startGuidedCooldown(ball: Ball) {
    this.owner.skillCooldowns[0] = this.owner.config.skills[0].cooldown * this.owner.cooldownMult;
    ball.startsCooldown = false;
  }

  private settle(ball: Ball) {
    this.transition(ball, 'setup');
    ball.mesh.position.y = radius;
    ball.velocity.set(0, 0, 0);
    if (ball.startsCooldown) this.startGuidedCooldown(ball);
  }

  finish(route: ComboRoute) {
    if (!this.stock) return;
    this.inventory--;
    const velocity = this.forward().multiplyScalar(route === 'neutral' ? 14 : 9);
    velocity.y = route === 'up' ? 13 : route === 'down' ? -16 : 2;
    this.spawn('falling', this.muzzle(), velocity);
  }

  execute(skill: SkillDef, damage: number, awakened: boolean, vfx: VfxManager, mountHeading?: number) {
    switch (skill.id) {
      case 'guided_spin': {
        if (!this.canCast(0)) { this.owner.skillCooldowns[0] = 0; return true; }
        this.inventory--;
        const ball = this.spawn('guided', this.muzzle(), this.forward().multiplyScalar(t.guideSpeed), damage);
        ball.startsCooldown = true;
        sound.swing();
        this.owner.skillCooldowns[0] = 0;
        break;
      }
      case 'resonant_recall': {
        sound.select();
        if (!this.canCast(1)) this.owner.skillCooldowns[1] = 0;
        for (const ball of this.balls) {
          if (ball.phase !== 'setup') continue;
          this.transition(ball, 'recall');
          ball.contact = 0;
          ball.damage = damage;
          vfx.spawnShockwave(ball.mesh.position, recallColor, recallRadius, 0.24);
        }
        break;
      }
      case 'valkyrie_ride':
        if (this.mounted) this.dismount();
        else {
          this.setMounted(true);
          this.owner.yaw = mountHeading ?? this.owner.yaw;
          this.owner.invulnTimer = Math.max(this.owner.invulnTimer, t.mountInvulnerability);
          this.owner.skillCooldowns[2] = 0;
          vfx.spawnAfterimage(this.owner.position, this.owner.yaw, normal);
          sound.dash();
        }
        break;
      case 'golden_spin':
        this.launchGolden(damage, awakened);
        if (awakened) this.manifest(vfx);
        break;
      default:
        return false;
    }
    if (awakened && skill.id !== 'golden_spin' && skill.id !== 'valkyrie_ride') this.manifest(vfx);
    return true;
  }

  advanceMountRush(elapsed: number) {
    if (!this.mounted || elapsed < 0 || elapsed >= t.mountRushDuration) return;
    const speed = THREE.MathUtils.lerp(t.mountRushSpeed, t.mountRushEndSpeed, elapsed / t.mountRushDuration);
    this.owner.velocity.x = Math.sin(this.owner.yaw) * speed;
    this.owner.velocity.z = Math.cos(this.owner.yaw) * speed;
  }

  private manifest(vfx: VfxManager) {
    const at = this.muzzle();
    vfx.withPower(getRigPower(this.owner.rig), () => {
      vfx.spawnShockwave(at, golden, 4.2, 0.35);
      vfx.spawnAfterimage(this.owner.position, this.owner.yaw, golden);
    });
  }

  launchGolden(damage: number, awakened = false, target?: Fighter) {
    sound.swing(true, true);
    const origin = this.muzzle();
    const direction = target
      ? target.position.clone().add(new THREE.Vector3(0, 1.15 * target.hurtboxScale, 0)).sub(origin).normalize()
      : this.forward();
    if (!target && this.mounted) direction.y = -0.075;
    this.spawn(awakened ? 'breaker' : 'golden', origin, direction.multiplyScalar(t.goldenSpeed), damage);
  }

  lesson(damage: number) {
    sound.energyBeam();
    const direction = this.forward();
    direction.y = -0.12;
    this.spawn('lesson', this.muzzle(), direction.multiplyScalar(t.lessonSpeed), damage);
  }

  barrage(i: number, damage: number, target?: THREE.Vector3, vfx?: VfxManager) {
    const origin = this.muzzle();
    const spread = i - (t.barrageBalls - 1) / 2;
    const offset = spread * (target ? 0.10 : 0.14);
    const delta = target?.clone().sub(origin);
    const angle = (delta ? Math.atan2(delta.x, delta.z) : this.owner.yaw) + offset;
    const speed = target ? t.goldenBarrageSpeed : 10 + i;
    const flight = delta ? THREE.MathUtils.clamp(Math.hypot(delta.x, delta.z) / speed + spread * 0.035, 0.42, 1.05) : 0;
    const lift = delta ? t.gravity * flight / 2 - (origin.y - radius) / flight : 3 + i % 3;
    const velocity = new THREE.Vector3(Math.sin(angle) * speed, lift, Math.cos(angle) * speed);
    const ball = this.spawn('falling', origin, velocity, damage);
    if (target) {
      ball.goldenSetup = true;
      vfx?.spawnHitSparks(origin, golden, 8);
    }
  }

  private steer(ball: Ball, direction: THREE.Vector3, speed: number, response: number, dt: number) {
    if (direction.lengthSq() < 0.001) return;
    ball.velocity.lerp(direction.normalize().multiplyScalar(speed), 1 - Math.exp(-response * dt));
  }

  private guideHook(ball: Ball, target: THREE.Vector3, speed: number, dt: number) {
    const direction = target.clone().sub(ball.mesh.position);
    if (direction.lengthSq() < 0.001 || ball.velocity.lengthSq() < 0.001) return;
    const heading = ball.velocity.clone().normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(heading, direction.normalize());
    const step = new THREE.Quaternion().rotateTowards(turn, t.guideHookTurn * dt);
    ball.velocity.copy(heading.applyQuaternion(step)).multiplyScalar(t.guideHookSpeed * speed);
  }

  update(dt: number, enemy: Fighter, vfx: VfxManager, cb: CombatCallbacks, enemyAssist?: Fighter) {
    if (this.owner.hp <= 0) { if (this.balls.length || this.mounted) this.reset(); return; }
    if (this.mounted && (this.owner.state === 'knockdown' || this.owner.state === 'captured' ||
      (this.owner.state === 'hitstun' && this.owner.velocity.length() >= t.dismountImpulse))) this.dismount();
    this.contactLock = Math.max(0, this.contactLock - dt);
    this.groundedSpinTime = Math.max(0, this.groundedSpinTime - dt);
    if (this.groundedSpinTime <= 0 || enemy.state !== 'knockdown' || !enemy.onGround || enemy.invulnTimer > 0) {
      this.groundedSpinHits = 0;
    }
    const awakened = this.owner.awakened;
    const speed = awakened ? t.awakenedSpeed : 1;
    for (const ball of [...this.balls]) {
      if (ball.mesh.parent !== this.group) continue;
      const p = ball.mesh.position;
      const before = p.clone();
      ball.phaseAge += dt;
      ball.contact = Math.max(0, ball.contact - dt);
      if (ball.phase === 'guided') {
        const interrupted = !['idle', 'move', 'jump', 'skill'].includes(this.owner.state);
        if (!this.held || ball.phaseAge >= t.guideDuration || interrupted) {
          const spentContact = ball.hit;
          this.transition(ball, 'falling');
          ball.hit = spentContact;
          if (!interrupted) ball.velocity.multiplyScalar(0.55);
        } else if (ball.hooking) {
          this.guideHook(ball, enemy.position.clone().add(new THREE.Vector3(0, 1.15 * enemy.hurtboxScale, 0)), speed, dt);
        } else {
          this.steer(ball, this.aim.clone(), t.guideSpeed * speed, t.guideTurn, dt);
        }
      }
      if (ball.phase === 'setup' || ball.phase === 'ricochet') {
        ball.remaining -= dt;
        if (ball.remaining <= 0) this.transition(ball, 'return');
      }
      if (ball.phase === 'recall' || ball.phase === 'return') {
        const toOwner = this.owner.position.clone().sub(p).setY(0);
        if (toOwner.length() <= t.pickup || ball.phaseAge > 6) {
          this.inventory = Math.min(t.inventory, this.stock + 1);
          this.remove(ball);
          continue;
        }
        ball.velocity.copy(toOwner.normalize()).multiplyScalar(t.recallSpeed * speed);
        p.y = radius;
      }
      if (ball.phase === 'ricochet') {
        if (ball.phaseAge >= t.ricochetDuration || enemy.hp <= 0) this.settle(ball);
        else this.steer(ball, enemy.position.clone().sub(p).setY(0),
          t.ricochetSpeed * speed, t.ricochetTurn, dt);
      }
      const goldenShot = isGoldenSpin(ball.phase);
      const assist = goldenShot && this.assistOwner ? this.owner.config.assistConfig : undefined;
      if (assist && ball.phaseAge <= t.assistGoldenAimTime && !ball.hit && enemy.hp > 0) {
        const toTarget = enemy.position.clone().add(new THREE.Vector3(0, 1.15 * enemy.hurtboxScale, 0)).sub(p).normalize();
        if (ball.velocity.dot(toTarget) >= t.goldenSpeed * t.assistGoldenCone) {
          this.steer(ball, toTarget, t.goldenSpeed, t.assistGoldenTracking, dt);
        }
      }
      if ((goldenShot && ball.phaseAge >= (assist?.range ?? t.goldenRange) / t.goldenSpeed) ||
          (ball.phase === 'lesson' && ball.phaseAge >= t.lessonRange / t.lessonSpeed)) {
        this.remove(ball);
        continue;
      }
      if (ball.phase === 'falling') ball.velocity.y -= t.gravity * dt;
      if (ball.phase === 'guided') p.y = Math.min(p.y, t.guideCeiling);
      if (ball.phase === 'rolling') {
        ball.velocity.multiplyScalar(Math.exp(-t.friction * dt));
        if (ball.velocity.lengthSq() < 0.32) this.settle(ball);
      }
      p.addScaledVector(ball.velocity, dt);
      const rim = this.owner.arenaRadius - radius;
      const flat = Math.hypot(p.x, p.z);
      if (flat > rim) {
        if (isTransient(ball.phase)) { this.remove(ball); continue; }
        p.x *= rim / flat;
        p.z *= rim / flat;
        if (ball.phase === 'falling' || ball.phase === 'rolling') {
          ball.velocity.x *= -0.35;
          ball.velocity.z *= -0.35;
        }
      }
      if (p.y <= radius) {
        p.y = radius;
        if (ball.phase === 'falling') {
          ball.velocity.y = 0;
          this.transition(ball, 'rolling');
        }
      }
      if (ball.phase === 'guided' && !ball.hooking) {
        const travel = p.clone().sub(before);
        const toTarget = enemy.position.clone().add(new THREE.Vector3(0, 1.15 * enemy.hurtboxScale, 0)).sub(before);
        const along = toTarget.dot(travel);
        const travelSq = travel.lengthSq();
        if (along >= 0 && along < travelSq &&
            p.distanceToSquared(toTarget.add(before)) <= t.guidePassRadius ** 2) {
          ball.hooking = true;
          vfx.spawnHitSparks(p, this.owner.awakened ? golden : normal, 6);
        }
      }
      if (isGoldenSpin(ball.phase)) {
        const setups = this.assistOwner ? this.assistOwner.gyro?.balls ?? [] : this.balls;
        for (const setup of setups) {
          if (!isGroundSpin(setup.phase)) continue;
          const center = setup.mesh.position;
          const near = sweptSphereContact(before.clone().sub(center).setY(0), p.clone().sub(center).setY(0),
            t.ricochetTriggerRadius);
          if (near === null || THREE.MathUtils.lerp(before.y, p.y, near) - center.y > t.ricochetTriggerHeight) continue;

          if (setup.startsCooldown) (this.assistOwner?.gyro ?? this).startGuidedCooldown(setup);
          this.transition(setup, 'ricochet');
          setup.damage = t.ricochetDamage;
          setup.contact = 0;
          setup.velocity.copy(enemy.position).sub(center).setY(0).normalize().multiplyScalar(t.ricochetSpeed);
          if (t.refreshRicochet) setup.remaining = t.lifespan;
          vfx.spawnHitSparks(setup.mesh.position, golden, 5);
        }
      }
      const passive = isGroundSpin(ball.phase);
      const guidedFlight = ball.phase === 'guided' || (ball.phase === 'falling' && ball.startsCooldown);
      const canHit = passive || guidedFlight || ball.phase === 'recall' ||
        ball.phase === 'ricochet' || goldenShot || (ball.phase === 'falling' && ball.damage > 0);
      const lesson = ball.phase === 'lesson';
      const special = goldenShot || lesson;
      const power = ball.goldenSetup ? t.goldenSetupScale : awakened ? t.awakenedRadius : 1;
      const recalling = ball.phase === 'recall';
      const spinTop = passive || recalling ? p.clone().add(new THREE.Vector3(0, (recalling ? recallRise : t.groundSpinRise) * power, 0)) : null;
      const spinRadius = (recalling ? recallRadius : t.groundSpinRadius) * power;
      const contactRadius = assist?.hitboxRadius ??
        (goldenShot ? this.owner.config.skills[3].hitbox.radius : t.radius) * power;
      const intersects = (target: Fighter) => {
        if (!spinTop) return sweptHitboxIntersectsFighter(before, p, contactRadius, target.position, target.hurtboxScale);
        if (segmentHitboxIntersectsFighter(p, spinTop, spinRadius, target.position, target.hurtboxScale)) return true;
        return recalling && sweptHitboxIntersectsFighter(before, p, spinRadius, target.position, target.hurtboxScale);
      };
      const contactReady = !ball.hit && ball.contact <= 0 && (special || recalling || this.contactLock <= 0);
      if ((canHit || lesson) && contactReady && intersects(enemy)) {
        const groundedSpin = passive && enemy.state === 'knockdown' && enemy.onGround;
        const eject = groundedSpin && this.groundedSpinHits + 1 >= t.groundedSpinEjectHits;
        const damage = passive ? (ball.goldenSetup ? t.goldenSetupDamage : t.contactDamage) * this.owner.damageMult : ball.damage;
        const knockback = assist?.knockback ?? (goldenShot ? t.goldenKnockback : lesson ? 20 : passive ? 2 :
          recalling ? t.recallKnockback : ball.phase === 'ricochet' ? t.ricochetKnockback :
          guidedFlight ? t.guidedKnockback : 4);
        const hitstun = assist?.hitstun ?? (goldenShot ? t.goldenHitstun : lesson ?
          this.owner.config.ultimateSequence.baseHitstun : passive ? 0.14 : recalling ? t.recallHitstun :
          ball.phase === 'ricochet' ? t.ricochetHitstun : guidedFlight ? t.guidedHitstun : 0.31);
        const pushAwayFromOwner = guidedFlight || recalling;
        const direction = (goldenShot ? ball.velocity.clone() :
          enemy.position.clone().sub(pushAwayFromOwner ? this.owner.position : p)).setY(0);
        if (direction.lengthSq() < 0.001) direction.copy(this.forward());
        if (recalling && !enemy.isBlocking) direction.negate();
        const impulse = direction.normalize().multiplyScalar(knockback)
          .setY(assist?.knockbackY ?? (goldenShot ? t.goldenLift : 0));
        const result = enemy.receiveHit(this.owner, Math.round(damage), impulse, special, vfx, cb, false,
          { hitstun, guardDamage: assist?.guardDamage ??
              (lesson ? this.owner.config.ultimateSequence.guardDamage : special ? 26 : 5), ultimateHit: lesson,
            preserveGroundKnockdown: groundedSpin, forceRecovery: eject,
            feelScale: passive ? 0.4 : 1, detached: !lesson });
        if (result !== 'ignored') {
          if (ball.phase === 'guided' && result === 'hit') {
            this.transition(ball, 'falling');
            ball.velocity.multiplyScalar(0.55);
          }
          ball.hit = !passive;
          ball.contact = groundedSpin ? t.groundedSpinRepeat : passive ? t.groundContactRepeat : t.repeat;
          this.contactLock = Math.max(this.contactLock, groundedSpin ? t.groundedSpinRepeat : t.contactInterval);
          if (groundedSpin && result === 'hit') {
            this.groundedSpinHits = enemy.invulnTimer > 0 ? 0 : this.groundedSpinHits + 1;
            this.groundedSpinTime = this.groundedSpinHits > 0 ? t.groundedSpinReset : 0;
          }
          if (result === 'hit' && (awakened || ball.phase === 'breaker')) {
            enemy.applyGyroAging();
            vfx.spawnHitSparks(enemy.position.clone().add(new THREE.Vector3(0, 1.2, 0)), golden, 5);
          }
          if (lesson) {
            this.owner.resolveGyroLesson(result, cb);
            this.remove(ball);
            continue;
          }
          if (ball.phase === 'ricochet') this.settle(ball);
        }
      } else if (canHit && contactReady && enemyAssist?.canInterruptAssist && intersects(enemyAssist) &&
          enemyAssist.interruptAssist(vfx, cb)) {
        ball.hit = !passive;
        ball.contact = passive ? t.groundContactRepeat : t.repeat;
        this.contactLock = t.contactInterval;
      }
      if (ball.phase === 'setup' && this.owner.canAct() && p.distanceToSquared(this.owner.position) < t.pickup ** 2 &&
        this.stock < t.inventory) {
        this.inventory++;
        this.remove(ball);
        continue;
      }
      this.renderBall(ball, dt, ball.remaining <= t.warning);
    }
  }

  private renderBall(ball: Ball, dt: number, warning: boolean) {
    if (ball.phase === 'breaker') {
      ball.mesh.children[0].rotation.z += dt * 9;
      ball.mesh.children[0].rotation.x += dt * 12;
    }
    const wind = ball.mesh.children[2];
    const recalling = ball.phase === 'recall';
    wind.visible = isGroundSpin(ball.phase) || recalling;
    if (wind.visible) {
      wind.rotation.y += dt * (recalling ? 16 : 9);
      wind.scale.setScalar(ball.goldenSetup ? t.goldenSetupScale : this.owner.awakened ? t.awakenedRadius : 1);
      for (const strand of wind.children as THREE.Mesh[]) {
        strand.geometry = recalling ? this.recallRibbon : this.spinRibbon;
        strand.material = this.spinMaterials[ball.goldenSetup || this.owner.awakened ? 1 : recalling ? 2 : 0];
      }
      ball.mesh.children[0].rotation.y -= dt * 16;
    }
    if (ball.goldenSetup && ball.phase === 'falling') ball.mesh.children[0].rotation.x += dt * 22;
    const ring = ball.mesh.children[1] as THREE.Mesh;
    ring.rotation.x += dt * 7;
    ring.rotation.y += dt * 11;
    ring.scale.setScalar(ball.phase === 'recall' ? 2 : warning ? 1 + 0.22 * Math.sin(ball.phaseAge * 21) : 1);
    ring.material = ball.phase === 'return' ? this.neutralGlow : ball.phase === 'recall' ? this.recallGlow :
      ball.goldenSetup || this.owner.awakened || isTransient(ball.phase) || ball.phase === 'ricochet' ? this.gold : this.glow;
    const selection = getRigPower(this.owner.rig);
    const cue = (ring.material as THREE.MeshBasicMaterial).color.getHex();
    const radiusVisual = ball.phase === 'breaker' ? .4 : radius * .9;
    const key = selection && `${selection.id}:${selection.awakened}:${selection.detail}:${cue}:${radiusVisual}`;
    if (ball.powerKey !== key) {
      if (ball.powerMotif) { ball.powerMotif.removeFromParent(); disposeObject3D(ball.powerMotif); }
      ball.powerMotif = selection ? createPowerMotif(selection, radiusVisual, cue)?.root : undefined;
      if (ball.powerMotif) ball.mesh.add(ball.powerMotif);
      ball.powerKey = key;
    }
    if (ball.powerMotif) ball.powerMotif.rotation.y -= dt * 6;
    if (ball.awakenedOrnament) {
      const palette = this.owner.rig.paletteChannels ?? {};
      this.material.color.setHex(readTint(palette, 'equipment.primary')?.color ?? this.cosmeticColor);
      ball.awakenedOrnament.visible = this.owner.rig.awakened || !!ball.goldenSetup || isGoldenSpin(ball.phase);
      if (ball.awakenedOrnament.visible) {
        const color = readTint(palette, 'awakening.weapon')?.color
          ?? readTint(palette, 'equipment.details')?.color ?? this.cosmeticAccent;
        this.armillaryLight.color.setHex(color);
        this.armillaryLight.emissive.setHex(color);
        ball.awakenedOrnament.rotation.y += dt * 5;
      }
    }
  }

  snapshot(): GyroSnapshot {
    return { stock: this.stock, mounted: this.mounted, balls: this.balls.map(ball => ({
      id: ball.id, phase: ball.phase, position: ball.mesh.position.toArray(), velocity: ball.velocity.toArray(), warning: ball.remaining <= t.warning,
      ...(ball.goldenSetup ? { goldenSetup: true } : {}),
    })) };
  }

  applySnapshot(snapshot: GyroSnapshot) {
    this.inventory = snapshot.stock;
    this.setMounted(snapshot.mounted);
    for (const ball of [...this.balls]) if (!snapshot.balls.some(remote => remote.id === ball.id)) this.remove(ball);
    for (const remote of snapshot.balls) {
      const position = new THREE.Vector3(...remote.position);
      const ball = this.balls.find(local => local.id === remote.id) ??
        this.spawn(remote.phase, position, new THREE.Vector3(), 0, remote.id);
      ball.phase = remote.phase;
      ball.goldenSetup = remote.goldenSetup;
      this.sequence = Math.max(this.sequence, remote.id);
      ball.velocity.fromArray(remote.velocity);
      ball.phaseAge += 1 / 30;
      ball.mesh.position.lerp(position, 0.72);
      this.renderBall(ball, 1 / 30, remote.warning);
    }
  }
}

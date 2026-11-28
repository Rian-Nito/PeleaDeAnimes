import * as THREE from 'three';
import { ActionState, FighterConfig } from './types';
import { buildFighterRig, FighterRig } from './fighters/models';
import { ARENA_RADIUS } from './arena';
import { VfxManager } from './vfx';
import { sound } from './audio';

export type ComboRoute = 'neutral' | 'up' | 'down';

export interface CombatCallbacks {
  onHit: (attacker: Fighter, defender: Fighter, damage: number, isHeavy: boolean, blocked: boolean, parried: boolean) => void;
  onCinematic: (fighter: Fighter, mode: 'awakening' | 'ultimate') => void;
  onShake: (amount: number) => void;
  onHitstop: (duration: number) => void;
  onToast: (text: string, color?: string) => void;
}

const GRAVITY = -34;

export class Fighter {
  public readonly slotIndex: number; // 0 = P1, 1 = P2
  public readonly config: FighterConfig;
  public readonly rig: FighterRig;
  private guardShield: THREE.Mesh;

  public position = new THREE.Vector3();
  public velocity = new THREE.Vector3();
  public yaw = 0;

  public hp: number;
  public maxHp: number;
  public guard = 100;
  public maxGuard = 100;
  public stormGauge = 40;

  public state: ActionState = 'idle';
  public stateTimer = 0;
  public onGround = true;
  public jumpsRemaining = 2;

  // Sparking Zero / Storm 4 Combo, Frame Data & Cancel System
  public comboStep = 0;
  public comboRoute: ComboRoute = 'neutral';
  public comboResetTimer = 0;
  public attackHitDone = false;
  public attackConnected = false;
  public attackElapsed = 0;
  public attackStartup = 0.1;
  public attackDuration = 0.26;
  public airSuspendTimer = 0; // keeps airborne fighters floating briefly during air combos
  public groundBouncePending = false;

  public dashCooldown = 0;
  public vanishCooldown = 0;
  public invulnTimer = 0;
  public globalSkillLock = 0;

  // Sparking Zero Anti-Infinite & Combo Scaling
  public hitsTakenInCombo = 0;
  public comboRecoveryResetTimer = 0;

  // Responsive hold-to-block + Parry timing
  public wantBlock = false;
  public blockStartTime = -10;
  public isBlocking = false;

  public skillCooldowns = [0, 0, 0, 0];
  public awakened = false;
  public awakeningTimer = 0;

  private pendingSkillSlot = -1;
  private pendingSkillTimer = 0;
  private pendingUltTimer = 0;
  private pendingUltTarget: Fighter | null = null;
  private pendingGrabTimer = 0;
  private pendingGrabTarget: Fighter | null = null;
  private pendingBisentoQuakeTimer = 0;
  private pendingBisentoQuakeTarget: Fighter | null = null;
  private bisentoSpinTimer = 0;
  private bisentoTickTimer = 0;
  private elapsed = 0;

  constructor(slotIndex: number, config: FighterConfig, scene: THREE.Scene, startPos: THREE.Vector3) {
    this.slotIndex = slotIndex;
    this.config = config;
    this.hp = config.maxHp;
    this.maxHp = config.maxHp;
    this.rig = buildFighterRig(config.id, config.scale);
    this.position.copy(startPos);
    this.rig.root.position.copy(startPos);

    // 3D Sparking-style Energy Guard Shield
    const shieldMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      wireframe: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.guardShield = new THREE.Mesh(new THREE.IcosahedronGeometry(1.55, 1), shieldMat);
    this.guardShield.position.y = 1.5;
    this.guardShield.visible = false;
    this.rig.root.add(this.guardShield);

    scene.add(this.rig.root);
  }

  public get damageMult(): number {
    return this.awakened ? this.config.awakening.damageMult : 1.0;
  }

  public get speedMult(): number {
    return this.awakened ? this.config.awakening.speedMult : 1.0;
  }

  public get cooldownMult(): number {
    return this.awakened ? this.config.awakening.cooldownMult : 1.0;
  }

  public get activeSkills() {
    return this.awakened && this.config.awakenedSkills
      ? this.config.awakenedSkills
      : this.config.skills;
  }

  public faceTarget(target: Fighter) {
    const dx = target.position.x - this.position.x;
    const dz = target.position.z - this.position.z;
    this.yaw = Math.atan2(dx, dz);
  }

  public canAct(): boolean {
    return (
      this.state === 'idle' ||
      this.state === 'move' ||
      this.state === 'jump' ||
      this.state === 'block'
    );
  }

  /** Can cancel current attack (after active frame) OR skill recovery into Dash, Skill, Jump, or Ultimate! */
  public canComboCancel(): boolean {
    return (
      (this.state === 'attack' && this.attackElapsed >= this.attackStartup) ||
      (this.state === 'skill' && this.stateTimer < 0.28)
    );
  }

  public setBlocking(active: boolean) {
    this.wantBlock = active;
    if (active) {
      if (this.canAct() && this.guard > 6) {
        if (!this.isBlocking) {
          this.blockStartTime = this.elapsed;
        }
        this.isBlocking = true;
        this.state = 'block';
      }
    } else {
      if (this.isBlocking) {
        this.isBlocking = false;
        if (this.state === 'block') this.state = this.onGround ? 'idle' : 'jump';
      }
    }
  }

  public move(moveDir: THREE.Vector3, dt: number, opponent: Fighter, lockedOn: boolean) {
    if (!this.canAct() || this.isBlocking) return;
    const speed = this.config.moveSpeed * this.speedMult;
    if (moveDir.lengthSq() > 0.001) {
      moveDir.normalize();
      const accel = this.onGround ? 18 : 11;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, moveDir.x * speed, Math.min(1, dt * accel));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, moveDir.z * speed, Math.min(1, dt * accel));
      if (!lockedOn) {
        this.yaw = Math.atan2(moveDir.x, moveDir.z);
      } else {
        this.faceTarget(opponent);
      }
      if (this.onGround) this.state = 'move';
    } else {
      const decel = this.onGround ? 16 : 5;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, Math.min(1, dt * decel));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, Math.min(1, dt * decel));
      if (lockedOn) this.faceTarget(opponent);
      if (this.onGround && this.state === 'move') this.state = 'idle';
    }
  }

  public jump() {
    if ((!this.canAct() && !this.canComboCancel()) || this.isBlocking) return;
    if (this.jumpsRemaining > 0) {
      this.velocity.y = this.jumpsRemaining === 2 ? 16.0 : 14.0;
      this.onGround = false;
      this.jumpsRemaining--;
      this.state = 'jump';
      this.stateTimer = 0;
      sound.dash();
    }
  }

  /**
   * Sparking Zero / Storm 4 Dash, Sidestep, Air Chase, Dash-Cancel & Z-Vanish!
   */
  public dash(dir: THREE.Vector3, opponent: Fighter, vfx: VfxManager, cb?: CombatCallbacks, lateralInput = 0) {
    if (this.state === 'ultimate' || this.state === 'awakening') return;

    // 1. Z-VANISH (Substituição / Teleporte de Esquiva) while in hitstun or knockdown!
    if ((this.state === 'hitstun' || this.state === 'knockdown') && this.vanishCooldown <= 0 && this.stormGauge >= 18) {
      this.stormGauge -= 18;
      this.vanishCooldown = 2.2;
      this.invulnTimer = 0.48;
      this.hitsTakenInCombo = 0;
      this.state = 'dash';
      this.stateTimer = 0.16;
      this.isBlocking = false;
      this.airSuspendTimer = 0.25;

      vfx.spawnAfterimage(this.position, this.yaw, 0xffffff);
      const behind = new THREE.Vector3(Math.sin(opponent.yaw), 0, Math.cos(opponent.yaw)).multiplyScalar(-2.8);
      this.position.copy(opponent.position).add(behind);
      this.position.y = Math.max(0, opponent.position.y);
      this.velocity.set(0, 0, 0);
      this.clampToArena();
      this.faceTarget(opponent);

      vfx.spawnShockwave(this.position, 0xffffff, 5.2, 0.3);
      vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.5, 0)), 0x38bdf8, 12);
      sound.vanish();
      cb?.onHitstop(0.05);
      cb?.onToast('VANISH!', '#38bdf8');
      return;
    }

    // 2. Allow Dash Cancel out of attack/skill (costs 10% Storm gauge like Sparking Zero Ki!) or normal dash
    const isCancel = this.canComboCancel();
    if (!this.canAct() && !isCancel) return;
    if (isCancel && this.stormGauge < 10) return;
    if (this.dashCooldown > 0 && !isCancel) return;

    if (isCancel) {
      this.stormGauge -= 10;
    }

    this.isBlocking = false;
    this.state = 'dash';
    this.stateTimer = 0.22;
    this.dashCooldown = this.awakened ? 0.75 : 1.05;
    this.invulnTimer = 0.26;

    const toOpp = opponent.position.clone().sub(this.position);
    const distToOpp = toOpp.length();

    // If holding left/right without forward -> crisp lateral Sidestep Dodge!
    if (Math.abs(lateralInput) > 0.5 && dir.lengthSq() > 0.01 && !isCancel) {
      const sideDir = dir.clone().normalize();
      this.velocity.x = sideDir.x * 30 * this.speedMult;
      this.velocity.z = sideDir.z * 30 * this.speedMult;
      this.faceTarget(opponent);
      vfx.spawnAfterimage(this.position, this.yaw, this.config.accentHex);
      sound.dash();
      return;
    }

    // Dragon Dash / Air Chase homing toward opponent
    if (isCancel || dir.lengthSq() < 0.01 || (opponent.position.y > 1.8 && distToOpp < 24)) {
      const chaseDir = toOpp.clone().normalize();
      const chaseSpeed = (isCancel ? 38 : 34) * this.speedMult;
      this.velocity.x = chaseDir.x * chaseSpeed;
      this.velocity.z = chaseDir.z * chaseSpeed;
      if (opponent.position.y > this.position.y + 1.0) {
        this.velocity.y = Math.min(22, (opponent.position.y - this.position.y) * 4.2 + 6);
        this.onGround = false;
        this.airSuspendTimer = 0.35;
      }
      this.faceTarget(opponent);
      if (isCancel) {
        this.comboStep = 0; // Reset combo counter so you can extend!
        this.comboResetTimer = 1.2;
      }
    } else {
      const dashDir = dir.clone().normalize();
      this.yaw = Math.atan2(dashDir.x, dashDir.z);
      this.velocity.x = dashDir.x * 33 * this.speedMult;
      this.velocity.z = dashDir.z * 33 * this.speedMult;
      if (!this.onGround) this.velocity.y = Math.max(this.velocity.y, 2);
    }

    vfx.spawnAfterimage(this.position, this.yaw, this.config.accentHex);
    vfx.spawnShockwave(this.position, this.config.accentHex, 3.6, 0.28);
    sound.dash();
  }

  /**
   * 3 Directional Combo Routes (Storm 4 / Sparking Zero):
   * - neutral (no W/S): 4-hit Smash Knockback
   * - up (holding W):   3rd/4th hit launches enemy sky-high for Air Chase!
   * - down (holding S): 3rd/4th hit slams enemy into the ground with bounce!
   */
  public attackM1(opponent: Fighter, vfx: VfxManager, _cb: CombatCallbacks, route: ComboRoute = 'neutral') {
    if (this.isBlocking) return;
    // Strict Frame Data chain window: only chain in the final 0.11s of recovery after the swing lands!
    const canChainM1 =
      this.state === 'attack' &&
      this.attackHitDone &&
      this.stateTimer <= 0.11 &&
      this.comboStep < 4;
    const canExtendFromSkill = this.state === 'skill' && this.stateTimer < 0.18;
    if (!this.canAct() && !canChainM1 && !canExtendFromSkill) return;

    this.faceTarget(opponent);

    if (canExtendFromSkill) {
      this.comboStep = 1;
    } else {
      this.comboStep = this.comboResetTimer > 0 ? (this.comboStep % 4) + 1 : 1;
    }
    this.comboRoute = route;
    const fd = this.config.frameData;
    const isFinisher = this.comboStep === 4;
    const speedDiv = this.awakened ? 1.08 : 1.0;

    this.attackStartup = (isFinisher ? fd.heavyStartup : fd.lightStartup) / speedDiv;
    this.attackDuration = (isFinisher ? fd.heavyTotal : fd.lightTotal) / speedDiv;
    this.attackElapsed = 0;

    this.comboResetTimer = Math.max(1.4, this.attackDuration + 0.85);
    this.state = 'attack';
    this.stateTimer = this.attackDuration;
    this.attackHitDone = false;
    this.attackConnected = false;

    // Air combo suspension (Sparking Zero mid-air combat!)
    if (!this.onGround) {
      this.airSuspendTimer = this.attackDuration + 0.2;
      this.velocity.y = Math.max(this.velocity.y, 1.2);
    }

    // Visual wind-up telegraph spark for Heavy Brawler (Barba Branca) so you FEEL the weight!
    if (fd.hasBrawlerArmor) {
      const chargePos = this.position.clone().add(new THREE.Vector3(0, 2.2, 0));
      vfx.spawnHitSparks(chargePos, isFinisher ? 0xf59e0b : 0xbae6fd, isFinisher ? 12 : 6);
    }

    // Heavy Brawler braces firmly during wind-up; lighter fighters step slightly
    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const step = fd.hasBrawlerArmor ? 1.5 : 4;
    this.velocity.x = forward.x * step;
    this.velocity.z = forward.z * step;
  }

  private triggerActiveMeleeSwing(opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks) {
    this.attackHitDone = true;
    this.faceTarget(opponent);

    const fd = this.config.frameData;
    const isFinisher = this.comboStep === 4;
    const toOpp = opponent.position.clone().sub(this.position);
    const flatDist = Math.hypot(toOpp.x, toOpp.z);
    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));

    // Homing step-in right on the Active swing frame!
    const lunge = flatDist > 2.2 ? Math.min(18, flatDist * 3.0) : 4;
    this.velocity.x = forward.x * lunge;
    this.velocity.z = forward.z * lunge;
    if (!this.onGround && Math.abs(toOpp.y) < 4.5) {
      this.velocity.y = toOpp.y * 4.2;
    }

    const swingColor =
      isFinisher && this.comboRoute === 'up'
        ? 0x38bdf8
        : isFinisher && this.comboRoute === 'down'
          ? 0xf59e0b
          : isFinisher
            ? this.config.secondaryHex
            : this.config.accentHex;

    const swingPos = this.position.clone().add(new THREE.Vector3(0, 1.6 * this.config.scale, 0)).addScaledVector(forward, 1.5);
    const arcScale = (this.config.id === 'whitebeard' ? 1.35 : 1.0) * (isFinisher ? 3.5 : 2.1);
    vfx.spawnSlashArc(swingPos, this.yaw, swingColor, arcScale);

    if (isFinisher && this.comboRoute === 'up') {
      sound.launch();
    } else if (isFinisher && this.comboRoute === 'down') {
      sound.downslam();
    } else {
      sound.punch(isFinisher || this.config.id === 'whitebeard');
    }

    const range = fd.meleeRange * (isFinisher ? 1.18 : 1.0);
    const dist = this.position.distanceTo(opponent.position);
    if (dist <= range) {
      this.attackConnected = true;

      const dmg = Math.round(this.config.attackDamage * (isFinisher ? 1.7 : 1.0) * this.damageMult);
      const flatDir = new THREE.Vector3(
        opponent.position.x - this.position.x,
        0,
        opponent.position.z - this.position.z
      ).normalize();

      let impulse: THREE.Vector3;
      if (isFinisher && this.comboRoute === 'up') {
        impulse = new THREE.Vector3(flatDir.x * 5, 22, flatDir.z * 5);
        opponent.airSuspendTimer = 0.15;
      } else if (isFinisher && this.comboRoute === 'down') {
        impulse = new THREE.Vector3(flatDir.x * 7, -26, flatDir.z * 7);
        opponent.groundBouncePending = true;
        vfx.spawnShockwave(opponent.position, 0xf59e0b, 8.5, 0.45);
      } else if (isFinisher) {
        impulse = new THREE.Vector3(flatDir.x * 27, 6.5, flatDir.z * 27);
      } else {
        impulse = new THREE.Vector3(flatDir.x * 4.8, !opponent.onGround ? 3.5 : 0.8, flatDir.z * 4.8);
        if (!opponent.onGround) {
          opponent.airSuspendTimer = 0.48;
        }
      }

      opponent.receiveHit(this, dmg, impulse, isFinisher, vfx, cb);

      // Gojo Awakening Finisher: KOKUSEN (Black Flash!)
      if (this.config.id === 'gojo' && this.awakened && isFinisher && !opponent.isBlocking) {
        const hitPos = opponent.position.clone().add(new THREE.Vector3(0, 1.6, 0));
        vfx.spawnBlackFlashRays(hitPos);
        cb.onShake(0.95);
        cb.onHitstop(0.14);
        cb.onToast('KOKUSEN! (BLACK FLASH)', '#ef4444');
        const bonus = Math.round(48 * this.damageMult);
        opponent.hp = Math.max(0, opponent.hp - bonus);
      }
    }
  }

  public useSkill(slot: number, opponent: Fighter, vfx: VfxManager, _cb: CombatCallbacks) {
    if (slot < 0 || slot > 3) return;
    if (this.isBlocking) return;
    if (this.globalSkillLock > 0) return;
    const isCancel = this.canComboCancel();
    if (!this.canAct() && !isCancel) return;
    if (this.skillCooldowns[slot] > 0) return;

    const skill = this.activeSkills[slot];
    this.skillCooldowns[slot] = skill.cooldown * this.cooldownMult;
    this.globalSkillLock = 0.9;
    this.faceTarget(opponent);

    // Real Skill Frame Data: Startup wind-up -> Active execution -> Recovery!
    this.state = 'skill';
    this.pendingSkillSlot = slot;
    this.pendingSkillTimer = skill.startup;
    this.stateTimer = skill.startup + skill.recovery;
    this.comboStep = 0;
    this.comboResetTimer = 1.45;
    this.velocity.x *= 0.25;
    this.velocity.z *= 0.25;

    // Visual charge telegraph during Skill Startup!
    vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 2.0, 0)), skill.color, 10);
    vfx.spawnShockwave(this.position, skill.color, 3.8, Math.max(0.2, skill.startup));
  }

  private executeSkillEffect(slot: number, opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks) {
    const skill = this.activeSkills[slot];
    this.faceTarget(opponent);

    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const spawnPos = this.position.clone().add(new THREE.Vector3(0, 1.8 * this.config.scale, 0)).addScaledVector(forward, 1.5);
    const toOpponent = opponent.position.clone().add(new THREE.Vector3(0, 1.4, 0)).sub(spawnPos).normalize();
    const dmg = Math.round(skill.damage * this.damageMult);

    switch (skill.id) {
      case 'blue': {
        if (this.awakened) {
          // AWAKENING: Orbe de Azul controlável no ar (permite Fusão Vazio Roxo com o Vermelho!)
          sound.energyBeam();
          vfx.removeProjectilesByTag(this.slotIndex, 'gojo_blue');
          const blueSpawn = spawnPos.clone();
          blueSpawn.y = Math.max(2.3, blueSpawn.y);
          vfx.spawnProjectile({
            ownerId: this.slotIndex,
            position: blueSpawn,
            velocity: toOpponent.clone().setY(0).normalize().multiplyScalar(17),
            radius: 1.75,
            damage: dmg,
            knockback: 2,
            pullStrength: 16,
            maxAge: 5.5,
            color: 0x38bdf8,
            piercing: true,
            kind: 'orb',
            tag: 'gojo_blue',
            controlTime: 1.5,
          });
          vfx.spawnShockwave(this.position, 0x38bdf8, 4.5, 0.35);
        } else {
          // BASE: Azul (Atração) — puxão gravitacional imediato (0 dano) para abrir combo!
          sound.energyBeam();
          const dist = this.position.distanceTo(opponent.position);
          const targetPos = this.position.clone().addScaledVector(forward, 2.5);
          vfx.spawnShockwave(this.position, 0x38bdf8, 3.8, 0.25);
          vfx.spawnShockwave(opponent.position, 0x38bdf8, 5.2, 0.3);
          vfx.spawnHitSparks(opponent.position.clone().add(new THREE.Vector3(0, 1.5, 0)), 0x38bdf8, 12);
          if (dist <= skill.range && opponent.invulnTimer <= 0) {
            const pullVel = targetPos.clone().sub(opponent.position);
            pullVel.y = Math.max(0, pullVel.y);
            if (opponent.isBlocking) {
              opponent.velocity.copy(pullVel.multiplyScalar(1.6));
              sound.block();
            } else {
              opponent.velocity.copy(pullVel.multiplyScalar(4.4));
              opponent.state = 'hitstun';
              opponent.stateTimer = 0.34;
              cb.onToast('AZUL: ATRAÇÃO!', '#38bdf8');
            }
          }
        }
        break;
      }
      case 'red': {
        sound.energyBeam();
        const activeBlue = vfx.projectiles.find(
          (p) => p.ownerId === this.slotIndex && p.tag === 'gojo_blue'
        );
        let redDir = toOpponent.clone();
        if (activeBlue) {
          const toBlue = activeBlue.position.clone().sub(spawnPos).normalize();
          if (toBlue.dot(toOpponent) > 0.55 || activeBlue.position.distanceTo(opponent.position) < 9.5) {
            redDir = toBlue;
          }
        }
        vfx.spawnProjectile({
          ownerId: this.slotIndex,
          position: spawnPos,
          velocity: redDir.multiplyScalar(38),
          radius: 1.35,
          damage: dmg,
          knockback: 28,
          maxAge: 1.4,
          color: 0xf43f5e,
          kind: 'orb',
          tag: 'gojo_red',
        });
        cb.onShake(0.35);
        break;
      }
      case 'teleport': {
        sound.vanish();
        vfx.spawnAfterimage(this.position, this.yaw, 0x38bdf8);
        const isTargetAirborne = !opponent.onGround || opponent.position.y > 1.8;

        if (isTargetAirborne) {
          // VARIAÇÃO AÉREA: Teleporte acima + Vermelho à Queima-Roupa (Downslam)!
          this.onGround = false;
          const forwardOpp = new THREE.Vector3(Math.sin(opponent.yaw), 0, Math.cos(opponent.yaw));
          this.position.copy(opponent.position).add(new THREE.Vector3(0, 1.8, 0)).addScaledVector(forwardOpp, -1.2);
          this.velocity.set(0, 0, 0);
          this.clampToArena();
          this.faceTarget(opponent);

          const blastPos = opponent.position.clone().add(new THREE.Vector3(0, 1.4, 0));
          vfx.spawnShockwave(blastPos, 0xf43f5e, 7.5, 0.4);
          vfx.spawnHitSparks(blastPos, 0xf43f5e, 22);
          sound.downslam();
          cb.onShake(0.7);
          cb.onHitstop(0.08);
          cb.onToast('VERMELHO À QUEIMA-ROUPA!', '#f43f5e');

          const slamDmg = Math.round(dmg * 1.25);
          opponent.groundBouncePending = true;
          opponent.receiveHit(this, slamDmg, new THREE.Vector3(0, -28, 0), true, vfx, cb);
        } else {
          // VARIAÇÃO TERRESTRE: Teleporte nas costas com golpe extensor
          const behind = new THREE.Vector3(Math.sin(opponent.yaw), 0, Math.cos(opponent.yaw)).multiplyScalar(-2.4);
          this.position.copy(opponent.position).add(behind);
          this.position.y = Math.max(0, opponent.position.y);
          this.clampToArena();
          this.faceTarget(opponent);
          vfx.spawnShockwave(this.position, 0x818cf8, 5, 0.35);
          if (this.position.distanceTo(opponent.position) < 5.0) {
            const dir = opponent.position.clone().sub(this.position).normalize();
            dir.y = 0.42;
            opponent.receiveHit(this, dmg, dir.multiplyScalar(11.5), false, vfx, cb);
          }
        }
        break;
      }
      case 'purple': {
        if (this.awakened) {
          // AWAKENING: Vazio Roxo (Laser estilo Toji — instantâneo após startup de 0.85s!)
          sound.ultimate();
          cb.onShake(1.1);
          cb.onHitstop(0.09);
          const shootDir = toOpponent.clone().normalize();
          const beamRange = 55;
          vfx.spawnPurpleErasureTrail(spawnPos, shootDir, beamRange, 0.85);
          cb.onToast('KYOSHIKI: MURASAKI!', '#d8b4fe');

          const targetPos = opponent.position.clone().add(new THREE.Vector3(0, 1.4, 0));
          const toEnemy = targetPos.clone().sub(spawnPos);
          const projDist = toEnemy.dot(shootDir);
          if (projDist > 0 && projDist <= beamRange) {
            const closest = spawnPos.clone().addScaledVector(shootDir, projDist);
            if (targetPos.distanceTo(closest) <= 2.7) {
              const knock = shootDir.clone();
              knock.y = 0.35;
              opponent.receiveHit(this, dmg, knock.multiplyScalar(36), true, vfx, cb);
            }
          }
        } else {
          // BASE: Vazio Roxo esférico clássico
          sound.ultimate();
          vfx.spawnShockwave(this.position, 0xa855f7, 7, 0.5);
          vfx.spawnProjectile({
            ownerId: this.slotIndex,
            position: spawnPos,
            velocity: toOpponent.multiplyScalar(31),
            radius: 2.6,
            damage: dmg,
            knockback: 32,
            maxAge: 1.8,
            color: 0xa855f7,
            piercing: true,
            kind: 'beam',
          });
          cb.onShake(0.65);
        }
        break;
      }
      case 'gura_orb': {
        sound.quake();
        this.stateTimer = 0.42;
        vfx.spawnQuakeCrack(spawnPos, 2.8);
        vfx.spawnProjectile({
          ownerId: this.slotIndex,
          position: spawnPos,
          velocity: toOpponent.multiplyScalar(25),
          radius: 1.7,
          damage: dmg,
          knockback: 24,
          maxAge: 1.4,
          color: 0xbae6fd,
          kind: 'orb',
        });
        cb.onShake(0.45);
        break;
      }
      case 'bisento_spin': {
        sound.punch(true);
        this.stateTimer = 0.45;
        this.bisentoSpinTimer = 1.65; // Fica girando por 1.65s causando dano contínuo!
        this.bisentoTickTimer = 0;
        vfx.spawnShockwave(this.position, 0xfbbf24, 9.5, 0.55);
        break;
      }
      case 'seaquake': {
        sound.quake();
        this.stateTimer = 0.58;
        vfx.spawnEarthquakeRocks(this.position);
        cb.onShake(0.8);
        if (this.position.distanceTo(opponent.position) <= skill.range) {
          const dir = opponent.position.clone().sub(this.position).normalize();
          dir.y = 0.68;
          opponent.receiveHit(this, dmg, dir.multiplyScalar(22), true, vfx, cb);
        }
        break;
      }
      case 'air_shatter': {
        sound.quake();
        this.stateTimer = 0.55;
        const targetPos = opponent.position.clone().add(new THREE.Vector3(0, 1.5, 0));
        vfx.spawnQuakeCrack(targetPos, 5.2);
        vfx.spawnShockwave(opponent.position, 0xffffff, 11, 0.6);
        cb.onShake(0.8);
        if (this.position.distanceTo(opponent.position) <= skill.range) {
          const dir = opponent.position.clone().sub(this.position).normalize();
          dir.y = 0.4;
          opponent.receiveHit(this, dmg, dir.multiplyScalar(28), true, vfx, cb);
        }
        break;
      }

      // === BARBA BRANCA AWAKENING SKILLS ===
      case 'conqueror_haki': {
        sound.awaken();
        sound.quake();
        this.stateTimer = 0.42;
        vfx.spawnConquerorHaki(this.position, skill.range);
        cb.onShake(0.85);
        if (this.position.distanceTo(opponent.position) <= skill.range) {
          const dir = opponent.position.clone().sub(this.position).normalize();
          dir.y = 0.12;
          const wasBlocking = opponent.isBlocking;
          opponent.receiveHit(this, dmg, dir.multiplyScalar(7), false, vfx, cb);
          if (!wasBlocking) {
            opponent.state = 'hitstun';
            opponent.stateTimer = 1.05; // Stun equilibrado do Haki do Rei!
            opponent.velocity.set(0, 0, 0);
            vfx.spawnStunHalo(opponent.position, 1.05);
            cb.onToast('HAKI DO REI! (STUN)', '#ef4444');
          }
        }
        break;
      }
      case 'triple_tsunami': {
        sound.quake();
        this.stateTimer = 0.45;
        vfx.spawnShockwave(this.position, 0x0ea5e9, 8, 0.4);
        for (let i = -1; i <= 1; i++) {
          const waveDir = toOpponent.clone().setY(0).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.28);
          const wavePos = this.position.clone().addScaledVector(waveDir, 2.2);
          wavePos.y = 0.2;
          vfx.spawnProjectile({
            ownerId: this.slotIndex,
            position: wavePos,
            velocity: waveDir.multiplyScalar(25),
            radius: 2.1,
            damage: Math.round(dmg * 0.55),
            knockback: 24,
            maxAge: 1.45,
            color: 0x0ea5e9,
            piercing: true,
            kind: 'wave',
          });
        }
        cb.onShake(0.6);
        break;
      }
      case 'quake_grab': {
        sound.dash();
        this.stateTimer = 0.65;
        vfx.spawnAfterimage(this.position, this.yaw, 0xf59e0b);
        const distToOpp = this.position.distanceTo(opponent.position);
        if (distToOpp <= skill.range) {
          // Snap right in front of the opponent for a true Marineford Quake Grab!
          const toMe = this.position.clone().sub(opponent.position).setY(0);
          if (toMe.lengthSq() < 0.01) toMe.set(0, 0, -1);
          toMe.normalize();
          this.position.copy(opponent.position).addScaledVector(toMe, 2.4);
          this.clampToArena();
          this.faceTarget(opponent);
          this.velocity.set(0, 0, 0);

          if (opponent.isBlocking) {
            // Respect block / parry rules!
            vfx.spawnQuakeCrack(opponent.position.clone().add(new THREE.Vector3(0, 1.6, 0)), 4.5);
            opponent.receiveHit(this, dmg, forward.clone().multiplyScalar(18), true, vfx, cb);
          } else {
            // Lock opponent in front of Whitebeard's quake fist, then detonate!
            opponent.state = 'hitstun';
            opponent.stateTimer = 0.7;
            opponent.velocity.set(0, 0, 0);
            vfx.spawnQuakeCrack(opponent.position.clone().add(new THREE.Vector3(0, 1.8, 0)), 4.2);
            cb.onToast('AGARRÃO SÍSMICO!', '#bae6fd');
            cb.onHitstop(0.06);
            this.pendingGrabTimer = 0.4;
            this.pendingGrabTarget = opponent;
          }
        } else {
          // Forward lunge if out of range
          this.velocity.x = forward.x * 34;
          this.velocity.z = forward.z * 34;
        }
        break;
      }
      case 'bisento_quake_combo': {
        sound.punch(true);
        this.stateTimer = 0.6;
        // Stage 1: Lunge + Bisento golden quake cleave
        this.velocity.x = forward.x * 24;
        this.velocity.z = forward.z * 24;
        vfx.spawnSlashArc(spawnPos, this.yaw, 0xfbbf24, 5.8);
        vfx.spawnSlashArc(spawnPos, this.yaw + 0.35, 0xbae6fd, 5.2);
        vfx.spawnQuakeCrack(spawnPos, 4.4);
        cb.onShake(0.6);
        if (this.position.distanceTo(opponent.position) <= skill.range) {
          const dir = opponent.position.clone().sub(this.position).normalize();
          dir.y = 0.45;
          opponent.receiveHit(this, Math.round(55 * this.damageMult), dir.multiplyScalar(10), false, vfx, cb);
        }
        // Stage 2: Delayed Quake slam detonation!
        this.pendingBisentoQuakeTimer = 0.28;
        this.pendingBisentoQuakeTarget = opponent;
        break;
      }
      case 'drill_rush': {
        sound.drill();
        this.velocity.x = forward.x * 38;
        this.velocity.z = forward.z * 38;
        this.invulnTimer = 0.25;
        vfx.spawnAfterimage(this.position, this.yaw, 0x10b981);
        vfx.spawnProjectile({
          ownerId: this.slotIndex,
          position: spawnPos,
          velocity: toOpponent.multiplyScalar(32),
          radius: 1.4,
          damage: dmg,
          knockback: 18,
          maxAge: 0.75,
          color: 0x10b981,
          kind: 'drill',
        });
        break;
      }
      case 'core_throw': {
        sound.drill();
        for (let i = -1; i <= 1; i++) {
          const spreadDir = toOpponent.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.14);
          vfx.spawnProjectile({
            ownerId: this.slotIndex,
            position: spawnPos,
            velocity: spreadDir.multiplyScalar(34),
            radius: 0.9,
            damage: Math.round(dmg * 0.52),
            knockback: 10,
            maxAge: 1.2,
            color: 0x34d399,
            kind: 'drill',
          });
        }
        break;
      }
      case 'spiral_upper': {
        sound.launch();
        this.velocity.y = 18;
        this.velocity.x = forward.x * 14;
        this.velocity.z = forward.z * 14;
        this.onGround = false;
        vfx.spawnShockwave(this.position, 0x10b981, 6, 0.45);
        if (this.position.distanceTo(opponent.position) <= skill.range) {
          opponent.receiveHit(this, dmg, new THREE.Vector3(forward.x * 7, 23, forward.z * 7), true, vfx, cb);
        }
        break;
      }
      case 'drill_barrage': {
        sound.drill();
        this.stateTimer = 0.52;
        vfx.spawnGroundDrills(opponent.position, 0x10b981, 7);
        vfx.spawnShockwave(opponent.position, 0x34d399, 9, 0.55);
        cb.onShake(0.6);
        if (this.position.distanceTo(opponent.position) <= skill.range) {
          opponent.receiveHit(this, dmg, new THREE.Vector3(0, 19, 0), true, vfx, cb);
        }
        break;
      }
    }
  }

  public activateAwakening(vfx: VfxManager, cb: CombatCallbacks): boolean {
    if (this.awakened || this.stormGauge < 100 || (!this.canAct() && !this.canComboCancel())) return false;
    this.stormGauge = 0;
    this.awakened = true;
    this.awakeningTimer = this.config.awakening.duration;
    this.rig.setAwakened(true);
    this.state = 'awakening';
    this.stateTimer = 0.85;
    this.invulnTimer = 1.0;
    this.guard = this.maxGuard;
    // Reset all skill cooldowns so the new Awakening kit is immediately ready!
    this.skillCooldowns = [0, 0, 0, 0];

    vfx.spawnShockwave(this.position, this.config.awakening.colorHex, 14, 0.8);
    vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 2, 0)), this.config.awakening.colorHex, 20);
    sound.awaken();
    cb.onShake(0.7);
    cb.onCinematic(this, 'awakening');
    return true;
  }

  public activateUltimate(opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks): boolean {
    if (!this.canAct() && !this.canComboCancel()) return false;
    if (!this.awakened && this.stormGauge < 100) return false;

    if (this.awakened) {
      this.awakeningTimer = Math.min(this.awakeningTimer, 2.0);
    } else {
      this.stormGauge = 0;
    }

    this.faceTarget(opponent);
    this.state = 'ultimate';
    this.stateTimer = 1.85;
    this.invulnTimer = 2.0;
    this.velocity.set(0, 0, 0);

    sound.ultimate();
    cb.onCinematic(this, 'ultimate');
    cb.onShake(0.85);

    if (this.config.id === 'gojo') {
      vfx.spawnUnlimitedVoid(this.position, 4.5);
      // Only freeze opponent if they are not blocking!
      if (!opponent.isBlocking) {
        opponent.state = 'hitstun';
        opponent.stateTimer = 1.8;
        opponent.velocity.set(0, 0, 0);
      }
    } else if (this.config.id === 'whitebeard') {
      vfx.spawnQuakeCrack(this.position.clone().add(new THREE.Vector3(0, 3, 0)), 6);
      vfx.spawnShockwave(this.position, 0x38bdf8, 16, 0.9);
      vfx.spawnTwinTsunamis(opponent.position, ARENA_RADIUS);
    } else {
      this.velocity.y = 14;
      this.onGround = false;
      const topPos = this.position.clone().add(new THREE.Vector3(0, 10, 0));
      vfx.spawnGigaDrill(topPos, opponent.position.clone().add(new THREE.Vector3(0, 1.5, 0)));
    }

    this.pendingUltTimer = 1.15;
    this.pendingUltTarget = opponent;
    return true;
  }

  private detonateUltimate(vfx: VfxManager, cb: CombatCallbacks) {
    const target = this.pendingUltTarget;
    this.pendingUltTarget = null;
    if (!target) return;

    const dmg = Math.round(this.config.ultimate.damage * (this.awakened ? 1.15 : 1.0));
    if (this.config.id === 'gojo') {
      sound.energyBeam();
      vfx.spawnShockwave(target.position, 0xa855f7, 20, 1.0);
      vfx.spawnHitSparks(target.position.clone().add(new THREE.Vector3(0, 2, 0)), 0xa855f7, 30);
    } else if (this.config.id === 'whitebeard') {
      sound.quake();
      vfx.spawnCataclysmPillars(target.position);
    } else {
      sound.quake();
      vfx.spawnShockwave(target.position, 0x10b981, 24, 1.1);
      vfx.spawnHitSparks(target.position.clone().add(new THREE.Vector3(0, 2, 0)), 0x34d399, 34);
    }

    cb.onShake(1.4);
    cb.onHitstop(0.14);
    const pushDir = target.position.clone().sub(this.position).normalize();
    pushDir.y = 0.55;
    target.receiveHit(this, dmg, pushDir.multiplyScalar(34), true, vfx, cb, false);
  }

  public receiveHit(
    attacker: Fighter,
    rawDamage: number,
    impulse: THREE.Vector3,
    isHeavy: boolean,
    vfx: VfxManager,
    cb: CombatCallbacks,
    unblockable = false
  ) {
    if (this.invulnTimer > 0 && !unblockable) return;
    if (this.hp <= 0) return;

    // Check Perfect Parry (blocking within 0.28s of impact — super crisp & rewarding!)
    if (this.isBlocking && !unblockable) {
      const blockAge = this.elapsed - this.blockStartTime;
      if (blockAge <= 0.28) {
        sound.parry();
        this.stormGauge = Math.min(100, this.stormGauge + 20);
        this.guard = Math.min(this.maxGuard, this.guard + 25);
        this.invulnTimer = 0.35;
        attacker.state = 'hitstun';
        attacker.stateTimer = 0.72;
        attacker.velocity.set(0, 0, 0);

        vfx.spawnShockwave(this.position, 0xfacc15, 8.5, 0.42);
        vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.7, 0)), 0xfacc15, 20);
        cb.onHitstop(0.1);
        cb.onShake(0.35);
        cb.onToast('PARRY PERFEITO!', '#facc15');
        cb.onHit(attacker, this, 0, false, true, true);
        return;
      }

      // Standard Hold Block (uses attacker's Frame Data guard pressure!)
      const attFd = attacker.config.frameData;
      const guardDamage = rawDamage >= 250 ? 55 : isHeavy ? attFd.guardDamageHeavy : attFd.guardDamageLight;
      this.guard -= guardDamage;
      const chip = Math.round(rawDamage * (rawDamage >= 250 ? 0.1 : 0.12));
      this.hp = Math.max(0, this.hp - chip);
      this.velocity.addScaledVector(impulse, 0.22);
      sound.block();
      vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.6, 0)), 0x38bdf8, 8);

      if (this.guard <= 0) {
        this.guard = 0;
        this.isBlocking = false;
        this.wantBlock = false;
        this.state = 'hitstun';
        this.stateTimer = 1.15;
        cb.onToast('GUARDA QUEBRADA!', '#ef4444');
        cb.onShake(0.55);
      }
      cb.onHit(attacker, this, chip, false, true, false);
      return;
    }

    // Brawler Super Armor (e.g. Barba Branca): powers through light M1 pokes during heavy swing!
    // Countered cleanly by Finishers (isHeavy), Skills (>= 70 dmg), Ultimates, Parry, or Whiff Punish.
    if (
      this.config.frameData.hasBrawlerArmor &&
      (this.state === 'attack' || this.state === 'skill') &&
      !isHeavy &&
      rawDamage < 70 &&
      !unblockable
    ) {
      const armoredDmg = Math.max(8, Math.round(rawDamage * 0.65));
      this.hp = Math.max(0, this.hp - armoredDmg);
      vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.8, 0)), 0xfbbf24, 10);
      sound.block();
      cb.onHit(attacker, this, armoredDmg, false, false, false);
      return;
    }

    // Direct Hit with Sparking! Zero Combo Damage Scaling & Anti-Infinite Protection!
    this.hitsTakenInCombo++;
    this.comboRecoveryResetTimer = 1.35;

    // Damage scales down after the 4th consecutive hit (down to 35% floor)
    const isUltHit = rawDamage >= 250;
    const scaleMult = isUltHit ? 1.0 : Math.max(0.35, 1 - Math.max(0, this.hitsTakenInCombo - 4) * 0.12);
    const finalDamage = Math.max(8, Math.round(rawDamage * scaleMult));

    this.hp = Math.max(0, this.hp - finalDamage);
    this.isBlocking = false;
    // Interrupt pending skill startup if hit cleanly!
    this.pendingSkillSlot = -1;
    this.pendingSkillTimer = 0;

    // ANTI-INFINITE: At 9 consecutive hits (except Ultimate finishers), auto-blowback + recovery invulnerability!
    const triggeredRecovery = !isUltHit && this.hitsTakenInCombo >= 9;
    if (triggeredRecovery) {
      this.hitsTakenInCombo = 0;
      this.invulnTimer = 0.95;
      this.groundBouncePending = false;
      const away = this.position.clone().sub(attacker.position).setY(0);
      if (away.lengthSq() < 0.01) away.set(0, 0, 1);
      away.normalize();
      this.velocity.set(away.x * 26, 9, away.z * 26);
      this.onGround = false;
      this.state = 'knockdown';
      this.stateTimer = 0.58;
      vfx.spawnShockwave(this.position, 0xe0f2fe, 9, 0.45);
      cb.onToast('RECUPERAÇÃO!', '#e0f2fe');
    } else {
      this.velocity.copy(impulse);
      if (impulse.y > 2) this.onGround = false;
      this.state = isHeavy ? 'knockdown' : 'hitstun';
      // Hitstun scales with attacker's Frame Data weight so slow Heavy Brawlers still true-combo cleanly!
      this.stateTimer = isHeavy ? 0.72 : attacker.config.frameData.hitstunLight;
    }

    if (!attacker.awakened) {
      attacker.stormGauge = Math.min(100, attacker.stormGauge + (isHeavy ? 9 : 5));
    }
    if (!this.awakened) {
      // Defender builds Storm faster so Z-Vanish / Comeback is always available!
      this.stormGauge = Math.min(100, this.stormGauge + (isHeavy ? 14 : 9));
    }

    const isHeavyBrawlerHit = !!attacker.config.frameData.hasBrawlerArmor;
    vfx.spawnHitSparks(
      this.position.clone().add(new THREE.Vector3(0, 1.6, 0)),
      attacker.config.accentHex,
      isHeavy || isHeavyBrawlerHit ? 16 : 8
    );
    if (isHeavy) {
      vfx.spawnShockwave(this.position, attacker.config.secondaryHex, isHeavyBrawlerHit ? 7.5 : 5.2, 0.42);
      cb.onShake(isHeavyBrawlerHit ? 0.62 : 0.38);
      cb.onHitstop(isHeavyBrawlerHit ? 0.1 : 0.06);
    } else if (isHeavyBrawlerHit) {
      // Even Barba Branca's light swings feel thunderous and heavy!
      vfx.spawnShockwave(this.position, 0xbae6fd, 4.4, 0.3);
      cb.onShake(0.28);
      cb.onHitstop(0.065);
    } else {
      cb.onShake(0.12);
      cb.onHitstop(0.025);
    }
    sound.punch(isHeavy);
    cb.onHit(attacker, this, finalDamage, isHeavy, false, false);
  }

  public clampToArena() {
    const dist = Math.hypot(this.position.x, this.position.z);
    const maxR = ARENA_RADIUS - 1.2;
    if (dist > maxR) {
      const scale = maxR / dist;
      this.position.x *= scale;
      this.position.z *= scale;
    }
  }

  public update(dt: number, vfx: VfxManager, cb: CombatCallbacks, opponent?: Fighter) {
    this.elapsed += dt;

    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.vanishCooldown > 0) this.vanishCooldown = Math.max(0, this.vanishCooldown - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.globalSkillLock > 0) this.globalSkillLock = Math.max(0, this.globalSkillLock - dt);
    if (this.comboResetTimer > 0) this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
    if (this.airSuspendTimer > 0) this.airSuspendTimer = Math.max(0, this.airSuspendTimer - dt);
    if (this.comboRecoveryResetTimer > 0) {
      this.comboRecoveryResetTimer -= dt;
      if (this.comboRecoveryResetTimer <= 0 && this.state !== 'hitstun' && this.state !== 'knockdown') {
        this.hitsTakenInCombo = 0;
      }
    }
    for (let i = 0; i < 4; i++) {
      if (this.skillCooldowns[i] > 0) {
        this.skillCooldowns[i] = Math.max(0, this.skillCooldowns[i] - dt);
      }
    }

    // Hold-to-block auto-engage as soon as fighter can act!
    if (this.wantBlock && !this.isBlocking && this.canAct() && this.guard > 6) {
      this.blockStartTime = this.elapsed;
      this.isBlocking = true;
      this.state = 'block';
    } else if (!this.wantBlock && this.isBlocking) {
      this.isBlocking = false;
      if (this.state === 'block') this.state = this.onGround ? 'idle' : 'jump';
    }

    // Passive guard regeneration
    if (!this.isBlocking && this.guard < this.maxGuard) {
      this.guard = Math.min(this.maxGuard, this.guard + dt * 18);
    }

    // Awakening countdown
    if (this.awakened) {
      this.awakeningTimer -= dt;
      if (this.awakeningTimer <= 0) {
        this.awakened = false;
        this.awakeningTimer = 0;
        this.rig.setAwakened(false);
      }
    }

    // Real Frame Data for Skills: fire Active effect when Skill Startup completes!
    if (this.pendingSkillSlot >= 0 && this.state === 'skill') {
      this.pendingSkillTimer -= dt;
      if (this.pendingSkillTimer <= 0 && opponent) {
        const slotToFire = this.pendingSkillSlot;
        this.pendingSkillSlot = -1;
        this.executeSkillEffect(slotToFire, opponent, vfx, cb);
      }
    }

    if (this.pendingUltTimer > 0) {
      this.pendingUltTimer -= dt;
      if (this.pendingUltTimer <= 0) {
        this.detonateUltimate(vfx, cb);
      }
    }

    // Barba Branca Awakening: Point-blank Quake Grab detonation!
    if (this.pendingGrabTimer > 0) {
      this.pendingGrabTimer -= dt;
      if (this.pendingGrabTimer <= 0 && this.pendingGrabTarget) {
        const target = this.pendingGrabTarget;
        this.pendingGrabTarget = null;
        sound.quake();
        const hitPos = target.position.clone().add(new THREE.Vector3(0, 1.8, 0));
        vfx.spawnQuakeCrack(hitPos, 7.2);
        vfx.spawnShockwave(target.position, 0xe0f2fe, 14, 0.65);
        vfx.spawnHitSparks(hitPos, 0xbae6fd, 26);
        cb.onShake(1.1);
        cb.onHitstop(0.12);
        const dir = target.position.clone().sub(this.position).normalize();
        dir.y = 0.45;
        target.receiveHit(this, Math.round(128 * this.damageMult), dir.multiplyScalar(30), true, vfx, cb);
      }
    }

    // Barba Branca Awakening: Stage 2 of Bisento + Quake combo!
    if (this.pendingBisentoQuakeTimer > 0) {
      this.pendingBisentoQuakeTimer -= dt;
      if (this.pendingBisentoQuakeTimer <= 0 && this.pendingBisentoQuakeTarget) {
        const target = this.pendingBisentoQuakeTarget;
        this.pendingBisentoQuakeTarget = null;
        sound.quake();
        const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        const slamPos = this.position.clone().addScaledVector(forward, 4.5);
        vfx.spawnEarthquakeRocks(slamPos);
        vfx.spawnQuakeCrack(slamPos.clone().add(new THREE.Vector3(0, 1.8, 0)), 6.2);
        vfx.spawnShockwave(slamPos, 0xfbbf24, 15, 0.65);
        cb.onShake(0.95);
        cb.onHitstop(0.09);
        if (slamPos.distanceTo(target.position) <= 11.5) {
          const dir = target.position.clone().sub(this.position).normalize();
          dir.y = 0.6;
          target.receiveHit(this, Math.round(85 * this.damageMult), dir.multiplyScalar(28), true, vfx, cb);
        }
      }
    }

    // Barba Branca: Giro contínuo da Bisento causando dano periódico
    if (this.bisentoSpinTimer > 0) {
      this.bisentoSpinTimer -= dt;
      this.bisentoTickTimer -= dt;
      this.rig.body.rotation.y += dt * 11; // Giro estiloso e contínuo
      if (this.bisentoTickTimer <= 0) {
        this.bisentoTickTimer = 0.34;
        vfx.spawnSlashArc(this.position.clone().add(new THREE.Vector3(0, 1.8, 0)), this.elapsed * 8, 0xfbbf24, 4.8);
        sound.punch(false);
        if (opponent && this.position.distanceTo(opponent.position) <= 8.5) {
          const isFinalTick = this.bisentoSpinTimer <= 0.36;
          const tickDmg = Math.round(20 * this.damageMult);
          const dir = opponent.position.clone().sub(this.position).normalize();
          dir.y = isFinalTick ? 0.35 : 0.12;
          opponent.receiveHit(this, tickDmg, dir.multiplyScalar(isFinalTick ? 22 : 5), isFinalTick, vfx, cb);
        }
      }
      if (this.bisentoSpinTimer <= 0) {
        this.rig.body.rotation.y = 0;
      }
    }

    // Real Frame Data: advance attack timer & trigger Active hitbox when Startup completes!
    if (this.state === 'attack') {
      this.attackElapsed += dt;
      if (!this.attackHitDone && this.attackElapsed >= this.attackStartup && opponent) {
        this.triggerActiveMeleeSwing(opponent, vfx, cb);
      }
    }

    if (this.stateTimer > 0) {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        // Wakeup invulnerability after knockdown so you cannot be infinitely OTG-trapped!
        if (this.state === 'knockdown') {
          this.invulnTimer = Math.max(this.invulnTimer, 0.65);
          this.hitsTakenInCombo = 0;
        }
        if (this.state !== 'block') {
          this.state = this.onGround ? 'idle' : 'jump';
        }
      }
    }

    // Physics integration with Sparking Zero air-combo gravity softening!
    if (!this.onGround) {
      const gravMult = this.airSuspendTimer > 0 ? 0.12 : 1.0;
      this.velocity.y += GRAVITY * gravMult * dt;
    }
    this.position.addScaledVector(this.velocity, dt);

    if (this.state !== 'move' && this.state !== 'dash') {
      const drag = this.onGround ? 10 : 2.8;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, Math.min(1, dt * drag));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, Math.min(1, dt * drag));
    }

    // Ground collision + Downslam Ground Bounce!
    if (this.position.y <= 0) {
      this.position.y = 0;
      if (this.groundBouncePending) {
        this.groundBouncePending = false;
        this.velocity.y = 11.5;
        this.onGround = false;
        vfx.spawnShockwave(this.position, 0xf59e0b, 7, 0.4);
        sound.downslam();
        cb.onShake(0.45);
      } else {
        this.velocity.y = 0;
        if (!this.onGround) {
          this.onGround = true;
          this.jumpsRemaining = 2;
          if (this.state === 'jump') this.state = 'idle';
        }
      }
    }

    this.clampToArena();

    // Update 3D Guard Shield visual
    this.guardShield.visible = this.isBlocking;
    if (this.isBlocking) {
      const guardPct = this.guard / this.maxGuard;
      const mat = this.guardShield.material as THREE.MeshBasicMaterial;
      const isParryWindow = this.elapsed - this.blockStartTime <= 0.28;
      mat.color.setHex(isParryWindow ? 0xfacc15 : guardPct > 0.35 ? 0x38bdf8 : 0xef4444);
      mat.opacity = isParryWindow ? 0.48 : 0.26;
      this.guardShield.rotation.y += dt * 3;
      this.guardShield.scale.setScalar(0.85 + guardPct * 0.25);
    }

    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;
    this.animateRig(dt);
    this.rig.updateVisuals(dt, this.elapsed, this.awakened);
  }

  private animateRig(dt: number) {
    const t = this.elapsed;
    const lerp = Math.min(1, dt * 18);
    const { body, leftArm, rightArm, leftLeg, rightLeg } = this.rig;

    const targetBodyY = this.config.id === 'gojo' && this.awakened ? 0.35 + Math.sin(t * 4) * 0.12 : 0;

    if (this.state === 'move') {
      const swing = Math.sin(t * 15) * 0.78;
      body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY + Math.abs(Math.sin(t * 15)) * 0.1, lerp);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.18, lerp);
      leftLeg.rotation.x = swing;
      rightLeg.rotation.x = -swing;
      leftArm.rotation.x = -swing * 0.7;
      rightArm.rotation.x = swing * 0.7;
    } else if (this.state === 'dash') {
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.42, lerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, 0.85, lerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, 0.85, lerp);
    } else if (this.state === 'attack') {
      const dir = this.comboStep % 2 === 0 ? -1 : 1;
      const inStartup = this.attackElapsed < this.attackStartup;
      const isHeavyBrawler = !!this.config.frameData.hasBrawlerArmor;
      if (inStartup) {
        // Progressive wind-up from 0 -> 1 over Startup frames so slow heavy attacks look genuinely heavy!
        const windProgress = Math.min(1, this.attackElapsed / Math.max(0.05, this.attackStartup));
        const windupAmt = isHeavyBrawler ? 1.45 : 0.75;
        body.rotation.y = -dir * windupAmt * windProgress;
        body.rotation.x = -0.28 * windProgress;
        rightArm.rotation.x = THREE.MathUtils.lerp(-0.25, isHeavyBrawler ? -2.95 : -2.4, windProgress);
        leftArm.rotation.x = THREE.MathUtils.lerp(-0.25, -0.5, windProgress);
      } else {
        // Explosive snap forward into heavy follow-through!
        const followLerp = isHeavyBrawler ? Math.min(1, dt * 13) : lerp * 1.6;
        body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, dir * (isHeavyBrawler ? 1.05 : 0.72), followLerp);
        const tilt = this.comboRoute === 'up' ? -0.22 : this.comboRoute === 'down' ? 0.58 : 0.35;
        body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, tilt, followLerp);
        rightArm.rotation.x = THREE.MathUtils.lerp(
          rightArm.rotation.x,
          this.comboRoute === 'up' ? -2.3 : this.comboRoute === 'down' ? -0.45 : -1.35,
          followLerp * 1.2
        );
        leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -0.85, followLerp);
      }
    } else if (this.state === 'skill' || this.state === 'ultimate' || this.state === 'awakening') {
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, -0.1, lerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -1.5, lerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -1.5, lerp);
    } else if (this.state === 'block') {
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, -0.08, lerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -1.35, lerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -1.35, lerp);
    } else if (this.state === 'hitstun' || this.state === 'knockdown') {
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, this.state === 'knockdown' ? -0.85 : -0.4, lerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -0.5, lerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -0.5, lerp);
    } else {
      body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY + Math.sin(t * 3.5) * 0.05, lerp);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0, lerp);
      body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0, lerp);
      leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, 0, lerp);
      rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0, lerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -0.25, lerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -0.25, lerp);
    }
  }
}

import * as THREE from 'three';
import { ActionState, ComboRoute, ComboStepData, FighterConfig, FighterLoadout, FighterSkin } from './types';
import { applyFighterLoadout, buildFighterRig, FighterRig } from './fighters/models';
import { animateWhitebeardRig } from './fighters/animations';
import { ARENA_RADIUS } from './arena';
import { VfxManager } from './vfx';
import { sound } from './audio';
import { easeInOutCubic, easeOutBack } from './techArt';
import { hitboxIntersectsFighter, segmentHitboxIntersectsFighter } from './hitboxes';

export interface CombatCallbacks {
  onHit: (attacker: Fighter, defender: Fighter, damage: number, isHeavy: boolean, blocked: boolean, parried: boolean) => void;
  onCinematic: (fighter: Fighter, mode: 'awakening' | 'ultimate') => void;
  onFinisherZoom: (attacker: Fighter, defender: Fighter) => void;
  onImpactFrame: (duration?: number) => void;
  onFovKick: (amount: number) => void;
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
  public stormGauge = 0;

  public state: ActionState = 'idle';
  public stateTimer = 0;
  public getupElapsed = 0;
  public readonly getupDuration = 1.1;
  private pendingGetupAfterKnockdown = false;
  public onGround = true;
  public jumpsRemaining = 1;

  // Storm 4 / Demon Slayer Combo, Air Combo, Frame Data & Cancel System
  public comboStep = 0;
  public airComboHits = 0;
  public comboRoute: ComboRoute = 'neutral';
  public comboResetTimer = 0;
  public attackHitDone = false;
  public attackConnected = false;
  public attackElapsed = 0;
  public attackStartup = 0.1;
  public attackDuration = 0.26;
  public currentAttackStep: ComboStepData | null = null;
  private bufferedM1Timer = 0;
  private bufferedM1Route: ComboRoute = 'neutral';
  public airSuspendTimer = 0; // keeps airborne fighters floating briefly during air combos
  public groundBouncePending = false;

  public dashCooldown = 0;
  public vanishCooldown = 0;
  public wallSplatCooldown = 0;
  public invulnTimer = 0;
  public globalSkillLock = 0;

  // Sparking Zero Anti-Infinite & Combo Scaling
  public hitsTakenInCombo = 0;
  public comboRecoveryResetTimer = 0;

  // Responsive hold-to-block + Anti-Spam Parry timing
  public wantBlock = false;
  public blockStartTime = -10;
  public parryCooldown = 0;
  public isBlocking = false;
  public counterWindowTimer = 0;
  public guestParryWindow = false;

  public skillCooldowns = [0, 0, 0, 0];
  public awakened = false;
  public awakeningTimer = 0;
  public stormExhaustionTimer = 0;
  private pendingUltIsTrue = false;

  public activeSkillId = '';
  public skillElapsed = 0;
  public skillStartup = 0.3;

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
  public guestBisentoSpinning = false;
  private elapsed = 0;

  public isBisentoSpinning(): boolean {
    return this.bisentoSpinTimer > 0;
  }

  public resetForTraining(startPos: THREE.Vector3, opponent: Fighter) {
    this.position.copy(startPos);
    this.velocity.set(0, 0, 0);
    this.hp = this.maxHp;
    this.guard = this.maxGuard;
    this.state = 'idle';
    this.stateTimer = 0;
    this.onGround = true;
    this.jumpsRemaining = 1;
    this.comboStep = 0;
    this.airComboHits = 0;
    this.comboResetTimer = 0;
    this.attackHitDone = false;
    this.attackConnected = false;
    this.attackElapsed = 0;
    this.currentAttackStep = null;
    this.bufferedM1Timer = 0;
    this.airSuspendTimer = 0;
    this.groundBouncePending = false;
    this.dashCooldown = 0;
    this.vanishCooldown = 0;
    this.wallSplatCooldown = 0;
    this.invulnTimer = 0;
    this.globalSkillLock = 0;
    this.hitsTakenInCombo = 0;
    this.comboRecoveryResetTimer = 0;
    this.isBlocking = false;
    this.wantBlock = false;
    this.counterWindowTimer = 0;
    this.parryCooldown = 0;
    this.skillCooldowns = [0, 0, 0, 0];
    this.activeSkillId = '';
    this.skillElapsed = 0;
    this.pendingSkillSlot = -1;
    this.pendingSkillTimer = 0;
    this.pendingUltTimer = 0;
    this.pendingUltTarget = null;
    this.pendingGrabTimer = 0;
    this.pendingGrabTarget = null;
    this.pendingBisentoQuakeTimer = 0;
    this.pendingBisentoQuakeTarget = null;
    this.pendingGetupAfterKnockdown = false;
    this.bisentoSpinTimer = 0;
    this.rig.body.rotation.y = 0;
    this.faceTarget(opponent);
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;
  }

  public prepareForRoundTransition(isLoser: boolean) {
    this.hp = this.maxHp;
    this.guard = this.maxGuard;
    this.awakened = false;
    this.awakeningTimer = 0;
    this.stormExhaustionTimer = 0;
    this.pendingUltIsTrue = false;
    this.guestBisentoSpinning = false;
    this.rig.setAwakened(false);

    this.comboStep = 0;
    this.airComboHits = 0;
    this.comboResetTimer = 0;
    this.attackHitDone = false;
    this.attackConnected = false;
    this.attackElapsed = 0;
    this.currentAttackStep = null;
    this.bufferedM1Timer = 0;
    this.airSuspendTimer = 0;
    this.groundBouncePending = false;
    this.hitsTakenInCombo = 0;
    this.comboRecoveryResetTimer = 0;
    this.isBlocking = false;
    this.wantBlock = false;
    this.counterWindowTimer = 0;
    this.skillCooldowns = [0, 0, 0, 0];
    this.activeSkillId = '';
    this.skillElapsed = 0;
    this.pendingSkillSlot = -1;
    this.pendingSkillTimer = 0;
    this.pendingUltTimer = 0;
    this.pendingUltTarget = null;
    this.pendingGrabTimer = 0;
    this.pendingGrabTarget = null;
    this.pendingBisentoQuakeTimer = 0;
    this.pendingBisentoQuakeTarget = null;
    this.bisentoSpinTimer = 0;
    this.rig.body.rotation.y = 0;
    this.invulnTimer = 3.0;

    if (isLoser) {
      // Cai para trás, fica estendido no chão e depois levanta
      this.state = 'knockdown';
      this.stateTimer = 1.5;
      this.pendingGetupAfterKnockdown = true;
      this.getupElapsed = 0;
      this.onGround = false;
      this.velocity.set(-Math.sin(this.yaw) * 9, 5.5, -Math.cos(this.yaw) * 9);
    } else {
      this.pendingGetupAfterKnockdown = false;
      this.state = this.onGround ? 'idle' : 'jump';
      this.stateTimer = 0;
      this.velocity.set(0, 0, 0);
    }
  }

  constructor(
    slotIndex: number,
    config: FighterConfig,
    scene: THREE.Scene,
    startPos: THREE.Vector3,
    skin: FighterSkin = 'default',
    loadout?: FighterLoadout
  ) {
    this.slotIndex = slotIndex;
    this.config = config;
    this.hp = config.maxHp;
    this.maxHp = config.maxHp;
    this.rig = buildFighterRig(config.id, config.scale, skin);
    applyFighterLoadout(this.rig, loadout);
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

  public externalDamageMult = 1.0;

  public get damageMult(): number {
    return (this.awakened ? this.config.awakening.damageMult : 1.0) * this.externalDamageMult;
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

  public get activeUltimate() {
    const useTrue = this.awakened || (this.state === 'ultimate' && this.pendingUltIsTrue);
    return useTrue && this.config.awakenedUltimate
      ? this.config.awakenedUltimate
      : this.config.ultimate;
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

  public isParryWindowActive(): boolean {
    return this.isBlocking && this.elapsed - this.blockStartTime <= 0.15;
  }

  public canComboCancel(target: 'm1' | 'skill' | 'dash' | 'jump' | 'ultimate' | 'awakening'): boolean {
    if (this.state === 'skill') return target !== 'm1' && this.stateTimer < 0.28;
    if (this.state !== 'attack' || !this.currentAttackStep?.cancelWindow) return false;

    const window = this.currentAttackStep.cancelWindow;
    const elapsedAfterStartup = this.attackElapsed - this.attackStartup;
    const targetAllowed =
      (target === 'skill' && window.toSkill) ||
      (target === 'dash' && window.toDash) ||
      (target === 'm1' && window.toM1);
    return (
      !!targetAllowed &&
      elapsedAfterStartup >= window.afterStartup &&
      elapsedAfterStartup <= window.afterStartup + window.duration &&
      (!window.requiresHit || this.attackConnected)
    );
  }

  public setBlocking(active: boolean) {
    if (!active) {
      this.wantBlock = false;
      if (this.isBlocking) {
        this.isBlocking = false;
        if (this.state === 'block') this.state = this.onGround ? 'idle' : 'jump';
      }
      return;
    }

    if (!this.canAct() || this.guard <= 6) {
      this.wantBlock = false;
      return;
    }

    this.wantBlock = true;
    if (!this.isBlocking) {
      if (this.parryCooldown <= 0) {
        this.blockStartTime = this.elapsed;
        this.parryCooldown = 0.65;
        this.guard = Math.max(0, this.guard - 8);
      } else {
        this.blockStartTime = this.elapsed - 1.0;
      }
      this.isBlocking = true;
      this.state = 'block';
    }
  }

  public move(moveDir: THREE.Vector3, dt: number, opponent: Fighter, lockedOn: boolean) {
    if (!this.canAct() || this.isBlocking) return;
    // Grounded movement (Storm 4 / Demon Slayer): committed jump arc with minimal air drift!
    if (!this.onGround) {
      if (moveDir.lengthSq() > 0.001) {
        moveDir.normalize();
        const airSpeed = this.config.moveSpeed * 0.25;
        this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, moveDir.x * airSpeed, Math.min(1, dt * 2.2));
        this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, moveDir.z * airSpeed, Math.min(1, dt * 2.2));
      }
      if (lockedOn) this.faceTarget(opponent);
      return;
    }

    const speed = this.config.moveSpeed * this.speedMult;
    if (moveDir.lengthSq() > 0.001) {
      moveDir.normalize();
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, moveDir.x * speed, Math.min(1, dt * 18));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, moveDir.z * speed, Math.min(1, dt * 18));
      if (!lockedOn) {
        this.yaw = Math.atan2(moveDir.x, moveDir.z);
      } else {
        this.faceTarget(opponent);
      }
      this.state = 'move';
    } else {
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, Math.min(1, dt * 16));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, Math.min(1, dt * 16));
      if (lockedOn) this.faceTarget(opponent);
      if (this.state === 'move') this.state = 'idle';
    }
  }

  public jump() {
    if ((!this.canAct() && !this.canComboCancel('jump')) || this.isBlocking) return;
    if (this.onGround && this.jumpsRemaining > 0) {
      this.velocity.y = 16.2;
      this.onGround = false;
      this.jumpsRemaining = 0;
      this.state = 'jump';
      this.stateTimer = 0;
      sound.dash();
    }
  }

  /**
   * Naruto Storm 4 / Demon Slayer Grounded Dash, Sidestep, Dash-Cancel & Launch Air Chase!
   * (No free flight and no DBZ Z-Vanish teleport.)
   */
  public dash(dir: THREE.Vector3, opponent: Fighter, vfx: VfxManager, _cb?: CombatCallbacks, lateralInput = 0) {
    if (this.state === 'ultimate' || this.state === 'awakening') return;

    const isCancel = this.canComboCancel('dash');
    if (!this.canAct() && !isCancel) return;
    if (isCancel && this.stormGauge < 10) return;
    if (this.dashCooldown > 0 && !isCancel) return;

    if (isCancel) {
      this.stormGauge -= 10;
    }

    this.isBlocking = false;
    this.wantBlock = false;
    this.state = 'dash';
    this.stateTimer = 0.22;
    this.dashCooldown = this.awakened ? 0.75 : 1.05;
    this.invulnTimer = 0.14;

    const toOpp = opponent.position.clone().sub(this.position);
    const distToOpp = toOpp.length();

    // Crisp lateral Sidestep Dodge (Storm 4 / Demon Slayer style!)
    if (Math.abs(lateralInput) > 0.5 && dir.lengthSq() > 0.01 && !isCancel) {
      const sideDir = dir.clone().normalize();
      this.velocity.x = sideDir.x * 30 * this.speedMult;
      this.velocity.z = sideDir.z * 30 * this.speedMult;
      this.faceTarget(opponent);
      vfx.spawnAfterimage(this.position, this.yaw, this.config.accentHex);
      sound.dash();
      return;
    }

    // Air Chase ONLY when opponent was launched into the air! Otherwise grounded Chakra Dash.
    const opponentLaunched = opponent.position.y > 2.2 && (opponent.state === 'hitstun' || opponent.state === 'knockdown');
    if (isCancel || dir.lengthSq() < 0.01 || (opponentLaunched && distToOpp < 24)) {
      const flatChase = toOpp.clone().setY(0).normalize();
      const chaseSpeed = (isCancel ? 38 : 34) * this.speedMult;
      this.velocity.x = flatChase.x * chaseSpeed;
      this.velocity.z = flatChase.z * chaseSpeed;
      if (opponentLaunched && opponent.position.y > this.position.y + 1.0) {
        this.velocity.y = Math.min(20, (opponent.position.y - this.position.y) * 4.0 + 5);
        this.onGround = false;
        this.airSuspendTimer = 0.35;
      }
      this.faceTarget(opponent);
      if (isCancel) {
        this.comboStep = 0;
        this.comboResetTimer = 1.2;
      }
    } else {
      const dashDir = dir.clone().setY(0).normalize();
      this.yaw = Math.atan2(dashDir.x, dashDir.z);
      this.velocity.x = dashDir.x * 33 * this.speedMult;
      this.velocity.z = dashDir.z * 33 * this.speedMult;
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
  public attackM1(opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks, route: ComboRoute = 'neutral') {
    if (this.isBlocking) return;
    const isM1Cancel = this.canComboCancel('m1');
    const canExtendFromSkill = this.state === 'skill' && this.stateTimer < 0.18;
    if (this.state === 'attack' && !isM1Cancel) {
      if (this.currentAttackStep?.cancelWindow?.toM1 && this.bufferedM1Timer <= 0) {
        this.bufferedM1Timer = 0.2;
        this.bufferedM1Route = route;
      }
      return;
    }
    if (!this.canAct() && !isM1Cancel && !canExtendFromSkill) return;

    this.faceTarget(opponent);
    this.wantBlock = false;
    const isGuardCounter = this.counterWindowTimer > 0;
    this.counterWindowTimer = 0;
    if (isGuardCounter) cb.onToast('CONTRA-ATAQUE!', '#38bdf8');

    if (isM1Cancel) {
      this.comboStep = Math.min(4, this.comboStep + 1);
    } else if (canExtendFromSkill) {
      this.comboStep = 1;
    } else {
      this.comboStep = 1;
    }
    if (this.comboStep === 1) this.comboRoute = route;
    const activeRoute = this.config.attackRoutes[this.comboRoute];
    this.currentAttackStep = activeRoute.steps[this.comboStep - 1];
    const fd = this.config.frameData;
    const isFinisher = this.comboStep === 4;
    const speedDiv = this.awakened ? 1.08 : 1.0;

    this.attackStartup =
      (isFinisher ? fd.heavyStartup : fd.lightStartup) *
      this.currentAttackStep.startupMultiplier / speedDiv *
      (isGuardCounter ? 0.8 : 1);
    this.attackDuration =
      (isFinisher ? fd.heavyTotal : fd.lightTotal) *
      this.currentAttackStep.totalMultiplier / speedDiv;
    this.attackElapsed = 0;

    this.comboResetTimer = Math.max(1.4, this.attackDuration + 0.85);
    this.state = 'attack';
    this.stateTimer = this.attackDuration;
    this.attackHitDone = false;
    this.attackConnected = false;

    // Do NOT freeze/float in mid-air on whiff — air suspension only triggers when an air hit CONNECTS!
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
    const stepData = this.currentAttackStep;
    if (!stepData) return;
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
    const isWbQuakePunch = this.config.id === 'whitebeard' && this.comboStep === 3;
    if (isWbQuakePunch) {
      // Hit 3 of Whitebeard's M1: Iconic Left-Handed Gura-Gura Air-Shatter Punch!
      vfx.spawnQuakeCrack(swingPos, 3.1);
      sound.quake();
    } else {
      const arcScale = (this.config.id === 'whitebeard' ? 1.35 : 1.0) * (isFinisher ? 3.5 : 2.1);
      vfx.spawnSlashArc(swingPos, this.yaw, swingColor, arcScale);
      // Tactile air whoosh (+ metallic Murakumogiri steel ring on Whitebeard Bisento swings!)
      sound.swing(isFinisher || this.config.id === 'whitebeard', this.config.id === 'whitebeard');
    }

    const range = fd.meleeRange * (isFinisher ? 1.18 : 1.0);
    const attackHitbox = {
      shape: 'capsule' as const,
      radius: stepData.hitboxRadius,
      range,
    };
    if (
      hitboxIntersectsFighter(
        attackHitbox,
        this.position,
        this.yaw,
        this.config.scale,
        opponent.position,
        opponent.config.scale
      )
    ) {
      if (isFinisher && this.comboRoute === 'up') {
        sound.launch();
      } else if (isFinisher && this.comboRoute === 'down') {
        sound.downslam();
      }

      const dmg = Math.round(this.config.attackDamage * (isFinisher ? 1.7 : 1.0) * this.damageMult);
      const flatDir = new THREE.Vector3(
        opponent.position.x - this.position.x,
        0,
        opponent.position.z - this.position.z
      ).normalize();

      let impulse: THREE.Vector3;
      // Storm 4 / Demon Slayer Air Combo: after 2 air hits, the 3rd air hit automatically slams enemy to the ground!
      const isAirGroundFinisher = !this.onGround && this.airComboHits >= 2;
      if (!this.onGround) {
        this.airComboHits++;
      }

      if (isAirGroundFinisher) {
        impulse = new THREE.Vector3(flatDir.x * 8, -32, flatDir.z * 8);
        this.airSuspendTimer = 0;
        this.airComboHits = 0;
        vfx.spawnShockwave(opponent.position, this.config.secondaryHex, 8.5, 0.45);
        sound.downslam();
        cb.onFinisherZoom(this, opponent);
      } else if (isFinisher && this.comboRoute === 'up') {
        impulse = new THREE.Vector3(flatDir.x * stepData.knockbackX, stepData.knockbackY, flatDir.z * stepData.knockbackX);
      } else if (isFinisher && this.comboRoute === 'down') {
        impulse = new THREE.Vector3(flatDir.x * stepData.knockbackX, stepData.knockbackY, flatDir.z * stepData.knockbackX);
        vfx.spawnShockwave(opponent.position, 0xf59e0b, 8.5, 0.45);
        cb.onFinisherZoom(this, opponent);
      } else if (isFinisher) {
        // Dramatic M1 Finisher with Storm 4 / Demon Slayer Camera Zoom + Signature Blast!
        impulse = new THREE.Vector3(flatDir.x * stepData.knockbackX, stepData.knockbackY, flatDir.z * stepData.knockbackX);
        const hitPos = opponent.position.clone().add(new THREE.Vector3(0, 1.6, 0));
        if (this.config.id === 'whitebeard') {
          vfx.spawnQuakeCrack(hitPos, 5.2);
        } else {
          vfx.spawnShockwave(hitPos, this.config.secondaryHex, 9.5, 0.45);
        }
        vfx.spawnHitSparks(hitPos, this.config.accentHex, 22);
        cb.onFinisherZoom(this, opponent);
      } else {
        impulse = new THREE.Vector3(flatDir.x * stepData.knockbackX, !opponent.onGround ? 2.5 : stepData.knockbackY, flatDir.z * stepData.knockbackX);
        if (!this.onGround) {
          this.airSuspendTimer = 0.26;
          this.velocity.y = Math.max(this.velocity.y, 0.8);
        }
        if (!opponent.onGround) {
          opponent.airSuspendTimer = 0.32;
        }
      }

      const hitResult = opponent.receiveHit(
        this,
        dmg,
        impulse,
        isFinisher || isAirGroundFinisher,
        vfx,
        cb,
        false,
        {
          guardDamage: Math.round(
            (isFinisher ? fd.guardDamageHeavy : fd.guardDamageLight) * stepData.guardDamageMultiplier
          ),
          hitstun:
            (isFinisher || isAirGroundFinisher ? 0.72 : fd.hitstunLight) *
            stepData.hitstunMultiplier,
          blockRecovery: stepData.blockRecovery,
          blockPushback: stepData.blockPushback,
        }
      );
      this.attackConnected = hitResult === 'hit';
      if (hitResult === 'hit') {
        if (isAirGroundFinisher || (isFinisher && this.comboRoute === 'down')) {
          opponent.groundBouncePending = true;
        }
        if (isFinisher && this.comboRoute === 'up') opponent.airSuspendTimer = 0.15;
      }

      // Gojo Awakening Finisher: KOKUSEN (Black Flash!) — only on clean unblocked/unparried hit!
      if (this.config.id === 'gojo' && this.awakened && isFinisher && hitResult === 'hit') {
        const hitPos = opponent.position.clone().add(new THREE.Vector3(0, 1.6, 0));
        vfx.spawnBlackFlashRays(hitPos);
        sound.blackFlash();
        cb.onImpactFrame(0.075);
        cb.onFovKick(14);
        cb.onShake(0.95);
        cb.onHitstop(0.14);
        cb.onToast('KOKUSEN! (BLACK FLASH)', '#ef4444');
        const bonus = Math.round(48 * this.damageMult);
        opponent.hp = Math.max(0, opponent.hp - bonus);
        cb.onHit(this, opponent, bonus, true, false, false);
      }
      if (hitResult === 'ignored') {
        this.stateTimer += stepData.whiffRecovery;
      }
    } else {
      this.stateTimer += stepData.whiffRecovery;
    }
  }

  public useSkill(slot: number, opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks) {
    if (slot < 0 || slot > 3) return;
    if (this.isBlocking) return;
    if (this.globalSkillLock > 0) return;
    const isCancel = this.canComboCancel('skill');
    if (!this.canAct() && !isCancel) return;
    if (this.skillCooldowns[slot] > 0) return;

    const skill = this.activeSkills[slot];
    const isGuardCounter = this.counterWindowTimer > 0;
    const skillStartup = skill.startup * (isGuardCounter ? 0.8 : 1);
    this.counterWindowTimer = 0;
    if (isGuardCounter) cb.onToast('CONTRA-ATAQUE!', '#38bdf8');
    this.skillCooldowns[slot] = skill.cooldown * this.cooldownMult;
    this.globalSkillLock = 0.9;
    this.faceTarget(opponent);
    this.wantBlock = false;

    // Real Skill Frame Data: Startup wind-up -> Active execution -> Recovery!
    this.state = 'skill';
    this.activeSkillId = skill.id;
    this.skillElapsed = 0;
    this.skillStartup = skillStartup;
    this.pendingSkillSlot = slot;
    this.pendingSkillTimer = skillStartup;
    this.stateTimer = skillStartup + skill.recovery;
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
    const skillHitsTarget = () =>
      hitboxIntersectsFighter(
        skill.hitbox,
        this.position,
        this.yaw,
        this.config.scale,
        opponent.position,
        opponent.config.scale
      );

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
            radius: skill.projectileRadius ?? 1.75,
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
          const targetPos = this.position.clone().addScaledVector(forward, 2.5);
          vfx.spawnShockwave(this.position, 0x38bdf8, 3.8, 0.25);
          vfx.spawnShockwave(opponent.position, 0x38bdf8, 5.2, 0.3);
          vfx.spawnHitSparks(opponent.position.clone().add(new THREE.Vector3(0, 1.5, 0)), 0x38bdf8, 12);
          if (skillHitsTarget() && opponent.invulnTimer <= 0) {
            const pullVec = targetPos.clone().sub(opponent.position).setY(0);
            const pullDist = pullVec.length();
            if (pullDist > 0.2) {
              pullVec.normalize();
              const pullSpeed = Math.min(24, pullDist * 2.4);
              if (opponent.isBlocking) {
                opponent.velocity.x = pullVec.x * (pullSpeed * 0.4);
                opponent.velocity.z = pullVec.z * (pullSpeed * 0.4);
                sound.block();
              } else {
                opponent.velocity.x = pullVec.x * pullSpeed;
                opponent.velocity.z = pullVec.z * pullSpeed;
                opponent.velocity.y = 0;
                opponent.state = 'hitstun';
                opponent.stateTimer = 0.34;
                cb.onToast('AZUL: ATRAÇÃO!', '#38bdf8');
              }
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
          radius: skill.projectileRadius ?? 1.35,
          damage: dmg,
          knockback: 28,
          maxAge: skill.range / 38,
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

          if (skillHitsTarget()) {
            const slamDmg = Math.round(dmg * 1.25);
            opponent.groundBouncePending = true;
            opponent.receiveHit(this, slamDmg, new THREE.Vector3(0, -28, 0), true, vfx, cb);
          }
        } else {
          // VARIAÇÃO TERRESTRE: Teleporte nas costas com golpe extensor
          const behind = new THREE.Vector3(Math.sin(opponent.yaw), 0, Math.cos(opponent.yaw)).multiplyScalar(-2.4);
          this.position.copy(opponent.position).add(behind);
          this.position.y = Math.max(0, opponent.position.y);
          this.clampToArena();
          this.faceTarget(opponent);
          vfx.spawnShockwave(this.position, 0x818cf8, 5, 0.35);
          if (skillHitsTarget()) {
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
          const beamRange = skill.hitbox.shape === 'capsule' ? skill.hitbox.range : skill.range;
          vfx.spawnPurpleErasureTrail(spawnPos, shootDir, beamRange, 0.85);
          cb.onToast('KYOSHIKI: MURASAKI!', '#d8b4fe');

          const beamEnd = spawnPos.clone().addScaledVector(shootDir, beamRange);
          if (
            skill.hitbox.shape === 'capsule' &&
            segmentHitboxIntersectsFighter(
              spawnPos,
              beamEnd,
              skill.hitbox.radius,
              opponent.position,
              opponent.config.scale
            )
          ) {
              const knock = shootDir.clone();
              knock.y = 0.35;
              opponent.receiveHit(this, dmg, knock.multiplyScalar(36), true, vfx, cb);
          }
        } else {
          // BASE: Vazio Roxo esférico clássico
          sound.ultimate();
          vfx.spawnShockwave(this.position, 0xa855f7, 7, 0.5);
          vfx.spawnProjectile({
            ownerId: this.slotIndex,
            position: spawnPos,
            velocity: toOpponent.multiplyScalar(31),
            radius: skill.projectileRadius ?? skill.hitbox.radius,
            damage: dmg,
            knockback: 32,
            maxAge: skill.range / 31,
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
          radius: skill.projectileRadius ?? skill.hitbox.radius,
          damage: dmg,
          knockback: 24,
          maxAge: skill.range / 25,
          color: 0xbae6fd,
          kind: 'orb',
        });
        cb.onShake(0.45);
        break;
      }
      case 'bisento_spin': {
        sound.punch(true);
        this.stateTimer = 0.45;
        this.bisentoSpinTimer = 1.35;
        this.bisentoTickTimer = 0;
        vfx.spawnShockwave(this.position, 0xfbbf24, 9.5, 0.55);
        break;
      }
      case 'seaquake': {
        sound.quake();
        this.stateTimer = 0.58;
        vfx.spawnEarthquakeRocks(this.position);
        cb.onShake(0.8);
        if (skillHitsTarget()) {
          const dir = opponent.position.clone().sub(this.position).normalize();
          dir.y = 0.68;
          opponent.receiveHit(this, dmg, dir.multiplyScalar(22), true, vfx, cb);
        }
        break;
      }
      case 'air_shatter': {
        sound.quake();
        this.stateTimer = 0.55;
        if (skillHitsTarget()) {
          const targetPos = opponent.position.clone().add(new THREE.Vector3(0, 1.5, 0));
          vfx.spawnQuakeCrack(targetPos, 5.2);
          vfx.spawnShockwave(opponent.position, 0xffffff, 11, 0.6);
          cb.onShake(0.8);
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
        if (skillHitsTarget()) {
          const dir = opponent.position.clone().sub(this.position).normalize();
          dir.y = 0.12;
          const hitResult = opponent.receiveHit(this, dmg, dir.multiplyScalar(7), false, vfx, cb);
          if (hitResult === 'hit') {
            opponent.state = 'hitstun';
            opponent.stateTimer = 1.05; // Stun equilibrado do Haki do Rei (respeita Block, Parry e Invuln!)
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
            radius: skill.projectileRadius ?? skill.hitbox.radius,
            damage: Math.round(dmg * 0.55),
            knockback: 24,
            maxAge: skill.range / 25,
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
        if (skillHitsTarget()) {
          // Snap right in front of the opponent for a true Marineford Quake Grab!
          const toMe = this.position.clone().sub(opponent.position).setY(0);
          if (toMe.lengthSq() < 0.01) toMe.set(0, 0, -1);
          toMe.normalize();
          this.position.copy(opponent.position).addScaledVector(toMe, 2.4);
          this.clampToArena();
          this.faceTarget(opponent);
          this.velocity.set(0, 0, 0);

          if (opponent.invulnTimer > 0) {
            // Respect wakeup/recovery invulnerability — cannot OTG-loop!
            break;
          } else if (opponent.isBlocking) {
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
        if (skillHitsTarget()) {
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
        this.invulnTimer = 0.12;
        vfx.spawnAfterimage(this.position, this.yaw, 0x10b981);
        vfx.spawnProjectile({
          ownerId: this.slotIndex,
          position: spawnPos,
          velocity: toOpponent.multiplyScalar(32),
          radius: skill.projectileRadius ?? skill.hitbox.radius,
          damage: dmg,
          knockback: 18,
          maxAge: skill.range / 32,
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
            radius: skill.projectileRadius ?? skill.hitbox.radius,
            damage: Math.round(dmg * 0.52),
            knockback: 10,
            maxAge: skill.range / 34,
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
        if (skillHitsTarget()) {
          opponent.receiveHit(this, dmg, new THREE.Vector3(forward.x * 7, 23, forward.z * 7), true, vfx, cb);
        }
        break;
      }
      case 'drill_barrage': {
        sound.drill();
        vfx.spawnGroundDrills(opponent.position, 0x10b981, 7);
        vfx.spawnShockwave(opponent.position, 0x34d399, 9, 0.55);
        cb.onShake(0.6);
        if (skillHitsTarget()) {
          opponent.receiveHit(this, dmg, new THREE.Vector3(0, 19, 0), true, vfx, cb);
        }
        break;
      }

      // === SIMON AWAKENING SKILLS (TENGEN TOPPA / ARC-GURREN) ===
      case 'lagann_impact': {
        sound.drill();
        this.velocity.x = forward.x * 40;
        this.velocity.z = forward.z * 40;
        this.invulnTimer = 0.1;
        vfx.spawnAfterimage(this.position, this.yaw, 0x10b981);
        vfx.spawnShockwave(this.position, 0x34d399, 8.5, 0.45);
        vfx.spawnCraterDecal(this.position, 6.0, 4.0);
        cb.onFovKick(10);
        vfx.spawnProjectile({
          ownerId: this.slotIndex,
          position: spawnPos,
          velocity: toOpponent.multiplyScalar(36),
          radius: skill.projectileRadius ?? skill.hitbox.radius,
          damage: dmg,
          knockback: 24,
          maxAge: skill.range / 36,
          color: 0x10b981,
          piercing: false,
          kind: 'drill',
        });
        break;
      }
      case 'spiral_boomerang': {
        sound.drill();
        for (const side of [-1, 1]) {
          const arcDir = toOpponent.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), side * 0.22);
          vfx.spawnProjectile({
            ownerId: this.slotIndex,
            position: spawnPos,
            velocity: arcDir.multiplyScalar(34),
            radius: skill.projectileRadius ?? skill.hitbox.radius,
            damage: Math.round(dmg * 0.55),
            knockback: 16,
            maxAge: skill.range / 34,
            color: 0xf43f5e,
            kind: 'slash',
          });
        }
        cb.onShake(0.45);
        break;
      }
      case 'tengen_upper': {
        sound.launch();
        this.velocity.y = 20;
        this.velocity.x = forward.x * 16;
        this.velocity.z = forward.z * 16;
        this.onGround = false;
        vfx.spawnShockwave(this.position, 0x34d399, 9.5, 0.5);
        vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 2, 0)), 0x10b981, 24);
        cb.onFovKick(10);
        if (skillHitsTarget()) {
          opponent.receiveHit(this, dmg, new THREE.Vector3(forward.x * 8, 25, forward.z * 8), true, vfx, cb);
        }
        break;
      }
      case 'arc_gurren_barrage': {
        sound.drill();
        sound.quake();
        vfx.spawnGroundDrills(opponent.position, 0x10b981, 9);
        vfx.spawnShockwave(opponent.position, 0x34d399, 13, 0.65);
        cb.onShake(0.85);
        cb.onFovKick(12);
        if (skillHitsTarget()) {
          opponent.receiveHit(this, dmg, new THREE.Vector3(0, 22, 0), true, vfx, cb);
        }
        break;
      }
    }
  }

  public activateAwakening(vfx: VfxManager, cb: CombatCallbacks): boolean {
    if (this.awakened || this.stormGauge < 100 || (!this.canAct() && !this.canComboCancel('awakening'))) return false;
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
    if (!this.canAct() && !this.canComboCancel('ultimate')) return false;

    const isTrueUlt = this.awakened;
    if (!isTrueUlt && this.stormGauge < 50) return false;

    if (isTrueUlt) {
      // CASH-OUT: encerra o Awakening imediatamente e aplica Exaustão pós-Ult
      this.awakened = false;
      this.awakeningTimer = 0;
      this.rig.setAwakened(false);
      this.stormExhaustionTimer = 4.5;
    } else {
      // Ult Base custa 50% da barra de Storm
      this.stormGauge = Math.max(0, this.stormGauge - 50);
    }

    this.pendingUltIsTrue = isTrueUlt;
    this.faceTarget(opponent);
    this.state = 'ultimate';
    this.activeSkillId = 'ultimate';
    this.skillElapsed = 0;
    this.skillStartup = isTrueUlt ? 1.1 : 0.45;
    this.stateTimer = isTrueUlt ? 1.85 : 1.0;
    this.invulnTimer = isTrueUlt ? 2.0 : 1.05;
    this.velocity.set(0, 0, 0);

    sound.ultimateStart(this.config.id);
    cb.onCinematic(this, 'ultimate');
    cb.onShake(isTrueUlt ? 0.9 : 0.55);

    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));

    if (!isTrueUlt) {
      // === ULTIMATES BASE (50% STORM — rápidas, táticas e comboáveis) ===
      if (this.config.id === 'gojo') {
        // Domínio 0.2s: flash rápido que paralisa em raio médio
        vfx.spawnUnlimitedVoid(this.position, 1.3);
        vfx.spawnShockwave(this.position, 0x38bdf8, 12, 0.45);
        if (
          !opponent.isBlocking &&
          opponent.invulnTimer <= 0 &&
          hitboxIntersectsFighter(
            this.config.ultimate.hitbox,
            this.position,
            this.yaw,
            this.config.scale,
            opponent.position,
            opponent.config.scale
          )
        ) {
          opponent.state = 'hitstun';
          opponent.stateTimer = 0.95;
          opponent.velocity.set(0, 0, 0);
        }
      } else if (this.config.id === 'whitebeard') {
        // Fratura de Marineford: passo à frente + bolha sísmica
        this.velocity.x = forward.x * 26;
        this.velocity.z = forward.z * 26;
        vfx.spawnQuakeCrack(this.position.clone().add(new THREE.Vector3(0, 2.2, 0)), 4.5);
        vfx.spawnShockwave(this.position, 0xbae6fd, 9, 0.45);
      } else if (this.config.id === 'simon') {
        // Full Drillized: dash perfurante em alta velocidade
        this.velocity.x = forward.x * 38;
        this.velocity.z = forward.z * 38;
        vfx.spawnAfterimage(this.position, this.yaw, 0x10b981);
        vfx.spawnShockwave(this.position, 0x34d399, 9, 0.45);
      } else {
        // Itadori Base Ult: investida Kokusen
        this.velocity.x = forward.x * 32;
        this.velocity.z = forward.z * 32;
        vfx.spawnAfterimage(this.position, this.yaw, 0xef4444);
        vfx.spawnShockwave(this.position, 0xef4444, 9, 0.45);
      }
      this.pendingUltTimer = 0.5;
    } else {
      // === TRUE ULTIMATES (AWAKENING CASH-OUT — cinematográficas e massivas) ===
      if (this.config.id === 'gojo') {
        vfx.spawnUnlimitedVoid(this.position, 4.5);
        if (
          !opponent.isBlocking &&
          opponent.invulnTimer <= 0 &&
          hitboxIntersectsFighter(
            this.config.awakenedUltimate?.hitbox ?? this.config.ultimate.hitbox,
            this.position,
            this.yaw,
            this.config.scale,
            opponent.position,
            opponent.config.scale
          )
        ) {
          opponent.state = 'hitstun';
          opponent.stateTimer = 1.8;
          opponent.velocity.set(0, 0, 0);
        }
      } else if (this.config.id === 'whitebeard') {
        vfx.spawnQuakeCrack(this.position.clone().add(new THREE.Vector3(0, 3, 0)), 6);
        vfx.spawnShockwave(this.position, 0x38bdf8, 16, 0.9);
        vfx.spawnTwinTsunamis(opponent.position, ARENA_RADIUS);
      } else if (this.config.id === 'simon') {
        this.velocity.y = 14;
        this.onGround = false;
        const topPos = this.position.clone().add(new THREE.Vector3(0, 10, 0));
        vfx.spawnGigaDrill(topPos, opponent.position.clone().add(new THREE.Vector3(0, 1.5, 0)));
      } else {
        // Sukuna: Santuário Malevolente
        vfx.spawnConquerorHaki(this.position, 22);
        vfx.spawnShockwave(opponent.position, 0xdc2626, 18, 0.9);
      }
      this.pendingUltTimer = 1.15;
    }

    this.pendingUltTarget = opponent;
    return true;
  }

  private detonateUltimate(vfx: VfxManager, cb: CombatCallbacks) {
    const target = this.pendingUltTarget;
    this.pendingUltTarget = null;
    if (!target) return;

    const isTrueUlt = this.pendingUltIsTrue;
    const ultDef = isTrueUlt && this.config.awakenedUltimate ? this.config.awakenedUltimate : this.config.ultimate;
    const dmg = ultDef.damage;

    if (
      !hitboxIntersectsFighter(
        ultDef.hitbox,
        this.position,
        this.yaw,
        this.config.scale,
        target.position,
        target.config.scale
      )
    ) {
      cb.onToast('ULTIMATE ERROU!', '#94a3b8');
      return;
    }

    sound.ultimateImpact(this.config.id);
    const hitPos = target.position.clone().add(new THREE.Vector3(0, 1.8, 0));

    if (!isTrueUlt) {
      if (this.config.id === 'gojo') {
        vfx.spawnBlackFlashRays(hitPos);
        vfx.spawnShockwave(target.position, 0x38bdf8, 12, 0.55);
      } else if (this.config.id === 'whitebeard') {
        vfx.spawnQuakeCrack(hitPos, 6.2);
        vfx.spawnShockwave(target.position, 0xbae6fd, 14, 0.65);
      } else if (this.config.id === 'simon') {
        vfx.spawnGroundDrills(target.position, 0x10b981, 6);
        vfx.spawnShockwave(target.position, 0x34d399, 13, 0.6);
      } else {
        vfx.spawnBlackFlashRays(hitPos);
      }
      cb.onImpactFrame(0.05);
      cb.onFovKick(11);
      cb.onShake(0.95);
      cb.onHitstop(0.1);
      const pushDir = target.position.clone().sub(this.position).normalize();
      pushDir.y = this.config.id === 'simon' ? 0.85 : 0.4;
      target.receiveHit(this, dmg, pushDir.multiplyScalar(28), true, vfx, cb, false);
    } else {
      if (this.config.id === 'gojo') {
        vfx.spawnHollowPurpleExplosion(hitPos);
      } else if (this.config.id === 'whitebeard') {
        vfx.spawnCataclysmPillars(target.position);
      } else if (this.config.id === 'simon') {
        vfx.spawnShockwave(target.position, 0x10b981, 24, 1.1);
        vfx.spawnHitSparks(hitPos, 0x34d399, 34);
      } else {
        vfx.spawnConquerorHaki(target.position, 20);
        vfx.spawnBlackFlashRays(hitPos);
      }
      cb.onImpactFrame(0.08);
      cb.onFovKick(16);
      cb.onShake(1.4);
      cb.onHitstop(0.14);
      const pushDir = target.position.clone().sub(this.position).normalize();
      pushDir.y = 0.55;
      target.receiveHit(this, dmg, pushDir.multiplyScalar(36), true, vfx, cb, false);
    }
  }

  public receiveHit(
    attacker: Fighter,
    rawDamage: number,
    impulse: THREE.Vector3,
    isHeavy: boolean,
    vfx: VfxManager,
    cb: CombatCallbacks,
    unblockable = false,
    hitProperties?: {
      guardDamage?: number;
      hitstun?: number;
      blockRecovery?: number;
      blockPushback?: number;
    }
  ): 'hit' | 'blocked' | 'parried' | 'ignored' {
    if (this.invulnTimer > 0 && !unblockable) return 'ignored';
    if (this.hp <= 0) return 'ignored';

    // Check Perfect Parry (blocking within 0.15s / 9 frames of impact — skill-based!)
    if (this.isBlocking && !unblockable) {
      if (this.isParryWindowActive()) {
        sound.parry();
        this.parryCooldown = 0; // Rewarding skill: successful parry allows chaining into next parry!
        if (!this.awakened && this.stormExhaustionTimer <= 0) {
          this.stormGauge = Math.min(100, this.stormGauge + 8);
        }
        this.guard = Math.min(this.maxGuard, this.guard + 25);
        this.invulnTimer = 0.35;
        attacker.state = 'hitstun';
        attacker.stateTimer = 0.72;
        attacker.velocity.set(0, 0, 0);
        attacker.attackConnected = false;
        attacker.comboStep = 0;
        attacker.comboResetTimer = 0;

        vfx.spawnShockwave(this.position, 0xfacc15, 8.5, 0.42);
        vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.7, 0)), 0xfacc15, 20);
        cb.onFovKick(11);
        cb.onHitstop(0.1);
        cb.onShake(0.35);
        cb.onToast('PARRY PERFEITO!', '#facc15');
        cb.onHit(attacker, this, 0, false, true, true);
        return 'parried';
      }

      // Standard Hold Block (uses attacker's Frame Data guard pressure!)
      const attFd = attacker.config.frameData;
      const guardDamage =
        hitProperties?.guardDamage ??
        (rawDamage >= 240 ? 55 : isHeavy ? attFd.guardDamageHeavy : attFd.guardDamageLight);
      this.guard -= guardDamage;
      const chip = Math.round(rawDamage * (rawDamage >= 240 ? 0.1 : 0.12));
      this.hp = Math.max(0, this.hp - chip);
      this.velocity.addScaledVector(impulse, 0.22);
      if (attacker.state === 'attack') attacker.attackConnected = false;
      if (this.guard <= 0) {
        this.guard = 0;
        this.isBlocking = false;
        this.wantBlock = false;
        this.state = 'hitstun';
        this.stateTimer = 1.15;
        if (attacker.state === 'attack') {
          attacker.comboStep = 0;
          attacker.comboResetTimer = 0;
        }
        sound.guardBreak();
        cb.onFovKick(10);
        cb.onToast('GUARDA QUEBRADA!', '#ef4444');
        cb.onShake(0.55);
      } else {
        sound.block();
        if (attacker.state === 'attack') {
          this.counterWindowTimer = 0.35;
          const pushback = attacker.position.clone().sub(this.position).setY(0);
          if (pushback.lengthSq() < 0.01) pushback.set(0, 0, 1);
          pushback.normalize();
          const blockPushback = hitProperties?.blockPushback ?? 8;
          attacker.velocity.x = pushback.x * blockPushback;
          attacker.velocity.z = pushback.z * blockPushback;
          attacker.state = 'hitstun';
          attacker.stateTimer = hitProperties?.blockRecovery ?? 0.18;
          attacker.comboStep = 0;
          attacker.comboResetTimer = 0;
          attacker.attackHitDone = true;
        }
      }
      vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.6, 0)), 0x38bdf8, 8);
      cb.onHit(attacker, this, chip, false, true, false);
      return 'blocked';
    }

    // Brawler Super Armor (e.g. Barba Branca)
    const inLateAttackArmor =
      this.state === 'attack' &&
      (this.comboStep === 4 || this.attackElapsed >= this.attackStartup * 0.55);
    if (
      this.config.frameData.hasBrawlerArmor &&
      (inLateAttackArmor || this.state === 'skill') &&
      !isHeavy &&
      rawDamage < 70 &&
      !unblockable
    ) {
      const armoredDmg = Math.max(8, Math.round(rawDamage * 0.65));
      this.hp = Math.max(0, this.hp - armoredDmg);
      if (!this.awakened && this.stormExhaustionTimer <= 0) {
        this.stormGauge = Math.min(100, this.stormGauge + Math.max(0.8, (armoredDmg / 48) * 1.1));
      }
      vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.8, 0)), 0xfbbf24, 10);
      sound.block();
      cb.onHit(attacker, this, armoredDmg, false, false, false);
      return 'hit';
    }

    // Direct Hit with Sparking! Zero Combo Damage Scaling & Anti-Infinite Protection!
    this.hitsTakenInCombo++;
    this.comboRecoveryResetTimer = 1.6;

    const isUltHit = rawDamage >= 240;
    const rawScale = 1 - Math.max(0, this.hitsTakenInCombo - 4) * 0.12;
    const scaleMult = isUltHit
      ? Math.max(0.75, rawScale) // Garante pelo menos 75% do dano da Ult mesmo no fim de combos longos
      : Math.max(0.35, rawScale);
    const finalDamage = Math.max(8, Math.round(rawDamage * scaleMult));

    this.hp = Math.max(0, this.hp - finalDamage);
    this.isBlocking = false;
    this.counterWindowTimer = 0;
    this.attackConnected = false;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.currentAttackStep = null;
    this.pendingSkillSlot = -1;
    this.pendingSkillTimer = 0;

    // ANTI-INFINITE: At 9 consecutive hits (except Ultimate finishers), auto-blowback + recovery invulnerability!
    const triggeredRecovery = !isUltHit && this.hitsTakenInCombo >= 7;
    if (triggeredRecovery) {
      this.hitsTakenInCombo = 0;
      this.comboRecoveryResetTimer = 0;
      this.invulnTimer = 0.9;
      this.groundBouncePending = false;
      const away = this.position.clone().sub(attacker.position).setY(0);
      if (away.lengthSq() < 0.01) away.set(0, 0, 1);
      away.normalize();
      this.velocity.set(away.x * 34, 10.5, away.z * 34);
      this.onGround = false;
      this.state = 'knockdown';
      this.stateTimer = 0.58;
      vfx.spawnShockwave(this.position, 0xe0f2fe, 9, 0.45);
      cb.onHitstop(0.1);
      cb.onShake(0.65);
      cb.onToast('RECUPERAÇÃO!', '#e0f2fe');
    } else {
      this.velocity.copy(impulse);
      if (impulse.y > 2) this.onGround = false;
      this.state = isHeavy ? 'knockdown' : 'hitstun';
      this.stateTimer =
        hitProperties?.hitstun ??
        (isHeavy ? 0.72 : attacker.config.frameData.hitstunLight);
    }

    // Cadência ABA / Hinokami 2: atacante ganha ~2x mais que o defensor; Ultimates não geram barra
    // Ganho proporcional ao dano (48 DMG = 1.0x): equilibra personagens lentos/pesados (Barba Branca) com combos rápidos
    if (!isUltHit && rawDamage > 0) {
      const dmgFactor = Math.max(0.4, Math.min(2.2, rawDamage / 48));
      const comboScale = this.hitsTakenInCombo > 4 ? 0.45 : 1.0;
      const meterMult = dmgFactor * comboScale;

      if (!attacker.awakened && attacker.stormExhaustionTimer <= 0) {
        attacker.stormGauge = Math.min(100, attacker.stormGauge + (isHeavy ? 4.0 : 2.2) * meterMult);
      }
      if (!this.awakened && this.stormExhaustionTimer <= 0) {
        this.stormGauge = Math.min(100, this.stormGauge + (isHeavy ? 1.8 : 1.0) * meterMult);
      }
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
      vfx.spawnShockwave(this.position, 0xbae6fd, 4.4, 0.3);
      cb.onShake(0.28);
      cb.onHitstop(0.065);
    } else {
      cb.onShake(0.12);
      cb.onHitstop(0.025);
    }
    sound.punch(isHeavy || isHeavyBrawlerHit);
    cb.onHit(attacker, this, finalDamage, isHeavy, false, false);
    return 'hit';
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

  /**
   * Arena Boundary Collision & Storm 4 / Sparking! Zero WALL SPLAT:
   * - High-velocity knockback into the arena rim triggers Wall Splat (+28 impact dmg, barrier shatter VFX,
   *   wall-rebound stun for 1 follow-up extension, gated by a 2.8s anti-infinite cooldown).
   * - Normal movement glides tangentially along the curved boundary without jitter.
   */
  private resolveArenaWallCollision(vfx: VfxManager, cb: CombatCallbacks, opponent?: Fighter) {
    const dist = Math.hypot(this.position.x, this.position.z);
    const maxR = ARENA_RADIUS - 1.2;
    if (dist <= maxR || dist < 0.001) return;

    const nx = this.position.x / dist;
    const nz = this.position.z / dist;
    const outwardSpeed = this.velocity.x * nx + this.velocity.z * nz;

    this.position.x = nx * maxR;
    this.position.z = nz * maxR;

    const inHitReaction = this.state === 'hitstun' || this.state === 'knockdown';
    if (inHitReaction && outwardSpeed >= 14.5 && this.wallSplatCooldown <= 0) {
      this.wallSplatCooldown = 2.8;
      const wallPos = new THREE.Vector3(
        nx * (ARENA_RADIUS - 0.25),
        Math.max(1.5, this.position.y + 1.5),
        nz * (ARENA_RADIUS - 0.25)
      );
      const wallYaw = Math.atan2(-nx, -nz);
      vfx.spawnWallSplat(wallPos, wallYaw, 0xf97316);
      sound.wallSplat();

      const splatDmg = this.hp > 1 ? Math.min(28, this.hp - 1) : 0;
      if (splatDmg > 0) {
        this.hp -= splatDmg;
        if (opponent) {
          cb.onHit(opponent, this, splatDmg, true, false, false);
        }
      }

      // Rebound slightly inward in airborne crumple so attacker can Dash-chase 1 follow-up!
      this.velocity.set(-nx * 6.8, 7.8, -nz * 6.8);
      this.onGround = false;
      this.state = 'hitstun';
      this.stateTimer = 0.86;
      this.airSuspendTimer = 0.36;

      cb.onFovKick(10);
      cb.onShake(0.72);
      cb.onHitstop(0.08);
      cb.onToast('WALL SPLAT!', '#f97316');
    } else if (outwardSpeed > 0) {
      // Strip outward radial velocity so fighter slides smoothly along the circular rim
      this.velocity.x -= nx * outwardSpeed;
      this.velocity.z -= nz * outwardSpeed;
    }
  }

  public update(dt: number, vfx: VfxManager, cb: CombatCallbacks, opponent?: Fighter) {
    this.elapsed += dt;

    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.vanishCooldown > 0) this.vanishCooldown = Math.max(0, this.vanishCooldown - dt);
    if (this.wallSplatCooldown > 0) this.wallSplatCooldown = Math.max(0, this.wallSplatCooldown - dt);
    if (this.parryCooldown > 0) this.parryCooldown = Math.max(0, this.parryCooldown - dt);
    if (this.counterWindowTimer > 0) this.counterWindowTimer = Math.max(0, this.counterWindowTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.globalSkillLock > 0) this.globalSkillLock = Math.max(0, this.globalSkillLock - dt);
    if (this.comboResetTimer > 0) this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
    if (this.airSuspendTimer > 0) this.airSuspendTimer = Math.max(0, this.airSuspendTimer - dt);
    if (this.bufferedM1Timer > 0) this.bufferedM1Timer = Math.max(0, this.bufferedM1Timer - dt);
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

    // Hold-to-block auto-engage only when NOT in hitstun/knockdown (prevents blocking mid-combo!)
    if (this.wantBlock && !this.isBlocking && this.canAct() && this.guard > 6) {
      // Holding block out of hitstun raises standard guard (no free auto-parry!)
      this.blockStartTime = this.elapsed - 1.0;
      this.isBlocking = true;
      this.state = 'block';
    } else if (!this.wantBlock && this.isBlocking) {
      this.isBlocking = false;
      if (this.state === 'block') this.state = this.onGround ? 'idle' : 'jump';
    }

    // Passive guard regeneration
    if (!this.isBlocking && this.guard < this.maxGuard) {
      const guardRegenRate = this.stormExhaustionTimer > 0 ? 9 : 18;
      this.guard = Math.min(this.maxGuard, this.guard + dt * guardRegenRate);
    }

    if (this.stormExhaustionTimer > 0) {
      this.stormExhaustionTimer = Math.max(0, this.stormExhaustionTimer - dt);
    }

    // Awakening countdown
    if (this.awakened) {
      this.awakeningTimer -= dt;
      if (this.awakeningTimer <= 0) {
        this.awakened = false;
        this.awakeningTimer = 0;
        this.stormExhaustionTimer = 4.0;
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
        target.receiveHit(this, Math.round(84 * this.damageMult), dir.multiplyScalar(30), true, vfx, cb);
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
        const quakeComboHitbox = this.activeSkills[3]?.hitbox;
        if (
          quakeComboHitbox &&
          hitboxIntersectsFighter(
            quakeComboHitbox,
            slamPos,
            this.yaw,
            this.config.scale,
            target.position,
            target.config.scale
          )
        ) {
          const dir = target.position.clone().sub(this.position).normalize();
          dir.y = 0.6;
          target.receiveHit(this, Math.round(65 * this.damageMult), dir.multiplyScalar(28), true, vfx, cb);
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
        sound.swing(true, true);
        const spinHitbox = this.config.skills.find((skill) => skill.id === 'bisento_spin')?.hitbox;
        if (
          opponent &&
          spinHitbox &&
          hitboxIntersectsFighter(
            spinHitbox,
            this.position,
            this.yaw,
            this.config.scale,
            opponent.position,
            opponent.config.scale
          )
        ) {
          const isFinalTick = this.bisentoSpinTimer <= 0.36;
          const tickDmg = Math.round(16 * this.damageMult);
          const dir = opponent.position.clone().sub(this.position).normalize();
          dir.y = isFinalTick ? 0.35 : 0.12;
          opponent.receiveHit(this, tickDmg, dir.multiplyScalar(isFinalTick ? 22 : 5), isFinalTick, vfx, cb);
        }
      }
      if (this.bisentoSpinTimer <= 0) {
        this.rig.body.rotation.y = 0;
      }
    }

    // Real Frame Data: advance attack/skill timers & trigger Active hitbox when Startup completes!
    if (this.state === 'skill' || this.state === 'ultimate') {
      this.skillElapsed += dt;
    }
    if (this.state === 'attack') {
      this.attackElapsed += dt;
      if (!this.attackHitDone && this.attackElapsed >= this.attackStartup && opponent) {
        this.triggerActiveMeleeSwing(opponent, vfx, cb);
      }
    }
    if (this.bufferedM1Timer > 0 && this.canComboCancel('m1') && opponent) {
      const bufferedRoute = this.bufferedM1Route;
      this.bufferedM1Timer = 0;
      this.attackM1(opponent, vfx, cb, bufferedRoute);
    } else if (this.state !== 'attack') {
      this.bufferedM1Timer = 0;
    }
    if (this.state === 'getup') {
      this.getupElapsed += dt;
    } else {
      this.getupElapsed = 0;
    }
    if (this.stateTimer > 0) {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        // Wakeup invulnerability after knockdown so you cannot be infinitely OTG-trapped!
        if (this.state === 'knockdown') {
          this.invulnTimer = Math.max(this.invulnTimer, 0.65);
          this.hitsTakenInCombo = 0;
          if (this.pendingGetupAfterKnockdown) {
            this.pendingGetupAfterKnockdown = false;
            this.state = 'getup';
            this.stateTimer = this.getupDuration;
            this.getupElapsed = 0;
            this.velocity.set(0, 0, 0);
          } else {
            this.state = this.onGround ? 'idle' : 'jump';
          }
        } else if (this.state !== 'block') {
          this.state = this.onGround ? 'idle' : 'jump';
        }
      }
    }

    // Guarantee gravity ALWAYS applies whenever above ground (fixes walking on invisible sky floor!)
    if (this.position.y > 0.01) {
      this.onGround = false;
    }

    // Physics integration: natural gravity, only briefly softened during connected air combos
    if (!this.onGround) {
      const gravMult = this.airSuspendTimer > 0 ? 0.35 : 1.0;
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
        vfx.spawnCraterDecal(this.position, 5.5, 4.0);
        vfx.spawnShockwave(this.position, 0xf59e0b, 7, 0.4);
        sound.downslam();
        cb.onShake(0.45);
      } else {
        this.velocity.y = 0;
        if (!this.onGround) {
          this.onGround = true;
          this.jumpsRemaining = 1;
          this.airComboHits = 0;
          if (this.state === 'jump') this.state = 'idle';
        }
      }
    }

    this.resolveArenaWallCollision(vfx, cb, opponent);
    this.clampToArena();

    // Update 3D Guard Shield visual
    this.guardShield.visible = this.isBlocking;
    if (this.isBlocking) {
      const guardPct = this.guard / this.maxGuard;
      const mat = this.guardShield.material as THREE.MeshBasicMaterial;
      const isParryWindow = this.isParryWindowActive();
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

  /** Smooth 60fps dead-reckoning interpolation, animation & guard shield sync for Online Guest rendering. */
  public updateGuestVisuals(dt: number, targetPos: THREE.Vector3, targetYaw: number) {
    this.elapsed += dt;
    if (this.state === 'attack') {
      this.attackElapsed = Math.min(this.attackDuration, this.attackElapsed + dt);
    } else if (this.state === 'skill' || this.state === 'ultimate') {
      this.skillElapsed += dt;
    }
    if (this.state === 'getup') {
      this.getupElapsed += dt;
    } else {
      this.getupElapsed = 0;
    }

    // Dead-reckoning prediction between 30Hz snapshots + instant snap on long teleports (e.g. Gojo Teleport)
    const dist = this.position.distanceTo(targetPos);
    if (dist > 6.5) {
      this.position.copy(targetPos);
    } else {
      const predicted = targetPos.clone().addScaledVector(this.velocity, Math.min(0.045, dt));
      const alpha = 1 - Math.exp(-22 * dt);
      this.position.lerp(predicted, alpha);
    }
    if (this.position.y < 0) this.position.y = 0;

    // Frame-rate independent shortest-angle yaw lerp
    let diff = targetYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * (1 - Math.exp(-24 * dt));

    this.guardShield.visible = this.isBlocking;
    if (this.isBlocking) {
      const guardPct = this.guard / this.maxGuard;
      const mat = this.guardShield.material as THREE.MeshBasicMaterial;
      mat.color.setHex(
        this.guestParryWindow ? 0xfacc15 : guardPct > 0.35 ? 0x38bdf8 : 0xef4444
      );
      mat.opacity = this.guestParryWindow ? 0.52 : 0.28;
      this.guardShield.rotation.y += dt * 3;
      this.guardShield.scale.setScalar(0.85 + guardPct * 0.25);
    }

    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;
    this.animateRig(dt);
    if (this.guestBisentoSpinning) {
      this.rig.body.rotation.y += dt * 11;
    }
    this.rig.updateVisuals(dt, this.elapsed, this.awakened);
  }

  private animateRig(dt: number) {
    const t = this.elapsed;
    const lerp = Math.min(1, dt * 16);
    const {
      body,
      leftArm,
      leftForearm,
      rightArm,
      rightForearm,
      leftLeg,
      leftShin,
      rightLeg,
      rightShin,
    } = this.rig;

    // 1) Caído de costas estendido no chão (pivô do body fica nos pés em y=0, então y=0.28 mantém costas e cabeça rentes ao chão)
    if (this.state === 'knockdown' && this.onGround) {
      const floorLerp = Math.min(1, dt * 14);
      body.position.y = THREE.MathUtils.lerp(body.position.y, 0.28, floorLerp);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, -1.5, floorLerp);
      body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0, floorLerp);
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, 0.06, floorLerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, 0.25, floorLerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, 0.35, floorLerp);
      leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -0.2, floorLerp);
      rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -0.25, floorLerp);
      leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.22, floorLerp);
      leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.38, floorLerp);
      rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.08, floorLerp);
      rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.22, floorLerp);
      return;
    }

    // 2) Animação em 2 fases: apoiando no chão -> erguendo o corpo até a postura de luta
    if (this.state === 'getup') {
      const p = Math.min(1, this.getupElapsed / Math.max(0.1, this.getupDuration));
      if (p < 0.45) {
        const k = easeInOutCubic(p / 0.45);
        body.position.y = THREE.MathUtils.lerp(0.28, 0.08, k);
        body.rotation.x = THREE.MathUtils.lerp(-1.5, -0.52, k);
        body.rotation.y = THREE.MathUtils.lerp(0, 0.2, k);
        body.rotation.z = Math.sin(k * Math.PI) * 0.14;
        leftArm.rotation.x = THREE.MathUtils.lerp(0.25, 0.55, k);
        leftForearm.rotation.x = THREE.MathUtils.lerp(-0.2, -0.45, k);
        rightArm.rotation.x = THREE.MathUtils.lerp(0.35, -0.25, k);
        rightForearm.rotation.x = THREE.MathUtils.lerp(-0.25, -0.95, k);
        leftLeg.rotation.x = THREE.MathUtils.lerp(-0.22, -0.85, k);
        leftShin.rotation.x = THREE.MathUtils.lerp(0.38, 1.35, k);
        rightLeg.rotation.x = THREE.MathUtils.lerp(0.08, 0.32, k);
        rightShin.rotation.x = THREE.MathUtils.lerp(0.22, 0.72, k);
      } else {
        const k = easeOutBack((p - 0.45) / 0.55);
        const clampedK = Math.min(1.05, k);
        body.position.y = THREE.MathUtils.lerp(0.08, -0.08, clampedK);
        body.rotation.x = THREE.MathUtils.lerp(-0.52, 0.06, clampedK);
        body.rotation.y = THREE.MathUtils.lerp(0.2, 0.32, clampedK);
        body.rotation.z = THREE.MathUtils.lerp(0.14, 0, clampedK);
        leftArm.rotation.x = THREE.MathUtils.lerp(0.55, -0.48, clampedK);
        leftForearm.rotation.x = THREE.MathUtils.lerp(-0.45, -1.25, clampedK);
        rightArm.rotation.x = THREE.MathUtils.lerp(-0.25, -0.32, clampedK);
        rightForearm.rotation.x = THREE.MathUtils.lerp(-0.95, -1.05, clampedK);
        leftLeg.rotation.x = THREE.MathUtils.lerp(-0.85, -0.32, clampedK);
        leftShin.rotation.x = THREE.MathUtils.lerp(1.35, 0.56, clampedK);
        rightLeg.rotation.x = THREE.MathUtils.lerp(0.32, 0.28, clampedK);
        rightShin.rotation.x = THREE.MathUtils.lerp(0.72, 0.42, clampedK);
      }
      return;
    }

    body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, 0, lerp);

    if (this.config.id === 'whitebeard') {
      animateWhitebeardRig(
        this.rig,
        {
          state: this.state,
          elapsed: this.elapsed,
          awakened: this.awakened,
          comboStep: this.comboStep,
          comboRoute: this.comboRoute,
          attackElapsed: this.attackElapsed,
          attackStartup: this.attackStartup,
          attackDuration: this.attackDuration,
          activeSkillId: this.activeSkillId,
          skillElapsed: this.skillElapsed,
          skillStartup: this.skillStartup,
          bisentoSpinning: this.bisentoSpinTimer > 0 || this.guestBisentoSpinning,
          bisentoQuakeStage2: this.pendingBisentoQuakeTimer > 0,
        },
        dt
      );
      return;
    }
    const targetBodyY = this.config.id === 'gojo' && this.awakened ? 0.35 + Math.sin(t * 4) * 0.12 : 0;

    if (this.state === 'move') {
      const swing = Math.sin(t * 14) * 0.85;
      body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY - 0.06 + Math.abs(Math.sin(t * 14)) * 0.12, lerp);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.24, lerp);
      body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0, lerp);
      leftLeg.rotation.x = swing;
      rightLeg.rotation.x = -swing;
      // Natural running knee bend!
      leftShin.rotation.x = Math.max(0.15, -swing * 0.9 + 0.35);
      rightShin.rotation.x = Math.max(0.15, swing * 0.9 + 0.35);
      leftArm.rotation.x = -swing * 0.75;
      rightArm.rotation.x = swing * 0.75;
      leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -1.15, lerp);
      rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -1.15, lerp);
    } else if (this.state === 'dash') {
      body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY - 0.12, lerp);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.48, lerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, 0.95, lerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, 0.95, lerp);
      leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -0.35, lerp);
      rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -0.35, lerp);
      leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.45, lerp);
      leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.85, lerp);
      rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.55, lerp);
      rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.6, lerp);
    } else if (this.state === 'attack') {
      const dir = this.comboStep % 2 === 0 ? -1 : 1;
      const inStartup = this.attackElapsed < this.attackStartup;
      const isHeavyBrawler = !!this.config.frameData.hasBrawlerArmor;
      const isKick = this.comboStep === 3 && !isHeavyBrawler;

      if (inStartup) {
        // F. Keyframe Easing: Anticipation wind-up with easeInOutCubic
        const rawP = Math.min(1, this.attackElapsed / Math.max(0.05, this.attackStartup));
        const windProgress = easeInOutCubic(rawP);
        const windupAmt = isHeavyBrawler ? 1.45 : 0.78;
        body.rotation.y = -dir * windupAmt * windProgress;
        body.rotation.x = -0.26 * windProgress;
        rightArm.rotation.x = THREE.MathUtils.lerp(-0.35, isHeavyBrawler ? -2.85 : -2.2, windProgress);
        rightForearm.rotation.x = THREE.MathUtils.lerp(-0.9, -0.45, windProgress);
        leftArm.rotation.x = THREE.MathUtils.lerp(-0.35, -0.6, windProgress);
        leftForearm.rotation.x = THREE.MathUtils.lerp(-0.9, -1.2, windProgress);
        leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.35, lerp);
        leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.65, lerp);
      } else if (isKick) {
        // High martial-arts roundhouse kick on 3rd hit!
        body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, -0.85, lerp * 1.5);
        body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, -0.22, lerp * 1.5);
        rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, -1.75, lerp * 1.8);
        rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.12, lerp * 1.8);
        leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, 0.15, lerp);
        leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.25, lerp);
      } else {
        // F. Keyframe Easing: Explosive active swing & overshoot follow-through via easeOutBack!
        const activeP = Math.min(1, (this.attackElapsed - this.attackStartup) / Math.max(0.08, this.attackDuration - this.attackStartup));
        const swingEased = easeOutBack(activeP);
        const followLerp = isHeavyBrawler ? Math.min(1, dt * 14) : lerp * 1.6;
        body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, dir * (isHeavyBrawler ? 1.1 : 0.78) * Math.min(1.15, swingEased), followLerp);
        const tilt = this.comboRoute === 'up' ? -0.22 : this.comboRoute === 'down' ? 0.56 : 0.34;
        body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, tilt, followLerp);
        rightArm.rotation.x = THREE.MathUtils.lerp(
          rightArm.rotation.x,
          this.comboRoute === 'up' ? -2.3 : this.comboRoute === 'down' ? -0.45 : -1.45,
          followLerp * 1.2
        );
        rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -0.2, followLerp * 1.4);
        leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -0.95, followLerp);
        leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -1.1, followLerp);
        leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.42, followLerp);
        leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.65, followLerp);
        rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.45, followLerp);
        rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.35, followLerp);
      }
    } else if (this.state === 'skill' || this.state === 'ultimate' || this.state === 'awakening') {
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, -0.14, lerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -1.65, lerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -1.65, lerp);
      leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -0.4, lerp);
      rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -0.4, lerp);
      leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.25, lerp);
      leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.45, lerp);
      rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.3, lerp);
      rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.4, lerp);
    } else if (this.state === 'block') {
      // Crossed-forearm fighting guard stance with braced knees!
      body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY - 0.14, lerp);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, -0.1, lerp);
      body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0.25, lerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -1.15, lerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -1.15, lerp);
      leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -1.45, lerp);
      rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -1.45, lerp);
      leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.45, lerp);
      leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.85, lerp);
      rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.35, lerp);
      rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.65, lerp);
    } else if (this.state === 'hitstun' || this.state === 'knockdown') {
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, this.state === 'knockdown' ? -0.95 : -0.45, lerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -0.6, lerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -0.6, lerp);
      leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -0.3, lerp);
      rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -0.3, lerp);
      leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.5, lerp);
      rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.5, lerp);
    } else {
      // Fighting Game Idle Combat Stance (bent knees, raised guard elbows, breathing bob!)
      const bob = Math.sin(t * 3.8) * 0.05;
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, 0, lerp);
      body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY - 0.08 + bob, lerp);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.06, lerp);
      body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0.32, lerp);
      leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.32, lerp);
      leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.56, lerp);
      rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.28, lerp);
      rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.42, lerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -0.48 + bob, lerp);
      leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -1.25, lerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -0.32 - bob, lerp);
      rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -1.05, lerp);
    }
  }
}

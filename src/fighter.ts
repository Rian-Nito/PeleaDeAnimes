import * as THREE from 'three';
import { ActionState, FighterConfig } from './types';
import { FighterDefinition, FighterRig } from './fighters';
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
  public readonly definition: FighterDefinition;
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

  // Sparking Zero / Storm 4 Combo & Cancel System
  public comboStep = 0;
  public comboRoute: ComboRoute = 'neutral';
  public comboResetTimer = 0;
  public attackHitDone = false;
  public attackConnected = false; // allows clean combo cancels on hit or during swing
  public airSuspendTimer = 0; // keeps airborne fighters floating briefly during air combos
  public groundBouncePending = false;

  public kokusenQteActive = false;
  public kokusenQteTimer = 0;
  public kokusenQteMax = 0.35;
  public kokusenSuccess = false;

  // Kokusen deferred-hit context (hit fires AFTER the QTE window, not during attackM1)
  public kokusenHitPending = false;
  private kokusenPendingOpponent: Fighter | null = null;
  private kokusenPendingVfx: VfxManager | null = null;
  private kokusenPendingCb: CombatCallbacks | null = null;

  public dashCooldown = 0;
  public vanishCooldown = 0;
  public invulnTimer = 0;

  // Responsive hold-to-block + Parry timing
  public wantBlock = false;
  public blockStartTime = -10;
  public isBlocking = false;

  public skillCooldowns = [0, 0, 0, 0];
  public awakened = false;
  public awakeningTimer = 0;

  private pendingUltTimer = 0;
  private pendingUltTarget: Fighter | null = null;
  private elapsed = 0;

  constructor(slotIndex: number, definition: FighterDefinition, scene: THREE.Scene, startPos: THREE.Vector3) {
    this.slotIndex = slotIndex;
    this.definition = definition;
    this.config = definition.config;
    this.hp = this.config.maxHp;
    this.maxHp = this.config.maxHp;
    this.rig = definition.buildRig(this.config.scale);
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

  public get currentSkills(): [SkillDef, SkillDef, SkillDef, SkillDef] {
    return this.awakened && this.config.awakening.skills
      ? this.config.awakening.skills
      : this.config.skills;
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

  /** Can cancel current attack OR skill recovery into Dash, Skill, Jump, M1 follow-up, or Ultimate! */
  public canComboCancel(): boolean {
    return (
      (this.state === 'attack' && this.stateTimer < 0.34) ||
      (this.state === 'skill' && this.stateTimer < 0.28)
    );
  }

  public pressKokusenQte(cb?: CombatCallbacks): boolean {
    if (!this.kokusenQteActive) return false;
    // Janela generosa e intuitiva de Kokusen (qualquer reação entre 25% e 92% do anel)
    const progress = this.kokusenQteTimer / this.kokusenQteMax;
    if (progress >= 0.25 && progress <= 0.92) {
      this.kokusenSuccess = true;
      this.kokusenQteActive = false;
      cb?.onToast('KOKUSEN! TIMING PERFEITO!', '#ef4444');
      return true;
    } else {
      this.kokusenSuccess = false;
      this.kokusenQteActive = false;
      cb?.onToast('TIMING ERRADO! FALHA NO KOKUSEN', '#94a3b8');
      return false;
    }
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
    if ((this.state === 'hitstun' || this.state === 'knockdown') && this.vanishCooldown <= 0 && this.stormGauge >= 22) {
      this.stormGauge -= 22;
      this.vanishCooldown = 2.6;
      this.invulnTimer = 0.42;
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

    // 2. Allow Dash Cancel out of attack or normal dash!
    const isCancel = this.canComboCancel();
    if (!this.canAct() && !isCancel) return;
    if (this.dashCooldown > 0 && !isCancel) return;

    this.isBlocking = false;
    this.state = 'dash';
    this.stateTimer = 0.2;
    this.dashCooldown = this.awakened ? 0.5 : 0.85;
    this.invulnTimer = 0.26;

    const toOpp = opponent.position.clone().sub(this.position);
    const distToOpp = toOpp.length();

    // If holding left/right without forward -> crisp lateral Sidestep Dodge!
    if (Math.abs(lateralInput) > 0.5 && dir.lengthSq() > 0.01 && !isCancel) {
      const sideDir = dir.clone().normalize();
      this.velocity.x = sideDir.x * 32 * this.speedMult;
      this.velocity.z = sideDir.z * 32 * this.speedMult;
      this.faceTarget(opponent);
      vfx.spawnAfterimage(this.position, this.yaw, this.config.accentHex);
      sound.dash();
      return;
    }

    // Dragon Dash / Air Chase homing toward opponent (especially awesome after Up-Combo Launcher!)
    if (isCancel || dir.lengthSq() < 0.01 || (opponent.position.y > 1.8 && distToOpp < 24)) {
      const chaseDir = toOpp.clone().normalize();
      const chaseSpeed = (isCancel ? 42 : 36) * this.speedMult;
      this.velocity.x = chaseDir.x * chaseSpeed;
      this.velocity.z = chaseDir.z * chaseSpeed;
      if (opponent.position.y > this.position.y + 1.0) {
        this.velocity.y = Math.min(24, (opponent.position.y - this.position.y) * 4.5 + 6);
        this.onGround = false;
        this.airSuspendTimer = 0.35;
      }
      this.faceTarget(opponent);
      if (isCancel) {
        this.comboStep = 0; // Reset combo counter so you can extend!
        this.comboResetTimer = 1.2;
        cb?.onToast('DASH CANCEL!', '#facc15');
      }
    } else {
      const dashDir = dir.clone().normalize();
      this.yaw = Math.atan2(dashDir.x, dashDir.z);
      this.velocity.x = dashDir.x * 35 * this.speedMult;
      this.velocity.z = dashDir.z * 35 * this.speedMult;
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
  public attackM1(opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks, route: ComboRoute = 'neutral') {
    if (this.isBlocking) return;
    // Allow snappy chaining of M1 hits AND direct M1 combo-extension out of a Skill!
    const canChainM1 = this.state === 'attack' && this.stateTimer < 0.14 && this.comboStep < 4;
    const canExtendFromSkill = this.state === 'skill' && this.stateTimer < 0.24;
    if (!this.canAct() && !canChainM1 && !canExtendFromSkill) return;

    this.faceTarget(opponent);

    if (canExtendFromSkill) {
      this.comboStep = 1;
      cb.onToast('COMBO EXTEND!', '#38bdf8');
    } else {
      this.comboStep = this.comboResetTimer > 0 ? (this.comboStep % 4) + 1 : 1;
    }
    this.comboRoute = route;
    this.comboResetTimer = 1.15;
    this.state = 'attack';
    this.stateTimer = this.comboStep === 4 ? 0.38 : 0.21;
    this.attackHitDone = false;
    this.attackConnected = false;

    // Air combo suspension (Sparking Zero mid-air combat!)
    if (!this.onGround) {
      this.airSuspendTimer = 0.38;
      this.velocity.y = Math.max(this.velocity.y, 1.5);
    }

    // Clean homing step-in toward opponent
    const toOpp = opponent.position.clone().sub(this.position);
    const flatDist = Math.hypot(toOpp.x, toOpp.z);
    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const lunge = flatDist > 2.0 ? Math.min(18, flatDist * 3.2) : 4;
    this.velocity.x = forward.x * lunge;
    this.velocity.z = forward.z * lunge;

    // Match slight altitude difference when air-comboing
    if (!this.onGround && Math.abs(toOpp.y) < 4.5) {
      this.velocity.y = toOpp.y * 4.5;
    }

    const isFinisher = this.comboStep === 4;
    const isAwkGojoFinisher = this.awakened && this.config.id === 'gojo' && isFinisher;

    if (isAwkGojoFinisher) {
      // Inicia a janela de Quick-Time Event de Kokusen para o golpe final (generosa: 650ms)
      this.kokusenQteActive = true;
      this.kokusenQteTimer = 0;
      this.kokusenQteMax = 0.65;
      this.kokusenSuccess = false;
      this.stateTimer = 0.70; // Dá tempo para o jogador completar o QTE antes de encerrar o ataque

      // IA acerta automaticamente o Kokusen
      if (this.slotIndex === 1) {
        this.kokusenSuccess = true;
        this.kokusenQteActive = false;
      }
    } else {
      this.kokusenQteActive = false;
      this.kokusenSuccess = false;
    }

    const swingColor =
      isAwkGojoFinisher
        ? 0xef4444 // Kokusen: faíscas rubras e pretas
        : isFinisher && route === 'up'
          ? 0x38bdf8
          : isFinisher && route === 'down'
            ? 0xf59e0b
            : isFinisher
              ? this.config.secondaryHex
              : this.config.accentHex;

    const swingPos = this.position.clone().add(new THREE.Vector3(0, 1.6, 0)).addScaledVector(forward, 1.4);
    vfx.spawnSlashArc(swingPos, this.yaw, swingColor, isFinisher ? 3.5 : 2.1);

    if (isAwkGojoFinisher) {
      sound.punch(true);
    } else if (isFinisher && route === 'up') {
      sound.launch();
    } else if (isFinisher && route === 'down') {
      sound.downslam();
    } else {
      sound.punch(isFinisher);
    }

    if (isAwkGojoFinisher) {
      // Não aplica o hit agora — ele é adiado para DEPOIS do QTE!
      // Guarda o contexto para ser executado no update() após a janela de Kokusen.
      this.kokusenHitPending = true;
      this.kokusenPendingOpponent = opponent;
      this.kokusenPendingVfx = vfx;
      this.kokusenPendingCb = cb;
    } else {
      this.checkMeleeHit(opponent, vfx, cb);
    }
  }

  private checkMeleeHit(opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks) {
    if (this.attackHitDone) return;
    const range = this.config.attackRange * (this.comboStep === 4 ? 1.18 : 1.0);
    const dist = this.position.distanceTo(opponent.position);
    if (dist <= range) {
      this.attackHitDone = true;
      this.attackConnected = true;

      const isFinisher = this.comboStep === 4;
      const dmg = Math.round(this.config.attackDamage * (isFinisher ? 1.7 : 1.0) * this.damageMult);
      const flatDir = new THREE.Vector3(
        opponent.position.x - this.position.x,
        0,
        opponent.position.z - this.position.z
      ).normalize();

      let impulse: THREE.Vector3;
      if (this.awakened && this.config.id === 'gojo' && isFinisher) {
        // Gojo no 4º hit do Awakening: NÃO arremessa para longe antecipadamente!
        // Segura o oponente no lugar em hitstun para o jogador poder acertar o QTE de Kokusen
        impulse = new THREE.Vector3(flatDir.x * 1.5, 0.4, flatDir.z * 1.5);
      } else if (isFinisher && this.comboRoute === 'up') {
        // UP COMBO: Sky Launcher!
        impulse = new THREE.Vector3(flatDir.x * 5, 22, flatDir.z * 5);
        opponent.airSuspendTimer = 0.15;
        cb.onToast('LANÇAMENTO AÉREO! [SHIFT] PERSEGUIR', '#38bdf8');
      } else if (isFinisher && this.comboRoute === 'down') {
        // DOWN COMBO: Ground Downslam + Bounce!
        impulse = new THREE.Vector3(flatDir.x * 7, -26, flatDir.z * 7);
        opponent.groundBouncePending = true;
        vfx.spawnShockwave(opponent.position, 0xf59e0b, 8.5, 0.45);
        cb.onToast('DOWNSLAM!', '#f59e0b');
      } else if (isFinisher) {
        // NEUTRAL COMBO: High-speed Smash Knockback!
        impulse = new THREE.Vector3(flatDir.x * 26, 6.5, flatDir.z * 26);
      } else {
        // Hits 1-3: Keep opponent close and suspended in air if airborne!
        impulse = new THREE.Vector3(flatDir.x * 4.5, !opponent.onGround ? 3.5 : 0.8, flatDir.z * 4.5);
        if (!opponent.onGround) {
          opponent.airSuspendTimer = 0.42;
        }
      }

      opponent.receiveHit(this, dmg, impulse, isFinisher, vfx, cb);
      this.definition.onMeleeHit?.(this, opponent, isFinisher, vfx, cb);
    }
  }

  public useSkill(slot: number, opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks) {
    if (slot < 0 || slot > 3) return;
    if (this.isBlocking) return;
    // Allow Skill Cancel directly out of any M1 attack!
    const isCancel = this.canComboCancel();
    if (!this.canAct() && !isCancel) return;
    if (this.skillCooldowns[slot] > 0) return;

    const skill = this.currentSkills[slot];
    this.skillCooldowns[slot] = skill.cooldown * this.cooldownMult;
    this.faceTarget(opponent);
    this.state = 'skill';
    this.stateTimer = 0.36;
    this.comboStep = 0; // Skills reset M1 chain so you can extend!
    this.comboResetTimer = 1.4;
    if (isCancel) {
      cb.onToast('SKILL CANCEL!', '#a855f7');
    }

    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const spawnPos = this.position.clone().add(new THREE.Vector3(0, 1.8 * this.config.scale, 0)).addScaledVector(forward, 1.5);
    const toOpponent = opponent.position.clone().add(new THREE.Vector3(0, 1.4, 0)).sub(spawnPos).normalize();
    const dmg = Math.round(skill.damage * this.damageMult);

    this.definition.useSkill({
      self: this,
      opponent,
      vfx,
      cb,
      skill,
      damage: dmg,
      forward,
      spawnPos,
      toOpponent,
    });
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

    vfx.spawnShockwave(this.position, this.config.awakening.colorHex, 14, 0.8);
    vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 2, 0)), this.config.awakening.colorHex, 20);
    if (this.definition.sfx?.awaken) {
      this.definition.sfx.awaken();
    } else {
      sound.awaken();
    }
    cb.onShake(0.7);
    cb.onCinematic(this, 'awakening');
    return true;
  }

  public get canUseUltimate(): boolean {
    if (this.definition.canUseUltimate) {
      return this.definition.canUseUltimate(this);
    }
    return this.awakened || this.stormGauge >= 100;
  }

  public activateUltimate(opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks): boolean {
    if (!this.canAct() && !this.canComboCancel()) return false;
    if (!this.canUseUltimate) return false;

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

    if (this.definition.sfx?.ultimate) {
      this.definition.sfx.ultimate();
    } else {
      sound.ultimate();
    }
    cb.onCinematic(this, 'ultimate');
    cb.onShake(0.85);

    this.definition.onUltimateStart({ self: this, opponent, vfx, cb });

    this.pendingUltTimer = 1.15;
    this.pendingUltTarget = opponent;
    return true;
  }

  private detonateUltimate(vfx: VfxManager, cb: CombatCallbacks) {
    const target = this.pendingUltTarget;
    this.pendingUltTarget = null;
    if (!target) return;

    const dmg = Math.round(this.config.ultimate.damage * (this.awakened ? 1.15 : 1.0));
    this.definition.onUltimateDetonate({ self: this, opponent: target, vfx, cb }, dmg);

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

      // Standard Hold Block (blocks Skills and Ultimates too!)
      const guardDamage = rawDamage >= 250 ? 55 : isHeavy ? 28 : 12;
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

    // Direct Hit!
    this.hp = Math.max(0, this.hp - rawDamage);
    this.isBlocking = false;
    this.velocity.copy(impulse);
    if (impulse.y > 2) this.onGround = false;

    this.state = isHeavy ? 'knockdown' : 'hitstun';
    this.stateTimer = isHeavy ? 0.78 : 0.38;

    if (!attacker.awakened) {
      attacker.stormGauge = Math.min(100, attacker.stormGauge + (isHeavy ? 11 : 6));
    }
    if (!this.awakened) {
      this.stormGauge = Math.min(100, this.stormGauge + (isHeavy ? 14 : 8));
    }

    vfx.spawnHitSparks(
      this.position.clone().add(new THREE.Vector3(0, 1.6, 0)),
      attacker.config.accentHex,
      isHeavy ? 16 : 9
    );
    if (isHeavy) {
      vfx.spawnShockwave(this.position, attacker.config.secondaryHex, 5.5, 0.38);
      cb.onShake(0.45);
      cb.onHitstop(0.065);
    } else {
      cb.onShake(0.16);
      cb.onHitstop(0.025);
    }
    sound.punch(isHeavy);
    cb.onHit(attacker, this, rawDamage, isHeavy, false, false);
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

  public update(dt: number, vfx: VfxManager, cb: CombatCallbacks) {
    this.elapsed += dt;

    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.vanishCooldown > 0) this.vanishCooldown = Math.max(0, this.vanishCooldown - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.comboResetTimer > 0) this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
    if (this.airSuspendTimer > 0) this.airSuspendTimer = Math.max(0, this.airSuspendTimer - dt);
    if (this.kokusenQteActive) {
      this.kokusenQteTimer += dt;
      if (this.kokusenQteTimer >= this.kokusenQteMax) {
        this.kokusenQteActive = false;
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

    if (this.pendingUltTimer > 0) {
      this.pendingUltTimer -= dt;
      if (this.pendingUltTimer <= 0) {
        this.detonateUltimate(vfx, cb);
      }
    }

    if (this.stateTimer > 0) {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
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

    const targetBodyY = this.definition.getBodyHoverOffset?.(t, this.awakened) ?? 0;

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
      body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, dir * 0.6, lerp);
      const tilt = this.comboRoute === 'up' ? -0.22 : this.comboRoute === 'down' ? 0.45 : 0.25;
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, tilt, lerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, this.comboRoute === 'up' ? -2.3 : -1.65, lerp * 1.4);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -0.8, lerp);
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

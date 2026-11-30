import * as THREE from 'three';
import { Difficulty } from './types';
import { Fighter, CombatCallbacks, ComboRoute } from './fighter';
import { VfxManager } from './vfx';

export class FighterAI {
  private difficulty: Difficulty;
  private decisionTimer = 0.4;
  private skillBreathTimer = 2.0; // Prevents AI from dumping skills nonstop (Sparking Zero cadence!)
  private neutralPauseTimer = 0;
  private strafeDir = 1;
  private wantBlockTimer = 0;
  private currentRushRoute: ComboRoute = 'neutral';

  // Gameplan per match: true = save for 100% Awakening; false = spend 50% Base Ults aggressively
  private wantsAwakening = Math.random() < 0.65;
  private planInitialized = false;
  private confirmCheckedForSwing = false;

  constructor(difficulty: Difficulty) {
    this.difficulty = difficulty;
  }

  public update(
    dt: number,
    self: Fighter,
    target: Fighter,
    vfx: VfxManager,
    cb: CombatCallbacks
  ) {
    if (self.hp <= 0 || target.hp <= 0) return;

    // Re-roll gameplan at the start of each fresh match
    if (!this.planInitialized || (self.hp === self.maxHp && self.stormGauge === 0 && !self.awakened)) {
      this.wantsAwakening = Math.random() < 0.65;
      this.planInitialized = true;
    }

    if (this.skillBreathTimer > 0) this.skillBreathTimer -= dt;
    if (this.neutralPauseTimer > 0) this.neutralPauseTimer -= dt;

    if (self.state !== 'attack' || !self.attackConnected) {
      this.confirmCheckedForSwing = false;
    }

    const toTarget = new THREE.Vector3(
      target.position.x - self.position.x,
      0,
      target.position.z - self.position.z
    );
    const dist = toTarget.length();
    const dir = dist > 0.01 ? toTarget.clone().divideScalar(dist) : new THREE.Vector3(0, 0, 1);

    // Sparking Zero readable pacing per difficulty
    const reaction = this.difficulty === 'easy' ? 0.55 : this.difficulty === 'normal' ? 0.34 : 0.2;
    const aggression = this.difficulty === 'easy' ? 0.38 : this.difficulty === 'normal' ? 0.58 : 0.78;
    const skillGap = this.difficulty === 'easy' ? 5.2 : this.difficulty === 'normal' ? 3.8 : 2.6;

    // Z-Vanish out of long combos (never spammed)
    if (
      (self.state === 'hitstun' || self.state === 'knockdown') &&
      self.hitsTakenInCombo >= 4 &&
      self.vanishCooldown <= 0 &&
      self.stormGauge >= 18 &&
      Math.random() < (this.difficulty === 'hard' ? 0.045 : this.difficulty === 'normal' ? 0.02 : 0.004)
    ) {
      self.dash(dir, target, vfx, cb);
      return;
    }

    if (this.wantBlockTimer > 0) {
      this.wantBlockTimer -= dt;
      self.setBlocking(true);
      if (this.wantBlockTimer <= 0) self.setBlocking(false);
      return;
    }

    // Single hit-confirm check per connected finisher swing (prevents 60fps per-frame spam!)
    if (
      self.state === 'attack' &&
      self.attackConnected &&
      !this.confirmCheckedForSwing &&
      self.comboStep >= 3 &&
      self.canComboCancel() &&
      dist <= 14.5 &&
      this.skillBreathTimer <= 0
    ) {
      this.confirmCheckedForSwing = true;
      const canFinishMatch = target.hp <= (self.awakened ? 360 : 250);
      const isEmergencySpend = self.hp / self.maxHp < 0.3 && self.stormGauge < 78;
      const allowedToSpendHalfBar =
        !self.awakened &&
        self.stormGauge >= 50 &&
        self.stormGauge < 95 &&
        (!this.wantsAwakening || isEmergencySpend);

      const confirmChance = this.difficulty === 'hard' ? 0.5 : this.difficulty === 'normal' ? 0.32 : 0.15;

      if ((canFinishMatch || allowedToSpendHalfBar) && Math.random() < confirmChance) {
        if (self.activateUltimate(target, vfx, cb)) {
          this.skillBreathTimer = 4.2;
          return;
        }
      }
    }

    this.decisionTimer -= dt;
    if (this.decisionTimer <= 0) {
      this.decisionTimer = reaction + Math.random() * 0.22;
      if (Math.random() < 0.35) this.strafeDir *= -1;

      // Respect wakeup invulnerability — circle cleanly instead of swinging into air!
      if (target.invulnTimer > 0.2) {
        this.neutralPauseTimer = 0.45;
      }

      // Defensive block read
      if (
        (target.state === 'attack' || target.state === 'skill') &&
        dist < 7.0 &&
        Math.random() < (this.difficulty === 'hard' ? 0.48 : this.difficulty === 'normal' ? 0.28 : 0.12)
      ) {
        this.wantBlockTimer = 0.4 + Math.random() * 0.25;
        self.setBlocking(true);
        return;
      }

      // 1) Base Ultimate (50% Storm): always for K.O. confirm, otherwise only on Burst gameplan or critical HP
      if (!self.awakened && self.stormGauge >= 50 && dist <= 14.5 && this.skillBreathTimer <= 0) {
        const isKillConfirm = target.hp <= 250;
        if (isKillConfirm && Math.random() < 0.75) {
          self.activateUltimate(target, vfx, cb);
          this.skillBreathTimer = 4.0;
          return;
        }

        const isCriticalComeback = self.hp / self.maxHp < 0.3 && self.stormGauge < 78;
        if (self.stormGauge < 95 && (!this.wantsAwakening || isCriticalComeback)) {
          const isPunishWindow = (target.state === 'attack' || target.state === 'skill') && dist < 8.5;
          const ultChance = isPunishWindow
            ? (this.difficulty === 'hard' ? 0.38 : this.difficulty === 'normal' ? 0.24 : 0.12)
            : (this.difficulty === 'hard' ? 0.22 : this.difficulty === 'normal' ? 0.14 : 0.08);

          if (Math.random() < ultChance) {
            self.activateUltimate(target, vfx, cb);
            this.skillBreathTimer = 4.5;
            return;
          }
        }
      }

      // 2) Full Storm (100%): Awakening transformation
      if (self.stormGauge >= 100 && !self.awakened && dist > 4.5 && Math.random() < 0.75) {
        self.activateAwakening(vfx, cb);
        this.skillBreathTimer = 1.6;
        return;
      }

      // 3) Awakening True Ultimate Cash-out (near end of timer OR to finish off target)
      if (self.awakened && dist < 18 && this.skillBreathTimer <= 0) {
        const shouldCashOut =
          (self.awakeningTimer < 4.5 && Math.random() < 0.45) ||
          (target.hp <= 380 && Math.random() < 0.65);
        if (shouldCashOut) {
          self.activateUltimate(target, vfx, cb);
          this.skillBreathTimer = 4.5;
          return;
        }
      }

      // Deliberate Skill usage (gated by skillBreathTimer so fights feel clean!)
      if (this.skillBreathTimer <= 0 && this.neutralPauseTimer <= 0 && Math.random() < aggression * 0.42) {
        const readySkills = [0, 1, 2, 3].filter(
          (i) => self.skillCooldowns[i] <= 0 && dist <= self.activeSkills[i].range
        );
        if (readySkills.length > 0) {
          const pick = readySkills[Math.floor(Math.random() * readySkills.length)];
          self.useSkill(pick, target, vfx, cb);
          this.skillBreathTimer = skillGap + Math.random() * 1.4;
          return;
        }
      }

      // Dash to close gap when far away
      if (dist > 12 && self.dashCooldown <= 0 && this.neutralPauseTimer <= 0 && Math.random() < aggression * 0.45) {
        self.dash(dir, target, vfx, cb);
        return;
      }

      // Clean 4-hit Rush Combo with consistent route per exchange (uses fighter's real meleeRange!)
      if (dist < self.config.frameData.meleeRange && this.neutralPauseTimer <= 0 && Math.random() < aggression) {
        if (self.comboStep === 0) {
          const routes: ComboRoute[] = ['neutral', 'up', 'down'];
          this.currentRushRoute = routes[Math.floor(Math.random() * routes.length)];
        }
        self.attackM1(target, vfx, cb, this.currentRushRoute);
        if (self.comboStep === 4) {
          this.neutralPauseTimer = this.difficulty === 'hard' ? 0.45 : 0.75;
        }
        return;
      }
    }

    // Readable footsies / circling movement
    const moveVec = new THREE.Vector3();
    if (this.neutralPauseTimer > 0) {
      const strafe = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(this.strafeDir * 0.85);
      moveVec.add(strafe);
      if (dist < 6.5) moveVec.addScaledVector(dir, -0.45);
    } else {
      if (dist > 3.4) {
        moveVec.add(dir);
      } else if (dist < 2.2) {
        moveVec.addScaledVector(dir, -0.4);
      }
      const strafe = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(this.strafeDir * 0.5);
      moveVec.add(strafe);
    }
    self.move(moveVec, dt, target, true);
  }
}
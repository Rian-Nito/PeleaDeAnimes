import * as THREE from 'three';
import { ComboRoute, Difficulty } from './types';
import { Fighter, CombatCallbacks } from './fighter';
import { rankAvailableSkills } from './aiSkillPolicy';
import { VfxManager } from './vfx';

type AICombatState =
  | 'neutral'
  | 'approach'
  | 'pressure'
  | 'combo'
  | 'confirmation'
  | 'recovery'
  | 'defense'
  | 'finalization';

interface AIDifficultyProfile {
  reaction: number;
  aggression: number;
  skillGap: number;
  comboDelay: number;
  defenseChance: number;
  confirmChance: number;
  punishUltimateChance: number;
  neutralUltimateChance: number;
}

const AI_DIFFICULTY_PROFILES: Record<Difficulty, AIDifficultyProfile> = {
  easy: {
    reaction: 0.55,
    aggression: 0.38,
    skillGap: 5.2,
    comboDelay: 0.035,
    defenseChance: 0.12,
    confirmChance: 0.15,
    punishUltimateChance: 0.12,
    neutralUltimateChance: 0.08,
  },
  normal: {
    reaction: 0.2, aggression: 0.78, skillGap: 2.6, comboDelay: 0.01, defenseChance: 0.48,
    confirmChance: 0.5, punishUltimateChance: 0.38, neutralUltimateChance: 0.22,
  },
  hard: {
    reaction: 0.14, aggression: 0.84, skillGap: 2.2, comboDelay: 0.005, defenseChance: 0.62,
    confirmChance: 0.62, punishUltimateChance: 0.5, neutralUltimateChance: 0.22,
  },
};

export class FighterAI {
  private difficulty: Difficulty;
  private decisionTimer = 0.4;
  private skillBreathTimer = 2.0; // Prevents AI from dumping skills nonstop (Sparking Zero cadence!)
  private neutralPauseTimer = 0;
  private strafeDir = 1;
  private wantBlockTimer = 0;
  private breakerConsidered = false;
  private observedGuardTime = 0;
  private grabDecisionCooldown = 0;
  private currentRushRoute: ComboRoute = 'neutral';
  private observedComboStep = -1;
  private attemptedFollowupStep = -1;
  private pendingFollowupStep = -1;
  private followupTimer = 0;

  // Gameplan per match: true = save for 100% Awakening; false = spend 50% Base Ults aggressively
  private wantsAwakening = Math.random() < 0.65;
  private confirmCheckedForSwing = false;
  private combatState: AICombatState = 'neutral';
  private lastDebugSignature = '';
  private readonly debugEnabled: boolean;

  constructor(difficulty: Difficulty) {
    this.difficulty = difficulty;
    this.debugEnabled =
      typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('aiDebug') === '1';
  }

  public update(
    dt: number,
    self: Fighter,
    target: Fighter,
    vfx: VfxManager,
    cb: CombatCallbacks,
    tower?: { avoidance: THREE.Vector3 | null; tryAcademyAssist?: () => boolean; tryBreaker?: () => boolean }
  ) {
    if (self.hp <= 0 || target.hp <= 0) return;

    self.gyro?.updateBotInput(target, dt, this.difficulty);
    const profile = AI_DIFFICULTY_PROFILES[this.difficulty];
    this.observedGuardTime = target.isBlocking ? this.observedGuardTime + dt : 0;
    this.grabDecisionCooldown = Math.max(0, this.grabDecisionCooldown - dt);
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
    this.combatState = this.getCombatState(self, target, dist);

    if (self.state !== 'hitstun') this.breakerConsidered = false;
    if (self.canUseAssistBreaker && !this.breakerConsidered) {
      const threshold = this.difficulty === 'hard' ? 3 : this.difficulty === 'normal' ? 4 : 5;
      if (self.hitsTakenInCombo >= threshold) {
        this.breakerConsidered = true;
        if (tower?.tryBreaker?.()) return;
      }
    }

    // Sparking Zero readable pacing per difficulty
    if (self.state === 'hitstun' || self.state === 'knockdown' || self.state === 'getup') {
      this.wantBlockTimer = 0;
      if (self.state === 'knockdown' && self.onGround && self.stateTimer < 0.3 && dist < 4.2 &&
        this.difficulty !== 'easy') {
        const back = dir.clone().negate();
        if (Math.hypot(self.position.x, self.position.z) > self.arenaRadius - 6 &&
          self.position.dot(back) > 0) {
          back.set(-dir.z, 0, dir.x);
          if (self.position.dot(back) > 0) back.negate();
        }
        self.dash(back, target, vfx, cb);
        return;
      }
      this.traceDecision('recovery', 'aguardar', 'lutador sem controle durante hitstun/knockdown', self, target, dist);
      return;
    }

    const ultimateSequence = self.config.ultimateSequence;
    const opening = self.awakened ? ultimateSequence.awakenedOpeningHitbox : ultimateSequence.baseOpeningHitbox;
    const comboUltimateRange = ultimateSequence.baseFollowup
      ? opening.radius + (opening.shape === 'capsule' ? opening.range : 0)
      : undefined;

    // Single hit-confirm check per connected finisher swing (prevents 60fps per-frame spam!)
    if (
      self.state === 'attack' &&
      self.attackConnected &&
      !this.confirmCheckedForSwing &&
      self.canComboCancel('skill') &&
      dist <= (comboUltimateRange ?? 14.5) &&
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

      if ((canFinishMatch || allowedToSpendHalfBar) && Math.random() < profile.confirmChance) {
        if (self.activateUltimate(target, vfx, cb)) {
          this.skillBreathTimer = 4.2;
          this.traceDecision('finalization', 'ultimate', 'hit-confirm e recurso de finalização disponíveis', self, target, dist);
          return;
        }
      }
    }

    // Let the Fighter's own hit-confirm and cancel-window contracts drive every M1 continuation.
    if (self.state === 'dash' && self.canComboCancel('m1')) {
      this.currentRushRoute = this.chooseRushRoute(target);
      self.attackM1(target, vfx, cb, this.currentRushRoute);
      return;
    }
    const chase = target.state === 'hitstun' || target.state === 'knockdown';
    const chaseUseful = target.position.y > 2.2 || dist > self.config.frameData.meleeRange + 0.6;
    const stormReserve = this.difficulty === 'hard' ? 25 : 45;
    if (this.difficulty !== 'easy' && self.attackConnected && self.canComboCancel('dash') && chase &&
      chaseUseful && dist < 13 && target.invulnTimer <= 0 && self.stormGauge >= stormReserve) {
      self.dash(dir, target, vfx, cb, 0, true, true);
      return;
    }
    if (this.updateComboSequence(dt, self, target, vfx, cb, dist, profile)) {
      return;
    }

    if (this.wantBlockTimer > 0 && self.canAct()) {
      this.wantBlockTimer -= dt;
      self.setBlocking(true);
      if (this.wantBlockTimer <= 0) self.setBlocking(false);
      return;
    }
    if (this.wantBlockTimer > 0) this.wantBlockTimer = 0;

    if (!self.canAct() && !self.canComboCancel('skill')) {
      this.traceDecision('recovery', 'aguardar', `estado ${self.state} não permite ação`, self, target, dist);
      return;
    }

    if (tower?.avoidance && self.canAct() && this.difficulty !== 'easy') {
      self.setBlocking(false);
      self.move(tower.avoidance, dt, target, true);
      this.traceDecision('defense', 'evitar orbe', 'saindo da área do perigo da torre', self, target, dist);
      return;
    }

    this.decisionTimer -= dt;
    if (this.decisionTimer <= 0) {
      this.decisionTimer = profile.reaction + Math.random() * 0.22;
      if (Math.random() < 0.35) this.strafeDir *= -1;
      if (target.actionRecovery > 0 && target.invulnTimer <= 0 &&
        dist <= self.config.frameData.meleeRange && Math.abs(target.position.y - self.position.y) <= 1.6 &&
        Math.random() < (this.difficulty === 'hard' ? 0.92 : this.difficulty === 'normal' ? 0.72 : 0.28)) {
        this.currentRushRoute = this.chooseRushRoute(target);
        self.attackM1(target, vfx, cb, this.currentRushRoute);
        if (self.state === 'attack') return;
      }
      if (self.config.grab && this.observedGuardTime >= 0.25 && dist <= self.config.grab.attemptRange &&
        target.onGround && target.invulnTimer <= 0 && this.grabDecisionCooldown <= 0) {
        const attemptChance = this.difficulty === 'hard' ? 0.5 : this.difficulty === 'normal' ? 0.3 : 0.12;
        this.grabDecisionCooldown = 1.4;
        if (Math.random() < attemptChance && self.startGrab(target)) return;
      }

      // Respect wakeup invulnerability — circle cleanly instead of swinging into air!
      if (target.invulnTimer > 0.2) {
        this.neutralPauseTimer = 0.45;
      }

      if (tower?.tryAcademyAssist && self.canAct() &&
        (dist > 9 || (target.actionRecovery > 0 && dist > 6)) &&
        Math.random() < profile.aggression && tower.tryAcademyAssist()) {
        this.traceDecision('neutral', 'haltere e assistência', 'janela segura para treinar na Academia', self, target, dist);
        return;
      }

      // Prefer a kit-specific answer when the telegraph and distance make it viable.
      const choices = this.skillBreathTimer <= 0 && this.neutralPauseTimer <= 0
        ? rankAvailableSkills(self, target, dist, vfx.projectiles) : [];
      const counter = choices[0];
      if (counter && counter.score >= 11 && Math.random() < profile.defenseChance + 0.15 &&
        self.useSkill(counter.slot, target, vfx, cb)) {
        this.skillBreathTimer = profile.skillGap;
        this.traceDecision('defense', counter.skill.name, 'resposta ao avanço, salto ou projétil', self, target, dist);
        return;
      }

      // Defensive block read
      if (
        self.canAct() &&
        (target.state === 'attack' || target.state === 'skill') &&
        dist < 7.0 &&
        Math.random() < profile.defenseChance
      ) {
        this.wantBlockTimer = 0.4 + Math.random() * 0.25;
        self.setBlocking(true);
        this.traceDecision('defense', 'block', 'ameaça próxima detectada', self, target, dist);
        return;
      }

      // 1) Base Ultimate (50% Storm): always for K.O. confirm, otherwise only on Burst gameplan or critical HP
      if (!self.awakened && self.stormGauge >= 50 && dist <= (comboUltimateRange ?? 14.5) && this.skillBreathTimer <= 0) {
        const isKillConfirm = target.hp <= 250;
        if (isKillConfirm && Math.random() < 0.75) {
          self.activateUltimate(target, vfx, cb);
          this.skillBreathTimer = 4.0;
          this.traceDecision('finalization', 'ultimate', 'alvo em alcance de KO', self, target, dist);
          return;
        }

        const isCriticalComeback = self.hp / self.maxHp < 0.3 && self.stormGauge < 78;
        if (self.stormGauge < 95 && (!this.wantsAwakening || isCriticalComeback)) {
          const isPunishWindow = (target.state === 'attack' || target.state === 'skill') && dist < 8.5;
          const ultChance = isPunishWindow
            ? profile.punishUltimateChance
            : profile.neutralUltimateChance;

          if (Math.random() < ultChance) {
            self.activateUltimate(target, vfx, cb);
            this.skillBreathTimer = 4.5;
            this.traceDecision('finalization', 'ultimate', 'oportunidade de punição ou uso de recurso', self, target, dist);
            return;
          }
        }
      }

      // 2) Full Storm (100%): Awakening transformation
      if (self.stormGauge >= 100 && !self.awakened && dist > 4.5 && Math.random() < 0.75) {
        self.activateAwakening(vfx, cb);
        this.skillBreathTimer = 1.6;
        this.traceDecision('finalization', 'awakening', 'barra completa e distância segura', self, target, dist);
        return;
      }

      // 3) Awakening True Ultimate Cash-out (near end of timer OR to finish off target)
      if (self.awakened && dist < (comboUltimateRange ?? 18) && this.skillBreathTimer <= 0) {
        const shouldCashOut =
          (self.awakeningTimer < 4.5 && Math.random() < 0.45) ||
          (target.hp <= 380 && Math.random() < 0.65);
        if (shouldCashOut) {
          self.activateUltimate(target, vfx, cb);
          this.skillBreathTimer = 4.5;
          this.traceDecision('finalization', 'ultimate', 'janela de Awakening ou alvo vulnerável', self, target, dist);
          return;
        }
      }

      if (choices.length > 0 && Math.random() < profile.aggression * 0.65) {
        const chosen = choices.find(({ slot }) => self.useSkill(slot, target, vfx, cb));
        if (chosen) {
          this.skillBreathTimer = profile.skillGap + Math.random() * 0.7;
          this.traceDecision('pressure', chosen.skill.name, 'categoria e situação favoráveis', self, target, dist);
          return;
        }
      }

      // Dash to close gap when far away
      if (dist > (self.config.id === 'itadori' ? 8.5 : 12) && self.dashCooldown <= 0 && this.neutralPauseTimer <= 0 && Math.random() < profile.aggression * 0.45) {
        self.dash(dir, target, vfx, cb);
        this.traceDecision('approach', 'dash', 'adversário fora do alcance de pressão', self, target, dist);
        return;
      }

      // Clean 4-hit Rush Combo with consistent route per exchange (uses fighter's real meleeRange!)
      if (dist < self.config.frameData.meleeRange && this.neutralPauseTimer <= 0 && Math.random() < profile.aggression) {
        this.currentRushRoute = this.chooseRushRoute(target);
        self.attackM1(target, vfx, cb, this.currentRushRoute);
        this.traceDecision('pressure', 'M1', `iniciando rota ${this.currentRushRoute}`, self, target, dist);
        return;
      }
    }

    // Readable footsies / circling movement
    const moveVec = new THREE.Vector3();
    const hasZoning = self.config.id === 'gojo' &&
      self.activeSkills.some((skill, slot) => skill.tags.includes('projectile') && self.skillCooldowns[slot] <= 0.8);
    const spacing = hasZoning ? 8.5 : self.config.id === 'whitebeard' ? 4.1 : 3.2;
    if (this.neutralPauseTimer > 0) {
      const strafe = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(this.strafeDir * 0.85);
      moveVec.add(strafe);
      if (dist < 6.5) moveVec.addScaledVector(dir, -0.45);
    } else {
      if (dist > spacing + 0.3) {
        moveVec.add(dir);
      } else if (dist < spacing - 1) {
        moveVec.addScaledVector(dir, -0.4);
      }
      const strafe = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(this.strafeDir * 0.5);
      moveVec.add(strafe);
    }
    const pickup = this.difficulty !== 'easy' && dist > 6 ? self.gyro?.pickupTarget() : undefined;
    if (pickup) moveVec.copy(pickup).sub(self.position).setY(0).normalize();
    self.move(moveVec, dt, target, true);
    this.traceDecision(
      dist > self.config.frameData.meleeRange ? 'approach' : 'neutral',
      'reposicionar',
      dist > self.config.frameData.meleeRange ? 'aproximar até o alcance de M1' : 'circular e controlar espaço',
      self,
      target,
      dist
    );
  }

  private updateComboSequence(
    dt: number,
    self: Fighter,
    target: Fighter,
    vfx: VfxManager,
    cb: CombatCallbacks,
    dist: number,
    profile: AIDifficultyProfile
  ): boolean {
    if (self.state !== 'attack') {
      this.observedComboStep = self.comboStep;
      this.attemptedFollowupStep = -1;
      this.pendingFollowupStep = -1;
      this.followupTimer = 0;
      return false;
    }

    if (self.comboStep !== this.observedComboStep) {
      this.observedComboStep = self.comboStep;
      this.attemptedFollowupStep = -1;
      this.pendingFollowupStep = -1;
      this.followupTimer = 0;
    }

    if (self.comboStep >= self.comboLength) {
      this.traceDecision('finalization', 'aguardar finisher', 'fim da sequência M1', self, target, dist);
      return true;
    }

    const step = self.currentAttackStep;
    if (!step?.cancelWindow?.toM1) {
      this.traceDecision('recovery', 'aguardar', 'step atual não permite cancelamento para M1', self, target, dist);
      return true;
    }

    if (this.attemptedFollowupStep === self.comboStep) return true;

    if (this.pendingFollowupStep !== self.comboStep) {
      this.pendingFollowupStep = self.comboStep;
      this.followupTimer = profile.comboDelay;
    }
    this.followupTimer = Math.max(0, this.followupTimer - dt);
    if (this.followupTimer > 0 || !self.canComboCancel('m1')) return true;

    const targetVulnerable = self.attackConnected
      ? target.state === 'hitstun' || target.state === 'knockdown'
      : target.actionRecovery > 0 && this.difficulty !== 'easy';
    const inFollowupRange =
      dist <= self.config.frameData.meleeRange + 0.6 &&
      Math.abs(target.position.y - self.position.y) <= 4.5;
    if (target.hp <= 0 || target.invulnTimer > 0 || !targetVulnerable || !inFollowupRange) {
      this.attemptedFollowupStep = self.comboStep;
      this.traceDecision(
        'recovery',
        'encerrar sequência',
        target.invulnTimer > 0
          ? 'alvo invulnerável'
          : !targetVulnerable
            ? `alvo recuperou controle (${target.state})`
            : 'alvo fora do alcance do próximo golpe',
        self,
        target,
        dist
      );
      return true;
    }

    const currentStep = self.comboStep;
    self.attackM1(target, vfx, cb, this.currentRushRoute);
    this.attemptedFollowupStep = currentStep;
    this.pendingFollowupStep = -1;
    if (self.comboStep === self.comboLength) {
      this.neutralPauseTimer = this.difficulty === 'hard' ? 0.45 : 0.75;
    }
    this.traceDecision('combo', 'M1 seguinte', `hit-confirm step ${currentStep} → ${self.comboStep}`, self, target, dist);
    return true;
  }

  private chooseRushRoute(target: Fighter): ComboRoute {
    if (this.difficulty === 'easy') return 'neutral';
    if (target.isBlocking && target.guard > 0) return 'down';
    if (!target.onGround) return 'up';
    if (this.difficulty === 'normal' && Math.random() < 0.55) return 'neutral';

    const routes: ComboRoute[] = ['neutral', 'up', 'down'];
    return routes[Math.floor(Math.random() * routes.length)];
  }

  private getCombatState(self: Fighter, target: Fighter, dist: number): AICombatState {
    if (self.state === 'attack') {
      if (self.comboStep >= self.comboLength) return 'finalization';
      if (self.attackConnected && self.currentAttackStep?.cancelWindow?.toM1) return 'confirmation';
      return 'recovery';
    }
    if (self.state === 'hitstun' || self.state === 'knockdown' || self.state === 'getup') return 'recovery';
    if (self.state === 'skill' && self.canComboCancel('skill')) return 'confirmation';
    if (target.state === 'attack' || target.state === 'skill') return 'defense';
    if (dist > self.config.frameData.meleeRange) return 'approach';
    if (target.state === 'hitstun' || target.state === 'knockdown') return 'pressure';
    return 'neutral';
  }

  private traceDecision(
    state: AICombatState,
    action: string,
    reason: string,
    self: Fighter,
    target: Fighter,
    dist: number
  ) {
    this.combatState = state;
    if (!this.debugEnabled) return;

    const signature = `${state}|${action}|${reason}|${self.config.id}|${self.comboRoute}|${self.comboStep}|${target.state}`;
    if (signature === this.lastDebugSignature) return;
    this.lastDebugSignature = signature;
    console.debug('[FighterAI]', {
      difficulty: this.difficulty,
      state: this.combatState,
      action,
      reason,
      attackId: `${self.config.id}:${self.comboRoute}:${self.comboStep}`,
      nextAttack: self.comboStep > 0 && self.comboStep < self.comboLength ? self.comboStep + 1 : null,
      targetState: target.state,
      distance: Number(dist.toFixed(2)),
      cancelWindow: self.currentAttackStep?.cancelWindow ?? null,
      canCancelToM1: self.canComboCancel('m1'),
    });
  }
}

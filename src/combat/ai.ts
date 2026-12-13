import * as THREE from 'three';
import { ComboRoute, Difficulty } from '../types';
import { Fighter, CombatCallbacks } from './fighter';
import { canInterceptProjectile, hasIncomingProjectile, rankAvailableSkills, shouldHoldSkillCharge } from './aiSkillPolicy';
import { FIGHTER_AI_PROFILES } from './aiProfiles';
import { VfxManager } from '../rendering/vfx';

type AICombatState =
  | 'neutral'
  | 'approach'
  | 'pressure'
  | 'combo'
  | 'recovery'
  | 'defense'
  | 'finalization';

interface AIDifficultyProfile {
  reaction: number;
  jitter: number;
  punishChance: number;
  grabChance: number;
  breakerThreshold: number;
  assistChance: number;
  aggression: number;
  skillGap: number;
  defenseChance: number;
  confirmChance: number;
}

const AI_DIFFICULTY_PROFILES: Record<Difficulty, AIDifficultyProfile> = {
  easy: {
    reaction: 0.35, jitter: 0.20, punishChance: 0.28, grabChance: 0.12, breakerThreshold: 5, assistChance: 0.12,
    aggression: 0.64,
    skillGap: 3.2,
    defenseChance: 0.38,
    confirmChance: 0.15,
  },
  normal: {
    reaction: 0.22, jitter: 0.13, punishChance: 0.72, grabChance: 0.30, breakerThreshold: 4, assistChance: 0.48, aggression: 0.84, skillGap: 2.2, defenseChance: 0.66,
    confirmChance: 0.5,
  },
  hard: {
    reaction: 0.14, jitter: 0.09, punishChance: 0.92, grabChance: 0.50, breakerThreshold: 3, assistChance: 0.65, aggression: 0.93, skillGap: 1.8, defenseChance: 0.82,
    confirmChance: 0.62,
  },
  expert: {
    reaction: 0.12, jitter: 0.07, punishChance: 0.97, grabChance: 0.58, breakerThreshold: 3, assistChance: 0.75,
    aggression: 0.97, skillGap: 1.55, defenseChance: 0.88, confirmChance: 0.78,
  },
};

export class FighterAI {
  private difficulty: Difficulty;
  private decisionTimer = 0.4;
  private skillBreathTimer = 2.0; // Prevents AI from dumping skills nonstop (Sparking Zero cadence!)
  private neutralPauseTimer = 0;
  private strafeDir = 1;
  private wantBlockTimer = 0;
  private simonProjectileGuard: 'waiting' | 'blocked' | null = null;
  private breakerConsidered = false;
  private assistDecisionStep: Fighter['currentAttackStep'] = null;
  private assistRecoveryConsidered = false;
  private observedGuardTime = 0;
  private grabDecisionCooldown = 0;
  private currentRushRoute: ComboRoute = 'neutral';
  private extensionStep: Fighter['currentAttackStep'] = null;
  private threat = '';
  private reactionRemaining = 0;
  private reacted = false;
  private guardHistory = 0;
  private lastSkill = '';
  private readonly direction = new THREE.Vector3();
  private readonly movement = new THREE.Vector3();
  public readonly metrics = { starts: 0, finishersIssued: 0, skills: 0, punishes: 0, blocks: 0 };

  private combatState: AICombatState = 'neutral';
  private lastDebugSignature = '';
  private readonly debugEnabled: boolean;

  constructor(difficulty: Difficulty, private readonly random = Math.random) {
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
    const recovery = target.actionRecovery;

    self.gyro?.updateBotInput(target, dt, this.difficulty);
    const defaults = AI_DIFFICULTY_PROFILES[this.difficulty];
    const weights = self.config.aiWeights?.[self.awakened ? 'awakened' : 'base'];
    if (weights) self.glideHeld = false;
    const profile = weights ? {
      ...defaults, aggression: defaults.aggression * (0.55 + 0.5 * weights.aggression),
      defenseChance: defaults.defenseChance * (0.55 + 0.5 * weights.defense),
      punishChance: defaults.punishChance * (0.55 + 0.5 * weights.punishment),
      skillGap: defaults.skillGap * (0.72 + 0.44 * weights.patience),
    } : defaults;
    this.observedGuardTime = target.isBlocking ? this.observedGuardTime + dt : 0;
    this.grabDecisionCooldown = Math.max(0, this.grabDecisionCooldown - dt);
    if (this.skillBreathTimer > 0) this.skillBreathTimer -= dt;
    if (this.neutralPauseTimer > 0) this.neutralPauseTimer -= dt;

    this.decisionTimer -= dt;
    this.guardHistory += (Number(target.isBlocking) - this.guardHistory) * Math.min(1, dt / 3);
    const dir = this.direction.subVectors(target.position, self.position).setY(0);
    const dist = dir.length();
    if (dist > 0.01) dir.divideScalar(dist);
    else dir.set(0, 0, 1);
    const height = Math.abs(self.position.y - target.position.y);
    const melee = self.config.frameData.meleeRange;
    const style = FIGHTER_AI_PROFILES[self.config.id];
    const openingRange = style.preferMeleeAtReach && self.onGround
      ? (melee + (self.config.attackRoutes.neutral.steps[0].hits?.[0]?.reachBonus ?? 0)) * self.combatScale
      : melee;
    const advanced = this.difficulty === 'hard' || this.difficulty === 'expert';
    const incoming = hasIncomingProjectile(self, vfx.projectiles, target);
    if (self.chargeStatus) {
      const tier = self.chargeWindow;
      const skill = self.activeSkills[self.chargeStatus.slot];
      const close = dist <= skill.range;
      const confirmExpires = target.state === 'hitstun' &&
        self.skillElapsed + target.stateTimer < (skill.charge?.perfectFrom ?? 0) + skill.startup;
      if (tier === 'perfect' || (tier === 'quick' && close &&
        (this.difficulty === 'easy' || incoming || confirmExpires || target.state === 'attack' ||
          target.state === 'dash' || (target.state === 'skill' && recovery <= 0)))) {
        self.releaseSkill(self.chargeStatus.slot);
      }
      return;
    }
    const threat = incoming ? 'projectile' :
      dist < 6 && recovery <= 0 &&
      (target.state === 'attack' || target.state === 'skill' || target.state === 'grab' ||
        target.state === 'ultimate' || (advanced && style.interceptDash && target.state === 'dash'))
        ? target.state + ':' + target.comboStep + ':' + target.activeSkillId : '';
    if (threat !== this.threat) {
      this.threat = threat;
      this.reactionRemaining = profile.reaction + this.random() * profile.jitter;
      this.reacted = false;
    } else {
      this.reactionRemaining -= dt;
    }

    if (self.state !== 'hitstun') this.breakerConsidered = false;
    const completedEnder = target.state === 'attack' && target.comboStep === target.comboLength &&
      target.comboRoute !== 'up' && target.attackHitDone;
    if (self.canUseAssistBreaker && !this.breakerConsidered && !completedEnder && target.state !== 'ultimate') {
      const threshold = profile.breakerThreshold;
      if (self.hitsTakenInCombo >= threshold - Number(self.hp < self.maxHp * 0.25)) {
        this.breakerConsidered = true;
        if (tower?.tryBreaker?.()) return;
      }
    }

    // Sparking Zero readable pacing per difficulty
    if (self.state === 'hitstun' || self.state === 'knockdown' || self.state === 'getup') {
      this.wantBlockTimer = 0;
      this.simonProjectileGuard = null;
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

    if (self.state === 'dash' && self.canComboCancel('m1') && dist <= melee + 0.6 &&
      height <= 4.5 && target.invulnTimer <= 0) {
      this.startM1(self, target, vfx, cb);
      return;
    }
    if (self.state === 'attack') {
      const chase = target.state === 'hitstun' || target.state === 'knockdown';
      if (weights && this.difficulty !== 'easy' && self.canComboCancel('ultimate') &&
        this.tryUltimate(self, target, vfx, cb, dist, height, recovery)) return;
      const stormReserve = advanced ? 25 : 45;
      if (this.difficulty !== 'easy' && self.attackConnected && self.canComboCancel('dash') && chase &&
        (height > 2.2 || dist > melee + 0.6) && dist < 13 && target.invulnTimer <= 0 &&
        (self.stormGauge >= stormReserve || (advanced && (weights?.aerial ?? 0) > 0.8 && !self.hebi?.wingDashSpent))) {
        self.dash(dir, target, vfx, cb, 0, true, true);
        if (self.state !== 'attack') return;
      }
      if (this.difficulty !== 'easy' && self.attackConnected && target.state === 'hitstun' &&
        self.canComboCancel('skill') && this.extensionStep !== self.currentAttackStep) {
        this.extensionStep = self.currentAttackStep;
        if (this.skillBreathTimer <= 0 && this.random() < profile.confirmChance) {
          const extension = rankAvailableSkills(self, target, dist, vfx.projectiles, this.lastSkill)
            .find(({ skill }) => skill.damage > 0 && (skill.category !== 'utility' || skill.resumeM1After === self.comboStep) &&
              (skill.charge ? skill.firstContactDelay ?? skill.startup : skill.startup + (skill.firstContactDelay ?? 0)) <= target.stateTimer);
          if (extension && self.useSkill(extension.slot, target, vfx, cb,
            !!extension.skill.charge && extension.skill.charge.tapReleaseTime === undefined)) {
            this.recordSkill(extension.skill.id, profile.skillGap);
            this.traceDecision('combo', extension.skill.name, 'Skill Cancel confirmado', self, target, dist);
            return;
          }
        }
      }
      this.updateComboSequence(self, target, vfx, cb, dist);
      return;
    }
    this.extensionStep = null;

    if (this.wantBlockTimer > 0) {
      if (this.simonProjectileGuard && self.inBlockstun) this.simonProjectileGuard = 'blocked';
      if (this.simonProjectileGuard === 'blocked' && self.isBlocking && (self.inBlockstun || incoming)) return;
      if (this.simonProjectileGuard === 'blocked' && !self.inBlockstun && self.isBlocking && !threat) {
        this.simonProjectileGuard = null;
        this.wantBlockTimer = 0;
        self.setBlocking(false);
        if (self.onGround && target.onGround && target.invulnTimer <= 0 && dist > melee && dist <= 10) {
          const advance = self.activeSkills[0];
          const shotArrival = advance.startup + Math.max(0, dist - 3) / 32;
          if (advance.id === 'drill_rush' && recovery >= shotArrival && self.useSkill(0, target, vfx, cb)) {
            this.recordSkill(self.activeSkills[0].id, profile.skillGap);
            this.traceDecision('approach', self.activeSkills[0].name, 'avanço após bloquear um projétil', self, target, dist);
            return;
          }
          if (recovery > 0 && self.dashCooldown <= 0) {
            self.dash(dir, target, vfx, cb);
            if (self.state === 'dash') {
              this.traceDecision('approach', 'dash', 'avanço após bloquear um projétil', self, target, dist);
              return;
            }
          }
          self.move(dir, dt, target, true);
          this.traceDecision('approach', 'avançar', 'guarda recuperada e rota livre', self, target, dist);
          return;
        }
      }
      this.wantBlockTimer -= dt;
      if (this.wantBlockTimer > 0 && self.isBlocking) return;
      this.wantBlockTimer = 0;
      this.simonProjectileGuard = null;
      self.setBlocking(false);
    }
    if ((!self.canAct() && !self.canComboCancel('skill')) || self.inBlockstun) return;

    const punishTime = Math.max(recovery, target.state === 'hitstun' ? target.stateTimer : 0);
    const chargeWindow = target.state === 'knockdown' ? target.stateTimer : punishTime;
    const vulnerable = target.invulnTimer <= 0 && !target.isBlocking && target.state !== 'getup';
    if (this.tryUltimate(self, target, vfx, cb, dist, height, recovery)) return;

    const guardSlot = incoming && !this.reacted && self.onGround ? self.activeSkills.findIndex((skill, slot) =>
      skill.projectileGuardDuration && self.canUseSkill(slot) && canInterceptProjectile(self, target, skill, vfx.projectiles)) : -1;
    const canCommitBarrier = guardSlot >= 0 && this.difficulty === 'expert' &&
      this.reactionRemaining <= profile.reaction / 2;
    if (guardSlot >= 0 && this.reactionRemaining > 0 && !canCommitBarrier && self.canAct()) {
      self.move(this.movement.set(0, 0, 0), dt, target, true);
      return;
    }

    const approachingDash = style.interceptDash && advanced && target.state === 'dash' && target.onGround &&
      dir.dot(target.velocity) < -5 && target.invulnTimer <= 0;
    const reactToDashNow = approachingDash && self.activeSkills.some((skill, slot) =>
      skill.tags.includes('counter') && dist <= skill.range && self.canUseSkill(slot));
    if (threat && !this.reacted && (this.reactionRemaining <= 0 || canCommitBarrier || reactToDashNow) && self.canAct()) {
      this.reacted = true;
      if (this.random() < profile.defenseChance) {
        if (guardSlot >= 0 && self.useSkill(guardSlot, target, vfx, cb)) {
          this.recordSkill(self.activeSkills[guardSlot].id, profile.skillGap);
          this.traceDecision('defense', self.activeSkills[guardSlot].name, 'interceptar projétil frontal', self, target, dist);
          return;
        }
        if (advanced && !incoming && (approachingDash || (target.state === 'attack' && target.currentAttackStep)) && target.onGround) {
          const counter = rankAvailableSkills(self, target, dist, vfx.projectiles, this.lastSkill)
            .find(({ skill, score }) => score >= 12 &&
              (skill.tags.includes('counter') || (approachingDash && skill.id === 'bisento_spin')));
          if (counter && self.useSkill(counter.slot, target, vfx, cb)) {
            this.recordSkill(counter.skill.id, profile.skillGap);
            this.traceDecision('defense', counter.skill.name, 'interceptar aproximação física', self, target, dist);
            return;
          }
        }
        if ((target.state === 'grab' || (incoming && self.guard <= 15)) && self.dashCooldown <= 0) {
          this.movement.set(-dir.z, 0, dir.x).multiplyScalar(this.strafeDir);
          if (self.position.dot(this.movement) > 0) this.movement.negate();
          self.dash(this.movement, target, vfx, cb, 1, true);
          return;
        }
        self.setBlocking(true, self.guard > 15 && this.random() < profile.confirmChance * 0.75);
        if (self.isBlocking) {
          this.wantBlockTimer = 0.24 + this.random() * 0.20;
          if (incoming && self.config.id === 'simon') this.simonProjectileGuard = 'waiting';
          this.metrics.blocks++;
          this.traceDecision('defense', 'block', 'reação a ameaça observável', self, target, dist);
          return;
        }
      }
    }

    if (self.state === 'skill' && vulnerable && target.state === 'hitstun' &&
      dist <= melee && height <= 2 && punishTime >= self.config.frameData.lightStartup) {
      this.startM1(self, target, vfx, cb);
      if (!self.canComboCancel('skill')) return;
    }

    if (tower?.avoidance && self.canAct() && this.difficulty !== 'easy') {
      self.setBlocking(false);
      self.move(tower.avoidance, dt, target, true);
      this.traceDecision('defense', 'evitar orbe', 'saindo da área do perigo da torre', self, target, dist);
      return;
    }

    if (this.decisionTimer <= 0) {
      this.decisionTimer = profile.reaction * 0.75 + this.random() * 0.09;
      if (this.random() < 0.35) this.strafeDir *= -1;
      if (recovery >= self.config.frameData.lightStartup && vulnerable &&
        dist <= openingRange && Math.abs(target.position.y - self.position.y) <= 1.6 &&
        this.random() < profile.punishChance) {
        if (this.startM1(self, target, vfx, cb)) {
          this.metrics.punishes++;
          return;
        }
      }
      if (self.config.grab && this.observedGuardTime >= 0.25 && dist <= self.config.grab.attemptRange &&
        target.onGround && target.invulnTimer <= 0 && this.grabDecisionCooldown <= 0) {
        this.grabDecisionCooldown = 1.4;
        if (this.random() < profile.grabChance + this.guardHistory * profile.aggression * 0.25 && self.startGrab(target)) return;
      }

      // Respect wakeup invulnerability — circle cleanly instead of swinging into air!
      if (target.invulnTimer > 0.2) {
        this.neutralPauseTimer = 0.45;
      }

      if (tower?.tryAcademyAssist && self.canAct() &&
        (dist > 9 || (recovery > 0 && dist > 6)) &&
        this.random() < profile.aggression && tower.tryAcademyAssist()) {
        this.traceDecision('neutral', 'haltere e assistência', 'janela segura para treinar na Academia', self, target, dist);
        return;
      }

      // Prefer a kit-specific answer when the telegraph and distance make it viable.
      const fusionPending = self.awakened &&
        vfx.projectiles.some(projectile => projectile.ownerId === self.slotIndex && projectile.tag === 'gojo_blue');
      const canChooseSkill = this.neutralPauseTimer <= 0 && (!threat || this.reactionRemaining <= 0);
      const choices = canChooseSkill && (this.skillBreathTimer <= 0 || fusionPending)
        ? rankAvailableSkills(self, target, dist, vfx.projectiles, this.lastSkill)
          .filter(({ skill, score }) => this.skillBreathTimer <= 0 || (skill.id === 'red' && score >= 17)) : [];
      const counter = choices[0];
      if (counter && counter.score >= 11 && (!threat || this.reactionRemaining <= 0) && this.random() < profile.defenseChance + 0.15 &&
        self.useSkill(counter.slot, target, vfx, cb, shouldHoldSkillCharge(counter.skill, chargeWindow, dist))) {
        this.recordSkill(counter.skill.id, profile.skillGap);
        this.traceDecision('defense', counter.skill.name, 'resposta ao avanço, salto ou projétil', self, target, dist);
        return;
      }

      if (self.stormGauge >= 100 && !self.awakened && !threat &&
        (dist >= style.awakenDistance || punishTime >= 1.15) && self.activateAwakening(vfx, cb)) {
        this.traceDecision('finalization', 'Awakening', 'tempo seguro para ativação', self, target, dist);
        return;
      }

      if (style.preferMeleeAtReach && dist <= openingRange && height <= 1.6 && vulnerable &&
        this.neutralPauseTimer <= 0 && this.random() < profile.aggression && this.startM1(self, target, vfx, cb)) return;

      if (choices.length > 0 && this.random() < Math.min(0.96, profile.aggression * choices[0].score / 9)) {
        const chosen = choices.find(({ slot, skill }) =>
          self.useSkill(slot, target, vfx, cb, shouldHoldSkillCharge(skill, chargeWindow, dist)));
        if (chosen) {
          this.recordSkill(chosen.skill.id, profile.skillGap + this.random() * 0.5);
          this.traceDecision('pressure', chosen.skill.name, 'categoria e situação favoráveis', self, target, dist);
          return;
        }
      }

      const airSetupDistance = this.difficulty === 'expert' ? Math.max(6, openingRange + 0.4) : style.dash;
      if (self.awakened && (weights?.aerial ?? 0) > 0.8 && advanced &&
        !threat && !target.isBlocking && target.invulnTimer <= 0 && self.onGround && target.onGround &&
        dist >= airSetupDistance && this.skillBreathTimer <= 0 &&
        self.activeSkills.some((skill, slot) => skill.hoverStartup && dist <= skill.range && self.canUseSkill(slot)) &&
        self.jump()) {
        this.traceDecision('pressure', 'salto', 'ângulo aéreo para a assinatura', self, target, dist);
        return;
      }

      // Dash to close gap when far away
      if (dist > style.dash && self.dashCooldown <= 0 && this.neutralPauseTimer <= 0 && this.random() < profile.aggression * 0.45) {
        self.dash(dir, target, vfx, cb);
        this.traceDecision('approach', 'dash', 'adversário fora do alcance de pressão', self, target, dist);
        return;
      }

      // Clean 4-hit Rush Combo with consistent route per exchange (uses fighter's real meleeRange!)
      if (dist <= openingRange && height <= 1.6 && target.invulnTimer <= 0 && this.neutralPauseTimer <= 0 && this.random() < profile.aggression) {
        if (this.startM1(self, target, vfx, cb)) return;
      }
    }

    // Readable footsies / circling movement
    const moveVec = this.movement.set(-dir.z, 0, dir.x).multiplyScalar(this.strafeDir * 0.45);
    const rangedReady = style.ranged > melee && self.activeSkills.some((skill, slot) => skill.range > melee &&
      skill.range >= style.ranged && self.canUseSkill(slot) &&
      (!skill.hoverStartup || (!self.onGround && target.onGround)) &&
      (skill.tags.includes('projectile') || skill.id === 'guided_spin'));
    const spacing = rangedReady && this.skillBreathTimer <= 0 && !target.isBlocking
      ? style.ranged : Math.min(style.spacing, openingRange - 0.35);
    if (this.neutralPauseTimer > 0 || target.invulnTimer > 0 ||
      (weights && this.difficulty !== 'easy' && this.guardHistory * weights.patience > 0.53)) {
      if (dist < 4.5) moveVec.addScaledVector(dir, -0.35);
    } else if (dist > spacing + 0.2) {
      moveVec.add(dir);
    } else if (dist < spacing - 0.8) {
      moveVec.addScaledVector(dir, -0.4);
    }
    if (self.awakened && !self.onGround && (weights?.aerial ?? 0) > 0.8 && this.difficulty !== 'easy') {
      self.glideHeld = dist > melee && self.velocity.y <= 0 && !incoming;
    }
    const pickup = this.difficulty !== 'easy' && dist > 6 && !incoming && !threat && (self.gyro?.stock ?? 2) <= 1
      ? self.gyro?.pickupTarget() : undefined;
    if (pickup) moveVec.copy(pickup).sub(self.position).setY(0).normalize();
    if (Math.hypot(self.position.x, self.position.z) > self.arenaRadius - 3 && self.position.dot(moveVec) > 0) {
      moveVec.addScaledVector(self.position, -0.65 / self.arenaRadius).setY(0);
    }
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

  private tryUltimate(self: Fighter, target: Fighter, vfx: VfxManager, cb: CombatCallbacks,
    dist: number, height: number, recovery: number) {
    if (target.invulnTimer > 0 || target.isBlocking || target.state === 'getup' || height > 2.4) return false;
    const sequence = self.config.ultimateSequence;
    const split = self.config.splitStormUltimates;
    const punishTime = Math.max(recovery, target.state === 'hitstun' ? target.stateTimer : 0);
    const selections = split ? (['maximum', 'standard'] as const) : (['standard'] as const);
    for (const selection of selections) {
      if (!self.canAffordUltimate(selection)) continue;
      const high = split ? selection === 'maximum' : self.awakened;
      const opening = high ? sequence.awakenedOpeningHitbox : sequence.baseOpeningHitbox;
      const range = (!high && sequence.baseTargetRange) || (self.gyro && !self.gyro.mounted ? self.activeUltimate.hitbox.radius :
        (opening.radius + (opening.shape === 'capsule' ? opening.range : 0)) * self.combatScale);
      const lethal = target.hp <= (high ? self.config.awakenedUltimate?.damage ?? self.activeUltimate.damage : self.activeUltimate.damage);
      const style = FIGHTER_AI_PROFILES[self.config.id];
      const canSaveForAwakening = !self.awakened && !lethal && self.hp >= self.maxHp * 0.35 &&
        target.hp >= target.maxHp * style.saveStormAboveEnemyHp;
      if (canSaveForAwakening) continue;
      if (split && high && self.atmosphericPreparation <= 0 && self.awakeningTimer > 5 && !lethal &&
        self.hp > self.maxHp * 0.45) continue;
      const spend = split ? high || lethal || self.stormGauge >= 75
        : self.awakened ? lethal || self.awakeningTimer < 5 :
        lethal || (self.stormGauge < 100 && (self.hp < self.maxHp * 0.35 || self.stormGauge >= 75));
      if (spend && dist <= range && punishTime >= self.ultimateStartupAgainst(target, selection) &&
        self.activateUltimate(target, vfx, cb, selection)) {
        this.traceDecision('finalization', 'Ultimate', 'janela confirmada e alvo em alcance', self, target, dist);
        return true;
      }
    }
    return false;
  }

  public shouldCallAssist(self: Fighter, target: Fighter, charges: number, breakerCost: number, partner?: Fighter): boolean {
    if (charges <= 0 || target.invulnTimer > 0 || target.hp <= 0) return false;
    const assist = partner?.config.assistConfig;
    const distance = Math.hypot(target.position.x - self.position.x, target.position.z - self.position.z);
    const recovery = target.actionRecovery;
    if (recovery <= 0) this.assistRecoveryConsidered = false;
    if (this.difficulty === 'expert' && FIGHTER_AI_PROFILES[self.config.id].coverWithAssist &&
      assist?.arrival === 'hold' && self.canAct() && !self.isBlocking && !target.isBlocking &&
      target.onGround && self.onGround && charges >= breakerCost && self.hp >= self.maxHp * 0.5 &&
      distance > self.config.frameData.meleeRange && distance + 1 <= assist.range &&
      recovery >= assist.startup && !this.assistRecoveryConsidered) {
      this.assistRecoveryConsidered = true;
      return true;
    }
    if (self.state !== 'attack' || !self.attackConnected) {
      this.assistDecisionStep = null;
      return false;
    }
    const step = self.currentAttackStep;
    if (!step || this.assistDecisionStep === step ||
      target.state !== 'hitstun' || self.comboStep >= self.comboLength ||
      (self.config.restrictM1Assist && !self.canComboCancel('assist'))) return false;
    if (assist?.arrival === 'hold' && distance + 1 > assist.range) return false;
    if (assist && this.difficulty === 'expert' && self.currentAttackStep?.cancelWindow?.toM1 !== true &&
      target.stateTimer < assist.startup) return false;
    if (charges >= breakerCost && self.hp < self.maxHp * 0.35) return false;
    this.assistDecisionStep = step;
    return this.random() < AI_DIFFICULTY_PROFILES[this.difficulty].assistChance;
  }

  private recordSkill(id: string, gap: number) {
    this.lastSkill = id;
    this.skillBreathTimer = gap;
    this.metrics.skills++;
  }

  private startM1(self: Fighter, target: Fighter, vfx: VfxManager, cb: CombatCallbacks) {
    this.currentRushRoute = this.chooseRushRoute(self, target);
    self.attackM1(target, vfx, cb, this.currentRushRoute);
    if (self.state !== 'attack') return false;
    this.metrics.starts++;
    this.traceDecision('pressure', 'M1', 'início de sequência', self, target, self.position.distanceTo(target.position));
    return true;
  }

  private updateComboSequence(self: Fighter, target: Fighter, vfx: VfxManager, cb: CombatCallbacks, dist: number) {
    if (self.comboStep >= self.comboLength || !self.canComboCancel('m1')) return;
    const inRange = dist <= self.config.frameData.meleeRange + (self.attackConnected ? 0.9 : 0.2) &&
      Math.abs(target.position.y - self.position.y) <= 4.5;
    const viable = self.attackConnected || target.actionRecovery >= self.config.frameData.lightStartup;
    if (!viable || !inRange || target.invulnTimer > 0) return;

    const step = self.comboStep;
    const route = self.config.m1ComboMode === 'finisherInput' && step === self.comboLength - 1
      ? this.chooseRushRoute(self, target) : this.currentRushRoute;
    self.attackM1(target, vfx, cb, route);
    if (self.comboStep === step) return;
    if (self.comboStep === self.comboLength) {
      this.metrics.finishersIssued++;
      this.neutralPauseTimer = this.difficulty === 'easy' ? 0.40 : 0.12;
    }
    this.traceDecision('combo', 'M1 seguinte', 'janela válida para a próxima etapa', self, target, dist);
  }

  private chooseRushRoute(self: Fighter, target: Fighter): ComboRoute {
    if (this.difficulty === 'easy') return 'neutral';
    if (target.isBlocking && target.guard > 0) return 'down';
    if (!target.onGround) return 'up';
    if (Math.hypot(target.position.x, target.position.z) > target.arenaRadius - 4) return 'neutral';
    const weights = self.config.aiWeights?.[self.awakened ? 'awakened' : 'base'];
    if (weights && this.difficulty !== 'normal' && self.awakened && this.random() < weights.aerial * weights.risk) return 'up';
    if (this.difficulty === 'normal' && this.random() < 0.55) return 'neutral';

    const routes: ComboRoute[] = ['neutral', 'up', 'down'];
    return routes[Math.floor(this.random() * routes.length)];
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
      confirmed: self.attackConnected,
      storm: self.stormGauge,
      reactionRemaining: Math.max(0, this.reactionRemaining),
      guardHistory: this.guardHistory,
      metrics: { ...this.metrics },
      cancelWindow: self.currentAttackStep?.cancelWindow ?? null,
      canCancelToM1: self.canComboCancel('m1'),
    });
  }
}

import * as THREE from 'three';
import { ComboRoute, Difficulty } from '../types';
import { Fighter, CombatCallbacks } from './fighter';
import { canInterceptProjectile, hasIncomingProjectile, rankAvailableSkills, shouldHoldSkillCharge } from './aiSkillPolicy';
import { FIGHTER_AI_PROFILES } from './aiProfiles';
import { observablePhase, observeOpponent, readAction, type ObservedAction } from './aiPerception';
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
  decisionMin: number;
  decisionSpread: number;
  mistakeChance: number;
  breathingRoom: number;
  adaptation: number;
}

const AI_DIFFICULTY_PROFILES: Record<Difficulty, AIDifficultyProfile> = {
  easy: {
    reaction: 0.45, jitter: 0.30, punishChance: 0.20, grabChance: 0.12, breakerThreshold: 5, assistChance: 0.12,
    aggression: 0.35,
    skillGap: 3.2,
    defenseChance: 0.38,
    confirmChance: 0.25, decisionMin: 0.35, decisionSpread: 0.25, mistakeChance: 0.35, breathingRoom: 0.55, adaptation: 0,
  },
  normal: {
    reaction: 0.30, jitter: 0.20, punishChance: 0.45, grabChance: 0.30, breakerThreshold: 4, assistChance: 0.38, aggression: 0.55, skillGap: 2.5, defenseChance: 0.66,
    confirmChance: 0.50, decisionMin: 0.20, decisionSpread: 0.15, mistakeChance: 0.20, breathingRoom: 0.28, adaptation: 0.25,
  },
  hard: {
    reaction: 0.22, jitter: 0.13, punishChance: 0.70, grabChance: 0.50, breakerThreshold: 3, assistChance: 0.60, aggression: 0.70, skillGap: 1.9, defenseChance: 0.82,
    confirmChance: 0.75, decisionMin: 0.12, decisionSpread: 0.10, mistakeChance: 0.10, breathingRoom: 0.14, adaptation: 0.55,
  },
  expert: {
    reaction: 0.15, jitter: 0.10, punishChance: 0.90, grabChance: 0.58, breakerThreshold: 3, assistChance: 0.75,
    aggression: 0.80, skillGap: 1.55, defenseChance: 0.88, confirmChance: 0.90,
    decisionMin: 0.08, decisionSpread: 0.07, mistakeChance: 0.04, breathingRoom: 0.08, adaptation: 0.85,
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
  private observedAction: ObservedAction = '';
  private observedAt = 0;
  private reactionDelay = 0;
  private clock = 0;
  private previousState: Fighter['state'] = 'idle';
  private punishConsidered = false;
  private lastError = '';
  private lastAction = '';
  private lastReason = '';
  private dashHabit = 0;
  private actionSamples = 0;
  private previousHealth = 0;
  private quietTime = 0;
  private opponentHealth = 0;
  private opponentPhase: ReturnType<typeof observablePhase> = 'idle';
  private phaseAge = 0;
  private guardHistory = 0;
  private lastSkill = '';
  private readonly direction = new THREE.Vector3();
  private readonly movement = new THREE.Vector3();
  public readonly metrics = { starts: 0, finishersIssued: 0, skills: 0, punishes: 0, blocks: 0,
    decisions: 0, missedOpportunities: 0, responses: 0, reactionSeconds: 0 };

  private combatState: AICombatState = 'neutral';
  private lastDebugSignature = '';
  private readonly debugEnabled: boolean;

  constructor(difficulty: Difficulty, private readonly random = Math.random) {
    this.difficulty = difficulty;
    this.debugEnabled =
      typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('aiDebug') === '1';
  }

  forNextRound(): FighterAI {
    return new FighterAI(this.difficulty, this.random);
  }

  debugLines(self: Fighter, target: Fighter, charges: number): string[] {
    const profile = AI_DIFFICULTY_PROFILES[this.difficulty];
    const ms = (seconds: number) => Math.round(Math.max(0, seconds) * 1000);
    return [
      `IA ${this.difficulty} · ${self.config.name} · ${this.combatState} · distância ${self.position.distanceTo(target.position).toFixed(1)}`,
      `Observação ${this.observedAction || 'neutro'} aos ${ms(this.observedAt)} ms · reação ${ms(this.reactionDelay)} ms · faltam ${ms(this.reactionRemaining)} ms`,
      `Decisão ${this.lastAction || 'aguardando'} · ${this.lastReason || 'sem decisão'} · estado ${self.state}`,
      `Intervalo ${ms(profile.decisionMin)}–${ms(profile.decisionMin + profile.decisionSpread)} ms · Storm ${Math.round(self.stormGauge)} · Assist ${charges}`,
      `Punições ${this.metrics.punishes} · erros ${this.metrics.missedOpportunities} · último erro ${this.lastError || 'nenhum'}`,
      `Padrão de dash ${this.actionSamples >= 4 ? Math.round(this.dashHabit * 100) + '%' : 'coletando amostras'}`,
    ];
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
    const phase = observablePhase(target);
    const freshImpact = (phase === 'hitstun' || phase === 'knockdown') && target.hp < this.opponentHealth;
    this.phaseAge = phase !== this.opponentPhase || freshImpact ? 0 : this.phaseAge + dt;
    this.opponentPhase = phase;
    this.opponentHealth = target.hp;
    const observed = observeOpponent(target, this.phaseAge);
    const recovery = observed.recovery;
    this.clock += dt;
    const health = self.hp + observed.hp;
    this.quietTime = health === this.previousHealth ? this.quietTime + dt : 0;
    this.previousHealth = health;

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
    if (self.canAct() && (this.previousState === 'attack' || this.previousState === 'skill' ||
      this.previousState === 'dash' || this.previousState === 'roll')) {
      this.neutralPauseTimer = Math.max(this.neutralPauseTimer, profile.breathingRoom);
    }
    this.previousState = self.state;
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
    const action = readAction(observed, incoming, dist);
    const threat = action && action !== 'recovery' ? action : '';
    const needsApproach = this.quietTime >= 5 && !action && !observed.protectedPose && !observed.isBlocking;
    const stimulus = action === 'attack' ? action + ':' + observed.attackBeat : action;
    if (action !== this.observedAction && action && action !== 'recovery') {
      this.actionSamples++;
      this.dashHabit += (Number(action === 'dash') - this.dashHabit) * 0.22;
    }
    if (stimulus !== this.threat) {
      const recognizedAttack = action === 'recovery' &&
        (this.observedAction === 'skill' || this.observedAction === 'attack');
      this.threat = stimulus;
      this.observedAt = this.clock;
      this.reactionDelay = profile.reaction + this.random() * profile.jitter +
        (action === 'grab' || action === 'projectile' ? 0 : 0.025) +
        (self.canAct() ? 0 : 0.03);
      if (recognizedAttack) this.reactionDelay = Math.max(0.055, Math.min(this.reactionDelay, this.reactionRemaining));
      this.reactionRemaining = this.reactionDelay;
      this.reacted = false;
      this.punishConsidered = false;
    } else {
      this.reactionRemaining -= dt;
    }
    this.observedAction = action;

    if (self.chargeStatus) {
      const tier = self.chargeWindow;
      const skill = self.activeSkills[self.chargeStatus.slot];
      const confirmExpires = observed.state === 'hitstun' &&
        self.skillElapsed + observed.stagger < (skill.charge?.perfectFrom ?? 0) + skill.startup;
      if (tier === 'perfect' || (tier === 'quick' && dist <= skill.range &&
        (this.difficulty === 'easy' || confirmExpires || (!!threat && this.reactionRemaining <= 0)))) {
        self.releaseSkill(self.chargeStatus.slot);
      }
      return;
    }

    if (self.state !== 'hitstun') this.breakerConsidered = false;
    const completedEnder = observed.state === 'attack' && !observed.swinging &&
      target.comboStep === target.comboLength && target.comboRoute !== 'up';
    if (self.canUseAssistBreaker && !this.breakerConsidered && !completedEnder && observed.state !== 'ultimate') {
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
      height <= 4.5 && !observed.protectedPose) {
      this.startM1(self, target, vfx, cb);
      return;
    }
    if (self.state === 'attack') {
      const chase = target.state === 'hitstun' || target.state === 'knockdown';
      if (weights && this.difficulty !== 'easy' && self.canComboCancel('ultimate') &&
        this.tryUltimate(self, target, vfx, cb, dist, height, recovery)) return;
      const stormReserve = advanced ? 25 : 45;
      if (this.difficulty !== 'easy' && self.attackConnected && self.canComboCancel('dash') && chase &&
        (height > 2.2 || dist > melee + 0.6) && dist < 13 && !observed.protectedPose &&
        (self.stormGauge >= stormReserve || (advanced && (weights?.aerial ?? 0) > 0.8 && !self.hebi?.wingDashSpent))) {
        self.dash(dir, target, vfx, cb, 0, true, true);
        if (self.state !== 'attack') return;
      }
      if (this.difficulty !== 'easy' && self.attackConnected && target.state === 'hitstun' &&
        self.canComboCancel('skill') && this.extensionStep !== self.currentAttackStep) {
        this.extensionStep = self.currentAttackStep;
        if (this.skillBreathTimer <= 0 && this.random() < profile.confirmChance) {
          const extension = rankAvailableSkills(self, target, dist, vfx.projectiles, this.lastSkill, observed)
            .find(({ skill }) => skill.damage > 0 && (skill.category !== 'utility' || skill.resumeM1After === self.comboStep) &&
              (skill.charge ? skill.firstContactDelay ?? skill.startup : skill.startup + (skill.firstContactDelay ?? 0)) <= observed.stagger);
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
      if (this.simonProjectileGuard === 'blocked' && !self.inBlockstun && self.isBlocking && !threat &&
        (!action || this.reactionRemaining <= 0)) {
        this.simonProjectileGuard = null;
        this.wantBlockTimer = 0;
        self.setBlocking(false);
        if (self.onGround && observed.onGround && !observed.protectedPose && dist > melee && dist <= 10) {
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

    const punishTime = Math.max(recovery, observed.state === 'hitstun' ? observed.stagger : 0);
    const chargeWindow = observed.state === 'knockdown' ? observed.stagger : punishTime;
    const vulnerable = !observed.protectedPose && !observed.isBlocking;
    if (self.attackConnected && observed.state === 'hitstun' &&
      this.tryUltimate(self, target, vfx, cb, dist, height, recovery)) return;

    const guardSlot = incoming && !this.reacted && self.onGround ? self.activeSkills.findIndex((skill, slot) =>
      skill.projectileGuardDuration && self.canUseSkill(slot) && canInterceptProjectile(self, target, skill, vfx.projectiles)) : -1;
    const approachingDash = style.interceptDash && advanced && target.state === 'dash' && target.onGround &&
      dir.dot(observed.velocity) < -5;
    if (threat && !this.reacted && this.reactionRemaining <= 0 && self.canAct()) {
      this.reacted = true;
      this.metrics.responses++;
      this.metrics.reactionSeconds += this.clock - this.observedAt;
      if (!this.missOpportunity(profile.mistakeChance, 'defesa') && this.random() < profile.defenseChance) {
        if (guardSlot >= 0 && self.useSkill(guardSlot, target, vfx, cb)) {
          this.recordSkill(self.activeSkills[guardSlot].id, profile.skillGap);
          this.traceDecision('defense', self.activeSkills[guardSlot].name, 'interceptar projétil frontal', self, target, dist);
          return;
        }
        if (advanced && !incoming && (approachingDash || observed.swinging) && observed.onGround) {
          const counter = rankAvailableSkills(self, target, dist, vfx.projectiles, this.lastSkill, observed)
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
        self.setBlocking(true, self.guard > 15 && this.random() < profile.confirmChance * 0.38);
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
      this.metrics.decisions++;
      this.decisionTimer = profile.decisionMin + this.random() * profile.decisionSpread;
      if (this.random() < 0.35) this.strafeDir *= -1;
      if (action === 'recovery' && this.reactionRemaining <= 0 && !this.punishConsidered && vulnerable) {
        this.punishConsidered = true;
        if (!this.missOpportunity(profile.mistakeChance, 'punição') && this.random() < profile.punishChance) {
          if (this.tryUltimate(self, target, vfx, cb, dist, height, recovery)) return;
          if (recovery >= self.config.frameData.lightStartup && dist <= openingRange && height <= 1.6 &&
            this.startM1(self, target, vfx, cb)) {
            this.metrics.punishes++;
            return;
          }
        }
      }
      if (self.config.grab && this.observedGuardTime >= 0.25 && dist <= self.config.grab.attemptRange &&
        observed.onGround && !observed.protectedPose && this.grabDecisionCooldown <= 0) {
        this.grabDecisionCooldown = 1.4;
        if (this.random() < profile.grabChance + this.guardHistory * profile.adaptation * 0.25 && self.startGrab(target)) return;
      }

      // Respect wakeup invulnerability — circle cleanly instead of swinging into air!
      if (observed.protectedPose) {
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
      const canChooseSkill = this.neutralPauseTimer <= 0 && (!action || this.reactionRemaining <= 0) && self.canAct();
      const choices = canChooseSkill && (this.skillBreathTimer <= 0 || fusionPending)
        ? rankAvailableSkills(self, target, dist, vfx.projectiles, this.lastSkill, observed)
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

      if ((!action || (observed.state === 'hitstun' && self.attackConnected)) &&
        style.preferMeleeAtReach && dist <= openingRange && height <= 1.6 && vulnerable &&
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
        !threat && !observed.isBlocking && !observed.protectedPose && self.onGround && observed.onGround &&
        dist >= airSetupDistance && this.skillBreathTimer <= 0 &&
        self.activeSkills.some((skill, slot) => skill.hoverStartup && dist <= skill.range && self.canUseSkill(slot)) &&
        self.jump()) {
        this.traceDecision('pressure', 'salto', 'ângulo aéreo para a assinatura', self, target, dist);
        return;
      }

      // Dash to close gap when far away
      const dashRead = !action && this.actionSamples >= 4 && this.dashHabit > 0.55 &&
        dist > melee && dist <= melee + 3 && this.random() < profile.adaptation * 0.4;
      if (dashRead) {
        this.neutralPauseTimer = profile.breathingRoom + 0.15;
        this.traceDecision('neutral', 'recuar', 'antecipação probabilística de avanços repetidos', self, target, dist);
      }
      if (!action && dist > style.dash && self.dashCooldown <= 0 && this.neutralPauseTimer <= 0 && this.random() < profile.aggression * 0.45) {
        self.dash(dir, target, vfx, cb);
        this.traceDecision('approach', 'dash', 'adversário fora do alcance de pressão', self, target, dist);
        return;
      }

      // Clean 4-hit Rush Combo with consistent route per exchange (uses fighter's real meleeRange!)
      if (!action && dist <= openingRange && height <= 1.6 && !observed.protectedPose &&
        this.neutralPauseTimer <= 0 && (needsApproach || this.random() < profile.aggression)) {
        if (this.startM1(self, target, vfx, cb)) return;
      }
    }

    // Readable footsies / circling movement
    const moveVec = this.movement.set(-dir.z, 0, dir.x).multiplyScalar(this.strafeDir * 0.45);
    const rangedReady = style.ranged > melee && self.activeSkills.some((skill, slot) => skill.range > melee &&
      skill.range >= style.ranged && self.canUseSkill(slot) &&
      (!skill.hoverStartup || (!self.onGround && target.onGround)) &&
      (skill.tags.includes('projectile') || skill.id === 'guided_spin'));
    const spacing = !needsApproach && rangedReady && this.skillBreathTimer <= 0 && !target.isBlocking
      ? style.ranged : Math.min(style.spacing, openingRange - 0.35);
    if (this.neutralPauseTimer > 0 || observed.protectedPose ||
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
    const observed = observeOpponent(target, this.phaseAge);
    if (observed.protectedPose || observed.isBlocking || height > 2.4) return false;
    const sequence = self.config.ultimateSequence;
    const split = self.config.splitStormUltimates;
    const punishTime = Math.max(recovery, observed.state === 'hitstun' ? observed.stagger : 0);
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
      const startup = high ? sequence.awakenedStartup : sequence.baseStartup;
      if (spend && dist <= range && punishTime >= startup + 1 / 60 &&
        self.activateUltimate(target, vfx, cb, selection)) {
        this.traceDecision('finalization', 'Ultimate', 'janela confirmada e alvo em alcance', self, target, dist);
        return true;
      }
    }
    return false;
  }

  public shouldCallAssist(self: Fighter, target: Fighter, charges: number, breakerCost: number, partner?: Fighter): boolean {
    const observed = observeOpponent(target, this.phaseAge);
    if (charges <= 0 || observed.protectedPose || observed.hp <= 0) return false;
    const assist = partner?.config.assistConfig;
    const distance = Math.hypot(target.position.x - self.position.x, target.position.z - self.position.z);
    const recovery = observed.recovery;
    if (recovery <= 0) this.assistRecoveryConsidered = false;
    if (this.difficulty === 'expert' && FIGHTER_AI_PROFILES[self.config.id].coverWithAssist &&
      assist?.arrival === 'hold' && self.canAct() && !self.isBlocking && !target.isBlocking &&
      target.onGround && self.onGround && charges >= breakerCost && self.hp >= self.maxHp * 0.5 &&
      distance > self.config.frameData.meleeRange && distance + 1 <= assist.range &&
      recovery >= 0.08 && this.observedAction === 'recovery' && this.reactionRemaining <= 0 &&
      !this.assistRecoveryConsidered) {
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
      observed.stagger < assist.startup) return false;
    if (charges >= breakerCost && self.hp < self.maxHp * 0.35) return false;
    this.assistDecisionStep = step;
    return this.random() < AI_DIFFICULTY_PROFILES[this.difficulty].assistChance;
  }

  private recordSkill(id: string, gap: number) {
    this.lastSkill = id;
    this.skillBreathTimer = gap;
    this.metrics.skills++;
  }

  private missOpportunity(chance: number, action: string): boolean {
    if (this.random() < 1 - chance) return false;
    this.lastError = action;
    this.metrics.missedOpportunities++;
    return true;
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
    const observed = observeOpponent(target, this.phaseAge);
    const viable = self.attackConnected || (this.observedAction === 'recovery' && this.reactionRemaining <= 0 &&
      observed.recovery >= self.config.frameData.lightStartup);
    if (!viable || !inRange || observed.protectedPose) return;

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
    if (action !== 'reposicionar' && action !== 'aguardar') {
      this.lastAction = action;
      this.lastReason = reason;
    }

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
      observedAction: this.observedAction,
      observedAt: this.observedAt,
      evaluatedAt: this.clock,
      reactionDelay: this.reactionDelay,
      commitment: self.state,
      decisionInterval: AI_DIFFICULTY_PROFILES[this.difficulty].decisionMin,
      profile: self.config.id,
      lastError: this.lastError || null,
      dashHabit: this.actionSamples >= 4 ? this.dashHabit : null,
      guardHistory: this.guardHistory,
      metrics: { ...this.metrics },
      cancelWindow: self.currentAttackStep?.cancelWindow ?? null,
      canCancelToM1: self.canComboCancel('m1'),
    });
  }
}

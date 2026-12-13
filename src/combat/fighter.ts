import type { MissionCast } from '../engine/missions';
import * as THREE from 'three';
import { SteelBalls } from '../fighters/gyro/steelBalls';
import { spinReturnBeat } from '../fighters/gyro/combo';
import { gyroGoldenBarrage, gyroTuning } from '../fighters/gyro/config';
import { poseValkyrieRiderLegs } from '../fighters/gyro/model';
import { ActionState, AssistConfig, ChargeTier, CombatToastCue, ComboPoseKey, ComboRoute, ComboStepData, FighterConfig, FighterId, FighterLoadout, FighterSkin, GrabPhase, HitboxDefinition, SkillDef, TowerFighterEffects, UltimateSelection } from '../types';
import { applyFighterLoadout, buildFighterRig, FighterRig, getRigPower, stabilizeRigHips } from '../fighters/models';
import { applyCharacterDashPose, applyCharacterIdlePose, applyCharacterWalkPose } from '../fighters/locomotionPoses';
import { applyHitReaction, createHitReaction, type HitReaction, type ImpactResponse } from '../fighters/impactReactions';
import { animateWhitebeardRig } from '../fighters/whitebeard/animation';
import { ARENA_RADIUS } from '../rendering/arena';
import { VfxManager, type MovementCue } from '../rendering/vfx';
import { sound, type ImpactMaterial } from '../engine/audio';
import { easeInOutCubic, easeOutBack } from '../rendering/techArt';
import { createHurtbox, hitboxIntersectsFighter, meleeContactPoint, segmentHitboxIntersectsFighter, sphereHitboxIntersectsFighter, sweptHitboxIntersectsFighter } from './hitboxes';
import { locomotionBlend, LocomotionGait, steerLocomotion, turnLocomotion } from './locomotion';
import { headingDelta, limitBodyApproach, targetHeading } from './combatMovement';
import { AttackTimeline, impactPortion, sampleAttackMotion, type ScheduledHit } from './attackTimeline';
import { animateComboPose, animatePoseAt } from '../fighters/comboPose';
import { itadoriSkillChoreography, SKILL_BEATS, skillPoseTime } from '../fighters/itadori/skillChoreography';
import { gojoSkillChoreography } from '../fighters/gojo/combo';
import { createSimonDrillSpiral } from '../fighters/simon/drillSpiral';
import { simonComboSpiral } from '../fighters/simon/combo';
import { executeReworkedSkill, reworkedPose } from '../fighters/reworkedSkills';
import { seaquakeTiming } from '../fighters/whitebeard/seaquake';
import { executeItadoriSkill } from '../fighters/itadori/skills';
import { executeSimonSkill } from '../fighters/simon/skills';
import { selectChargeTier } from '../fighters/sasuke/charge';
import { executeHebiSkill, fireHebiDragon, hebiDragonCount } from '../fighters/sasuke/skills';
import { hebiCapturedPose, hebiSkillPose } from '../fighters/sasuke/visuals';
import { HebiAwakening } from '../fighters/sasuke/awakening';
import { hebiTuning, hebiUltTuning } from '../fighters/sasuke/config';
import type { LabContact } from '../lab/labAnalysis';
import type { LabDashEvent } from '../lab/labMovement';
import { FIGHTER_CONFIGS } from '../fighters/configs';
import { COMBO_TUNING, DASH_FEEL_TUNING, M1_FEEL_TUNING, M1_TRACKING_TUNING, MOVEMENT_TUNING, PUSHBLOCK_TUNING, SIMULATION_STEP, SWITCH_DASH_TUNING } from './combatTuning';
import { GRAB_ACTIVE, GRAB_DAMAGE, GRAB_RECOVERY, GRAB_RELEASE_POSE_DURATION, GRAB_STARTUP, GRAB_THROW_DURATION, GRAB_WHIFF_RECOVERY, sampleGrabPath } from './grapple';

export interface CombatCallbacks {
  onHit: (
    attacker: Fighter,
    defender: Fighter,
    damage: number,
    isHeavy: boolean,
    blocked: boolean,
    parried: boolean,
    environmental?: boolean,
    throwRelease?: boolean,
    missionCast?: MissionCast
  ) => void;
  trackMissionCast?: (attacker: Fighter, skillId: string) => MissionCast | undefined;
  onComboEnd?: (defender: Fighter) => void;
  onLabContact?: (attacker: Fighter, defender: Fighter, contact: LabContact) => void;
  onLabDash?: (fighter: Fighter, opponent: Fighter, event: LabDashEvent) => void;
  onCinematic: (fighter: Fighter, mode: 'awakening' | 'ultimate', duration?: number) => void;
  onMeleeFinisher: (attacker: Fighter, name?: string) => void;
  onImpactFrame: (duration?: number) => void;
  onFovKick: (amount: number) => void;
  onShake: (amount: number) => void;
  onHitstop: (duration: number) => void;
  onToast: (text: string, color?: string, cue?: CombatToastCue) => void;
  onAssistCancel?: (owner: Fighter) => void;
}

export interface ExternalCombatModifiers {
  meleeDamage: number;
  meleeRange: number;
  movement: number;
  hurtboxScale: number;
  hpBonus: number;
}

const M1_EXTRA_CONTACT_SCALING_WEIGHT = 0.5;
const ULTIMATE_SCALING_FLOOR = COMBO_TUNING.ultimateScalingFloor;
const M1_GUARD_DAMAGE_SCALE = 0.55;
const COMBO_RECOVERY_HIT_LIMIT = COMBO_TUNING.antiInfiniteHits;
const BOSS_CONTROL_KNOCKBACK_MULT = 0.25;
const BOSS_CONTROL_MAX_HITSTUN = 0.45;
const COMBO_RECOVERY_TIME_LIMIT = COMBO_TUNING.antiInfiniteSeconds;
const RAW_ULTIMATE_REACTION_TIME = 0.12;
const { dash: dashTuning, jump: jumpTuning, roll: rollTuning, locomotion: locomotionTuning } = MOVEMENT_TUNING;

type CancelIntent =
  | { kind: 'm1'; route: ComboRoute; lockedOn: boolean; aerialSecondLockedOn?: boolean }
  | { kind: 'skill'; slot: number; hold: boolean; pressedAt: number }
  | { kind: 'dash'; direction: THREE.Vector3; lateral: number; lockedOn: boolean; forward: boolean;
      followup?: { route: ComboRoute; lockedOn: boolean } }
  | { kind: 'assist' }
  | { kind: 'ultimate'; selection: UltimateSelection };

interface SkillCast {
  definition: SkillDef;
  awakened: boolean;
  damage: number;
  mountHeading?: number;
  charging?: { slot: number; auto: boolean; insight: boolean };
  boost?: ChargeTier;
  m1Confirmed?: boolean;
  resumeStep?: number;
  insightEnhanced?: boolean;
  airborne?: boolean;
}

export class Fighter {
  public readonly hebi?: HebiAwakening;
  public glideHeld = false;
  public m1Awakened = false;
  public wingDashActive = false;
  private activeSkillCast: SkillCast | null = null;
  private skillAdvance: ((dt: number) => boolean) | null = null;
  public skillMotionActive = false;
  public atmosphericPreparation = 0;
  public guestChargeInsight?: boolean;
  public guestChargeTier?: ChargeTier;

  public get chargeStatus() {
    return this.state === 'skill' ? this.pendingSkillCast?.charging : undefined;
  }

  public get combatTime(): number { return this.elapsed; }

  public get rebirthChannel(): boolean {
    return this.awakened && this.state === 'skill' && !!this.activeSkillCast?.definition.regeneration &&
      !this.pendingSkillCast && !!this.skillAdvance;
  }

  public get chargeWindow(): ChargeTier | 'charging' | undefined {
    const insight = this.chargeHasInsight ?? this.guestChargeInsight;
    const charge = this.state === 'skill' ? this.activeSkills.find(skill => skill.id === this.activeSkillId)?.charge : undefined;
    if (insight === undefined || !charge) return undefined;
    return selectChargeTier(charge, this.skillElapsed, insight) ?? 'charging';
  }

  public get chargeHasInsight(): boolean | undefined {
    const charging = this.chargeStatus;
    return charging ? charging.insight && this.insightRemaining > 0 : undefined;
  }

  public get releasedChargeTier(): ChargeTier | undefined {
    return this.state === 'skill' ? this.activeSkillCast?.boost ?? this.guestChargeTier : undefined;
  }

  public readonly slotIndex: number; // 0 = P1, 1 = P2
  public readonly config: FighterConfig;
  public readonly rig: FighterRig;
  public readonly gyro?: SteelBalls;
  public gyroAging = 0;
  public gyroCinematicConfirmed = false;
  public gyroUltimateName = '';
  private gyroBarrage: { launched: number; next: number; goldenTarget?: Fighter } | null = null;

  private updateGyroPose() {
    if (!this.gyro || !this.rig.mountLimbs) return;
    const { body, rightArm, rightForearm, leftArm, leftForearm, breaker, handBall } = this.rig;
    const casting = this.state === 'skill';
    const throwing = casting && ['guided_spin', 'golden_spin', 'resonant_recall'].includes(this.activeSkillId);
    const barraging = this.state === 'ultimate' && !this.gyro.mounted;
    if (breaker) {
      // Regra crítica: Ball Breaker NUNCA aparece fora do Awakening; na Ultimate Desperta só aparece após hit-confirm!
      const showBreaker = this.hp > 0 && (
        (this.awakened && this.state !== 'ultimate') ||
        (this.state === 'ultimate' && this.pendingUltIsTrue && (this.pendingUltConfirmed || this.gyroCinematicConfirmed))
      );
      breaker.visible = showBreaker;
      if (showBreaker) {
        const ultActive = this.state === 'ultimate';
        const bob = Math.sin(this.elapsed * (ultActive ? 8 : 4.5)) * 0.14;
        breaker.position.set(ultActive ? 0.96 : 0.88, (ultActive ? 2.08 : 1.92) + bob, ultActive ? 0.22 : -0.32);
        breaker.scale.setScalar(ultActive ? 1.38 : 1.08);
        breaker.rotation.y = Math.sin(this.elapsed * 3.2) * 0.25;
        breaker.children[2] && (breaker.children[2].rotation.z += 0.09);
        breaker.children[3] && (breaker.children[3].rotation.z -= 0.11);
      }
    }
    if (handBall) {
      const loadedM1 = this.state === 'attack' && this.gyro.stock > 0 &&
        (this.comboStep < this.comboLength || this.attackElapsed < this.attackStartup);
      handBall.visible = loadedM1 || (throwing && this.skillElapsed < this.skillStartup);
      const inHolsters = Math.max(0, this.gyro.stock - Number(handBall.visible));
      this.rig.holsteredSteelBalls?.forEach((ball, index) => { ball.visible = index < inHolsters; });
      const spinPhase = loadedM1 && this.comboStep === 3
        ? THREE.MathUtils.clamp((this.attackElapsed - this.attackStartup) /
          Math.max(0.001, (this.attackDuration - this.attackStartup) * spinReturnBeat), 0, 1) : 0;
      handBall.position.set(0.05 + 0.38 * Math.sin(2 * Math.PI * spinPhase),
        -0.42 - 0.92 * Math.sin(Math.PI * spinPhase), 0.04);
      if (loadedM1 && this.comboStep === 3 && !this.comboStepData()?.poseKeys) {
        rightArm.rotation.x = -1.2;
        rightForearm.rotation.x = -0.4;
        this.rig.rightLeg.rotation.x = 0.1;
      }
    }
    if (this.state === 'attack' && !this.gyro.mounted && !this.comboStepData()?.poseKeys) {
      const windup = this.attackElapsed < this.attackStartup;
      const phase = windup ? this.attackElapsed / this.attackStartup :
        1 - Math.min(1, (this.attackElapsed - this.attackStartup) / Math.max(0.01, this.attackDuration - this.attackStartup));
      const leftSwing = this.comboStep === 2;
      const arm = leftSwing ? leftArm : rightArm;
      const forearm = leftSwing ? leftForearm : rightForearm;
      const side = leftSwing ? -1 : 1;
      body.rotation.y = side * phase * (windup ? -0.95 : 1.05);
      arm.rotation.z = side * phase * (windup ? -0.86 : 0.68);
      const releaseAngle = this.comboStep === this.comboLength
        ? this.comboRoute === 'up' ? -2.45 : this.comboRoute === 'down' ? -0.48 : -1.53
        : this.comboStep === 3 ? -2.02 : -1.38;
      arm.rotation.x = THREE.MathUtils.lerp(-0.42, windup ? -0.64 : releaseAngle, phase);
      forearm.rotation.x = THREE.MathUtils.lerp(-0.8, windup ? -1.72 : -0.26, phase);
    }
    const applyThrowPose = (side: number, progress: number) => {
      const p = THREE.MathUtils.clamp(progress, 0, 1);
      const arm = side > 0 ? rightArm : leftArm;
      const forearm = side > 0 ? rightForearm : leftForearm;
      const offArm = side > 0 ? leftArm : rightArm;
      const offForearm = side > 0 ? leftForearm : rightForearm;
      if (p < 0.45) {
        const w = p / 0.45;
        body.rotation.y = side * THREE.MathUtils.lerp(0, -0.78, w);
        body.rotation.x = THREE.MathUtils.lerp(0, -0.12, w);
        arm.rotation.x = THREE.MathUtils.lerp(-0.4, 0.85, w);
        arm.rotation.z = side * THREE.MathUtils.lerp(0, -0.55, w);
        forearm.rotation.x = THREE.MathUtils.lerp(-0.6, -1.55, w);
        offArm.rotation.x = -0.75 * w;
        offForearm.rotation.x = -0.9;
      } else {
        const r = (p - 0.45) / 0.55;
        body.rotation.y = side * THREE.MathUtils.lerp(-0.78, 0.88, r);
        body.rotation.x = THREE.MathUtils.lerp(-0.12, 0.22, r);
        arm.rotation.x = THREE.MathUtils.lerp(0.85, -1.68, r);
        arm.rotation.z = side * THREE.MathUtils.lerp(-0.55, 0.35, r);
        forearm.rotation.x = THREE.MathUtils.lerp(-1.55, -0.12, r);
        offArm.rotation.x = THREE.MathUtils.lerp(-0.75, 0.35, r);
        offForearm.rotation.x = -0.65;
      }
    };
    if (barraging) {
      const interval = gyroTuning.barrageInterval;
      const elapsedAfterStart = Math.max(0, this.skillElapsed - this.skillStartup);
      const stepIdx = Math.min(gyroTuning.barrageBalls - 1, Math.floor(elapsedAfterStart / interval));
      const localPhase = this.skillElapsed < this.skillStartup
        ? (this.skillElapsed / Math.max(0.01, this.skillStartup)) * 0.45
        : (elapsedAfterStart % interval) / interval;
      const side = stepIdx % 2 === 0 ? 1 : -1;
      applyThrowPose(side, localPhase);
      if (handBall) handBall.visible = localPhase < 0.55 && side > 0;
    } else if (throwing) {
      const total = Math.max(0.18, this.skillStartup + 0.16);
      applyThrowPose(1, this.skillElapsed / total);
    } else if (this.gyro.guiding) {
      rightArm.rotation.x = -1.55;
      rightForearm.rotation.x = -0.18;
    }
    if (!this.gyro.mounted) return;
    if ((this.state === 'move' || this.state === 'dash') && !this.gyro.guiding) {
      leftArm.rotation.x = rightArm.rotation.x = -0.92;
      leftForearm.rotation.x = rightForearm.rotation.x = -0.7;
    }
    const pace = Math.min(1, Math.hypot(this.velocity.x, this.velocity.z) / 9);
    this.rig.mountLimbs.forEach((limb, index) => {
      limb.rotation.x = Math.sin(this.elapsed * 17 + (index % 2) * Math.PI + index * 0.5) * pace * 0.57;
      if (this.state === 'attack' && index % 2 === 1 && this.comboStep !== 2) {
        const attack = Math.sin(Math.PI * Math.min(1, this.attackElapsed / this.attackDuration));
        limb.rotation.x -= attack * (this.comboStep === 3 ? 1.35 : 0.75);
      }
    });
    poseValkyrieRiderLegs(this.rig);
  }

  public applyGyroAging() { this.gyroAging = gyroTuning.agingDuration; }
  private guardShield: THREE.Mesh;
  private readonly locomotionGait = new LocomotionGait();
  private appliedGroundBrake = false;

  public position = new THREE.Vector3();
  public velocity = new THREE.Vector3();
  public yaw = 0;
  public arenaRadius = ARENA_RADIUS;
  public towerBlackFlashFinisher = false;
  public towerFighterEffects?: Readonly<TowerFighterEffects>;
  public resistsControl = false;

  public hp: number;
  public maxHp: number;
  public externalCombatModifiers: ExternalCombatModifiers = {
    meleeDamage: 1,
    meleeRange: 1,
    movement: 1,
    hurtboxScale: 1,
    hpBonus: 0,
  };
  private academyWeight: THREE.Group | null = null;
  public guard = 100;
  public maxGuard = 100;
  public stormGauge = 0;

  public state: ActionState = 'idle';
  public stateTimer = 0;
  public gravityMultiplier = 1;
  public getupElapsed = 0;
  public readonly getupDuration = 1.1;
  private pendingGetupAfterKnockdown = false;
  public onGround = true;
  public jumpsRemaining = 1;

  // Storm 4 / Demon Slayer Combo, Air Combo, Frame Data & Cancel System
  public comboStep = 0;
  public airComboHits = 0;
  public comboRoute: ComboRoute = 'neutral';
  public comboAerial = false;

  public get comboLength(): number {
    return this.comboAerial ? this.config.aerialCombo?.length ?? 4 : 4;
  }
  public comboResetTimer = 0;
  public attackHitDone = false;
  private attackTimeline: AttackTimeline | null = null;
  private m1ChainTarget: Fighter | null = null;
  private finisherWakeupGrace = 0;
  private attackGroundHop = false;
  private dashContactPending = false;
  public switchDashIn = false;
  private dashHitConfirmed = false;
  private dashTracksTarget = false;
  private dashChasesAir = false;
  private dashRequiresAirborneTarget = false;
  private aerialM1FromLauncher = false;
  private dashPaidCancel = false;
  private dashEntryReady = false;
  private dashFeel?: { lastPoint: THREE.Vector3; trailsLeft: number; arrived: boolean };
  private wasRollingVisual = false;
  public rollElapsed = 0;
  private readonly attackMotionVelocity = new THREE.Vector3();
  public attackConnected = false;
  public attackElapsed = 0;
  private attackMotionHeading = 0;
  public attackStartup = 0.1;
  public attackDuration = 0.26;
  public currentAttackStep: ComboStepData | null = null;
  private bufferedCancel: { intent: CancelIntent; state: ActionState; remaining: number } | null = null;
  get pendingCancelKind() { return this.bufferedCancel?.intent.kind; }
  private bufferedGrabTimer = 0;
  public airSuspendTimer = 0; // keeps airborne fighters floating briefly during air combos
  public groundBouncePending = false;
  public groundSlamPending = false;
  private launchCeilingY = Number.POSITIVE_INFINITY;
  private launchCeilingTimer = 0;

  public dashCooldown = 0;
  public vanishCooldown = 0;
  public wallSplatCooldown = 0;
  public invulnTimer = 0;
  public hitFlashTimer = 0;
  public hitRecoilTimer = 0;
  private grabReleasePose?: readonly ComboPoseKey[];
  private hitReaction?: HitReaction;
  public blockPulseTimer = 0;
  public zoneTimer = 0;
  public manjiCounterTimer = 0;
  public spiralLevel = 0;
  public spiralTimer = 0;
  public quakePressureTimer = 0;
  private hitFlashApplied = false;
  private stunHalo: THREE.Mesh | null = null;
  public globalSkillLock = 0;

  // Sparking Zero Anti-Infinite & Combo Scaling
  public hitsTakenInCombo = 0;
  public comboRecoveryResetTimer = 0;
  private comboLockElapsed = 0;

  // Responsive hold-to-block + Anti-Spam Parry timing
  public wantBlock = false;
  public blockStartTime = -10;
  public parryCooldown = 0;
  public pushblockCooldown = 0;
  public isBlocking = false;
  public counterWindowTimer = 0;
  public insightRemaining = 0;
  public predictiveM1 = false;
  public guestParryWindow = false;

  public skillCooldowns = [0, 0, 0, 0];
  public awakened = false;
  public awakeningTimer = 0;
  public stormExhaustionTimer = 0;
  private pendingUltIsTrue = false;

  public activeSkillId = '';
  public skillElapsed = 0;
  public skillStartup = 0.3;

  private pendingSkillCast: SkillCast | null = null;
  private pendingSkillContacts: {
    timeline: AttackTimeline;
    resolve: (event: ScheduledHit) => boolean;
  } | null = null;
  private baseUltimateTimeline: AttackTimeline | null = null;
  private pendingUltTimer = 0;
  private pendingUltTarget: Fighter | null = null;
  private pendingUltStartPos = new THREE.Vector3();
  private pendingUltConfirmed = false;
  private pendingMandaMark?: THREE.Vector3;
  public guestMandaMark?: THREE.Vector3;
  public kirinPrepared = false;
  public get mandaMark() {
    return this.state === 'ultimate' ? this.pendingMandaMark ?? this.guestMandaMark : undefined;
  }
  public get earnsStorm() {
    return !this.awakened && this.stormExhaustionTimer <= 0;
  }

  public get preparedKirin() {
    return this.pendingUltConfirmed && this.kirinPrepared;
  }
  private pendingGrabTimer = 0;
  private pendingGrabTarget: Fighter | null = null;
  private pendingBisentoQuakeTimer = 0;
  private pendingBisentoQuakeTarget: Fighter | null = null;
  private pendingBisentoQuakeHitbox: HitboxDefinition | null = null;
  private assistEntry: { target: Fighter; phase: 'drop' | 'settle' | 'dash'; remaining: number } | null = null;
  private pendingAssistTarget: Fighter | null = null;
  private pendingAssistConfig: AssistConfig | null = null;
  private academyLiftCompleted = false;
  private assistActionElapsed = 0;
  private assistActionHitIndex = 0;
  private drillSpiral?: ReturnType<typeof createSimonDrillSpiral>;
  private bisentoSpinTimer = 0;
  private bisentoTickTimer = 0;
  public guestBisentoSpinning = false;
  public guestActionRecovery = 0;
  private elapsed = 0;
  private blockstunTimer = 0;
  private grabPartner: Fighter | null = null;
  private grabOrigin = new THREE.Vector3();
  private grabHeading = 0;
  private grabGap = 0;
  private grabSequence = 0;
  private grabLandingFx = false;
  public grabRecovery = GRAB_RECOVERY;
  public grabId = 0;
  public grabPhase: GrabPhase | null = null;
  public grabElapsed = 0;
  public grabStyle: FighterId | null = null;
  public grabIsSkillCapture = false;

  public isBisentoSpinning(): boolean {
    return this.bisentoSpinTimer > 0;
  }

  public resetForTraining(startPos: THREE.Vector3, opponent: Fighter) {
    this.dashFeel = undefined;
    this.clearImpactReaction();
    this.finisherWakeupGrace = 0;
    this.releaseGrabPair();
    this.blockstunTimer = 0;
    this.grabLandingFx = false;
    this.position.copy(startPos);
    this.velocity.set(0, 0, 0);
    this.hp = this.maxHp;
    this.guard = this.maxGuard;
    this.state = 'idle';
    this.stateTimer = 0;
    this.gravityMultiplier = 1;
    this.onGround = true;
    this.jumpsRemaining = 1;
    this.comboStep = 0;
    this.airComboHits = 0;
    this.comboResetTimer = 0;
    this.comboAerial = false;
    this.m1ChainTarget = null;
    this.attackGroundHop = false;
    this.attackHitDone = false;
    this.attackConnected = false;
    this.attackElapsed = 0;
    this.currentAttackStep = null;
    this.insightRemaining = 0;
    this.resetHebiAwakening();
    this.atmosphericPreparation = 0;
    this.activeSkillCast = null;
    this.skillAdvance = null;
    this.skillMotionActive = false;
    this.predictiveM1 = false;
    this.dashRequiresAirborneTarget = false;
    this.bufferedCancel = null;
    this.bufferedGrabTimer = 0;
    this.airSuspendTimer = 0;
    this.groundBouncePending = false;
    this.groundSlamPending = false;
    this.rollElapsed = 0;
    this.launchCeilingY = Number.POSITIVE_INFINITY;
    this.launchCeilingTimer = 0;
    this.dashCooldown = 0;
    this.vanishCooldown = 0;
    this.wallSplatCooldown = 0;
    this.invulnTimer = 0;
    this.zoneTimer = 0;
    this.manjiCounterTimer = 0;
    this.spiralLevel = 0;
    this.spiralTimer = 0;
    this.quakePressureTimer = 0;
    this.globalSkillLock = 0;
    this.hitsTakenInCombo = 0;
    this.comboRecoveryResetTimer = 0;
    this.comboLockElapsed = 0;
    this.isBlocking = false;
    this.wantBlock = false;
    this.counterWindowTimer = 0;
    this.parryCooldown = 0;
    this.pushblockCooldown = 0;
    this.resetGyro();
    this.skillCooldowns = [0, 0, 0, 0];
    this.activeSkillId = '';
    this.skillElapsed = 0;
    this.academyLiftCompleted = false;
    this.pendingSkillCast = null;
    this.pendingSkillContacts = null;
    this.pendingUltTimer = 0;
    this.pendingUltTarget = null;
    this.pendingUltStartPos.set(0, 0, 0);
    this.pendingUltConfirmed = false;
    this.pendingMandaMark = undefined;
    this.guestMandaMark = undefined;
    this.kirinPrepared = false;
    this.baseUltimateTimeline = null;
    this.pendingUltIsTrue = false;
    this.pendingGrabTimer = 0;
    this.pendingGrabTarget = null;
    this.pendingBisentoQuakeTimer = 0;
    this.pendingBisentoQuakeTarget = null;
    this.pendingBisentoQuakeHitbox = null;
    this.clearAssistAction();
    this.assistActionElapsed = 0;
    this.assistActionHitIndex = 0;
    this.pendingGetupAfterKnockdown = false;
    this.bisentoSpinTimer = 0;
    this.rig.body.rotation.y = 0;
    this.faceTarget(opponent);
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;
    this.syncAwakeningAppearance();
  }

  public resetGyro() {
    this.gyro?.reset();
    this.gyroAging = 0;
    this.gyroBarrage = null;
    this.gyroUltimateName = '';
    this.gyroCinematicConfirmed = false;
  }

  public prepareForRoundTransition(isLoser: boolean) {
    this.finisherWakeupGrace = 0;
    this.insightRemaining = 0;
    this.resetHebiAwakening();
    this.atmosphericPreparation = 0;
    this.activeSkillCast = null;
    this.skillAdvance = null;
    this.skillMotionActive = false;
    this.predictiveM1 = false;
    this.dashRequiresAirborneTarget = false;
    this.resetGyro();
    this.releaseGrabPair();
    this.blockstunTimer = 0;
    this.grabLandingFx = false;
    this.hp = this.maxHp;
    this.guard = this.maxGuard;
    this.awakened = false;
    this.awakeningTimer = 0;
    this.stormExhaustionTimer = 0;
    this.baseUltimateTimeline = null;
    this.pendingUltIsTrue = false;
    this.guestBisentoSpinning = false;
    this.guestActionRecovery = 0;
    this.rig.setAwakened(false);

    this.comboStep = 0;
    this.airComboHits = 0;
    this.comboResetTimer = 0;
    this.comboAerial = false;
    this.m1ChainTarget = null;
    this.attackGroundHop = false;
    this.attackHitDone = false;
    this.attackConnected = false;
    this.attackElapsed = 0;
    this.currentAttackStep = null;
    this.bufferedCancel = null;
    this.bufferedGrabTimer = 0;
    this.airSuspendTimer = 0;
    this.groundBouncePending = false;
    this.groundSlamPending = false;
    this.rollElapsed = 0;
    this.launchCeilingY = Number.POSITIVE_INFINITY;
    this.launchCeilingTimer = 0;
    this.hitsTakenInCombo = 0;
    this.comboRecoveryResetTimer = 0;
    this.comboLockElapsed = 0;
    this.isBlocking = false;
    this.wantBlock = false;
    this.counterWindowTimer = 0;
    this.skillCooldowns = [0, 0, 0, 0];
    this.activeSkillId = '';
    this.skillElapsed = 0;
    this.academyLiftCompleted = false;
    this.pendingSkillCast = null;
    this.pendingSkillContacts = null;
    this.pendingUltTimer = 0;
    this.pendingUltTarget = null;
    this.pendingUltConfirmed = false;
    this.pendingMandaMark = undefined;
    this.guestMandaMark = undefined;
    this.kirinPrepared = false;
    this.baseUltimateTimeline = null;
    this.pendingUltIsTrue = false;
    this.pendingGrabTimer = 0;
    this.pendingGrabTarget = null;
    this.pendingBisentoQuakeTimer = 0;
    this.pendingBisentoQuakeTarget = null;
    this.pendingBisentoQuakeHitbox = null;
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
      this.gravityMultiplier = 1;
      this.velocity.set(0, 0, 0);
    }
  }

  constructor(
    slotIndex: number,
    config: FighterConfig,
    scene: THREE.Scene,
    startPos: THREE.Vector3,
    skin: FighterSkin = 'default',
    loadout?: FighterLoadout,
    assistOwner?: Fighter
  ) {
    this.slotIndex = slotIndex;
    this.config = config;
    if (config.cursedSeal) this.hebi = new HebiAwakening(config.cursedSeal);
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

    // Halo leve de atordoamento / Guarda Quebrada / Ultimate errada (1 draw call)
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.stunHalo = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.055, 6, 18), haloMat);
    this.stunHalo.rotation.x = Math.PI / 2;
    this.stunHalo.position.y = 2.7;
    this.stunHalo.visible = false;
    this.rig.root.add(this.stunHalo);

    scene.add(this.rig.root);
    if (config.id === 'gyro') this.gyro = new SteelBalls(this, scene, assistOwner);
  }

  public externalDamageMult = 1.0;
  public reduceFlashes = false;

  public enterZone(duration: number, cb?: CombatCallbacks) {
    this.zoneTimer = Math.max(this.zoneTimer, duration);
    cb?.onToast('NA ZONA! (120%)', '#f43f5e');
  }

  public addSpiralPower(amount: number, cb?: CombatCallbacks) {
    if (this.config.id !== 'simon') return;
    const prev = this.spiralLevel;
    this.spiralLevel = Math.min(3, this.spiralLevel + amount);
    this.spiralTimer = 8.0;
    if (this.spiralLevel > prev) {
      const label = this.spiralLevel === 3
        ? 'VONTADE INABALÁVEL! (ESPIRAL NV. 3)'
        : `PODER ESPIRAL NV. ${this.spiralLevel}`;
      cb?.onToast(label, this.spiralLevel === 3 ? '#6ee7b7' : '#10b981');
    }
  }

  public get comboBudgetRatio(): number {
    if (this.hitsTakenInCombo <= 0 && this.comboLockElapsed <= 0) return 1;
    const hitUsed = this.hitsTakenInCombo / COMBO_RECOVERY_HIT_LIMIT;
    const timeUsed = this.comboLockElapsed / COMBO_RECOVERY_TIME_LIMIT;
    return THREE.MathUtils.clamp(1 - Math.max(hitUsed, timeUsed), 0, 1);
  }

  public activateQuakePressure(duration = 6.0, cb?: CombatCallbacks) {
    if (this.config.id !== 'whitebeard') return;
    const wasActive = this.quakePressureTimer > 0;
    this.quakePressureTimer = Math.max(this.quakePressureTimer, duration);
    if (!wasActive) cb?.onToast('PRESSÃO SÍSMICA! (+25% DANO NA GUARDA)', '#bae6fd');
  }

  public get damageMult(): number {
    const form = this.awakened ? this.config.awakening.damageMult :
      1 + (this.hebi ? this.hebi.intensity(this.stormGauge) * this.hebi.config.damageBonus : 0);
    const zoneBonus = this.zoneTimer > 0 ? 1.1 : 1.0;
    const spiralBonus = this.spiralLevel > 0 ? 1 + this.spiralLevel * 0.05 : 1.0;
    const quakeBonus = this.quakePressureTimer > 0 ? 1.08 : 1.0;
    return form * zoneBonus * spiralBonus * quakeBonus * this.externalDamageMult;
  }

  public get hurtboxScale(): number {
    return this.combatScale * (this.gyro?.mounted ? gyroTuning.mountedHurtboxScale : 1);
  }

  public get combatScale(): number {
    return this.config.scale * this.externalCombatModifiers.hurtboxScale;
  }

  public setExternalCombatModifiers(next: ExternalCombatModifiers) {
    const hpBonus = Math.max(0, next.hpBonus);
    const hpBonusDelta = hpBonus - this.externalCombatModifiers.hpBonus;
    this.maxHp = Math.max(1, this.maxHp + hpBonusDelta);
    this.hp = Math.min(this.maxHp, this.hp + hpBonusDelta);
    this.externalCombatModifiers = { ...next, hpBonus };
    this.rig.root.scale.setScalar(this.combatScale);
  }

  public startAcademyWeightLift(duration: number): boolean {
    if (!this.canAct() || !this.onGround || this.isBlocking) return false;
    this.isBlocking = false;
    this.wantBlock = false;
    this.state = 'skill';
    this.stateTimer = duration;
    this.skillElapsed = 0;
    this.skillStartup = duration;
    this.activeSkillId = 'academy_lift';
    this.velocity.set(0, 0, 0);
    this.academyLiftCompleted = false;
    return true;
  }

  public attachAcademyWeight(weight: THREE.Group | null) {
    this.academyWeight?.removeFromParent();
    this.academyWeight = weight;
    if (weight) this.rig.root.add(weight);
  }

  public updateAcademyWeight(progress: number, visible: boolean) {
    if (!this.academyWeight) return;
    const lift = THREE.MathUtils.clamp(progress, 0, 1);
    this.academyWeight.visible = visible;
    this.academyWeight.position.set(0, 1.25 + lift * 1.75, 0.78);
    this.academyWeight.rotation.set(0, 0, lift * 0.12);
  }

  public consumeAcademyLiftCompletion(): boolean {
    const completed = this.academyLiftCompleted;
    this.academyLiftCompleted = false;
    return completed;
  }

  private cancelAcademyWeightLift() {
    if (this.activeSkillId !== 'academy_lift') return;
    this.activeSkillId = '';
    this.academyLiftCompleted = false;
    this.skillElapsed = 0;
    this.stateTimer = 0;
    this.state = this.onGround ? 'idle' : 'jump';
    this.updateAcademyWeight(0, false);
  }

  public get speedMult(): number {
    const form = this.awakened ? this.config.awakening.speedMult :
      1 + (this.hebi ? this.hebi.intensity(this.stormGauge) * this.hebi.config.moveBonus : 0);
    return form *
      this.externalCombatModifiers.movement * (this.gyro?.speed ?? 1) *
      (this.gyroAging > 0 ? gyroTuning.agingSpeed : 1);
  }

  private get dashSpeedMultiplier(): number {
    return this.speedMult * (this.config.dashSpeedMult ?? 1) *
      (this.wingDashActive ? this.hebi?.config.wingDashSpeed ?? 1 : 1);
  }

  private resetHebiAwakening() {
    this.hebi?.resetForm();
    this.hebi?.land();
    this.glideHeld = false;
    this.wingDashActive = false;
    this.m1Awakened = false;
  }

  public get cooldownMult(): number {
    const base = this.awakened ? this.config.awakening.cooldownMult : 1.0;
    const zoneMult = this.zoneTimer > 0 ? 0.8 : 1.0;
    const spiralMult = this.spiralLevel >= 3 ? 0.85 : 1.0;
    return base * zoneMult * spiralMult;
  }

  public get activeSkills() {
    return this.awakened && this.config.awakenedSkills
      ? this.config.awakenedSkills
      : this.config.skills;
  }

  public get activeUltimate() {
    if (this.gyro) {
      const golden = this.awakened;
      const base = golden ? this.config.awakenedUltimate ?? this.config.ultimate : this.config.ultimate;
      const name = this.state === 'ultimate' && this.gyroUltimateName ? this.gyroUltimateName :
        this.gyro.mounted ? (this.awakened ? 'Rotação Infinita' : 'Lição 5') :
          this.awakened ? gyroGoldenBarrage.name : base.name;
      const variant = this.state === 'ultimate' && this.gyroUltimateName
        ? [gyroGoldenBarrage.name, 'Rotação Infinita'].includes(name) ? this.config.awakenedUltimate ?? base : this.config.ultimate
        : base;
      return name === gyroGoldenBarrage.name ? { ...variant, ...gyroGoldenBarrage } : { ...variant, name, shortName: name };
    }
    const useTrue = this.config.splitStormUltimates
      ? this.state === 'ultimate' ? this.activeSkillId === 'hebi_kirin' : this.awakened
      : this.awakened || (this.state === 'ultimate' && this.pendingUltIsTrue);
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

  public startGrab(target: Fighter): boolean {
    const grab = this.config.grab;
    if (!grab || !this.onGround || this.invulnTimer > 0 || this.blockstunTimer > 0 ||
      this.hp <= 0 || target.hp <= 0 || this.isBlocking) return false;
    if (this.state === 'attack' && this.attackHitDone && this.attackConnected &&
      this.comboStep > 0 && this.comboStep < this.comboLength && this.stateTimer < grab.inputBuffer) {
      this.bufferedGrabTimer = grab.inputBuffer;
      return true;
    }
    if (this.state !== 'idle' && this.state !== 'move') return false;
    this.faceTarget(target);
    this.state = 'grab';
    this.stateTimer = 0;
    this.grabPhase = 'attempt';
    this.grabId = ++this.grabSequence * 2 + this.slotIndex;
    this.grabElapsed = 0;
    this.grabStyle = this.config.id;
    this.velocity.set(0, 0, 0);
    this.wantBlock = false;
    this.bufferedCancel = null;
    this.bufferedGrabTimer = 0;
    this.comboStep = 0;
    sound.swing();
    return true;
  }

  private turnDuringWindup(opponent: Fighter, rate: number, duration: number) {
    const heading = targetHeading(this.position, opponent.position, this.yaw);
    const delta = heading - this.yaw;
    const maxTurn = rate * duration;
    this.yaw += THREE.MathUtils.clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -maxTurn, maxTurn);
  }

  private grabCanReach(opponent: Fighter): boolean {
    const grab = this.config.grab;
    return !!grab && !opponent.resistsControl && opponent.hp > 0 && opponent.onGround && opponent.invulnTimer <= 0 && opponent.blockstunTimer <= 0 &&
      hitboxIntersectsFighter({ shape: 'capsule', range: grab.reach * this.combatScale, radius: grab.radius * this.combatScale,
        offsetY: 1.35 * this.combatScale }, this.position, this.yaw, this.combatScale, opponent.position, opponent.hurtboxScale);
  }

  private beginGrabRecovery(duration: number) {
    this.grabPhase = 'recover';
    this.grabElapsed = 0;
    this.grabRecovery = duration;
  }

  private releaseGrabPair() {
    const partner = this.grabPartner;
    this.grabPartner = null;
    this.grabPhase = null;
    this.grabStyle = null;
    this.grabIsSkillCapture = false;
    this.grabElapsed = 0;
    if (this.state === 'captured') this.state = this.onGround ? 'idle' : 'jump';
    if (!partner || partner.grabPartner !== this) return;
    partner.grabPartner = null;
    if (partner.state === 'captured') {
      partner.state = partner.onGround ? 'idle' : 'jump';
      partner.grabPhase = null;
      partner.grabStyle = null;
      partner.grabIsSkillCapture = false;
    } else if (partner.state === 'grab') {
      partner.beginGrabRecovery(GRAB_WHIFF_RECOVERY);
    }
  }

  public clearGrab() {
    this.bufferedGrabTimer = 0;
    this.releaseGrabPair();
    if (this.state === 'grab') this.state = this.onGround ? 'idle' : 'jump';
  }

  public pinConfirmedSkillTarget(target: Fighter, captureId?: number): boolean {
    if ((this.state !== 'skill' && !(this.state === 'ultimate' && this.config.splitStormUltimates && this.pendingUltIsTrue)) ||
      this.hp <= 0 || target.hp <= 0 || target.resistsControl || target.invulnTimer > 0 ||
      (target.state !== 'hitstun' && target.state !== 'knockdown') || target.grabPartner) return false;
    this.grabPartner = target;
    target.grabPartner = this;
    target.grabId = captureId ?? ++this.grabSequence * 2 + this.slotIndex;
    target.grabStyle = this.config.id;
    target.grabIsSkillCapture = true;
    target.grabPhase = 'throw';
    target.grabElapsed = 0;
    target.state = 'captured';
    target.stateTimer = 0;
    target.wantBlock = false;
    target.velocity.set(0, 0, 0);
    return true;
  }

  public holdsConfirmedSkillTarget(target: Fighter): boolean {
    return this.grabPartner === target && target.grabPartner === this && target.state === 'captured';
  }

  public releaseConfirmedSkillTarget(target: Fighter, continuesReaction = false): boolean {
    if (!this.holdsConfirmedSkillTarget(target)) return false;
    this.releaseGrabPair();
    if (continuesReaction) target.state = 'hitstun';
    return true;
  }

  public clearHebiMatchEffects() {
    if (!this.hebi) return;
    this.releaseGrabPair();
    this.insightRemaining = 0;
    this.atmosphericPreparation = 0;
    this.skillAdvance = null;
    this.skillMotionActive = false;
    this.pendingUltTimer = 0;
    this.pendingUltTarget = null;
    this.pendingUltConfirmed = false;
    this.pendingMandaMark = undefined;
    this.guestMandaMark = undefined;
    this.kirinPrepared = false;
    this.resetHebiAwakening();
  }

  private grantCombatInsight(vfx: VfxManager, cb: CombatCallbacks): void {
    const cursed = this.awakened ? this.hebi?.config.insight : undefined;
    const insight = cursed ?? this.config.combatInsight;
    if (!insight || this.insightRemaining > 0 || (cursed && this.hebi && this.hebi.insightLock > 0)) return;
    this.insightRemaining = insight.duration + (this.towerFighterEffects?.insightSeconds ?? 0);
    if (cursed && this.hebi) this.hebi.insightLock = cursed.interval;
    vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 2.1 * this.combatScale, 0)), insight.color, 8);
    cb.onToast(cursed ? 'CURSED COMBAT INSIGHT' : 'COMBAT INSIGHT', '#fca5a5', 'combat_insight');
  }

  private updateGrab(dt: number, vfx: VfxManager, cb: CombatCallbacks, opponent?: Fighter) {
    const grab = this.config.grab;
    if (this.state !== 'grab' || !grab) return;
    const previous = this.grabElapsed;
    this.grabElapsed += dt;

    if (this.grabPhase === 'recover') {
      if (this.grabElapsed + 1e-8 >= this.grabRecovery) {
        this.releaseGrabPair();
        this.state = this.onGround ? 'idle' : 'jump';
      }
      return;
    }

    if (this.grabPhase === 'attempt') {
      if (opponent && previous < GRAB_STARTUP) {
        const end = Math.min(this.grabElapsed, GRAB_STARTUP);
        this.turnDuringWindup(opponent, grab.windupTurnRate, end - previous);
        const stepTime = end - Math.max(previous, 0.075);
        if (stepTime > 0) {
          const step = this.attackMotionVelocity.set(Math.sin(this.yaw), 0, Math.cos(this.yaw))
            .multiplyScalar(grab.stepSpeed);
          const scale = (this.combatScale + opponent.combatScale) * 0.5;
          limitBodyApproach(this.position, step, opponent.position, 1.35 * scale, 1.65 * scale, stepTime);
          this.position.addScaledVector(step, stepTime);
          this.clampToArena();
        }
      }
      if (this.grabElapsed + 1e-8 < GRAB_STARTUP) return;
      if (opponent && this.grabCanReach(opponent)) {
        const simultaneous = opponent.state === 'grab' && opponent.grabPhase === 'attempt' &&
          Math.abs(opponent.grabElapsed - this.grabElapsed) <= dt + 1e-8 && opponent.grabCanReach(this);
        if (simultaneous) {
          this.beginGrabRecovery(GRAB_WHIFF_RECOVERY);
          opponent.beginGrabRecovery(GRAB_WHIFF_RECOVERY);
          return;
        }
        if (opponent.state === 'idle' || opponent.state === 'move' || opponent.state === 'block' ||
          opponent.committedSkill?.projectileGuardDuration !== undefined ||
          (opponent.state === 'skill' && opponent.activeSkillCast?.definition.regeneration)) {
          this.grabOrigin.copy(this.position);
          this.grabGap = this.position.distanceTo(opponent.position);
          this.faceTarget(opponent);
          this.grabHeading = this.yaw;
          this.grabPartner = opponent;
          this.grabPhase = 'throw';
          this.grabElapsed = 0;
          opponent.grabPartner = this;
          opponent.grabPhase = 'throw';
          opponent.grabId = this.grabId;
          opponent.grabStyle = this.config.id;
          opponent.grabIsSkillCapture = false;
          opponent.grabElapsed = 0;
          opponent.yaw = this.grabHeading + Math.PI;
          opponent.isBlocking = false;
          opponent.wantBlock = false;
          opponent.state = 'captured';
          opponent.stateTimer = 0;
          opponent.velocity.set(0, 0, 0);
          opponent.bufferedCancel = null;
          opponent.bufferedGrabTimer = 0;
          return;
        }
      }
      if (this.grabElapsed + 1e-8 >= GRAB_STARTUP + GRAB_ACTIVE) this.beginGrabRecovery(GRAB_WHIFF_RECOVERY);
      return;
    }

    const target = this.grabPartner;
    if (!target || target.state !== 'captured' || target.hp <= 0 || this.hp <= 0) {
      this.releaseGrabPair();
      this.grabStyle = this.config.id;
      this.beginGrabRecovery(GRAB_WHIFF_RECOVERY);
      return;
    }
    const phase = Math.min(1, this.grabElapsed / GRAB_THROW_DURATION);
    const path = sampleGrabPath(grab.motion, phase, this.grabOrigin, this.grabHeading,
      this.grabGap, Math.min(this.arenaRadius, target.arenaRadius) - 1.2);
    this.position.copy(path.attacker);
    target.position.copy(path.defender);
    this.velocity.set(0, 0, 0);
    target.velocity.set(0, 0, 0);
    this.yaw = path.yaw;
    target.yaw = path.yaw + Math.PI;
    target.grabElapsed = this.grabElapsed;
    const contact = grab.presentation.contact;
    if (previous < GRAB_THROW_DURATION * contact.at && phase >= contact.at) {
      const point = this.position.clone().lerp(target.position, contact.toward);
      point.y += contact.height * target.combatScale;
      vfx.spawnContactSparks(point, this.config.accentHex, 5, contact.material);
    }
    if (this.grabElapsed + 1e-8 < GRAB_THROW_DURATION) return;

    this.releaseGrabPair();
    this.grabStyle = this.config.id;
    this.beginGrabRecovery(GRAB_RECOVERY);
    const impulse = new THREE.Vector3(Math.sin(path.yaw) * 14, 5.5, Math.cos(path.yaw) * 14);
    const impact = target.position.clone();
    impact.y += 1.2 * target.combatScale;
    if (target.receiveHit(this, GRAB_DAMAGE, impulse, true, vfx, cb, true,
      { hitstun: 0.68, throwRelease: true, contactPoint: impact }) !== 'hit') return;
    switch (grab.impact) {
      case 'repulsion': vfx.spawnShockwave(impact, 0xff536a, 4.1, 0.38); break;
      case 'quake': vfx.spawnQuakeCrack(target.position, 3.8); break;
      case 'drill': vfx.spawnSlashArc(impact, path.yaw, 0x65f4ab, 1.8, 0.36); break;
      case 'spin': vfx.spawnGyroSpinStrike(impact, path.yaw, 0x7af0a9, 2.1); break;
      case 'lightning': vfx.spawnHebiLightning(impact, path.yaw, 0x7bc6ff, 1.7); break;
    }
  }

  public isParryWindowActive(): boolean {
    return this.isBlocking && this.elapsed - this.blockStartTime <= 0.15;
  }

  private get committedSkill() {
    if (this.state !== 'skill') return undefined;
    return this.config.skills.find((skill) => skill.id === this.activeSkillId && skill.skillCommitment) ??
      this.config.awakenedSkills?.find((skill) => skill.id === this.activeSkillId && skill.skillCommitment);
  }

  public get projectileGuardActive(): boolean {
    const duration = this.committedSkill?.projectileGuardDuration;
    const phase = this.skillElapsed - this.skillStartup;
    return duration !== undefined && phase >= 0 && phase < duration;
  }

  private attackCancelOpening(target: CancelIntent['kind'] | 'jump' | 'awakening'): number | undefined {
    const window = this.currentAttackStep?.cancelWindow;
    if (!window || this.comboStep === 0) return undefined;
    const allowed =
      (target === 'm1' && window.toM1) ||
      (target === 'skill' && window.toSkill) ||
      (target === 'dash' && window.toDash) ||
      (target === 'assist' && window.toAssist) ||
      (target === 'ultimate' && (window.toUltimate ?? window.toSkill));
    if (!allowed) return undefined;
    const anchor = window.afterEvent === undefined ? this.attackStartup : this.attackTimeline?.eventEnd(window.afterEvent);
    if (anchor === undefined) return undefined;
    const delay = target === 'ultimate' ? window.ultimateAfterStartup ?? window.afterStartup : window.afterStartup;
    return anchor + delay;
  }

  private hasConfirmedLauncher(): boolean {
    const window = this.currentAttackStep?.cancelWindow;
    return window?.dashRequiresAirborneTarget === true && this.attackConnected &&
      this.attackTimeline?.lastConfirmedEvent === window.afterEvent && !this.attackTimeline?.lastContactBlocked;
  }

  private attackCancelClosing(target: CancelIntent['kind'] | 'jump' | 'awakening', opensAt: number, duration: number): number {
    const closesAt = opensAt + duration;
    const chainTarget = this.m1ChainTarget;
    if (!chainTarget || !this.canChaseLaunchedTarget(chainTarget)) return closesAt;
    if ((target === 'dash' && this.hasConfirmedLauncher()) ||
      (target === 'm1' && this.comboAerial && this.comboStep === 1 && this.attackConnected && !this.attackTimeline?.lastContactBlocked)) {
      return Math.max(closesAt, this.attackDuration);
    }
    return closesAt;
  }

  public canComboCancel(target: CancelIntent['kind'] | 'jump' | 'awakening', opponent?: Fighter): boolean {
    if (this.hp <= 0 || this.gyro?.guiding) return false;
    if (this.state === 'dash') {
      return target === 'm1' && (this.dashHitConfirmed || this.dashEntryReady ||
        (opponent !== undefined && this.canStartAirDashM1(opponent)));
    }
    if (this.state === 'jump') {
      const chainTarget = opponent ?? this.m1ChainTarget;
      if (target !== 'm1' || !this.aerialM1FromLauncher || !this.comboAerial || this.comboStep !== 1 ||
        this.onGround || !this.attackConnected || !chainTarget || this.m1ChainTarget !== chainTarget ||
        !this.canChaseLaunchedTarget(chainTarget)) return false;
      return Math.hypot(this.position.x - chainTarget.position.x, this.position.z - chainTarget.position.z) <=
        Math.min(dashTuning.followupMaxRange, this.config.frameData.meleeRange) &&
        Math.abs(this.position.y - chainTarget.position.y) <= dashTuning.followupMaxHeightGap;
    }
    if (this.state === 'skill') {
      if (target === 'assist') return false;
      const cast = this.activeSkillCast;
      if (cast?.definition.recoveryCancel === 'none') return false;
      if (cast?.definition.recoveryCancel === 'hit-m1' &&
        (!cast.m1Confirmed || (target !== 'm1' && !(target === 'ultimate' && cast.definition.ultimateOnHit)))) return false;
      if (target === 'ultimate' && this.activeSkills.some(skill => skill.id === this.activeSkillId && skill.noUltimateCancel)) {
        return false;
      }
      return !this.committedSkill && !this.pendingSkillCast && !this.pendingSkillContacts && !this.skillAdvance &&
        this.stateTimer < (target === 'm1' ? COMBO_TUNING.skillM1Recovery : COMBO_TUNING.skillCancelRecovery);
    }
    const window = this.currentAttackStep?.cancelWindow;
    if (this.state !== 'attack' || !window) return false;
    const opensAt = this.attackCancelOpening(target);
    if (opensAt === undefined || this.attackElapsed + 1e-8 < opensAt ||
      this.attackElapsed > this.attackCancelClosing(target, opensAt, window.duration) + 1e-8) return false;
    const timeline = this.attackTimeline;
    if (window.afterConfirmedEvent && timeline?.lastConfirmedEvent !== window.afterEvent) return false;
    const cleanConfirm = this.attackConnected && !timeline?.lastContactBlocked;
    return target === 'm1' && !window.m1RequiresHit
      ? cleanConfirm || timeline?.finished === true
      : cleanConfirm;
  }

  private bufferComboCancel(intent: CancelIntent, duration: number = this.currentAttackStep?.bufferTime ?? COMBO_TUNING.cancelBuffer): boolean {
    if (this.hp <= 0 || this.isBlocking || this.gyro?.guiding) return false;
    if (this.bufferedCancel?.state === this.state) return false;
    if (this.state === 'attack') {
      const window = this.currentAttackStep?.cancelWindow;
      const opensAt = this.attackCancelOpening(intent.kind);
      if (!window || opensAt === undefined || this.attackElapsed > this.attackCancelClosing(intent.kind, opensAt, window.duration) + 1e-8) return false;
      if (window.afterEvent !== undefined) {
        const waitForOpening = opensAt - this.attackElapsed + SIMULATION_STEP;
        duration = Math.max(duration, Math.min(duration + COMBO_TUNING.authoredCancelBufferGrace, waitForOpening));
      }
    }
    this.bufferedCancel = { intent, state: this.state, remaining: duration };
    return true;
  }

  public bufferAssistCancel(): boolean {
    return this.state === 'attack' && this.bufferComboCancel({ kind: 'assist' });
  }

  private consumeBufferedCancel(dt: number, opponent: Fighter | undefined, vfx: VfxManager, cb: CombatCallbacks) {
    const pending = this.bufferedCancel;
    if (!pending) return;
    const intent = pending.intent;
    pending.remaining -= dt;
    const opensAt = this.state === 'attack' ? this.attackCancelOpening(intent.kind) : undefined;
    const window = this.currentAttackStep?.cancelWindow;
    if (pending.remaining < -1e-8 || (pending.state === 'dash' && pending.remaining <= 1e-8) || pending.state !== this.state || this.hp <= 0 ||
      (this.state === 'attack' && (!window || opensAt === undefined ||
        this.attackElapsed > this.attackCancelClosing(intent.kind, opensAt, window.duration) + 1e-8))) {
      this.bufferedCancel = null;
      return;
    }
    if (!opponent || !this.canComboCancel(intent.kind, opponent) ||
      (intent.kind === 'skill' && !this.canUseSkill(intent.slot))) {
      if (pending.remaining <= 1e-8) this.bufferedCancel = null;
      return;
    }

    this.bufferedCancel = null;
    switch (intent.kind) {
      case 'm1':
        this.attackM1(opponent, vfx, cb, intent.route, intent.lockedOn);
        if (intent.aerialSecondLockedOn !== undefined && this.state === 'attack' && this.comboAerial && this.comboStep === 1) {
          this.attackM1(opponent, vfx, cb, 'neutral', intent.aerialSecondLockedOn);
        }
        break;
      case 'skill': this.useSkill(intent.slot, opponent, vfx, cb, intent.hold, this.elapsed - intent.pressedAt); break;
      case 'dash':
        this.dash(intent.direction, opponent, vfx, cb, intent.lateral, intent.lockedOn, intent.forward);
        if (intent.followup && this.state === 'dash' && this.dashRequiresAirborneTarget) {
          this.attackM1(opponent, vfx, cb, intent.followup.route, intent.followup.lockedOn);
        }
        break;
      case 'assist': cb.onAssistCancel?.(this); break;
      case 'ultimate': this.activateUltimate(opponent, vfx, cb, intent.selection); break;
    }
  }

  public get blockstunRemaining(): number {
    return this.blockstunTimer;
  }

  public get inBlockstun(): boolean {
    return this.blockstunTimer > 0;
  }

  private get canCancelDashMidFlight(): boolean {
    return this.state === 'dash' &&
      !this.switchDashIn &&
      this.stateTimer <= dashTuning.duration - dashTuning.cancelMinElapsed;
  }

  public tryPushblock(opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks): boolean {
    if (
      this.hp <= 0 ||
      opponent.hp <= 0 ||
      this.state !== 'block' ||
      !this.isBlocking ||
      this.blockstunTimer <= 0 ||
      this.guard < PUSHBLOCK_TUNING.guardCost ||
      this.pushblockCooldown > 0 ||
      opponent.state === 'ultimate'
    ) {
      return false;
    }
    const away = opponent.position.clone().sub(this.position).setY(0);
    const dist = away.length();
    if (dist > PUSHBLOCK_TUNING.maxRange) return false;
    if (dist < 0.01) away.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    else away.divideScalar(dist);

    this.guard = Math.max(0, this.guard - PUSHBLOCK_TUNING.guardCost);
    this.pushblockCooldown = PUSHBLOCK_TUNING.cooldown;
    this.blockstunTimer = 0;
    this.blockPulseTimer = 0.18;
    opponent.velocity.x = away.x * PUSHBLOCK_TUNING.pushSpeed;
    opponent.velocity.z = away.z * PUSHBLOCK_TUNING.pushSpeed;
    const center = this.position.clone().add(new THREE.Vector3(0, 1.35 * this.combatScale, 0));
    vfx.spawnShockwave(center, 0x38bdf8, 5.2, 0.32);
    vfx.spawnHitSparks(center, 0x7dd3fc, 14);
    sound.block();
    cb.onHitstop(PUSHBLOCK_TUNING.blockstop);
    cb.onShake(0.22);
    cb.onToast('EMPURRÃO DE GUARDA!', '#38bdf8');
    return true;
  }

  public canStartGuard(): boolean {
    return !this.gyro?.guiding && this.guard > 6 && (this.canAct() || this.canCancelDashMidFlight);
  }

  public setBlocking(active: boolean, allowParry = true) {
    if (active && this.gyro?.guiding) return;
    if (!active) {
      this.wantBlock = false;
      if (this.isBlocking) {
        this.isBlocking = false;
        if (this.state === 'block') this.state = this.onGround ? 'idle' : 'jump';
      }
      return;
    }

    const cancelingDash = this.canCancelDashMidFlight;
    if (!this.canStartGuard()) {
      this.wantBlock = this.finisherWakeupGrace > 0 && this.guard > 6 &&
        (this.state === 'knockdown' || this.state === 'hitstun' || this.state === 'getup');
      return;
    }
    if (cancelingDash) {
      this.dropAirDashM1();
      this.dashTracksTarget = false;
      this.dashContactPending = false;
      this.velocity.multiplyScalar(dashTuning.guardCancelVelocityMultiplier);
    }

    this.wantBlock = true;
    if (!this.isBlocking) {
      if (allowParry && this.parryCooldown <= 0) {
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
    const guiding = this.gyro?.guiding && this.state === 'skill';
    const charge = this.chargeStatus && this.pendingSkillCast?.definition.charge;
    if ((!this.canAct() && !guiding && !charge) || this.isBlocking) return;
    const steeringDt = this.gyro?.mounted && moveDir.lengthSq() > 0.001 ? dt * gyroTuning.mountedSteering : dt;
    const moving = steerLocomotion(this.velocity, moveDir, this.config.moveSpeed * this.speedMult * (charge?.walkMult ?? 1),
      this.onGround, steeringDt);
    if (lockedOn) this.yaw = targetHeading(this.position, opponent.position, this.yaw);
    if (!this.onGround) return;

    this.appliedGroundBrake = !moving;
    if (moving && !lockedOn) {
      this.yaw = turnLocomotion(this.yaw, Math.atan2(moveDir.x, moveDir.z), dt);
    }
    if (guiding || charge) return;
    if (moving) this.state = 'move';
    else if (this.state === 'move') this.state = 'idle';
  }

  public jump() {
    if (this.gyro?.guiding) return;
    const cancelingDash = this.canCancelDashMidFlight;
    if ((!this.canAct() && !this.canComboCancel('jump') && !cancelingDash) || this.isBlocking) return;
    if (this.onGround && this.jumpsRemaining > 0) {
      if (cancelingDash) {
        this.dropAirDashM1();
        this.dashTracksTarget = false;
        this.dashContactPending = false;
      }
      this.velocity.y = jumpTuning.launchSpeed;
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
  public dash(dir: THREE.Vector3, opponent: Fighter, vfx: VfxManager, cb?: CombatCallbacks,
    lateralInput = 0, lockedOn = true, forwardHeld = false) {
    if (this.state === 'ultimate' || this.state === 'awakening') return;
    if (this.state === 'knockdown') {
      this.tryDefensiveRoll(dir, opponent, vfx);
      return;
    }

    if (this.gyro?.guiding) return;
    const withinCancelWindow = this.canComboCancel('dash');
    if (!this.canAct() && !withinCancelWindow) {
      const wingCancel = this.awakened && this.hebi && !this.hebi.wingDashSpent &&
        (!this.onGround || this.currentAttackStep?.cancelWindow?.dashRequiresAirborneTarget);
      if ((wingCancel || this.stormGauge >= (this.state === 'attack' ? dashTuning.cancelStormCost : 0)) &&
        ((this.state === 'attack' && this.currentAttackStep?.cancelWindow?.toDash) ||
          (this.state === 'skill' && !this.committedSkill) ||
          ((this.state === 'getup' || this.state === 'roll') && this.stateTimer <= 0.18))) {
        this.bufferComboCancel({ kind: 'dash', direction: dir.clone(), lateral: lateralInput, lockedOn, forward: forwardHeld });
      }
      return;
    }
    if (this.dashCooldown > 0 && !withinCancelWindow) return;
    const toOpp = opponent.position.clone().sub(this.position);
    const distToOpp = toOpp.length();
    const opponentLaunched = opponent.position.y > dashTuning.launchedTargetMinHeight && (opponent.state === 'hitstun' || opponent.state === 'knockdown');
    const horizontalGap = Math.hypot(toOpp.x, toOpp.z);
    const inputMagnitude = Math.hypot(dir.x, dir.z);
    const neutral = inputMagnitude < dashTuning.inputDeadzone;
    const targetYaw = horizontalGap > 0 ? Math.atan2(toOpp.x, toOpp.z) : this.yaw;
    const inputYaw = neutral ? this.yaw : Math.atan2(dir.x, dir.z);
    const lateralDash = Math.abs(lateralInput) > dashTuning.lateralInputThreshold;
    const forwardInput = dir.x * toOpp.x + dir.z * toOpp.z > inputMagnitude * horizontalGap * dashTuning.forwardInputMinDot;
    const wantsApproach = !lateralDash && (lockedOn
      ? neutral || forwardHeld || forwardInput
      : (neutral || forwardHeld) && horizontalGap > 0 &&
        Math.abs(headingDelta(inputYaw, targetYaw)) <= dashTuning.freeForwardCone);
    const confirmedApproach = wantsApproach && this.m1ChainTarget === opponent && !opponent.canAct();
    const launcherCancel = (withinCancelWindow || confirmedApproach) && this.hasConfirmedLauncher();
    if (launcherCancel && (this.m1ChainTarget !== opponent || !this.canChaseLaunchedTarget(opponent))) return;
    const isCancel = withinCancelWindow || confirmedApproach;
    const tracks = isCancel || wantsApproach;
    const chasesAir = tracks && distToOpp < dashTuning.airChaseRange &&
      (launcherCancel || opponentLaunched || !this.onGround);
    const wings = this.awakened && this.hebi && (!this.onGround || chasesAir) ? this.hebi : undefined;
    if (wings?.wingDashSpent) return;
    const meterCost = isCancel && !wings ? dashTuning.cancelStormCost : 0;
    if (this.stormGauge < meterCost) return;
    this.wingDashActive = !!wings;
    if (wings) wings.wingDashSpent = true;
    if (isCancel) {
      this.stormGauge -= meterCost;
      this.m1ChainTarget = null;
    }

    this.isBlocking = false;
    this.wantBlock = false;
    this.state = 'dash';
    this.stateTimer = dashTuning.duration;
    this.dashCooldown = this.awakened ? dashTuning.awakenedCooldown : dashTuning.cooldown;
    this.dashHitConfirmed = false;
    this.dashPaidCancel = isCancel;
    this.dashEntryReady = false;
    this.bufferedCancel = null;

    this.dashTracksTarget = tracks;
    this.dashRequiresAirborneTarget = launcherCancel;
    this.dashChasesAir = chasesAir;
    this.dashContactPending = this.onGround && !chasesAir && wantsApproach && !isCancel;
    this.switchDashIn = false;
    cb?.onLabDash?.(this, opponent, { type: 'start', offensive: this.dashContactPending });
    if (!this.dashContactPending && !wings) this.invulnTimer = dashTuning.invulnerability;

    // Crisp lateral Sidestep Dodge (Storm 4 / Demon Slayer style!)
    if (lateralDash && dir.lengthSq() > 0.01 && !isCancel) {
      const sideDir = dir.clone().normalize();
      this.velocity.x = sideDir.x * dashTuning.sidestepSpeed * this.dashSpeedMultiplier;
      this.velocity.z = sideDir.z * dashTuning.sidestepSpeed * this.dashSpeedMultiplier;
      if (lockedOn) this.yaw = targetHeading(this.position, opponent.position, this.yaw);
      else this.yaw = Math.atan2(sideDir.x, sideDir.z);
      this.startDashFeel(vfx, this.onGround ? 'dashSide' : 'dashAir');
      return;
    }

    if (this.dashTracksTarget) {
      if (!isCancel) {
        this.yaw = lockedOn && (neutral || forwardHeld) ? targetYaw : inputYaw;
        const speed = dashTuning.forwardSpeed * this.dashSpeedMultiplier;
        this.velocity.x = Math.sin(this.yaw) * speed;
        this.velocity.z = Math.cos(this.yaw) * speed;
      }
      if (this.dashChasesAir) {
        this.onGround = false;
        this.airSuspendTimer = dashTuning.airChaseSuspension;
      }
      this.steerForwardDash(opponent, SIMULATION_STEP, true);
      if (isCancel) {
        this.comboStep = 0;
        this.comboResetTimer = 1.2;
      }
    } else {
      const dashDir = inputMagnitude >= dashTuning.inputDeadzone ? dir.clone().setY(0).normalize() :
        new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      this.yaw = lockedOn
        ? targetHeading(this.position, opponent.position, this.yaw)
        : Math.atan2(dashDir.x, dashDir.z);
      this.velocity.x = dashDir.x * dashTuning.directionalSpeed * this.dashSpeedMultiplier;
      this.velocity.z = dashDir.z * dashTuning.directionalSpeed * this.dashSpeedMultiplier;
    }

    this.startDashFeel(vfx, this.onGround ? (this.dashTracksTarget ? 'dashGround' : 'dashSide') : 'dashAir');
  }

  public startSwitchDashIn(opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks) {
    this.isBlocking = false;
    this.wantBlock = false;
    this.state = 'dash';
    this.stateTimer = SWITCH_DASH_TUNING.duration;
    this.dashCooldown = 0;
    this.dashHitConfirmed = false;
    this.dashPaidCancel = true;
    this.dashEntryReady = false;
    this.bufferedCancel = null;
    this.dashTracksTarget = true;
    this.dashRequiresAirborneTarget = false;
    this.dashChasesAir = !opponent.onGround || opponent.position.y > 1.8;
    this.dashContactPending = true;
    this.switchDashIn = true;
    cb.onLabDash?.(this, opponent, { type: 'start', offensive: true });
    this.invulnTimer = SWITCH_DASH_TUNING.invulnSeconds;
    this.comboStep = 0;
    this.m1ChainTarget = null;
    this.comboResetTimer = 1.45;
    if (this.dashChasesAir) {
      this.onGround = false;
      this.airSuspendTimer = 0.38;
    }
    this.steerForwardDash(opponent, SIMULATION_STEP, true);
    this.startDashFeel(vfx, this.onGround ? 'dashGround' : 'dashAir');
    cb.onFovKick(5);
  }

  private startDashFeel(vfx: VfxManager, cue: 'dashGround' | 'dashSide' | 'dashAir') {
    this.dashFeel = { lastPoint: this.position.clone(), trailsLeft: DASH_FEEL_TUNING.trailLimit, arrived: false };
    this.emitDashFeel(vfx, cue);
  }

  private emitDashFeel(vfx: VfxManager, cue: MovementCue) {
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    const direction = speed > 0.01 ? Math.atan2(this.velocity.x, this.velocity.z) : this.yaw;
    const tilt = this.onGround ? 0 :
      THREE.MathUtils.clamp(-Math.atan2(this.velocity.y, speed), -0.62, 0.62);
    vfx.spawnMovementCue(cue, this.position, direction, tilt, this.config.accentHex, this.combatScale);
  }

  private presentAirDashArrival(vfx: VfxManager) {
    if (!this.dashFeel || this.dashFeel.arrived || this.onGround || this.position.y <= 0 ||
      !this.dashChasesAir || this.switchDashIn) return;
    this.dashFeel.arrived = true;
    this.emitDashFeel(vfx, 'airArrival');
  }

  private sampleDashFeel(vfx: VfxManager, opponent: Fighter | undefined) {
    const feel = this.dashFeel;
    if (!feel) return;
    if (this.state !== 'dash') {
      this.dashFeel = undefined;
      return;
    }
    if (feel.arrived) return;
    if (opponent && (this.canStartAirDashM1(opponent) ||
      (this.dashTracksTarget && this.dashEntryReady))) {
      this.presentAirDashArrival(vfx);
      if (feel.arrived) return;
    }
    if (feel.trailsLeft <= 0 || this.velocity.lengthSq() < DASH_FEEL_TUNING.minTrailSpeed ** 2 ||
      feel.lastPoint.distanceToSquared(this.position) < DASH_FEEL_TUNING.trailDistance ** 2) return;
    feel.lastPoint.copy(this.position);
    feel.trailsLeft--;
    this.emitDashFeel(vfx, this.onGround ? 'groundTrail' : 'airTrail');
  }

  private canChaseLaunchedTarget(opponent: Fighter): boolean {
    return !opponent.onGround && opponent.invulnTimer <= 0 && opponent.hp > 0 &&
      (opponent.state === 'hitstun' || opponent.state === 'knockdown') &&
      this.position.distanceToSquared(opponent.position) < dashTuning.airChaseRange ** 2;
  }

  private get isOrdinaryAirDash(): boolean {
    return this.state === 'dash' && this.dashChasesAir && !this.dashPaidCancel;
  }

  private get canBufferAirDashM1(): boolean {
    return this.isOrdinaryAirDash && this.dashTracksTarget && !this.onGround;
  }

  private canStartAirDashM1(opponent: Fighter): boolean {
    if (!this.canBufferAirDashM1 || this.position.y <= 0 || opponent.hp <= 0 ||
      opponent.state === 'roll' || opponent.invulnTimer > 0 || opponent.finisherWakeupGrace > 0 ||
      (this.m1ChainTarget === opponent && !opponent.canAct())) return false;

    const x = opponent.position.x - this.position.x;
    const z = opponent.position.z - this.position.z;
    const range = Math.min(dashTuning.followupMaxRange, this.config.frameData.meleeRange);
    return x * x + z * z <= range * range &&
      Math.abs(opponent.position.y - this.position.y) <= dashTuning.followupMaxHeightGap &&
      Math.abs(headingDelta(this.yaw, Math.atan2(x, z))) <= dashTuning.freeForwardCone;
  }

  private dropAirDashM1() {
    if (this.isOrdinaryAirDash && this.bufferedCancel?.state === 'dash' && this.bufferedCancel.intent.kind === 'm1') {
      this.bufferedCancel = null;
    }
  }

  private steerForwardDash(opponent: Fighter, dt: number, starting = false) {
    const confirmedApproach = this.dashPaidCancel || this.switchDashIn;
    const dodgedAirChase = this.isOrdinaryAirDash && opponent.state === 'dash' &&
      !opponent.dashTracksTarget && opponent.invulnTimer > 0;
    if (opponent.state === 'roll' || dodgedAirChase ||
      (this.dashRequiresAirborneTarget && !this.canChaseLaunchedTarget(opponent))) {
      this.dropAirDashM1();
      this.dashTracksTarget = false;
      this.dashEntryReady = false;
      if (this.dashRequiresAirborneTarget) {
        this.velocity.x = this.velocity.z = 0;
        this.velocity.y = Math.min(this.velocity.y, 0);
        this.bufferedCancel = null;
      }
      if (!starting || !confirmedApproach) return;
    }
    const x = opponent.position.x - this.position.x;
    const z = opponent.position.z - this.position.z;
    const distance = Math.hypot(x, z);
    const heightGap = opponent.position.y - this.position.y;
    const scale = (this.combatScale + opponent.combatScale) * 0.5;
    const stopDistance = dashTuning.targetGap * scale;
    const baseSpeed = this.switchDashIn ? SWITCH_DASH_TUNING.speed :
      this.dashPaidCancel ? dashTuning.cancelSpeed : dashTuning.forwardSpeed;
    const speed = Math.min(baseSpeed * this.dashSpeedMultiplier, Math.max(0, distance - stopDistance) / dt);
    const desiredYaw = distance >= 0.01 ? Math.atan2(x, z) : this.yaw;

    if (confirmedApproach) {
      this.velocity.x = distance >= 0.01 ? x / distance * speed : 0;
      this.velocity.z = distance >= 0.01 ? z / distance * speed : 0;
      this.yaw = targetHeading(this.position, opponent.position, this.yaw);
    } else {
      const turn = headingDelta(this.yaw, desiredYaw);
      if (distance > stopDistance && Math.abs(turn) > dashTuning.trackingBreakAngle) {
        this.dropAirDashM1();
        this.dashTracksTarget = false;
        return;
      }
      const maxTurn = starting ? 0 : dashTuning.trackingTurnRate * dt;
      const correction = THREE.MathUtils.clamp(turn, -maxTurn, maxTurn);
      this.yaw += correction;
      const alignment = 1 - Math.min(1, Math.abs(turn - correction) / dashTuning.trackingBreakAngle);
      const steeredSpeed = speed * Math.max(dashTuning.trackingMinSpeedMultiplier, alignment ** 3);
      this.velocity.x = Math.sin(this.yaw) * steeredSpeed;
      this.velocity.z = Math.cos(this.yaw) * steeredSpeed;
    }
    if (this.dashChasesAir) {
      const remaining = Math.max(dashTuning.airChaseMinTimeRemaining, this.stateTimer);
      const desired = heightGap / remaining + opponent.velocity.y;
      this.velocity.y = THREE.MathUtils.clamp(desired, dashTuning.airChaseMinVerticalSpeed, dashTuning.airChaseMaxVerticalSpeed);
    }
    this.dashEntryReady = this.dashPaidCancel && opponent.state !== 'roll' && distance <= Math.min(dashTuning.followupMaxRange, this.config.frameData.meleeRange) &&
      Math.abs(heightGap) <= dashTuning.followupMaxHeightGap && (!this.dashChasesAir || !this.onGround) && opponent.invulnTimer <= 0;
  }

  private tryDefensiveRoll(direction: THREE.Vector3, opponent: Fighter, vfx: VfxManager) {
    const length = Math.hypot(direction.x, direction.z);
    if (length < rollTuning.inputDeadzone || !this.onGround || this.hp <= 0) return;
    const toTargetX = opponent.position.x - this.position.x;
    const toTargetZ = opponent.position.z - this.position.z;
    const distance = Math.hypot(toTargetX, toTargetZ);
    const towardTarget = direction.x * toTargetX + direction.z * toTargetZ;
    if (towardTarget > rollTuning.maxTowardTargetDot * length * distance) return;
    this.rollElapsed = 0;
    this.state = 'roll';
    this.stateTimer = rollTuning.duration;
    this.invulnTimer = rollTuning.invulnerability;
    this.velocity.set(direction.x / length * rollTuning.speed, 0, direction.z / length * rollTuning.speed);
    this.yaw = Math.atan2(direction.x, direction.z);
    this.hitsTakenInCombo = 0;
    this.comboRecoveryResetTimer = 0;
    this.bufferedCancel = null;
    this.isBlocking = false;
    this.wantBlock = false;
    this.groundSlamPending = false;
    this.groundBouncePending = false;
    vfx.spawnAfterimage(this.position, this.yaw, this.config.accentHex);
    sound.dash();
  }

  /**
   * 3 Directional Combo Routes (Storm 4 / Sparking Zero):
   * - neutral (no W/S): 4-hit Smash Knockback
   * - up (holding W):   3rd/4th hit launches enemy sky-high for Air Chase!
   * - down (holding S): 3rd/4th hit slams enemy into the ground with bounce!
   */
  private canAttemptM1(opponent: Fighter): boolean {
    if (this.hp <= 0 || opponent.hp <= 0 || this.isBlocking || this.gyro?.guiding) return false;
    return this.state !== 'dash' || !this.dashRequiresAirborneTarget || this.canChaseLaunchedTarget(opponent);
  }

  private canCommitM1(opponent: Fighter, cancel: boolean): boolean {
    return cancel || (this.canAct() && (this.m1ChainTarget !== opponent || opponent.canAct()));
  }

  public canStartM1(opponent: Fighter): boolean {
    return this.canAttemptM1(opponent) && this.canCommitM1(opponent, this.canComboCancel('m1', opponent));
  }

  public attackM1(opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks, route: ComboRoute = 'neutral', lockedOn = true) {
    if (!this.canAttemptM1(opponent)) return;
    const pending = this.bufferedCancel;
    if (pending?.state === this.state) {
      if (this.state === 'attack' && pending.intent.kind === 'dash' &&
        this.currentAttackStep?.cancelWindow?.dashRequiresAirborneTarget) {
        pending.intent.followup ??= { route, lockedOn };
        return;
      }
      if (this.state === 'dash' && this.dashRequiresAirborneTarget && pending.intent.kind === 'm1') {
        pending.intent.aerialSecondLockedOn ??= lockedOn;
        return;
      }
    }
    const isM1Cancel = (this.state === 'attack' || this.state === 'jump') && this.canComboCancel('m1', opponent);
    const canExtendFromDash = this.state === 'dash' && this.canComboCancel('m1', opponent);
    const canExtendFromSkill = this.state === 'skill' && this.canComboCancel('m1');
    if (this.state === 'skill' && !canExtendFromSkill && !this.committedSkill) {
      const activeSkill = this.activeSkills.find(skill => skill.id === this.activeSkillId);
      this.bufferComboCancel({ kind: 'm1', route, lockedOn }, activeSkill?.followupBuffer ?? COMBO_TUNING.skillM1Buffer);
      return;
    }
    const awaitingAttackConfirm = this.state === 'attack' && !isM1Cancel;
    const awaitingDashConfirm = this.state === 'dash' && !canExtendFromDash &&
      (this.dashContactPending || this.dashPaidCancel || this.canBufferAirDashM1);
    if (awaitingAttackConfirm || awaitingDashConfirm) {
      const canBuffer = awaitingDashConfirm || this.currentAttackStep?.cancelWindow?.toM1;
      if (canBuffer) {
        const duration = awaitingDashConfirm
          ? (this.dashRequiresAirborneTarget ? dashTuning.duration + SIMULATION_STEP :
            this.isOrdinaryAirDash ? dashTuning.airM1Buffer : dashTuning.duration)
          : this.currentAttackStep?.bufferTime ?? COMBO_TUNING.m1Buffer;
        this.bufferComboCancel({ kind: 'm1', route, lockedOn }, duration);
      }
      return;
    }
    if (!this.canCommitM1(opponent, isM1Cancel || canExtendFromSkill || canExtendFromDash)) return;
    const ordinaryAirApproach = canExtendFromDash && this.isOrdinaryAirDash;
    const dashElapsed = ordinaryAirApproach ? dashTuning.duration - this.stateTimer : 0;
    if (canExtendFromDash) {
      this.presentAirDashArrival(vfx);
      cb.onLabDash?.(this, opponent, { type: 'm1' });
      if (this.isOrdinaryAirDash && !this.wingDashActive) this.invulnTimer = 0;
    }

    this.wantBlock = false;
    const isGuardCounter = this.counterWindowTimer > 0;
    this.counterWindowTimer = 0;
    if (isGuardCounter) cb.onToast('CONTRA-ATAQUE!', '#38bdf8');

    if (!isM1Cancel) {
      this.comboAerial = !!this.config.aerialCombo && !this.onGround && !opponent.onGround &&
        this.position.y > 0.35 && opponent.position.y > 0.35;
      this.aerialM1FromLauncher = this.comboAerial && canExtendFromDash && this.dashRequiresAirborneTarget;
    }
    const resumedStep = canExtendFromSkill && !this.comboAerial ? this.activeSkillCast?.resumeStep : undefined;
    this.comboStep = isM1Cancel ? Math.min(this.comboLength, this.comboStep + 1) : (resumedStep ?? 0) + 1;
    if (this.comboAerial) {
      this.comboRoute = this.comboStep === this.comboLength ? 'down' : 'neutral';
      if (this.comboStep === 1) {
        const heightGap = opponent.position.y - this.position.y;
        this.velocity.y = THREE.MathUtils.clamp(heightGap * 5 + opponent.velocity.y * 0.6, -8, 12);
      }
    } else if (this.config.m1ComboMode === 'finisherInput') {
      this.comboRoute = this.comboStep === 4 ? route : 'neutral';
    } else if (this.comboStep === 1) {
      this.comboRoute = route;
    }
    this.m1Awakened = this.awakened && !!this.config.awakenedAttackRoutes;
    this.predictiveM1 = !!this.config.combatInsight && this.comboStep === 1 && !this.comboAerial && this.insightRemaining > 0;
    if (this.predictiveM1) {
      this.insightRemaining = 0;
      cb.onToast(this.m1Awakened ? 'CURSED PREDICTIVE SLASH' : 'PREDICTIVE SLASH', '#fca5a5');
    }
    this.currentAttackStep = this.comboStepData();
    if (!isM1Cancel && lockedOn) {
      this.yaw = targetHeading(this.position, opponent.position, this.yaw);
    } else if (!isM1Cancel || !this.canTrackConfirmedM1(opponent)) {
      const maxTurn = isM1Cancel ? M1_TRACKING_TUNING.unconfirmedChainTurn : M1_TRACKING_TUNING.freeCameraEntryTurn;
      const heading = targetHeading(this.position, opponent.position, this.yaw);
      this.yaw += THREE.MathUtils.clamp(headingDelta(this.yaw, heading), -maxTurn, maxTurn);
    }
    this.attackGroundHop = this.onGround && !!this.currentAttackStep.groundHop;
    const fd = this.config.frameData;
    const isFinisher = this.comboStep === this.comboLength;
    const speedDiv = this.awakened && !this.m1Awakened ? 1.08 : 1.0;

    const baseStartup = (isFinisher ? fd.heavyStartup : fd.lightStartup) *
      this.currentAttackStep.startupMultiplier / speedDiv * (isGuardCounter ? 0.8 : 1);
    const heldThroughContact = (opponent.state === 'hitstun' || opponent.state === 'knockdown') &&
      opponent.stateTimer >= baseStartup + SIMULATION_STEP;
    this.attackStartup = ordinaryAirApproach && !heldThroughContact
      ? Math.max(baseStartup, dashTuning.rawAirM1MinStartup, dashTuning.rawAirM1MinTimeFromDash - dashElapsed)
      : baseStartup;
    this.attackDuration = (isFinisher ? fd.heavyTotal : fd.lightTotal) *
      this.currentAttackStep.totalMultiplier / speedDiv + (this.attackStartup - baseStartup);
    this.attackElapsed = 0;
    this.attackMotionHeading = this.yaw;

    this.comboResetTimer = Math.max(1.4, this.attackDuration + 0.85);
    this.attackTimeline = new AttackTimeline(this.currentAttackStep.hits, this.attackStartup, this.attackDuration);
    this.bufferedCancel = null;
    this.bufferedGrabTimer = 0;
    this.state = 'attack';
    this.stateTimer = this.attackDuration;
    this.attackHitDone = false;
    this.attackConnected = false;

    // Do NOT freeze/float in mid-air on whiff — air suspension only triggers when an air hit CONNECTS!
    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const flatDist = Math.hypot(opponent.position.x - this.position.x, opponent.position.z - this.position.z);
    const engageMax = fd.meleeRange * M1_TRACKING_TUNING.engageRangeMultiplier;
    const desiredGap = 1.85 * this.combatScale;
    let step = this.currentAttackStep.motion ? 0 : fd.heavyBrawler ? 1.5 : 4;
    if (!this.currentAttackStep.motion && flatDist > desiredGap && flatDist <= engageMax) {
      step = Math.min(fd.heavyBrawler ? 9.5 : 13.5, Math.max(step, (flatDist - desiredGap) / Math.max(0.11, this.attackStartup)));
    }
    this.velocity.x = forward.x * step;
    this.velocity.z = forward.z * step;
  }

  private resolveMeleeEvent(opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks, timeline: AttackTimeline,
    event: ScheduledHit, firstSample: boolean, stepData: ComboStepData, enemyAssist?: Fighter): boolean {
    const priorHit = event.definition.requiresPriorHit;
    if (priorHit && !this.attackConnected && (!timeline.blocked || priorHit === 'clean')) return true;
    const fd = this.config.frameData;
    const finisherStep = this.comboStep === this.comboLength;
    const isFinisher = finisherStep && event.dominant;
    if (isFinisher && firstSample && !this.comboAerial) this.gyro?.finish(this.comboRoute);
    const toOpp = opponent.position.clone().sub(this.position);
    const flatDist = Math.hypot(toOpp.x, toOpp.z);
    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));

    // Homing step-in right on the Active swing frame!
    const lunge = flatDist > 2.2 ? Math.min(18, flatDist * 3.0) : 4;
    if (!timeline.authored && !stepData.motion) {
      this.velocity.x = forward.x * lunge;
      this.velocity.z = forward.z * lunge;
      if (!this.onGround && Math.abs(toOpp.y) < 4.5) this.velocity.y = toOpp.y * 4.2;
    }

    const baseRange = fd.meleeRange * (this.gyro?.mounted ? gyroTuning.mountedReach : 1) * (finisherStep ? 1.18 : 1.0);
    const range = (baseRange + (event.definition.reachBonus ?? 0)) * this.externalCombatModifiers.meleeRange;
    const authoredHitbox = event.definition.hitbox;
    const attackHitbox = authoredHitbox?.shape === 'capsule'
      ? { ...authoredHitbox, range: authoredHitbox.range * this.externalCombatModifiers.meleeRange }
      : authoredHitbox ?? {
      shape: 'capsule' as const,
      radius: stepData.hitboxRadius,
      range,
    };

    const swingColor =
      this.comboRoute === 'up'
        ? 0x38bdf8
        : this.comboRoute === 'down'
          ? 0xf59e0b
          : isFinisher
            ? this.config.secondaryHex
            : this.config.accentHex;

    const hitboxReach = attackHitbox.shape === 'capsule' ? attackHitbox.range : attackHitbox.radius;
    const hitboxHeight = attackHitbox.offsetY ?? 1.45 * this.combatScale;
    const swingPos = this.position.clone().add(new THREE.Vector3(0, hitboxHeight, 0)).addScaledVector(forward, Math.max(0.85, hitboxReach * 0.56));
    const routeTilt = event.definition.swingTilt ?? (
      this.comboRoute === 'up' ? Math.PI * 0.18 : this.comboRoute === 'down' ? Math.PI * 0.82 : Math.PI * 0.5
    );
    const isWbQuakePunch = this.config.id === 'whitebeard' && this.comboStep === 3 && event.dominant;
    if (firstSample && isWbQuakePunch) {
      // Hit 3 of Whitebeard's M1: Iconic Left-Handed Gura-Gura Air-Shatter Punch!
      vfx.withPower(getRigPower(this.rig), () => vfx.spawnQuakeCrack(swingPos, 3.1));
      sound.quake();
    } else if (firstSample && event.definition.swingScale !== 0) {
      const arcScale = event.definition.swingScale ??
        Math.max(1.1, hitboxReach * (isFinisher ? 0.92 : 0.72));
      if (this.gyro) {
        const direction = this.comboStep === 2 ? -0.64 : this.comboStep === 3 ? 0.46 : 0;
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnGyroSpinStrike(swingPos, this.yaw + direction, this.awakened ? this.config.awakening.colorHex : this.config.accentHex, arcScale));
      } else vfx.spawnSlashArc(swingPos, this.yaw + (event.definition.swingYaw ?? 0), swingColor, arcScale, routeTilt);
      // Tactile air whoosh (+ metallic Murakumogiri steel ring on Whitebeard Bisento swings!)
      sound.swing(isFinisher || this.config.id === 'whitebeard', this.config.id === 'whitebeard');
    }
    if (
      hitboxIntersectsFighter(
        attackHitbox,
        this.position,
        this.yaw,
        this.combatScale,
        opponent.position,
        opponent.hurtboxScale
      )
    ) {
      const damageBudget = Math.round(
        this.config.attackDamage *
          (finisherStep ? 1.7 : 1.0) *
          (stepData.damageMultiplier ?? 1) *
          this.damageMult *
          this.externalCombatModifiers.meleeDamage
      );
      const dmg = impactPortion(damageBudget, event);
      const flatDir = new THREE.Vector3(
        opponent.position.x - this.position.x,
        0,
        opponent.position.z - this.position.z
      ).normalize();

      let impulse: THREE.Vector3;
      // Storm 4 / Demon Slayer Air Combo: after 2 air hits, the 3rd air hit automatically slams enemy to the ground!
      const isAirGroundFinisher = !this.config.aerialCombo &&
        !this.onGround && this.airComboHits >= 2;

      if (isAirGroundFinisher) {
        impulse = new THREE.Vector3(flatDir.x * 8, -32, flatDir.z * 8);
      } else if (isFinisher) {
        impulse = new THREE.Vector3(flatDir.x * stepData.knockbackX, stepData.knockbackY, flatDir.z * stepData.knockbackX);
      } else {
        impulse = new THREE.Vector3(flatDir.x * stepData.knockbackX, !opponent.onGround ? 2.5 : stepData.knockbackY, flatDir.z * stepData.knockbackX);
      }

      const hitstun = (finisherStep || isAirGroundFinisher ? 0.72 : fd.hitstunLight) * stepData.hitstunMultiplier;
      const hitstunUntil = timeline.hitstunUntil ?? this.attackElapsed + hitstun;
      const hitResult = opponent.receiveHit(
        this,
        dmg,
        impulse.multiplyScalar(event.definition.knockbackScale ?? (event.dominant ? 1 : event.share)),
        isFinisher || isAirGroundFinisher,
        vfx,
        cb,
        false,
        {
          guardDamage: impactPortion(Math.round(
            (finisherStep ? fd.guardDamageHeavy : fd.guardDamageLight) * stepData.guardDamageMultiplier * M1_GUARD_DAMAGE_SCALE
          ), event),
          damageMultiplier: this.towerBlackFlashFinisher && isFinisher ? 1.25 : undefined,
          hitstun: Math.max(Number.EPSILON, hitstunUntil - this.attackElapsed),
          impactBudget: timeline.authored ? {
            damage: damageBudget, share: event.share, heavy: finisherStep,
            chip: impactPortion(Math.round(damageBudget * 0.12), event),
            priorContacts: timeline.confirmedContacts,
            dominant: event.dominant,
          } : undefined,
          labTiming: cb.onLabContact ? {
            startup: Math.ceil(event.start * 60 - 1e-8),
            active: Math.ceil(event.end * 60 - 1e-8) - Math.ceil(event.start * 60 - 1e-8) + 1,
            step: this.comboStep,
            actionElapsed: this.attackElapsed,
          } : undefined,
          feelScale: event.definition.feelScale ?? (event.dominant ? 1 : 0.35),
          hitstop: event.definition.hitstop,
          impactSparks: event.definition.impactSparks,
          contactPoint: meleeContactPoint(attackHitbox, this.position, this.yaw, this.combatScale,
            opponent.position, opponent.hurtboxScale),
          approachContact: true,
          groundStringBlock: !this.comboAerial && this.onGround ? (isFinisher ? 'end' : 'continue') : undefined,
          groundEnder: isAirGroundFinisher || (isFinisher && this.comboRoute === 'down'),
          blockRecovery: stepData.blockRecovery,
          blockPushback: stepData.blockPushback,
        }
      );
      if (hitResult === 'hit' && this.towerBlackFlashFinisher && isFinisher) {
        vfx.spawnBlackFlashRays(opponent.position.clone().add(new THREE.Vector3(0, 1.8, 0)));
        sound.blackFlash();
        if (this.earnsStorm) this.stormGauge = Math.min(100, this.stormGauge + 12);
        cb.onImpactFrame(0.055);
        cb.onShake(0.5);
        cb.onHitstop(0.08);
      }
      timeline.blocked ||= hitResult === 'blocked';
      if (hitResult === 'hit' || hitResult === 'blocked') timeline.lastContactBlocked = hitResult === 'blocked';
      this.attackConnected ||= hitResult === 'hit';
      if (hitResult === 'hit') {
        timeline.confirmedContacts++;
        timeline.lastConfirmedEvent = event.definition.id;
        timeline.hitstunUntil ??= hitstunUntil;
        if (stepData.hitRecoveryCap !== undefined) {
          this.stateTimer = Math.min(this.stateTimer, stepData.hitRecoveryCap);
        }
        if (isFinisher || isAirGroundFinisher) {
          const kokusen = isFinisher && (this.towerBlackFlashFinisher || (this.config.id === 'gojo' && this.awakened));
          const name = kokusen ? 'Kokusen' : isAirGroundFinisher ? this.config.aerialSlamName : stepData.finisherName;
          cb.onMeleeFinisher(this, name);
        }
        const closesGroundString = isFinisher && !this.comboAerial && this.onGround && this.comboRoute !== 'up';
        this.m1ChainTarget = opponent;
        if (closesGroundString) opponent.finisherWakeupGrace = 6 / 60;
        if (event.definition.impactEffect === 'blackFlash') {
          vfx.spawnBlackFlashRays(opponent.position.clone().add(new THREE.Vector3(0, 1.45, 0)));
          sound.blackFlash();
          cb.onImpactFrame(0.055);
          cb.onShake(0.52);
          cb.onHitstop(0.075);
        } else if (event.definition.impactEffect === 'divergent') {
          vfx.withPower(getRigPower(this.rig), () => vfx.spawnDivergentEcho(opponent.position.clone().add(new THREE.Vector3(0, 1.36, 0)), this.yaw, 0.85));
        } else if (event.definition.impactEffect === 'cursedPulse' || event.definition.impactEffect === 'hebiLightning') {
          const height = event.definition.hitbox?.offsetY ?? 1.2;
          const center = opponent.position.clone().add(new THREE.Vector3(0, height * opponent.combatScale, 0));
          if (event.definition.impactEffect === 'hebiLightning') {
            vfx.spawnHebiLightning(center, this.yaw, this.m1Awakened ? 0xa581ff : 0x60dafa, event.definition.swingScale ?? 1.25);
          } else {
            vfx.spawnSlashArc(center, this.yaw, this.m1Awakened ? 0x4a286c : 0x60dafa, event.definition.swingScale ?? 0.8);
          }
        } else if (event.definition.impactEffect === 'hebiRead') {
          const center = opponent.position.clone().add(new THREE.Vector3(0, 1.42 * opponent.combatScale, 0));
          vfx.spawnSlashArc(center, this.yaw, 0xff5364, 1.65, 0.9);
          vfx.spawnHitSparks(center, 0xff5364, 12);
        } else if (event.definition.impactEffect === 'hebiKick') {
          const contact = opponent.position.clone().add(new THREE.Vector3(0, event.definition.hitbox?.offsetY ?? 1.15, 0));
          vfx.spawnShockwave(contact, 0xcde8ff, 1.8, 0.20);
          sound.punch(false);
        } else if (event.definition.impactEffect === 'serpentBind' || event.definition.impactEffect === 'senbon') {
          vfx.spawnHebiFinisher(this.position.clone().add(new THREE.Vector3(0, 1.45, 0)),
            targetHeading(this.position, opponent.position, this.yaw), flatDist, event.definition.impactEffect === 'senbon');
        } else if (event.definition.impactEffect === 'blueDraw') {
          vfx.spawnShockwave(opponent.position.clone().add(new THREE.Vector3(0, 1.38, 0)), 0x318aff, 2.6, 0.22);
        } else if (event.definition.impactEffect === 'repulsion') {
          vfx.spawnShockwave(opponent.position.clone().add(new THREE.Vector3(0, 1.42, 0)), 0xf43f5e, 4.8, 0.25);
        } else if (event.definition.impactEffect === 'spiralDrive') {
          const height = event.definition.hitbox?.offsetY ?? 1.25;
          const center = opponent.position.clone().add(new THREE.Vector3(0, height * opponent.combatScale, 0));
          vfx.spawnShockwave(center, this.config.accentHex, event.dominant ? 3.5 : 1.8, 0.22);
        } else if (event.definition.impactEffect === 'seismic') {
          const height = this.comboRoute === 'down' ? 0.8 : this.comboRoute === 'up' ? 2.2 : 1.6;
          vfx.withPower(getRigPower(this.rig), () => vfx.spawnQuakeCrack(opponent.position.clone().add(new THREE.Vector3(0, height, 0)), 5.2));
        }
        if (isAirGroundFinisher || (isFinisher && this.comboRoute === 'down')) {
          const color = isAirGroundFinisher ? this.config.secondaryHex : 0xf59e0b;
          vfx.spawnShockwave(opponent.position, color, 8.5, 0.45);
          sound.downslam();
        } else if (isFinisher && this.comboRoute === 'up') {
          sound.launch();
        } else if (isFinisher) {
          const hitPos = opponent.position.clone().add(new THREE.Vector3(0, 1.6, 0));
          if (!event.definition.impactEffect) vfx.spawnShockwave(hitPos, this.config.secondaryHex, 9.5, 0.45);
          vfx.spawnHitSparks(hitPos, this.config.accentHex, 22);
        }
        if (!this.onGround) {
          this.airComboHits = isAirGroundFinisher ? 0 : this.airComboHits + 1;
          if (isAirGroundFinisher) this.airSuspendTimer = 0;
          else if (!isFinisher) {
            this.airSuspendTimer = 0.26;
            this.velocity.y = Math.max(this.velocity.y, 0.8);
          }
        }
        if (!isFinisher && !isAirGroundFinisher && !opponent.onGround && !opponent.resistsControl) opponent.airSuspendTimer = 0.32;
        if (isAirGroundFinisher || (isFinisher && this.comboRoute === 'down')) {
          opponent.airSuspendTimer = 0;
          opponent.groundBouncePending = false;
          opponent.groundSlamPending = !opponent.resistsControl;
        }
        if (isFinisher && this.comboRoute === 'up' && !opponent.resistsControl) opponent.airSuspendTimer = 0.15;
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
        const bonus = Math.round(48 * this.damageMult);
        opponent.hp = Math.max(0, opponent.hp - bonus);
        cb.onHit(this, opponent, bonus, true, false, false);
      }
      return true;
    }
    if (enemyAssist?.canInterruptAssist && hitboxIntersectsFighter(
      attackHitbox, this.position, this.yaw, this.combatScale, enemyAssist.position, enemyAssist.hurtboxScale
    )) return enemyAssist.interruptAssist(vfx, cb);
    return false;
  }

  public clearPracticeCooldowns() {
    this.skillCooldowns.fill(0);
    this.globalSkillLock = 0;
    this.dashCooldown = 0;
    this.parryCooldown = 0;
    this.pushblockCooldown = 0;
    this.vanishCooldown = 0;
  }

  public canUseSkill(slot: number): boolean {
    if (!Number.isInteger(slot) || slot < 0 || slot > 3 || this.hp <= 0) return false;
    if (this.gyro && (this.gyro.guiding || !this.gyro.canCast(slot))) return false;
    if (this.isBlocking) return false;
    if (this.globalSkillLock > 0) return false;
    const isCancel = this.canComboCancel('skill');
    if (!this.canAct() && !isCancel) return false;
    if (this.skillCooldowns[slot] > 0) return false;

    const skill = this.activeSkills[slot];
    if (skill.regeneration && this.hebi?.rebirthUsed) return false;
    if (skill.groundOnly && !this.onGround) return false;
    if (skill.skillCommitment && (!this.onGround || isCancel)) return false;
    return true;
  }

  public useSkill(slot: number, opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks, hold = false, bufferedFor = 0) {
    if (!Number.isInteger(slot) || this.hp <= 0 || opponent.hp <= 0 || this.chargeStatus) return false;
    if (!this.canUseSkill(slot)) {
      if (slot < 0 || slot >= this.activeSkills.length || this.skillCooldowns[slot] > 0 ||
        this.globalSkillLock > 0.30 || this.activeSkills[slot].skillCommitment ||
        (this.activeSkills[slot].groundOnly && !this.onGround) ||
        (this.gyro && !this.gyro.canCast(slot))) return false;
      if ((this.state === 'attack' && this.currentAttackStep?.cancelWindow?.toSkill) ||
        (this.state === 'skill' && !this.committedSkill) ||
        (this.state === 'dash' && (this.switchDashIn || this.dashHitConfirmed))) {
        return this.bufferComboCancel({ kind: 'skill', slot, hold: hold && !!this.activeSkills[slot].charge, pressedAt: this.elapsed });
      }
      return false;
    }
    this.bufferedCancel = null;
    const skill = this.activeSkills[slot];
    const insightEnhanced = this.awakened && skill.cursedInsightStartup !== undefined && this.insightRemaining > 0;
    if (insightEnhanced) this.insightRemaining = 0;
    if (skill.regeneration && this.hebi) this.hebi.rebirthUsed = true;
    const resumeStep = this.state === 'attack' && this.attackConnected && !this.comboAerial &&
      this.comboStep === skill.resumeM1After ? this.comboStep : undefined;
    const mounting = skill.id === 'valkyrie_ride' && this.gyro && !this.gyro.mounted;
    const mountHeading = mounting
      ? (Math.hypot(this.velocity.x, this.velocity.z) > 0.75 ? Math.atan2(this.velocity.x, this.velocity.z) : this.yaw)
      : undefined;
    const zoneQuickFlash = skill.id === 'black_flash' && this.zoneTimer > 0 ? 0.8 : 1;
    const isGuardCounter = this.counterWindowTimer > 0;
    const skillStartup = skill.charge?.maximum ?? (insightEnhanced ? skill.cursedInsightStartup : undefined) ??
      (mounting ? gyroTuning.mountStartup : skill.startup) * (isGuardCounter && !skill.stationary ? 0.8 : 1) * zoneQuickFlash;
    if (skill.id === 'manji_kick') {
      this.manjiCounterTimer = skillStartup;
      vfx.spawnShockwave(this.position.clone().add(new THREE.Vector3(0, 0.9, 0)), 0xf43f5e, 1.85, 0.24);
    }
    this.counterWindowTimer = 0;
    if (isGuardCounter) cb.onToast('CONTRA-ATAQUE!', '#38bdf8');
    const deferredCooldown = skill.charge || (this.gyro && (slot === 0 || slot === 2));
    if (!deferredCooldown) this.skillCooldowns[slot] = skill.cooldown * this.cooldownMult;
    this.m1ChainTarget = null;
    this.globalSkillLock = COMBO_TUNING.globalSkillLockBase;
    this.faceTarget(opponent);
    this.wantBlock = false;

    // Real Skill Frame Data: Startup wind-up -> Active execution -> Recovery!
    this.state = 'skill';
    this.activeSkillId = skill.id;
    this.skillElapsed = hold && skill.charge ? Math.min(bufferedFor, skill.charge.maxBufferedProgress) : 0;
    this.skillStartup = skillStartup;
    this.pendingSkillCast = this.activeSkillCast = { definition: skill, awakened: this.awakened,
      damage: Math.round(skill.damage * this.damageMult), mountHeading, resumeStep, insightEnhanced, airborne: !this.onGround,
      charging: skill.charge ? { slot, auto: !hold, insight: this.insightRemaining > 0 } : undefined };
    this.skillAdvance = null;
    this.skillMotionActive = false;
    this.pendingSkillContacts = null;
    this.stateTimer = skillStartup + skill.recovery - this.skillElapsed;
    this.comboStep = 0;
    this.comboResetTimer = 1.45;
    this.velocity.x *= skill.skillCommitment || skill.stationary ? 0 : 0.25;
    this.velocity.z *= skill.skillCommitment || skill.stationary ? 0 : 0.25;
    if (skill.hoverStartup) {
      if (this.onGround) {
        this.onGround = false;
        this.velocity.y = skill.hoverStartup.liftSpeed;
      } else this.velocity.y = 0;
      this.airSuspendTimer = Math.max(this.airSuspendTimer, skillStartup);
    } else if (!this.onGround && skill.steadyAir !== undefined) {
      this.velocity.y = Math.max(this.velocity.y, 0);
      this.airSuspendTimer = Math.max(this.airSuspendTimer, skillStartup + skill.steadyAir);
    }

    // Visual charge telegraph during Skill Startup!
    const choreography = itadoriSkillChoreography[skill.id];
    vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 2.0, 0)), skill.color, choreography ? 4 : 10);
    if (!choreography) vfx.spawnShockwave(this.position, skill.color, 3.8, Math.max(0.2, skill.startup));
    return true;
  }

  public releaseHeldSkills(): void {
    const charging = this.chargeStatus;
    if (charging && !charging.auto) this.releaseSkill(charging.slot, true);
    const intent = this.bufferedCancel?.intent;
    if (intent?.kind === 'skill' && intent.hold) this.bufferedCancel = null;
  }

  public releaseSkill(slot: number, abort = false): boolean {
    const intent = this.bufferedCancel?.intent;
    if (intent?.kind === 'skill' && intent.hold && intent.slot === slot) {
      if (!abort && this.activeSkills[slot].charge?.tapReleaseTime !== undefined) intent.hold = false;
      else this.bufferedCancel = null;
    }
    const cast = this.pendingSkillCast;
    const charging = this.chargeStatus;
    const charge = cast?.definition.charge;
    if (!cast || !charge || !charging || charging.slot !== slot || this.hp <= 0) return false;
    const insight = charging.insight && this.insightRemaining > 0;
    let tier = abort ? undefined : selectChargeTier(charge, this.skillElapsed, insight);
    if (!abort && charge.tapReleaseTime !== undefined && (!tier || charging.auto)) {
      if (this.skillElapsed + 1e-8 < charge.tapReleaseTime) {
        charging.auto = true;
        return true;
      }
      tier = 'quick';
    }
    cast.charging = undefined;
    this.skillElapsed = 0;
    this.velocity.x = this.velocity.z = 0;
    if (!tier) {
      this.pendingSkillCast = null;
      this.skillStartup = charge.abortRecovery;
      this.stateTimer = charge.abortRecovery;
      return true;
    }
    if (insight) this.insightRemaining = 0;
    cast.boost = tier;
    const strike = charge.strike[tier];
    const perfectBonus = tier === 'perfect' && charge.towerPerfectBonus ? this.towerFighterEffects?.perfectChargeDamageMult ?? 1 : 1;
    cast.damage = Math.round(cast.damage * strike.damageMult * perfectBonus);
    this.skillStartup = (cast.insightEnhanced ? cast.definition.cursedInsightStartup : undefined) ?? cast.definition.startup;
    if (cast.airborne && cast.definition.steadyAir !== undefined) {
      this.airSuspendTimer = Math.min(this.airSuspendTimer, this.skillStartup + cast.definition.steadyAir);
    }
    this.stateTimer = this.skillStartup + strike.recovery;
    this.skillCooldowns[slot] = cast.definition.cooldown * this.cooldownMult;
    return true;
  }

  private executeSkillEffect(cast: SkillCast, opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks, enemyAssist?: Fighter, missionCast?: MissionCast) {
    const { definition: skill, damage: dmg } = cast;
    if (this.gyro?.execute(skill, dmg, cast.awakened, vfx, cast.mountHeading, missionCast)) return;
    if (!itadoriSkillChoreography[skill.id] && !skill.skillCommitment && !skill.cursedInsightStartup) this.faceTarget(opponent);

    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const aimFromNearMuzzle = skill.id === 'red' || skill.id === 'purple';
    const horizontalGap = Math.hypot(opponent.position.x - this.position.x, opponent.position.z - this.position.z);
    const muzzleOffset = aimFromNearMuzzle ? Math.min(1.5, horizontalGap * 0.5) : 1.5;
    const spawnPos = this.position.clone().add(new THREE.Vector3(0, 1.8 * this.combatScale, 0)).addScaledVector(forward, muzzleOffset);
    const aimHeight = aimFromNearMuzzle ? 1.22 * opponent.combatScale : 1.4;
    const toOpponent = opponent.position.clone().add(new THREE.Vector3(0, aimHeight, 0)).sub(spawnPos).normalize();
    const skillIntersects = (target: Fighter) => hitboxIntersectsFighter(
      skill.hitbox, this.position, this.yaw, this.combatScale, target.position, target.hurtboxScale
    );
    const interruptAssist = () => {
      if (enemyAssist?.canInterruptAssist && skillIntersects(enemyAssist)) enemyAssist.interruptAssist(vfx, cb);
    };
    const context: Parameters<typeof executeItadoriSkill>[0] = {
      fighter: this, target: opponent, skill, damage: dmg, forward, vfx, callbacks: cb,
      schedule: (timeline, resolve) => { this.pendingSkillContacts = { timeline, resolve }; },
      interruptAssist,
    };
    if ((this.config.id === 'sasuke' && executeHebiSkill({
      ...context, tier: cast.boost,
      confirmM1: () => {
        if (this.state === 'skill' && this.activeSkillCast === cast) cast.m1Confirmed = true;
      },
      advance: step => { this.skillAdvance = step; this.skillMotionActive = true; },
      move: (distance, dt) => this.moveSkillBody(opponent, distance, dt),
      airborne: !!cast.airborne,
    })) || executeItadoriSkill(context) || executeSimonSkill({
      ...context, toOpponent, spawnPos,
    }) || executeReworkedSkill(context)) return;
    const skillHitsTarget = () => {
      const hits = skillIntersects(opponent);
      if (!hits) interruptAssist();
      return hits;
    };

    switch (skill.id) {
      case 'blue': {
        if (cast.awakened) {
          // AWAKENING: Orbe de Azul controlável no ar (permite Fusão Vazio Roxo com o Vermelho!)
          sound.energyBeam();
          vfx.removeProjectilesByTag(this.slotIndex, 'gojo_blue');
          const blueSpawn = spawnPos.clone();
          blueSpawn.y = Math.max(2.3, blueSpawn.y);
          vfx.spawnProjectile({
            power: getRigPower(this.rig),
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
                opponent.stateTimer = 0.80;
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
          power: getRigPower(this.rig),
          ownerId: this.slotIndex,
          position: spawnPos,
          velocity: redDir.multiplyScalar(38),
          radius: skill.projectileRadius ?? 1.35,
          damage: dmg,
          knockback: skill.knockback ?? 28,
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
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnAfterimage(this.position, this.yaw, 0x38bdf8));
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
          vfx.withPower(getRigPower(this.rig), () => vfx.spawnShockwave(blastPos, 0xf43f5e, 7.5, 0.4));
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
            opponent.receiveHit(this, dmg, dir.multiplyScalar(11.5), false, vfx, cb, false, { hitstun: skill.hitstun });
          }
        }
        break;
      }
      case 'purple': {
        if (cast.awakened) {
          // AWAKENING: Vazio Roxo (Laser estilo Toji — instantâneo após startup de 0.85s!)
          sound.ultimate();
          cb.onShake(1.1);
          cb.onHitstop(0.09);
          const shootDir = toOpponent.clone().normalize();
          const beamRange = skill.hitbox.shape === 'capsule' ? skill.hitbox.range : skill.range;
          vfx.withPower(getRigPower(this.rig), () => vfx.spawnPurpleErasureTrail(spawnPos, shootDir, beamRange, 0.85));
          cb.onToast('KYOSHIKI: MURASAKI!', '#d8b4fe');

          const beamEnd = spawnPos.clone().addScaledVector(shootDir, beamRange);
          if (
            skill.hitbox.shape === 'capsule' &&
            segmentHitboxIntersectsFighter(
              spawnPos,
              beamEnd,
              skill.hitbox.radius,
              opponent.position,
              opponent.hurtboxScale
            )
          ) {
              const knock = shootDir.clone();
              knock.y = 0.35;
              opponent.receiveHit(this, dmg, knock.multiplyScalar(skill.knockback ?? 36), true, vfx, cb);
          }
        } else {
          // BASE: Vazio Roxo esférico clássico
          sound.ultimate();
          vfx.spawnShockwave(this.position, 0xa855f7, 7, 0.5);
          vfx.spawnProjectile({
            power: getRigPower(this.rig),
            ownerId: this.slotIndex,
            position: spawnPos,
            velocity: toOpponent.multiplyScalar(31),
            radius: skill.projectileRadius ?? skill.hitbox.radius,
            damage: dmg,
            knockback: skill.knockback ?? 32,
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
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnQuakeCrack(spawnPos, 2.8));
        vfx.spawnProjectile({
          power: getRigPower(this.rig),
          ownerId: this.slotIndex,
          position: spawnPos,
          velocity: toOpponent.multiplyScalar(25),
          radius: skill.projectileRadius ?? skill.hitbox.radius,
          damage: dmg,
          knockback: skill.knockback ?? 24,
          maxAge: skill.range / 25,
          color: 0xbae6fd,
          kind: 'orb',
        });
        cb.onShake(0.45);
        break;
      }
      case 'bisento_spin': {
        sound.punch(true);
        this.stateTimer = skill.recovery;
        this.bisentoSpinTimer = skill.recovery;
        this.bisentoTickTimer = 0;
        vfx.spawnShockwave(this.position, 0xfbbf24, 9.5, 0.55);
        break;
      }
      case 'air_shatter': {
        sound.quake();
        this.stateTimer = 0.55;
        if (skillHitsTarget()) {
          const targetPos = opponent.position.clone().add(new THREE.Vector3(0, 1.5, 0));
          vfx.withPower(getRigPower(this.rig), () => vfx.spawnQuakeCrack(targetPos, 5.2));
          vfx.spawnShockwave(opponent.position, 0xffffff, 11, 0.6);
          cb.onShake(0.8);
          const dir = opponent.position.clone().sub(this.position).normalize();
          dir.y = 0.4;
          opponent.receiveHit(this, dmg, dir.multiplyScalar(skill.knockback ?? 28), true, vfx, cb, false,
            { hitstun: skill.hitstun });
        }
        break;
      }

      // === BARBA BRANCA AWAKENING SKILLS ===
      case 'conqueror_haki': {
        sound.quake();
        this.stateTimer = 0.42;
        vfx.spawnConquerorHaki(this.position, skill.range);
        cb.onShake(0.85);
        if (skillHitsTarget()) {
          const hitstun = skill.hitstun ?? 1.05;
          const hitResult = opponent.receiveHit(this, dmg, new THREE.Vector3(), false, vfx, cb, false, { hitstun });
          if (hitResult === 'hit' && opponent.state === 'hitstun') {
            vfx.spawnStunHalo(opponent.position, hitstun);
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
            power: getRigPower(this.rig),
            ownerId: this.slotIndex,
            position: wavePos,
            velocity: waveDir.multiplyScalar(25),
            radius: skill.projectileRadius ?? skill.hitbox.radius,
            damage: Math.round(dmg * 0.55),
            knockback: skill.knockback ?? 24,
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
        this.stateTimer = 0.52;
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
            vfx.withPower(getRigPower(this.rig), () => vfx.spawnQuakeCrack(opponent.position.clone().add(new THREE.Vector3(0, 1.6, 0)), 4.5));
            opponent.receiveHit(this, dmg, forward.clone().multiplyScalar(18), true, vfx, cb);
          } else {
            // Lock opponent in front of Whitebeard's quake fist, then detonate!
            opponent.state = 'hitstun';
            opponent.stateTimer = 0.7;
            opponent.velocity.set(0, 0, 0);
            vfx.withPower(getRigPower(this.rig), () => vfx.spawnQuakeCrack(opponent.position.clone().add(new THREE.Vector3(0, 1.8, 0)), 4.2));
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
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnQuakeCrack(spawnPos, 4.4));
        cb.onShake(0.6);
        if (skillHitsTarget()) {
          const dir = opponent.position.clone().sub(this.position).normalize();
          dir.y = 0.45;
          opponent.receiveHit(this, Math.round(55 * this.damageMult), dir.multiplyScalar(10), false, vfx, cb);
        }
        // Stage 2: Delayed Quake slam detonation!
        this.pendingBisentoQuakeTimer = 0.28;
        this.pendingBisentoQuakeTarget = opponent;
        this.pendingBisentoQuakeHitbox = skill.hitbox;
        break;
      }
    }
  }

  public activateAwakening(vfx: VfxManager, cb: CombatCallbacks): boolean {
    if (this.config.formsPending || this.gyro?.guiding) return false;
    if (this.awakened || this.stormGauge < 100 || (!this.canAct() && !this.canComboCancel('awakening'))) return false;
    this.stormGauge = 0;
    this.awakened = true;
    if (this.hebi) {
      this.hebi.resetForm();
      this.insightRemaining = 0;
    }
    this.awakeningTimer = this.config.awakening.duration;
    this.rig.setAwakened(true);
    this.state = 'awakening';
    this.stateTimer = 0.85;
    this.invulnTimer = 1.0;
    this.guard = this.maxGuard;
    // Reset all skill cooldowns so the new Awakening kit is immediately ready!
    this.skillCooldowns = [0, 0, 0, 0];

    vfx.spawnShockwave(this.position, this.config.awakening.colorHex, 14, 0.8);
    vfx.spawnPowerCue('awakening_power', this.position, getRigPower(this.rig));
    vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 2, 0)), this.config.awakening.colorHex, 20);
    sound.awaken();
    sound.announce('awakening');
    cb.onShake(0.7);
    cb.onCinematic(this, 'awakening');
    return true;
  }

  private get ultimateSelection(): UltimateSelection {
    return this.config.splitStormUltimates && this.awakened ? 'maximum' : 'standard';
  }

  public canAffordUltimate(selection: UltimateSelection = this.ultimateSelection): boolean {
    if (this.config.formsPending || this.config.ultimatesPending || this.hp <= 0) return false;
    const split = this.config.splitStormUltimates;
    if (!split) return selection === 'standard' && (this.awakened || this.stormGauge >= 50);
    if (selection !== this.ultimateSelection) return false;
    const cost = selection === 'maximum' ? split.maximumCost : split.standardCost;
    return cost === 'awakening' ? this.awakened : this.stormGauge >= cost;
  }

  public ultimateStartupAgainst(opponent: Fighter, selection: UltimateSelection = this.ultimateSelection): number {
    const sequence = this.config.ultimateSequence;
    const split = this.config.splitStormUltimates;
    const high = split ? selection === 'maximum' : this.awakened;
    const startup = high ? sequence.awakenedStartup : sequence.baseStartup;
    if (split && !high) return startup;
    const committed = opponent.state === 'hitstun' || opponent.state === 'knockdown' || opponent.state === 'attack' ||
      opponent.state === 'skill' || opponent.state === 'grab' || opponent.state === 'ultimate';
    const remaining = committed ? Math.max(0, opponent.stateTimer) : 0;
    return remaining >= startup + 1 / 60 ? startup : Math.max(startup, remaining) + RAW_ULTIMATE_REACTION_TIME;
  }

  public activateUltimate(opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks,
    selection: UltimateSelection = this.ultimateSelection): boolean {
    if (this.gyro?.guiding || !this.canAffordUltimate(selection) || opponent.hp <= 0) return false;
    const split = this.config.splitStormUltimates;
    const isTrueUlt = split ? selection === 'maximum' : this.awakened;
    if (!this.canAct() && !this.canComboCancel('ultimate')) {
      const skill = this.activeSkills.find(definition => definition.id === this.activeSkillId);
      const canBuffer = (this.state === 'attack' && (this.currentAttackStep?.cancelWindow?.toUltimate ?? this.currentAttackStep?.cancelWindow?.toSkill)) ||
        (this.state === 'skill' && !this.committedSkill && !skill?.noUltimateCancel &&
          (skill?.recoveryCancel === undefined || skill.ultimateOnHit));
      return !!canBuffer && this.bufferComboCancel({ kind: 'ultimate', selection });
    }
    this.bufferedCancel = null;
    const gyroBarraging = this.gyro && !this.gyro.mounted;
    if (this.gyro) this.gyroUltimateName = this.activeUltimate.name;
    const sequence = this.config.ultimateSequence;
    const startup = this.ultimateStartupAgainst(opponent, selection);

    const cost = split && (isTrueUlt ? split.maximumCost : split.standardCost);
    if (typeof cost === 'number') {
      this.stormGauge -= cost;
    } else if (isTrueUlt) {
      if (this.gyro) this.stormGauge = 0;
      // CASH-OUT: encerra o Awakening imediatamente e aplica Exaustão pós-Ult
      this.awakened = false;
      this.awakeningTimer = 0;
      this.rig.setAwakened(false);
      if (this.hebi) {
        this.insightRemaining = 0;
        this.hebi.gliding = false;
      }
      this.stormExhaustionTimer = 4.5;
    } else {
      // Ult Base custa 50% da barra de Storm
      this.stormGauge = Math.max(0, this.stormGauge - 50);
    }

    this.baseUltimateTimeline = null;
    this.pendingUltIsTrue = isTrueUlt;
    this.pendingUltConfirmed = false;
    this.pendingMandaMark = undefined;
    this.kirinPrepared = false;
    this.pendingUltStartPos.copy(this.position);
    this.pendingUltTarget = opponent;
    if (split) this.m1ChainTarget = null;
    this.isBlocking = false;
    this.wantBlock = false;
    this.pendingUltTimer = startup;
    this.faceTarget(opponent);
    this.state = 'ultimate';
    this.activeSkillId = split ? isTrueUlt ? 'hebi_kirin' : 'hebi_manda'
      : !isTrueUlt && sequence.baseFollowup ? 'ultimate_combo' : 'ultimate';
    this.skillElapsed = 0;
    this.skillStartup = this.pendingUltTimer;
    this.stateTimer = this.pendingUltTimer + (isTrueUlt ? sequence.cinematicDuration * 0.25 : sequence.baseRecovery);
    this.invulnTimer = 0;
    this.zoneTimer = 0;
    this.manjiCounterTimer = 0;
    this.spiralLevel = 0;
    this.spiralTimer = 0;
    this.quakePressureTimer = 0;
    this.velocity.set(0, 0, 0);

    if (gyroBarraging) {
      this.gyroBarrage = { launched: 0, next: this.pendingUltTimer, goldenTarget: isTrueUlt ? opponent : undefined };
      this.stateTimer = this.pendingUltTimer + gyroTuning.barrageBalls * gyroTuning.barrageInterval + 0.42;
      this.pendingUltTimer = 0;
      this.pendingUltTarget = null;
    }
    sound.ultimateStart(this.config.id);
    cb.onShake(isTrueUlt ? 0.9 : sequence.baseFollowup ? 0.2 : 0.55);

    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const openingHitbox = isTrueUlt ? sequence.awakenedOpeningHitbox : sequence.baseOpeningHitbox;
    const telegraphColor = isTrueUlt ? this.config.awakening.colorHex : this.config.accentHex;
    switch (sequence.openingStyle) {
      case 'manda_eiso':
        if (!isTrueUlt) {
          const delta = opponent.position.clone().sub(this.position).setY(0)
            .clampLength(0, sequence.baseTargetRange ?? sequence.baseOpeningHitbox.radius);
          this.pendingMandaMark = delta.add(this.position).setY(0).clampLength(0, this.arenaRadius - 1.2);
          vfx.spawnHebiSmoke(this.position);
        }
        break;
      case 'domain_pulse':
        vfx.spawnShockwave(this.position, telegraphColor, openingHitbox.radius, startup);
        break;
      case 'sky_rend':
        break;
      case 'kokusen_combo':
        if (!isTrueUlt) {
          this.velocity.copy(forward).multiplyScalar(10);
        }
        break;
      case 'drill_dash':
        if (this.gyro && !this.gyro.mounted) break;
        this.velocity.copy(forward).multiplyScalar(this.gyro && !isTrueUlt ? 12 : 30);
        vfx.spawnAfterimage(this.position, this.yaw, telegraphColor);
        break;
    }
    // Telegraph espacial 3D honesto (chão + altura/volume real) para TODAS as Ultimates com abertura
    if (!gyroBarraging) {
      const baseOrigin = this.pendingMandaMark ?? this.position;
      const originY = baseOrigin.y + (openingHitbox.offsetY ?? 1.25 * this.combatScale);
      const origin = new THREE.Vector3(baseOrigin.x, originY, baseOrigin.z);
      if (openingHitbox.shape === 'sphere') {
        vfx.spawnUltimateTelegraph(origin, this.yaw, telegraphColor, 'sphere', openingHitbox.radius, openingHitbox.radius, startup);
      } else {
        vfx.spawnUltimateTelegraph(origin, this.yaw, telegraphColor, 'capsule', openingHitbox.range, openingHitbox.radius, startup);
      }
    }
    return true;
  }

  public resolveGyroLesson(result: 'hit' | 'blocked' | 'parried', cb: CombatCallbacks) {
    if (result === 'hit' && this.state === 'ultimate') {
      this.stateTimer = this.config.ultimateSequence.baseRecovery;
      cb.onToast('LIÇÃO 5 CONFIRMADA!', this.config.primaryColor);
      return;
    }
    if (this.state === 'ultimate' || result === 'parried') this.applyUltimateWhiffRecovery(false, cb, 'LIÇÃO 5 PUNIDA!');
  }

  private detonateUltimate(vfx: VfxManager, cb: CombatCallbacks, enemyAssist?: Fighter) {
    const target = this.pendingUltTarget;
    this.pendingUltTarget = null;
    this.pendingUltConfirmed = false;
    if (!target) return;

    if (!this.pendingUltIsTrue) return;
    const sequence = this.config.ultimateSequence;
    const ultDef = this.config.awakenedUltimate ?? this.config.ultimate;
    const hitPos = target.position.clone().add(new THREE.Vector3(0, 1.8, 0));
    const kirin = sequence.cinematicStyle === 'kirin';
    if (kirin && !target.resistsControl && !this.releaseConfirmedSkillTarget(target, true)) return;
    const preparedMult = this.towerFighterEffects?.preparedUltimateDamageMult ?? hebiUltTuning.kirin.preparedMult;
    const totalDamage = kirin && this.kirinPrepared ? Math.round(ultDef.damage * preparedMult) : ultDef.damage;

    sound.ultimateImpact(this.config.id);
    switch (sequence.cinematicStyle) {
      case 'kirin':
        vfx.spawnShockwave(target.position, ultDef.colorHex, ultDef.hitbox.radius, 0.51);
        vfx.spawnHitSparks(hitPos, 0xc9eeff, 30);
        vfx.spawnCraterDecal(target.position, 5.8, 3.2);
        this.hitUltimateAssist(enemyAssist, target.position, ultDef.hitbox.radius,
          Math.round(totalDamage * hebiUltTuning.kirin.secondaryMult), vfx, cb);
        break;
      case 'gojo_domain':
        vfx.spawnHollowPurpleExplosion(hitPos);
        break;
      case 'whitebeard_tsunami':
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnCataclysmPillars(target.position));
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnTwinTsunamis(target.position, this.arenaRadius));
        break;
      case 'simon_giga_drill':
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnShockwave(target.position, this.config.accentHex, 24, 1.1));
        vfx.spawnHitSparks(hitPos, this.config.accentHex, 34);
        break;
      case 'gyro_rotation':
        vfx.spawnShockwave(hitPos, this.config.awakening.colorHex, 12, 0.5);
        vfx.spawnHitSparks(hitPos, this.config.awakening.colorHex, 36);
        break;
      case 'sukuna_shrine':
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnCursedCuts(hitPos, this.yaw + 0.38, 9, 2));
        vfx.spawnShockwave(target.position, 0xff365a, 9, 0.48);
        vfx.spawnHitSparks(hitPos, 0xffabb6, 18);
        break;
    }
    cb.onImpactFrame(0.08);
    cb.onFovKick(16);
    cb.onShake(1.4);
    cb.onHitstop(kirin ? hebiUltTuning.kirin.hitstop : 0.14);
    const pushDir = target.position.clone().sub(this.position);
    if (pushDir.lengthSq() < 0.001) pushDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    pushDir.normalize();
    pushDir.y = sequence.cinematicVerticalKnockback;
    const result = target.receiveHit(
      this,
      kirin ? totalDamage - sequence.awakenedOpeningDamage : ultDef.damage,
      pushDir.multiplyScalar(sequence.cinematicKnockback),
      true,
      vfx,
      cb,
      false,
      { hitstun: sequence.cinematicHitstun, ultimateHit: true,
        groundEnder: kirin, hitstop: kirin ? hebiUltTuning.kirin.hitstop : undefined }
    );
    if (result === 'hit' && this.gyro) target.applyGyroAging();
    if (result === 'hit' && kirin) {
      target.groundSlamPending = !target.resistsControl;
      target.airSuspendTimer = 0;
      this.stateTimer = hebiUltTuning.kirin.riseLock;
    }
  }

  private hitUltimateAssist(assist: Fighter | undefined, center: THREE.Vector3, radius: number, damage: number,
    vfx: VfxManager, cb: CombatCallbacks) {
    if (!assist?.canInterruptAssist || !sphereHitboxIntersectsFighter(center, radius, assist.position, assist.hurtboxScale)) return;
    if (assist.interruptAssist(vfx, cb)) assist.receiveHit(this, damage, new THREE.Vector3(), true, vfx, cb,
      false, { environmental: true, detached: true, ultimateHit: true, hitstun: 0.25 });
  }

  private resolveUltimateOpening(vfx: VfxManager, cb: CombatCallbacks, enemyAssist?: Fighter) {
    const target = this.pendingUltTarget;
    if (!target) return;
    const sequence = this.config.ultimateSequence;
    const isTrueUlt = this.pendingUltIsTrue;
    const hebi = sequence.openingStyle === 'manda_eiso';
    const mark = this.pendingMandaMark;
    this.pendingMandaMark = undefined;
    if (hebi && !isTrueUlt && mark) {
      vfx.spawnMandaEmerge(mark, this.yaw, hebiUltTuning.manda.radius);
      vfx.spawnShockwave(mark, 0xbb8bf0, hebiUltTuning.manda.radius, 0.37);
      vfx.spawnHebiSmoke(mark);
      this.hitUltimateAssist(enemyAssist, mark, hebiUltTuning.manda.radius, sequence.baseOpeningDamage, vfx, cb);
    } else if (hebi && isTrueUlt) {
      const start = this.position.clone().add(new THREE.Vector3(0, 1.47, 0));
      if (sequence.awakenedOpeningHitbox.shape === 'capsule') {
        vfx.spawnHebiEiso(start, this.yaw, sequence.awakenedOpeningHitbox.range);
      }
    } else if (sequence.openingStyle === 'sky_rend') {
      const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      const reach = (isTrueUlt ? sequence.awakenedOpeningHitbox : sequence.baseOpeningHitbox);
      const midDist = reach.shape === 'capsule' ? reach.range * 0.45 : 3;
      const swingPos = this.position.clone().add(new THREE.Vector3(0, 2, 0)).addScaledVector(forward, midDist);
      vfx.spawnSlashArc(swingPos, this.yaw, isTrueUlt ? this.config.awakening.colorHex : this.config.accentHex, 5.5);
      vfx.withPower(getRigPower(this.rig), () => vfx.spawnQuakeCrack(swingPos, 4.2));
    } else if (sequence.openingStyle === 'domain_pulse' && !isTrueUlt) {
      vfx.spawnShockwave(this.position, this.config.accentHex, sequence.baseOpeningHitbox.radius, 0.45);
    }
    if (this.gyro && !isTrueUlt && this.gyroUltimateName === 'Lição 5') {
      this.gyro.lesson(sequence.baseOpeningDamage, vfx, false);
      this.pendingUltTarget = null;
      this.velocity.set(0, 0, 0);
      this.stateTimer = sequence.baseWhiffRecovery + gyroTuning.lessonRange / gyroTuning.lessonSpeed;
      return;
    }
    if (this.gyro && isTrueUlt) {
      const origin = this.position.clone().add(new THREE.Vector3(0, 1.5, 0));
      vfx.spawnGyroSpinStrike(origin, this.yaw, this.config.awakening.colorHex, 2.6);
      sound.swing(true, true);
    }
    const openingHitbox = isTrueUlt
      ? sequence.awakenedOpeningHitbox
      : sequence.baseOpeningHitbox;
    const isDashOpening =
      sequence.openingStyle === 'drill_dash';
    const intersects =
      hitboxIntersectsFighter(
        openingHitbox,
        mark ?? this.position,
        this.yaw,
        this.combatScale,
        target.position,
        target.hurtboxScale
      ) ||
      (isDashOpening &&
        segmentHitboxIntersectsFighter(
          this.pendingUltStartPos.clone().add(new THREE.Vector3(0, 1.25, 0)),
          this.position.clone().add(new THREE.Vector3(0, 1.25, 0)),
          openingHitbox.shape === 'capsule' ? openingHitbox.radius : openingHitbox.radius,
          target.position,
          target.hurtboxScale
        ));

    if (!intersects) {
      this.applyUltimateWhiffRecovery(isTrueUlt, cb, 'ULTIMATE ERROU!');
      return;
    }

    const direction = target.position.clone().sub(this.position);
    if (direction.lengthSq() < 0.001) direction.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    direction.normalize();
    direction.y = !isTrueUlt ? sequence.baseOpeningVerticalKnockback ?? sequence.openingVerticalKnockback
      : sequence.openingVerticalKnockback;
    const result = target.receiveHit(
      this,
      isTrueUlt ? sequence.awakenedOpeningDamage : sequence.baseOpeningDamage,
      direction.clone().multiplyScalar(
        isTrueUlt ? sequence.awakenedOpeningKnockback : sequence.baseOpeningKnockback
      ),
      true,
      vfx,
      cb,
      false,
      {
        guardDamage: mark ? hebiUltTuning.manda.guardDamage : sequence.guardDamage,
        ultimateHit: true,
        hitstun: isTrueUlt ? sequence.awakenedOpeningHitstun : sequence.baseHitstun,
        hitstop: mark ? hebiUltTuning.manda.hitstop : undefined,
      }
    );

    if (result !== 'hit') {
      this.applyUltimateWhiffRecovery(
        isTrueUlt,
        cb,
        result === 'blocked' ? 'ULTIMATE BLOQUEADA! RECOVERY!' : 'ULTIMATE PUNIDA!'
      );
      return;
    }

    this.pendingUltTimer = 0;
    if (!isTrueUlt) {
      if (sequence.baseFollowup) {
        this.baseUltimateTimeline = new AttackTimeline(sequence.baseFollowup.hits, 0, sequence.baseFollowup.duration);
        this.stateTimer = sequence.baseFollowup.duration;
        if (sequence.openingStyle === 'drill_dash') this.playDrillUltimateImpact(target, vfx, cb, false);
        else this.playKokusenImpact(target, vfx, cb, false);
        return;
      }
      this.pendingUltTarget = null;
      this.stateTimer = sequence.baseRecovery;
      if (mark && !target.resistsControl) target.airSuspendTimer = 0.17;
      sound.ultimateImpact(this.config.id);
      cb.onImpactFrame(0.05);
      cb.onFovKick(11);
      cb.onShake(0.95);
      cb.onHitstop(0.1);
      cb.onToast('ULTIMATE CONFIRMADA!', this.config.primaryColor);
      return;
    }

    if (hebi) {
      if (target.hp <= 0 || this.state !== 'ultimate') {
        this.pendingUltTarget = null;
        return;
      }
      if (!target.resistsControl && !this.pinConfirmedSkillTarget(target)) {
        this.applyUltimateWhiffRecovery(true, cb, 'CHIDORI EISŌ INTERROMPIDO!');
        return;
      }
      this.kirinPrepared = this.atmosphericPreparation > 0;
      this.atmosphericPreparation = 0;
      if (target.resistsControl) {
        this.pendingUltTimer = hebiUltTuning.kirin.resistantDelay;
        this.pendingUltConfirmed = true;
        this.stateTimer = this.pendingUltTimer;
        vfx.spawnKirinStorm(this.position, target.position, this.pendingUltTimer, this.kirinPrepared);
        return;
      }
    }
    this.pendingUltTimer = sequence.cinematicDuration * 0.25;
    this.pendingUltConfirmed = true;
    this.stateTimer = this.pendingUltTimer;
    this.playUltimateCinematicOpening(target, vfx, cb);
  }

  private playKokusenImpact(target: Fighter, vfx: VfxManager, cb: CombatCallbacks, final: boolean) {
    vfx.spawnBlackFlashRays(target.position.clone().add(new THREE.Vector3(0, 1.45 * target.combatScale, 0)), final ? 1.1 : 0.52);
    sound.blackFlash();
    cb.onImpactFrame(final ? 0.075 : 0.035);
    cb.onShake(final ? 0.85 : 0.3);
    cb.onHitstop(final ? 0.1 : 0.045);
  }

  private playDrillUltimateImpact(target: Fighter, vfx: VfxManager, cb: CombatCallbacks, final: boolean) {
    const center = target.position.clone().add(new THREE.Vector3(0, 1.4 * target.combatScale, 0));
    vfx.spawnHitSparks(center, final ? 0x6ee7b7 : 0x10b981, final ? 24 : 12);
    vfx.spawnShockwave(center, final ? 0x34d399 : 0x10b981, final ? 8.5 : 4.2, final ? 0.42 : 0.24);
    sound.drill();
    if (final) sound.ultimateImpact(this.config.id);
    cb.onImpactFrame(final ? 0.065 : 0.02);
    cb.onFovKick(final ? 11 : 4);
    cb.onShake(final ? 0.88 : 0.32);
    cb.onHitstop(final ? 0.105 : 0.038);
  }

  private advanceBaseUltimate(vfx: VfxManager, cb: CombatCallbacks) {
    const timeline = this.baseUltimateTimeline;
    const target = this.pendingUltTarget;
    const sequence = this.config.ultimateSequence;
    const followup = sequence.baseFollowup;
    if (!timeline || !target || !followup) return;
    const stop = () => {
      this.baseUltimateTimeline = null;
      this.pendingUltTarget = null;
    };
    if (this.state !== 'ultimate' || this.hp <= 0 || target.hp <= 0) {
      stop();
      return;
    }
    timeline.advance(this.skillElapsed - this.skillStartup, (event) => {
      const followupHitbox = sequence.baseOpeningHitbox.shape === 'capsule'
        ? { ...sequence.baseOpeningHitbox, range: Math.max(sequence.baseOpeningHitbox.range, 4.2), radius: Math.max(sequence.baseOpeningHitbox.radius, 1.0) }
        : sequence.baseOpeningHitbox;
      if (!hitboxIntersectsFighter(followupHitbox, this.position, this.yaw, this.combatScale,
        target.position, target.hurtboxScale)) {
        stop();
        return true;
      }
      const impulse = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw))
        .multiplyScalar(event.dominant ? followup.knockback : 0);
      const damage = impactPortion(this.config.ultimate.damage - sequence.baseOpeningDamage, event);
      const result = target.receiveHit(this, damage, impulse, true, vfx, cb, false,
        { hitstun: followup.hitstun, ultimateHit: true, feelScale: event.dominant ? 1 : 0.4 });
      if (result === 'hit') {
        if (sequence.openingStyle === 'drill_dash') {
          this.playDrillUltimateImpact(target, vfx, cb, event.dominant);
          if (event.dominant) this.addSpiralPower(1, cb);
        } else {
          this.playKokusenImpact(target, vfx, cb, event.dominant);
          if (event.dominant) this.enterZone(7.0, cb);
        }
      }
      if (result !== 'hit' || event.dominant) stop();
      return true;
    }, () => this.baseUltimateTimeline === timeline && this.state === 'ultimate' && target.hp > 0);
  }

  private applyUltimateWhiffRecovery(isTrueUlt: boolean, cb: CombatCallbacks, message: string) {
    const sequence = this.config.ultimateSequence;
    this.pendingUltTarget = null;
    this.pendingUltTimer = 0;
    this.pendingUltConfirmed = false;
    this.state = 'hitstun';
    this.stateTimer = isTrueUlt ? sequence.awakenedWhiffRecovery : sequence.baseWhiffRecovery;
    this.velocity.set(0, 0, 0);
    this.attackConnected = false;
    cb.onShake(0.3);
    cb.onToast(message, '#f87171');
  }

  private playUltimateCinematicOpening(target: Fighter, vfx: VfxManager, cb: CombatCallbacks) {
    const sequence = this.config.ultimateSequence;
    switch (sequence.cinematicStyle) {
      case 'kirin':
        vfx.spawnKirinStorm(this.position, target.position, sequence.cinematicDuration * 0.25, this.kirinPrepared);
        break;
      case 'gojo_domain':
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnUnlimitedVoid(this.position, 4.5));
        break;
      case 'whitebeard_tsunami':
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnQuakeCrack(this.position.clone().add(new THREE.Vector3(0, 3, 0)), 6));
        vfx.spawnShockwave(this.position, this.config.accentHex, 16, 0.9);
        break;
      case 'simon_giga_drill': {
        this.velocity.y = 14;
        this.onGround = false;
        const topPos = this.position.clone().add(new THREE.Vector3(0, 10, 0));
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnGigaDrill(topPos, target.position.clone().add(new THREE.Vector3(0, 1.5, 0))));
        break;
      }
      case 'gyro_rotation': {
        const center = target.position.clone().add(new THREE.Vector3(0, 1.3, 0));
        vfx.spawnShockwave(center, this.config.awakening.colorHex, 7, 0.55);
        vfx.spawnHitSparks(center, this.config.awakening.colorHex, 24);
        vfx.spawnRotationOrbit(center, sequence.cinematicDuration * 0.25);
        vfx.spawnPowerCue('rotation_orbit', center, getRigPower(this.rig));
        break;
      }
      case 'sukuna_shrine': {
        const shrine = this.position.clone();
        shrine.x -= Math.sin(this.yaw) * 4.6;
        shrine.z -= Math.cos(this.yaw) * 4.6;
        const floorDistance = Math.hypot(shrine.x, shrine.z);
        const maxDistance = this.arenaRadius - 3.9;
        if (floorDistance > maxDistance) shrine.multiplyScalar(maxDistance / floorDistance);
        shrine.y = 0;
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnMalevolentShrine(shrine, this.yaw, sequence.cinematicDuration * 0.25 + 0.4));
        vfx.spawnShockwave(shrine, 0xbc183c, 9, 0.36);
        const cutCenter = target.position.clone().add(new THREE.Vector3(0, 1.35, 0));
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnCursedCuts(cutCenter, this.yaw - 0.24, 5.8, 2));
        break;
      }
    }
    cb.onCinematic(this, 'ultimate', sequence.cinematicDuration);
    cb.onImpactFrame(0.08);
    cb.onFovKick(16);
    cb.onShake(1.1);
  }

  private gainCombatStorm(amount: number) {
    const multiplier = this.awakened ? 1 : this.towerFighterEffects?.awakeningStormGainMult ?? 1;
    this.stormGauge = Math.min(100, this.stormGauge + amount * multiplier);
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
      damageMultiplier?: number;
      environmental?: boolean;
      detached?: boolean;
      preserveGroundKnockdown?: boolean;
      forceRecovery?: boolean;
      impactBudget?: { damage: number; share: number; heavy: boolean; chip: number; priorContacts?: number; dominant?: boolean };
      feelScale?: number;
      hitstop?: number;
      impactSparks?: number;
      contactPoint?: THREE.Vector3;
      groundEnder?: boolean;
      approachContact?: boolean;
      groundStringBlock?: 'continue' | 'end';
      throwRelease?: boolean;
      missionCast?: MissionCast;
      labTiming?: Pick<LabContact, 'startup' | 'active' | 'step' | 'actionElapsed'>;
      ultimateHit?: boolean;
    }
  ): 'hit' | 'blocked' | 'parried' | 'ignored' {
    if ((this.config.splitStormUltimates && this.pendingUltConfirmed && this.state === 'ultimate') ||
      (this.state === 'captured' && this.grabPartner?.config.splitStormUltimates && this.grabPartner.pendingUltConfirmed)) {
      return 'ignored';
    }
    if (this.invulnTimer > 0 && !unblockable) {
      if (cb.onLabContact && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('hitDebug')) {
        console.debug('[Combat Lab] impacto rejeitado: invulnerabilidade', {
          attacker: attacker.state, defender: this.state, attack: attacker.activeSkillId || 'M1-' + attacker.comboStep,
          contact: 'geometria resolvida pelo chamador', hurtbox: createHurtbox(this.position, this.hurtboxScale),
          invulnerability: this.invulnTimer, recovery: this.stateTimer, blockstun: this.blockstunTimer,
        });
      }
      return 'ignored';
    }
    if (this.hp <= 0) return 'ignored';
    // Postura de Counter real do Chute Manji: desvia de 1 ataque físico/dash e devolve lançamento aéreo imediato!
    if (
      this.manjiCounterTimer > 0 &&
      !unblockable &&
      !hitProperties?.environmental &&
      !hitProperties?.detached &&
      attacker.state !== 'ultimate'
    ) {
      this.manjiCounterTimer = 0;
      this.pendingSkillCast = null;
      this.pendingSkillContacts = null;
      this.skillElapsed = this.skillStartup;
      this.faceTarget(attacker);
      const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      const counterDmg = Math.round(98 * this.damageMult);
      const impulse = forward.clone().multiplyScalar(8).setY(14.5);
      vfx.spawnShockwave(this.position.clone().add(new THREE.Vector3(0, 1.25, 0)), 0xf43f5e, 3.1, 0.28);
      vfx.spawnSlashArc(this.position.clone().add(new THREE.Vector3(0, 1.35, 0)).addScaledVector(forward, 1.0), this.yaw, 0xf43f5e, 1.8, 0.3);
      vfx.spawnHitSparks(attacker.position.clone().add(new THREE.Vector3(0, 1.35, 0)), 0xf43f5e, 16);
      sound.launch();
      cb.onHitstop(0.085);
      cb.onFovKick(9);
      cb.onShake(0.45);
      cb.onToast('CONTRA-ATAQUE MANJI!', '#f43f5e');
      attacker.receiveHit(this, counterDmg, impulse, false, vfx, cb, false, { hitstun: 0.72, feelScale: 1 });
      this.stateTimer = Math.min(this.stateTimer, 0.16);
      return 'ignored';
    }
    // Dash ofensivo não pode ser interrompido por M1 comum; contramedidas são Bloqueio, Parry, Agarrão ou Skill/Ultimate.
    if (
      this.state === 'dash' &&
      this.dashContactPending &&
      !unblockable &&
      !hitProperties?.environmental &&
      !hitProperties?.detached &&
      attacker.state === 'attack'
    ) {
      return 'ignored';
    }
    if (this.finisherWakeupGrace > 0 && !this.isBlocking && hitProperties?.approachContact) return 'ignored';
    this.releaseGrabPair();
    this.cancelAcademyWeightLift();
    const budget = hitProperties?.impactBudget;
    const punishesAttacker = !hitProperties?.environmental && !hitProperties?.detached;
    const confirmedWhiff = this.state === 'attack' && this.attackHitDone &&
      this.attackTimeline?.finished && !this.attackConnected && !this.attackTimeline.blocked && this.actionRecovery > 0;

    const contactPoint = hitProperties?.contactPoint ?? this.position.clone().add(new THREE.Vector3(0, 1.55 * this.combatScale, 0));
    if (!hitProperties?.contactPoint && !hitProperties?.environmental) {
      const toAttacker = attacker.position.clone().sub(this.position);
      const dist = toAttacker.length();
      if (dist > 0.05) {
        contactPoint.addScaledVector(toAttacker.divideScalar(dist), Math.min(0.85, dist * 0.32));
      }
    }

    // Check Perfect Parry (blocking within 0.15s / 9 frames of impact — skill-based!)
    if (this.isBlocking && !unblockable) {
      if (this.isParryWindowActive()) {
        this.parryCooldown = 0;
    this.pushblockCooldown = 0; // Rewarding skill: successful parry allows chaining into next parry!
        if (this.earnsStorm) {
          this.gainCombatStorm(18);
        }
        this.guard = Math.min(this.maxGuard, this.guard + 25);
        this.invulnTimer = 0.35;
        if (punishesAttacker) {
          attacker.state = 'hitstun';
          attacker.stateTimer = 0.72;
          attacker.velocity.set(0, 0, 0);
          attacker.attackConnected = false;
          attacker.comboStep = 0;
          attacker.comboResetTimer = 0;
        }

        vfx.spawnShockwave(contactPoint, 0xfacc15, 8.5, 0.42);
        vfx.spawnContactSparks(contactPoint, 0xfacc15, 22, 'parry');
        cb.onFovKick(11);
        cb.onHitstop(0.11);
        cb.onShake(0.35);
        cb.onToast('PARRY PERFEITO!', '#facc15');
        if (!hitProperties?.environmental) this.grantCombatInsight(vfx, cb);
        cb.onHit(attacker, this, 0, false, true, true, !!hitProperties?.environmental);
        return 'parried';
      }

      // Standard Hold Block (uses attacker's Frame Data guard pressure!)
      const attFd = attacker.config.frameData;
      this.blockstunTimer = Math.max(this.blockstunTimer, 0.16);
      const baseGuardDamage =
        hitProperties?.guardDamage ??
        (rawDamage >= 240 ? 55 : isHeavy ? attFd.guardDamageHeavy : attFd.guardDamageLight);
      const spiralGuardMult = attacker.spiralLevel > 0 ? 1 + attacker.spiralLevel * 0.05 : 1;
      const quakeGuardMult = attacker.quakePressureTimer > 0 ? 1.25 : 1;
      const guardDamage = Math.round(baseGuardDamage * spiralGuardMult * quakeGuardMult);
      const guardBefore = this.guard;
      this.guard -= guardDamage;
      const defenseMult = this.config.damageTakenMult ?? 1;
      const rawChip = budget?.chip ?? Math.round(rawDamage * (rawDamage >= 240 ? 0.1 : 0.12));
      const chip = Math.round(rawChip * defenseMult);
      this.hp = Math.max(0, this.hp - chip);
      if (this.hp === 0) this.insightRemaining = 0;
      this.velocity.addScaledVector(impulse, 0.22);
      if (punishesAttacker && attacker.state === 'attack') attacker.attackConnected = false;
      if (this.guard <= 0) {
        this.guard = 0;
        this.isBlocking = false;
        this.wantBlock = false;
        this.state = 'hitstun';
        this.stateTimer = 1.15;
        if (punishesAttacker && attacker.state === 'attack') {
          attacker.comboStep = 0;
          attacker.comboResetTimer = 0;
        }
        this.playImpactReaction('guardBreak');
        vfx.spawnShockwave(contactPoint, 0xef4444, 7.5, 0.42);
        cb.onFovKick(11);
        cb.onHitstop(0.13);
        cb.onToast('GUARDA QUEBRADA!', '#ef4444');
        cb.onShake(0.58);
        attacker.addSpiralPower(1, cb);
        attacker.activateQuakePressure(6.0, cb);
      } else {
        this.playImpactReaction('block');
        cb.onHitstop(isHeavy ? 0.075 : 0.045);
        cb.onShake(isHeavy ? 0.24 : 0.12);
        if (punishesAttacker && attacker.state === 'attack' && hitProperties?.groundStringBlock !== 'continue') {
          this.counterWindowTimer = 0.35;
          const pushback = attacker.position.clone().sub(this.position).setY(0);
          if (pushback.lengthSq() < 0.01) pushback.set(0, 0, 1);
          pushback.normalize();
          const blockedEnder = hitProperties?.groundStringBlock === 'end';
          const blockPushback = blockedEnder ? 2 : hitProperties?.blockPushback ?? 8;
          attacker.velocity.x = pushback.x * blockPushback;
          attacker.velocity.z = pushback.z * blockPushback;
          attacker.state = 'hitstun';
          attacker.stateTimer = Math.max(hitProperties?.blockRecovery ?? 0.32, blockedEnder ? 0.56 : 0);
          attacker.comboStep = 0;
          attacker.comboResetTimer = 0;
          attacker.attackHitDone = true;
        }
      }
      const guardBroke = this.guard <= 0;
      vfx.spawnContactSparks(contactPoint, guardBroke ? 0xef4444 : 0x7dd3fc, isHeavy ? 14 : 9,
        guardBroke ? 'guardBreak' : 'guard', isHeavy);
      if (!hitProperties?.environmental) cb.onLabContact?.(attacker, this, {
        result: 'block', damage: chip, guardDamage: guardBefore - Math.max(0, this.guard), ...hitProperties?.labTiming,
      });
      cb.onHit(attacker, this, chip, false, true, false, !!hitProperties?.environmental);
      return 'blocked';
    }

    const defenseMult = this.config.damageTakenMult ?? 1;
    const armoredDamage = Math.round(rawDamage * defenseMult);
    if (this.projectileGuardActive && !unblockable && this.hp > armoredDamage) {
      this.hp -= armoredDamage;
      vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.65, 0)), 0xa7f3d0, 7);
      cb.onHit(attacker, this, armoredDamage, isHeavy, false, false, !!hitProperties?.environmental, false, hitProperties?.missionCast);
      return 'hit';
    }

    this.bufferedGrabTimer = 0;
    if (this.state === 'ultimate' && this.pendingUltTarget && !this.pendingUltConfirmed) {
      this.pendingUltTarget = null;
      this.pendingUltTimer = 0;
      this.pendingMandaMark = undefined;
    }

    // Direct Hit with Sparking! Zero Combo Damage Scaling & Anti-Infinite Protection!
    if (this.state !== 'hitstun' && this.state !== 'knockdown') this.comboLockElapsed = 0;
    if (!hitProperties?.throwRelease) {
      this.hitsTakenInCombo++;
      this.comboRecoveryResetTimer = 1.6;
    }

    const isUltHit = hitProperties?.ultimateHit === true;
    const scalingDepth = this.hitsTakenInCombo -
      (budget?.priorContacts ?? 0) * (1 - M1_EXTRA_CONTACT_SCALING_WEIGHT);
    const rawScale = 1 - Math.max(0, scalingDepth - 4) * 0.12;
    const scaleMult = hitProperties?.throwRelease ? 1 : isUltHit
      ? Math.max(ULTIMATE_SCALING_FLOOR, rawScale)
      : Math.max(0.35, rawScale);
    const nominalDamage = Math.max(
      budget ? 0 : 8,
      (budget ? Math.floor : Math.round)(rawDamage * scaleMult * (hitProperties?.damageMultiplier ?? 1))
    );
    const mitigatedDamage = Math.max(budget ? 0 : 1, Math.round(nominalDamage * defenseMult));
    const channel = this.rebirthChannel ? this.activeSkillCast?.definition.regeneration : undefined;
    const finalDamage = channel ? Math.round(mitigatedDamage * (1 - channel.damageReduction)) : mitigatedDamage;
    if (confirmedWhiff && attacker.awakened && attacker.hebi && punishesAttacker &&
      ((attacker.state === 'attack' && !attacker.predictiveM1) ||
        (attacker.state === 'skill' && !attacker.activeSkillCast?.insightEnhanced)) && !hitProperties?.ultimateHit) {
      attacker.grantCombatInsight(vfx, cb);
    }

    if (attacker.state === 'skill') {
      attacker.globalSkillLock = Math.min(attacker.globalSkillLock, COMBO_TUNING.globalSkillLockConfirmed);
      attacker.activateQuakePressure(6.0, cb);
    }
    if (attacker.config.id === 'simon' && attacker.state === 'attack' && attacker.comboStep === 4) {
      attacker.addSpiralPower(1, cb);
    }
    if (attacker.config.id === 'whitebeard' && attacker.state === 'attack' && attacker.comboStep === 4) {
      attacker.activateQuakePressure(6.0, cb);
    }
    this.hp = Math.max(0, this.hp - finalDamage);
    if (this.hp === 0) this.insightRemaining = 0;
    this.groundSlamPending = false;
    this.isBlocking = false;
    this.counterWindowTimer = 0;
    this.attackConnected = false;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.currentAttackStep = null;

    const triggeredRecovery = hitProperties?.forceRecovery ||
      (!isUltHit && !hitProperties?.throwRelease &&
        (this.hitsTakenInCombo >= COMBO_RECOVERY_HIT_LIMIT || this.comboLockElapsed + 1e-8 >= COMBO_RECOVERY_TIME_LIMIT));
    const maintainChannel = channel && this.hp > 0 && !isHeavy && !unblockable &&
      !hitProperties?.throwRelease && !triggeredRecovery;
    if (!maintainChannel) {
      this.pendingSkillCast = null;
      this.pendingSkillContacts = null;
    }
    if (triggeredRecovery) {
      this.hitsTakenInCombo = 0;
      this.comboRecoveryResetTimer = 0;
      this.comboLockElapsed = 0;
      this.invulnTimer = 0.9;
      this.groundBouncePending = false;
      const away = this.position.clone().sub(attacker.position).setY(0);
      if (away.lengthSq() < 0.01) away.set(0, 0, 1);
      away.normalize();
      const escapeSpeed = hitProperties?.groundEnder ? 5 : 34;
      this.velocity.set(away.x * escapeSpeed, hitProperties?.groundEnder ? impulse.y : 10.5, away.z * escapeSpeed);
      this.onGround = false;
      this.state = 'knockdown';
      this.stateTimer = 0.58;
      vfx.spawnShockwave(this.position, 0xe0f2fe, 9, 0.45);
      cb.onHitstop(0.1);
      cb.onShake(0.65);
      cb.onToast('RECUPERAÇÃO!', '#e0f2fe');
    } else if (!maintainChannel && !(hitProperties?.preserveGroundKnockdown && this.onGround && this.state === 'knockdown')) {
      this.velocity.copy(impulse);
      if (this.resistsControl) {
        this.velocity.multiplyScalar(BOSS_CONTROL_KNOCKBACK_MULT).setY(Math.min(0, this.velocity.y));
        this.airSuspendTimer = 0;
      }
      if (this.velocity.y > 2) this.onGround = false;
      this.state = isHeavy && !this.resistsControl ? 'knockdown' : 'hitstun';
      this.stateTimer =
        hitProperties?.hitstun ??
        (isHeavy ? 0.72 : attacker.config.frameData.hitstunLight);
      if (this.resistsControl) this.stateTimer = Math.min(BOSS_CONTROL_MAX_HITSTUN, this.stateTimer);
    }

    const releasePose = hitProperties?.throwRelease ? attacker.config.grab?.defender : undefined;
    this.playImpactReaction('hit', this.yaw, releasePose);

    // Cadência ABA / Hinokami 2: atacante ganha ~2x mais que o defensor; Ultimates não geram barra
    // Ganho proporcional ao dano (48 DMG = 1.0x): equilibra personagens lentos/pesados (Barba Branca) com combos rápidos
    if (hitProperties?.throwRelease) {
      this.invulnTimer = Math.max(this.invulnTimer, 0.68);
      this.grabLandingFx = true;
    }
    if (!isUltHit && !hitProperties?.throwRelease && (budget?.damage ?? rawDamage) > 0) {
      const dmgFactor = Math.max(0.4, Math.min(2.2, (budget?.damage ?? rawDamage) / 48));
      const comboScale = this.hitsTakenInCombo > 4 ? 0.45 : 1.0;
      const meterMult = dmgFactor * comboScale * (budget?.share ?? 1);
      const heavyMeter = budget?.heavy ?? isHeavy;

      if (!hitProperties?.environmental && attacker.earnsStorm) {
        attacker.gainCombatStorm((heavyMeter ? 4.0 : 2.2) * meterMult);
      }
      if (this.earnsStorm) {
        const comebackMult = this.hp < this.maxHp * 0.4 ? 1.25 : 1.0;
        this.gainCombatStorm((heavyMeter ? 2.8 : 1.7) * meterMult * comebackMult);
      }
    }

    const isHeavyBrawlerHit = !hitProperties?.environmental && !!attacker.config.frameData.heavyBrawler;
    const feelScale = hitProperties?.feelScale ?? 1;
    const subHitScale = budget?.dominant === false ? 0.5 : 1;
    const m1StepIdx = attacker.state === 'attack' && attacker.comboStep >= 1 && attacker.comboStep <= 4
      ? attacker.comboStep - 1
      : -1;
    if (m1StepIdx >= 0) {
      const tunedHitstop = Math.max(hitProperties?.hitstop ?? 0, M1_FEEL_TUNING.hitstopByStep[m1StepIdx] * feelScale * subHitScale);
      const tunedShake = Math.max(M1_FEEL_TUNING.shakeByStep[m1StepIdx] * feelScale * subHitScale, isHeavyBrawlerHit ? 0.32 * feelScale : 0);
      cb.onHitstop(tunedHitstop);
      cb.onShake(tunedShake);
      cb.onFovKick(M1_FEEL_TUNING.fovKickByStep[m1StepIdx] * feelScale * subHitScale);
      if (isHeavy || isHeavyBrawlerHit) {
        vfx.spawnShockwave(contactPoint, attacker.config.secondaryHex, isHeavyBrawlerHit ? 6.4 : 5.0, 0.36);
      }
    } else if (isHeavy) {
      vfx.spawnShockwave(contactPoint, attacker.config.secondaryHex, isHeavyBrawlerHit ? 7.5 : 5.2, 0.42);
      cb.onShake(isHeavyBrawlerHit ? 0.62 : 0.42);
      cb.onHitstop(hitProperties?.hitstop ?? (isHeavyBrawlerHit ? 0.11 : 0.095));
      cb.onFovKick(4.5);
    } else if (isHeavyBrawlerHit) {
      vfx.spawnShockwave(contactPoint, 0xbae6fd, 4.4, 0.3);
      cb.onShake(0.32 * feelScale);
      cb.onHitstop(hitProperties?.hitstop ?? 0.075 * feelScale);
    } else {
      cb.onShake(0.16 * feelScale);
      cb.onHitstop(hitProperties?.hitstop ?? 0.055 * feelScale);
    }
    const throwMaterial = hitProperties?.throwRelease ? attacker.config.grab?.presentation.contact.material : undefined;
    const impactMaterial: ImpactMaterial = throwMaterial ?? (attacker.config.id === 'simon'
      ? 'drill'
      : attacker.config.id === 'gyro'
        ? 'spin'
        : attacker.config.id === 'sasuke'
          ? (attacker.state === 'skill' || attacker.state === 'ultimate' ? 'elemental' : 'slash')
          : attacker.config.id === 'whitebeard'
            ? (attacker.state === 'attack' && attacker.comboStep <= 2 ? 'slash' : 'blunt')
            : attacker.config.id === 'gojo'
              ? (attacker.state === 'skill' || attacker.state === 'ultimate' || attacker.awakened ? 'elemental' : 'blunt')
              : attacker.config.id === 'itadori' && attacker.awakened
                ? 'slash'
                : 'blunt');
    if (attacker.config.id === 'itadori' && attacker.m1Awakened && attacker.state === 'attack') {
      vfx.spawnCursedCuts(contactPoint, attacker.yaw, isHeavy ? 3.2 : 2.1, isHeavy ? 1 : 0);
    }
    const heavyContact = isHeavy || isHeavyBrawlerHit;
    vfx.spawnContactSparks(contactPoint, attacker.config.accentHex,
      hitProperties?.impactSparks ?? (heavyContact ? 16 : 11), impactMaterial, heavyContact,
      hitProperties?.environmental ? undefined : M1_FEEL_TUNING.impactStarDuration, m1StepIdx + 1);
    if (!hitProperties?.environmental) cb.onLabContact?.(attacker, this, {
      result: 'hit', damage: finalDamage, scaling: scaleMult, ...hitProperties?.labTiming,
    });
    cb.onHit(attacker, this, finalDamage, isHeavy, false, false, !!hitProperties?.environmental, hitProperties?.throwRelease, hitProperties?.missionCast);
    return 'hit';
  }

  public get canUseAssistBreaker(): boolean {
    return this.hp > 0 && this.state === 'hitstun' && this.hitsTakenInCombo >= 2 && this.invulnTimer <= 0;
  }

  public escapeWithAssist() {
    this.state = this.onGround ? 'idle' : 'jump';
    this.stateTimer = 0;
    this.velocity.set(0, 0, 0);
    this.hitsTakenInCombo = 0;
    this.comboRecoveryResetTimer = 0;
    this.m1ChainTarget = null;
    this.airSuspendTimer = 0;
    this.launchCeilingTimer = 0;
    this.groundSlamPending = false;
    this.groundBouncePending = false;
    this.invulnTimer = 0.45;
    this.wantBlock = false;
  }

  public receiveAssistBreaker(source: Fighter) {
    this.cancelAcademyWeightLift();
    this.attackConnected = false;
    this.attackHitDone = true;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.currentAttackStep = null;
    this.attackTimeline = null;
    this.m1ChainTarget = null;
    this.pendingSkillCast = null;
    this.pendingSkillContacts = null;
    this.pendingGrabTimer = 0;
    this.pendingGrabTarget = null;
    this.pendingBisentoQuakeTimer = 0;
    this.pendingBisentoQuakeTarget = null;
    this.bufferedCancel = null;
    this.bufferedGrabTimer = 0;
    this.dashTracksTarget = false;
    this.dashContactPending = false;
    this.switchDashIn = false;
    this.dashPaidCancel = false;
    this.isBlocking = false;
    this.wantBlock = false;
    this.state = 'hitstun';
    this.stateTimer = 0.30;
    this.invulnTimer = Math.max(0.36, this.invulnTimer);
    const away = this.attackMotionVelocity.copy(this.position).sub(source.position).setY(0);
    if (away.lengthSq() < 0.001) away.set(Math.sin(source.yaw), 0, Math.cos(source.yaw));
    this.velocity.copy(away.normalize()).multiplyScalar(13);
  }

  public startAssistEntry(target: Fighter) {
    this.clearAssistAction();
    this.assistEntry = { target, phase: 'drop', remaining: 0.16 };
    this.state = 'jump';
    this.stateTimer = 0;
    this.dashTracksTarget = false;
    this.dashContactPending = false;
    this.switchDashIn = false;
    this.dashPaidCancel = false;
    this.velocity.set(0, -1, 0);
    this.onGround = false;
    this.faceTarget(target);
  }

  public get canInterruptAssist(): boolean {
    if (this.assistEntry) return true;
    const action = this.pendingAssistConfig;
    return this.state === 'skill' && !!action &&
      this.assistActionHitIndex < (action.action === 'hebi_dragon_barrage' ? hebiDragonCount : action.secondHitDelay === undefined ? 1 : 2);
  }

  public clearAssistAction() {
    this.gyro?.reset();
    this.assistEntry = null;
    this.pendingAssistTarget = null;
    this.pendingAssistConfig = null;
  }

  public resetForSwitchOut() {
    this.clearImpactReaction();
    this.clearAssistAction();
    this.releaseGrabPair();
    this.state = 'idle';
    this.stateTimer = 0;
    this.velocity.set(0, 0, 0);
    this.isBlocking = false;
    this.wantBlock = false;
    this.comboStep = 0;
    this.attackConnected = false;
    this.attackHitDone = false;
    this.currentAttackStep = null;
    this.bufferedCancel = null;
    this.bufferedGrabTimer = 0;
    this.pendingSkillCast = null;
    this.pendingSkillContacts = null;
    this.pendingUltTarget = null;
    this.pendingUltTimer = 0;
    this.skillAdvance = null;
    this.skillMotionActive = false;
    this.manjiCounterTimer = 0;
    this.dashTracksTarget = false;
    this.dashContactPending = false;
    this.switchDashIn = false;
    this.dashPaidCancel = false;
    this.awakened = false;
    this.awakeningTimer = 0;
    this.rig.setAwakened(false);
    this.rig.root.visible = false;
  }

  public interruptAssist(vfx: VfxManager, cb: CombatCallbacks): boolean {
    if (!this.canInterruptAssist) return false;
    this.clearAssistAction();
    this.state = 'hitstun';
    this.stateTimer = 0.23;
    this.velocity.x = 0;
    this.velocity.z = 0;
    vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.4 * this.combatScale, 0)), 0xfbbf24, 9);
    sound.punch(false);
    cb.onToast('ASSISTÊNCIA INTERROMPIDA!', '#fbbf24');
    cb.onHitstop(0.03);
    return true;
  }

  private updateAssistEntry(dt: number, vfx: VfxManager) {
    const entry = this.assistEntry;
    if (!entry) return;
    const target = entry.target;
    if (entry.phase === 'drop') {
      if (!this.onGround) return;
      entry.phase = 'settle';
      vfx.spawnShockwave(this.position, this.config.accentHex, 1.75, 0.23);
      return;
    }

    entry.remaining -= dt;
    if (entry.phase === 'settle' && entry.remaining > 0) return;
    const vector = this.attackMotionVelocity.copy(target.position).sub(this.position).setY(0);
    const distance = vector.length();
    if (entry.phase === 'settle' && this.config.assistConfig.arrival === 'approach' && distance > 2.8) {
      entry.phase = 'dash';
      entry.remaining = 0.43;
      this.state = 'dash';
      sound.dash();
      vfx.spawnAfterimage(this.position, this.yaw, this.config.accentHex);
    }
    if (entry.phase === 'dash' && entry.remaining > 0 && distance > 2.8) {
      this.faceTarget(target);
      this.velocity.copy(vector).multiplyScalar(Math.min(29, (distance - 2.8) / dt) / distance);
      return;
    }
    this.velocity.set(0, 0, 0);
    this.startAssistAction(target);
  }

  public startAssistAction(target: Fighter, config = this.config.assistConfig) {
    this.assistEntry = null;
    const assist = config;
    this.pendingAssistTarget = target;
    this.pendingAssistConfig = config;
    this.assistActionElapsed = 0;
    this.assistActionHitIndex = 0;
    this.state = 'skill';
    this.activeSkillId = assist.action === 'hollow_purple' ? 'purple' :
      assist.action === 'black_flash' ? 'assist_black_flash' : assist.action;
    this.skillElapsed = 0;
    this.skillStartup = assist.startup;
    this.comboAerial = false;
    this.attackElapsed = 0;
    this.attackStartup = assist.startup;
    this.attackDuration =
      assist.startup + (assist.secondHitDelay ?? 0) + assist.active + assist.recovery;
    this.stateTimer = this.attackDuration;
    this.attackHitDone = true;
    this.attackConnected = false;
    this.currentAttackStep = null;
    this.faceTarget(target);
  }

  private updateAssistAction(dt: number, vfx: VfxManager, cb: CombatCallbacks) {
    const target = this.pendingAssistTarget;
    if (!target) return;
    const assist = this.pendingAssistConfig ?? this.config.assistConfig;
    this.assistActionElapsed += dt;
    if (assist.action === 'hebi_dragon_barrage') {
      const interval = assist.active / (hebiDragonCount - 1);
      while (this.assistActionHitIndex < hebiDragonCount &&
        this.assistActionElapsed + 1e-8 >= assist.startup + this.assistActionHitIndex * interval) {
        if (this.assistActionHitIndex === 0) this.faceTarget(target);
        fireHebiDragon(this, vfx, this.assistActionHitIndex++, Math.round(assist.damage * this.damageMult), true);
      }
      if (this.assistActionElapsed >= assist.startup + assist.active + assist.recovery) this.clearAssistAction();
      return;
    }
    const hitCount = assist.secondHitDelay === undefined ? 1 : 2;
    const actionDuration =
      assist.startup + (assist.secondHitDelay ?? 0) + assist.active + assist.recovery;

    while (
      this.assistActionHitIndex < hitCount &&
      this.assistActionElapsed >=
        assist.startup + (this.assistActionHitIndex > 0 ? assist.secondHitDelay ?? 0 : 0)
    ) {
      const hitIndex = this.assistActionHitIndex++;
      const damage = Math.round(assist.damage *
        (hitIndex > 0 ? assist.secondHitDamageMult ?? 1 : 1) * this.damageMult);
      const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      const front = this.position.clone().addScaledVector(forward, 1.75);
      front.y += 1.45 * this.combatScale;
      if (assist.action === 'golden_spin' && this.gyro) {
        this.gyro.launchGolden(damage, false, target);
        continue;
      }
      if (assist.action === 'hollow_purple') {
        const aim = target.position.clone().add(new THREE.Vector3(0, 1.2 * target.combatScale, 0)).sub(front).normalize();
        vfx.spawnShockwave(front, 0xa855f7, 3.5, 0.32);
        vfx.spawnProjectile({ power: getRigPower(this.rig), ownerId: this.slotIndex, position: front, velocity: aim.multiplyScalar(32),
          radius: assist.hitboxRadius, damage, knockback: assist.knockback, maxAge: assist.range / 32,
          assist: { fighter: this, guardDamage: assist.guardDamage, hitstun: assist.hitstun },
          color: 0xa855f7, kind: 'beam' });
        sound.energyBeam();
        continue;
      }
      if (assist.action === 'air_shatter') {
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnQuakeCrack(front, 3.8));
        vfx.spawnShockwave(front, 0xc9f2ff, 4.6, 0.36);
        sound.quake();
      } else if (assist.action === 'drill_barrage') {
        front.addScaledVector(forward, Math.max(0, Math.min(assist.range - 1.75,
          target.position.clone().sub(front).dot(forward))));
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnGroundDrills(front, 0x34d399, hitIndex === 0 ? 4 : 3));
        sound.drill();
      } else {
        sound.swing(true);
      }
      const toTarget = target.position.clone().sub(this.position);
      const distance = toTarget.length();
      if (
        distance > assist.range ||
        !hitboxIntersectsFighter(
          { shape: 'capsule', range: assist.range, radius: assist.hitboxRadius },
          this.position,
          this.yaw,
          this.combatScale,
          target.position,
          target.hurtboxScale
        )
      ) {
        continue;
      }

      const direction = forward.setY(assist.knockbackY);
      const result = target.receiveHit(
        this,
        damage,
        direction.multiplyScalar(assist.knockback),
        Boolean(assist.heavy),
        vfx,
        cb,
        false,
        {
          guardDamage: assist.guardDamage,
          hitstun: assist.hitstun,
        }
      );
      if (result === 'parried') {
        this.pendingAssistTarget = null;
        this.pendingAssistConfig = null;
        return;
      }
      if (result === 'hit' && assist.action === 'black_flash') {
        vfx.spawnBlackFlashRays(target.position.clone().add(new THREE.Vector3(0, 1.45, 0)), 0.65);
        sound.blackFlash();
        cb.onHitstop(0.05);
      }
    }

    if (this.assistActionElapsed >= actionDuration) {
      this.pendingAssistTarget = null;
      this.pendingAssistConfig = null;
    }
  }

  public clampToArena() {
    const dist = Math.hypot(this.position.x, this.position.z);
    const maxR = this.arenaRadius - 1.2;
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
    const maxR = this.arenaRadius - 1.2;
    if (dist <= maxR || dist < 0.001) return;

    const nx = this.position.x / dist;
    const nz = this.position.z / dist;
    const outwardSpeed = this.velocity.x * nx + this.velocity.z * nz;

    this.position.x = nx * maxR;
    this.position.z = nz * maxR;

    const inHitReaction = this.state === 'hitstun' || this.state === 'knockdown';
    if (inHitReaction && this.invulnTimer <= 0 && outwardSpeed >= 14.5 && this.wallSplatCooldown <= 0) {
      this.wallSplatCooldown = 2.8;
      const wallPos = new THREE.Vector3(
        nx * (this.arenaRadius - 0.25),
        Math.max(1.5, this.position.y + 1.5),
        nz * (this.arenaRadius - 0.25)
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

  public update(dt: number, vfx: VfxManager, cb: CombatCallbacks, opponent?: Fighter, enemyAssist?: Fighter) {
    this.elapsed += dt;
    if (this.hebi) this.hebi.insightLock = Math.max(0, this.hebi.insightLock - dt);
    const heldByHebi = this.state === 'captured' && this.grabIsSkillCapture && this.grabPartner !== null;
    if (this.finisherWakeupGrace > 0 && this.state !== 'knockdown' && this.state !== 'hitstun' && this.state !== 'getup') {
      this.finisherWakeupGrace = Math.max(0, this.finisherWakeupGrace - dt);
    }
    this.blockstunTimer = Math.max(0, this.blockstunTimer - dt);
    if (!heldByHebi) {
      this.updateGrab(dt, vfx, cb, opponent);
      this.gyroAging = Math.max(0, this.gyroAging - dt);
      if (opponent) this.gyro?.update(dt, opponent, vfx, cb, enemyAssist);
      if (this.m1ChainTarget?.canAct()) this.m1ChainTarget = null;
      this.updateAssistAction(dt, vfx, cb);
      this.updateAssistEntry(dt, vfx);
    }

    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.state === 'roll') {
      this.rollElapsed = Math.min(rollTuning.duration, this.rollElapsed + dt);
      const drag = Math.exp(-rollTuning.dragRate * dt);
      this.velocity.x *= drag;
      this.velocity.z *= drag;
    }
    if (this.vanishCooldown > 0) this.vanishCooldown = Math.max(0, this.vanishCooldown - dt);
    if (this.wallSplatCooldown > 0) this.wallSplatCooldown = Math.max(0, this.wallSplatCooldown - dt);
    if (this.parryCooldown > 0) this.parryCooldown = Math.max(0, this.parryCooldown - dt);
    if (this.pushblockCooldown > 0) this.pushblockCooldown = Math.max(0, this.pushblockCooldown - dt);
    if (this.hp <= 0) this.insightRemaining = 0;
    else if (this.insightRemaining > 0) {
      this.insightRemaining = this.insightRemaining > dt + 1e-8 ? this.insightRemaining - dt : 0;
      if (this.insightRemaining === 0) cb.onToast('COMBAT INSIGHT EXPIROU', '#cbd5e1');
    }
    if (this.hp <= 0) this.atmosphericPreparation = 0;
    else if (this.atmosphericPreparation > 0) {
      this.atmosphericPreparation = Math.max(0, this.atmosphericPreparation - dt);
      if (this.atmosphericPreparation === 0) cb.onToast('PREPARAÇÃO ATMOSFÉRICA EXPIROU', '#bfdbfe');
    }
    if (this.counterWindowTimer > 0) this.counterWindowTimer = Math.max(0, this.counterWindowTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    if (this.hitRecoilTimer > 0) this.hitRecoilTimer = Math.max(0, this.hitRecoilTimer - dt);
    if (this.blockPulseTimer > 0) this.blockPulseTimer = Math.max(0, this.blockPulseTimer - dt);
    if (this.zoneTimer > 0) this.zoneTimer = Math.max(0, this.zoneTimer - dt);
    if (this.spiralTimer > 0) {
      this.spiralTimer = Math.max(0, this.spiralTimer - dt);
      if (this.spiralTimer === 0) this.spiralLevel = 0;
    }
    if (this.quakePressureTimer > 0) this.quakePressureTimer = Math.max(0, this.quakePressureTimer - dt);
    if (this.manjiCounterTimer > 0) this.manjiCounterTimer = Math.max(0, this.manjiCounterTimer - dt);
    if (this.globalSkillLock > 0) this.globalSkillLock = Math.max(0, this.globalSkillLock - dt);
    if (this.comboResetTimer > 0) this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
    if (this.airSuspendTimer > 0) this.airSuspendTimer = Math.max(0, this.airSuspendTimer - dt);
    if (this.launchCeilingTimer > 0) {
      this.launchCeilingTimer = Math.max(0, this.launchCeilingTimer - dt);
      if (this.launchCeilingTimer === 0) this.launchCeilingY = Number.POSITIVE_INFINITY;
    }
    if (!heldByHebi) {
      this.comboRecoveryResetTimer = Math.max(0, this.comboRecoveryResetTimer - dt);
      if (this.comboRecoveryResetTimer === 0 && this.canAct()) this.hitsTakenInCombo = 0;
    }
    if (this.hitsTakenInCombo > 0 && (heldByHebi || this.state === 'hitstun' || this.state === 'knockdown')) {
      this.comboLockElapsed += dt;
    } else {
      this.comboLockElapsed = 0;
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

    // The empowered kit gets its full duration once the activation recovery ends.
    if (this.awakened && this.state !== 'awakening') {
      this.awakeningTimer -= dt;
      if (this.awakeningTimer <= 1e-8) {
        this.awakened = false;
        this.awakeningTimer = 0;
        this.stormExhaustionTimer = 4.0;
        this.rig.setAwakened(false);
        if (this.hebi) {
          this.insightRemaining = 0;
          this.hebi.gliding = false;
        }
      }
    }

    if (heldByHebi) {
      this.rig.root.position.copy(this.position);
      this.rig.root.rotation.y = this.yaw;
      this.animateRig(dt);
      return;
    }

    if (this.state === 'skill') {
      const previousElapsed = this.skillElapsed;
      const previousPhase = skillPoseTime(previousElapsed, this.skillStartup);
      this.skillElapsed += dt;
      const cast = this.pendingSkillCast;
      const charge = cast?.definition.charge;
      const approach = cast?.definition.approachStartup;
      if (cast?.airborne && cast.definition.hoverStartup && !this.onGround) this.velocity.y = Math.max(this.velocity.y, -0.6);
      if (approach && !cast?.charging && opponent && previousElapsed < this.skillStartup) {
        const windupTime = Math.min(dt, this.skillStartup - previousElapsed);
        this.turnDuringWindup(opponent, approach.turnRate, windupTime);
        this.moveSkillBody(opponent, approach.distance * windupTime / this.skillStartup, windupTime);
        const airTrack = approach.airTrack;
        if (cast?.airborne && !this.onGround && !opponent.onGround && airTrack &&
          this.position.distanceToSquared(opponent.position) <= airTrack.gap ** 2) {
          const gap = opponent.position.y - this.position.y;
          this.velocity.y = THREE.MathUtils.clamp(opponent.velocity.y + gap * 5, -airTrack.speed, airTrack.speed);
        }
      }
      if (cast?.charging && charge) {
        const releaseAt = cast.charging.auto ? charge.tapReleaseTime ?? charge.minimum : charge.maximum;
        if (this.skillElapsed + 1e-8 >= releaseAt) this.releaseSkill(cast.charging.slot);
      } else if (cast?.boost && charge && !approach && opponent && previousElapsed < this.skillStartup) {
        const windupTime = Math.min(dt, this.skillStartup - previousElapsed);
        this.turnDuringWindup(opponent, charge.turnRate, windupTime);
        this.moveSkillBody(opponent, charge.advanceDistance * windupTime / this.skillStartup, windupTime);
      }
      const choreography = itadoriSkillChoreography[this.activeSkillId] ??
        (this.config.id === 'gojo' && !this.pendingAssistConfig ? gojoSkillChoreography[this.activeSkillId] : undefined);
      if (choreography && opponent && this.hp > 0 && opponent.hp > 0) {
        if (choreography.windupTurnRate && previousElapsed < this.skillStartup) {
          const windupTime = Math.min(dt, this.skillStartup - previousElapsed);
          this.turnDuringWindup(opponent, choreography.windupTurnRate, windupTime);
        }
        this.advanceAuthoredMotion(choreography.motion, previousPhase,
          skillPoseTime(this.skillElapsed, this.skillStartup), dt, opponent);
      }
    }

    // Real Frame Data for Skills: fire Active effect when Skill Startup completes!
    if (this.state !== 'skill' || this.hp <= 0) {
      this.pendingSkillCast = null;
      this.activeSkillCast = null;
      this.skillAdvance = null;
      this.skillMotionActive = false;
    }
    if (this.pendingSkillCast) {
      if (!this.pendingSkillCast.charging && this.skillElapsed + 1e-8 >= this.skillStartup && opponent) {
        const cast = this.pendingSkillCast;
        this.pendingSkillCast = null;
        const missionCast = cb.trackMissionCast?.(this, cast.definition.id);
        if (!missionCast) this.executeSkillEffect(cast, opponent, vfx, cb, enemyAssist);
        else {
          const firstProjectile = vfx.projectiles.length;
          const missionCallbacks: CombatCallbacks = Object.create(cb);
          missionCallbacks.onHit = (attacker, defender, damage, heavy, blocked, parried, environmental, grab, source) =>
            cb.onHit(attacker, defender, damage, heavy, blocked, parried, environmental, grab,
              attacker === this ? missionCast : source);
          this.executeSkillEffect(cast, opponent, vfx, missionCallbacks, enemyAssist, missionCast);
          for (const projectile of vfx.projectiles.slice(firstProjectile)) projectile.missionCast = missionCast;
        }
      }
    }
    if (this.skillAdvance && (!this.skillAdvance(dt) || this.state !== 'skill')) {
      this.skillAdvance = null;
      this.skillMotionActive = false;
    }
    if (this.state === 'skill' && this.activeSkillId === 'valkyrie_ride' && !this.pendingSkillCast) {
      this.gyro?.advanceMountRush(this.skillElapsed - this.skillStartup);
    }
    const contacts = this.pendingSkillContacts;
    if (contacts) {
      contacts.timeline.advance(Math.max(0, this.skillElapsed - this.skillStartup), (event) => {
        if (!contacts.resolve(event)) this.pendingSkillContacts = null;
        return true;
      }, () => this.pendingSkillContacts === contacts && this.state === 'skill' && this.hp > 0);
      if (contacts.timeline.finished || this.state !== 'skill') this.pendingSkillContacts = null;
    }

    if (this.gyroBarrage && this.gyro) {
      const barrage = this.gyroBarrage;
      if (this.state !== 'ultimate') this.gyroBarrage = null;
      else {
        barrage.next -= dt;
        if (barrage.next <= 0) {
          this.gyro.barrage(barrage.launched++, Math.round(this.activeUltimate.damage / gyroTuning.barrageBalls),
            barrage.goldenTarget?.position, vfx, cb);
          barrage.next += gyroTuning.barrageInterval;
          if (barrage.launched >= gyroTuning.barrageBalls) this.gyroBarrage = null;
        }
      }
    }
    if (this.pendingUltTimer > 0) {
      if (this.activeSkillId === 'hebi_kirin' && !this.pendingUltConfirmed && this.pendingUltTarget) {
        const elapsed = this.skillStartup - this.pendingUltTimer;
        const aimStep = Math.min(dt, hebiUltTuning.kirin.aimTime - elapsed);
        if (aimStep > 0) this.turnDuringWindup(this.pendingUltTarget, hebiUltTuning.kirin.aimRate, aimStep);
      }
      this.pendingUltTimer -= dt;
      if (this.pendingUltTimer <= 1e-8) {
        this.pendingUltTimer = 0;
        if (this.pendingUltConfirmed) this.detonateUltimate(vfx, cb, enemyAssist);
        else this.resolveUltimateOpening(vfx, cb, enemyAssist);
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
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnQuakeCrack(hitPos, 7.2));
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
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnEarthquakeRocks(slamPos));
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnQuakeCrack(slamPos.clone().add(new THREE.Vector3(0, 1.8, 0)), 6.2));
        vfx.withPower(getRigPower(this.rig), () => vfx.spawnShockwave(slamPos, 0xfbbf24, 15, 0.65));
        cb.onShake(0.95);
        cb.onHitstop(0.09);
        const quakeComboHitbox = this.pendingBisentoQuakeHitbox;
        this.pendingBisentoQuakeHitbox = null;
        if (
          quakeComboHitbox &&
          hitboxIntersectsFighter(
            quakeComboHitbox,
            slamPos,
            this.yaw,
            this.combatScale,
            target.position,
            target.hurtboxScale
          )
        ) {
          const dir = target.position.clone().sub(this.position).normalize();
          dir.y = 0.6;
          target.receiveHit(this, Math.round(65 * this.damageMult), dir.multiplyScalar(28), true, vfx, cb);
        }
      }
    }

    // Barba Branca: Giro contínuo da Bisento causando dano periódico
    if (this.bisentoSpinTimer > 0 && this.state !== 'skill') this.bisentoSpinTimer = 0;
    if (this.bisentoSpinTimer > 0) {
      this.bisentoSpinTimer -= dt;
      this.bisentoTickTimer -= dt;
      this.rig.body.rotation.y += dt * 11; // Giro estiloso e contínuo
      if (this.bisentoTickTimer <= 0) {
        this.bisentoTickTimer = 0.34;
        vfx.spawnSlashArc(this.position.clone().add(new THREE.Vector3(0, 1.8, 0)), this.elapsed * 8, 0xfbbf24, 4.8);
        sound.swing(true, true);
        const spin = this.config.skills.find((skill) => skill.id === 'bisento_spin');
        if (
          opponent &&
          spin &&
          hitboxIntersectsFighter(
            spin.hitbox,
            this.position,
            this.yaw,
            this.combatScale,
            opponent.position,
            opponent.hurtboxScale
          )
        ) {
          const isFinalTick = this.bisentoSpinTimer <= 0.36;
          const tickDmg = Math.round(16 * this.damageMult);
          const dir = opponent.position.clone().sub(this.position).normalize();
          dir.y = isFinalTick ? 0.35 : 0.12;
          opponent.receiveHit(this, tickDmg, dir.multiplyScalar(isFinalTick ? spin.knockback ?? 22 : 5),
            isFinalTick, vfx, cb);
        }
      }
      if (this.bisentoSpinTimer <= 0) {
        this.rig.body.rotation.y = 0;
      }
    }

    // Real Frame Data: advance attack/skill timers & trigger Active hitbox when Startup completes!
    if (this.state === 'ultimate') {
      this.skillElapsed += dt;
    }
    this.advanceBaseUltimate(vfx, cb);
    if (this.state === 'attack') {
      const previousElapsed = this.attackElapsed;
      this.attackElapsed += dt;
      const timeline = this.attackTimeline;
      const step = this.currentAttackStep;
      const tracking = step?.motionTracking ?? M1_TRACKING_TUNING.confirmed;
      let catchUp: number | undefined;
      if (opponent && opponent.hp > 0 && !this.attackHitDone && !timeline?.isActiveAt(this.attackElapsed)) {
        if (this.canTrackConfirmedM1(opponent)) {
          catchUp = this.trackConfirmedM1(tracking, opponent, dt);
        } else if (!step?.motion && this.attackElapsed < this.attackStartup) {
          const gap = Math.hypot(opponent.position.x - this.position.x, opponent.position.z - this.position.z);
          if (gap <= this.config.frameData.meleeRange * M1_TRACKING_TUNING.engageRangeMultiplier &&
            opponent.invulnTimer <= 0 && opponent.state !== 'roll' && opponent.state !== 'dash') {
            this.steerM1Heading(opponent, M1_TRACKING_TUNING.startupTurn, M1_TRACKING_TUNING.startupTurnRate, dt);
          }
        }
      }
      if (this.attackGroundHop && step?.groundHop && previousElapsed < this.attackStartup) {
        const progress = Math.min(1, this.attackElapsed / this.attackStartup);
        const { height, peakAt } = step.groundHop;
        const halfArc = progress < peakAt ? progress / peakAt : (1 - progress) / (1 - peakAt);
        this.position.y = height * Math.sin(halfArc * Math.PI / 2);
        this.onGround = progress >= 1;
        this.velocity.y = 0;
      }
      if (step?.motion && this.comboStep > 0 && this.hp > 0 && opponent && opponent.hp > 0) {
        const motionHeading = step.motionTracking?.orbitConfirmedTarget && catchUp !== undefined
          ? targetHeading(this.position, opponent.position, this.yaw) : this.yaw;
        this.advanceAuthoredMotion(step.motion, Math.min(1, previousElapsed / this.attackDuration),
          Math.min(1, this.attackElapsed / this.attackDuration), dt, opponent, catchUp, motionHeading);
      }
      if (!this.attackHitDone && timeline && step && opponent) {
        const canContinue = () => this.state === 'attack' && this.comboStep > 0 && this.hp > 0 && opponent.hp > 0;
        timeline.advance(this.attackElapsed, (event, firstSample) =>
          this.resolveMeleeEvent(opponent, vfx, cb, timeline, event, firstSample, step, enemyAssist), canContinue);
        if (timeline.finished || !canContinue()) {
          this.attackHitDone = true;
          if (canContinue() && !this.attackConnected && !timeline.blocked) this.stateTimer += step.whiffRecovery;
        }
      }
    }
    if (opponent && this.state === 'dash' && this.dashTracksTarget) this.steerForwardDash(opponent, dt);
    if (opponent && this.state === 'dash' && this.dashContactPending &&
      (this.switchDashIn || (this.stateTimer <= dashTuning.duration - dashTuning.offensiveContactDelay &&
        this.stateTimer >= dashTuning.offensiveContactEndRemaining))) {
      this.resolveOffensiveDash(opponent, vfx, cb, dt);
    }
    this.consumeBufferedCancel(dt, opponent, vfx, cb);
    if (this.state === 'getup') {
      this.getupElapsed += dt;
    } else {
      this.getupElapsed = 0;
    }
    const sampleDash = this.state === 'dash' ? cb.onLabDash : undefined;
    const canCollideWithBody = !!this.committedSkill || !!this.chargeStatus ||
      (this.state === 'skill' && this.onGround && !!this.activeSkillCast?.definition.groundLungeSpeed) ||
      this.state === 'attack' || this.state === 'dash' || this.state === 'roll' || this.state === 'move' ||
      this.state === 'jump' || (this.state === 'ultimate' && this.gyro?.mounted) || this.appliedGroundBrake;
    if (this.stateTimer > 0) {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        if (this.activeSkillId === 'academy_lift') {
          this.activeSkillId = '';
          this.academyLiftCompleted = true;
        }
        if (this.state === 'knockdown') {
          this.hitsTakenInCombo = 0;
          this.comboRecoveryResetTimer = 0;
          this.comboLockElapsed = 0;
          if (this.pendingGetupAfterKnockdown) {
            this.pendingGetupAfterKnockdown = false;
            this.state = 'getup';
            this.stateTimer = this.getupDuration;
            this.getupElapsed = 0;
            this.velocity.set(0, 0, 0);
          } else {
            this.invulnTimer = 0;
    this.zoneTimer = 0;
    this.manjiCounterTimer = 0;
    this.spiralLevel = 0;
    this.spiralTimer = 0;
    this.quakePressureTimer = 0;
            this.state = this.onGround ? 'idle' : 'jump';
            cb.onComboEnd?.(this);
          }
        } else if (this.state !== 'block') {
          this.dropAirDashM1();
          if (this.state === 'hitstun' || this.state === 'getup' || this.state === 'roll') {
            this.hitsTakenInCombo = 0;
            this.comboRecoveryResetTimer = 0;
            this.comboLockElapsed = 0;
            cb.onComboEnd?.(this);
          }
          if (this.state === 'getup') this.invulnTimer = 0;
          this.switchDashIn = false;
          this.state = this.onGround ? 'idle' : 'jump';
        }
      }
    }

    if (this.bufferedGrabTimer > 0) {
      this.bufferedGrabTimer = Math.max(0, this.bufferedGrabTimer - dt);
      if (opponent && (this.state === 'idle' || this.state === 'move')) {
        this.bufferedGrabTimer = 0;
        this.startGrab(opponent);
      } else if (this.state !== 'attack') {
        this.bufferedGrabTimer = 0;
      }
    }

    // Guarantee gravity ALWAYS applies whenever above ground (fixes walking on invisible sky floor!)
    if (this.position.y > 0.01) {
      this.onGround = false;
    }
    const wings = this.hebi;
    if (wings) {
      if (this.position.y > 0.10) wings.groundedReady = false;
      wings.gliding = this.awakened && this.hp > 0 && this.glideHeld && this.state === 'jump' &&
        !this.onGround && this.velocity.y <= 0 && wings.glideRemaining > 1e-8;
      if (wings.gliding) wings.glideRemaining = Math.max(0, wings.glideRemaining - dt);
      if (this.state !== 'dash') this.wingDashActive = false;
    }

    // Physics integration: natural gravity, only briefly softened during connected air combos
    if (!this.onGround && !(this.state === 'attack' && this.attackGroundHop && this.attackElapsed < this.attackStartup)) {
      const gravMult = wings?.gliding ? wings.config.glideGravity : this.airSuspendTimer > 0 ? jumpTuning.suspendedGravityMultiplier : 1.0;
      this.velocity.y += jumpTuning.gravity * this.gravityMultiplier * gravMult * dt;
      if (wings?.gliding) this.velocity.y = Math.max(this.velocity.y, -wings.config.glideFallSpeed);
    }
    if (opponent && canCollideWithBody) {
      const scale = (this.combatScale + opponent.combatScale) * 0.5;
      limitBodyApproach(this.position, this.velocity, opponent.position, 1.35 * scale, 1.65 * scale, dt);
    }
    this.position.addScaledVector(this.velocity, dt);
    // Pushbox: impede sobreposição corporal no mesmo (x, z) em trocas de perto
    if (opponent && opponent.hp > 0 && this.hp > 0 &&
      this.state !== 'grab' && this.state !== 'captured' && opponent.state !== 'grab' && opponent.state !== 'captured') {
      const scale = (this.combatScale + opponent.combatScale) * 0.5;
      if (Math.abs(this.position.y - opponent.position.y) < 1.55 * scale) {
        const dx = this.position.x - opponent.position.x;
        const dz = this.position.z - opponent.position.z;
        const minSep = 1.12 * scale;
        const distSq = dx * dx + dz * dz;
        if (distSq < minSep * minSep) {
          const dist = Math.sqrt(distSq);
          const nx = dist > 1e-4 ? dx / dist : Math.sin(this.yaw + Math.PI);
          const nz = dist > 1e-4 ? dz / dist : Math.cos(this.yaw + Math.PI);
          const push = (minSep - dist) * 0.5;
          this.position.x += nx * push;
          this.position.z += nz * push;
        }
      }
    }
    if (this.launchCeilingTimer > 0 && this.position.y > this.launchCeilingY) {
      this.position.y = this.launchCeilingY;
      this.velocity.y = Math.min(0, this.velocity.y);
    }

    if (this.state !== 'move' && this.state !== 'dash' && this.state !== 'roll' &&
      !(this.state === 'idle' && this.appliedGroundBrake)) {
      const drag = this.onGround ? locomotionTuning.groundDragRate : locomotionTuning.airDragRate;
      const blend = this.state === 'jump' ? locomotionBlend(drag, dt) : Math.min(1, dt * drag);
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, blend);
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, blend);
    }
    this.appliedGroundBrake = false;

    // Ground collision + Downslam Ground Bounce!
    if (this.position.y <= 0) {
      this.position.y = 0;
      if (this.grabLandingFx && !this.onGround) {
        this.grabLandingFx = false;
        vfx.spawnCraterDecal(this.position, 2.7, 1.1);
        vfx.spawnShockwave(this.position, 0xc6aa85, 3.1, 0.24);
      }
      if (this.groundSlamPending) {
        this.groundSlamPending = false;
        this.velocity.x *= 0.32;
        this.velocity.y = 0;
        this.velocity.z *= 0.32;
        this.onGround = true;
        if (this.hp > 0) {
          this.state = 'knockdown';
          this.stateTimer = Math.max(this.stateTimer, 0.28);
        }
        vfx.spawnCraterDecal(this.position, 2.8, 1.3);
        vfx.spawnShockwave(this.position, 0xf59e0b, 3.6, 0.25);
      } else if (this.groundBouncePending) {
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
          this.dropAirDashM1();
          this.onGround = true;
          this.jumpsRemaining = 1;
          this.airComboHits = 0;
          if (this.state === 'jump') this.state = 'idle';
        }
      }
    }

    this.resolveArenaWallCollision(vfx, cb, opponent);
    this.clampToArena();
    this.sampleDashFeel(vfx, opponent);
    if (sampleDash && opponent) sampleDash(this, opponent, { type: 'step' });
    if (wings && this.onGround && !wings.groundedReady) wings.land();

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
    this.animateActionRecovery(this.actionRecovery);
    this.updateGyroPose();
    this.syncAwakeningAppearance();
    this.rig.updateVisuals(dt, this.elapsed, this.rig.awakened);
  }

  public syncAwakeningAppearance() {
    const active = this.awakened && this.hp > 0;
    if (this.rig.awakened !== active) this.rig.setAwakened(active);
  }

  private resolveOffensiveDash(opponent: Fighter, vfx: VfxManager, cb: CombatCallbacks, dt: number) {
    if (this.hp <= 0 || opponent.hp <= 0) return;
    const approach = opponent.position.clone().sub(this.position).setY(0).normalize();
    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    if (approach.dot(forward) < 0) return;
    const start = this.position.clone().addScaledVector(forward, 0.38 * this.combatScale);
    start.y += 1.2 * this.combatScale;
    const end = start.clone().addScaledVector(this.velocity, dt);
    if (!sweptHitboxIntersectsFighter(start, end, (this.switchDashIn ? SWITCH_DASH_TUNING.hitboxRadius : 0.84) * this.combatScale, opponent.position, opponent.hurtboxScale)) return;

    const isTagStrike = this.switchDashIn;
    this.dashContactPending = false;
    this.switchDashIn = false;
    const hitstun = isTagStrike
      ? SWITCH_DASH_TUNING.hitstun
      : THREE.MathUtils.clamp(this.config.frameData.lightStartup * 1.18 + 0.06, 0.32, 0.46);
    const strikeDamage = Math.round((isTagStrike ? SWITCH_DASH_TUNING.damage : 22) * this.damageMult);
    const impulse = isTagStrike
      ? approach.clone().multiplyScalar(SWITCH_DASH_TUNING.knockback).setY(opponent.onGround ? 0.4 : 4.5)
      : approach.clone().multiplyScalar(2);
    const result = opponent.receiveHit(this, strikeDamage, impulse,
      false, vfx, cb, false, {
        guardDamage: isTagStrike ? SWITCH_DASH_TUNING.guardDamage : 10,
        hitstun,
        feelScale: isTagStrike ? 0.92 : 0.72,
        impactSparks: isTagStrike ? 12 : 5,
        approachContact: true,
      });
    cb.onLabDash?.(this, opponent, { type: 'contact', result });
    this.dashHitConfirmed = result === 'hit' && opponent.state === 'hitstun' && opponent.invulnTimer <= 0;
    if (isTagStrike && result === 'hit') {
      const hitCenter = opponent.position.clone().add(new THREE.Vector3(0, 1.35 * opponent.combatScale, 0));
      vfx.spawnSlashArc(hitCenter, this.yaw, this.config.accentHex, 1.65, 0.24);
      vfx.spawnShockwave(hitCenter, this.config.accentHex, 3.6, 0.26);
      sound.punch(true);
      cb.onHitstop(SWITCH_DASH_TUNING.hitstop);
      cb.onFovKick(SWITCH_DASH_TUNING.fovKick);
      cb.onShake(SWITCH_DASH_TUNING.shake);
      this.comboStep = 0;
      this.m1ChainTarget = null;
      this.velocity.multiplyScalar(0.18);
      this.stateTimer = Math.min(this.stateTimer, SWITCH_DASH_TUNING.postHitRecovery);
      if (!opponent.onGround) {
        this.airSuspendTimer = Math.max(this.airSuspendTimer, 0.35);
        opponent.airSuspendTimer = Math.max(opponent.airSuspendTimer, 0.42);
      }
    }
    if (result === 'blocked') {
      this.state = 'hitstun';
      this.stateTimer = dashTuning.blockedRecovery;
      this.velocity.copy(approach.multiplyScalar(-dashTuning.blockedRecoilSpeed));
    }
  }

  private canTrackConfirmedM1(opponent: Fighter): boolean {
    return this.m1ChainTarget === opponent && !this.attackTimeline?.lastContactBlocked &&
      opponent.invulnTimer <= 0 && opponent.finisherWakeupGrace <= 0 &&
      (opponent.state === 'hitstun' || opponent.state === 'knockdown');
  }

  private steerM1Heading(opponent: Fighter, maxTurn: number, turnRate: number, dt: number): boolean {
    const heading = targetHeading(this.position, opponent.position, this.yaw);
    const turn = headingDelta(this.attackMotionHeading, heading);
    if (Math.abs(turn) > M1_TRACKING_TUNING.breakAngle) return false;
    const targetTurn = THREE.MathUtils.clamp(turn, -maxTurn, maxTurn);
    const currentTurn = headingDelta(this.attackMotionHeading, this.yaw);
    const maxStep = turnRate * dt;
    this.yaw += THREE.MathUtils.clamp(targetTurn - currentTurn, -maxStep, maxStep);
    return true;
  }

  private trackConfirmedM1(tracking: NonNullable<ComboStepData['motionTracking']>, opponent: Fighter, dt: number) {
    if (Math.abs(this.position.y - opponent.position.y) > tracking.maxHeightGap) return undefined;
    const distance = Math.hypot(opponent.position.x - this.position.x, opponent.position.z - this.position.z);
    if (distance < tracking.desiredDistance * 0.4 || distance > tracking.maxDistance ||
      !this.steerM1Heading(opponent, tracking.maxTurn, tracking.turnRate, dt)) return undefined;
    return THREE.MathUtils.clamp((distance - tracking.desiredDistance) / dt, 0, tracking.catchUpSpeed);
  }

  private advanceAuthoredMotion(keys: NonNullable<ComboStepData['motion']>, previousPhase: number,
    currentPhase: number, dt: number, opponent: Fighter, catchUp = 0, heading = this.yaw) {
    const previous = sampleAttackMotion(keys, previousPhase);
    const current = sampleAttackMotion(keys, currentPhase);
    const forward = (current.forward - previous.forward) / dt;
    const side = (current.side - previous.side) / dt;
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    const assistedForward = forward > 0 ? forward + catchUp : forward;
    const motion = this.attackMotionVelocity.set(assistedForward * sin - side * cos, 0, assistedForward * cos + side * sin);
    const scale = (this.combatScale + opponent.combatScale) * 0.5;
    limitBodyApproach(this.position, motion, opponent.position, 1.35 * scale, 1.65 * scale, dt);
    this.position.addScaledVector(motion, dt);
    this.clampToArena();
  }

  private moveSkillBody(opponent: Fighter, distance: number, dt: number): boolean {
    const speed = distance / dt;
    const motion = this.attackMotionVelocity.set(Math.sin(this.yaw) * speed, 0, Math.cos(this.yaw) * speed);
    const scale = (this.combatScale + opponent.combatScale) * 0.5;
    limitBodyApproach(this.position, motion, opponent.position, 1.35 * scale, 1.65 * scale, dt);
    this.position.addScaledVector(motion, dt);
    const wall = Math.hypot(this.position.x, this.position.z) > this.arenaRadius - 1.2;
    if (wall) this.clampToArena();
    return wall;
  }

  /** Smooth 60fps dead-reckoning interpolation, animation & guard shield sync for Online Guest rendering. */
  public updateGuestVisuals(dt: number, targetPos: THREE.Vector3, targetYaw: number, pairedPose = false) {
    this.elapsed += dt;
    if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    if (this.hitRecoilTimer > 0) this.hitRecoilTimer = Math.max(0, this.hitRecoilTimer - dt);
    if (this.blockPulseTimer > 0) this.blockPulseTimer = Math.max(0, this.blockPulseTimer - dt);
    if (this.zoneTimer > 0) this.zoneTimer = Math.max(0, this.zoneTimer - dt);
    if (this.spiralTimer > 0) {
      this.spiralTimer = Math.max(0, this.spiralTimer - dt);
      if (this.spiralTimer === 0) this.spiralLevel = 0;
    }
    if (this.quakePressureTimer > 0) this.quakePressureTimer = Math.max(0, this.quakePressureTimer - dt);
    if (this.manjiCounterTimer > 0) this.manjiCounterTimer = Math.max(0, this.manjiCounterTimer - dt);
    if (this.state === 'roll') this.rollElapsed = Math.min(rollTuning.duration, this.rollElapsed + dt);
    if (this.grabPhase) {
      const duration = this.grabIsSkillCapture ? hebiTuning.predator.capture :
        this.grabPhase === 'throw' ? GRAB_THROW_DURATION :
        this.grabPhase === 'attempt' ? GRAB_STARTUP + GRAB_ACTIVE : this.grabRecovery;
      this.grabElapsed = Math.min(duration, this.grabElapsed + dt);
    }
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
    if (pairedPose || dist > 6.5) {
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
    this.yaw = pairedPose ? targetYaw : this.yaw + diff * (1 - Math.exp(-24 * dt));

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
    this.animateActionRecovery(this.guestActionRecovery);
    this.guestActionRecovery = Math.max(0, this.guestActionRecovery - dt);
    if (this.guestBisentoSpinning) {
      this.rig.body.rotation.y += dt * 11;
    }
    this.updateGyroPose();
    this.syncAwakeningAppearance();
    this.rig.updateVisuals(dt, this.elapsed, this.rig.awakened);
  }

  private comboStepData(): ComboStepData {
    const insight = this.m1Awakened ? this.hebi?.config.insight : this.config.combatInsight;
    if (insight && this.comboStep === 1 && this.predictiveM1) return insight.starter;
    const aerial = (this.m1Awakened ? this.config.awakenedAerialCombo : undefined) ?? this.config.aerialCombo;
    const routes = (this.m1Awakened ? this.config.awakenedAttackRoutes : undefined) ?? this.config.attackRoutes;
    const steps = this.comboAerial && aerial ? aerial : routes[this.comboRoute].steps;
    return steps[this.comboStep - 1];
  }

  public get actionRecovery(): number {
    if (this.state === 'attack' && this.comboStep > 0 && (this.comboStep === this.comboLength || (!this.attackConnected && this.attackTimeline?.finished)) && this.attackHitDone) {
      const lastHit = this.currentAttackStep?.hits?.at(-1)?.id;
      const contactEnd = (lastHit && this.attackTimeline?.eventEnd(lastHit)) || this.attackStartup;
      if (this.attackElapsed >= contactEnd + 0.075) return this.stateTimer;
    }
    if (this.state === 'skill' && this.activeSkillId !== 'academy_lift' && this.onGround &&
      this.skillElapsed >= this.skillStartup && !this.pendingSkillCast && !this.pendingSkillContacts &&
      this.bisentoSpinTimer <= 0 && this.pendingBisentoQuakeTimer <= 0 && this.pendingGrabTimer <= 0 && this.stateTimer <= 0.34) {
      return this.stateTimer;
    }
    return 0;
  }

  private animateActionRecovery(remaining: number) {
    if (remaining <= 0 || !this.onGround) return;
    const strength = 0.66 * THREE.MathUtils.smoothstep(remaining, 0, 0.095);
    const { body, leftArm, rightArm, leftLeg, rightLeg, leftShin, rightShin, head } = this.rig;
    const blend = (value: number, target: number) => THREE.MathUtils.lerp(value, target, strength);
    body.position.y = blend(body.position.y, -0.25);
    body.rotation.x = blend(body.rotation.x, 0.35);
    head.rotation.x = blend(head.rotation.x, 0.13);
    leftArm.rotation.x = blend(leftArm.rotation.x, -0.25);
    rightArm.rotation.x = blend(rightArm.rotation.x, 0.22);
    leftLeg.rotation.x = blend(leftLeg.rotation.x, -0.39);
    rightLeg.rotation.x = blend(rightLeg.rotation.x, -0.24);
    leftShin.rotation.x = blend(leftShin.rotation.x, 0.69);
    rightShin.rotation.x = blend(rightShin.rotation.x, 0.54);
  }

  private updateDrillSpiral(dt: number) {
    if (this.drillSpiral) this.drillSpiral.root.visible = false;
    if (this.config.id === 'simon' && this.state === 'attack') {
      const profiles = simonComboSpiral;
      const profile = this.comboStep === 1 ? profiles.opening : this.comboStep === 2 ? profiles.cross
        : this.comboStep === 3 ? profiles.drill : this.comboStep === 4 ? profiles.finisher : undefined;
      if (!profile || !this.rig.weapon || !this.comboStepData()?.poseKeys) return;
      const phase = this.attackElapsed < this.attackStartup
        ? this.attackElapsed / this.attackStartup - 1
        : (this.attackElapsed - this.attackStartup) / Math.max(0.001, this.attackDuration - this.attackStartup);
      if (phase < profile.from || phase >= profile.to) return;
      const extend = THREE.MathUtils.smoothstep(phase, profile.from, profile.from + 0.10);
      const retract = 1 - THREE.MathUtils.smoothstep(phase, profile.to - 0.15, profile.to);
      this.showDrillSpiral(dt, -0.18, 0, Math.PI / 2, profile.radius,
        profile.length * (0.40 + 0.60 * extend * retract), 29, this.rig.weapon);
      return;
    }
    const skill = this.committedSkill;
    if (skill?.hitbox.shape !== 'capsule') return;
    const phase = this.skillElapsed - this.skillStartup;
    const barrier = skill.projectileGuardDuration !== undefined && this.projectileGuardActive;
    const rising = skill.id === 'core_throw' && phase >= 0 && phase < 0.45;
    if (!barrier && !rising) return;
    const { range, radius, offsetY } = skill.hitbox;
    const localRadius = radius / this.combatScale;
    this.showDrillSpiral(dt, barrier ? (offsetY ?? 1.25 * this.combatScale) / this.combatScale : 0.55,
      barrier ? 0.6 : 0.72, rising ? -Math.PI * 0.46 : 0, localRadius,
      barrier ? range / this.combatScale - 0.6 : 3.4, barrier ? 27 : 20);
  }

  private showDrillSpiral(dt: number, height: number, forward: number, tilt: number, radius: number,
    length: number, speed: number, parent: THREE.Object3D = this.rig.root) {
    if (!this.drillSpiral) {
      this.drillSpiral = createSimonDrillSpiral();
    }
    const { root, strands } = this.drillSpiral;
    if (root.parent !== parent) parent.add(root);
    root.position.set(0, height, forward);
    root.rotation.x = tilt;
    root.scale.set(radius, radius, length);
    strands.rotation.z = (strands.rotation.z + dt * speed) % (Math.PI * 2);
    root.visible = true;
  }

  public playImpactReaction(response: ImpactResponse, yaw = this.yaw, releasePose?: readonly ComboPoseKey[]) {
    this.hitReaction = createHitReaction(response, this.velocity, yaw, this.state);
    this.hitRecoilTimer = this.hitReaction.duration;
    this.grabReleasePose = releasePose;
    if (response === 'hit') this.hitFlashTimer = M1_FEEL_TUNING.hitFlashSeconds;
    if (response === 'block') this.blockPulseTimer = this.hitReaction.duration;
    this.updateCombatReadabilityVisuals(0);
    if (releasePose) {
      animatePoseAt(this.rig, releasePose, 1, SIMULATION_STEP, 175);
    } else if ((this.state === 'hitstun' || this.state === 'block' || this.state === 'knockdown') &&
      !(this.state === 'knockdown' && this.onGround)) {
      applyHitReaction(this.rig, this.hitReaction, this.hitRecoilTimer, this.onGround, 0);
    }
  }

  private clearImpactReaction() {
    this.hitReaction = undefined;
    this.grabReleasePose = undefined;
    this.hitRecoilTimer = 0;
    this.hitFlashTimer = 0;
    this.blockPulseTimer = 0;
  }

  private updateCombatReadabilityVisuals(dt: number) {
    // 1. Hit Flash branco curto no defensor (respeita reduceFlashes)
    const shouldFlash = this.hitFlashTimer > 0 && !this.reduceFlashes;
    if (shouldFlash !== this.hitFlashApplied) {
      this.hitFlashApplied = shouldFlash;
      this.rig.body.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const lit = mat as THREE.MeshStandardMaterial & { emissive?: THREE.Color; emissiveIntensity?: number };
          if (!lit.emissive) continue;
          if (shouldFlash) {
            if (lit.userData.__origEmissiveHex === undefined) {
              lit.userData.__origEmissiveHex = lit.emissive.getHex();
              lit.userData.__origEmissiveIntensity = lit.emissiveIntensity ?? 1;
            }
            lit.emissive.setHex(0xffffff);
            if ('emissiveIntensity' in lit) lit.emissiveIntensity = M1_FEEL_TUNING.hitFlashIntensity;
          } else if (lit.userData.__origEmissiveHex !== undefined) {
            lit.emissive.setHex(lit.userData.__origEmissiveHex as number);
            if ('emissiveIntensity' in lit) lit.emissiveIntensity = lit.userData.__origEmissiveIntensity as number;
          }
        }
      });
    }

    // 3. Escudo 3D (Bloqueio crítico <= 25%, pulso de bloqueio, Invulnerabilidade, Super Armor e Contra-Ataque)
    if (this.guardShield) {
      const shieldMat = this.guardShield.material as THREE.MeshBasicMaterial;
      if (this.isBlocking) {
        this.guardShield.visible = true;
        const criticalGuard = this.guard <= this.maxGuard * 0.25;
        if (this.isParryWindowActive()) {
          shieldMat.color.setHex(0xfacc15);
          shieldMat.opacity = 0.44;
          this.guardShield.scale.setScalar(1.06);
        } else if (criticalGuard) {
          const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 26);
          shieldMat.color.setHex(0xef4444);
          shieldMat.opacity = 0.26 + pulse * 0.24;
          this.guardShield.scale.setScalar(1.0 + pulse * 0.08);
        } else if (this.blockPulseTimer > 0) {
          const t = this.blockPulseTimer / 0.14;
          shieldMat.color.setHex(0x7dd3fc);
          shieldMat.opacity = M1_FEEL_TUNING.guardPulseBaseOpacity + t * M1_FEEL_TUNING.guardPulsePeakAddition;
          this.guardShield.scale.setScalar(1.0 + t * 0.14);
        } else {
          shieldMat.color.setHex(0x38bdf8);
          shieldMat.opacity = 0.26;
          this.guardShield.scale.setScalar(1.0);
        }
      } else if (this.invulnTimer > 0) {
        this.guardShield.visible = true;
        shieldMat.color.setHex(0xe2e8f0);
        shieldMat.opacity = 0.2 + Math.sin(this.elapsed * 24) * 0.08;
        this.guardShield.scale.setScalar(1.03);
      } else if (this.projectileGuardActive || this.rebirthChannel) {
        this.guardShield.visible = true;
        shieldMat.color.setHex(0xf59e0b);
        shieldMat.opacity = 0.26 + Math.sin(this.elapsed * 18) * 0.08;
        this.guardShield.scale.setScalar(1.05);
      } else if (this.counterWindowTimer > 0) {
        this.guardShield.visible = true;
        shieldMat.color.setHex(0x38bdf8);
        shieldMat.opacity = 0.22 + Math.sin(this.elapsed * 24) * 0.08;
        this.guardShield.scale.setScalar(1.02);
      } else if (this.zoneTimer > 0) {
        this.guardShield.visible = true;
        shieldMat.color.setHex(0xf43f5e);
        shieldMat.opacity = 0.14 + Math.sin(this.elapsed * 18) * 0.06;
        this.guardShield.scale.setScalar(0.98);
      } else if (this.spiralLevel > 0) {
        this.guardShield.visible = true;
        shieldMat.color.setHex(this.spiralLevel >= 3 ? 0x6ee7b7 : 0x10b981);
        shieldMat.opacity = 0.08 + this.spiralLevel * 0.04 + Math.sin(this.elapsed * (14 + this.spiralLevel * 4)) * 0.04;
        this.guardShield.scale.setScalar(0.96 + this.spiralLevel * 0.02);
      } else if (this.quakePressureTimer > 0) {
        this.guardShield.visible = true;
        shieldMat.color.setHex(0xbae6fd);
        shieldMat.opacity = 0.13 + Math.sin(this.elapsed * 16) * 0.05;
        this.guardShield.scale.setScalar(1.0);
      } else {
        this.guardShield.visible = false;
        this.guardShield.scale.setScalar(1.0);
      }
    }

    // 4. Halo de Atordoamento / Guarda Quebrada / Recovery de Ultimate errada
    if (this.stunHalo) {
      const guardBroken = this.state === 'hitstun' && this.guard <= 0;
      const heavyStun = this.state === 'hitstun' && this.stateTimer > 0.52;
      const whiffedUlt = this.state === 'ultimate' && !this.pendingUltConfirmed &&
        this.skillElapsed >= this.skillStartup && this.stateTimer > 0.2;
      const showHalo = guardBroken || heavyStun || whiffedUlt;
      this.stunHalo.visible = showHalo;
      if (showHalo) {
        const mat = this.stunHalo.material as THREE.MeshBasicMaterial;
        mat.color.setHex(guardBroken ? 0xef4444 : 0xfacc15);
        this.stunHalo.position.y = 2.65 * this.combatScale;
        this.stunHalo.rotation.z += dt * 7.5;
        this.stunHalo.scale.setScalar(0.92 + Math.sin(this.elapsed * 18) * 0.12);
      }
    }
  }

  private animateRig(dt: number) {
    this.updateCombatReadabilityVisuals(dt);
    if (this.rig.insightEyes) this.rig.insightEyes.visible = this.hp > 0 &&
      (this.insightRemaining > 0 || (this.state === 'attack' && this.comboStep === 1 && this.predictiveM1));
    const foldedWings = this.state === 'skill' && this.activeSkillId === 'hebi_rebirth';
    const wingMotion = this.wingDashActive || this.hebi?.gliding ? -1
      : this.state === 'attack' ? Math.sin(this.attackElapsed * 19) : Math.sin(this.elapsed * 4) * 0.17;
    this.rig.updateHebiForm?.(this.stormGauge, this.hp > 0 && this.awakened, wingMotion, foldedWings);
    this.rig.updateMandaMarker?.(this.mandaMark, this.position, this.yaw, hebiUltTuning.manda.radius, this.skillElapsed);
    if (this.rig.updateHebiSkillVisuals) {
      const charging = this.chargeWindow !== undefined;
      const skilling = this.state === 'skill' && this.hp > 0;
      const mounted = skilling && this.activeSkillId === 'hebi_serpent_rush' && this.skillMotionActive;
      const chidoriFlash = skilling && (this.activeSkillId === 'hebi_onyx' || (this.activeSkillId === 'hebi_chidori' &&
        (charging || (!!this.releasedChargeTier && this.skillElapsed <= this.skillStartup + 0.12))));
      this.rig.updateHebiSkillVisuals(chidoriFlash, mounted, this.skillElapsed, this.activeSkillId === 'hebi_onyx');
      const pose = skilling || this.state === 'ultimate' ? hebiSkillPose(this.activeSkillId) : undefined;
      if (pose) {
        const phase = charging ? -0.35 : mounted ? 0.2 : skillPoseTime(this.skillElapsed, this.skillStartup);
        animatePoseAt(this.rig, pose, phase, dt);
        if (charging && this.velocity.lengthSq() > 0.25) {
          const swing = Math.sin(this.elapsed * 13) * 0.36;
          this.rig.leftLeg.rotation.x = swing;
          this.rig.rightLeg.rotation.x = -swing;
        }
        return;
      }
    }
    this.updateDrillSpiral(dt);
    const reworked = this.state === 'skill' && reworkedPose(this.activeSkillId);
    if (reworked) {
      const phase = skillPoseTime(this.skillElapsed, this.skillStartup);
      animatePoseAt(this.rig, reworked, phase, dt);
      const fists = this.rig.quakeFists;
      if (fists && this.activeSkillId === 'seaquake') {
        fists[1].visible = phase >= -0.4 && phase < seaquakeTiming.launch;
        fists[0].visible = phase >= seaquakeTiming.launch && phase < seaquakeTiming.launch + 0.14;
      }
      return;
    }
    const followup = this.config.ultimateSequence.baseFollowup;
    if (this.state === 'ultimate' && this.activeSkillId === 'ultimate_combo' && followup) {
      animatePoseAt(this.rig, followup.poses, skillPoseTime(this.skillElapsed, this.skillStartup), dt, 165);
      return;
    }
    const assistBlackFlash = this.activeSkillId === 'assist_black_flash';
    const choreography = this.state === 'skill' &&
      (itadoriSkillChoreography[assistBlackFlash ? 'black_flash' : this.activeSkillId] ??
        (this.config.id === 'gojo' ? gojoSkillChoreography[this.activeSkillId] : undefined));
    if (choreography) {
      const phase = skillPoseTime(this.skillElapsed, this.skillStartup);
      const assistOffset = assistBlackFlash ? SKILL_BEATS.flash : 0;
      animatePoseAt(this.rig, choreography.poses, phase < 0 ? phase : phase + assistOffset, dt, 165);
      return;
    }
    // Expressão facial dinâmica (neutral / attack / hit) + leitura visual de Wakeup/Counter
    const faceExpr = (this.state === 'hitstun' || this.state === 'knockdown' || this.state === 'captured')
      ? 'hit'
      : (this.state === 'attack' || this.state === 'skill' || this.state === 'ultimate' || this.state === 'awakening' || this.state === 'grab')
        ? 'attack'
        : 'neutral';
    this.rig.setFaceExpression?.(faceExpr);

    if (this.state === 'roll') {
      const { body, leftLeg, rightLeg, leftShin, rightShin, leftArm, rightArm } = this.rig;
      const phase = this.rollElapsed / rollTuning.duration;
      const tuck = Math.sin(Math.PI * phase);
      const angle = Math.PI * 2 * phase;
      body.rotation.set(Math.atan2(Math.sin(angle), Math.cos(angle)), 0, 0);
      body.position.y = 0.68 * (1 - Math.cos(angle)) - 0.16 * tuck;
      body.position.z = -0.68 * Math.sin(angle);
      leftLeg.rotation.x = rightLeg.rotation.x = -1.3 * tuck;
      leftShin.rotation.x = rightShin.rotation.x = 1.8 * tuck;
      leftArm.rotation.x = rightArm.rotation.x = -1.35 * tuck;
      stabilizeRigHips(this.rig, false);
      this.wasRollingVisual = true;
      return;
    }
    if (this.wasRollingVisual) {
      this.rig.body.position.set(0, 0, 0);
      this.rig.body.rotation.x = 0;
      this.wasRollingVisual = false;
    }
    const grab = this.grabStyle && FIGHTER_CONFIGS[this.grabStyle].grab;
    if (this.state === 'captured' && this.grabIsSkillCapture && this.grabStyle === 'sasuke') {
      animatePoseAt(this.rig, hebiCapturedPose, Math.min(1, this.grabElapsed / hebiTuning.predator.capture), dt);
      return;
    }
    if (grab && this.grabPhase && (this.state === 'grab' || this.state === 'captured')) {
      const keys = this.state === 'captured' ? grab.defender :
        this.grabPhase === 'attempt' ? grab.windup : this.grabPhase === 'throw' ? grab.attacker : grab.recovery;
      const duration = this.grabPhase === 'attempt' ? GRAB_STARTUP :
        this.grabPhase === 'throw' ? GRAB_THROW_DURATION : this.grabRecovery;
      if (this.grabPhase === 'recover' && this.grabRecovery === GRAB_WHIFF_RECOVERY) {
        animatePoseAt(this.rig, grab.windup, Math.max(0, 1 - this.grabElapsed / duration), dt);
      } else {
        animateComboPose(this.rig, keys, this.grabElapsed, 0, duration, dt);
      }
      stabilizeRigHips(this.rig, this.state === 'grab');
      return;
    }
    const poseKeys = this.state === 'attack' && this.comboStep > 0
      ? this.comboStepData()?.poseKeys
      : undefined;
    if (poseKeys?.length && this.config.id !== 'whitebeard') {
      animateComboPose(this.rig, poseKeys, this.attackElapsed, this.attackStartup, this.attackDuration, dt);
      stabilizeRigHips(this.rig, true);
      return;
    }

    const t = this.elapsed;
    const lerp = Math.min(1, dt * 16);
    const {
      body,
      head,
      leftArm,
      leftForearm,
      rightArm,
      rightForearm,
      leftLeg,
      leftShin,
      rightLeg,
      rightShin,
    } = this.rig;

    if (this.state !== 'block' && this.state !== 'skill' && this.state !== 'ultimate' && this.state !== 'awakening') {
      leftArm.rotation.y = THREE.MathUtils.lerp(leftArm.rotation.y, 0, lerp);
      rightArm.rotation.y = THREE.MathUtils.lerp(rightArm.rotation.y, 0, lerp);
      leftForearm.rotation.z = THREE.MathUtils.lerp(leftForearm.rotation.z, 0, lerp);
      rightForearm.rotation.z = THREE.MathUtils.lerp(rightForearm.rotation.z, 0, lerp);
      head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, 0, lerp);
      head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, 0, lerp);
      head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, 0, lerp);
    }

    if (this.config.m1ComboMode === 'finisherInput') {
      leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, 0, lerp);
      rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, 0, lerp);
    }

    if (this.state === 'skill' && this.activeSkillId === 'academy_lift') {
      const progress = THREE.MathUtils.clamp(this.skillElapsed / Math.max(0.1, this.skillStartup), 0, 1);
      const lift = THREE.MathUtils.smoothstep(progress, 0.12, 0.78);
      body.position.y = THREE.MathUtils.lerp(body.position.y, -0.12 + lift * 0.08, lerp);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.14 - lift * 0.22, lerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -2.35, lerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -2.35, lerp);
      leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, 0.24, lerp);
      rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, -0.24, lerp);
      leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -0.48, lerp);
      rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -0.48, lerp);
      leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, 0.24, lerp);
      rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.24, lerp);
      leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, -0.3, lerp);
      rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, -0.3, lerp);
      return;
    }

    // 1) Caído de costas estendido no chão (pivô do body fica nos pés em y=0, então y=0.28 mantém costas e cabeça rentes ao chão)
    if (this.state === 'knockdown' && this.onGround) {
      const floorLerp = Math.min(1, dt * 14);
      body.position.y = THREE.MathUtils.lerp(body.position.y, 0.28, floorLerp);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, -1.5, floorLerp);
      body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0, floorLerp);
      const roll = this.hitReaction ? this.hitReaction.side * this.hitRecoilTimer * 1.55 : 0;
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, 0.06 - roll, floorLerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, 0.25, floorLerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, 0.35, floorLerp);
      leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -0.2, floorLerp);
      rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -0.25, floorLerp);
      leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.22, floorLerp);
      leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.38, floorLerp);
      rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.08, floorLerp);
      rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.22, floorLerp);
      stabilizeRigHips(this.rig, false);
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
      stabilizeRigHips(this.rig, false);
      return;
    }

    if (this.state === 'hitstun' || this.state === 'knockdown' ||
      (this.state === 'block' && this.hitReaction?.kind === 'block' && this.hitRecoilTimer > 0)) {
      const reaction = this.hitReaction && this.hitRecoilTimer > 0
        ? this.hitReaction
        : createHitReaction(this.guard <= 0 && this.state === 'hitstun' ? 'guardBreak' : 'hit',
          this.velocity, this.yaw, this.state);
      if (this.grabReleasePose && reaction.duration - this.hitRecoilTimer < GRAB_RELEASE_POSE_DURATION) {
        animatePoseAt(this.rig, this.grabReleasePose, 1, dt, 175);
      } else {
        this.grabReleasePose = undefined;
        applyHitReaction(this.rig, reaction, this.hitRecoilTimer, this.onGround, dt);
      }
      return;
    }

    const isWhitebeard = this.config.id === 'whitebeard';
    const gait = this.onGround && (this.state === 'move' || this.state === 'idle')
      ? this.locomotionGait.sample(this.velocity, this.yaw, this.config.moveSpeed, isWhitebeard ? 8.4 : 14, dt)
      : undefined;

    if (isWhitebeard) {
      animateWhitebeardRig(
        this.rig,
        {
          state: this.state,
          gait,
          elapsed: this.elapsed,
          awakened: this.awakened,
          comboStep: this.comboStep,
          comboRoute: this.comboRoute,
          attackElapsed: this.attackElapsed,
          attackStartup: this.attackStartup,
          attackDuration: this.attackDuration,
          attackPoses: poseKeys,
          activeSkillId: this.activeSkillId,
          skillElapsed: this.skillElapsed,
          skillStartup: this.skillStartup,
          bisentoSpinning: this.bisentoSpinTimer > 0 || this.guestBisentoSpinning,
          bisentoQuakeStage2: this.pendingBisentoQuakeTimer > 0,
        },
        dt
      );
      stabilizeRigHips(this.rig, true);
      return;
    }
    const targetBodyY = this.config.id === 'gojo' && this.awakened ? 0.35 + Math.sin(t * 4) * 0.12 : 0;

    if (!gait) {
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, 0, lerp);
      leftLeg.rotation.z = THREE.MathUtils.lerp(leftLeg.rotation.z, 0, lerp);
      rightLeg.rotation.z = THREE.MathUtils.lerp(rightLeg.rotation.z, 0, lerp);
    }
    const locoCtx = {
      fighterId: this.config.id,
      elapsed: t,
      awakened: this.awakened,
      targetBodyY,
      dt,
      gait,
    };

    if (gait) {
      applyCharacterWalkPose(this.rig, locoCtx, gait);
    } else if (this.state === 'jump') {
      const ascending = this.velocity.y > 0;
      body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY, lerp);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, ascending ? -0.08 : 0.14, lerp);
      body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0, lerp);
      leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, ascending ? -0.7 : -0.38, lerp);
      rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.28, lerp);
      leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, ascending ? 0.85 : 0.52, lerp);
      rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.5, lerp);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -0.65, lerp);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -0.46, lerp);
      leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -1.1, lerp);
      rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -0.95, lerp);
    } else if (this.state === 'dash') {
      applyCharacterDashPose(this.rig, locoCtx);
    } else if (this.state === 'attack') {
      const dir = this.comboStep % 2 === 0 ? -1 : 1;
      const inStartup = this.attackElapsed < this.attackStartup;
      const isHeavyBrawler = !!this.config.frameData.heavyBrawler;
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
    } else if (this.state === 'awakening') {
      const surge = Math.min(1, this.skillElapsed / 0.22);
      const snap = Math.min(1, dt * 22);
      body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY - 0.06 + surge * 0.08, snap);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, -0.24, snap);
      body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0, snap);
      head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, -0.24, snap);
      head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, 0, snap);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -0.32, snap);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -0.32, snap);
      leftArm.rotation.y = THREE.MathUtils.lerp(leftArm.rotation.y, 0.24, snap);
      rightArm.rotation.y = THREE.MathUtils.lerp(rightArm.rotation.y, -0.24, snap);
      leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, -0.68, snap);
      rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, 0.68, snap);
      leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -1.08, snap);
      rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -1.08, snap);
      leftForearm.rotation.z = THREE.MathUtils.lerp(leftForearm.rotation.z, -0.18, snap);
      rightForearm.rotation.z = THREE.MathUtils.lerp(rightForearm.rotation.z, 0.18, snap);
      leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.34, snap);
      leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.56, snap);
      rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.34, snap);
      rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.52, snap);
    } else if (this.state === 'skill' || this.state === 'ultimate') {
      const activeSkill = this.activeSkills.find((s) => s.id === this.activeSkillId);
      const tags = activeSkill?.tags ?? [];
      const inWindup = this.skillElapsed < Math.max(0.08, this.skillStartup * 0.92);
      const snap = inWindup ? Math.min(1, dt * 18) : Math.min(1, dt * 28);
      const isDefense = tags.includes('counter') || tags.includes('defense');
      const isProjectile = tags.includes('projectile') || tags.includes('area-control');
      const isEngage = activeSkill?.category === 'engage' || tags.includes('mobility');

      if (this.state === 'ultimate') {
        const yawTarget = inWindup ? -0.68 : 0.64;
        body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY - (inWindup ? 0.12 : 0.04), snap);
        body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, inWindup ? -0.18 : 0.24, snap);
        body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, yawTarget, snap);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, inWindup ? 0.08 : -0.06, snap);
        head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, -yawTarget * 0.72, snap);
        rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, inWindup ? -2.25 : -1.52, snap);
        rightArm.rotation.y = THREE.MathUtils.lerp(rightArm.rotation.y, inWindup ? -0.35 : -0.24, snap);
        rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, inWindup ? -0.28 : -0.12, snap);
        rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, inWindup ? -0.68 : -0.18, snap);
        leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, inWindup ? -0.82 : 0.48, snap);
        leftArm.rotation.y = THREE.MathUtils.lerp(leftArm.rotation.y, inWindup ? 0.36 : 0.28, snap);
        leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, inWindup ? -0.16 : 0.32, snap);
        leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, inWindup ? -1.28 : -0.64, snap);
        leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, inWindup ? -0.28 : -0.52, snap);
        leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, inWindup ? 0.52 : 0.78, snap);
        rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, inWindup ? 0.32 : 0.48, snap);
        rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.46, snap);
      } else if (isDefense) {
        body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY - 0.16, snap);
        body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.12, snap);
        body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0.48, snap);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, 0.08, snap);
        head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, -0.36, snap);
        leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -1.08, snap);
        leftArm.rotation.y = THREE.MathUtils.lerp(leftArm.rotation.y, 0.44, snap);
        leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, -0.22, snap);
        leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -1.36, snap);
        rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, 0.28, snap);
        rightArm.rotation.y = THREE.MathUtils.lerp(rightArm.rotation.y, -0.24, snap);
        rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, -0.18, snap);
        rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -1.42, snap);
        leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.46, snap);
        leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.82, snap);
        rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.38, snap);
        rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.64, snap);
      } else if (isProjectile) {
        const yawTarget = inWindup ? -0.56 : 0.58;
        body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY - 0.08, snap);
        body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, inWindup ? -0.08 : 0.14, snap);
        body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, yawTarget, snap);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, 0.04, snap);
        head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, -yawTarget * 0.78, snap);
        rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, inWindup ? -0.65 : -1.54, snap);
        rightArm.rotation.y = THREE.MathUtils.lerp(rightArm.rotation.y, inWindup ? -0.55 : -0.22, snap);
        rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, inWindup ? -0.32 : -0.08, snap);
        rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, inWindup ? -1.25 : -0.14, snap);
        leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, inWindup ? -0.45 : 0.38, snap);
        leftArm.rotation.y = THREE.MathUtils.lerp(leftArm.rotation.y, 0.22, snap);
        leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, 0.24, snap);
        leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -0.92, snap);
        leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.36, snap);
        leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.62, snap);
        rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.34, snap);
        rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.44, snap);
      } else if (isEngage) {
        body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY - 0.14, snap);
        body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, inWindup ? 0.12 : 0.18, snap);
        body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, inWindup ? -0.32 : 0.36, snap);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, -0.18, snap);
        head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, inWindup ? 0.24 : -0.28, snap);
        rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, inWindup ? -0.55 : -1.38, snap);
        rightArm.rotation.y = THREE.MathUtils.lerp(rightArm.rotation.y, -0.28, snap);
        rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, -0.18, snap);
        rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, inWindup ? -1.18 : -0.32, snap);
        leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, 0.78, snap);
        leftArm.rotation.y = THREE.MathUtils.lerp(leftArm.rotation.y, 0.18, snap);
        leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, 0.28, snap);
        leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -0.58, snap);
        leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.54, snap);
        leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.86, snap);
        rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.58, snap);
        rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.52, snap);
      } else {
        const yawTarget = inWindup ? -0.72 : 0.78;
        body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY - 0.1, snap);
        body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, inWindup ? -0.16 : 0.26, snap);
        body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, yawTarget, snap);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, inWindup ? 0.06 : -0.08, snap);
        head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, -yawTarget * 0.68, snap);
        rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, inWindup ? -2.18 : -1.42, snap);
        rightArm.rotation.y = THREE.MathUtils.lerp(rightArm.rotation.y, inWindup ? -0.32 : -0.38, snap);
        rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, inWindup ? -0.26 : -0.18, snap);
        rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, inWindup ? -0.62 : -0.24, snap);
        leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, inWindup ? -0.75 : -0.45, snap);
        leftArm.rotation.y = THREE.MathUtils.lerp(leftArm.rotation.y, 0.32, snap);
        leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, 0.26, snap);
        leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -1.24, snap);
        leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.42, snap);
        leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.72, snap);
        rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.44, snap);
        rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.48, snap);
      }
    } else if (this.state === 'block') {
      // Guarda cruzada real com antebraços fechados em X na frente do peito/queixo
      const guardSnap = Math.min(1, dt * 24);
      body.position.y = THREE.MathUtils.lerp(body.position.y, targetBodyY - 0.16, guardSnap);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.14, guardSnap);
      body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0.34, guardSnap);
      head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, 0.14, guardSnap);
      head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, -0.22, guardSnap);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -1.16, guardSnap);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -1.02, guardSnap);
      leftArm.rotation.y = THREE.MathUtils.lerp(leftArm.rotation.y, -0.42, guardSnap);
      rightArm.rotation.y = THREE.MathUtils.lerp(rightArm.rotation.y, 0.42, guardSnap);
      leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, 0.36, guardSnap);
      rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, -0.36, guardSnap);
      leftForearm.rotation.x = THREE.MathUtils.lerp(leftForearm.rotation.x, -1.48, guardSnap);
      rightForearm.rotation.x = THREE.MathUtils.lerp(rightForearm.rotation.x, -1.42, guardSnap);
      leftForearm.rotation.z = THREE.MathUtils.lerp(leftForearm.rotation.z, 0.48, guardSnap);
      rightForearm.rotation.z = THREE.MathUtils.lerp(rightForearm.rotation.z, -0.48, guardSnap);
      leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.48, guardSnap);
      leftShin.rotation.x = THREE.MathUtils.lerp(leftShin.rotation.x, 0.88, guardSnap);
      rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0.38, guardSnap);
      rightShin.rotation.x = THREE.MathUtils.lerp(rightShin.rotation.x, 0.68, guardSnap);
    } else {
      applyCharacterIdlePose(this.rig, locoCtx);
    }

    stabilizeRigHips(this.rig, true);
  }
}

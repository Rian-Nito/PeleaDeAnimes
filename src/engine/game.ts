import { RoundMissionProgress, type StageMission } from './missions';
import * as THREE from 'three';
import { createCursedCut, createFlameArrow } from '../fighters/itadori/effectModels';
import { createHebiProjectile } from '../fighters/sasuke/visuals';
import { ActiveTowerStageRules, ComboRoute, FighterId, FighterLoadout, FighterSkin, MatchConfig, MatchMode, TowerModifierId, TrainingDummyMode } from '../types';
import { FIGHTER_CONFIGS, FIGHTER_LIST } from '../fighters/configs';
import { ARENA_RADIUS, buildArena } from '../rendering/arena';
import { CAMERA_FLANK_TUNING, DASH_FEEL_TUNING, GRAB_CAMERA_TUNING, MOVEMENT_TUNING, SIMULATION_STEP, SUPPORT_TUNING } from '../combat/combatTuning';
import { GRAB_RECOVERY, isGroundedGrabPair } from '../combat/grapple';
import { Fighter, CombatCallbacks } from '../combat/fighter';
import { applyFighterLoadout, buildFighterRig, FighterRig, getRigPower } from '../fighters/models';
import { createPowerMotif } from '../cosmetics/powerVisual';
import { animateWhitebeardRig } from '../fighters/whitebeard/animation';
import { FighterAI } from '../combat/ai';
import { AssistRescue, ASSIST_RESCUE_DURATION, planAssistRescue, type AssistRescuePath } from '../combat/assistRescue';
import { isDashStartEffect, VfxManager, type Projectile } from '../rendering/vfx';
import { LabRecording, type DummyInput } from '../lab/labRecording';
import { LabInputHistory } from '../lab/labInputHistory';
import { LabAnalysis, type LabMetric } from '../lab/labAnalysis';
import { LabMovement } from '../lab/labMovement';
import { LabCollisionViewer } from '../lab/labCollisionViewer';
import { CombatLab, LAB_SCENARIOS, type LabScenario, type LabCharges, type LabCounter, type LabHealth, type LabStorm, type LabWakeup } from '../lab/combatLab';
import { disposeObject3D } from '../rendering/vfxShaders';
import { gyroTuning } from '../fighters/gyro/config';
import { poseValkyrieRiderLegs } from '../fighters/gyro/model';
import { sound } from './audio';
import { FighterSnapshot, GuestAction, KirinCinematicSnapshot, NetManager, NetMessage, ProjectileSnapshot, StateSyncPayload } from './net';
import { DODGE_SNAPSHOT_WINDOW } from './fastCombat';
import { createAnimeComposer } from '../rendering/techArt';
import { GameSettings, loadSettings, resolveGraphicsProfile, triggerHaptic } from './settings';
import { formatBindLabel, type GameAction, KeybindMap, loadKeybinds } from './keybinds';
import { getPortraitUrl } from '../ui/portraits';
import { renderEventCard } from '../ui/tournamentPresentation';
import { ComboPractice, comboChallenges } from '../lab/comboChallenges';
import { EVENT_INTRO_SECONDS, FINISH_SECONDS, FINISH_VISUAL_RATE, MatchInputLog, MIRROR_PALETTES, type EventTeam } from './tournamentPresentation';
import { blankObservation } from './localProfile';
import { signatureSkills } from './missions';
import { observeCollisionTests, sphereHitboxIntersectsFighter, sweptFighterContact, sweptHitboxIntersectsFighter, sweptSphereContact } from '../combat/hitboxes';
import { TowerArenaHazards } from '../towers/arenaHazards';
import {
  ACADEMY_MAX_ASSIST_STACKS,
  ACADEMY_RANGED_DAMAGE_MULTIPLIER,
  ACADEMY_TOWER_ID,
  createAcademyDumbbell,
  getAcademyCombatModifiers,
} from '../towers/academy';
import { getTowerFighterModifier, TOWER_MODIFIERS } from '../towers/catalog';
import { advanceCameraHeading, CharacterMoveHeading, targetHeading } from '../combat/combatMovement';

const HP_PER_BAR = 600;
const ASSIST_RECHARGE_SECONDS = SUPPORT_TUNING.rechargeSeconds;
const ASSIST_BREAKER_COST = 2;
const ASSIST_ACTIVE_DURATION = SUPPORT_TUNING.activeDuration;
const ASSIST_MAX_DISTANCE = SUPPORT_TUNING.maxDistance;
const ASSIST_CHARGE_LIMIT = SUPPORT_TUNING.chargeLimit;
const ASSIST_HOLD_SWITCH_SECONDS = SUPPORT_TUNING.holdSwitchSeconds;
const SWITCH_NEUTRAL_COOLDOWN = SUPPORT_TUNING.switchNeutralCooldown;
const SWITCH_COMBO_COOLDOWN = SUPPORT_TUNING.switchComboCooldown;
const HP_BAR_GRADIENTS = [
  'linear-gradient(90deg, #dc2626, #f97316)', // Barra 1 (última): Vermelho-Laranja
  'linear-gradient(90deg, #eab308, #fde047)', // Barra 2: Amarelo
  'linear-gradient(90deg, #16a34a, #4ade80)', // Barra 3: Verde
  'linear-gradient(90deg, #0284c7, #38bdf8)', // Barra 4: Azul Ciano
  'linear-gradient(90deg, #7e22ce, #c084fc)', // Barra 5+: Roxo
];
const HP_PIP_COLORS = ['#ef4444', '#facc15', '#4ade80', '#38bdf8', '#c084fc'];

const WORLD_UP = new THREE.Vector3(0, 1, 0);

interface HudCache {
  lockonIndicator: HTMLElement | null;
  impactFrame: HTMLElement | null;
  speedlinesOverlay: HTMLElement | null;
  cinematicBanner: HTMLElement | null;
  cineStripe: HTMLElement | null;
  cineTag: HTMLElement | null;
  cineTitle: HTMLElement | null;
  cineQuote: HTMLElement | null;
  statusToast: HTMLElement | null;
  netPingPill: HTMLElement | null;
  trainingPanel: HTMLElement | null;
  comboDisplay: HTMLElement | null;
  comboNum: HTMLElement | null;
  comboDmg: HTMLElement | null;
  comboTimerRing: HTMLElement | null;
  comboMoveName: HTMLElement | null;
  matchTimer: HTMLElement | null;
  towerConditionHud: HTMLElement | null;
  towerConditionLabel: HTMLElement | null;
  towerConditionInfo: HTMLButtonElement | null;
  towerConditionDetails: HTMLElement | null;
  hotbarContainer: HTMLElement | null;
  slotAwaken: HTMLElement | null;
  slotUlt: HTMLElement | null;
  ultSlotName: HTMLElement | null;
  skillKeys: (HTMLElement | null)[];
  awakenKey: HTMLElement | null;
  ultKey: HTMLElement | null;
  p1AssistPortrait: HTMLElement | null;
  p2AssistPortrait: HTMLElement | null;
  p1AssistKey: HTMLElement | null;
  p2AssistKey: HTMLElement | null;
  p1Name: HTMLElement | null;
  p1Title: HTMLElement | null;
  p1Portrait: HTMLElement | null;
  p1HpFill: HTMLElement | null;
  p1HpUnder: HTMLElement | null;
  p1HpTrail: HTMLElement | null;
  p1HpText: HTMLElement | null;
  p1GyroStock: HTMLElement | null;
  p1HpPips: HTMLElement | null;
  p1GuardFill: HTMLElement | null;
  p1StormFill: HTMLElement | null;
  p1StormText: HTMLElement | null;
  p1AwakenBadge: HTMLElement | null;
  p1InsightBadge: HTMLElement | null;
  p1AtmosphereBadge: HTMLElement | null;
  p2Name: HTMLElement | null;
  p2Title: HTMLElement | null;
  p2Portrait: HTMLElement | null;
  p2HpFill: HTMLElement | null;
  p2HpUnder: HTMLElement | null;
  p2HpTrail: HTMLElement | null;
  p2HpText: HTMLElement | null;
  p2GyroStock: HTMLElement | null;
  p2HpPips: HTMLElement | null;
  p2GuardFill: HTMLElement | null;
  p2StormFill: HTMLElement | null;
  p2StormText: HTMLElement | null;
  p2AwakenBadge: HTMLElement | null;
  p2InsightBadge: HTMLElement | null;
  p2AtmosphereBadge: HTMLElement | null;
  skillNames: (HTMLElement | null)[];
  skillCds: (HTMLElement | null)[];
  tpLastHit: HTMLElement | null;
  tpMaxCombo: HTMLElement | null;
  tpDummyState: HTMLElement | null;
}

const LAB_INPUT_LABELS = {
  "moveUp": "↑",
  "moveDown": "↓",
  "moveLeft": "←",
  "moveRight": "→",
  "jump": "Pulo",
  "dash": "Dash",
  "attack": "M1",
  "block": "Guarda",
  "grab": "Agarrão",
  "skill1": "Skill 1",
  "skill2": "Skill 2",
  "skill3": "Skill 3",
  "skill4": "Skill 4",
  "assist": "Assistência",
  "switchLeader": "Trocar Líder",
  "awaken": "Despertar",
  "ultimate": "Golpe Supremo",
  "lockon": "Travar Mira"
} satisfies Record<keyof KeybindMap, string>;

export class BattleGame {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private postFx: ReturnType<typeof createAnimeComposer>;
  private vfx: VfxManager;
  private towerHazards: TowerArenaHazards;
  private abortController = new AbortController();
  private combatCallbacks: CombatCallbacks;
  private hud: HudCache;

  // Scratch vectors to avoid per-frame GC allocations
  private _camForward = new THREE.Vector3();
  private _camRight = new THREE.Vector3();
  private _moveDir = new THREE.Vector3();
  private freeMoveHeading = new CharacterMoveHeading();
  private labFreeMoveHeading = new CharacterMoveHeading();
  private _remoteMoveCopy = new THREE.Vector3();
  private _v1 = new THREE.Vector3();
  private _v2 = new THREE.Vector3();
  private _v3 = new THREE.Vector3();
  private _v4 = new THREE.Vector3();
  private _desiredPos = new THREE.Vector3();
  private _lookTarget = new THREE.Vector3();

  // HUD dirty-check cache
  private lastTimerText = '';
  private lastSpeedlinesVisible = false;
  private dashCameraFov = 0;
  private lastSkillNames = ['', '', '', ''];
  private lastSkillCdTexts = ['', '', '', ''];
  private lastUltSlotName = '';
  private lastPingText = '';
  private lastP1StormText = '';
  private lastP2StormText = '';
  private lastTpLastHit = '';
  private lastTpMaxCombo = '';
  private lastTpDummyState = '';

  private p1: Fighter | null = null;
  private p2: Fighter | null = null;
  private assistFighters: [Fighter | null, Fighter | null] = [null, null];
  private assistIds: [FighterId, FighterId] = ['whitebeard', 'gojo'];
  private assistActiveTimers: [number, number] = [0, 0];
  private assistCharges: [number, number] = [ASSIST_CHARGE_LIMIT, ASSIST_CHARGE_LIMIT];
  private assistRescue?: AssistRescue;
  private assistRecharge: [number, number] = [0, 0];
  private assistRechargeDelay: [number, number] = [0, 0];
  private teamSwapped: [boolean, boolean] = [false, false];
  private teamSwitchCooldown: [number, number] = [0, 0];
  private bufferedSwitchTimer: [number, number] = [0, 0];
  private bufferedAssistTimer: [number, number] = [0, 0];
  private p1Skins: [FighterSkin, FighterSkin] = ['default', 'default'];
  private p2Skins: [FighterSkin, FighterSkin] = ['default', 'default'];
  private assistHoldActive = false;
  private assistHoldElapsed = 0;
  private assistHoldConsumed = false;
  private academyAssistStacks: [number, number] = [0, 0];
  private academyDumbbells: [THREE.Group | null, THREE.Group | null] = [null, null];
  private guestAssist1TargetPos = new THREE.Vector3();
  private guestAssist2TargetPos = new THREE.Vector3();
  private guestAssist1TargetYaw = 0;
  private guestAssist2TargetYaw = 0;
  private debugVisible = false;
  private debugFrames = new LabAnalysis();
  private debugFrameSide = 0;
  private labSpeed = 1;
  private labPaused = false;
  private labStep = false;
  private labQueuedInputs: ({ code: string; held: Set<string> } | { releaseGuard: true } | { releaseSkill: number })[] = [];
  private debugRefresh = 0;
  private trainingStartDistance = Math.sqrt(512);
  private ai: FighterAI | null = null;
  private net: NetManager | null = null;
  private matchMode: MatchMode = 'ai';
  private localFighterSlot: 0 | 1 | null = 0;
  private netSyncAccum = 0;
  private pingAccum = 0;
  private netSeq = 0;
  private lastSyncSeq = -1;
  private guestInputSeq = 0;
  private dashNoticeSeq = 0;
  private readonly recentDashNotices = new Set<number>();
  private guestGuardPress = 0;
  private guestGuardHeld = false;
  private readonly lastRemoteInput = [-1, -1];
  private readonly lastRemoteDodge = [-1, -1];
  private readonly lastRemoteGuardPress = [0, 0];
  private onlineDisconnectPaused = false;
  private reconnectOverlay: HTMLDivElement | null = null;
  private remoteMoveVec = new THREE.Vector3();
  private remoteBlocking = false;
  private remoteGlideHeld = false;
  private remoteLockedOn = true;
  private remoteP1MoveVec = new THREE.Vector3();
  private remoteP1Blocking = false;
  private remoteP1GlideHeld = false;
  private remoteP1LockedOn = true;
  private guestP1TargetPos = new THREE.Vector3(-8, 0, 8);
  private guestP2TargetPos = new THREE.Vector3(8, 0, -8);
  private guestP1TargetYaw = 0;
  private guestP2TargetYaw = 0;
  private guestProjGeo = new THREE.SphereGeometry(1, 16, 16);
  private guestProjMeshes: THREE.Mesh[] = [];
  private guestProjStates: { id?: number; pos: THREE.Vector3; vel: THREE.Vector3; active: boolean }[] = [];

  // P2 combo tracking (for Online Guest HUD)
  private p2ComboCount = 0;
  private p2ComboDamage = 0;
  private p2ComboMove = '';
  private comboMoveName = '';
  private guestComboRatio = 1;

  // Training Mode state
  private dummyMode: TrainingDummyMode = 'stand';
  private comboPractice?: ComboPractice;
  private comboPracticeDummy?: TrainingDummyMode;
  private comboPracticeSlot = 0;
  private comboPracticeFighter?: FighterId;
  private comboPracticeReported = false;
  private profileObservation = blankObservation();
  private profileMatchStartedAt = 0;
  private profileMatchConfig?: Pick<MatchConfig, 'p1' | 'p2' | 'difficulty'>;
  public onTrainingDrill: (fighter: FighterId, drill: number) => void = () => {};

  public getProfileMatch() {
    return { startedAt: this.profileMatchStartedAt, observations: this.profileObservation, selection: this.profileMatchConfig };
  }
  private readonly eventIntroElement = document.getElementById('event-intro');
  private combatLab = new CombatLab();
  private readonly labRecording = new LabRecording();
  private readonly labDummyDirection = new THREE.Vector3();
  private labDummyLockedOn = true;
  private refreshRecordingPanel?: () => void;
  private readonly labInputs = new LabInputHistory();
  private labInputOverlay: HTMLElement | null = null;
  private labInputOptions: { enabled: boolean; side: 0 | 1; rejected: boolean } = { enabled: false, side: 0, rejected: false };
  private labAnalysis = new LabAnalysis();
  private labMovement = new LabMovement();
  private labViewer?: LabCollisionViewer;
  private labVolumes = { hitboxes: false, hurtboxes: false, sweeps: false };
  private labDataElement: HTMLElement | null = null;
  private labSelectedMetrics = new Set<LabMetric>(['contact', 'combo']);
  private labShowData = false;
  private labPosition: 'center' | 'wall' = 'center';
  private labPositionState: 'ground' | 'air' | 'down' = 'ground';
  private labSwapPositions = false;
  private savedLabPosition?: {
    p1: THREE.Vector3; p2: THREE.Vector3; p2State: 'ground' | 'air' | 'down';
  };
  private trainingZeroCd = false;
  private trainingPanelVisible = false;
  private matchMenuOpen = false;
  private readonly menuReleasedSkills = new Set<number>();
  private guestSkillInputMask: number | undefined;
  private assistViews: Array<{ status: HTMLElement | null; image: HTMLImageElement | null; breaker: HTMLElement | null }> = [];
  private lastHudSkillStates = ['', '', '', ''];
  private trainingMaxComboDmg = 0;
  private trainingLastHitText = '—';
  private dummyActionTimer = 0;
  private dummyWasInHitstun = false;

  private keys = new Set<string>();
  private readonly guidedPointer = new THREE.Vector2();
  private readonly guidedRay = new THREE.Raycaster();

  private guideDirection(out: THREE.Vector3) {
    this.guidedRay.setFromCamera(this.guidedPointer, this.camera);
    return out.copy(this.guidedRay.ray.direction);
  }
  private keybinds: KeybindMap = loadKeybinds();
  private lockedOn = true;
  private camYaw = 0;
  private lockCameraHeading: number | null = null;
  private grabCamera?: { attacker: Fighter; id: number; heading: number; side: number; weight: number };

  private running = false;
  private matchEnded = false;
  private matchTime = 180;
  private roundNumber = 1;
  private p1Rounds = 0;
  private roundMission?: RoundMissionProgress;
  private p2Rounds = 0;
  private roundTransitionTimer = 0;
  private eventIntro = false;
  private tournamentPresentation = false;
  private finishTimer = 0;
  private finishLoser?: Fighter;
  private readonly finishOrigin = new THREE.Vector3();
  private readonly finishDrift = new THREE.Vector3();
  private eventLog?: MatchInputLog;
  private towerAnomalyElapsed = 0;
  private mirrorMovementInverted = false;
  private elasticGravityLow = true;
  private stormShuffleTimer = 18;
  private stormShuffleWarned = false;
  private lastCountdownStage = '';
  private roundHudEl: HTMLElement | null = null;
  private hitstopTimer = 0;
  private koTimeoutId: number | null = null;
  private shakeIntensity = 0;
  private shakeTime = 0;
  private readonly cameraShakeOffset = new THREE.Vector3();
  private readonly unshakenPosition = new THREE.Vector3();

  private cinematicTimer = 0;
  private cinematicDuration = 1.15;
  private cinematicMode: 'awakening' | 'ultimate' = 'awakening';
  private cinematicFocus: Fighter | null = null;
  private comboCameraHold = 0;
  private comboCameraBlend = 0;
  private comboCameraSide = 1;
  private impactFrameTimer = 0;
  private fovKick = 0;
  private camLookTarget = new THREE.Vector3(0, 2, 0);
  private camSmoothedAirY = 0;

  private comboCount = 0;
  private comboDamage = 0;
  private comboTimer = 0;

  private p1HpTrail = 2400;
  private p2HpTrail = 3000;
  private p1LastBarCount = -1;
  private p2LastBarCount = -1;
  private toastTimer = 0;

  private lastTime = performance.now();
  private simulationAccumulator = 0;
  private readonly previousRenderPositions = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly previousRenderYaws = [0, 0];
  private localRenderReady = false;
  private rafId = 0;

  // Live 3D Character Select Showcase Stage (Storm 4 / Sparking! Zero style)
  private showcaseGroup = new THREE.Group();
  private showcaseP1Skin: FighterSkin = 'default';
  private showcaseP2Skin: FighterSkin = 'default';
  private showcaseP1Rig: FighterRig | null = null;
  private showcaseP2Rig: FighterRig | null = null;
  private showcaseP1Id: FighterId | null = null;
  private showcaseP2Id: FighterId | null = null;
  private showcaseAwaken = false;
  private showcaseElapsed = 0;
  private showcaseP1Flash = 0;
  private showcaseP2Flash = 0;
  private titleStageMode = false;
  private reducedEffects = false;
  private usePostFx = true;
  private maxPixelRatio = 2;
  private reduceFlashes = false;
  private reduceMotion = false;
  private hapticsEnabled = true;
  private analogMove = { x: 0, y: 0 };
  public onTouchReset?: () => void;
  private p1PedestalRing!: THREE.Mesh;
  private p2PedestalRing!: THREE.Mesh;
  private armoryFocusId: FighterId | null = null;
  private armoryFocusSide: 'p1' | 'p2' = 'p1';
  private armorySpinYaw = 0;
  private armoryZoom = false;
  private armoryMountPreview = false;
  private armoryBallPreview = false;
  private armoryDetail?: 'hands' | 'face';
  private armoryDragging = false;
  private armoryLastMouseX = 0;

  private onMatchEndCallback: (winnerName: string, subtitle: string, winnerSlot: 0 | 1) => void;
  private onMatchMenuRequest: (trainingOptions?: boolean) => void;

  constructor(
    canvas: HTMLCanvasElement,
    onMatchEnd: (winnerName: string, subtitle: string, winnerSlot: 0 | 1) => void,
    onMatchMenuRequest: (trainingOptions?: boolean) => void,
    net?: NetManager
  ) {
    this.canvas = canvas;
    this.onMatchEndCallback = onMatchEnd;
    this.onMatchMenuRequest = onMatchMenuRequest;
    this.net = net ?? null;

    this.hud = this.cacheHudElements();
    this.createReconnectOverlay();
    this.updateKeybindHud();
    this.combatCallbacks = this.createCombatCallbacks();

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.towerHazards = new TowerArenaHazards(this.scene);
    this.camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 260);
    this.camera.position.set(0, 2.55, 12.6);

    buildArena(this.scene);
    this.initShowcaseStage();
    this.postFx = createAnimeComposer(this.renderer, this.scene, this.camera);
    this.vfx = new VfxManager(this.scene);
    this.applySettings(loadSettings());
    this.vfx.onFxSpawn = (payload) => {
      if (this.matchMode === 'online_host' && this.net) {
        const notice = isDashStartEffect(payload) ? this.publishDashNotice(payload) : undefined;
        const fxMsg: NetMessage = { type: 'event_fx', ...payload, ...notice };
        this.net.send(fxMsg);
        this.net.broadcastSpectators?.(fxMsg);
      }
    };

    this.bindEvents();
    this.bindTrainingUi();
    this.loop();
  }

  private cacheHudElements(): HudCache {
    const byId = (id: string) => document.getElementById(id);
    return {
      lockonIndicator: byId('lockon-indicator'),
      impactFrame: byId('impact-frame'),
      speedlinesOverlay: byId('speedlines-overlay'),
      cinematicBanner: byId('cinematic-banner'),
      cineStripe: byId('cine-stripe'),
      cineTag: byId('cine-tag'),
      cineTitle: byId('cine-title'),
      cineQuote: byId('cine-quote'),
      statusToast: byId('status-toast'),
      netPingPill: byId('net-ping-pill'),
      trainingPanel: byId('training-panel'),
      comboDisplay: byId('combo-display'),
      comboNum: byId('combo-num'),
      comboDmg: byId('combo-dmg'),
      comboTimerRing: byId('combo-timer-ring'),
      comboMoveName: byId('combo-move-name'),
      matchTimer: byId('match-timer'),
      towerConditionHud: byId('tower-condition-hud'),
      towerConditionLabel: byId('tower-condition-label'),
      towerConditionInfo: byId('tower-condition-info') as HTMLButtonElement | null,
      towerConditionDetails: byId('tower-condition-details'),
      hotbarContainer: document.querySelector('.hotbar-container'),
      slotAwaken: byId('slot-awaken'),
      slotUlt: byId('slot-ult'),
      ultSlotName: byId('ult-slot-name'),
      skillKeys: [byId('skill-key-0'), byId('skill-key-1'), byId('skill-key-2'), byId('skill-key-3')],
      awakenKey: byId('awaken-key'),
      ultKey: byId('ult-key'),
      p1AssistPortrait: byId('p1-assist-portrait'),
      p2AssistPortrait: byId('p2-assist-portrait'),
      p1AssistKey: byId('p1-assist-key'),
      p2AssistKey: byId('p2-assist-key'),
      p1Name: byId('p1-name'),
      p1Title: byId('p1-title'),
      p1Portrait: byId('p1-portrait'),
      p1HpFill: byId('p1-hp-fill'),
      p1HpUnder: byId('p1-hp-under'),
      p1HpTrail: byId('p1-hp-trail'),
      p1HpText: byId('p1-hp-text'),
      p1GyroStock: byId('p1-gyro-stock'),
      p1HpPips: byId('p1-hp-pips'),
      p1GuardFill: byId('p1-guard-fill'),
      p1StormFill: byId('p1-storm-fill'),
      p1StormText: byId('p1-storm-text'),
      p1AwakenBadge: byId('p1-awaken-badge'),
      p1InsightBadge: byId('p1-insight-badge'),
      p1AtmosphereBadge: byId('p1-atmosphere-badge'),
      p2Name: byId('p2-name'),
      p2Title: byId('p2-title'),
      p2Portrait: byId('p2-portrait'),
      p2HpFill: byId('p2-hp-fill'),
      p2HpUnder: byId('p2-hp-under'),
      p2HpTrail: byId('p2-hp-trail'),
      p2HpText: byId('p2-hp-text'),
      p2GyroStock: byId('p2-gyro-stock'),
      p2HpPips: byId('p2-hp-pips'),
      p2GuardFill: byId('p2-guard-fill'),
      p2StormFill: byId('p2-storm-fill'),
      p2StormText: byId('p2-storm-text'),
      p2AwakenBadge: byId('p2-awaken-badge'),
      p2InsightBadge: byId('p2-insight-badge'),
      p2AtmosphereBadge: byId('p2-atmosphere-badge'),
      skillNames: [byId('skill-name-0'), byId('skill-name-1'), byId('skill-name-2'), byId('skill-name-3')],
      skillCds: [byId('skill-cd-0'), byId('skill-cd-1'), byId('skill-cd-2'), byId('skill-cd-3')],
      tpLastHit: byId('tp-last-hit'),
      tpMaxCombo: byId('tp-max-combo'),
      tpDummyState: byId('tp-dummy-state'),
    };
  }

  public setKeybinds(next: KeybindMap) {
    this.keybinds = { ...next };
    this.updateKeybindHud();
  }

  private updateKeybindHud() {
    const skillActions = ['skill1', 'skill2', 'skill3', 'skill4'] as const;
    skillActions.forEach((action, index) => {
      const keyEl = this.hud?.skillKeys[index];
      if (keyEl) keyEl.textContent = formatBindLabel(this.keybinds[action]);
    });
    if (this.hud?.awakenKey) this.hud.awakenKey.textContent = formatBindLabel(this.keybinds.awaken);
    if (this.hud?.ultKey) this.hud.ultKey.textContent = formatBindLabel(this.keybinds.ultimate);
    if (this.hud?.p1AssistKey) this.hud.p1AssistKey.textContent = formatBindLabel(this.keybinds.assist);
    if (this.hud?.p2AssistKey) this.hud.p2AssistKey.textContent = formatBindLabel(this.keybinds.assist);
  }

  /** Builds glowing P1/P2 floor pedestals for the live 3D Character Select stage! */
  private initShowcaseStage() {
    const makeRing = (color: number, x: number) => {
      const g = new THREE.Group();
      g.position.set(x, 0.03, 3.5);
      const outer = new THREE.Mesh(
        new THREE.RingGeometry(1.15, 1.42, 40),
        new THREE.MeshBasicMaterial({
          color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      outer.rotation.x = -Math.PI / 2;
      const inner = new THREE.Mesh(
        new THREE.CircleGeometry(1.14, 36),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      inner.rotation.x = -Math.PI / 2;
      g.add(outer, inner);
      this.showcaseGroup.add(g);
      return outer;
    };
    this.p1PedestalRing = makeRing(0x38bdf8, -2.15);
    this.p2PedestalRing = makeRing(0xf43f5e, 2.15);
    this.scene.add(this.showcaseGroup);
  }

  public setArmoryFocus(fighterId: FighterId | null, side: 'p1' | 'p2' = 'p1') {
    if (this.armoryFocusId !== fighterId || this.armoryFocusSide !== side) {
      this.armorySpinYaw = 0;
      if (!this.running) this.vfx.clear();
    }
    this.armoryFocusId = fighterId;
    this.armoryFocusSide = side;
    if (!fighterId) this.setArmoryPreview(false, false);
  }

  public setArmoryPreview(zoom: boolean, mount: boolean, ball = false, detail?: 'hands' | 'face') {
    this.armoryZoom = zoom;
    this.armoryMountPreview = mount;
    this.armoryBallPreview = ball;
    this.armoryDetail = detail;
  }

  public playArmoryAwakeningEffect() {
    if (this.running || !this.armoryFocusId) return;
    const rig = this.armoryFocusSide === 'p1' ? this.showcaseP1Rig : this.showcaseP2Rig;
    if (!rig) return;
    const color = FIGHTER_CONFIGS[this.armoryFocusId].awakening.colorHex;
    this.vfx.spawnShockwave(rig.root.position, color, 2.6, .36);
    this.vfx.spawnHitSparks(rig.root.position.clone().add(new THREE.Vector3(0, 1.7, 0)), color, 13);
    this.vfx.spawnPowerCue('awakening_power', rig.root.position, getRigPower(rig));
  }

  public playArmoryPowerPreview() {
    if (this.running || !this.armoryFocusId) return;
    const rig = this.armoryFocusSide === 'p1' ? this.showcaseP1Rig : this.showcaseP2Rig;
    if (!rig) return;
    this.vfx.clear();
    const power = getRigPower(rig);
    const origin = rig.root.position.clone().add(new THREE.Vector3(0, 1.6, 1.25));
    this.vfx.withPower(power, () => {
      switch (rig.fighterId) {
        case 'whitebeard': this.vfx.spawnQuakeCrack(origin, 1.65); break;
        case 'itadori':
          if (rig.awakened) this.vfx.spawnCursedCuts(origin, .35, 1.9, 1);
          else this.vfx.spawnDivergentEcho(origin, .35, .62);
          break;
        case 'gyro': this.vfx.spawnGyroSpinStrike(origin, .5, rig.awakened ? 0xfacb57 : 0x56d69a, 1.1); break;
        case 'simon': this.vfx.spawnPowerSample(origin, .68, 0x55e7a3, power); break;
        case 'gojo':
          for (const [x, y, color] of [[-.66, -.30, 0x38bdf8], [.66, -.30, 0xf43f5e], [0, .42, 0xb67cff]]) {
            this.vfx.spawnPowerSample(origin.clone().add(new THREE.Vector3(x, y, 0)), .46, color, power);
          }
          break;
      }
    });
  }

  public rotateArmoryPreview() {
    this.armorySpinYaw += Math.PI / 2;
  }

  public setTitleStageMode(active: boolean) {
    this.titleStageMode = active;
  }

  public setReducedEffects(reduced: boolean) {
    this.reducedEffects = reduced;
    this.reduceMotion = reduced;
    this.vfx?.setReduceMovement(reduced);
  }

  public applySettings(settings: GameSettings) {
    const profile = resolveGraphicsProfile(settings.graphics);
    this.maxPixelRatio = profile.maxPixelRatio;
    this.usePostFx = profile.postFx;
    this.reduceFlashes = settings.reduceFlashes;
    this.reduceMotion = settings.reduceMotion;
    this.reducedEffects = settings.reduceMotion;
    this.hapticsEnabled = settings.haptics;
    this.vfx?.setParticleScale(profile.particleScale);
    this.vfx?.setReduceContactFlashes(this.reduceFlashes);
    this.vfx?.setReduceMovement(this.reduceMotion);

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const width = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const height = typeof window !== 'undefined' ? window.innerHeight : 720;
    this.renderer.setPixelRatio(Math.min(dpr, this.maxPixelRatio));
    this.renderer.setSize(width, height);
    this.postFx.resize(width, height);

    const shadowChanged = this.renderer.shadowMap.enabled !== profile.shadows;
    this.renderer.shadowMap.enabled = profile.shadows;
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.DirectionalLight && obj.castShadow) {
        if (obj.shadow.mapSize.width !== profile.shadowMapSize) {
          obj.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
          obj.shadow.map?.dispose();
          obj.shadow.map = null;
        }
      }
    });
    if (shadowChanged || profile.shadows) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.p1) this.p1.reduceFlashes = this.reduceFlashes;
    if (this.p2) this.p2.reduceFlashes = this.reduceFlashes;
    if (this.reduceFlashes) {
      this.impactFrameTimer = 0;
      this.hud.impactFrame?.classList.add('hidden');
    }
  }

  public setAnalogMove(x: number, y: number) {
    if (this.matchMenuOpen) return;
    this.analogMove.x = Math.max(-1, Math.min(1, x));
    this.analogMove.y = Math.max(-1, Math.min(1, y));
  }

  public triggerActionDown(action: GameAction) {
    if (this.matchMenuOpen) return;
    const code = this.keybinds[action];
    if (!code) return;
    if (action.startsWith('move')) {
      this.keys.add(code);
      return;
    }
    this.handleActionDown(code);
  }

  public triggerActionUp(action: GameAction) {
    const code = this.keybinds[action];
    if (!code) return;
    this.handleActionUp(code);
  }

  public isMatchRunning(): boolean {
    return this.running && !this.matchEnded && !this.onlineDisconnectPaused && this.p1 !== null && this.p2 !== null;
  }

  public canOpenMatchMenu(): boolean {
    return this.running && !this.matchEnded;
  }

  public getMatchMenuFighter() {
    const fighter = this.localFighterSlot === 1 ? this.p2 : this.p1;
    return fighter ? { id: fighter.config.id, awakened: fighter.awakened } : null;
  }

  public setStageMission(mission?: StageMission) {
    this.roundMission = mission ? new RoundMissionProgress(mission) : undefined;
    this.syncStageMission();
  }

  public stageMissionCompleted() {
    return this.roundMission?.completed === true;
  }

  private syncStageMission() {
    const label = document.getElementById('tower-stage-mission');
    if (!label) return;
    const progress = this.roundMission;
    label.hidden = !progress;
    if (!progress) return;
    const status = progress.completed ? 'Concluído'
      : progress.count >= progress.mission.goal ? 'Vença este round'
        : `${progress.count}/${progress.mission.goal}`;
    label.textContent = `${progress.mission.label} · ${status}`;
  }

  public setTrainingOptionsVisible(visible: boolean) {
    this.trainingPanelVisible = visible;
    if (visible) this.updateComboChallengePicker();
    this.syncTrainingPanel();
  }

  private updateComboChallengePicker() {
    const picker = document.querySelector<HTMLSelectElement>('#lab-combo-select');
    if (!picker || !this.p1) return;
    const skill = this.p1.config.skills[0];
    picker.replaceChildren(...comboChallenges(skill.hudName ?? skill.name)
      .map((challenge, index) => new Option(challenge.title, String(index))));
    picker.value = String(this.comboPracticeSlot);
  }

  public startComboChallenge(index: number) {
    if (this.matchMode !== 'training' || !this.running || !this.p1) return false;
    this.resetTrainingPositions();
    if (!this.p1) return false;
    const technique = this.p1.config.skills[0];
    const challenge = comboChallenges(technique.hudName ?? technique.name)[index];
    if (!challenge) return false;
    this.comboPracticeDummy ??= this.dummyMode;
    this.dummyMode = 'stand';
    this.p2?.setBlocking(false);
    this.labPaused = false;
    this.syncLabClock();
    this.resetPracticePositions(2.2);
    this.comboPracticeSlot = index;
    this.comboPracticeFighter = this.p1.config.id;
    this.comboPracticeReported = false;
    this.comboPractice = new ComboPractice(challenge, technique.id);
    this.syncComboChallenge();
    return true;
  }

  public stopComboChallenge() {
    this.comboPractice = undefined;
    this.comboPracticeFighter = undefined;
    if (this.comboPracticeDummy !== undefined) this.dummyMode = this.comboPracticeDummy;
    this.comboPracticeDummy = undefined;
    this.syncComboChallenge();
  }

  private syncComboChallenge() {
    const banner = document.getElementById('lab-combo-status');
    if (!banner) return;
    const drill = this.comboPractice;
    banner.hidden = !drill;
    if (!drill) return;
    if (drill.completed && this.comboPracticeFighter && !this.comboPracticeReported) {
      this.comboPracticeReported = true;
      this.onTrainingDrill(this.comboPracticeFighter, this.comboPracticeSlot);
    }
    const attack = formatBindLabel(this.keybinds.attack);
    const hint = drill.next === 'skill' ? `Use a técnica em ${formatBindLabel(this.keybinds.skill1)}.`
      : drill.next === 'switch' ? `Troque com ${formatBindLabel(this.keybinds.switchLeader)}.`
        : drill.next === 'followup' ? `Continue com outro ataque em ${attack}.` : `Acerte um ataque em ${attack}.`;
    banner.textContent = `${drill.challenge.title} · ${drill.completed ? 'Concluído' : hint}`;
  }

  public resetTrainingFromMenu() {
    if (this.matchMode === 'training' && this.running) this.resetTrainingPositions();
  }

  public setMatchMenuOpen(open: boolean) {
    if (open === this.matchMenuOpen) return;
    const online = this.isOnlineMatchActive();
    const fighter = this.localFighterSlot === 1 ? this.p2 : this.p1;
    this.matchMenuOpen = open;
    if (open) {
      for (const code of this.keys) {
        const slot = this.skillSlotForCode(code);
        if (slot !== -1 && fighter?.activeSkills[slot].charge) this.menuReleasedSkills.add(slot);
      }
      this.keys.clear();
      this.analogMove.x = this.analogMove.y = 0;
      this.assistHoldActive = this.assistHoldConsumed = false;
      this.assistHoldElapsed = 0;
      this.labInputs.releaseAll(0);
      this.labRecording.releaseInputs();
      this.onTouchReset?.();
      if (!online) sound.setMatchPaused(true);
    }
    if (online || !open) {
      if (!this.isSpectatorView) {
        for (const slot of this.menuReleasedSkills) {
          if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'skill_release', slot });
          else if (this.matchMode === 'training' && this.labPaused) this.labQueuedInputs.push({ releaseSkill: slot });
          else fighter?.releaseSkill(slot);
        }
        if (this.matchMode === 'online_guest') this.sendGuestInputNow(false);
        else if (this.matchMode === 'training' && this.labPaused) this.labQueuedInputs.push({ releaseGuard: true });
        else fighter?.setBlocking(false);
      }
      this.menuReleasedSkills.clear();
    }
    if (!open) {
      this.lastTime = performance.now();
      sound.setMatchPaused(false);
    }
  }

  public isRoundTransitioning(): boolean {
    return this.roundTransitionTimer > 0;
  }

  public getLocalTouchHudState() {
    const local = this.matchMode === 'online_guest' ? this.p2 : this.p1;
    const slot = this.matchMode === 'online_guest' ? 1 : 0;
    if (!local || !this.running) return null;
    const skills = local.activeSkills.map((s, idx) => ({
      name: s.hudName ?? s.name,
      cooldown: Math.max(0, local.skillCooldowns[idx] ?? 0),
    }));
    const storm = local.stormGauge;
    const awakened = local.awakened;
    const canAwaken = !awakened && !local.config.formsPending && storm >= 100;
    const ultCost = local.config.splitStormUltimates
      ? (awakened ? 0 : local.config.splitStormUltimates.standardCost)
      : (awakened ? 0 : 100);
    const canUltimate = !local.config.ultimatesPending && (awakened || storm >= ultCost);
    const assistCharges = this.assistCharges[slot] ?? 0;
    const assistNextSec = assistCharges < ASSIST_CHARGE_LIMIT
      ? Math.max(0, Math.ceil(ASSIST_RECHARGE_SECONDS - (this.assistRecharge[slot] ?? 0)))
      : 0;
    return {
      skills,
      storm,
      awakened,
      canAwaken,
      canUltimate,
      assistCharges,
      assistNextSec,
      blocking: local.state === 'block',
    };
  }

  private renderScene() {
    const intro = this.eventIntroElement;
    const hideIntro = !this.running || !this.eventIntro;
    if (intro && intro.hidden !== hideIntro) intro.hidden = hideIntro;
    if (this.usePostFx) this.postFx.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  public downloadEventLog() {
    if (!this.eventLog || !this.matchEnded) return;
    const file = new Blob([this.eventLog.serialize()], { type: 'application/json' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'pelea-registro-de-inputs.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  public hasEventLog() { return this.eventLog !== undefined; }

  private startDramaticFinish(loser: Fighter) {
    this.finishTimer = FINISH_SECONDS;
    this.finishLoser = loser;
    this.finishOrigin.copy(loser.rig.root.position);
    this.finishDrift.copy(loser.velocity).clampLength(0, 9);
    const banner = document.getElementById('event-finish');
    if (banner) banner.hidden = false;
  }

  private clearDramaticFinish() {
    this.finishTimer = 0;
    this.finishLoser = undefined;
    const banner = document.getElementById('event-finish');
    if (banner) banner.hidden = true;
  }

  public setMenuShowcase(
    p1Id: FighterId,
    p2Id: FighterId,
    awakenPreview = false,
    p1Skin: FighterSkin = 'default',
    p2Skin: FighterSkin = 'default',
    p1Loadout?: FighterLoadout,
    p2Loadout?: FighterLoadout
  ) {
    const p1Changed = this.showcaseP1Id !== p1Id || this.showcaseP1Skin !== p1Skin;
    const p2Changed = this.showcaseP2Id !== p2Id || this.showcaseP2Skin !== p2Skin;
    this.showcaseAwaken = awakenPreview;

    if (p1Changed) {
      if (this.showcaseP1Rig) {
        this.showcaseGroup.remove(this.showcaseP1Rig.root);
        disposeObject3D(this.showcaseP1Rig.root);
      }
      const cfg1 = FIGHTER_CONFIGS[p1Id];
      this.showcaseP1Rig = buildFighterRig(cfg1.id, cfg1.scale, p1Skin);
      this.showcaseP1Rig.root.position.set(-2.15, 0, 3.5);
      this.showcaseP1Rig.root.rotation.y = 0.42;
      this.showcaseGroup.add(this.showcaseP1Rig.root);
      this.showcaseP1Id = p1Id;
      this.showcaseP1Skin = p1Skin;
      this.showcaseP1Flash = 0.45;
      if (!this.running && this.vfx) {
        this.vfx.spawnShockwave(new THREE.Vector3(-2.15, 0.05, 3.5), cfg1.accentHex, 3.6, 0.35);
        this.vfx.spawnHitSparks(new THREE.Vector3(-2.15, 1.5, 3.5), cfg1.accentHex, 12);
      }
    }

    if (p2Changed) {
      if (this.showcaseP2Rig) {
        this.showcaseGroup.remove(this.showcaseP2Rig.root);
        disposeObject3D(this.showcaseP2Rig.root);
      }
      const cfg2 = FIGHTER_CONFIGS[p2Id];
      this.showcaseP2Rig = buildFighterRig(cfg2.id, cfg2.scale, p2Skin);
      this.showcaseP2Rig.root.position.set(2.15, 0, 3.5);
      this.showcaseP2Rig.root.rotation.y = -0.42;
      this.showcaseGroup.add(this.showcaseP2Rig.root);
      this.showcaseP2Id = p2Id;
      this.showcaseP2Skin = p2Skin;
      this.showcaseP2Flash = 0.45;
      if (!this.running && this.vfx) {
        this.vfx.spawnShockwave(new THREE.Vector3(2.15, 0.05, 3.5), cfg2.accentHex, 3.6, 0.35);
        this.vfx.spawnHitSparks(new THREE.Vector3(2.15, 1.5, 3.5), cfg2.accentHex, 12);
      }
    }

    if (this.showcaseP1Rig) {
      this.showcaseP1Rig.root.visible = !this.armoryFocusId || this.armoryFocusSide === 'p1';
      applyFighterLoadout(this.showcaseP1Rig, p1Loadout);
      this.showcaseP1Rig.setAwakened(awakenPreview && !FIGHTER_CONFIGS[p1Id].formsPending);
    }
    if (this.showcaseP2Rig) {
      this.showcaseP2Rig.root.visible = !this.armoryFocusId || this.armoryFocusSide === 'p2';
      applyFighterLoadout(this.showcaseP2Rig, p2Loadout);
      this.showcaseP2Rig.setAwakened(awakenPreview && !FIGHTER_CONFIGS[p2Id].formsPending);
    }
    for (const rig of [this.showcaseP1Rig, this.showcaseP2Rig]) {
      const auraShell = rig?.auraGroup.getObjectByName('awakening-aura-shell');
      if (auraShell) auraShell.visible = !this.armoryFocusId;
    }
    (this.p1PedestalRing.material as THREE.MeshBasicMaterial).color.setHex(FIGHTER_CONFIGS[p1Id].accentHex);
    (this.p2PedestalRing.material as THREE.MeshBasicMaterial).color.setHex(FIGHTER_CONFIGS[p2Id].secondaryHex);
    this.p1PedestalRing.visible = !this.armoryFocusId || this.armoryFocusSide === 'p1';
    this.p2PedestalRing.visible = !this.armoryFocusId || this.armoryFocusSide === 'p2';
  }
  private updateShowcase(dt: number) {
    if (this.running || !this.showcaseGroup.visible) return;
    this.showcaseElapsed += dt;
    const t = this.showcaseElapsed;
    this.showcaseP1Flash = Math.max(0, this.showcaseP1Flash - dt);
    this.showcaseP2Flash = Math.max(0, this.showcaseP2Flash - dt);

    const animateSlot = (rig: FighterRig | null, id: FighterId | null, flash: number, phaseOffset: number) => {
      if (!rig || !id) return;
      const lt = t + phaseOffset;
      if (id === 'whitebeard') {
        animateWhitebeardRig(
          rig,
          {
            state: flash > 0.1 ? 'awakening' : 'idle',
            elapsed: lt,
            awakened: this.showcaseAwaken,
            comboStep: 0,
            comboRoute: 'neutral',
            attackElapsed: 0,
            attackStartup: 0.34,
            attackDuration: 0.72,
            activeSkillId: '',
            skillElapsed: 0,
            skillStartup: 0.3,
            bisentoSpinning: false,
            bisentoQuakeStage2: false,
          },
          dt
        );
      } else {
        const lerp = 1 - Math.exp(-12 * dt);
        const bob = Math.sin(lt * 3.4) * 0.045;
        const hover = id === 'gojo' && this.showcaseAwaken ? 0.28 + Math.sin(lt * 3.8) * 0.09 : 0;
        rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, hover - 0.06 + bob, lerp);
        rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, flash > 0.1 ? -0.14 : 0.05, lerp);
        rig.body.rotation.y = THREE.MathUtils.lerp(rig.body.rotation.y, 0.24, lerp);
        rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, -0.28, lerp);
        rig.leftShin.rotation.x = THREE.MathUtils.lerp(rig.leftShin.rotation.x, 0.48, lerp);
        rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0.24, lerp);
        rig.rightShin.rotation.x = THREE.MathUtils.lerp(rig.rightShin.rotation.x, 0.38, lerp);
        rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, flash > 0.1 ? -1.55 : -0.44 + bob, lerp);
        rig.leftForearm.rotation.x = THREE.MathUtils.lerp(rig.leftForearm.rotation.x, flash > 0.1 ? -0.4 : -1.18, lerp);
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, flash > 0.1 ? -1.55 : -0.32 - bob, lerp);
        rig.rightForearm.rotation.x = THREE.MathUtils.lerp(rig.rightForearm.rotation.x, flash > 0.1 ? -0.4 : -1.0, lerp);
      }
      if (rig.mount && rig.riderPivot) {
        rig.mount.visible = this.armoryMountPreview && this.armoryFocusId === id;
        rig.riderPivot.position.y = rig.mount.visible ? gyroTuning.riderHeight : 0;
        if (rig.mount.visible) poseValkyrieRiderLegs(rig);
      }
      const ballPreview = this.armoryFocusId === id && this.armoryBallPreview;
      if (rig.handBall) rig.handBall.visible = ballPreview;
      rig.holsteredSteelBalls?.forEach((ball, index) => { ball.visible = !ballPreview || index === 0; });
      if (rig.breaker) rig.breaker.visible = this.armoryFocusId === id && rig.awakened &&
        this.armoryBallPreview;
      rig.updateVisuals(dt, lt, rig.awakened);
    };

    animateSlot(this.showcaseP1Rig, this.showcaseP1Id, this.showcaseP1Flash, 0);
    animateSlot(this.showcaseP2Rig, this.showcaseP2Id, this.showcaseP2Flash, 1.7);

    if (this.showcaseP1Rig) {
      const targetYaw1 =
        this.armoryFocusId && this.armoryFocusSide === 'p1' ? 0.25 + this.armorySpinYaw : 0.42;
      this.showcaseP1Rig.root.rotation.y = THREE.MathUtils.lerp(
        this.showcaseP1Rig.root.rotation.y,
        targetYaw1,
        1 - Math.exp(-14 * dt)
      );
    }
    if (this.showcaseP2Rig) {
      const targetYaw2 =
        this.armoryFocusId && this.armoryFocusSide === 'p2' ? -0.25 + this.armorySpinYaw : -0.42;
      this.showcaseP2Rig.root.rotation.y = THREE.MathUtils.lerp(
        this.showcaseP2Rig.root.rotation.y,
        targetYaw2,
        1 - Math.exp(-14 * dt)
      );
    }

    const ringSpeed = this.reducedEffects ? 0 : 0.9;
    this.p1PedestalRing.rotation.z += dt * ringSpeed;
    this.p2PedestalRing.rotation.z -= dt * ringSpeed;
  }
  private syncTrainingPanel() {
    const training = this.matchMode === 'training' && this.running;
    this.hud.trainingPanel?.classList.toggle('hidden', !training || !this.trainingPanelVisible);
  }
  private bindTrainingUi() {
    const { signal } = this.abortController;

    this.bindLabRecording(signal);
    const speed = document.querySelector<HTMLSelectElement>('#lab-speed');
    speed?.addEventListener('change', () => { this.labSpeed = Number(speed.value); }, { signal });
    document.getElementById('lab-pause')?.addEventListener('click', () => {
      if (!this.running || this.matchMode !== 'training') return;
      this.labPaused = !this.labPaused;
      this.labStep = false;
      this.simulationAccumulator = 0;
      this.syncLabClock();
    }, { signal });
    document.getElementById('lab-step')?.addEventListener('click', () => { this.labStep = this.labPaused; }, { signal });
    this.labInputOverlay = document.getElementById('lab-input-history');
    const inputToggle = document.querySelector<HTMLInputElement>('#lab-show-inputs');
    const inputSide = document.querySelector<HTMLSelectElement>('#lab-input-side');
    const inputRejected = document.querySelector<HTMLInputElement>('#lab-rejected-inputs');
    for (const input of [inputToggle, inputSide, inputRejected]) {
      input?.addEventListener('change', () => {
        this.labInputOptions = {
          enabled: !!inputToggle?.checked,
          side: inputSide?.value === 'dummy' ? 1 : 0,
          rejected: !!inputRejected?.checked,
        };
        if (!this.labInputOptions.enabled) this.labInputs.clear();
        this.refreshLabInputHistory();
      }, { signal });
    }
    this.labDataElement = document.getElementById('lab-combat-data');
    const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.lab-tabs [role="tab"]'));
    const selectTab = (selected: HTMLButtonElement) => {
      for (const tab of tabs) {
        const active = tab === selected;
        tab.tabIndex = active ? 0 : -1;
        tab.setAttribute('aria-selected', String(active));
        const panel = document.getElementById(tab.getAttribute('aria-controls') ?? '');
        if (panel) panel.hidden = !active;
      }
    };
    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => selectTab(tab), { signal });
      tab.addEventListener('keydown', (event) => {
        const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length :
          event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length :
          event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
        if (next < 0) return;
        event.preventDefault();
        selectTab(tabs[next]);
        tabs[next].focus();
      }, { signal });
    });
    document.querySelector<HTMLInputElement>('#lab-show-data')?.addEventListener('change', (event) => {
      this.labShowData = (event.currentTarget as HTMLInputElement).checked;
      this.refreshLabOverlay();
    }, { signal });
    document.querySelectorAll<HTMLInputElement>('[data-lab-metric]').forEach((input) => {
      input.addEventListener('change', () => {
        const field = input.dataset.labMetric as LabMetric;
        if (input.checked) this.labSelectedMetrics.add(field);
        else this.labSelectedMetrics.delete(field);
        this.refreshLabOverlay();
      }, { signal });
    });
    document.getElementById('lab-apply-preset')?.addEventListener('click', () => {
      const picker = document.querySelector<HTMLSelectElement>('#lab-preset');
      const preset = LAB_SCENARIOS[picker?.value as keyof typeof LAB_SCENARIOS];
      if (this.matchMode === 'training' && preset) this.applyLabScenario(preset);
    }, { signal });
    document.getElementById('lab-save-position')?.addEventListener('click', () => {
      if (this.matchMode !== 'training' || !this.p1 || !this.p2) return;
      this.savedLabPosition = {
        p1: this.p1.position.clone(), p2: this.p2.position.clone(),
        p2State: this.p2.state === 'knockdown' && this.p2.onGround ? 'down' : this.p2.onGround ? 'ground' : 'air',
      };
      const restore = document.querySelector<HTMLButtonElement>('#lab-restore-position');
      if (restore) restore.disabled = false;
      this.showToast('Posição salva', '#93d4f7');
    }, { signal });
    document.getElementById('lab-restore-position')?.addEventListener('click', () => {
      if (this.matchMode !== 'training' || !this.savedLabPosition) return;
      this.resetTrainingPositions(this.savedLabPosition);
    }, { signal });
    document.querySelector<HTMLSelectElement>('#lab-position')?.addEventListener('change', (event) => {
      this.labPosition = (event.currentTarget as HTMLSelectElement).value === 'wall' ? 'wall' : 'center';
      this.resetTrainingPositions();
    }, { signal });
    document.querySelector<HTMLSelectElement>('#lab-position-state')?.addEventListener('change', (event) => {
      this.labPositionState = (event.currentTarget as HTMLSelectElement).value as typeof this.labPositionState;
      this.resetTrainingPositions();
    }, { signal });
    document.querySelector<HTMLInputElement>('#lab-swap-positions')?.addEventListener('change', (event) => {
      this.labSwapPositions = (event.currentTarget as HTMLInputElement).checked;
      this.resetTrainingPositions();
    }, { signal });
    const syncHitboxToggle = () => {
      const btn = document.getElementById('tp-hitboxes-toggle');
      const anyOn = this.labVolumes.hitboxes || this.labVolumes.hurtboxes || this.labVolumes.sweeps;
      if (btn) {
        btn.textContent = anyOn ? 'HITBOXES: ON' : 'HITBOXES: OFF';
        btn.classList.toggle('active', anyOn);
        btn.setAttribute('aria-pressed', String(anyOn));
      }
    };
    document.getElementById('tp-hitboxes-toggle')?.addEventListener('click', () => {
      const next = !(this.labVolumes.hitboxes && this.labVolumes.hurtboxes);
      for (const kind of ['hitboxes', 'hurtboxes', 'sweeps'] as const) {
        this.labVolumes[kind] = next;
        const cb = document.getElementById('lab-view-' + kind) as HTMLInputElement | null;
        if (cb) cb.checked = next;
      }
      syncHitboxToggle();
      sound.select();
    }, { signal });
    for (const kind of ['hitboxes', 'hurtboxes', 'sweeps'] as const) {
      document.getElementById('lab-view-' + kind)?.addEventListener('change', (event) => {
        this.labVolumes[kind] = (event.currentTarget as HTMLInputElement).checked;
        syncHitboxToggle();
      }, { signal });
    }
    const dummyBtns = document.querySelectorAll<HTMLButtonElement>('#training-panel .tp-btn');
    dummyBtns.forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const mode = btn.dataset.dummy as TrainingDummyMode;
          if (!mode) return;
          this.dummyMode = mode;
          this.combatLab.resetReaction();
          this.dummyWasInHitstun = false;
          this.dummyActionTimer = 0.35;
          dummyBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          if (this.p2) this.p2.setBlocking(mode === 'block', false);
          sound.select();
        },
        { signal }
      );
    });

    const toggleBtn = (id: string, getter: () => boolean, setter: (v: boolean) => void) => {
      const el = document.getElementById(id);
      el?.addEventListener(
        'click',
        () => {
          const next = !getter();
          setter(next);
          el.classList.toggle('active', next);
          sound.select();
        },
        { signal }
      );
    };
    toggleBtn('tp-zero-cd', () => this.trainingZeroCd, (v) => (this.trainingZeroCd = v));
    const select = (id: string, update: (value: string) => void) => {
      document.getElementById(id)?.addEventListener('change', (event) => {
        update((event.currentTarget as HTMLInputElement | HTMLSelectElement).value);
      }, { signal });
    };
    select('lab-response', (value) => { this.combatLab.response = value as LabCounter; });
    select('lab-wakeup', (value) => { this.combatLab.wakeup = value as LabWakeup; });
    select('lab-block-response', (value) => {
      this.combatLab.counterAfterBlock = value === 'on';
      this.combatLab.pendingBlockResponse = false;
    });
    select('lab-storm', (value) => {
      this.combatLab.storm = value === 'normal' || value === 'infinite' ? value : Number(value) as LabStorm;
      if (this.matchMode === 'training' && this.p1 && this.combatLab.storm !== 'normal') {
        this.p1.stormGauge = this.combatLab.storm === 'infinite' ? 100 : this.combatLab.storm;
      }
    });
    select('lab-charges', (value) => {
      this.combatLab.charges = value === 'infinite' ? value : Number(value) as LabCharges;
      if (this.matchMode === 'training') this.resetLabCharges();
    });
    document.getElementById('lab-reset-charges')?.addEventListener('click', () => {
      if (this.matchMode === 'training') this.resetLabCharges();
    }, { signal });
    select('lab-health', (value) => { this.combatLab.health = value as LabHealth; });
    select('lab-initial-health', (value) => {
      this.combatLab.initialHealth = THREE.MathUtils.clamp(Number(value), 1, 100);
    });
    select('lab-initial-guard', (value) => {
      this.combatLab.initialGuard = THREE.MathUtils.clamp(Number(value), 0, 100);
    });
    document.querySelector<HTMLInputElement>('#lab-infinite-guard')?.addEventListener('change', (event) => {
      this.combatLab.infiniteGuard = (event.currentTarget as HTMLInputElement).checked;
    }, { signal });

    document.querySelector<HTMLSelectElement>('#tp-distance')?.addEventListener('change', (event) => {
      this.trainingStartDistance = Number((event.currentTarget as HTMLSelectElement).value);
      this.resetTrainingPositions();
    }, { signal });
    document.getElementById('debug-close')?.addEventListener('click', () => this.setCombatDebugVisible(false), { signal });
    document.getElementById('tp-reset-btn')?.addEventListener(
      'click',
      () => {
        this.resetTrainingPositions();
      },
      { signal }
    );
  }

  private applyLabScenario(preset: LabScenario) {
    this.dummyMode = preset.dummy;
    this.dummyActionTimer = 0.35;
    this.trainingStartDistance = preset.distance;
    this.labPosition = preset.location;
    this.labPositionState = preset.targetState;
    this.labSwapPositions = false;
    this.trainingZeroCd = preset.zeroCd;
    Object.assign(this.combatLab, {
      wakeup: preset.wakeup, response: preset.response, counterAfterBlock: preset.counterAfterBlock,
      charges: preset.charges, storm: preset.storm, health: preset.health,
      initialHealth: 100, initialGuard: 100, infiniteGuard: false,
    });
    const values = {
      'tp-distance': preset.distance, 'lab-position': preset.location, 'lab-position-state': preset.targetState,
      'lab-wakeup': preset.wakeup, 'lab-response': preset.response, 'lab-block-response': preset.counterAfterBlock ? 'on' : 'off',
      'lab-charges': preset.charges, 'lab-storm': preset.storm, 'lab-health': preset.health,
      'lab-initial-health': 100, 'lab-initial-guard': 100,
    };
    for (const [id, value] of Object.entries(values)) {
      const control = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
      if (control) control.value = String(value);
    }
    for (const id of ['lab-swap-positions', 'lab-infinite-guard']) {
      const control = document.querySelector<HTMLInputElement>('#' + id);
      if (control) control.checked = false;
    }
    document.getElementById('tp-zero-cd')?.classList.toggle('active', preset.zeroCd);
    document.querySelectorAll<HTMLElement>('#training-panel [data-dummy]').forEach((button) => {
      button.classList.toggle('active', button.dataset.dummy === preset.dummy);
    });
    this.resetTrainingPositions();
  }


  private syncLabClock() {
    const pause = document.getElementById('lab-pause');
    if (pause) {
      pause.textContent = this.labPaused ? 'Retomar' : 'Pausar';
      pause.setAttribute('aria-pressed', String(this.labPaused));
    }
    const step = document.querySelector<HTMLButtonElement>('#lab-step');
    if (step) step.disabled = !this.labPaused;
  }

  private bindLabRecording(signal: AbortSignal) {
    const slot = document.querySelector<HTMLSelectElement>('#lab-record-slot');
    const status = document.getElementById('lab-record-status');
    const indicator = document.getElementById('lab-record-indicator');
    const record = document.querySelector<HTMLButtonElement>('#lab-record-start');
    const play = document.querySelector<HTMLButtonElement>('#lab-record-play');
    const stop = document.querySelector<HTMLButtonElement>('#lab-record-stop');
    const clear = document.querySelector<HTMLButtonElement>('#lab-record-clear');
    const loop = document.querySelector<HTMLInputElement>('#lab-record-loop');
    const random = document.querySelector<HTMLInputElement>('#lab-record-random');
    const reset = document.querySelector<HTMLInputElement>('#lab-record-reset');
    const delay = document.querySelector<HTMLInputElement>('#lab-record-delay');
    if (!slot || !status || !record || !play || !stop || !clear || !loop || !random || !reset || !delay) return;

    const recorder = this.labRecording;
    const selectedSlot = () => Number(slot.value);
    const refresh = () => {
      const active = recorder.isRecording || recorder.isPlaying;
      slot.disabled = record.disabled = active;
      clear.disabled = active || !recorder.length(selectedSlot());
      play.disabled = active || !(random.checked
        ? Array.from(slot.options).some(option => recorder.length(Number(option.value)))
        : recorder.length(selectedSlot()));
      stop.disabled = !active;
      for (const option of slot.options) {
        const length = recorder.length(Number(option.value));
        const label = 'Slot ' + (Number(option.value) + 1) + ' · ' + (length ? (length / 60).toFixed(1) + ' s' : 'vazio');
        if (option.textContent !== label) option.textContent = label;
      }
      const message = recorder.isRecording ? 'Gravando · ' + Math.floor((recorder.elapsed ?? 0) / 60) + ' / 30 s · F8 para parar'
        : recorder.isPlaying ? 'Reproduzindo · F8 para parar'
          : 'Ao gravar, seus comandos controlam o dummy.';
      if (status.textContent !== message) status.textContent = message;
      if (indicator) {
        indicator.classList.toggle('hidden', !active);
        if (active && indicator.textContent !== message) indicator.textContent = message;
      }
    };
    this.refreshRecordingPanel = refresh;
    slot.addEventListener('change', refresh, { signal });
    random.addEventListener('change', refresh, { signal });
    record.addEventListener('click', () => {
      if (this.matchMode !== 'training' || !this.running) return;
      this.keys.clear();
      this.p1?.setBlocking(false);
      this.p2?.setBlocking(false);
      this.labDummyLockedOn = true;
      this.labFreeMoveHeading.reset();
      recorder.record(selectedSlot());
      this.trainingPanelVisible = false;
      this.syncTrainingPanel();
      record.blur();
      refresh();
    }, { signal });
    play.addEventListener('click', () => {
      if (this.matchMode !== 'training' || !this.running) return;
      const seconds = Math.max(0, Math.min(10, Number(delay.value) || 0));
      recorder.play(selectedSlot(), random.checked, loop.checked, Math.round(seconds * 60), reset.checked);
      this.p2?.setBlocking(false);
      this.trainingPanelVisible = false;
      this.syncTrainingPanel();
      play.blur();
      refresh();
    }, { signal });
    stop.addEventListener('click', () => this.stopLabRecording(), { signal });
    clear.addEventListener('click', () => {
      recorder.clear(selectedSlot());
      refresh();
    }, { signal });
    refresh();
  }

  private stopLabRecording() {
    if (!this.labRecording.isRecording && !this.labRecording.isPlaying) return;
    if (this.labRecording.isRecording) this.keys.clear();
    this.labRecording.stop();
    this.p2?.setBlocking(false);
    this.labInputs.releaseAll(1);
    this.refreshRecordingPanel?.();
  }

  private getLabDummyVector(dummy: Fighter, opponent: Fighter) {
    const held = this.labRecording.held;
    const forward = Number(held.has('moveUp')) - Number(held.has('moveDown'));
    const lateral = Number(held.has('moveRight')) - Number(held.has('moveLeft'));
    const heading = this.labDummyLockedOn ? targetHeading(dummy.position, opponent.position, dummy.yaw) :
      this.labFreeMoveHeading.resolve(dummy.yaw, dummy.canAct() && (forward !== 0 || lateral !== 0));
    const x = Math.sin(heading);
    const z = Math.cos(heading);
    return this.labDummyDirection.set(x * forward - z * lateral, 0, z * forward + x * lateral);
  }

  private dispatchLabDummyInput({ action, down }: DummyInput, dummy: Fighter, opponent: Fighter, cb: CombatCallbacks) {
    const held = this.labRecording.held;
    if (action === 'block') {
      dummy.setBlocking(down);
      return;
    }
    if (action === 'moveUp' || action === 'moveDown' || action === 'moveLeft' || action === 'moveRight') {
      if (this.labInputOptions.enabled) {
        if (down) this.labInputs.press(1, action, LAB_INPUT_LABELS[action]);
        else this.labInputs.release(1, action);
      }
      return;
    }
    if (!down) {
      if (action.startsWith('skill')) dummy.releaseSkill(Number(action.at(-1)) - 1);
      return;
    }
    let result: boolean | void = undefined;
    let label = LAB_INPUT_LABELS[action];
    switch (action) {
      case 'jump': dummy.jump(); break;
      case 'dash': {
        const lateral = Number(held.has('moveRight')) - Number(held.has('moveLeft'));
        const forward = held.has('moveUp') && !held.has('moveDown') && lateral === 0;
        dummy.dash(this.getLabDummyVector(dummy, opponent), opponent, this.vfx, cb, forward ? 0 : lateral, this.labDummyLockedOn, forward);
        break;
      }
      case 'attack': {
        const route = held.has('moveUp') ? 'up' : held.has('moveDown') ? 'down' : 'neutral';
        dummy.attackM1(opponent, this.vfx, cb, route);
        break;
      }
      case 'grab': result = dummy.startGrab(opponent); break;
      case 'skill1': case 'skill2': case 'skill3': case 'skill4':
        result = dummy.useSkill(Number(action.at(-1)) - 1, opponent, this.vfx, cb, true);
        break;
      case 'assist':
        if (dummy.state === 'hitstun') label = 'Breaker';
        result = this.summonAssist(1);
        break;
      case 'switchLeader':
        result = this.switchLeader(1);
        break;
      case 'awaken': result = dummy.activateAwakening(this.vfx, cb); break;
      case 'ultimate': result = dummy.activateUltimate(opponent, this.vfx, cb); break;
      case 'lockon':
        this.labDummyLockedOn = !this.labDummyLockedOn;
        this.labFreeMoveHeading.reset();
        break;
    }
    this.logLabDummy(label, result);
  }

  private updateLabRecording(dt: number, dummy: Fighter, opponent: Fighter, cb: CombatCallbacks) {
    const recorder = this.labRecording;
    const wasRecording = recorder.isRecording;
    recorder.tick(input => this.dispatchLabDummyInput(input, dummy, opponent, cb), reset => {
      this.labDummyLockedOn = true;
      this.labFreeMoveHeading.reset();
      if (reset) this.resetTrainingPositions(undefined, true);
    });
    if (wasRecording && !recorder.isRecording) this.keys.clear();
    if (dummy.gyro) {
      dummy.gyro.held = recorder.held.has('skill1');
      if (recorder.isRecording) this.guideDirection(dummy.gyro.aim);
      else dummy.gyro.aim.copy(opponent.position).sub(dummy.position).setY(0).normalize();
    }
    if (!recorder.held.has('block') && dummy.wantBlock) dummy.setBlocking(false);
    dummy.glideHeld = recorder.held.has('jump');
    for (const action of ['moveUp', 'moveDown', 'moveLeft', 'moveRight'] as const) {
      if (this.labInputOptions.enabled && !recorder.held.has(action)) this.labInputs.release(1, action);
    }
    dummy.move(this.getLabDummyVector(dummy, opponent), dt, opponent, this.labDummyLockedOn);
  }

  private resetTrainingPositions(saved?: BattleGame['savedLabPosition'], keepPlayback = false) {
    if (this.matchMode !== 'training') return;
    if (!keepPlayback) this.stopLabRecording();
    if (this.teamSwapped[0]) this.performLeaderSwap(0, false, false);
    if (this.teamSwapped[1]) this.performLeaderSwap(1, false, false);
    this.teamSwitchCooldown = [0, 0];
    this.bufferedSwitchTimer = [0, 0];
    this.assistRechargeDelay = [0, 0];
    this.assistHoldActive = false;
    this.assistHoldElapsed = 0;
    this.assistHoldConsumed = false;
    this.freeMoveHeading.reset();
    this.labFreeMoveHeading.reset();
    this.resetPracticePositions(this.trainingStartDistance);
    this.labAnalysis = new LabAnalysis();
    this.labMovement = new LabMovement();
    this.labQueuedInputs.length = 0;
    this.labInputs.clear();
    this.applyLabPositions(saved);
    this.applyLabStartingResources();
    this.p2?.setBlocking(!keepPlayback && this.dummyMode === 'block', false);
    if (this.comboPractice) {
      this.comboPractice.resetChain();
      this.syncComboChallenge();
    }
  }

  private applyLabPositions(saved?: BattleGame['savedLabPosition']) {
    if (!this.p1 || !this.p2) return;
    const { p1, p2 } = this;
    if (saved) {
      p1.position.copy(saved.p1);
      p2.position.copy(saved.p2);
      p1.clampToArena();
      p2.clampToArena();
      p1.onGround = p1.position.y <= 0;
      if (!p1.onGround) p1.state = 'jump';
    } else if (this.labPosition === 'wall') {
      const rim = Math.min(p1.arenaRadius, p2.arenaRadius) - 1.65;
      const distance = Math.min(this.trainingStartDistance, rim * 2);
      p1.position.set(rim - distance, 0, 0);
      p2.position.set(rim, 0, 0);
    }
    if (!saved && this.labSwapPositions) {
      const original = p1.position.clone();
      p1.position.copy(p2.position);
      p2.position.copy(original);
    }
    p1.faceTarget(p2);
    p2.faceTarget(p1);
    const targetState = saved?.p2State ?? this.labPositionState;
    if (targetState === 'air') {
      p2.position.y = saved ? Math.max(0.1, saved.p2.y) : 3.2;
      p2.onGround = false;
      p2.state = 'jump';
    } else if (targetState === 'down') {
      p2.state = 'knockdown';
      p2.stateTimer = 0.65;
    }
  }

  private resetLabCharges() {
    const count = this.combatLab.charges === 'infinite' ? ASSIST_CHARGE_LIMIT : this.combatLab.charges;
    this.assistCharges = [count, count];
    this.assistRecharge = [0, 0];
  }

  private applyLabStartingResources() {
    const { storm, initialHealth, initialGuard } = this.combatLab;
    if (this.p1 && storm !== 'normal') this.p1.stormGauge = storm === 'infinite' ? 100 : storm;
    if (this.p2) {
      this.p2.hp = Math.max(1, Math.round(this.p2.maxHp * initialHealth / 100));
      this.p2.guard = this.p2.maxGuard * initialGuard / 100;
    }
    this.resetLabCharges();
    this.combatLab.resetReaction();
    this.dummyWasInHitstun = false;
  }

  private resetPracticePositions(distance: number) {
    if (!this.p1 || !this.p2) return;
    if (this.isKirinCinematic) {
      this.cinematicTimer = 0;
      this.cinematicFocus = null;
      this.hud.cinematicBanner?.classList.add('hidden');
    }
    const half = distance / (2 * Math.SQRT2);
    this.localRenderReady = false;
    this.vfx.clear();
    this.clearTowerEntities();
    this.dismissAssists();
    this.debugFrames = new LabAnalysis();
    this.grabCamera = undefined;
    this.dashCameraFov = 0;
    this.p1.resetForTraining(new THREE.Vector3(-half, 0, half), this.p2);
    this.p2.resetForTraining(new THREE.Vector3(half, 0, -half), this.p1);
    this.assistCharges = [ASSIST_CHARGE_LIMIT, ASSIST_CHARGE_LIMIT];
    this.assistRecharge = [0, 0];
    this.assistRechargeDelay = [0, 0];
    this.p2ComboCount = 0;
    this.p2ComboDamage = 0;
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;
    this.p1HpTrail = this.p1.maxHp;
    this.p2HpTrail = this.p2.maxHp;
    this.showToast('POSIÇÕES RESETADAS', '#38bdf8');
    sound.select();
  }

  private get isRemoteMirror(): boolean {
    return this.matchMode === 'online_guest' || this.matchMode === 'online_spectator';
  }

  private get isSpectatorView(): boolean {
    return this.matchMode === 'online_spectator' || (this.matchMode === 'online_host' && this.localFighterSlot === null);
  }

  private sendHostRelay(msg: NetMessage, reliableToAll = false) {
    if (this.matchMode !== 'online_host' || !this.net) return;
    if (reliableToAll) {
      if (this.net.broadcastControl) this.net.broadcastControl(msg);
      else this.net.send(msg);
    } else {
      this.net.send(msg);
      this.net.broadcastSpectators?.(msg);
    }
  }

  private sendGuestInputNow(blockingOverride?: boolean, action?: GuestAction, evasive = false) {
    if (this.matchMode !== 'online_guest' || !this.net || this.localFighterSlot === null) return;
    const controlled = this.localFighterSlot === 0 ? this.p1 : this.p2;
    const mv = this.getMoveVector(false);
    const blocking = blockingOverride ?? this.keys.has(this.keybinds.block);
    if (blocking && !this.guestGuardHeld) this.guestGuardPress++;
    this.guestGuardHeld = blocking;
    const dodgeUntil = evasive && this.lastSyncSeq >= 0 ? this.lastSyncSeq + DODGE_SNAPSHOT_WINDOW : undefined;
    const packet: Extract<NetMessage, { type: 'guest_input' }> = {
      type: 'guest_input',
      inputSeq: ++this.guestInputSeq,
      inputRound: this.roundNumber,
      guardPress: this.guestGuardPress,
      dodgeUntil,
      slot: this.localFighterSlot,
      guidedHeld: controlled?.gyro ? this.keys.has(this.keybinds.skill1) : undefined,
      glideHeld: controlled?.hebi ? this.keys.has(this.keybinds.jump) : undefined,
      guidedAim: controlled?.gyro ? this.guideDirection(new THREE.Vector3()).toArray() : undefined,
      moveX: mv.x,
      moveZ: mv.z,
      blocking,
      lockedOn: this.lockedOn,
      action,
    };
    if ((!action || dodgeUntil !== undefined) && this.net.sendCombat) {
      this.net.sendCombat(packet, blockingOverride !== undefined || dodgeUntil !== undefined);
    } else {
      this.net.send(packet);
    }
  }

  private sendGuestAction(action: GuestAction, evasive = false) {
    this.sendGuestInputNow(undefined, action, evasive);
  }

  private publishDashNotice(effect: Extract<NetMessage, { type: 'dash_notice' }>['effect']) {
    const seq = ++this.dashNoticeSeq;
    const round = this.roundNumber;
    const snapshot = this.netSeq;
    this.net?.sendCombat?.({ type: 'dash_notice', seq, round, snapshot, effect }, true);
    return { dashNoticeSeq: seq, dashNoticeRound: round, dashNoticeSnapshot: snapshot };
  }

  private acceptDashNotice(seq: number, round: number, snapshot: number): boolean {
    if (round !== this.roundNumber || this.roundTransitionTimer > 0 || this.onlineDisconnectPaused ||
      this.lastSyncSeq > snapshot + 6 || this.recentDashNotices.has(seq) || seq <= this.dashNoticeSeq - 32) return false;
    this.dashNoticeSeq = Math.max(this.dashNoticeSeq, seq);
    this.recentDashNotices.add(seq);
    for (const seen of this.recentDashNotices) {
      if (seen <= this.dashNoticeSeq - 32) this.recentDashNotices.delete(seen);
    }
    return true;
  }

  private publishCombatSnapshot() {
    if (!this.net || this.onlineDisconnectPaused || !this.p1 || !this.p2) return;
    this.netSyncAccum = 0;
    const payload = this.createStateSyncPayload();
    const packet = { type: 'state_sync', ...payload } as const;
    if (this.net.sendCombat) this.net.sendCombat(packet);
    else this.net.send(packet);
    this.net.sendSpectatorStateSync?.(payload);
  }

  private createReconnectOverlay() {
    const overlay = document.createElement('div');
    overlay.className = 'online-reconnect-overlay hidden';
    overlay.setAttribute('role', 'alert');
    overlay.setAttribute('aria-live', 'assertive');
    document.body.appendChild(overlay);
    this.reconnectOverlay = overlay;
  }

  public isOnlineMatchActive(): boolean {
    return this.running && !this.matchEnded &&
      (this.matchMode === 'online_host' || this.matchMode === 'online_guest' || this.matchMode === 'online_spectator');
  }

  public handleConnectionLost() {
    if (!this.isOnlineMatchActive()) return;
    this.onlineDisconnectPaused = true;
    this.keys.clear();
    this.p1?.releaseHeldSkills();
    this.p2?.releaseHeldSkills();
    if (this.p1?.gyro) this.p1.gyro.held = false;
    if (this.p2?.gyro) this.p2.gyro.held = false;
    this.p1?.setBlocking(false);
    this.p2?.setBlocking(false);
    this.remoteMoveVec.set(0, 0, 0);
    this.remoteBlocking = false;
    this.remoteGlideHeld = false;
    this.remoteP1MoveVec?.set(0, 0, 0);
    this.remoteP1Blocking = false;
    this.remoteP1GlideHeld = false;
    this.reconnectOverlay?.classList.remove('hidden');
    this.updateReconnectOverlay();
  }

  public handleNetworkReconnect() {
    if (this.matchMode !== 'online_host' || !this.onlineDisconnectPaused || !this.net) return;
    const focus = this.cinematicFocus;
    this.net.send({ type: 'reconnect_sync', ...this.createStateSyncPayload(),
      kirin: this.isKirinCinematic && focus ? {
        slot: focus.slotIndex === 0 ? 0 : 1,
        duration: this.cinematicDuration,
        remaining: this.cinematicTimer,
        prepared: focus.preparedKirin,
      } : undefined,
    });
  }

  public handleConnectionExpired() {
    if (!this.isOnlineMatchActive() || !this.p1 || !this.p2) return;
    this.onlineDisconnectPaused = false;
    this.reconnectOverlay?.classList.add('hidden');
    this.matchEnded = true;
    this.clearMatchCombatEffects();
    const winnerSlot: 0 | 1 =
      this.matchMode === 'online_guest' && this.net?.remotePeerUnavailable ? 1 : 0;
    const winner = winnerSlot === 0 ? this.p1 : this.p2;
    const subtitle = 'Vitória por W.O. (adversário desconectou)';
    this.sendHostRelay({ type: 'event_ko', winner: winner.config.name, subtitle, winnerSlot }, true);
    sound.ko();
    this.onMatchEndCallback(winner.config.name, subtitle, winnerSlot);
  }

  private clearMatchCombatEffects() {
    this.p1?.clearGrab();
    this.p2?.clearGrab();
    this.p1?.resetGyro();
    this.p2?.resetGyro();
    this.p1?.clearHebiMatchEffects();
    this.p2?.clearHebiMatchEffects();
    for (const assist of this.assistFighters) assist?.resetGyro();
    this.vfx.clearKirinStorm();
    this.vfx.clearProjectiles();
    if (this.matchMode === 'online_guest') this.clearGuestProjectiles();
    this.cinematicTimer = 0;
    this.cinematicFocus = null;
    this.hud.cinematicBanner?.classList.add('hidden');
  }

  private updateReconnectOverlay() {
    if (!this.reconnectOverlay) return;
    const seconds = this.net?.reconnectRemainingSeconds ?? 15;
    this.reconnectOverlay.textContent =
      `CONEXÃO PERDIDA — TENTANDO RECONECTAR (${seconds}s)`;
  }

  private getDefaultAssistId(fighterId: FighterId, preferredId?: FighterId): FighterId {
    const preferred = preferredId ? FIGHTER_CONFIGS[preferredId] : undefined;
    if (preferred && preferred.id !== fighterId) return preferred.id;
    const roster = FIGHTER_LIST;
    const fighterIndex = roster.findIndex(fighter => fighter.id === fighterId);
    return roster[(fighterIndex + 1) % roster.length].id;
  }

  private updateAssistPortrait(
    element: HTMLElement | null,
    fighterId: FighterId,
    side: 0 | 1
  ) {
    if (!element) return;
    const progress = Math.round(this.assistRecharge[side] / ASSIST_RECHARGE_SECONDS * 100);
    element.style.setProperty('--assist-charge', `${THREE.MathUtils.clamp(progress, 0, 100)}%`);
    const assistActive = this.matchMode === 'online_guest'
      ? this.assistFighters[side]?.rig.root.visible === true : this.assistActiveTimers[side] > 0;
    element.classList.toggle('on-cooldown', !this.unlimitedAssistCharges && this.assistCharges[side] === 0);
    element.classList.toggle('ready', !assistActive && (this.unlimitedAssistCharges || this.assistCharges[side] > 0));
    element.classList.toggle('assist-active', assistActive);
    const view = this.assistViews[side] ??= {
      status: element.querySelector('.hud-assist-status'),
      image: element.querySelector('img'),
      breaker: document.getElementById(side === 0 ? 'p1-breaker' : 'p2-breaker'),
    };
    const { status, image: img, breaker } = view;
    const count = this.assistCharges[side];
    const gauge = this.getSupportGauge(side);
    const seg1 = Math.round(THREE.MathUtils.clamp(gauge * 2, 0, 100));
    const seg2 = Math.round(THREE.MathUtils.clamp((gauge - 50) * 2, 0, 100));
    const nextChargeSeconds = Math.max(1, Math.ceil(ASSIST_RECHARGE_SECONDS - this.assistRecharge[side]));
    const statusText = assistActive ? 'Em campo' : this.unlimitedAssistCharges || count >= ASSIST_CHARGE_LIMIT
      ? 'Pronto' : count === 0 ? `Recarga ${nextChargeSeconds}s` : `+1 em ${nextChargeSeconds}s`;
    if (status && status.textContent !== statusText) status.textContent = statusText;
    const chargeText = this.unlimitedAssistCharges ? 'Assistência e breaker com uso ilimitado' : count + ' de 2 cargas de assistência';
    const visibleCharges = this.unlimitedAssistCharges ? '2' : String(count);
    if (breaker) {
      breaker.style.setProperty('--seg-1-fill', `${seg1}%`);
      breaker.style.setProperty('--seg-2-fill', `${seg2}%`);
      if (breaker.dataset.charges !== visibleCharges || breaker.getAttribute('aria-label') !== chargeText) {
        breaker.dataset.charges = visibleCharges;
        breaker.classList.toggle('unlimited', this.unlimitedAssistCharges);
        breaker.setAttribute('aria-label', chargeText);
      }
    }
    const fighter = side === 0 ? this.p1 : this.p2;
    const opponent = side === 0 ? this.p2 : this.p1;
    breaker?.classList.toggle('breaker-ready', (count >= ASSIST_BREAKER_COST || this.unlimitedAssistCharges) &&
      fighter?.canUseAssistBreaker === true && opponent?.state !== 'ultimate');
    const fighterConfig = FIGHTER_CONFIGS[fighterId];
    if (img && img.dataset.fighterId !== fighterId) {
      img.src = getPortraitUrl(fighterId);
      img.alt = fighterConfig.name;
      img.dataset.fighterId = fighterId;
      img.onerror = () => {
        img.removeAttribute('src');
        img.alt = fighterConfig.name.slice(0, 2);
      };
    }
    element.title = fighterConfig.name + ' · ' + statusText;
  }

  private updateAcademyAssistStacks(side: 0 | 1, stacks: number) {
    const owner = side === 0 ? this.p1 : this.p2;
    if (!owner) return;
    this.academyAssistStacks[side] = stacks;
    owner.setExternalCombatModifiers(getAcademyCombatModifiers(stacks));
    this.academyDumbbells[side]?.scale.setScalar(1 + stacks * 0.16);
  }

  private get zeroCooldowns(): boolean {
    return this.matchMode === 'training' && this.trainingZeroCd;
  }

  private get unlimitedAssistCharges(): boolean {
    return this.matchMode === 'training' && this.combatLab?.charges === 'infinite';
  }

  private tryAssistBreaker(side: 0 | 1, owner: Fighter, attacker: Fighter, assist: Fighter): boolean {
    if (this.assistRescue || (!this.unlimitedAssistCharges && this.assistCharges[side] < ASSIST_BREAKER_COST) ||
      !owner.canUseAssistBreaker || attacker.state === 'ultimate') return false;

    if (!this.unlimitedAssistCharges) this.assistCharges[side] -= ASSIST_BREAKER_COST;
    const path = planAssistRescue(owner, attacker);
    owner.escapeWithAssist();
    const dx = attacker.position.x - owner.position.x;
    const dz = attacker.position.z - owner.position.z;
    if (Math.hypot(dx, dz) <= 9 && Math.abs(attacker.position.y - owner.position.y) <= 5 &&
      (attacker.state === 'attack' || attacker.state === 'skill' || attacker.state === 'dash')) {
      attacker.receiveAssistBreaker(owner);
    }
    assist.clearAssistAction();
    assist.state = 'jump';
    assist.stateTimer = 0;
    assist.onGround = false;
    assist.velocity.set(0, 0, 0);
    this.assistActiveTimers[side] = ASSIST_RESCUE_DURATION;
    this.startAssistRescue(side, path);
    const center = owner.position.clone().add(new THREE.Vector3(0, 1.15, 0));
    this.vfx.spawnShockwave(center, 0x6ee7ff, 7.5, 0.42);
    this.vfx.spawnHitSparks(center, 0xe0faff, 18);
    this.vfx.spawnAfterimage(assist.position, assist.yaw, assist.config.accentHex);
    this.combatCallbacks.onShake(0.46);
    this.combatCallbacks.onToast('COMBO BREAKER!', '#7eeeff');
    if (this.matchMode === 'online_host') this.sendHostRelay({ type: 'event_feel', breakerSlot: side, assistRescue: path });
    sound.parry();
    if (side === 0) {
      this.p2ComboCount = 0;
      this.p2ComboDamage = 0;
    } else {
      this.comboCount = 0;
      this.comboDamage = 0;
      this.comboTimer = 0;
    }
    return true;
  }

  private startAssistRescue(side: 0 | 1, path: AssistRescuePath) {
    const owner = side === 0 ? this.p1 : this.p2;
    const assist = this.assistFighters[side];
    if (!owner || !assist) return;
    this.assistRescue = new AssistRescue(side, path);
    this.assistRescue.advance(0, owner, assist, this.matchMode !== 'online_guest');
    document.getElementById('breaker-rescue-filter')?.classList.remove('hidden');
  }

  private clearAssistRescue() {
    this.assistRescue = undefined;
    document.getElementById('breaker-rescue-filter')?.classList.add('hidden');
  }

  private updateAssistRescue(dt: number) {
    const rescue = this.assistRescue;
    if (!rescue) return false;
    const owner = rescue.slot === 0 ? this.p1 : this.p2;
    const assist = this.assistFighters[rescue.slot];
    if (!owner || !assist) {
      this.clearAssistRescue();
      return false;
    }
    const guest = this.matchMode === 'online_guest';
    if (rescue.advance(dt, owner, assist, !guest)) {
      if (guest) {
        const target = rescue.slot === 0 ? this.guestP1TargetPos : this.guestP2TargetPos;
        target.copy(owner.rig.root.position);
      } else {
        this.assistActiveTimers[rescue.slot] = 0;
        this.localRenderReady = false;
        owner.invulnTimer = 0.45;
        if ((rescue.slot === 0 && this.keys.has(this.keybinds.block)) ||
          (rescue.slot === 1 && this.matchMode === 'online_host' && this.remoteBlocking)) owner.setBlocking(true);
      }
      assist.rig.root.visible = false;
      this.clearAssistRescue();
    }
    return true;
  }

  private summonAssist(side: 0 | 1, allowBuffer = true): boolean {
    const owner = side === 0 ? this.p1 : this.p2;
    const target = side === 0 ? this.p2 : this.p1;
    const assist = this.assistFighters[side];
    if (!owner || !target || !assist || owner.hp <= 0 || target.hp <= 0 || this.roundTransitionTimer > 0) return false;
    if (owner.state === 'hitstun') return this.tryAssistBreaker(side, owner, target, assist);
    if (!this.unlimitedAssistCharges && this.assistCharges[side] <= 0) return false;
    if (this.teamSwitchCooldown?.[side] > SUPPORT_TUNING.switchNeutralCooldown - 0.35 || this.assistActiveTimers[side] > 0) {
      if (allowBuffer && this.bufferedAssistTimer) this.bufferedAssistTimer[side] = 0.25;
      return false;
    }
    if (owner.config.restrictM1Assist && owner.state === 'attack' && !owner.canComboCancel('assist')) {
      return allowBuffer && owner.bufferAssistCancel();
    }
    if (
      owner.state === 'knockdown' ||
      owner.state === 'getup' ||
      owner.state === 'grab' ||
      owner.state === 'captured' ||
      owner.state === 'roll' ||
      owner.state === 'ultimate' ||
      target.invulnTimer > 0
    ) {
      if (allowBuffer && this.bufferedAssistTimer && owner.state !== 'knockdown' && owner.state !== 'captured') {
        this.bufferedAssistTimer[side] = 0.22;
      }
      return false;
    }

    const toTarget = target.position.clone().sub(owner.position).setY(0);
    const distance = toTarget.length();
    if (distance < 0.01 || distance > ASSIST_MAX_DISTANCE) {
      if (side === 0 && distance > ASSIST_MAX_DISTANCE) {
        this.showToast('ALVO MUITO LONGE PARA ASSISTÊNCIA', '#94a3b8');
      }
      return false;
    }
    const isAcademyTower = this.activeTowerRules?.towerId === ACADEMY_TOWER_ID;
    if (isAcademyTower) {
      if (!owner.startAcademyWeightLift(1.05)) return false;
      this.academyDumbbells[side]?.scale.setScalar(1 + this.academyAssistStacks[side] * 0.16);
      owner.updateAcademyWeight(0, true);
      sound.dash();
    }

    toTarget.divideScalar(distance);

    const flank = new THREE.Vector3(toTarget.z, 0, -toTarget.x).multiplyScalar(side === 0 ? 1.15 : -1.15);
    assist.position.copy(owner.position).add(flank).addScaledVector(toTarget, -0.42);
    assist.position.y = (assist.config.assistConfig.action === 'hebi_dragon_barrage' ? 0 : assist.position.y) + 1.5;
    assist.arenaRadius = owner.arenaRadius;
    assist.clampToArena();
    assist.comboStep = 0;
    assist.hp = assist.maxHp;
    assist.startAssistEntry(target);
    assist.rig.root.position.copy(assist.position);
    assist.rig.root.rotation.y = assist.yaw;
    assist.rig.root.visible = true;
    this.assistActiveTimers[side] = ASSIST_ACTIVE_DURATION;
    if (!this.unlimitedAssistCharges) this.assistCharges[side]--;
    this.vfx.spawnAfterimage(assist.position, assist.yaw, assist.config.accentHex);
    this.vfx.spawnShockwave(assist.position, assist.config.accentHex, 3.4, 0.34);

    if (side === 0) {
      this.showToast(
        isAcademyTower ? `HALTERE + ASSISTÊNCIA: ${assist.config.name}` : `ASSISTÊNCIA: ${assist.config.name}`,
        assist.config.primaryColor
      );
    }
    return true;
  }

  private getSupportGauge(side: 0 | 1): number {
    if (this.unlimitedAssistCharges) return 100;
    const charges = this.assistCharges?.[side] ?? 0;
    if (charges >= ASSIST_CHARGE_LIMIT) return 100;
    const partial = ((this.assistRecharge?.[side] ?? 0) / ASSIST_RECHARGE_SECONDS) * 50;
    return Math.min(100, charges * 50 + partial);
  }

  public switchLeader(side: 0 | 1, allowBuffer = true): boolean {
    const owner = side === 0 ? this.p1 : this.p2;
    const target = side === 0 ? this.p2 : this.p1;
    const partner = this.assistFighters[side];
    if (
      !owner || !target || !partner ||
      owner.hp <= 0 || target.hp <= 0 ||
      this.roundTransitionTimer > 0 ||
      this.assistRescue ||
      this.matchEnded
    ) {
      return false;
    }
    if (this.assistActiveTimers[side] > 0 || this.teamSwitchCooldown[side] > 0) return false;
    if (!this.unlimitedAssistCharges && this.assistCharges[side] <= 0) return false;
    if (
      owner.state === 'hitstun' ||
      owner.state === 'knockdown' ||
      owner.state === 'getup' ||
      owner.state === 'grab' ||
      owner.state === 'captured' ||
      owner.state === 'roll' ||
      owner.state === 'ultimate' ||
      owner.state === 'awakening'
    ) {
      return false;
    }
    const isAttackOrSkill = owner.state === 'attack' || owner.state === 'skill';
    if (isAttackOrSkill) {
      const canTagCancel = (owner.state === 'attack' && owner.attackConnected) ||
        (owner.state === 'skill' && owner.canComboCancel('assist'));
      if (!canTagCancel) {
        if (allowBuffer && this.bufferedSwitchTimer) {
          this.bufferedSwitchTimer[side] = 0.28;
        }
        return false;
      }
    }
    if (this.bufferedSwitchTimer) this.bufferedSwitchTimer[side] = 0;

    if (!this.unlimitedAssistCharges) this.assistCharges[side] = Math.max(0, this.assistCharges[side] - 1);
    if (this.assistRechargeDelay) {
      this.assistRechargeDelay[side] = isAttackOrSkill
        ? SUPPORT_TUNING.switchComboRechargeDelay
        : SUPPORT_TUNING.switchNeutralRechargeDelay;
    }
    this.teamSwitchCooldown[side] = isAttackOrSkill ? SWITCH_COMBO_COOLDOWN : SWITCH_NEUTRAL_COOLDOWN;

    this.performLeaderSwap(side, isAttackOrSkill, true);
    return true;
  }

  private performLeaderSwap(side: 0 | 1, isComboTag: boolean, emitEffects: boolean) {
    const owner = side === 0 ? this.p1 : this.p2;
    const target = side === 0 ? this.p2 : this.p1;
    const partner = this.assistFighters[side];
    if (!owner || !target || !partner) return;
    if (side === 0 && isComboTag && this.comboPractice) {
      this.comboPractice.confirm('switch');
      this.syncComboChallenge();
    }

    const savedPos = owner.position.clone();
    const savedYaw = owner.yaw;
    const savedOnGround = owner.onGround;
    const savedHp = owner.hp;
    const savedMaxHp = owner.maxHp;
    const savedGuard = owner.guard;
    const savedStorm = owner.stormGauge;
    const savedExhaustion = owner.stormExhaustionTimer;
    const savedAwakened = owner.awakened && owner.awakeningTimer > 0;
    const savedAwakeningTimer = savedAwakened ? owner.awakeningTimer : 0;
    const savedRadius = owner.arenaRadius;
    const savedBlackFlash = owner.towerBlackFlashFinisher;

    owner.resetForSwitchOut();
    owner.gyro?.setAssistOwner(partner);
    partner.gyro?.setAssistOwner(undefined);

    if (this.activeTowerRules?.towerId === ACADEMY_TOWER_ID) {
      owner.setExternalCombatModifiers(getAcademyCombatModifiers(0));
      partner.setExternalCombatModifiers(getAcademyCombatModifiers(this.academyAssistStacks[side]));
      owner.attachAcademyWeight(null);
      partner.attachAcademyWeight(this.academyDumbbells[side]);
      partner.updateAcademyWeight(0, false);
    }
    partner.maxHp = savedMaxHp;
    partner.hp = savedHp;
    partner.guard = savedGuard;
    partner.stormGauge = savedStorm;
    partner.stormExhaustionTimer = savedExhaustion;
    partner.arenaRadius = savedRadius;
    partner.towerBlackFlashFinisher = savedBlackFlash;
    partner.awakened = savedAwakened;
    partner.awakeningTimer = savedAwakeningTimer;
    partner.rig.setAwakened(savedAwakened);

    partner.position.copy(savedPos);
    partner.onGround = savedOnGround;
    partner.yaw = savedYaw;
    partner.state = 'idle';
    partner.stateTimer = 0;
    partner.comboStep = 0;
    partner.attackConnected = false;
    partner.velocity.set(0, 0, 0);
    partner.clampToArena();
    partner.faceTarget(target);

    if (isComboTag) {
      const toTarget = target.position.clone().sub(savedPos).setY(0);
      const dist = toTarget.length();
      if (dist > 0.05) {
        toTarget.divideScalar(dist);
        const flank = new THREE.Vector3(toTarget.z, 0, -toTarget.x).multiplyScalar(side === 0 ? 1.1 : -1.1);
        partner.position.copy(savedPos).add(flank).addScaledVector(toTarget, -1.35);
        partner.clampToArena();
        partner.faceTarget(target);
      }
      partner.startSwitchDashIn(target, this.vfx, this.combatCallbacks);
    }

    partner.rig.root.position.copy(partner.position);
    partner.rig.root.rotation.y = partner.yaw;
    partner.rig.root.visible = true;

    if (side === 0) {
      this.p1 = partner;
      this.assistFighters[0] = owner;
      this.p1Skins = [this.p1Skins[1], this.p1Skins[0]];
    } else {
      this.p2 = partner;
      this.assistFighters[1] = owner;
      this.p2Skins = [this.p2Skins[1], this.p2Skins[0]];
    }
    this.assistIds[side] = owner.config.id;
    this.teamSwapped[side] = !this.teamSwapped[side];
    if (this.previousRenderPositions?.[side]) {
      this.previousRenderPositions[side].copy(partner.position);
      this.previousRenderYaws[side] = partner.yaw;
    }

    this.refreshTeamHud(side);

    if (emitEffects) {
      if (!isComboTag) {
        this.vfx.spawnAfterimage(partner.position, partner.yaw, partner.config.accentHex);
        this.vfx.spawnShockwave(partner.position, partner.config.accentHex, 3.8, 0.32);
        sound.dash();
      }
      const toastText = isComboTag ? `TROCA EM COMBO: ${partner.config.name}` : `TROCA: ${partner.config.name}`;
      if (side === 0 || this.matchMode === 'online_host') {
        this.showToast(toastText, partner.config.primaryColor);
      }
      if (this.matchMode === 'online_host' && this.net) {
        this.sendHostRelay({ type: 'event_toast', text: toastText, color: partner.config.primaryColor });
      }
    }
  }

  private applyGuestLeaderSwap(side: 0 | 1) {
    const owner = side === 0 ? this.p1 : this.p2;
    const partner = this.assistFighters[side];
    if (!owner || !partner) return;
    owner.resetForSwitchOut();
    owner.gyro?.setAssistOwner(partner);
    partner.gyro?.setAssistOwner(undefined);
    partner.rig.root.visible = true;
    if (side === 0) {
      this.p1 = partner;
      this.assistFighters[0] = owner;
      this.p1Skins = [this.p1Skins[1], this.p1Skins[0]];
    } else {
      this.p2 = partner;
      this.assistFighters[1] = owner;
      this.p2Skins = [this.p2Skins[1], this.p2Skins[0]];
    }
    this.assistIds[side] = owner.config.id;
    this.teamSwapped[side] = !this.teamSwapped[side];
    this.refreshTeamHud(side);
  }

  private refreshTeamHud(side: 0 | 1) {
    if (!this.hud) return;
    const active = side === 0 ? this.p1 : this.p2;
    if (!active) return;
    const skin = side === 0 ? this.p1Skins[0] : this.p2Skins[0];
    const nameEl = side === 0 ? this.hud.p1Name : this.hud.p2Name;
    const titleEl = side === 0 ? this.hud.p1Title : this.hud.p2Title;
    const portraitEl = side === 0 ? this.hud.p1Portrait : this.hud.p2Portrait;
    const assistPortraitEl = side === 0 ? this.hud.p1AssistPortrait : this.hud.p2AssistPortrait;

    if (nameEl) nameEl.textContent = active.config.name;
    if (titleEl) titleEl.textContent = active.config.title;
    if (portraitEl) {
      portraitEl.style.background = `linear-gradient(135deg, ${active.config.primaryColor}, ${active.config.secondaryColor})`;
      portraitEl.replaceChildren();
      const img = document.createElement('img');
      img.src = getPortraitUrl(active.config.id, skin);
      img.alt = active.config.name;
      img.addEventListener('error', () => { portraitEl.textContent = active.config.name.slice(0, 2); }, { once: true });
      portraitEl.appendChild(img);
    }
    this.updateAssistPortrait(assistPortraitEl, this.assistIds[side], side);

    const localSide = this.matchMode === 'online_guest' ? 1 : 0;
    if (side === localSide) {
      active.activeSkills.forEach((s, i) => {
        const el = this.hud.skillNames[i];
        if (el) el.textContent = s.name;
        this.lastSkillNames[i] = s.name;
      });
      const ultName = active.activeUltimate.shortName;
      if (this.hud.ultSlotName) this.hud.ultSlotName.textContent = ultName;
      this.lastUltSlotName = ultName;
    }
  }

  private rechargeAssists(dt: number, secondsPerCharge = ASSIST_RECHARGE_SECONDS) {
    if (this.roundTransitionTimer > 0 || this.cinematicTimer > 0 || this.unlimitedAssistCharges) return;
    for (const side of [0, 1] as const) {
      if (this.assistCharges[side] >= ASSIST_CHARGE_LIMIT) continue;
      if (this.assistRechargeDelay && this.assistRechargeDelay[side] > 0) {
        this.assistRechargeDelay[side] = Math.max(0, this.assistRechargeDelay[side] - dt);
        continue;
      }
      this.assistRecharge[side] += dt;
      if (this.assistRecharge[side] + 1e-8 < secondsPerCharge) continue;
      this.assistCharges[side]++;
      this.assistRecharge[side] = this.assistCharges[side] === ASSIST_CHARGE_LIMIT ? 0 :
        Math.max(0, this.assistRecharge[side] - secondsPerCharge);
    }
  }

  private updateAssists(dt: number) {
    for (const side of [0, 1] as const) {
      const assist = this.assistFighters[side];
      const target = side === 0 ? this.p2 : this.p1;
      if (!assist || !target || this.assistActiveTimers[side] <= 0) continue;

      this.assistActiveTimers[side] = Math.max(0, this.assistActiveTimers[side] - dt);
      if (assist.state === 'hitstun') this.assistActiveTimers[side] = Math.min(this.assistActiveTimers[side], 0.23);
      if (this.assistActiveTimers[side] <= 0 || target.hp <= 0) {
        this.assistActiveTimers[side] = 0;
        assist.clearAssistAction();
        assist.rig.root.visible = false;
        assist.state = 'idle';
        assist.velocity.set(0, 0, 0);
        continue;
      }
      assist.update(dt, this.vfx, this.combatCallbacks, target);
    }
  }

  private updateAcademyLifts() {
    if (this.activeTowerRules?.towerId !== ACADEMY_TOWER_ID) return;
    for (const side of [0, 1] as const) {
      const owner = side === 0 ? this.p1 : this.p2;
      if (!owner) continue;

      const lifting = owner.activeSkillId === 'academy_lift' && owner.state === 'skill';
      if (lifting) {
        const progress = owner.skillElapsed / Math.max(0.1, owner.skillStartup);
        owner.updateAcademyWeight(progress, true);
      }

      if (owner.consumeAcademyLiftCompletion()) {
        const nextStacks = Math.min(
          ACADEMY_MAX_ASSIST_STACKS,
          this.academyAssistStacks[side] + 1
        );
        if (nextStacks > this.academyAssistStacks[side]) {
          this.updateAcademyAssistStacks(side, nextStacks);
          sound.quake();
          this.vfx.spawnShockwave(owner.position, 0xf59e0b, 5 + nextStacks, 0.42);
          this.vfx.spawnHitSparks(
            owner.position.clone().add(new THREE.Vector3(0, 2.4, 0)),
            0xfbbf24,
            12
          );
          this.combatCallbacks.onHitstop(0.045);
          if (side === 0) {
            this.showToast(
              `HALTERES ERGUIDO • CARGA ${nextStacks}/${ACADEMY_MAX_ASSIST_STACKS}`,
              '#f59e0b'
            );
          }
        } else if (side === 0) {
          this.showToast('HALTERES NO LIMITE • 3/3', '#f59e0b');
        }
      }

      if (!lifting) owner.updateAcademyWeight(0, false);
    }
  }

  private dismissAssists() {
    this.clearAssistRescue();
    for (const side of [0, 1] as const) {
      const assist = this.assistFighters[side];
      this.assistActiveTimers[side] = 0;
      if (!assist) continue;
      assist.clearAssistAction();
      assist.rig.root.visible = false;
      assist.state = 'idle';
      assist.velocity.set(0, 0, 0);
    }
  }

  public handleNetMessage(msg: NetMessage) {
    if (!this.running || !this.p1 || !this.p2) return;

    if (this.matchMode === 'online_host' && msg.type === 'reconnect_ack' && this.onlineDisconnectPaused) {
      this.onlineDisconnectPaused = false;
      this.net?.confirmReconnect();
      this.reconnectOverlay?.classList.add('hidden');
      this.showToast('CONEXÃO RESTABELECIDA!', '#4ade80');
      return;
    }

    if (this.matchMode === 'online_host' && msg.type === 'guest_input') {
      if (this.onlineDisconnectPaused) return;
      const targetSlot: 0 | 1 = msg.slot === 0 ? 0 : 1;
      const controlled = targetSlot === 0 ? this.p1 : this.p2;
      const rival = targetSlot === 0 ? this.p2 : this.p1;
      const sequenced = Number.isSafeInteger(msg.inputSeq);
      if (sequenced && msg.inputRound !== this.roundNumber) return;
      const freshInput = !sequenced || msg.inputSeq! > this.lastRemoteInput[targetSlot];
      if (sequenced && freshInput) this.lastRemoteInput[targetSlot] = msg.inputSeq!;
      if (freshInput && controlled.gyro) {
        controlled.gyro.held = msg.guidedHeld === true;
        const aim = msg.guidedAim;
        if (aim?.length === 3 && aim.every(Number.isFinite)) controlled.gyro.aim.fromArray(aim).normalize();
      }
      const blocking = this.roundTransitionTimer > 0 ? false : msg.blocking;
      const lockedOn = msg.lockedOn ?? true;
      const glideHeld = this.roundTransitionTimer <= 0 && msg.glideHeld === true;
      if (freshInput) {
        this.eventLog?.recordMotion(targetSlot, msg.moveX, msg.moveZ, blocking);
        if (msg.action) this.eventLog?.record(targetSlot, 'remote-action', msg.action);
        if (targetSlot === 0) {
          this.remoteP1MoveVec.set(msg.moveX, 0, msg.moveZ);
          this.remoteP1LockedOn = lockedOn;
          this.remoteP1Blocking = blocking;
          this.remoteP1GlideHeld = glideHeld;
        } else {
          this.remoteMoveVec.set(msg.moveX, 0, msg.moveZ);
          this.remoteLockedOn = lockedOn;
          this.remoteBlocking = blocking;
          this.remoteGlideHeld = glideHeld;
        }
        const guardPress = Number.isSafeInteger(msg.guardPress) && msg.guardPress! > this.lastRemoteGuardPress[targetSlot];
        if (guardPress) this.lastRemoteGuardPress[targetSlot] = msg.guardPress!;
        if (controlled.isBlocking !== blocking && !this.assistRescue) {
          controlled.setBlocking(blocking, !sequenced || guardPress);
        }
      }
      if (msg.action && !this.matchEnded && !this.assistRescue && !this.eventIntro) {
        const cb = this.combatCallbacks;
        const a = msg.action;
        if (a.kind === 'jump') controlled.jump();
        else if (a.kind === 'dash') {
          const direction = this._v1.set(a.dirX, 0, a.dirZ);
          if (this.mirrorMovementInverted) direction.negate();
          if (msg.dodgeUntil !== undefined) {
            const validDirection = Number.isFinite(a.dirX) && Number.isFinite(a.dirZ) &&
              direction.lengthSq() >= 0.01 &&
              (Math.abs(a.lateral) > 0.5 || direction.x * (rival.position.x - controlled.position.x) +
                direction.z * (rival.position.z - controlled.position.z) < 0);
            if (this.roundTransitionTimer > 0 || !sequenced || msg.inputSeq! <= this.lastRemoteDodge[targetSlot] ||
              !Number.isSafeInteger(msg.dodgeUntil) || msg.dodgeUntil < this.netSeq ||
              msg.dodgeUntil > this.netSeq + DODGE_SNAPSHOT_WINDOW || !validDirection || a.forward) return;
            this.lastRemoteDodge[targetSlot] = msg.inputSeq!;
          }
          controlled.dash(direction, rival, this.vfx, cb, a.lateral, lockedOn,
            a.forward === true && !this.mirrorMovementInverted);
        }
        else if (this.roundTransitionTimer <= 0) {
          if (a.kind === 'attack') controlled.attackM1(rival, this.vfx, cb, a.route, lockedOn);
          else if (a.kind === 'grab') controlled.startGrab(rival);
          else if (a.kind === 'skill') controlled.useSkill(a.slot, rival, this.vfx, cb, a.hold === true);
          else if (a.kind === 'skill_release') controlled.releaseSkill(a.slot);
          else if (a.kind === 'assist') this.summonAssist(targetSlot);
          else if (a.kind === 'switch') this.switchLeader(targetSlot);
          else if (a.kind === 'pushblock') controlled.tryPushblock(rival, this.vfx, cb);
          else if (a.kind === 'awaken') controlled.activateAwakening(this.vfx, cb);
          else if (a.kind === 'ultimate') controlled.activateUltimate(rival, this.vfx, cb);
        }
      }
      return;
    }

    if (this.isRemoteMirror) {
      if (msg.type === 'dash_notice') {
        if (isDashStartEffect(msg.effect) && this.acceptDashNotice(msg.seq, msg.round, msg.snapshot)) {
          this.vfx.replayAfterimage(new THREE.Vector3(msg.effect.x, msg.effect.y, msg.effect.z), msg.effect);
        }
      } else if (msg.type === 'state_sync' || msg.type === 'reconnect_sync') {
        if (msg.seq <= this.lastSyncSeq) return; // Drop stale out-of-order packets
        this.lastSyncSeq = msg.seq;
        this.matchTime = msg.matchTime;
        if (msg.roundNumber !== undefined) this.roundNumber = msg.roundNumber;
        if (msg.p1Rounds !== undefined) this.p1Rounds = msg.p1Rounds;
        if (msg.p2Rounds !== undefined) this.p2Rounds = msg.p2Rounds;
        this.roundTransitionTimer = msg.roundTransitionTimer ?? (msg.roundTransition ? 0.5 : 0);
        if (this.roundTransitionTimer <= 0) this.eventIntro = false;
        this.updateRoundHud();
        if (msg.p1Swapped !== undefined && msg.p1Swapped !== (this.teamSwapped?.[0] ?? false)) {
          this.applyGuestLeaderSwap(0);
        }
        if (msg.p2Swapped !== undefined && msg.p2Swapped !== (this.teamSwapped?.[1] ?? false)) {
          this.applyGuestLeaderSwap(1);
        }
        this.applySnapshot(this.p1, msg.p1, true, false, msg.p2);
        this.applySnapshot(this.p2, msg.p2, false, false, msg.p1);
        this.syncRoundMusic();
        const p1Assist = this.assistFighters[0];
        const p2Assist = this.assistFighters[1];
        if (p1Assist && msg.p1Assist) {
          this.applySnapshot(p1Assist, msg.p1Assist, true, true);
          p1Assist.rig.root.visible = msg.p1AssistActive ?? false;
        }
        if (p2Assist && msg.p2Assist) {
          this.applySnapshot(p2Assist, msg.p2Assist, false, true);
          p2Assist.rig.root.visible = msg.p2AssistActive ?? false;
        }
        if (msg.assistCharges) this.assistCharges = [...msg.assistCharges];
        if (msg.assistRecharge) this.assistRecharge = [...msg.assistRecharge];
        else if (msg.supportGauge) {
          for (const s of [0, 1] as const) {
            const g = THREE.MathUtils.clamp(msg.supportGauge[s], 0, 100);
            this.assistCharges[s] = Math.min(ASSIST_CHARGE_LIMIT, Math.floor(g / 50));
            this.assistRecharge[s] = this.assistCharges[s] >= ASSIST_CHARGE_LIMIT
              ? 0
              : ((g % 50) / 50) * ASSIST_RECHARGE_SECONDS;
          }
        }
        if (msg.p2ComboCount !== undefined) {
          this.comboCount = msg.p2ComboCount;
          this.comboDamage = msg.p2ComboDamage ?? 0;
          this.guestComboRatio = msg.p2ComboRatio ?? 1;
          this.comboMoveName = msg.p2ComboMove ?? '';
          this.comboTimer = msg.p2ComboCount >= 2 ? 2.0 : 0;
          if (this.comboTimer === 0) this.hud.comboDisplay?.classList.add('hidden');
        }
        this.syncGuestProjectiles(msg.projectiles ?? []);
        this.towerHazards.syncRemote(msg.towerOrbs ?? []);
        if (msg.type === 'reconnect_sync' && this.onlineDisconnectPaused) {
          this.restoreKirinCinematic(msg.kirin);
          this.onlineDisconnectPaused = false;
          this.net?.confirmReconnect();
          this.reconnectOverlay?.classList.add('hidden');
          this.net?.send({ type: 'reconnect_ack' });
          this.showToast('CONEXÃO RESTABELECIDA!', '#4ade80');
        }
      } else if (msg.type === 'event_feel') {
        if (msg.breakerSlot !== undefined && msg.assistRescue) {
          this.startAssistRescue(msg.breakerSlot, msg.assistRescue);
        }
        if (msg.breakerSlot === 0) {
          this.comboCount = 0;
          this.comboDamage = 0;
          this.comboTimer = 0;
        }
        if (msg.shake) this.shakeIntensity = Math.max(this.shakeIntensity, this.reduceMotion ? msg.shake * 0.2 : msg.shake);
        if (msg.hitstop) this.hitstopTimer = Math.max(this.hitstopTimer, msg.hitstop);
        if (msg.fovKick) this.fovKick = Math.max(this.fovKick, this.reduceMotion ? Math.min(4, msg.fovKick * 0.25) : msg.fovKick);
        if (msg.impactFrame && !this.reduceFlashes) {
          this.impactFrameTimer = Math.max(this.impactFrameTimer, msg.impactFrame);
          this.hud.impactFrame?.classList.remove('hidden');
        }
        if (msg.finisherSlot !== undefined) {
          triggerHaptic(25, this.hapticsEnabled);
          const fighter = msg.finisherSlot === 0 ? this.p1 : this.p2;
          sound.finisher(fighter.config.finisherTone);
          if (msg.finisherName) this.showToast(msg.finisherName, fighter.config.primaryColor);
          this.comboCameraHold = CAMERA_FLANK_TUNING.comboCameraHold;
        }
      } else if (msg.type === 'event_cinematic') {
        const f = msg.slot === 0 ? this.p1 : this.p2;
        if (f.gyro && msg.mode === 'ultimate') {
          const target = f === this.p1 ? this.p2 : this.p1;
          f.gyroCinematicConfirmed = true;
          this.vfx.spawnRotationOrbit(target.position.clone().add(new THREE.Vector3(0, 1.3, 0)), (msg.duration ?? 1.85) * 0.25);
        }
        this.triggerCinematic(f, msg.mode, msg.duration, msg.ultimateName);
        if (msg.mode === 'awakening') {
          sound.awaken();
          sound.announce('awakening');
        } else {
          sound.ultimateStart(f.config.id);
        }
      } else if (msg.type === 'event_toast') {
        this.showToast(msg.text, msg.color);
        if (msg.cue === 'combat_insight') sound.combatInsight();
      } else if (msg.type === 'event_round') {
        this.showToast(msg.text, msg.color);
        if (msg.soundKind === 'ko') {
          sound.stopMatchAudio();
          sound.ko();
          sound.announce('ko');
        } else if (msg.soundKind === 'fight') {
          sound.announce('fight');
        } else if (msg.soundKind === 'tick') {
          sound.select();
        }
      } else if (msg.type === 'event_fx') {
        if (msg.dashNoticeSeq !== undefined &&
          !this.acceptDashNotice(msg.dashNoticeSeq, msg.dashNoticeRound ?? this.roundNumber, msg.dashNoticeSnapshot ?? this.lastSyncSeq)) return;
        const pos = new THREE.Vector3(msg.x, msg.y, msg.z);
        this.vfx.withPower(msg.power, () => {
          if (msg.fx === 'shockwave') this.vfx.spawnShockwave(pos, msg.color ?? 0x38bdf8, msg.scale ?? 6, msg.duration ?? 0.4);
          else if (msg.fx === 'divergent_echo') this.vfx.spawnDivergentEcho(pos, msg.yaw ?? 0, msg.scale ?? 1);
          else if (msg.fx === 'hebi_finisher') this.vfx.spawnHebiFinisher(pos, msg.yaw ?? 0, msg.scale ?? 1, msg.pattern === 1);
          else if (msg.fx === 'hebi_smoke') this.vfx.spawnHebiSmoke(pos);
          else if (msg.fx === 'hebi_manda') this.vfx.spawnMandaEmerge(pos, msg.yaw ?? 0, msg.scale ?? 3.1);
          else if (msg.fx === 'hebi_eiso') this.vfx.spawnHebiEiso(pos, msg.yaw ?? 0, msg.scale ?? 7.6);
          else if (msg.fx === 'hebi_lightning') this.vfx.spawnHebiLightning(pos, msg.yaw ?? 0, msg.color ?? 0x60dafa, msg.scale ?? 1.25);
          else if (msg.fx === 'kirin_storm') this.vfx.spawnKirinStorm(pos,
            new THREE.Vector3(msg.tx ?? msg.x, msg.ty ?? 0, msg.tz ?? msg.z), msg.duration ?? 1.875, msg.pattern === 1);
          else if (msg.fx === 'sparks') this.vfx.spawnHitSparks(pos, msg.color ?? 0x38bdf8, msg.scale ?? 12, msg.pattern, msg.duration);
          else if (msg.fx === 'gyro_spin') this.vfx.spawnGyroSpinStrike(pos, msg.yaw ?? 0, msg.color ?? 0x56d69a, msg.scale ?? 2.1);
          else if (msg.fx === 'slash') this.vfx.spawnSlashArc(pos, msg.yaw ?? 0, msg.color ?? 0x38bdf8, msg.scale ?? 2.4, msg.tilt);
          else if (msg.fx === 'cursed_cuts') this.vfx.spawnCursedCuts(pos, msg.yaw ?? 0, msg.scale ?? 4, msg.pattern ?? 0);
          else if (msg.fx === 'shrine') this.vfx.spawnMalevolentShrine(pos, msg.yaw ?? 0, msg.scale ?? 0.9);
          else if (msg.fx === 'ult_telegraph') this.vfx.spawnUltimateTelegraph(
            pos,
            msg.yaw ?? 0,
            msg.color ?? 0x38bdf8,
            msg.pattern === 0 ? 'sphere' : 'capsule',
            msg.scale ?? 6,
            msg.tilt ?? 1.2,
            msg.duration ?? 0.35
          );
          else if (msg.fx === 'awakening_power' || msg.fx === 'rotation_orbit') {
            if (msg.power) this.vfx.renderPowerEvent(msg.power, msg);
          } else if (msg.fx === 'quake') {
            this.vfx.spawnQuakeCrack(pos, msg.scale ?? 4.5);
            sound.quake();
          } else if (msg.fx === 'afterimage') this.vfx.replayAfterimage(pos, msg);
          else if (msg.fx === 'rocks') {
            this.vfx.spawnEarthquakeRocks(pos);
            sound.quake();
          } else if (msg.fx === 'tsunamis') this.vfx.spawnTwinTsunamis(pos, msg.scale ?? 32);
          else if (msg.fx === 'pillars') {
            this.vfx.spawnCataclysmPillars(pos);
            sound.ultimateImpact('whitebeard');
          } else if (msg.fx === 'haki') this.vfx.spawnConquerorHaki(pos, msg.scale ?? 15);
          else if (msg.fx === 'stun') this.vfx.spawnStunHalo(pos, msg.scale ?? 1.2);
          else if (msg.fx === 'domain') this.vfx.spawnUnlimitedVoid(pos, msg.scale ?? 4.5);
          else if (msg.fx === 'drills') {
            this.vfx.spawnGroundDrills(pos, msg.color ?? 0x10b981, msg.scale ?? 7);
            sound.drill();
          } else if (msg.fx === 'gigadrill') {
            this.vfx.spawnGigaDrill(pos, new THREE.Vector3(msg.tx ?? 0, msg.ty ?? 1.5, msg.tz ?? 0));
          } else if (msg.fx === 'blackflash') {
            this.vfx.spawnBlackFlashRays(pos, msg.scale ?? 1, false);
            sound.blackFlash();
          } else if (msg.fx === 'laser') this.vfx.spawnPurpleErasureTrail(pos, new THREE.Vector3(msg.tx ?? 0, msg.ty ?? 0, msg.tz ?? 1), msg.scale ?? 55);
          else if (msg.fx === 'purple') {
            this.vfx.spawnHollowPurpleExplosion(pos);
            sound.ultimateImpact('gojo');
          } else if (msg.fx === 'wallsplat') {
            this.vfx.spawnWallSplat(pos, msg.yaw ?? 0, msg.color ?? 0xf97316);
            sound.wallSplat();
          }
        });
      } else if (msg.type === 'event_ko') {
        if (this.matchEnded) return;
        this.matchEnded = true;
        const loser = msg.winnerSlot === 1 ? this.p1 : this.p2;
        loser.rig.setAwakened(false);
        this.clearMatchCombatEffects();
        sound.stopMatchAudio('off');
        sound.ko();
        if (msg.dramatic && this.tournamentPresentation && !this.reducedEffects) {
          this.startDramaticFinish(loser);
          this.koTimeoutId = window.setTimeout(() => {
            this.koTimeoutId = null;
            this.clearDramaticFinish();
            this.onMatchEndCallback(msg.winner, msg.subtitle, msg.winnerSlot ?? 0);
          }, FINISH_SECONDS * 1000);
        } else this.onMatchEndCallback(msg.winner, msg.subtitle, msg.winnerSlot ?? 0);
      }
    }
  }

  private captureSnapshot(f: Fighter): FighterSnapshot {
    return {
      gyro: f.gyro?.snapshot(),
      gyroAging: f.gyroAging || undefined,
      gyroUltimateName: f.gyroUltimateName || undefined,
      x: f.position.x,
      y: f.position.y,
      z: f.position.z,
      vx: f.velocity.x,
      vy: f.velocity.y,
      vz: f.velocity.z,
      yaw: f.yaw,
      hp: f.hp,
      maxHp: f.maxHp,
      externalCombatModifiers: { ...f.externalCombatModifiers },
      guard: f.guard,
      stormGauge: f.stormGauge,
      state: f.state,
      awakened: f.awakened,
      awakeningTimer: f.awakeningTimer,
      isBlocking: f.isBlocking,
      parryWindow: f.isParryWindowActive(),
      comboStep: f.comboStep,
      insightRemaining: f.config.combatInsight && f.hp > 0 ? f.insightRemaining : undefined,
      chargeInsight: f.chargeHasInsight,
      chargeTier: f.releasedChargeTier,
      skillMotionActive: f.skillMotionActive || undefined,
      atmosphericPreparation: f.config.atmosphericPreparationDuration ? f.atmosphericPreparation : undefined,
      mandaMark: f.mandaMark?.toArray(),
      predictiveM1: f.config.combatInsight && f.state === 'attack' && f.comboStep === 1 ? f.predictiveM1 : undefined,
      m1Awakened: f.m1Awakened || undefined,
      wings: f.hebi ? { spent: f.hebi.wingDashSpent, glideRemaining: f.hebi.glideRemaining,
        gliding: f.hebi.gliding, dashing: f.wingDashActive, rebirthUsed: f.hebi.rebirthUsed } : undefined,
      rollElapsed: f.state === 'roll' ? f.rollElapsed : undefined,
      grab: f.grabPhase && f.grabStyle
        ? { id: f.grabId, phase: f.grabPhase, style: f.grabStyle, elapsed: f.grabElapsed,
          recovery: f.grabRecovery, skillCapture: f.grabIsSkillCapture || undefined }
        : undefined,
      comboAerial: f.comboAerial,
      comboRoute: f.comboRoute,
      attackElapsed: f.attackElapsed,
      attackStartup: f.attackStartup,
      attackDuration: f.attackDuration,
      actionRecovery: f.actionRecovery,
      skillInputMask: f.activeSkills.reduce((mask, _, slot) => mask | (f.canUseSkill(slot) ? 1 << slot : 0), 0),
      stateRemaining: Math.round(Math.max(0, f.stateTimer) * 100) / 100,
      invulnerabilityRemaining: Math.round(f.invulnTimer * 100) / 100,
      comboHitsTaken: f.hitsTakenInCombo,
      activeSkillId: f.activeSkillId,
      skillElapsed: f.skillElapsed,
      skillStartup: f.skillStartup,
      onGround: f.onGround,
      switchDashIn: f.switchDashIn || undefined,
      bisentoSpinning: f.isBisentoSpinning(),
      skillCooldowns: [
        f.skillCooldowns[0],
        f.skillCooldowns[1],
        f.skillCooldowns[2],
        f.skillCooldowns[3],
      ],
    };
  }

  private createStateSyncPayload(): StateSyncPayload {
    if (!this.p1 || !this.p2) throw new Error('Cannot sync a match without both fighters.');
    return {
      seq: ++this.netSeq,
      matchTime: this.matchTime,
      roundNumber: this.roundNumber,
      p1Rounds: this.p1Rounds,
      p2Rounds: this.p2Rounds,
      roundTransition: this.roundTransitionTimer > 0,
      roundTransitionTimer: this.roundTransitionTimer,
      p1: this.captureSnapshot(this.p1),
      p2: this.captureSnapshot(this.p2),
      p1Assist: this.assistFighters[0] ? this.captureSnapshot(this.assistFighters[0]) : undefined,
      p2Assist: this.assistFighters[1] ? this.captureSnapshot(this.assistFighters[1]) : undefined,
      p1AssistActive: this.assistActiveTimers[0] > 0,
      p2AssistActive: this.assistActiveTimers[1] > 0,
      p1Swapped: this.teamSwapped?.[0] ?? false,
      p2Swapped: this.teamSwapped?.[1] ?? false,
      assistCharges: [...this.assistCharges],
      assistRecharge: [...this.assistRecharge],
      supportGauge: [this.getSupportGauge(0), this.getSupportGauge(1)],
      p2ComboCount: this.p2ComboCount,
      p2ComboDamage: this.p2ComboDamage,
      p2ComboRatio: this.p1.comboBudgetRatio,
      p2ComboMove: this.p2ComboMove,
      projectiles: this.vfx.projectiles.map((p) => ({
        id: p.mesh.id,
        power: p.power, powerCue: p.powerCue,
        x: p.position.x,
        y: p.position.y,
        z: p.position.z,
        vx: p.velocity.x,
        vy: p.velocity.y,
        vz: p.velocity.z,
        radius: p.radius,
        color: p.color,
        visual: p.kind === 'cursed_slash' ? 'slash' :
          p.kind === 'arrow' || p.kind === 'hebi_shuriken' || p.kind === 'hebi_dragon' ? p.kind : undefined,
      })),
      towerOrbs: this.towerHazards.snapshots(),
    };
  }

  private syncGuestProjectiles(list: ProjectileSnapshot[]) {
    while (this.guestProjMeshes.length < list.length) {
      const m = new THREE.Mesh(
        this.guestProjGeo,
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending })
      );
      this.scene.add(m);
      this.guestProjMeshes.push(m);
      this.guestProjStates.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), active: false });
    }
    for (let i = 0; i < this.guestProjMeshes.length; i++) {
      const m = this.guestProjMeshes[i];
      const st = this.guestProjStates[i];
      if (i < list.length) {
        const p = list[i];
        this._v1.set(p.x, p.y, p.z);
        if (!st.active || (p.id !== undefined && st.id !== p.id) || m.position.distanceToSquared(this._v1) > 64) {
          m.position.copy(this._v1);
        }
        st.id = p.id;
        st.pos.copy(this._v1);
        st.vel.set(p.vx, p.vy, p.vz);
        st.active = true;
        m.visible = true;
        const material = m.material as THREE.MeshBasicMaterial;
        const powerKey = p.power && JSON.stringify([p.power.id, p.power.awakened, p.power.detail, p.powerCue, p.radius, p.color, p.visual]);
        if (m.userData.powerKey !== powerKey) {
          const previous = m.userData.powerMotif as THREE.Group | undefined;
          if (previous) { previous.removeFromParent(); disposeObject3D(previous); }
          const radius = p.visual ? p.radius : p.radius / Math.max(.5, p.radius);
          const motif = p.power && createPowerMotif(p.power, radius, p.powerCue ? p.color : undefined);
          m.userData.powerKey = powerKey;
          m.userData.powerMotif = motif?.root;
        }
        const visualKey = p.visual ? [p.visual, p.radius, p.color].join(':') : undefined;
        if (m.userData.visualKey !== visualKey) {
          const previous = m.userData.classicVisual as THREE.Object3D | undefined;
          if (previous) {
            previous.removeFromParent();
            disposeObject3D(previous);
          }
          const classic = p.visual === 'slash' ? createCursedCut(p.radius * 3.2, p.color)
            : p.visual === 'arrow' ? createFlameArrow(p.radius, p.color)
            : p.visual === 'hebi_shuriken' || p.visual === 'hebi_dragon'
              ? createHebiProjectile(p.visual, p.radius, p.color) : undefined;
          if (classic) m.add(classic);
          m.userData.classicVisual = classic;
          m.userData.visualKey = visualKey;
        }
        const visual = m.userData.classicVisual as THREE.Object3D | undefined;
        const motif = m.userData.powerMotif as THREE.Group | undefined;
        if (motif && motif.parent !== m) m.add(motif);
        material.visible = !visual;
        material.color.setHex(p.color);
        m.scale.setScalar(visual ? 1 : Math.max(0.5, p.radius));
        if (visual) {
          m.lookAt(this._v1.copy(m.position).add(st.vel));
          if (p.visual === 'slash') m.rotateZ(-0.45);
        }
      } else {
        st.active = false;
        m.visible = false;
      }
    }
  }

  private clearGuestProjectiles() {
    for (const mesh of this.guestProjMeshes) {
      mesh.removeFromParent();
      (mesh.material as THREE.Material).dispose();
      for (const child of mesh.children) disposeObject3D(child);
    }
    this.guestProjMeshes.length = 0;
    this.guestProjStates.length = 0;
  }

  private updateGuestFighterVisuals(dt: number, first: Fighter, second: Fighter) {
    const firstLeads = isGroundedGrabPair(first, second);
    if (!firstLeads && !isGroundedGrabPair(second, first)) {
      first.updateGuestVisuals(dt, this.guestP1TargetPos, this.guestP1TargetYaw);
      second.updateGuestVisuals(dt, this.guestP2TargetPos, this.guestP2TargetYaw);
      return;
    }

    const leader = firstLeads ? first : second;
    const follower = firstLeads ? second : first;
    const leaderTarget = firstLeads ? this.guestP1TargetPos : this.guestP2TargetPos;
    const followerTarget = firstLeads ? this.guestP2TargetPos : this.guestP1TargetPos;
    leader.updateGuestVisuals(dt, leaderTarget, firstLeads ? this.guestP1TargetYaw : this.guestP2TargetYaw);
    const gap = Math.hypot(followerTarget.x - leaderTarget.x, followerTarget.z - leaderTarget.z);
    const position = this._v1.set(leader.position.x + Math.sin(leader.yaw) * gap,
      leader.position.y + followerTarget.y - leaderTarget.y, leader.position.z + Math.cos(leader.yaw) * gap);
    follower.updateGuestVisuals(dt, position, leader.yaw + Math.PI, true);
  }

  private applySnapshot(f: Fighter, s: FighterSnapshot, isP1: boolean, isAssist = false, opponent?: FighterSnapshot) {
    if (isAssist && isP1) {
      this.guestAssist1TargetPos.set(s.x, s.y, s.z);
      this.guestAssist1TargetYaw = s.yaw;
    } else if (isAssist) {
      this.guestAssist2TargetPos.set(s.x, s.y, s.z);
      this.guestAssist2TargetYaw = s.yaw;
    } else if (isP1) {
      this.guestP1TargetPos.set(s.x, s.y, s.z);
      this.guestP1TargetYaw = s.yaw;
    } else {
      this.guestP2TargetPos.set(s.x, s.y, s.z);
      this.guestP2TargetYaw = s.yaw;
    }
    const prevState = f.state;
    const prevHp = f.hp;
    const prevGuard = f.guard;
    const prevComboStep = f.comboStep;
    const prevComboAerial = f.comboAerial;
    const prevSkillId = f.activeSkillId;
    const throwRecovery = opponent?.grab;
    const releaseStyle = prevState === 'captured' && !f.grabIsSkillCapture && !s.grab &&
      throwRecovery?.phase === 'recover' && throwRecovery.recovery === GRAB_RECOVERY &&
      throwRecovery.id === f.grabId && f.grabStyle;
    const releasesTarget = f.grabPhase === 'throw' && prevState === 'grab' &&
      s.grab?.phase === 'recover' && s.grab.recovery === GRAB_RECOVERY && s.grab.id === f.grabId;
    if (releaseStyle || releasesTarget) {
      // The next render may be frozen by the release hitstop. Align the impact pose to its snapshot.
      f.position.set(s.x, s.y, s.z);
      f.yaw = s.yaw;
      f.rig.root.position.copy(f.position);
      f.rig.root.rotation.y = s.yaw;
    }
    if (s.externalCombatModifiers) {
      f.setExternalCombatModifiers(s.externalCombatModifiers);
    }
    if (s.maxHp !== undefined) f.maxHp = s.maxHp;
    f.velocity.set(s.vx, s.vy, s.vz);
    f.hp = s.hp;
    f.guard = s.guard;
    f.stormGauge = s.stormGauge;
    f.state = s.state;
    f.rollElapsed = s.rollElapsed ?? 0;
    f.onGround = s.onGround;
    const guardBroken = prevGuard > 0 && s.guard === 0 && !s.isBlocking && s.state === 'hitstun';
    if (guardBroken) f.playImpactReaction('guardBreak', s.yaw);
    else if (s.isBlocking && !s.parryWindow && s.guard < prevGuard) f.playImpactReaction('block', s.yaw);
    else if (!s.isBlocking && s.hp < prevHp) {
      const releasePose = releaseStyle ? FIGHTER_CONFIGS[releaseStyle].grab?.defender : undefined;
      f.playImpactReaction('hit', s.yaw, releasePose);
    }
    f.switchDashIn = s.switchDashIn === true;
    f.guestBisentoSpinning = s.bisentoSpinning;
    f.awakened = s.awakened;
    f.syncAwakeningAppearance();
    f.awakeningTimer = s.awakeningTimer;
    f.gyroAging = s.gyroAging ?? 0;
    f.gyroUltimateName = s.gyroUltimateName ?? '';
    if (s.state !== 'ultimate') f.gyroCinematicConfirmed = false;
    if (s.gyro) f.gyro?.applySnapshot(s.gyro);
    f.isBlocking = s.isBlocking;
    f.wantBlock = s.isBlocking;
    f.guestParryWindow = s.parryWindow ?? false;
    f.comboStep = s.comboStep;
    f.insightRemaining = f.config.combatInsight && f.hp > 0 ? s.insightRemaining ?? 0 : 0;
    f.guestChargeInsight = s.state === 'skill' ? s.chargeInsight : undefined;
    f.guestChargeTier = s.state === 'skill' ? s.chargeTier : undefined;
    f.skillMotionActive = s.state === 'skill' && s.skillMotionActive === true;
    f.atmosphericPreparation = s.atmosphericPreparation ?? 0;
    f.guestMandaMark = s.mandaMark ? (f.guestMandaMark ?? new THREE.Vector3()).fromArray(s.mandaMark) : undefined;
    f.predictiveM1 = !!f.config.combatInsight && s.state === 'attack' && s.comboStep === 1 && s.predictiveM1 === true;
    f.m1Awakened = s.state === 'attack' && s.m1Awakened === true;
    if (f.hebi && s.wings) {
      f.hebi.wingDashSpent = s.wings.spent;
      f.hebi.glideRemaining = s.wings.glideRemaining;
      f.hebi.gliding = s.wings.gliding;
      f.hebi.rebirthUsed = s.wings.rebirthUsed;
      f.wingDashActive = s.wings.dashing;
    }
    f.grabPhase = s.grab?.phase ?? null;
    f.grabStyle = s.grab?.style ?? null;
    f.grabIsSkillCapture = s.grab?.skillCapture === true;
    f.grabElapsed = s.grab?.elapsed ?? 0;
    if (s.grab) {
      f.grabId = s.grab.id;
      f.grabRecovery = s.grab.recovery;
    }
    f.comboAerial = s.comboAerial ?? false;
    f.comboRoute = s.comboRoute;
    f.attackStartup = s.attackStartup;
    f.attackDuration = s.attackDuration || 0.36;
    f.guestActionRecovery = s.actionRecovery ?? 0;
    if (!isP1 && !isAssist) this.guestSkillInputMask = s.skillInputMask;
    f.stateTimer = s.stateRemaining ?? 0;
    f.invulnTimer = s.invulnerabilityRemaining ?? 0;
    f.hitsTakenInCombo = s.comboHitsTaken ?? 0;
    f.activeSkillId = s.activeSkillId || '';
    f.skillStartup = s.skillStartup || 0.3;
    // Avoid micro-stutter: only snap attackElapsed / skillElapsed when entering a new action or drift > 80ms
    if (prevState !== 'attack' || prevComboStep !== s.comboStep || prevComboAerial !== f.comboAerial ||
      Math.abs(f.attackElapsed - s.attackElapsed) > 0.08) {
      f.attackElapsed = s.attackElapsed;
    }
    if (prevState !== s.state || prevSkillId !== s.activeSkillId || Math.abs(f.skillElapsed - s.skillElapsed) > 0.08) {
      f.skillElapsed = s.skillElapsed ?? 0;
    }
    f.skillCooldowns[0] = s.skillCooldowns[0];
    f.skillCooldowns[1] = s.skillCooldowns[1];
    f.skillCooldowns[2] = s.skillCooldowns[2];
    f.skillCooldowns[3] = s.skillCooldowns[3];
  }

  private bindEvents() {
    const { signal } = this.abortController;
    this.hud.towerConditionInfo?.addEventListener(
      'click',
      () => {
        const details = this.hud.towerConditionDetails;
        const button = this.hud.towerConditionInfo;
        if (!details || !button) return;
        const expanded = button.getAttribute('aria-expanded') !== 'true';
        button.setAttribute('aria-expanded', String(expanded));
        details.classList.toggle('hidden', !expanded);
      },
      { signal }
    );

    window.addEventListener(
      'resize',
      () => {
        const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setPixelRatio(Math.min(dpr, this.maxPixelRatio));
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.postFx.resize(window.innerWidth, window.innerHeight);
      },
      { signal }
    );

    window.addEventListener(
      'keydown',
      (e) => {
        const code = e.code;
        if (e.defaultPrevented || this.matchMenuOpen) return;
        if (code === 'Escape' && this.canOpenMatchMenu()) {
          e.preventDefault();
          if (!e.repeat) this.onMatchMenuRequest?.();
          return;
        }
        if (this.onlineDisconnectPaused) {
          this.keys.clear();
          return;
        }
        if (!this.running || this.matchEnded || !this.p1 || !this.p2) return;
        const skillSlot = this.skillSlotForCode(code);
        const localFighter = this.matchMode === 'online_guest' ? this.p2 : this.p1;
        if (e.repeat && skillSlot !== -1 && localFighter.activeSkills[skillSlot].charge) return;
        if (this.matchMode === 'training' && code === 'F8' && (this.labRecording.isRecording || this.labRecording.isPlaying)) {
          e.preventDefault();
          if (!e.repeat) this.stopLabRecording();
          return;
        }
        if (code === 'F7' && this.matchMode === 'training' && this.labPaused) {
          e.preventDefault();
          if (!e.repeat) this.labStep = true;
          return;
        }
        const usingPanel = e.target instanceof Element &&
          !!e.target.closest('#training-panel, #training-toggle, #combat-debug');
        if (usingPanel && code !== 'Escape' && code !== 'F2' &&
          (code !== 'KeyT' || Object.values(this.keybinds).includes(code))) return;
        if (e.repeat && (code === this.keybinds.assist || code === this.keybinds.switchLeader)) return;
        if (!usingPanel) this.keys.add(code);
        if ((code === 'F2' || (code === 'KeyT' && !Object.values(this.keybinds).includes(code))) && e.repeat) return;

        const isBoundAction = Object.values(this.keybinds).includes(code);
        if (!isBoundAction && code === 'KeyT' && this.matchMode === 'training') {
          this.onMatchMenuRequest?.(true);
        } else if (!isBoundAction && code === 'Backspace' && this.matchMode === 'training') {
          e.preventDefault();
          this.resetTrainingPositions();
        } else {
          if (code === this.keybinds.lockon || code === this.keybinds.jump) e.preventDefault();
          this.handleActionDown(code);
        }
      },
      { signal }
    );

    const releaseInputs = () => {
      for (const code of this.keys) if (this.skillSlotForCode(code) !== -1) this.handleActionUp(code);
      this.keys.clear();
      this.freeMoveHeading.reset();
      this.labInputs.releaseAll(0);
      this.labRecording.releaseInputs();
      if (this.running) this.handleActionUp(this.keybinds.block);
    };
    window.addEventListener('blur', releaseInputs, { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) releaseInputs();
    }, { signal });
    document.addEventListener('focusin', (event) => {
      if (event.target instanceof Element &&
        event.target.closest('#training-panel, #training-toggle, #combat-debug')) releaseInputs();
    }, { signal });
    window.addEventListener(
      'keyup',
      (e) => {
        this.handleActionUp(e.code);
      },
      { signal }
    );

    this.canvas.addEventListener(
      'mousedown',
      (e) => {
        if (e.target instanceof Element && e.target.closest('#training-panel, #training-toggle, #combat-debug')) return;
        if (!this.running && this.armoryFocusId && e.button === 0) {
          this.armoryDragging = true;
          this.armoryLastMouseX = e.clientX;
          return;
        }
        this.handleActionDown(`Mouse${e.button}`);
      },
      { signal }
    );

    window.addEventListener(
      'mouseup',
      (e) => {
        if (e.button === 0) {
          this.armoryDragging = false;
        }
        this.handleActionUp(`Mouse${e.button}`);
      },
      { signal }
    );
    window.addEventListener(
      'mousemove',
      (e) => {
        if (this.running && (this.p1?.gyro || this.p2?.gyro)) {
          const rect = this.canvas.getBoundingClientRect();
          this.guidedPointer.set(2 * (e.clientX - rect.left) / Math.max(1, rect.width) - 1,
            1 - 2 * (e.clientY - rect.top) / Math.max(1, rect.height)).clampScalar(-1, 1);
        }
        if (!this.armoryDragging) return;
        const dx = e.clientX - this.armoryLastMouseX;
        this.armoryLastMouseX = e.clientX;
        this.armorySpinYaw += dx * 0.012;
      },
      { signal }
    );

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
  }

  private handleActionDown(code: string) {
    if (this.matchMenuOpen) return;
    if (this.labRecording.isRecording && code !== 'F2') {
      const action = this.labActionForCode(code);
      if (action) this.labRecording.queue(action, true);
      return;
    }
    if (this.running && this.matchMode === 'training' && this.labPaused && code !== 'F2' && code !== this.keybinds.lockon) {
      const action = this.labActionForCode(code);
      if (action && !action.startsWith('move') && this.labQueuedInputs.length < 63) {
        this.keys.add(code);
        this.labQueuedInputs.push({ code, held: new Set(this.keys) });
        return;
      }
      if (action && !action.startsWith('move')) return;
    }
    this.processActionDown(code);
  }

  private processActionDown(code: string) {
    const capture = this.labInputOptions.enabled && this.matchMode === 'training' && this.running && !this.matchEnded;
    const breaker = capture && code === this.keybinds.assist && this.p1?.state === 'hitstun';
    const result = this.dispatchActionDown(code);
    if (!capture) return;
    const action = this.labActionForCode(code);
    if (action) this.labInputs.press(0, code, breaker ? 'Breaker' : LAB_INPUT_LABELS[action], result);
  }

  private labActionForCode(code: string) {
    return (Object.keys(LAB_INPUT_LABELS) as GameAction[]).find(action => this.keybinds[action] === code);
  }

  private skillSlotForCode(code: string): number {
    const { skill1, skill2, skill3, skill4 } = this.keybinds;
    return [skill1, skill2, skill3, skill4].indexOf(code);
  }

  private dispatchActionDown(code: string) {
    if (!this.running || this.matchEnded || this.onlineDisconnectPaused || !this.p1 || !this.p2) return;
    if (this.isSpectatorView || this.eventIntro) return;
    const kb = this.keybinds;
    const localSide: 0 | 1 = this.localFighterSlot === 1 ? 1 : 0;
    if (this.eventLog && Object.values(kb).includes(code)) {
      this.eventLog.record(localSide, 'press', this.labActionForCode(code) ?? code);
    }
    const local = localSide === 1 ? this.p2 : this.p1;
    const rival = localSide === 1 ? this.p1 : this.p2;

    if (code === 'F2') {
      if (this.matchMode === 'training' || (import.meta.env.DEV && this.matchMode === 'ai' &&
        new URLSearchParams(window.location.search).get('aiDebug') === '1')) {
        this.setCombatDebugVisible(!this.debugVisible);
      }
      return;
    }
    if (this.assistRescue) return;
    if (code === kb.lockon) {
      this.lockedOn = !this.lockedOn;
      this.freeMoveHeading.reset();
      if (this.hud.lockonIndicator) this.hud.lockonIndicator.textContent = `TRAVAR MIRA: ${this.lockedOn ? 'LIGADO' : 'LIVRE'}`;
    } else if (code === kb.jump) {
      this.keys.add(kb.jump);
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'jump' });
      else local.jump();
    } else if (code === kb.dash) {
      const keyLateral = (this.keys.has(kb.moveRight) ? 1 : 0) - (this.keys.has(kb.moveLeft) ? 1 : 0);
      const analogLateral = this.analogMove.x > 0.35 ? 1 : this.analogMove.x < -0.35 ? -1 : 0;
      const lateral = keyLateral !== 0 ? keyLateral : analogLateral;
      const forwardHeld = (this.keys.has(kb.moveUp) && !this.keys.has(kb.moveDown)) || this.analogMove.y < -0.55;
      const applyMirror = this.matchMode !== 'online_guest';
      const mv = this.getMoveVector(applyMirror);
      const neutral = mv.lengthSq() < 0.01;
      if (!this.lockedOn && neutral) {
        const facing = this.getControlYaw(local);
        mv.set(Math.sin(facing), 0, Math.cos(facing));
        if (applyMirror && this.mirrorMovementInverted) mv.negate();
      }
      const forwardDash = (forwardHeld && lateral === 0) || (!this.lockedOn && neutral);
      if (this.matchMode === 'online_guest') {
        const evasive = !forwardDash && !neutral && (lateral !== 0 ||
          mv.x * (rival.position.x - local.position.x) + mv.z * (rival.position.z - local.position.z) < 0);
        this.sendGuestAction({ kind: 'dash', dirX: mv.x, dirZ: mv.z, lateral: forwardDash ? 0 : lateral, forward: forwardDash }, evasive);
      } else {
        local.dash(mv, rival, this.vfx, this.combatCallbacks, forwardDash ? 0 : lateral, this.lockedOn,
          forwardDash && !this.mirrorMovementInverted);
      }
    } else if (this.roundTransitionTimer > 0) {
      return;
    } else if (code === kb.attack) {
      if ((this.keys.has(kb.block) || local.isBlocking) && local.inBlockstun) {
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'pushblock' });
        else return local.tryPushblock(rival, this.vfx, this.combatCallbacks);
      } else if (this.matchMode === 'online_guest') {
        this.sendGuestAction({ kind: 'attack', route: this.getComboRoute() });
      } else {
        local.attackM1(rival, this.vfx, this.combatCallbacks, this.getComboRoute(), this.lockedOn);
      }
    } else if (code === kb.grab) {
      if ((this.keys.has(kb.block) || local.isBlocking) && local.inBlockstun) {
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'pushblock' });
        else return local.tryPushblock(rival, this.vfx, this.combatCallbacks);
      } else if (this.matchMode === 'online_guest') {
        this.sendGuestAction({ kind: 'grab' });
      } else {
        return local.startGrab(rival);
      }
    } else if (code === kb.block) {
      if (this.assistHoldActive && (local.state === 'attack' || local.state === 'skill')) {
        this.assistHoldActive = false;
        this.assistHoldConsumed = true;
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'switch' });
        else return this.switchLeader(localSide);
        return;
      }
      this.keys.add(kb.block);
      if (this.matchMode === 'online_guest') this.sendGuestInputNow(true);
      else local.setBlocking(true);
    } else if (this.skillSlotForCode(code) !== -1) {
      const slot = this.skillSlotForCode(code);
      if (this.matchMode === 'online_guest') {
        this.sendGuestAction({ kind: 'skill', slot, hold: !!local.activeSkills[slot].charge });
      } else return local.useSkill(slot, rival, this.vfx, this.combatCallbacks, true);
    } else if (code === kb.awaken) {
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'awaken' });
      else return local.activateAwakening(this.vfx, this.combatCallbacks);
    } else if (code === kb.ultimate) {
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'ultimate' });
      else return local.activateUltimate(rival, this.vfx, this.combatCallbacks);
    } else if (code === kb.switchLeader) {
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'switch' });
      else return this.switchLeader(localSide);
    } else if (code === kb.assist) {
      if (this.keys.has(kb.block) && (local.state === 'attack' || local.state === 'skill')) {
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'switch' });
        else return this.switchLeader(localSide);
      } else if (local.state === 'hitstun') {
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'assist' });
        else return this.summonAssist(localSide);
      } else {
        this.assistHoldActive = true;
        this.assistHoldElapsed = 0;
        this.assistHoldConsumed = false;
      }
    }
  }

  private handleActionUp(code: string) {
    if (this.eventLog && !this.matchEnded && !this.eventIntro && this.localFighterSlot !== null &&
      Object.values(this.keybinds).includes(code)) {
      this.eventLog.record(this.localFighterSlot, 'release', this.labActionForCode(code) ?? code);
    }
    if (this.matchMenuOpen) return;
    this.keys.delete(code);
    if (this.labRecording.isRecording) {
      const action = this.labActionForCode(code);
      if (action) this.labRecording.queue(action, false);
    }
    if (this.labInputOptions.enabled) this.labInputs.release(0, code);
    const slot = this.skillSlotForCode(code);
    const localFighter = this.matchMode === 'online_guest' ? this.p2 : this.p1;
    if (slot !== -1 && this.running && !this.matchEnded && !this.onlineDisconnectPaused &&
      !this.labRecording.isRecording && localFighter?.activeSkills[slot].charge) {
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'skill_release', slot });
      else if (this.matchMode === 'training' && this.labPaused) this.labQueuedInputs.push({ releaseSkill: slot });
      else localFighter.releaseSkill(slot);
    }
    if (code === this.keybinds.assist && this.assistHoldActive) {
      const shouldCallAssist = !this.assistHoldConsumed;
      this.assistHoldActive = false;
      this.assistHoldElapsed = 0;
      this.assistHoldConsumed = false;
      if (shouldCallAssist && this.running && !this.matchEnded && !this.onlineDisconnectPaused &&
        this.roundTransitionTimer <= 0 && !this.labRecording.isRecording && !this.isSpectatorView) {
        const localSide: 0 | 1 = this.localFighterSlot === 1 ? 1 : 0;
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'assist' });
        else this.summonAssist(localSide);
      }
    }
    if (code === this.keybinds.block && this.p1 && !this.isSpectatorView) {
      const local = this.localFighterSlot === 1 ? this.p2 : this.p1;
      if (this.matchMode === 'online_guest') this.sendGuestInputNow(false);
      else if (this.running && this.matchMode === 'training' && this.labPaused && !this.labRecording.isRecording) {
        const last = this.labQueuedInputs.at(-1);
        if (!last || !('releaseGuard' in last)) this.labQueuedInputs.push({ releaseGuard: true });
      } else local?.setBlocking(false);
    }
  }

  private createCombatCallbacks(): CombatCallbacks {
    const emitFeel = (feel: { shake?: number; hitstop?: number; impactFrame?: number; fovKick?: number; finisherSlot?: 0 | 1; finisherName?: string }) => {
      if (this.matchMode === 'online_host' && this.net) {
        this.sendHostRelay({ type: 'event_feel', ...feel });
      }
    };
    return {
      trackMissionCast: (fighter, skillId) => {
        if (this.comboPractice?.skillId === skillId && fighter === this.p1) return { round: this.roundNumber };
        return this.matchMode === 'ai' && fighter === this.p1 && signatureSkills[fighter.config.id].includes(skillId)
          ? { round: this.roundNumber, skillId } : undefined;
      },
      onHit: (attacker, defender, damage, isHeavy, blocked, parried, environmental = false, throwRelease = false, missionCast) => {
        if (this.comboPractice && attacker === this.p1 && defender === this.p2 && !environmental && !blocked && !parried && damage > 0) {
          if (missionCast) this.comboPractice.confirm('skill');
          else if (attacker.state === 'attack' && !throwRelease) {
            if (attacker.comboStep === 1) this.comboPractice.confirm('opening');
            if (attacker.comboStep === 2) this.comboPractice.confirm('followup');
          }
          this.syncComboChallenge();
        }
        if (this.eventLog && !environmental && !blocked && !parried && damage > 0) {
          this.eventLog.record(attacker.slotIndex === 1 ? 1 : 0, 'hit', { damage, heavy: isHeavy, grab: throwRelease });
        }
        if (this.matchMode === 'ai' && attacker.slotIndex === 0 && defender === this.p2 && !environmental &&
          !this.matchEnded && this.roundTransitionTimer <= 0 && (damage > 0 || blocked || parried)) {
          this.profileObservation.participated = true;
          if (!blocked && !parried && damage > 0 && attacker === this.p1) {
            if (throwRelease) this.profileObservation.grabs++;
            if (missionCast?.skillId && !this.profileObservation.signature.includes(attacker.config.id)) {
              this.profileObservation.signature.push(attacker.config.id);
            }
          }
        }
        const stageGoal = this.roundMission?.mission;
        const validStageHit = stageGoal?.kind === 'grab' ? throwRelease : stageGoal?.kind === 'skill' &&
          attacker.config.id === stageGoal.fighterId && Boolean(missionCast?.skillId && stageGoal.skillIds.includes(missionCast.skillId));
        if (validStageHit && this.roundMission && attacker === this.p1 && defender === this.p2 && !environmental &&
          !blocked && !parried && damage > 0 && !this.matchEnded && this.roundTransitionTimer <= 0 && (throwRelease || missionCast)) {
          this.roundMission.recordHit(this.roundNumber, throwRelease, missionCast);
          this.syncStageMission();
        }
        if (this.activeTowerRules && !parried && !blocked && damage > 0 && !throwRelease) {
  if (isHeavy && this.activeTowerRules.heavyDamageMult && this.activeTowerRules.heavyDamageMult > 1) {
    const bonus = Math.round(damage * (this.activeTowerRules.heavyDamageMult - 1));
    defender.hp = Math.max(0, defender.hp - bonus);
  }
}
        const comboHit = !environmental && !throwRelease && !blocked && !parried && damage > 0;
        if (comboHit && attacker.slotIndex === 0 && defender === this.p2) {
          this.comboCount++;
          this.comboDamage += damage;
          this.comboTimer = 2.6;
          if (attacker.state === 'skill' && attacker.activeSkillId) {
            const sk = attacker.activeSkills.find((s) => s.id === attacker.activeSkillId);
            if (sk) this.comboMoveName = sk.name;
          } else if (attacker.state === 'ultimate') {
            this.comboMoveName = attacker.activeUltimate.shortName;
          }
          if (this.comboDamage > this.trainingMaxComboDmg) {
            this.trainingMaxComboDmg = this.comboDamage;
          }
        } else if (comboHit && attacker.slotIndex === 1 && defender === this.p1) {
          this.p2ComboCount++;
          this.p2ComboDamage += damage;
          if (attacker.state === 'skill' && attacker.activeSkillId) {
            const sk = attacker.activeSkills.find((s) => s.id === attacker.activeSkillId);
            if (sk) this.p2ComboMove = sk.name;
          } else if (attacker.state === 'ultimate') {
            this.p2ComboMove = attacker.activeUltimate.shortName;
          }
        }
        if (!environmental && this.matchMode === 'training' && attacker.slotIndex === 0) {
          if (!parried && defender === this.p2 && (blocked || damage > 0)) this.combatLab.observeContact(blocked);
          if (defender === this.p2 && this.combatLab.health === 'infinite') defender.hp = defender.maxHp;
          const tag = parried ? 'PARRY' : blocked ? 'BLOCK' : isHeavy ? 'HEAVY' : 'HIT';
          this.trainingLastHitText = `${damage} DMG (${tag})`;
        }
        if ((defender === this.p1 || defender === this.p2) && defender.hp <= 0 &&
          !this.matchEnded && this.roundTransitionTimer <= 0) {
          if (this.matchMode === 'training') {
            defender.hp = defender.maxHp;
          } else {
            const winningFighter = attacker.slotIndex === 0 ? this.p1 : this.p2;
            if (winningFighter) {
              this.handleRoundEnd(winningFighter, defender, blocked ? 'Nocaute na defesa!' : 'Nocaute Devastador!');
            }
          }
        }
      },
      onComboEnd: (defender) => {
        if (defender === this.p2) {
          if (this.comboPractice) {
            this.comboPractice.resetChain();
            this.syncComboChallenge();
          }
          this.comboCount = 0;
          this.comboDamage = 0;
          this.comboTimer = 0;
          this.comboMoveName = '';
          this.hud.comboDisplay?.classList.add('hidden');
        } else if (defender === this.p1) {
          this.p2ComboCount = 0;
          this.p2ComboDamage = 0;
          this.p2ComboMove = '';
        }
      },
      onCinematic: (fighter, mode, duration) => {
        this.triggerCinematic(fighter, mode, duration);
        if (this.matchMode === 'online_host' && this.net) {
          this.sendHostRelay({
            type: 'event_cinematic',
            slot: fighter.slotIndex as 0 | 1,
            mode,
            duration,
            ultimateName: mode === 'ultimate' ? fighter.activeUltimate.name : undefined,
          });
        }
      },
      onMeleeFinisher: (attacker, name) => {
        if (attacker.comboStep < 2 && !name) return;
        if (name) this.showToast(name, attacker.config.primaryColor);
        sound.finisher(attacker.config.finisherTone);
        triggerHaptic(25, this.hapticsEnabled);
        this.comboCameraHold = CAMERA_FLANK_TUNING.comboCameraHold;
        emitFeel({ finisherSlot: attacker.slotIndex as 0 | 1, finisherName: name });
      },
      onImpactFrame: (duration = 0.07) => {
        if (!this.reduceFlashes) {
          this.impactFrameTimer = Math.max(this.impactFrameTimer, duration);
          this.hud.impactFrame?.classList.remove('hidden');
        }
        emitFeel({ impactFrame: duration });
      },
      onFovKick: (amount) => {
        const applied = this.reduceMotion ? Math.min(4, amount * 0.25) : amount;
        this.fovKick = Math.max(this.fovKick, applied);
        emitFeel({ fovKick: amount });
      },
      onShake: (amount) => {
        const applied = this.reduceMotion ? amount * 0.2 : amount;
        this.shakeIntensity = Math.max(this.shakeIntensity, applied);
        triggerHaptic(amount >= 0.6 ? 25 : 12, this.hapticsEnabled);
        emitFeel({ shake: amount });
      },
      onHitstop: (duration) => {
        this.hitstopTimer = Math.max(this.hitstopTimer, duration);
        emitFeel({ hitstop: duration });
      },
      onAssistCancel: owner => {
        if (owner === this.p1) this.summonAssist(0, false);
        if (owner === this.p2) this.summonAssist(1, false);
      },
      onToast: (text, color = '#38bdf8', cue) => {
        this.showToast(text, color);
        if (cue === 'combat_insight') sound.combatInsight();
        if (this.matchMode === 'online_host' && this.net) {
          this.sendHostRelay({ type: 'event_toast', text, color, cue });
        }
      },
    };
  }

  private triggerCinematic(
    fighter: Fighter,
    mode: 'awakening' | 'ultimate',
    duration?: number,
    ultimateName?: string
  ) {
    this.cinematicDuration = duration ?? (mode === 'ultimate' ? 1.55 : 1.15);
    this.cinematicTimer = this.cinematicDuration;
    this.cinematicMode = mode;
    this.cinematicFocus = fighter;

    const { cinematicBanner: banner, cineStripe: stripe, cineTag: tag, cineTitle: title, cineQuote: quote } = this.hud;
    if (banner && stripe && tag && title && quote) {
      banner.classList.remove('hidden');
      stripe.style.borderColor = fighter.config.primaryColor;
      stripe.style.boxShadow = `0 0 40px ${fighter.config.primaryColor}88`;
      tag.style.color = fighter.config.primaryColor;
      tag.textContent = mode === 'ultimate' ? `ULTIMATE • ${fighter.config.name}` : `AWAKENING • ${fighter.config.name}`;
      title.textContent = mode === 'ultimate' ? ultimateName ?? fighter.activeUltimate.name : fighter.config.awakening.name;
      quote.textContent = mode === 'ultimate'
        ? (fighter.config.splitStormUltimates ? fighter.config.awakenedUltimate?.quote ?? '' : fighter.activeUltimate.quote)
        : fighter.config.awakening.quote;
    }
  }

  private restoreKirinCinematic(kirin?: KirinCinematicSnapshot) {
    if (kirin && (!Number.isFinite(kirin.duration) || !Number.isFinite(kirin.remaining) ||
      kirin.duration <= 0 || kirin.remaining <= 0 || kirin.remaining > kirin.duration)) return;
    if (!kirin && !this.isKirinCinematic) return;
    this.vfx.clearKirinStorm();
    if (!kirin) {
      this.cinematicTimer = 0;
      this.cinematicFocus = null;
      this.hud.cinematicBanner?.classList.add('hidden');
      return;
    }
    const caster = kirin.slot === 0 ? this.p1 : this.p2;
    const target = kirin.slot === 0 ? this.p2 : this.p1;
    if (!caster || !target || caster.config.ultimateSequence.cinematicStyle !== 'kirin') return;
    this.triggerCinematic(caster, 'ultimate', kirin.duration, caster.config.awakenedUltimate?.name);
    this.cinematicTimer = kirin.remaining;
    const casterPosition = kirin.slot === 0 ? this.guestP1TargetPos : this.guestP2TargetPos;
    const targetPosition = kirin.slot === 0 ? this.guestP2TargetPos : this.guestP1TargetPos;
    this.vfx.spawnKirinStorm(casterPosition, targetPosition, kirin.duration * 0.25, kirin.prepared,
      (kirin.duration - kirin.remaining) * 0.25);
  }

  private showToast(text: string, color: string) {
    const el = this.hud.statusToast;
    if (!el) return;
    el.textContent = text;
    el.style.color = color;
    el.classList.remove('hidden');
    this.toastTimer = 1.1;
  }

  public startMatch(config: MatchConfig) {
    this.profileMatchStartedAt = Date.now();
    this.profileObservation = blankObservation();
    this.profileMatchConfig = { p1: config.p1, p2: config.p2, difficulty: config.difficulty };
    this.stopComboChallenge();
    this.setCombatDebugVisible(false);
    this.labPaused = this.labStep = false;
    this.labQueuedInputs.length = 0;
    this.syncLabClock();
    this.debugFrames = new LabAnalysis();
    this.simulationAccumulator = 0;
    this.localRenderReady = false;
    this.showcaseGroup.visible = false;
    this.clearFighters();
    this.vfx.clear();
    this.clearTowerEntities();

    const c1 = FIGHTER_CONFIGS[config.p1];
    const c2 = FIGHTER_CONFIGS[config.p2];

    this.p1 = new Fighter(0, c1, this.scene, new THREE.Vector3(-8, 0, 8), config.p1Skin ?? 'default', config.p1Loadout);
    const mirrorPalette = MIRROR_PALETTES[config.p2];
    const p2Look = config.p1 === config.p2 && (config.p1Skin ?? 'default') === (config.p2Skin ?? 'default') &&
      (!config.p2Loadout?.palette || config.p2Loadout.palette === config.p1Loadout?.palette)
      ? { head: null, torso: null, body: null, weapon: null, ...config.p2Loadout, inheritedPalettes: undefined,
        palette: config.p1Loadout?.palette === mirrorPalette ? 'mv_palette_celestial' : mirrorPalette }
      : config.p2Loadout;
    this.p2 = new Fighter(1, c2, this.scene, new THREE.Vector3(8, 0, -8), config.p2Skin ?? 'default', p2Look);
    this.assistIds = [
      this.getDefaultAssistId(config.p1, config.p1AssistId),
      this.getDefaultAssistId(config.p2, config.p2AssistId),
    ];
    this.assistFighters = [
      new Fighter(0, FIGHTER_CONFIGS[this.assistIds[0]], this.scene, new THREE.Vector3(-10, 0, 8), 'default', undefined, this.p1),
      new Fighter(1, FIGHTER_CONFIGS[this.assistIds[1]], this.scene, new THREE.Vector3(10, 0, -8), 'default', undefined, this.p2),
    ];
    this.academyAssistStacks = [0, 0];
    this.academyDumbbells = [null, null];
    const towerRules = (config.mode ?? 'ai') === 'ai' ? config.towerRules : undefined;
    if (towerRules?.towerId === ACADEMY_TOWER_ID) {
      [this.p1, this.p2].forEach((fighter, side) => {
        if (!fighter) return;
        const dumbbell = createAcademyDumbbell();
        dumbbell.visible = false;
        fighter.attachAcademyWeight(dumbbell);
        this.academyDumbbells[side as 0 | 1] = dumbbell;
      });
    }
    const arenaRadius = towerRules?.arenaRadius ?? ARENA_RADIUS;
    for (const fighter of [this.p1, this.p2, ...this.assistFighters]) {
      if (fighter) fighter.arenaRadius = arenaRadius;
    }
    this.p1.towerBlackFlashFinisher = Boolean(towerRules?.blackFlashFinisher);
    this.p2.towerBlackFlashFinisher = Boolean(towerRules?.blackFlashFinisher);
    this.assistFighters[0]!.rig.root.visible = false;
    this.assistFighters[1]!.rig.root.visible = false;
    this.assistActiveTimers = [0, 0];
    this.assistCharges = [ASSIST_CHARGE_LIMIT, ASSIST_CHARGE_LIMIT];
    this.assistRecharge = [0, 0];
    this.assistRechargeDelay = [0, 0];
    this.teamSwapped = [false, false];
    this.teamSwitchCooldown = [0, 0];
    this.p1Skins = [config.p1Skin ?? 'default', 'default'];
    this.p2Skins = [config.p2Skin ?? 'default', 'default'];
    this.assistHoldActive = false;
    this.assistHoldElapsed = 0;
    this.assistHoldConsumed = false;
    this.bufferedAssistTimer = [0, 0];
    this.p1.faceTarget(this.p2);
    this.p2.faceTarget(this.p1);
    this.guestP1TargetPos.copy(this.p1.position);
    this.guestP2TargetPos.copy(this.p2.position);
    this.guestP1TargetYaw = this.p1.yaw;
    this.guestP2TargetYaw = this.p2.yaw;

    this.matchMode = config.mode ?? 'ai';
    this.localFighterSlot =
      config.localFighterSlot !== undefined
        ? config.localFighterSlot
        : this.matchMode === 'online_guest'
          ? 1
          : this.matchMode === 'online_spectator'
            ? null
            : 0;
    document.getElementById('spectator-live-badge')?.classList.toggle('hidden', !this.isSpectatorView);
    this.labAnalysis = new LabAnalysis();
    this.labMovement = new LabMovement();
    this.labInputs.clear();
    this.combatCallbacks.onLabContact = this.matchMode === 'training' ? (attacker, defender, contact) => {
      if (attacker === this.p1 && defender === this.p2) this.labAnalysis.record(attacker, defender, contact);
      if (this.debugVisible && (attacker === this.p1 || attacker === this.p2)) {
        this.debugFrameSide = attacker.slotIndex + 1;
        this.debugFrames.record(attacker, defender, contact);
      }
    } : undefined;
    this.combatCallbacks.onLabDash = this.matchMode === 'training' ? (fighter, opponent, event) => {
      if (fighter.slotIndex === 0) this.labMovement.recordDash(fighter, opponent, event);
    } : undefined;
    if (this.matchMode === 'training') this.applyLabStartingResources();
    this.ai = this.matchMode === 'ai' ? new FighterAI(config.difficulty) : null;
    this.onlineDisconnectPaused = false;
    this.reconnectOverlay?.classList.add('hidden');
    this.remoteMoveVec.set(0, 0, 0);
    this.remoteBlocking = false;
    this.remoteLockedOn = true;
    this.remoteP1MoveVec.set(0, 0, 0);
    this.remoteP1Blocking = false;
    this.remoteP1GlideHeld = false;
    this.remoteP1LockedOn = true;
    this.netSyncAccum = 0;
    this.pingAccum = 0;
    this.netSeq = 0;
    this.lastSyncSeq = -1;
    this.guestInputSeq = 0;
    this.dashNoticeSeq = 0;
    this.recentDashNotices.clear();
    this.guestGuardPress = 0;
    this.guestGuardHeld = false;
    this.lastRemoteInput.fill(-1);
    this.lastRemoteDodge.fill(-1);
    this.lastRemoteGuardPress.fill(0);
    this.matchTime = 99;
    this.roundNumber = 1;
    this.p1Rounds = 0;
    this.roundMission = undefined;
    this.p2Rounds = 0;
    this.tournamentPresentation = Boolean(config.eventSeries);
    this.eventIntro = this.tournamentPresentation;
    this.roundTransitionTimer = this.eventIntro ? EVENT_INTRO_SECONDS : 0;
    this.clearDramaticFinish();
    this.eventLog = undefined;
    const broadcast = document.getElementById('event-broadcast-toggle');
    if (broadcast) broadcast.hidden = true;
    if (!this.isSpectatorView || !this.tournamentPresentation) document.getElementById('hud')?.classList.remove('broadcast-view');
    if (config.eventSeries) {
      const teams: [EventTeam, EventTeam] = [
        { player: config.eventSeries.players[0], leader: config.p1, assist: this.assistIds[0], skin: config.p1Skin ?? 'default' },
        { player: config.eventSeries.players[1], leader: config.p2, assist: this.assistIds[1], skin: config.p2Skin ?? 'default' },
      ];
      renderEventCard(config.eventSeries, teams, this.isSpectatorView);
      if (this.matchMode === 'online_host') this.eventLog = new MatchInputLog(config.eventSeries, teams);
    }
    this.lastCountdownStage = '';
    this.updateRoundHud();
    this.matchEnded = false;
    this.running = true;
    this.lockedOn = true;
    this.freeMoveHeading.reset();
    this.labFreeMoveHeading.reset();
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;
    this.p2ComboCount = 0;
    this.p2ComboDamage = 0;
    this.trainingMaxComboDmg = 0;
    this.trainingLastHitText = '—';
    this.dummyActionTimer = 0.5;
    this.dummyWasInHitstun = false;
    this.p1HpTrail = c1.maxHp;
    this.p2HpTrail = c2.maxHp;
    this.p1LastBarCount = -1;
    this.p2LastBarCount = -1;
    this.cinematicTimer = 0;
    this.camSmoothedAirY = 0;
    this.lockCameraHeading = null;
    this.grabCamera = undefined;
    this.comboCameraHold = 0;
    this.comboCameraBlend = 0;
    this.camLookTarget.set(0, 2, 0);

    // Reset HUD dirty-check cache
    this.lastTimerText = '';
    this.lastSpeedlinesVisible = false;
    this.dashCameraFov = 0;
    this.hud.speedlinesOverlay?.classList.add('hidden');
    this.lastSkillNames.fill('');
    this.lastSkillCdTexts.fill('__dirty__');
    this.lastHudSkillStates.fill('');
    this.guestSkillInputMask = undefined;
    this.lastUltSlotName = '';
    this.lastPingText = '';
    this.lastP1StormText = '';
    this.lastP2StormText = '';
    this.lastTpLastHit = '';
    this.lastTpMaxCombo = '';
    this.lastTpDummyState = '';
    this.activeTowerRules = towerRules ? { ...towerRules } : null;
    this.p1.towerFighterEffects = getTowerFighterModifier(c1.id, this.activeTowerRules?.playerModifierId)?.fighterEffects;
    this.p2.resistsControl = this.activeTowerRules?.opponentResistsControl === true;
    // Economia de Storm: Round 1 inicia com 30% de barra para ação mais rápida no neutro
    if (this.matchMode !== 'training' || this.combatLab.storm === 'normal') {
      this.p1.stormGauge = 30;
      this.p2.stormGauge = 30;
    }
    this.applyRoundTowerHooks();
    if (this.activeTowerRules) {
      if (this.activeTowerRules.opponentHpMult && this.activeTowerRules.opponentHpMult !== 1) {
        this.p2.maxHp = Math.round(c2.maxHp * this.activeTowerRules.opponentHpMult);
        this.p2.hp = this.p2.maxHp;
        this.p2HpTrail = this.p2.maxHp;
        if (this.assistFighters[1]) {
          this.assistFighters[1].maxHp = this.p2.maxHp;
          this.assistFighters[1].hp = this.p2.maxHp;
        }
      }
      if (this.activeTowerRules.opponentDamageMult && this.activeTowerRules.opponentDamageMult !== 1) {
        this.p2.externalDamageMult = this.activeTowerRules.opponentDamageMult;
      }
      if (this.activeTowerRules.opponentStartsAwakened) {
        this.p2.stormGauge = 100;
        this.p2.activateAwakening(this.vfx, this.combatCallbacks);
      }
      this.showToast(
        this.getTowerRoundBanner(),
        '#facc15'
      );
      this.toastTimer = 2.5;
    }
    this.syncRoundMusic();
    // Populate HUD labels & toggle Training / Ping overlays
    this.setupHudStatic(
      c1,
      c2,
      this.assistIds[0],
      this.assistIds[1],
      config.p1Skin ?? 'default',
      config.p2Skin ?? 'default'
    );
    this.updateTowerConditionHud();
    if (this.hud.lockonIndicator) this.hud.lockonIndicator.textContent = 'LOCK-ON: ON';
    const isOnline = this.matchMode === 'online_host' || this.matchMode === 'online_guest' || this.matchMode === 'online_spectator';
    this.hud.netPingPill?.classList.toggle('hidden', !isOnline);
    this.trainingPanelVisible = false;
    this.syncTrainingPanel();
    const hudRoot = document.getElementById('hud');
    hudRoot?.classList.toggle('guest-view', this.localFighterSlot === 1);
    hudRoot?.classList.toggle('spectator-view', this.isSpectatorView);
    if (this.matchMode === 'training') {
      this.p2.setBlocking(this.dummyMode === 'block');
    }
    this.hud.cinematicBanner?.classList.add('hidden');
    this.hud.comboDisplay?.classList.add('hidden');
    // Reset limpo entre lutas da série: Host envia estado inicial completo imediatamente
    if (this.matchMode === 'online_host' && this.net) {
      const initialPayload = this.createStateSyncPayload();
      this.net.send({ type: 'state_sync', ...initialPayload });
      this.net.broadcastSpectators?.({ type: 'state_sync', ...initialPayload });
    }
  }

  public stopMatch() {
    this.stopComboChallenge();
    this.eventIntro = false;
    this.tournamentPresentation = false;
    this.clearDramaticFinish();
    this.eventLog = undefined;
    if (this.koTimeoutId !== null) {
      clearTimeout(this.koTimeoutId);
      this.koTimeoutId = null;
    }
    sound.stopMatchAudio('off');
    sound.setMatchPaused(false);
    this.matchMenuOpen = false;
    this.menuReleasedSkills.clear();
    this.analogMove.x = 0;
    this.analogMove.y = 0;
    this.assistHoldActive = false;
    this.assistHoldElapsed = 0;
    this.assistHoldConsumed = false;
    this.teamSwitchCooldown = [0, 0];
    this.keys.clear();
    this.onTouchReset?.();
    this.stopLabRecording();
    this.labViewer?.hide();
    this.labDataElement?.classList.add('hidden');
    this.labInputOverlay?.classList.add('hidden');
    document.getElementById('combat-debug')?.classList.add('hidden');
    this.running = false;
    this.onlineDisconnectPaused = false;
    this.reconnectOverlay?.classList.add('hidden');
    this.activeTowerRules = null;
    this.clearTowerEntities();
    this.hud.towerConditionHud?.classList.add('hidden');
    this.hud.towerConditionDetails?.classList.add('hidden');
    this.hud.towerConditionInfo?.setAttribute('aria-expanded', 'false');
    this.clearFighters();
    this.vfx.clear();
    this.showcaseGroup.visible = true;
    this.hud.cinematicBanner?.classList.add('hidden');
    this.hud.trainingPanel?.classList.add('hidden');
    document.getElementById('training-toggle')?.classList.add('hidden');
    document.getElementById('spectator-live-badge')?.classList.add('hidden');
    this.hud.netPingPill?.classList.add('hidden');
  }

  private clearFighters() {
    this.clearAssistRescue();
    this.clearGuestProjectiles();
    if (this.p1) {
      this.p1.gyro?.dispose();
      this.scene.remove(this.p1.rig.root);
      disposeObject3D(this.p1.rig.root);
      this.p1 = null;
    }
    if (this.p2) {
      this.p2.gyro?.dispose();
      this.scene.remove(this.p2.rig.root);
      disposeObject3D(this.p2.rig.root);
      this.p2 = null;
    }
    for (const assist of this.assistFighters) {
      if (!assist) continue;
      assist.gyro?.dispose();
      this.scene.remove(assist.rig.root);
      disposeObject3D(assist.rig.root);
    }
    this.assistFighters = [null, null];
    this.assistActiveTimers = [0, 0];
  }

  private activeTowerRules: ActiveTowerStageRules | null = null;

  private clearTowerEntities() {
    this.towerHazards.clear();
    this.mirrorMovementInverted = false;
    this.elasticGravityLow = true;
    this.stormShuffleTimer = 18;
    this.stormShuffleWarned = false;
    if (this.p1) this.p1.gravityMultiplier = 1;
    if (this.p2) this.p2.gravityMultiplier = 1;
  }

  private applyRoundTowerHooks() {
    this.clearTowerEntities();
    this.towerAnomalyElapsed = 0;
    const rules = this.activeTowerRules;
    if (!rules) return;

    rules.roundAnomalyId = undefined;
    rules.roundAnomalyLabel = undefined;
    rules.roundAnomalyIcon = undefined;
    rules.roundAnomalyDescription = undefined;
    const pool = rules.roundAnomalyPool;
    if (pool?.length) {
      const anomalyId = pool[Math.floor(Math.random() * pool.length)] ?? 'none';
      const anomaly = TOWER_MODIFIERS[anomalyId];
      rules.roundAnomalyId = anomalyId;
      rules.roundAnomalyLabel = anomaly.label;
      rules.roundAnomalyIcon = anomaly.icon;
      rules.roundAnomalyDescription = anomaly.description;
    }
    this.updateTowerConditionHud();
  }

  private getTowerRoundBanner() {
    const rules = this.activeTowerRules;
    if (!rules) return '';
    const anomaly = rules.roundAnomalyLabel
      ? ` • ${rules.roundAnomalyIcon ?? ''} ${rules.roundAnomalyLabel}`
      : '';
    const playerModifier = getTowerFighterModifier(this.p1?.config.id, rules.playerModifierId);
    return `ETAPA ${rules.stageNumber}/${rules.totalStages} • ${rules.modifierIcon ?? ''} ${rules.modifierLabel}${anomaly}` +
      (playerModifier ? ` • ${playerModifier.label}` : '');
  }

  private updateTowerAnomaly(dt: number) {
    const rules = this.activeTowerRules;
    if (!rules || this.roundTransitionTimer > 0) return;
    this.towerAnomalyElapsed += dt;
    const anomalyId = rules.roundAnomalyId;

    if (anomalyId === 'mirror_controls') {
      const elapsedInPulse = this.towerAnomalyElapsed % 6;
      const inverted = elapsedInPulse < 2.5;
      if (inverted !== this.mirrorMovementInverted) {
        this.mirrorMovementInverted = inverted;
        if (inverted) {
          sound.select();
          this.showToast('ESPELHO DE COMANDO! MOVIMENTO INVERTIDO', '#c084fc');
        }
      }
    } else if (anomalyId === 'elastic_gravity' && this.p1 && this.p2) {
      const lowGravity = this.towerAnomalyElapsed % 6 < 3.2;
      if (lowGravity !== this.elasticGravityLow) {
        this.elasticGravityLow = lowGravity;
        sound.quake();
        this.showToast(lowGravity ? 'GRAVIDADE ZERO!' : 'IMPACTO GRAVITACIONAL!', '#38bdf8');
      }
      const gravityScale = lowGravity ? 0.35 : 1.65;
      this.p1.gravityMultiplier = gravityScale;
      this.p2.gravityMultiplier = gravityScale;
    } else if (anomalyId === 'storm_shuffle' && this.p1 && this.p2) {
      this.stormShuffleTimer = Math.max(0, this.stormShuffleTimer - dt);
      if (this.stormShuffleTimer <= 3 && !this.stormShuffleWarned) {
        this.stormShuffleWarned = true;
        sound.select();
        this.showToast('STORM VAI TROCAR DE DONO! 3', '#facc15');
      }
      if (this.stormShuffleTimer <= 0) {
        const p1Storm = this.p1.stormGauge;
        this.p1.stormGauge = this.p2.stormGauge;
        this.p2.stormGauge = p1Storm;
        this.stormShuffleTimer = 18;
        this.stormShuffleWarned = false;
        sound.awaken();
        this.showToast('STORM EMBARALHADA!', '#facc15');
      }
    }
  }

  private updateTowerConditionHud() {
    const rules = this.activeTowerRules;
    const hud = this.hud.towerConditionHud;
    if (!hud) return;
    const active = Boolean(rules);
    hud.classList.toggle('hidden', !active);
    if (!active || !rules) {
      this.hud.towerConditionDetails?.classList.add('hidden');
      this.hud.towerConditionInfo?.setAttribute('aria-expanded', 'false');
      return;
    }

    const playerModifier = getTowerFighterModifier(this.p1?.config.id, rules.playerModifierId);
    const bonus = playerModifier ? ` ${playerModifier.label}. ${playerModifier.description}` : '';
    if (this.hud.towerConditionLabel) {
      this.hud.towerConditionLabel.textContent = this.getTowerRoundBanner();
    }
    if (this.hud.towerConditionDetails) {
      this.hud.towerConditionDetails.textContent =
        `${rules.stageTitle}. ${rules.modifierDescription ?? 'Condição especial desta etapa.'}` +
        (rules.roundAnomalyDescription ? ` Anomalia deste round: ${rules.roundAnomalyDescription}` : '') + bonus;
    }
    if (this.hud.towerConditionInfo) {
      this.hud.towerConditionInfo.title =
        `${rules.modifierDescription ?? rules.modifierLabel}` +
        (rules.roundAnomalyDescription ? ` ${rules.roundAnomalyDescription}` : '') + bonus;
      this.hud.towerConditionInfo.setAttribute('aria-expanded', 'false');
    }
    this.hud.towerConditionDetails?.classList.add('hidden');
  }

  private setupHudStatic(
    c1: (typeof FIGHTER_CONFIGS)['gojo'],
    c2: (typeof FIGHTER_CONFIGS)['gojo'],
    p1AssistId: FighterId,
    p2AssistId: FighterId,
    p1Skin: FighterSkin = 'default',
    p2Skin: FighterSkin = 'default'
  ) {
    if (this.hud.p1Name) this.hud.p1Name.textContent = c1.name;
    if (this.hud.p1Title) this.hud.p1Title.textContent = c1.title;
    if (this.hud.p2Name) this.hud.p2Name.textContent = c2.name;
    if (this.hud.p2Title) this.hud.p2Title.textContent = c2.title;

    const applyPortrait = (el: HTMLElement | null, config: typeof c1, skin: FighterSkin) => {
      if (!el) return;
      el.style.background = `linear-gradient(135deg, ${config.primaryColor}, ${config.secondaryColor})`;
      el.replaceChildren();
      const img = document.createElement('img');
      img.src = getPortraitUrl(config.id, skin);
      img.alt = config.name;
      img.addEventListener(
        'error',
        () => {
          el.textContent = config.name.slice(0, 2);
        },
        { once: true }
      );
      el.appendChild(img);
    };

    applyPortrait(this.hud.p1Portrait, c1, p1Skin);
    applyPortrait(this.hud.p2Portrait, c2, p2Skin);
    this.updateAssistPortrait(this.hud.p1AssistPortrait, p1AssistId, 0);
    this.updateAssistPortrait(this.hud.p2AssistPortrait, p2AssistId, 1);

    c1.skills.forEach((s, i) => {
      const el = this.hud.skillNames[i];
      if (el) el.textContent = s.name;
      this.lastSkillNames[i] = s.name;
    });
    if (this.hud.ultSlotName) this.hud.ultSlotName.textContent = c1.ultimate.shortName;
    this.lastUltSlotName = c1.ultimate.shortName;
  }

  private getComboRoute(): ComboRoute {
    if (this.keys.has(this.keybinds.moveUp) || this.analogMove.y < -0.55) return 'up';
    if (this.keys.has(this.keybinds.moveDown) || this.analogMove.y > 0.55) return 'down';
    return 'neutral';
  }

  private getControlYaw(fighter: Fighter): number {
    if (this.matchMode === 'online_guest' && this.lastSyncSeq >= 0) {
      return this.localFighterSlot === 1 ? this.guestP2TargetYaw : this.guestP1TargetYaw;
    }
    return fighter.yaw;
  }

  private getMoveVector(applyMirror = true, projectileSteering = false): THREE.Vector3 {
    if (!this._camForward || !this.keys) return new THREE.Vector3();
    const analogX = Math.abs(this.analogMove.x) > 0.01 ? this.analogMove.x : 0;
    const analogY = Math.abs(this.analogMove.y) > 0.01 ? this.analogMove.y : 0;
    const forward = Number(this.keys.has(this.keybinds.moveUp)) - Number(this.keys.has(this.keybinds.moveDown)) - analogY;
    const lateral = Number(this.keys.has(this.keybinds.moveRight)) - Number(this.keys.has(this.keybinds.moveLeft)) + analogX;

    if (projectileSteering && this.camera) {
      this.camera.getWorldDirection(this._camForward).setY(0).normalize();
    } else {
      const local = this.localFighterSlot === 1 ? this.p2 : this.p1;
      const target = this.localFighterSlot === 1 ? this.p1 : this.p2;
      let heading = this.camYaw + Math.PI;
      if (local && target) {
        const facing = this.getControlYaw(local);
        if (this.lockedOn) {
          heading = targetHeading(local.position, target.position, facing);
        } else {
          const moving = Math.hypot(forward, lateral) > MOVEMENT_TUNING.locomotion.inputDeadzone;
          heading = this.freeMoveHeading.resolve(facing, local.canAct() && moving);
        }
      }
      this._camForward.set(Math.sin(heading), 0, Math.cos(heading));
    }

    this._camRight.crossVectors(this._camForward, WORLD_UP).normalize();
    this._moveDir.copy(this._camForward).multiplyScalar(forward).addScaledVector(this._camRight, lateral);
    if (this._moveDir.lengthSq() > 1) this._moveDir.normalize();
    if (applyMirror && this.mirrorMovementInverted) this._moveDir.negate();
    return this._moveDir;
  }
  private updateRoundHud() {
    if (!this.roundHudEl && this.hud.matchTimer?.parentElement) {
      const el = document.createElement('div');
      el.id = 'md3-round-hud';
      el.style.cssText =
        'margin-top:3px;font-size:11px;font-weight:800;letter-spacing:1.2px;color:#facc15;text-shadow:0 1px 4px rgba(0,0,0,0.85);';
      this.hud.matchTimer.parentElement.appendChild(el);
      this.roundHudEl = el;
    }
    if (!this.roundHudEl) return;
    if (this.matchMode === 'training') {
      this.roundHudEl.style.display = 'none';
      return;
    }
    this.roundHudEl.style.display = 'block';
    const p1Dots = `${this.p1Rounds >= 1 ? '●' : '○'}${this.p1Rounds >= 2 ? '●' : '○'}`;
    const p2Dots = `${this.p2Rounds >= 1 ? '●' : '○'}${this.p2Rounds >= 2 ? '●' : '○'}`;
    this.roundHudEl.textContent = `ROUND ${this.roundNumber} • ${p1Dots}  VS  ${p2Dots}`;
  }

  private syncRoundMusic() {
    if (!this.running || this.matchEnded || this.roundTransitionTimer > 0) {
      sound.setBgmMode('off');
      return;
    }
    sound.setBgmMode(this.p1?.awakened || this.p2?.awakened ? 'awakening' : 'battle');
  }

  private broadcastRoundEvent(text: string, color: string, soundKind?: 'ko' | 'tick' | 'fight') {
    this.showToast(text, color);
    if (soundKind === 'ko') {
      sound.ko();
      sound.announce('ko');
    } else if (soundKind === 'fight') {
      sound.announce('fight');
    } else if (soundKind === 'tick') {
      sound.select();
    }

    if (this.matchMode === 'online_host' && this.net) {
      this.sendHostRelay({ type: 'event_round', text, color, soundKind });
    }
  }

  private handleRoundEnd(winner: Fighter, loser: Fighter, subtitle: string) {
    this.eventLog?.record(winner === this.p1 ? 0 : 1, 'round-win', this.roundNumber);
    if (this.roundMission) {
      this.roundMission.finishRound(winner === this.p1);
      this.syncStageMission();
    }
    this.dismissAssists();
    this.clearTowerEntities();
    this.teamSwitchCooldown = [0, 0];
    this.bufferedSwitchTimer = [0, 0];
    this.assistRechargeDelay = [0, 0];
    this.assistHoldActive = false;
    this.assistHoldElapsed = 0;
    this.assistHoldConsumed = false;
    if (winner === this.p1) this.p1Rounds++;
    else this.p2Rounds++;
    this.updateRoundHud();

    // Melhor de 3: primeiro a fazer 2 rounds vence a partida
    if (this.p1Rounds >= 2 || this.p2Rounds >= 2) {
      this.finishMatch(winner, loser, `${subtitle} (${this.p1Rounds} - ${this.p2Rounds})`);
      return;
    }

    // Inicia transição dinâmica: perdedor se levanta e abre contagem com movimentação livre
    this.roundTransitionTimer = 4.2;
    sound.stopMatchAudio();
    this.lastCountdownStage = 'ko';
    this.hitstopTimer = 0.14;
    this.shakeIntensity = 0.75;
    this.cinematicTimer = 0;
    this.hud.cinematicBanner?.classList.add('hidden');
    this.vfx.clear();

    if (this.activeTowerRules?.towerId === ACADEMY_TOWER_ID) {
      this.updateAcademyAssistStacks(0, 0);
      this.updateAcademyAssistStacks(1, 0);
    }
    winner.prepareForRoundTransition(false);
    loser.prepareForRoundTransition(true);
    this.p1HpTrail = this.p1!.maxHp;
    this.p2HpTrail = this.p2!.maxHp;
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;
    this.p2ComboCount = 0;
    this.p2ComboDamage = 0;
    this.hud.comboDisplay?.classList.add('hidden');

    this.broadcastRoundEvent(
      `ROUND ${this.roundNumber} K.O.! (${this.p1Rounds} - ${this.p2Rounds})`,
      winner.config.primaryColor,
      'ko'
    );
  }

  private updateRoundTransition(dt: number) {
    if (this.roundTransitionTimer <= 0 || !this.p1 || !this.p2) return;
    if (this.eventIntro) {
      this.roundTransitionTimer = Math.max(0, this.roundTransitionTimer - dt);
      if (this.roundTransitionTimer <= 0) {
        this.eventIntro = false;
        this.syncRoundMusic();
        this.broadcastRoundEvent('ROUND 1 — LUTEM!', '#4ade80', 'fight');
      }
      return;
    }

    this.roundTransitionTimer -= dt;
    this.p1.invulnTimer = 0.25;
    this.p2.invulnTimer = 0.25;

    const t = this.roundTransitionTimer;
    if (t <= 0) {
      this.roundTransitionTimer = 0;
      this.lastCountdownStage = '';
      this.roundNumber++;
      this.matchTime = 99;
      this.ai = this.ai?.forNextRound() ?? null;
      this.vfx.clear();
      this.applyRoundTowerHooks();
      this.syncRoundMusic();
      this.updateRoundHud();
      const roundStartText = this.activeTowerRules
        ? `ROUND ${this.roundNumber} • ${this.activeTowerRules.modifierIcon ?? ''} ${this.activeTowerRules.modifierLabel}` +
          (this.activeTowerRules.roundAnomalyLabel
            ? ` • ${this.activeTowerRules.roundAnomalyIcon ?? ''} ${this.activeTowerRules.roundAnomalyLabel}`
            : '')
        : `ROUND ${this.roundNumber} — LUTEM!`;
      this.broadcastRoundEvent(roundStartText, '#4ade80', 'fight');
      if (this.activeTowerRules) {
        this.toastTimer = 2.5;
        this.updateTowerConditionHud();
      }
    } else if (t <= 0.55 && this.lastCountdownStage !== '1') {
      this.lastCountdownStage = '1';
      this.broadcastRoundEvent('1', '#facc15', 'tick');
    } else if (t <= 1.1 && t > 0.55 && this.lastCountdownStage !== '2') {
      this.lastCountdownStage = '2';
      this.broadcastRoundEvent('2', '#facc15', 'tick');
    } else if (t <= 1.65 && t > 1.1 && this.lastCountdownStage !== '3') {
      this.lastCountdownStage = '3';
      this.broadcastRoundEvent('3', '#facc15', 'tick');
    } else if (t <= 2.7 && t > 1.65 && this.lastCountdownStage !== 'title') {
      this.lastCountdownStage = 'title';
      this.broadcastRoundEvent(`ROUND ${this.roundNumber + 1}`, '#38bdf8', 'tick');
    }
  }

  private finishMatch(winner: Fighter, _loser: Fighter, subtitle: string) {
    this.clearMatchCombatEffects();
    this.matchEnded = true;
    _loser.rig.setAwakened(false);
    sound.stopMatchAudio('off');
    sound.ko();
    this.hitstopTimer = 0.25;
    this.shakeIntensity = 1.0;
    const winnerSlot: 0 | 1 = winner === this.p1 ? 0 : 1;
    const dramatic = this.tournamentPresentation && !subtitle.startsWith('Tempo esgotado');
    if (dramatic && !this.reducedEffects) this.startDramaticFinish(_loser);
    this.eventLog?.record(winnerSlot, 'match-win', [this.p1Rounds, this.p2Rounds]);
    const label =
      this.matchMode === 'ai'
        ? winner === this.p1
          ? `${winner.config.name} (VOCÊ) VENCE!`
          : `${winner.config.name} (IA) VENCE!`
        : winner === this.p1
          ? `${winner.config.name} (P1 HOST) VENCE!`
          : `${winner.config.name} (P2) VENCE!`;
    if (this.matchMode === 'online_host' && this.net) {
      this.sendHostRelay({ type: 'event_ko', winner: label, subtitle, winnerSlot, dramatic }, true);
    }
    if (this.koTimeoutId !== null) clearTimeout(this.koTimeoutId);
    this.koTimeoutId = window.setTimeout(() => {
      this.koTimeoutId = null;
      this.clearDramaticFinish();
      this.onMatchEndCallback(label, subtitle, winnerSlot);
    }, 900);
  }

  private resolveProjectiles(dt: number) {
    if (!this.p1 || !this.p2) return;
    const cb = this.combatCallbacks;
    const rangedHitProperties = (attacker: Fighter, isHeavy: boolean) =>
      this.activeTowerRules?.towerId === ACADEMY_TOWER_ID
        ? {
            damageMultiplier: ACADEMY_RANGED_DAMAGE_MULTIPLIER,
            guardDamage: Math.round(
              (isHeavy
                ? attacker.config.frameData.guardDamageHeavy
                : attacker.config.frameData.guardDamageLight) * ACADEMY_RANGED_DAMAGE_MULTIPLIER
            ),
          }
        : undefined;

    for (let i = this.vfx.projectiles.length - 1; i >= 0; i--) {
      const p = this.vfx.projectiles[i];
      if (!p) continue;
      const attacker = p.ownerId === 0 ? this.p1 : this.p2;
      const target = p.ownerId === 0 ? this.p2 : this.p1;
      const supportSide = target.slotIndex;
      const support = this.assistActiveTimers?.[supportSide] > 0 ? this.assistFighters[supportSide] : null;
      const blastCenter = p.blast
        ? this.projectileBlastCenter(p, target, support?.canInterruptAssist ? support : undefined) : undefined;

      if (target.projectileGuardActive) {
        const forward = this._v1.set(Math.sin(target.yaw), 0, Math.cos(target.yaw));
        const guardCenter = this._v2.copy(target.position).addScaledVector(forward, 1.45 * target.combatScale);
        guardCenter.y += 1.45 * target.combatScale;
        const incoming = this._v3.copy(p.previousPosition).sub(target.position).dot(forward) >= 0;
        if (incoming && sweptSphereContact(
          this._v3.copy(p.previousPosition).sub(guardCenter), (blastCenter ?? p.position).clone().sub(guardCenter),
          p.radius + 1.35 * target.combatScale
        ) !== null) {
          this.vfx.spawnHitSparks(guardCenter, 0xbbf7d0, 10);
          this.vfx.spawnSlashArc(guardCenter, target.yaw, 0x5eead4, 1.25);
          sound.swing(true);
          this.vfx.removeProjectile(i);
          continue;
        }
      }
      if (p.blast) {
        const center = blastCenter;
        if (!center) continue;
        const { innerRadius, outerRadius, outerDamage, hitTargets } = p.blast;
        this.vfx.removeProjectile(i);
        this.vfx.spawnShockwave(center, p.color, outerRadius, 0.36);
        this.vfx.spawnHitSparks(center.clone().add(new THREE.Vector3(0, 0.3, 0)), p.color, 20);
        if (support?.canInterruptAssist &&
          sphereHitboxIntersectsFighter(center, outerRadius, support.position, support.hurtboxScale)) {
          support.interruptAssist(this.vfx, cb);
        }
        if (!hitTargets?.has(target) && sphereHitboxIntersectsFighter(center, outerRadius, target.position, target.hurtboxScale)) {
          const scale = sphereHitboxIntersectsFighter(center, innerRadius, target.position, target.hurtboxScale) ? 1 : outerDamage;
          const direction = target.position.clone().sub(center).setY(0);
          if (direction.lengthSq() < 1e-8) direction.copy(p.velocity).setY(0);
          const impulse = direction.normalize().multiplyScalar(p.knockback).setY(4.8);
          const result = target.receiveHit(attacker, Math.round(p.damage * scale), impulse, true, this.vfx, cb, false, {
            ...rangedHitProperties(attacker, true), detached: true, guardDamage: p.impact?.guardDamage,
            hitstun: p.impact?.hitstun, hitstop: p.impact?.hitstop, missionCast: p.missionCast,
          });
          if (result !== 'ignored') hitTargets?.add(target);
        }
        continue;
      }

      // === GOJO BLUE: Mid-air remote control for first 1.5s, then locks stationary for 4s! ===
      if (p.tag === 'gojo_blue') {
        if (p.controlTime !== undefined && p.age < p.controlTime) {
          const steerSpeed = 19;
          if (p.ownerId === 0) {
            const steer = this.getMoveVector(true, true);
            if (steer.lengthSq() > 0.01) {
              this._v1.copy(steer).normalize().multiplyScalar(steerSpeed);
              p.velocity.lerp(this._v1, Math.min(1, dt * 8));
            } else {
              // Gentle homing toward target if player isn't steering manually
              this._v1.set(target.position.x, target.position.y + 2.2, target.position.z).sub(p.position);
              if (this._v1.lengthSq() > 2.25) {
                this._v1.normalize().multiplyScalar(14);
                p.velocity.lerp(this._v1, Math.min(1, dt * 4));
              }
            }
          } else {
            // AI smoothly steers Blue toward P1
            this._v1.set(target.position.x, target.position.y + 2.2, target.position.z).sub(p.position);
            if (this._v1.lengthSq() > 2.25) {
              this._v1.normalize().multiplyScalar(15);
              p.velocity.lerp(this._v1, Math.min(1, dt * 5));
            }
          }
          // Keep Blue hovering nicely in mid-air
          p.position.y = THREE.MathUtils.lerp(p.position.y, Math.max(2.3, target.position.y + 1.8), Math.min(1, dt * 5));
        }

        // Gravitational pull + periodic tick damage without destroying Blue (respects invulnTimer & arena bounds!)
        this._v2.set(target.position.x, target.position.y + 1.5, target.position.z);
        const dist = p.position.distanceTo(this._v2);
        if (
          target.invulnTimer <= 0 &&
          sphereHitboxIntersectsFighter(p.position, p.radius + 8.5, target.position, target.hurtboxScale) &&
          dist > 1.3
        ) {
          this._v3.subVectors(p.position, this._v2).normalize();
          target.position.addScaledVector(this._v3, p.pullStrength * dt);
          target.clampToArena();
        }
        if (
          sphereHitboxIntersectsFighter(p.position, p.radius, target.position, target.hurtboxScale) &&
          (!p.tickCooldown || p.tickCooldown <= 0)
        ) {
          p.tickCooldown = 0.55;
          this._v3.subVectors(p.position, this._v2).normalize().multiplyScalar(4);
          target.receiveHit(
            attacker,
            p.damage,
            this._v3,
            false,
            this.vfx,
            cb,
            false,
            rangedHitProperties(attacker, false)
          );
          this.vfx.spawnShockwave(p.position, 0x38bdf8, 4.2, 0.25);
        }
        continue;
      }

      // === GOJO RED + BLUE FUSION -> UNLIMITED HOLLOW PURPLE NUKE! ===
      if (p.tag === 'gojo_red') {
        let collisionTime = 0;
        const blueIdx = this.vfx.projectiles.findIndex((other) => {
          if (other.ownerId !== p.ownerId || other.tag !== 'gojo_blue') return false;
          const start = this._v1.subVectors(p.previousPosition, other.previousPosition);
          const end = this._v2.subVectors(p.position, other.position);
          const contact = sweptSphereContact(start, end, 3.8);
          if (contact === null) return false;
          collisionTime = contact;
          return true;
        });
        if (blueIdx !== -1) {
          const blueOrb = this.vfx.projectiles[blueIdx];
          const fusionPos = blueOrb.previousPosition.clone().lerp(blueOrb.position, collisionTime)
            .lerp(this._v1.copy(p.previousPosition).lerp(p.position, collisionTime), 0.5);
          // Remove higher index first so array indices stay valid
          if (blueIdx > i) {
            this.vfx.removeProjectile(blueIdx);
            this.vfx.removeProjectile(i);
          } else {
            this.vfx.removeProjectile(i);
            this.vfx.removeProjectile(blueIdx);
            i--;
          }

          // Detonate Unlimited Hollow Purple!
          this.vfx.withPower(p.power, () => this.vfx.spawnHollowPurpleExplosion(fusionPos));
          sound.ultimate();
          sound.quake();
          cb.onImpactFrame(0.08);
          cb.onFovKick(16);
          cb.onShake(1.3);
          cb.onHitstop(0.12);
          cb.onToast('VAZIO ROXO ILIMITADO! (FUSÃO)', '#a855f7');

          this._v2.set(target.position.x, target.position.y + 1.5, target.position.z);
          if (sphereHitboxIntersectsFighter(fusionPos, 14.5, target.position, target.hurtboxScale)) {
            const dmg = Math.round(185 * attacker.damageMult);
            this._v3.subVectors(this._v2, fusionPos).normalize();
            this._v3.y = 0.55;
            target.receiveHit(
              attacker,
              dmg,
              this._v3.multiplyScalar(34),
              true,
              this.vfx,
              cb,
              false,
              rangedHitProperties(attacker, true)
            );
          }
          continue;
        }
      }

      this._v2.set(target.position.x, target.position.y + 1.5, target.position.z);
      const dist = p.position.distanceTo(this._v2);

      if (
        p.pullStrength > 0 &&
        target.invulnTimer <= 0 &&
        sphereHitboxIntersectsFighter(p.position, p.radius + 7.5, target.position, target.hurtboxScale) &&
        dist > 1.2
      ) {
        this._v3.subVectors(p.position, this._v2).normalize();
        target.position.addScaledVector(this._v3, p.pullStrength * dt);
        target.clampToArena();
      }

      if (
        sweptHitboxIntersectsFighter(
          p.previousPosition,
          p.position,
          p.radius,
          target.position,
          target.hurtboxScale
        ) &&
        (!p.hitOnce || !p.piercing)
      ) {
        this._v3.copy(p.velocity).normalize();
        const impact = p.impact;
        const burst = impact?.burst;
        const until = burst?.started === undefined ? undefined : burst.started + burst.maxHitstun - target.combatTime;
        if (burst && (burst.hits >= burst.cap || (until !== undefined && until <= 0))) {
          const contact = sweptFighterContact(p.previousPosition, p.position, p.radius, target.position, target.hurtboxScale);
          const position = p.previousPosition.clone().lerp(p.position, contact ?? 1);
          this.vfx.spawnHitSparks(position, p.color, 6);
          this.vfx.removeProjectile(i);
          continue;
        }
        this._v3.y = impact?.vertical ?? 0.28;
        const isHeavy = impact?.heavy ?? p.damage >= 90;
        const ranged = rangedHitProperties(attacker, isHeavy);
        const properties = impact ? { ...ranged, detached: true, guardDamage: impact.guardDamage,
          hitstun: until === undefined ? impact.hitstun : Math.min(impact.hitstun, until), hitstop: impact.hitstop }
          : p.assist ? { ...ranged, guardDamage: p.assist.guardDamage, hitstun: p.assist.hitstun } : ranged;
        const result = target.receiveHit(
          p.assist?.fighter ?? attacker,
          p.damage,
          this._v3.multiplyScalar(p.knockback),
          isHeavy,
          this.vfx,
          cb,
          false,
          { ...properties, missionCast: p.missionCast }
        );
        if (result === 'ignored') continue;
        if (burst) {
          burst.hits++;
          if (result === 'hit') burst.started ??= target.combatTime;
        }
        if (result === 'hit') impact?.onHit?.();
        this.vfx.withPower(p.power, () => this.vfx.spawnShockwave(p.position, p.color, p.radius * 3.2, 0.35));

        if (p.piercing) {
          p.hitOnce = true;
        } else {
          this.vfx.removeProjectile(i);
        }
      } else if (!p.hitOnce || !p.piercing) {
        if (support?.canInterruptAssist && sweptHitboxIntersectsFighter(
          p.previousPosition, p.position, p.radius, support.position, support.combatScale
        ) && support.interruptAssist(this.vfx, cb)) {
          if (p.piercing) p.hitOnce = true;
          else this.vfx.removeProjectile(i);
        }
      }
    }
  }

  private projectileBlastCenter(projectile: Projectile, target: Fighter, support?: Fighter): THREE.Vector3 | undefined {
    const start = projectile.previousPosition;
    const end = projectile.position;
    const rim = target.arenaRadius - 1.2;
    const startDistance = Math.hypot(start.x, start.z);
    if (startDistance >= rim) return new THREE.Vector3(
      start.x * rim / startDistance, Math.max(0, start.y), start.z * rim / startDistance);
    let fraction = 1;
    let surface = false;
    if (end.y <= 0 && end.y < start.y) {
      fraction = start.y / (start.y - end.y);
      surface = true;
    }
    if (end.x * end.x + end.z * end.z >= rim * rim) {
      const reverse = sweptSphereContact(this._v1.copy(end).setY(0), this._v2.copy(start).setY(0), rim);
      if (reverse !== null) {
        fraction = Math.min(fraction, 1 - reverse);
        surface = true;
      }
    }
    const segmentEnd = start.clone().lerp(end, THREE.MathUtils.clamp(fraction, 0, 1));
    const targetContact = sweptFighterContact(start, segmentEnd, projectile.radius, target.position, target.hurtboxScale);
    const supportContact = support
      ? sweptFighterContact(start, segmentEnd, projectile.radius, support.position, support.hurtboxScale) : null;
    const contact = Math.min(targetContact ?? Infinity, supportContact ?? Infinity);
    if (Number.isFinite(contact)) segmentEnd.lerp(start, 1 - contact);
    else if (!surface && projectile.age < projectile.maxAge) return undefined;
    segmentEnd.y = Math.max(0, segmentEnd.y);
    return segmentEnd;
  }

  private dashFovFor(fighter: Fighter): number {
    if (fighter.state !== 'dash' || fighter.hp <= 0) return 0;
    const tuning = DASH_FEEL_TUNING;
    const speed = fighter.velocity.length();
    const weight = THREE.MathUtils.smoothstep(speed, tuning.minTrailSpeed, tuning.fov.fullSpeed);
    return weight * (fighter.onGround ? tuning.fov.ground : tuning.fov.air);
  }

  private updateDashFov(dt: number, local: Fighter, opponent: Fighter): number {
    const tuning = DASH_FEEL_TUNING.fov;
    if (this.reduceMotion) this.dashCameraFov = 0;
    else {
      const target = this.isSpectatorView ? Math.max(this.dashFovFor(local), this.dashFovFor(opponent)) * tuning.opponentWeight
        : Math.max(this.dashFovFor(local), this.dashFovFor(opponent) * tuning.opponentWeight);
      const rate = target > this.dashCameraFov ? tuning.rise : tuning.release;
      this.dashCameraFov = THREE.MathUtils.lerp(this.dashCameraFov, target, 1 - Math.exp(-rate * dt));
    }
    return this.dashCameraFov;
  }

  private applyGrabCamera(dt: number, first: Fighter, second: Fighter) {
    const attacker = isGroundedGrabPair(first, second) ? first : isGroundedGrabPair(second, first) ? second : undefined;
    const tuning = GRAB_CAMERA_TUNING;
    if (attacker && (this.grabCamera?.attacker !== attacker || this.grabCamera.id !== attacker.grabId)) {
      const a = attacker.rig.root.position;
      const b = (attacker === first ? second : first).rig.root.position;
      const heading = targetHeading(a, b, attacker.yaw);
      const outward = (-(a.x + b.x) * Math.cos(heading) + (a.z + b.z) * Math.sin(heading)) * 0.5;
      this.grabCamera = { attacker, id: attacker.grabId, heading, side: outward > 0 ? -1 : 1, weight: 0 };
    }
    const shot = this.grabCamera;
    const profile = shot?.attacker.config.grab?.presentation.camera;
    if (!shot || !profile) return;

    const released = shot.attacker.grabId === shot.id && shot.attacker.grabPhase === 'recover' &&
      shot.attacker.grabRecovery === GRAB_RECOVERY;
    const targetWeight = (attacker ? 1 : released ?
      tuning.releaseMinWeight * (1 - shot.attacker.grabElapsed / GRAB_RECOVERY) : 0) *
      (this.reduceMotion ? tuning.reducedMotionWeight : 1);
    shot.weight = THREE.MathUtils.lerp(shot.weight, targetWeight,
      1 - Math.exp(-(attacker ? tuning.enterRate : tuning.exitRate) * dt));
    if (!attacker && !released && shot.weight < 0.01) {
      this.grabCamera = undefined;
      return;
    }

    const a = first.rig.root.position;
    const b = second.rig.root.position;
    const center = this._v1.copy(a).lerp(b, 0.5);
    const gap = Math.hypot(b.x - a.x, b.z - a.z);
    const lift = Math.max(0, first.rig.body.position.y, second.rig.body.position.y) * tuning.liftTracking;
    const distance = profile.distance + gap * tuning.gapPullback;
    const angle = shot.heading + shot.side * profile.orbit;
    const position = this._v2.set(center.x - Math.sin(angle) * distance,
      center.y + profile.height + lift, center.z - Math.cos(angle) * distance);
    center.y += tuning.lookHeight + lift;
    this._desiredPos.lerp(position, shot.weight);
    this._lookTarget.lerp(center, shot.weight);
  }

  /** Prevents camera from clipping behind outer temple pillars or underground (y >= 1.65, r <= ARENA_RADIUS - 1.4). */
  private clampCameraToArena(pos: THREE.Vector3): number {
    if (pos.y < 1.65) pos.y = 1.65;
    const r = Math.hypot(pos.x, pos.z);
    const maxCamR = Math.min(this.p1?.arenaRadius ?? ARENA_RADIUS, this.p2?.arenaRadius ?? ARENA_RADIUS) - 1.4;
    if (r > maxCamR && r > 0.001) {
      const compression = Math.min(1, (r - maxCamR) / 10);
      const scale = maxCamR / r;
      pos.x *= scale;
      pos.z *= scale;
      // Gently elevate camera when pressed against arena wall so near fighter never blocks the screen!
      pos.y += compression * 2.1;
      return compression;
    }
    return 0;
  }

  private updateCamera(dt: number) {
    this.camera.position.sub(this.cameraShakeOffset);
    this.cameraShakeOffset.set(0, 0, 0);
    if (!this.running || !this.p1 || !this.p2) {
      const t = performance.now() * 0.001;
      if (this.armoryFocusId) {
        const focusX = this.armoryFocusSide === 'p2' ? 2.15 : -2.15;
        const mobile = window.innerWidth <= 620;
        const detail = this.armoryZoom ? this.armoryDetail : undefined;
        const distance = detail ? (mobile ? 9.4 : 7.9) : mobile ? (this.armoryZoom ? 11.8 : 14.7) : (this.armoryZoom ? 8.8 : 10.5);
        const offsetX = mobile ? 0 : detail ? -1.37 : -2.05;
        const offsetY = mobile ? detail ? -1.52 : -2.65 : 0;
        const targetY = detail === 'face' ? 2.52 : detail === 'hands' ? 1.62 : this.armoryMountPreview ? 2.1 : 1.55;
        this._desiredPos.set(focusX + offsetX, 1.95, distance);
        this.camera.position.lerp(this._desiredPos, 1 - Math.exp(-8 * dt));
        this.camera.lookAt(focusX + offsetX, targetY + offsetY, 3.5);
        return;
      }
      const driftX = this.reducedEffects ? 0 : Math.sin(t * 0.45) * 0.32;
      const driftY = this.reducedEffects ? 0 : Math.cos(t * 0.65) * 0.05;
      if (this.titleStageMode) {
        const narrow = window.innerWidth <= 820 && window.innerHeight > 520;
        const targetFov = narrow ? 54 : 48;
        if (Math.abs(this.camera.fov - targetFov) > 0.1) {
          this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-6 * dt));
          this.camera.updateProjectionMatrix();
        }
        if (narrow) {
          this._desiredPos.set(driftX * 0.4, 2.45 + driftY, 15.2);
          this.camera.position.lerp(this._desiredPos, 1 - Math.exp(-6 * dt));
          this.camera.lookAt(0, 0.9, 3.5);
        } else {
          this._desiredPos.set(-3.35 + driftX, 2.35 + driftY, 11.4);
          this.camera.position.lerp(this._desiredPos, 1 - Math.exp(-6 * dt));
          this.camera.lookAt(-2.15, 1.85, 3.5);
        }
        return;
      }
      this._desiredPos.set(
        this.reducedEffects ? 0 : Math.sin(t * 0.55) * 0.42,
        2.55 + (this.reducedEffects ? 0 : Math.cos(t * 0.8) * 0.06),
        12.65
      );
      if (Math.abs(this.camera.fov - 52) > 0.1) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 52, 1 - Math.exp(-8 * dt));
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.lerp(this._desiredPos, 1 - Math.exp(-6 * dt));
      this.camera.lookAt(0, 1.92, 3.5);
      return;
    }

    // Dedicated Per-Fighter Choreographed Camera during Awakening & Ultimates!
    if (this.cinematicTimer > 0 && this.cinematicFocus) {
      const f = this.cinematicFocus;
      const opp = f === this.p1 ? this.p2 : this.p1;
      const progress = 1 - Math.max(0, Math.min(1, this.cinematicTimer / Math.max(0.1, this.cinematicDuration)));
      const forward = this._v1.set(Math.sin(f.yaw), 0, Math.cos(f.yaw));
      const side = this._v2.set(forward.z, 0, -forward.x);

      if (this.cinematicMode === 'ultimate' && f.config.id === 'gojo') {
        // GOJO UNLIMITED VOID: Low Six-Eyes close-up -> Wide upward sweep framing the Cosmic Black Hole!
        const dist = THREE.MathUtils.lerp(4.2, 9.8, progress);
        const sideAmt = THREE.MathUtils.lerp(1.4, -2.6, progress);
        const height = THREE.MathUtils.lerp(2.3, 3.8, progress);
        this._desiredPos.copy(f.position).addScaledVector(forward, dist).addScaledVector(side, sideAmt);
        this._desiredPos.y += height;
        this._lookTarget.copy(f.position).lerp(opp.position, progress * 0.35);
        this._lookTarget.y += THREE.MathUtils.lerp(2.3, 3.6, progress);
      } else if (this.cinematicMode === 'ultimate' && f.config.id === 'whitebeard') {
        // BARBA BRANCA CATACLISMO: Ultra-low Titan hero shot -> High wide panorama framing the Twin Tsunamis!
        const dist = THREE.MathUtils.lerp(5.2, 14.5, progress);
        const sideAmt = THREE.MathUtils.lerp(2.4, 5.5, progress);
        const height = THREE.MathUtils.lerp(1.75, 7.6, progress);
        this._desiredPos.copy(f.position).addScaledVector(forward, dist).addScaledVector(side, sideAmt);
        this._desiredPos.y += height;
        this._lookTarget.copy(f.position).lerp(opp.position, progress * 0.55);
        this._lookTarget.y += THREE.MathUtils.lerp(2.7, 3.2, progress);
      } else if (this.cinematicMode === 'ultimate' && f.config.ultimateSequence.cinematicStyle === 'kirin') {
        const sky = THREE.MathUtils.smoothstep(progress, 0.12, 0.47) *
          (1 - THREE.MathUtils.smoothstep(progress, 0.66, 0.99));
        const closing = THREE.MathUtils.smoothstep(progress, 0.54, 1);
        this._lookTarget.copy(f.position).lerp(opp.position, 0.44 + closing * 0.48);
        this._lookTarget.y += 1.85 + sky * 6.2;
        this._desiredPos.copy(this._lookTarget).addScaledVector(forward, -5.6 + closing * 1.8)
          .addScaledVector(side, 7.1 + sky * 5.6);
        this._desiredPos.y = Math.max(1.5, Math.min(f.position.y, opp.position.y) + 3 + sky * 4.4 + closing * 2.5);
      } else if (this.cinematicMode === 'ultimate' && f.config.ultimateSequence.cinematicStyle === 'gyro_rotation') {
        this._lookTarget.copy(f.position).lerp(opp.position, 0.48);
        this._lookTarget.y += 1.85;
        this._desiredPos.copy(this._lookTarget).addScaledVector(forward, 5.8 - progress * 7.5)
          .addScaledVector(side, 5.8 + Math.sin(progress * Math.PI) * 2.6);
        this._desiredPos.y += 0.5 + progress * 2.4;
      } else if (this.cinematicMode === 'ultimate' && f.config.ultimateSequence.cinematicStyle === 'sukuna_shrine') {
        const sweep = THREE.MathUtils.smoothstep(progress, 0, 0.85);
        this._lookTarget.copy(f.position).lerp(opp.position, 0.26).addScaledVector(forward, -1.7);
        this._lookTarget.y = Math.max(2.6, f.position.y + 1.7);
        this._desiredPos.copy(this._lookTarget)
          .addScaledVector(forward, 10.8 + sweep * 2.8)
          .addScaledVector(side, 4.8 - sweep * 3.2);
        this._desiredPos.y += 1.6 + sweep * 2;
      } else if (this.cinematicMode === 'ultimate' && f.config.id === 'simon') {
        // SIMON GIGA DRILL BREAK: Spiraling orbit around Kamina glasses -> Dramatic diagonal shot of towering Giga Drill!
        const orbitAngle = progress * 1.35;
        const dist = THREE.MathUtils.lerp(4.6, 13.8, progress);
        const height = THREE.MathUtils.lerp(2.2, 5.8, progress);
        this._desiredPos
          .copy(f.position)
          .addScaledVector(forward, Math.cos(orbitAngle) * dist)
          .addScaledVector(side, Math.sin(orbitAngle) * dist + 2.5);
        this._desiredPos.y += height;
        this._lookTarget.copy(f.position).lerp(opp.position, progress * 0.45);
        this._lookTarget.y += THREE.MathUtils.lerp(2.2, 5.2, progress);
      } else {
        // AWAKENING: Heroic low-angle power-up orbit!
        const orbit = progress * 0.65;
        this._desiredPos
          .copy(f.position)
          .addScaledVector(forward, Math.cos(orbit) * 5.4)
          .addScaledVector(side, Math.sin(orbit) * 3.2 + 1.8);
        this._desiredPos.y += 2.2 + progress * 0.9;
        this._lookTarget.set(f.position.x, f.position.y + 2.1, f.position.z);
      }

      this.clampCameraToArena(this._desiredPos);
      this.camera.position.lerp(this._desiredPos, 1 - Math.exp(-10 * dt));
      this.camLookTarget.lerp(this._lookTarget, 1 - Math.exp(-14 * dt));
      this.camera.lookAt(this.camLookTarget);
      return;
    }

    // Spectator broadcast camera: neutral side-flank framing both fighters smoothly
    if (this.isSpectatorView) {
      const p1Pos = this.p1.rig.root.position;
      const p2Pos = this.p2.rig.root.position;
      const midX = (p1Pos.x + p2Pos.x) * 0.5;
      const midY = (p1Pos.y + p2Pos.y) * 0.5 + 1.85;
      const midZ = (p1Pos.z + p2Pos.z) * 0.5;
      const dx = p2Pos.x - p1Pos.x;
      const dz = p2Pos.z - p1Pos.z;
      const sep = Math.max(2, Math.hypot(dx, dz));
      const nx = -dz / sep;
      const nz = dx / sep;
      const dist = THREE.MathUtils.clamp(sep * 1.05 + 8.6, 11.5, 21);
      const height = THREE.MathUtils.clamp(3.8 + sep * 0.14, 4.0, 7.2);
      this._desiredPos.set(midX + nx * dist, Math.max(2.6, midY + height - 1.2), midZ + nz * dist);
      this.clampCameraToArena(this._desiredPos);
      this._lookTarget.set(midX, midY, midZ);
      this.camera.position.lerp(this._desiredPos, 1 - Math.exp(-7 * dt));
      this.camLookTarget.lerp(this._lookTarget, 1 - Math.exp(-10 * dt));
      if (Math.abs(this.camera.fov - 50) > 0.15) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 50, 1 - Math.exp(-6 * dt));
        this.camera.updateProjectionMatrix();
      }
      this.camera.lookAt(this.camLookTarget);
      return;
    }

    // Storm 4 / Battlegrounds Over-the-shoulder Dynamic Lock-on Camera (adapts to P2 when local slot is 1!)
    const myFighter = this.localFighterSlot === 1 ? this.p2 : this.p1;
    const oppFighter = myFighter === this.p1 ? this.p2 : this.p1;
    const myPosition = myFighter.rig.root.position;
    const oppPosition = oppFighter.rig.root.position;
    let wallCompression = 0;
    this.comboCameraHold = Math.max(0, this.comboCameraHold - dt);

    const confirmedGrab = myFighter.grabIsSkillCapture || oppFighter.grabIsSkillCapture;
    if (this.lockedOn || confirmedGrab || this.comboCameraBlend > 0.025) {
      const meToOpp = this._v1.subVectors(oppPosition, myPosition);
      const flatDist = Math.hypot(meToOpp.x, meToOpp.z);
      const verticalGap = Math.abs(myPosition.y - oppPosition.y);
      const confirmedUltimateCombo = [myFighter, oppFighter].some((fighter) =>
        fighter.state === 'ultimate' && fighter.activeSkillId === 'ultimate_combo' &&
        fighter.skillElapsed >= fighter.skillStartup);
      const reacting = (fighter: Fighter) => fighter.state === 'hitstun' || fighter.state === 'knockdown' ||
        (fighter.isBlocking && fighter.blockPulseTimer > 0);
      const activeExchange = confirmedUltimateCombo || myFighter.switchDashIn || oppFighter.switchDashIn ||
        reacting(myFighter) || reacting(oppFighter);
      const closeNeutralFlank = this.lockedOn
        ? CAMERA_FLANK_TUNING.closeNeutralWeight *
          (1 - THREE.MathUtils.smoothstep(flatDist, CAMERA_FLANK_TUNING.closeRangeThreshold * 0.7, CAMERA_FLANK_TUNING.closeRangeThreshold * 1.45))
        : 0;
      const targetBlend = confirmedGrab || (this.lockedOn && this.comboCameraHold > 0) ? 1 :
        this.lockedOn && activeExchange
          ? Math.max(closeNeutralFlank, 1 - THREE.MathUtils.smoothstep(flatDist, 6.5, 11))
          : closeNeutralFlank;
      const heading = targetHeading(myPosition, oppPosition, this.lockCameraHeading ?? myFighter.rig.root.rotation.y);
      this.lockCameraHeading = this.lockCameraHeading === null
        ? heading
        : advanceCameraHeading(this.lockCameraHeading, heading, dt);
      const dir = this._v2.set(Math.sin(this.lockCameraHeading), 0, Math.cos(this.lockCameraHeading));

      // Smoothly track airborne elevation (faster ascent on launches, gentle descent on landings!)
      const rawAvgY = (myPosition.y + oppPosition.y) * 0.5;
      const airRate = rawAvgY > this.camSmoothedAirY ? 8.5 : 5.5;
      this.camSmoothedAirY += (rawAvgY - this.camSmoothedAirY) * (1 - Math.exp(-airRate * dt));

      const right = this._v3.set(-dir.z, 0, dir.x);
      if (this.comboCameraBlend < 0.025 && targetBlend > 0.025) {
        const outward = (myPosition.dot(right) + oppPosition.dot(right)) * 0.5;
        this.comboCameraSide = outward > 4 ? -1 : 1;
      }
      const blendRate = targetBlend > this.comboCameraBlend ? 11 : 5;
      this.comboCameraBlend = THREE.MathUtils.lerp(this.comboCameraBlend, targetBlend, 1 - Math.exp(-blendRate * dt));
      const sideView = this.comboCameraBlend;
      // Pull back automatically when vertical gap is huge (e.g. sky-high launch) so airborne target stays in frame!
      const neutralDistance = 9.4 + Math.min(5.2, Math.max(3.5, flatDist) * 0.15);
      const sideDistance = (confirmedGrab ? 8.6 : 9.8 - (activeExchange ? CAMERA_FLANK_TUNING.closePullIn : 0)) +
        Math.min(8.5, flatDist * 0.40);
      const heightPullback = THREE.MathUtils.lerp(
        Math.min(4.2, verticalGap * 0.36), Math.min(5.5, verticalGap * 0.48), sideView
      );
      const distance = THREE.MathUtils.lerp(neutralDistance, sideDistance, sideView) + heightPullback;
      const orbit = sideView * (Math.PI * 0.37);
      this._desiredPos
        .copy(myPosition).lerp(oppPosition, sideView * 0.5)
        .addScaledVector(dir, -distance * Math.cos(orbit))
        .addScaledVector(right, this.comboCameraSide * distance * Math.sin(orbit) + CAMERA_FLANK_TUNING.closeFlankOffset * (1 - sideView));
      this._desiredPos.y = THREE.MathUtils.lerp(myPosition.y + 4.7, 3.45, sideView) +
        this.camSmoothedAirY * THREE.MathUtils.lerp(0.65, 1, sideView);

      this._lookTarget.copy(myPosition).lerp(oppPosition, THREE.MathUtils.lerp(0.62, 0.5, sideView));
      const airBias = activeExchange ? Math.min(CAMERA_FLANK_TUNING.airborneLookBiasLimit,
        verticalGap * CAMERA_FLANK_TUNING.airborneLookBias) : 0;
      this._lookTarget.y = 1.85 + this.camSmoothedAirY * 0.82 + airBias;
    } else {
      this.lockCameraHeading = null;
      this.comboCameraBlend = 0;
      const back = this._v1.set(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
      this._desiredPos.copy(myPosition).addScaledVector(back, 11);
      this._desiredPos.y += 6;
      this._lookTarget.set(myPosition.x, myPosition.y + 2, myPosition.z);
    }

    this.applyGrabCamera(dt, myFighter, oppFighter);
    wallCompression = this.clampCameraToArena(this._desiredPos);
    this.camera.position.lerp(this._desiredPos, 1 - Math.exp(-9.5 * dt));
    this.clampCameraToArena(this.camera.position);

    // Keep shake off the base position used for next frame's camera tracking.
    if (this.shakeIntensity > 0.01) {
      this.shakeTime += dt;
      this.unshakenPosition.copy(this.camera.position);
      this.camera.position.x += Math.sin(this.shakeTime * 83) * this.shakeIntensity * 0.42;
      this.camera.position.y += Math.sin(this.shakeTime * 109) * this.shakeIntensity * 0.3;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 3.5);
      this.clampCameraToArena(this.camera.position);
      this.cameraShakeOffset.subVectors(this.camera.position, this.unshakenPosition);
    }

    // Dynamic Anime FOV Kick (58 -> 74 -> 58 smooth decay + subtle widen when pressed against arena wall!)
    const dashFov = this.updateDashFov(dt, myFighter, oppFighter);
    const targetFov = 58 + Math.max(this.fovKick, dashFov) + wallCompression * 4.5;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-14 * dt));
      this.camera.updateProjectionMatrix();
    }
    this.fovKick = Math.max(0, this.fovKick - dt * 28);

    // Toggle radial speedlines during dash or cinematic actions.
    const showSpeedlines = this.cinematicTimer > 0 || myFighter.state === 'ultimate' ||
      (!this.reduceMotion && !this.isSpectatorView && this.dashFovFor(myFighter) > 1);
    if (showSpeedlines !== this.lastSpeedlinesVisible) {
      this.lastSpeedlinesVisible = showSpeedlines;
      this.hud.speedlinesOverlay?.classList.toggle('hidden', !showSpeedlines);
    }

    // Smoothly damp camera lookTarget so instant teleports / air launches whip-pan cleanly without 1-frame snap!
    this.camLookTarget.lerp(this._lookTarget, 1 - Math.exp(-15 * dt));
    this.camera.lookAt(this.camLookTarget);
  }

  private updateMultiBarHp(
    prefix: 'p1' | 'p2',
    hp: number,
    maxHp: number,
    trailHp: number,
    lastBarCount: number
  ): number {
    const remainingBars = hp <= 0 ? 0 : Math.ceil(hp / HP_PER_BAR);
    const activeIdx = Math.max(0, remainingBars - 1);
    const barMin = activeIdx * HP_PER_BAR;

    const fillPct = hp <= 0 ? 0 : Math.min(100, ((hp - barMin) / HP_PER_BAR) * 100);
    const trailPct =
      trailHp <= barMin
        ? fillPct
        : Math.min(100, ((trailHp - barMin) / HP_PER_BAR) * 100);

    const isP1 = prefix === 'p1';
    const fillEl = isP1 ? this.hud.p1HpFill : this.hud.p2HpFill;
    const underEl = isP1 ? this.hud.p1HpUnder : this.hud.p2HpUnder;
    const trailEl = isP1 ? this.hud.p1HpTrail : this.hud.p2HpTrail;
    const textEl = isP1 ? this.hud.p1HpText : this.hud.p2HpText;

    if (fillEl) {
      fillEl.parentElement?.classList.toggle('health-critical', hp > 0 && hp / maxHp <= 0.22);
      fillEl.style.width = `${Math.max(0, fillPct)}%`;
      fillEl.style.background = HP_BAR_GRADIENTS[Math.min(activeIdx, HP_BAR_GRADIENTS.length - 1)];
    }
    if (underEl) {
      if (activeIdx > 0) {
        underEl.style.width = '100%';
        underEl.style.background = HP_BAR_GRADIENTS[Math.min(activeIdx - 1, HP_BAR_GRADIENTS.length - 1)];
      } else {
        underEl.style.width = '0%';
      }
    }
    if (trailEl) {
      trailEl.style.width = `${Math.max(fillPct, trailPct)}%`;
    }
    if (textEl) {
      textEl.textContent = `${Math.ceil(hp)} / ${maxHp}  •  x${remainingBars}`;
    }
    const stockEl = isP1 ? this.hud.p1GyroStock : this.hud.p2GyroStock;
    if (stockEl) {
      const gyro = (isP1 ? this.p1 : this.p2)?.gyro;
      stockEl.hidden = !gyro;
      if (gyro && stockEl.dataset.stock !== String(gyro.stock)) {
        stockEl.dataset.stock = String(gyro.stock);
        stockEl.setAttribute('aria-label', `${gyro.stock} de 2 Steel Balls disponíveis`);
      }
    }

    // Only rebuild stock pips DOM when bar count changes
    if (remainingBars !== lastBarCount) {
      const pipsEl = isP1 ? this.hud.p1HpPips : this.hud.p2HpPips;
      if (pipsEl) {
        pipsEl.innerHTML = '';
        for (let b = 0; b < remainingBars; b++) {
          const pip = document.createElement('span');
          pip.className = 'hp-pip';
          const color = HP_PIP_COLORS[Math.min(b, HP_PIP_COLORS.length - 1)];
          pip.style.background = color;
          pip.style.color = color;
          pipsEl.appendChild(pip);
        }
      }
    }
    return remainingBars;
  }

  private setCombatDebugVisible(visible: boolean) {
    const panel = document.getElementById('combat-debug');
    this.debugVisible = visible;
    this.debugRefresh = 0;
    panel?.classList.toggle('hidden', !visible);
    if (visible && this.p1 && this.p2) {
      this.updateCombatDebug(0, this.p1, this.p2);
      document.getElementById('debug-close')?.focus({ preventScroll: true });
    } else if (document.activeElement instanceof HTMLElement && panel?.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  private updateCombatDebug(dt: number, p1: Fighter, p2: Fighter) {
    if (!this.debugVisible || (this.matchMode !== 'training' && this.matchMode !== 'ai')) return;
    this.debugRefresh -= dt;
    if (this.debugRefresh > 0) return;
    this.debugRefresh = 0.1;
    const panel = document.getElementById('combat-debug');
    const data = document.getElementById('combat-debug-data');
    if (!panel || !data) return;
    panel.classList.remove('hidden');
    data.textContent = (this.matchMode === 'ai' && this.ai
      ? this.ai.debugLines(p2, p1, this.assistCharges[1])
      : this.getDebugFrameLines(p1, p2)).join('\n');
  }

  private getDebugFrameLines(p1: Fighter, p2: Fighter) {
    const frames = (seconds: number) => Math.max(0, Math.ceil(seconds * 60 - 1e-6)) + 'f';
    const live = [p1, p2].map(fighter => {
      const id = 'P' + (fighter.slotIndex + 1) + ' ' + fighter.config.name;
      const elapsed = fighter.state === 'attack' ? fighter.attackElapsed : fighter.skillElapsed;
      const startup = fighter.state === 'attack' ? fighter.attackStartup : fighter.skillStartup;
      if (fighter.state === 'attack' || fighter.state === 'skill' || fighter.state === 'ultimate') {
        const move = fighter.state === 'attack' ? 'M1-' + fighter.comboStep : fighter.activeSkillId || fighter.state;
        const phase = elapsed < startup ? 'startup restante ' + frames(startup - elapsed) : 'estado restante ' + frames(fighter.stateTimer);
        return id + ' · ' + move + ' · ' + phase;
      }
      if (fighter.inBlockstun) return id + ' · blockstun ' + frames(fighter.blockstunRemaining);
      if (fighter.canAct()) return id + ' · livre';
      return id + ' · ' + fighter.state + ' · ' + frames(fighter.stateTimer);
    });
    const metrics = this.debugFrames.metrics;
    if (!metrics.contact) return [...live, '', 'Aguardando contato'];
    const details = [metrics.timing, metrics.recovery, metrics.advantage].filter((line): line is string => !!line);
    return [...live, '', 'P' + this.debugFrameSide + ' · ' + metrics.contact, ...details];
  }

  private updateHud(dt: number) {
    if (!this.p1 || !this.p2) return;
    this.updateCombatDebug(dt, this.p1, this.p2);

    this.p1HpTrail = THREE.MathUtils.lerp(this.p1HpTrail, this.p1.hp, Math.min(1, dt * 4.5));
    this.p2HpTrail = THREE.MathUtils.lerp(this.p2HpTrail, this.p2.hp, Math.min(1, dt * 4.5));

    const setWidth = (el: HTMLElement | null, pct: number) => {
      if (el) el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    };

    this.p1LastBarCount = this.updateMultiBarHp('p1', this.p1.hp, this.p1.maxHp, this.p1HpTrail, this.p1LastBarCount);
    const p1ShowTimer = this.p1.awakened;
    const p2ShowTimer = this.p2.awakened;
    setWidth(this.hud.p1GuardFill, (this.p1.guard / this.p1.maxGuard) * 100);
    setWidth(this.hud.p1StormFill, p1ShowTimer ? (this.p1.awakeningTimer / this.p1.config.awakening.duration) * 100 : this.p1.stormGauge);
    const p1StormTxt = p1ShowTimer
      ? `AWAKENING ${this.p1.awakeningTimer.toFixed(1)}s`
      : this.p1.stormExhaustionTimer > 0
        ? `EXAUSTO ${this.p1.stormExhaustionTimer.toFixed(1)}s`
        : `Storm ${Math.floor(this.p1.stormGauge)}%`;
    if (p1StormTxt !== this.lastP1StormText) {
      this.lastP1StormText = p1StormTxt;
      if (this.hud.p1StormText) this.hud.p1StormText.textContent = p1StormTxt;
    }

    this.p2LastBarCount = this.updateMultiBarHp('p2', this.p2.hp, this.p2.maxHp, this.p2HpTrail, this.p2LastBarCount);
    setWidth(this.hud.p2GuardFill, (this.p2.guard / this.p2.maxGuard) * 100);
    setWidth(this.hud.p2StormFill, p2ShowTimer ? (this.p2.awakeningTimer / this.p2.config.awakening.duration) * 100 : this.p2.stormGauge);
    const p2StormTxt = p2ShowTimer
      ? `AWAKENING ${this.p2.awakeningTimer.toFixed(1)}s`
      : this.p2.stormExhaustionTimer > 0
        ? `EXAUSTO ${this.p2.stormExhaustionTimer.toFixed(1)}s`
        : `Storm ${Math.floor(this.p2.stormGauge)}%`;
    if (p2StormTxt !== this.lastP2StormText) {
      this.lastP2StormText = p2StormTxt;
      if (this.hud.p2StormText) this.hud.p2StormText.textContent = p2StormTxt;
    }

    this.hud.p1AwakenBadge?.classList.toggle('hidden', !this.p1.awakened);
    this.hud.p2AwakenBadge?.classList.toggle('hidden', !this.p2.awakened);
    this.hud.p1InsightBadge?.classList.toggle('hidden', this.p1.insightRemaining <= 0 || this.p1.hp <= 0);
    this.hud.p2InsightBadge?.classList.toggle('hidden', this.p2.insightRemaining <= 0 || this.p2.hp <= 0);
    this.hud.p1AtmosphereBadge?.classList.toggle('hidden', this.p1.atmosphericPreparation <= 0 || this.p1.hp <= 0);
    this.hud.p2AtmosphereBadge?.classList.toggle('hidden', this.p2.atmosphericPreparation <= 0 || this.p2.hp <= 0);

    const timerText = this.matchMode === 'training' ? '∞' : String(Math.ceil(this.matchTime));
    if (timerText !== this.lastTimerText) {
      this.lastTimerText = timerText;
      if (this.hud.matchTimer) this.hud.matchTimer.textContent = timerText;
    }

    // Skill cooldowns & dynamic Awakening skill names (shows P2's skills when Online Guest!)
    const localFighter = this.matchMode === 'online_guest' ? this.p2 : this.p1;
    this.hud.hotbarContainer?.classList.toggle('awakened-active', localFighter.awakened);
    this.updateAssistPortrait(this.hud.p1AssistPortrait, this.assistIds[0], 0);
    this.updateAssistPortrait(this.hud.p2AssistPortrait, this.assistIds[1], 1);
    for (let i = 0; i < 4; i++) {
      const skill = localFighter.activeSkills[i];
      const active = localFighter.state === 'skill' && localFighter.activeSkillId === skill.id;
      const chargeWindow = active ? localFighter.chargeWindow : undefined;
      const channelRemaining = active && skill.regeneration && localFighter.skillElapsed >= localFighter.skillStartup
        ? Math.max(0, skill.regeneration.channel - (localFighter.skillElapsed - localFighter.skillStartup)) : 0;
      const skillLabel = chargeWindow ? (chargeWindow === 'charging' ? 'Carregando' : chargeWindow.toUpperCase())
        : channelRemaining > 0 ? 'Canalizando' : undefined;
      const skillName = skillLabel ?? skill.name;
      if (skillName !== this.lastSkillNames[i]) {
        this.lastSkillNames[i] = skillName;
        this.lastHudSkillStates[i] = '';
        const nameEl = this.hud.skillNames[i];
        if (nameEl) {
          nameEl.textContent = skillLabel ?? skill.hudName ?? skillName;
          nameEl.parentElement?.setAttribute('title', skill.name);
        }
      }
      const cd = localFighter.skillCooldowns[i];
      const cdText = channelRemaining > 0 ? channelRemaining.toFixed(1) + 's' : cd > 0 ? cd.toFixed(1) : '';
      const inputAllowed = this.matchMode === 'online_guest' && this.guestSkillInputMask !== undefined
        ? (this.guestSkillInputMask & (1 << i)) !== 0 : localFighter.canUseSkill(i);
      const visualState = active ? 'active' : cd > 0 ? 'cooldown' : inputAllowed ? 'ready' : 'unavailable';
      const cdEl = this.hud.skillCds[i];
      const slot = cdEl?.parentElement;
      if (slot && this.lastHudSkillStates[i] !== visualState) {
        this.lastHudSkillStates[i] = visualState;
        slot.dataset.state = visualState;
        slot.setAttribute('aria-label', skillName + ', ' + ({
          active: 'em execução', cooldown: 'em recarga', ready: 'disponível', unavailable: 'indisponível',
        })[visualState]);
      }
      if (cdText !== this.lastSkillCdTexts[i]) {
        this.lastSkillCdTexts[i] = cdText;
        if (cdEl) cdEl.textContent = cdText;
        if (slot) slot.style.setProperty('--skill-charge', (100 * (1 - Math.min(1, cd /
          Math.max(0.01, skill.cooldown * localFighter.cooldownMult)))).toFixed(0) + '%');
      }
    }

    const awakenReady = !localFighter.config.formsPending && !localFighter.awakened && localFighter.stormGauge >= 100;
    if (this.hud.slotAwaken) this.hud.slotAwaken.dataset.state = localFighter.awakened
      ? 'active' : awakenReady ? 'ready' : 'unavailable';
    if (this.hud.slotUlt) this.hud.slotUlt.dataset.state = localFighter.state === 'ultimate'
      ? 'active' : localFighter.canAffordUltimate() ? 'ready' : 'unavailable';
    const ultName = localFighter.activeUltimate.shortName;
    if (ultName !== this.lastUltSlotName) {
      this.lastUltSlotName = ultName;
      if (this.hud.ultSlotName) this.hud.ultSlotName.textContent = ultName;
    }

    // Combo counter
    const comboEl = this.hud.comboDisplay;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (comboEl && this.comboCount >= 2) {
        comboEl.classList.remove('hidden');
        if (this.hud.comboNum) this.hud.comboNum.textContent = String(this.comboCount);
        if (this.hud.comboDmg) this.hud.comboDmg.textContent = `${this.comboDamage} DMG`;
        if (this.hud.comboMoveName) {
          this.hud.comboMoveName.textContent = this.comboMoveName;
          this.hud.comboMoveName.classList.toggle('hidden', !this.comboMoveName);
        }
        if (this.hud.comboTimerRing) {
          const ratio = this.matchMode === 'online_guest'
            ? this.guestComboRatio
            : (this.p2?.comboBudgetRatio ?? 1);
          const deg = Math.round(THREE.MathUtils.clamp(ratio, 0, 1) * 360);
          const color = ratio > 0.6 ? '#ef4444' : ratio > 0.3 ? '#facc15' : '#38bdf8';
          this.hud.comboTimerRing.style.setProperty('--combo-ring-deg', `${deg}deg`);
          this.hud.comboTimerRing.style.setProperty('--combo-ring-color', color);
        }
      }
      if (this.comboTimer <= 0) {
        comboEl?.classList.add('hidden');
      }
    }

    // Status toast
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.hud.statusToast?.classList.add('hidden');
      }
    }

    // Online Ping Telemetry
    if ((this.matchMode === 'online_host' || this.matchMode === 'online_guest') && this.net) {
      const pingEl = this.hud.netPingPill;
      if (pingEl) {
        const rtt = this.net.rttMs;
        const pingTxt = rtt > 0 ? `PING: ${rtt}ms` : 'PING: --ms';
        if (pingTxt !== this.lastPingText) {
          this.lastPingText = pingTxt;
          pingEl.textContent = pingTxt;
          pingEl.style.color = rtt > 130 ? '#ef4444' : rtt > 65 ? '#facc15' : '#4ade80';
        }
      }
    }

    // Training Mode Live Telemetry
    if (this.matchMode === 'training') {
      this.refreshRecordingPanel?.();
      this.refreshLabOverlay();
      this.refreshLabInputHistory();
      if (this.trainingLastHitText !== this.lastTpLastHit) {
        this.lastTpLastHit = this.trainingLastHitText;
        if (this.hud.tpLastHit) this.hud.tpLastHit.textContent = this.trainingLastHitText;
      }

      const maxComboTxt = `${this.trainingMaxComboDmg} DMG`;
      if (maxComboTxt !== this.lastTpMaxCombo) {
        this.lastTpMaxCombo = maxComboTxt;
        if (this.hud.tpMaxCombo) this.hud.tpMaxCombo.textContent = maxComboTxt;
      }
      const dummyStateTxt = this.p2.state.toUpperCase();
      if (dummyStateTxt !== this.lastTpDummyState) {
        this.lastTpDummyState = dummyStateTxt;
        if (this.hud.tpDummyState) this.hud.tpDummyState.textContent = dummyStateTxt;
      }
    }
  }

  private logLabDummy(label: string, result?: boolean | void) {
    if (this.labInputOptions.enabled) this.labInputs.pulse(1, label, result);
  }

  private performLabResponse(dummy: Fighter, opponent: Fighter, cb: CombatCallbacks) {
    const response = this.combatLab.response;
    if (response === 'm1') {
      dummy.attackM1(opponent, this.vfx, cb, 'neutral');
      this.logLabDummy('M1');
    } else if (response === 'grab') {
      this.logLabDummy('Agarrão', dummy.startGrab(opponent));
    } else {
      const slot = Number(response.at(-1));
      this.logLabDummy('Skill ' + slot, dummy.useSkill(slot - 1, opponent, this.vfx, cb));
    }
  }

  private updateTrainingMode(dt: number, cb: CombatCallbacks) {
    if (!this.p1 || !this.p2) return;
    const lab = this.combatLab;
    if (lab.storm === 'infinite' && !this.p1.awakened) {
      this.p1.stormGauge = 100;
    }
    if (lab.infiniteGuard) this.p2.guard = this.p2.maxGuard;
    if (lab.health === 'infinite') this.p2.hp = this.p2.maxHp;
    if (lab.health === 'regen' && this.comboTimer <= 0 && this.p2.hp < this.p2.maxHp && (this.p2.state === 'idle' || this.p2.state === 'block')) {
      this.p2.hp = Math.min(this.p2.maxHp, this.p2.hp + dt * 1100);
    }

    if (this.labRecording && (this.labRecording.isRecording || this.labRecording.isPlaying)) {
      this.updateLabRecording(dt, this.p2, this.p1, cb);
      return;
    }

    // Configurable Dummy Behavior
    const p2InStun = this.p2.state === 'hitstun' || this.p2.state === 'knockdown';
    lab.advance(dt, !this.p1.canAct() || p2InStun || this.p2.inBlockstun);
    if (lab.wakeup !== 'normal' && this.p2.state === 'knockdown' && this.p2.onGround) {
      const wakeup = lab.wakeup === 'random' ? (['left', 'right', 'back'] as const)[Math.floor(Math.random() * 3)] : lab.wakeup;
      const away = this._v1.copy(this.p2.position).sub(this.p1.position).setY(0);
      if (away.lengthSq() < 0.01) away.set(-Math.sin(this.p2.yaw), 0, -Math.cos(this.p2.yaw));
      if (wakeup !== 'back') away.set(away.z, 0, -away.x).multiplyScalar(wakeup === 'left' ? 1 : -1);
      this.p2.dash(away.normalize(), this.p1, this.vfx, cb);
      if (this.p2.state !== 'knockdown') this.logLabDummy('Rolagem ' + wakeup);
      return;
    }
    if (lab.pendingBlockResponse && !this.p2.inBlockstun && this.p2.canAct()) {
      lab.pendingBlockResponse = false;
      this.p2.setBlocking(false);
      this.performLabResponse(this.p2, this.p1, cb);
      return;
    }
    if (this.dummyMode === 'block' || this.dummyMode === 'block_after_hit') {
      this.p2.setBlocking(this.dummyMode === 'block' || lab.guardWindow > 0, false);
      this.p2.faceTarget(this.p1);
    } else if (this.dummyMode === 'parry') {
      this.p2.faceTarget(this.p1);
      const telegraph = this.p1.state === 'attack' && this.p1.attackStartup - this.p1.attackElapsed <= 0.12 &&
        this.p1.attackStartup >= this.p1.attackElapsed;
      this.p2.setBlocking(telegraph);
    } else if (this.dummyMode === 'jump' || this.dummyMode === 'backdash') {
      this.p2.setBlocking(false);
      this.dummyActionTimer -= dt;
      if (this.dummyActionTimer <= 0 && this.p2.canAct() && this.p2.onGround) {
        this.dummyActionTimer = 0.85;
        this.logLabDummy(this.dummyMode === 'jump' ? 'Pulo' : 'Backdash');
        if (this.dummyMode === 'jump') this.p2.jump();
        else this.p2.dash(this._v1.copy(this.p2.position).sub(this.p1.position).setY(0).normalize(), this.p1, this.vfx, cb);
      }
    } else if (this.dummyMode === 'counter') {
      this.p2.setBlocking(false);
      if (p2InStun) {
        this.dummyWasInHitstun = true;
      } else if (this.dummyWasInHitstun && this.p2.canAct()) {
        // Instantly retaliate on first actionable frame to test true-combo gaps!
        this.dummyWasInHitstun = false;
        this.performLabResponse(this.p2, this.p1, cb);
      }
    } else if (this.dummyMode === 'attack') {
      this.p2.setBlocking(false);
      this.dummyActionTimer -= dt;
      const dist = this.p2.position.distanceTo(this.p1.position);
      if (dist > 4.2 && this.p2.canAct()) {
        this._v1.subVectors(this.p1.position, this.p2.position).setY(0).normalize();
        this.p2.move(this._v1, dt, this.p1, true);
      } else if (this.dummyActionTimer <= 0 && this.p2.canAct()) {
        this.dummyActionTimer = 1.25;
        this.p2.attackM1(this.p1, this.vfx, cb, 'neutral');
        this.logLabDummy('M1');
      }
    } else {
      this.p2.setBlocking(false);
      this.p2.faceTarget(this.p1);
    }
  }

  private refreshLabInputHistory() {
    const element = this.labInputOverlay;
    if (!element) return;
    const { enabled, side, rejected } = this.labInputOptions;
    const visible = enabled && this.running && this.matchMode === 'training';
    element.classList.toggle('hidden', !visible);
    if (!visible) return;
    const lines = this.labInputs.format(side, rejected && this.debugVisible);
    const heading = side === 0 ? 'Inputs · P1' : 'Ações · Dummy';
    const content = [heading, ...(lines.length ? lines : ['Aguardando comando'])].join('\n');
    if (element.textContent !== content) element.textContent = content;
  }

  private refreshLabOverlay() {
    const element = this.labDataElement;
    if (!element) return;
    const visible = this.matchMode === 'training' && this.running && this.labShowData && this.labSelectedMetrics.size > 0;
    element.classList.toggle('hidden', !visible);
    if (!visible) return;
    const lines = Object.entries(this.labAnalysis.metrics)
      .filter(([metric]) => this.labSelectedMetrics.has(metric as LabMetric)).map(([, value]) => value);
    if (this.labSelectedMetrics.has('timing') && this.p1 && this.p2) {
      const fighter = this.p1;
      const target = this.p2;
      const cancels = (['m1', 'skill', 'dash', 'assist', 'ultimate'] as const).filter(action => fighter.canComboCancel(action, target));
      lines.push(`P1 ${fighter.state} · M1 ${fighter.comboStep} · distância ${fighter.position.distanceTo(this.p2.position).toFixed(1)}`,
        `Buffer ${fighter.pendingCancelKind ?? 'livre'} · janelas ${cancels.join(', ') || 'fechadas'}`);
    }
    if (this.labSelectedMetrics.has('movement') && this.p1 && this.p2) {
      lines.push(...this.labMovement.movementLines(this.p1, this.p2));
    }
    if (this.labSelectedMetrics.has('dash')) lines.push(...this.labMovement.dashLines());
    if (this.labSelectedMetrics.has('timing') || this.labSelectedMetrics.has('movement') || this.labSelectedMetrics.has('dash')) {
      lines.push(`Hitstop restante ${Math.round(this.hitstopTimer * 1000)} ms`);
    }
    const summary = lines.join('\n') || 'Aguardando contato';
    if (element.textContent !== summary) element.textContent = summary;
  }

  private runSimulationTick(dt: number) {
    this.eventLog?.advance();
    if (this.matchMode !== 'training' || !this.p1 || !this.p2) {
      this.updateSimulation(dt);
      return;
    }
    const trackFrames = this.debugVisible;
    if (trackFrames) this.debugFrames.beginTick(0, 0);
    const p1 = this.p1;
    const p2 = this.p2;
    this.labAnalysis.beginTick(p1.stormGauge, this.assistCharges[0]);
    if (this.labQueuedInputs.length) {
      const held = this.keys;
      for (const input of this.labQueuedInputs.splice(0)) {
        if ('releaseGuard' in input) {
          p1.setBlocking(false);
          this.labInputs.release(0, this.keybinds.block);
          continue;
        }
        if ('releaseSkill' in input) {
          p1.releaseSkill(input.releaseSkill);
          continue;
        }
        this.keys = input.held;
        this.processActionDown(input.code);
        if (!held.has(input.code)) this.labInputs.release(0, input.code);
      }
      this.keys = held;
    }
    const { hitboxes, hurtboxes, sweeps } = this.labVolumes;
    if (hitboxes || hurtboxes || sweeps) {
      const viewer = this.labViewer ??= new LabCollisionViewer(this.scene);
      viewer.beginTick();
      observeCollisionTests((volume) => {
        if (volume.swept ? sweeps : hitboxes) viewer.sample(volume);
      }, () => this.updateSimulation(dt));
      viewer.finishTick([p1, p2], hurtboxes);
    } else {
      this.labViewer?.hide();
      this.updateSimulation(dt);
    }
    if (this.labInputOptions.enabled) {
      this.labInputs.advance();
      if (p2.wantBlock) this.labInputs.press(1, 'guard', 'Guarda');
      else this.labInputs.release(1, 'guard');
      if (this.dummyMode === 'attack' && p2.state === 'move') this.labInputs.press(1, 'forward', '↑');
      else this.labInputs.release(1, 'forward');
    }
    this.labAnalysis.finishTick(p1.stormGauge, this.assistCharges[0]);
    if (this.p1 && this.p2) this.labMovement.finishTick(this.p1, this.p2);
    if (trackFrames) this.debugFrames.finishTick(0, 0);
  }

  private updateSimulation(dt: number) {
    if (!this.p1 || !this.p2) return;
    if (this.eventIntro) {
      this.updateRoundTransition(dt);
      if (this.net) {
        this.netSyncAccum += dt;
        if (this.netSyncAccum >= 0.033) this.publishCombatSnapshot();
      }
      return;
    }
    const cb = this.combatCallbacks;
    const fighterP1 = this.p1;
    const fighterP2 = this.p2;
    this.updateTowerAnomaly(dt);
    this.towerHazards.update(
      dt,
      this.activeTowerRules?.towerId === 'tower_gojo_cyber' && this.roundTransitionTimer <= 0,
      Math.min(fighterP1.arenaRadius, fighterP2.arenaRadius),
      [fighterP1, fighterP2],
      this.vfx,
      (target, center) => {
        const attacker = target === fighterP1 ? fighterP2 : fighterP1;
        const impulse = target.position.clone().sub(center).setY(0.3);
        if (impulse.lengthSq() < 0.01) impulse.set(0, 0, 1);
        impulse.normalize().multiplyScalar(15);
        target.receiveHit(
          attacker,
          110,
          impulse,
          false,
          this.vfx,
          cb,
          false,
          { guardDamage: 24, hitstun: 0.48, environmental: true }
        );
        this.showToast('ESFERA VERMELHA!', '#ef4444');
      }
    );
    if (this.roundTransitionTimer > 0) {
      this.updateRoundTransition(dt);
    } else if (this.matchMode === 'training') {
      this.updateTrainingMode(dt, cb);
    } else {
      this.matchTime = Math.max(0, this.matchTime - dt);
      if (this.matchTime <= 0) {
        const p1Pct = this.p1.hp / this.p1.maxHp;
        const p2Pct = this.p2.hp / this.p2.maxHp;
        const winner = p1Pct >= p2Pct ? this.p1 : this.p2;
        const loser = winner === this.p1 ? this.p2 : this.p1;
        this.handleRoundEnd(winner, loser, 'Tempo esgotado!');
      }
    }

    if (this.zeroCooldowns) {
      this.p1.clearPracticeCooldowns();
      this.p2.clearPracticeCooldowns();
    }
    this.syncRoundMusic();
    if (this.matchMode === 'online_host' && this.localFighterSlot === null) {
      // Host is spectating: both fighters are driven by remote inputs
      this.p1.setBlocking(this.roundTransitionTimer > 0 ? false : this.remoteP1Blocking, (this.lastRemoteInput?.[0] ?? -1) < 0);
      this.p1.glideHeld = this.roundTransitionTimer <= 0 && this.remoteP1GlideHeld;
      this._moveDir.copy(this.remoteP1MoveVec);
      if (this.mirrorMovementInverted) this._moveDir.negate();
      this.p1.move(this._moveDir, dt, this.p2, this.remoteP1LockedOn);

      this.p2.setBlocking(this.roundTransitionTimer > 0 ? false : this.remoteBlocking, (this.lastRemoteInput?.[1] ?? -1) < 0);
      this.p2.glideHeld = this.roundTransitionTimer <= 0 && this.remoteGlideHeld;
      this._remoteMoveCopy.copy(this.remoteMoveVec);
      if (this.mirrorMovementInverted) this._remoteMoveCopy.negate();
      this.p2.move(this._remoteMoveCopy, dt, this.p1, this.remoteLockedOn);
    } else if (this.matchMode === 'online_host' && this.localFighterSlot === 1) {
      // Host swapped into P2 slot: remote drives P1, local drives P2
      this.p1.setBlocking(this.roundTransitionTimer > 0 ? false : this.remoteP1Blocking, (this.lastRemoteInput?.[0] ?? -1) < 0);
      this.p1.glideHeld = this.roundTransitionTimer <= 0 && this.remoteP1GlideHeld;
      this._remoteMoveCopy.copy(this.remoteP1MoveVec);
      if (this.mirrorMovementInverted) this._remoteMoveCopy.negate();
      this.p1.move(this._remoteMoveCopy, dt, this.p2, this.remoteP1LockedOn);

      if (this.p2.gyro) {
        this.p2.gyro.held = this.keys.has(this.keybinds.skill1);
        this.guideDirection(this.p2.gyro.aim);
      }
      const p2Move = this.getMoveVector();
      this.eventLog?.recordMotion(1, p2Move.x, p2Move.z, this.keys.has(this.keybinds.block));
      const p2HoldingBlock = this.roundTransitionTimer <= 0 && this.keys.has(this.keybinds.block);
      if (p2HoldingBlock && !this.p2.isBlocking && this.p2.canAct()) {
        this.p2.setBlocking(true, false);
      }
      this.p2.glideHeld = this.keys.has(this.keybinds.jump);
      this.p2.move(p2Move, dt, this.p1, this.lockedOn);
    } else {
      if (this.p1.gyro) {
        this.p1.gyro.held = this.keys.has(this.keybinds.skill1) && !this.labRecording.isRecording;
        this.guideDirection(this.p1.gyro.aim);
      }
      const playerMove = this.labRecording.isRecording ? this._moveDir.set(0, 0, 0) : this.getMoveVector();
      this.eventLog?.recordMotion(0, playerMove.x, playerMove.z, this.keys.has(this.keybinds.block));
      const p1HoldingBlock = !this.labRecording.isRecording && this.roundTransitionTimer <= 0 && this.keys.has(this.keybinds.block);
      if (p1HoldingBlock && !this.p1.isBlocking && this.p1.canAct()) {
        // Hold-to-block responsivo: ao segurar guarda durante ataque/skill/hitstun, entra em bloqueio normal no 1º frame livre (sem Parry gratuito)
        this.p1.setBlocking(true, false);
      }
      this.p1.glideHeld = !this.labRecording.isRecording && this.keys.has(this.keybinds.jump);
      this.p1.move(playerMove, dt, this.p2, this.lockedOn);
      if (this.matchMode === 'ai') {
        if (this.roundTransitionTimer > 0) {
          // IA apenas se reposiciona / circula durante a contagem regressiva
          const toP1 = this._v1.subVectors(this.p1.position, this.p2.position).setY(0);
          const d = toP1.length();
          if (d > 0.01) toP1.divideScalar(d);
          const strafe = this._v2.set(-toP1.z, 0, toP1.x).multiplyScalar(0.6);
          if (d > 9) strafe.addScaledVector(toP1, 0.7);
          else if (d < 5) strafe.addScaledVector(toP1, -0.5);
          this.p2.move(strafe, dt, this.p1, true);
        } else {
          const tower = this.activeTowerRules;
          this.ai?.update(dt, this.p2, this.p1, this.vfx, cb, {
            avoidance: tower ? this.towerHazards.avoidanceDirection(this.p2.position, this.p2.arenaRadius) : null,
            tryBreaker: () => this.summonAssist(1),
            tryAcademyAssist: tower?.towerId === ACADEMY_TOWER_ID && this.assistCharges[1] > 0 &&
              this.academyAssistStacks[1] < ACADEMY_MAX_ASSIST_STACKS ? () => this.summonAssist(1) : undefined,
          });
        }
      } else if (this.matchMode === 'online_host') {
        this.p2.setBlocking(this.roundTransitionTimer > 0 ? false : this.remoteBlocking, (this.lastRemoteInput?.[1] ?? -1) < 0);
        this.p2.glideHeld = this.roundTransitionTimer <= 0 && this.remoteGlideHeld;
        this._remoteMoveCopy.copy(this.remoteMoveVec);
        if (this.mirrorMovementInverted) this._remoteMoveCopy.negate();
        this.p2.move(this._remoteMoveCopy, dt, this.p1, this.remoteLockedOn);
      }
    }
    if (this.activeTowerRules?.magnetism && this.roundTransitionTimer <= 0) {
      const midpointX = (this.p1.position.x + this.p2.position.x) * 0.5;
      const midpointZ = (this.p1.position.z + this.p2.position.z) * 0.5;
      for (const fighter of [this.p1, this.p2]) {
        const pullX = midpointX - fighter.position.x;
        const pullZ = midpointZ - fighter.position.z;
        const pullLength = Math.hypot(pullX, pullZ);
        if (pullLength < 0.01) continue;
        fighter.velocity.x += (pullX / pullLength) * 2.8 * dt;
        fighter.velocity.z += (pullZ / pullLength) * 2.8 * dt;
        const horizontalSpeed = Math.hypot(fighter.velocity.x, fighter.velocity.z);
        if (horizontalSpeed > 9) {
          const scale = 9 / horizontalSpeed;
          fighter.velocity.x *= scale;
          fighter.velocity.z *= scale;
        }
      }
    }
    this.p1.update(dt, this.vfx, cb, this.p2, this.assistActiveTimers[1] > 0 ? this.assistFighters[1] ?? undefined : undefined);
    if (this.matchMode === 'ai' && this.p1.awakened && !this.profileObservation.awakened.includes(this.p1.config.id)) {
      this.profileObservation.awakened.push(this.p1.config.id);
    }
    this.p2.update(dt, this.vfx, cb, this.p1, this.assistActiveTimers[0] > 0 ? this.assistFighters[0] ?? undefined : undefined);
    this.updateAcademyLifts();
    if (this.matchMode === 'ai' && this.activeTowerRules?.towerId !== ACADEMY_TOWER_ID &&
      this.ai?.shouldCallAssist(this.p2, this.p1, this.assistCharges[1], ASSIST_BREAKER_COST, this.assistFighters[1] ?? undefined)) {
      this.summonAssist(1);
    }
    this.teamSwitchCooldown[0] = Math.max(0, this.teamSwitchCooldown[0] - dt);
    this.teamSwitchCooldown[1] = Math.max(0, this.teamSwitchCooldown[1] - dt);
    if (this.bufferedSwitchTimer) {
      for (const side of [0, 1] as const) {
        if (this.bufferedSwitchTimer[side] > 0) {
          this.bufferedSwitchTimer[side] = Math.max(0, this.bufferedSwitchTimer[side] - dt);
          if (this.switchLeader(side, false)) this.bufferedSwitchTimer[side] = 0;
        }
      }
    }
    if (this.bufferedAssistTimer) {
      for (const side of [0, 1] as const) {
        if (this.bufferedAssistTimer[side] > 0) {
          this.bufferedAssistTimer[side] = Math.max(0, this.bufferedAssistTimer[side] - dt);
          if (this.summonAssist(side, false)) this.bufferedAssistTimer[side] = 0;
        }
      }
    }
    this.rechargeAssists(dt);
    this.updateAssists(dt);
    this.vfx.updateProjectiles(dt);
    this.resolveProjectiles(dt);
    this.vfx.expireProjectiles();

    if (this.activeTowerRules?.stormGainMult && this.activeTowerRules.stormGainMult > 1) {
      const extraRate = (this.activeTowerRules.stormGainMult - 1) * 6.5 * dt;
      if (this.p1.earnsStorm) {
        this.p1.stormGauge = Math.min(100, this.p1.stormGauge + extraRate);
      }
      if (this.p2.earnsStorm) {
        this.p2.stormGauge = Math.min(100, this.p2.stormGauge + extraRate);
      }
    }

    // Host broadcasts authoritative state snapshot at ~30Hz to fighters, and 24Hz fire-and-forget to spectators
    if (this.matchMode === 'online_host' && this.net) {
      this.netSyncAccum += dt;
      if (this.netSyncAccum >= 0.033) {
        this.publishCombatSnapshot();
      }
    }
  }

  private renderLocalFighterPositions(alpha: number) {
    if (this.isRemoteMirror || !this.localRenderReady || !this.p1 || !this.p2) return;
    for (const slot of [0, 1] as const) {
      const fighter = slot === 0 ? this.p1 : this.p2;
      const previousPosition = this.previousRenderPositions[slot];
      const previousYaw = this.previousRenderYaws[slot];
      const blend = previousPosition.distanceToSquared(fighter.position) > 9 ? 1 : alpha;
      fighter.rig.root.position.copy(previousPosition).lerp(fighter.position, blend);
      const turn = fighter.yaw - previousYaw;
      fighter.rig.root.rotation.y = previousYaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * blend;
    }
  }

  private get isKirinCinematic() {
    return this.cinematicTimer > 0 && this.cinematicMode === 'ultimate' &&
      this.cinematicFocus?.config.ultimateSequence.cinematicStyle === 'kirin';
  }

  private loop = () => {
    this.rafId = requestAnimationFrame(this.loop);
    const now = performance.now();
    const frameDt = Math.min(0.05, (now - this.lastTime) / 1000);
    const labClock = this.running && this.matchMode === 'training';
    const paused = labClock && this.labPaused;
    const step = paused && this.labStep;
    this.labStep = false;
    const clockDt = paused ? (step ? SIMULATION_STEP : 0) : frameDt * (labClock ? this.labSpeed : 1);
    let dt = clockDt;
    this.lastTime = now;

    if (this.matchMenuOpen && (this.matchMode === 'training' || this.matchMode === 'ai')) {
      this.renderScene();
      return;
    }

    if (this.onlineDisconnectPaused) {
      this.analogMove.x = 0;
      this.analogMove.y = 0;
      this.onTouchReset?.();
      this.simulationAccumulator = 0;
      this.updateReconnectOverlay();
      this.updateCamera(dt);
      this.renderScene();
      return;
    }

    if (this.updateAssistRescue(clockDt)) {
      this.simulationAccumulator = 0;
      this.updateHud(frameDt);
      this.vfx.updateEffects(clockDt);
      this.updateCamera(frameDt);
      this.renderScene();
      return;
    }

    if (this.finishTimer > 0 && this.matchEnded) {
      this.finishTimer = Math.max(0, this.finishTimer - frameDt);
      this.vfx.updateEffects(frameDt * FINISH_VISUAL_RATE);
      const elapsed = FINISH_SECONDS - this.finishTimer;
      this.finishLoser?.rig.root.position.copy(this.finishOrigin).addScaledVector(this.finishDrift, elapsed * FINISH_VISUAL_RATE);
      this.updateCamera(frameDt);
      const cameraFov = this.camera.fov;
      this.camera.fov = cameraFov - 5 * Math.sin(Math.PI * elapsed / FINISH_SECONDS);
      this.camera.updateProjectionMatrix();
      this.renderScene();
      this.camera.fov = cameraFov;
      this.camera.updateProjectionMatrix();
      return;
    }

    // Impact Frame (2-3 frames B&W high-contrast anime flash!)
    if (this.impactFrameTimer > 0) {
      this.impactFrameTimer -= dt;
      if (this.impactFrameTimer <= 0) {
        this.hud.impactFrame?.classList.add('hidden');
      }
    }

    const isKirin = this.isKirinCinematic;
    if (this.cinematicTimer > 0) {
      const cinematicSpeed = step ? 1 : 0.25;
      this.cinematicTimer -= isKirin ? Math.max(0, dt - this.hitstopTimer / cinematicSpeed) : dt;
      if (this.cinematicTimer <= 0) {
        this.hud.cinematicBanner?.classList.add('hidden');
      }
      dt *= cinematicSpeed;
    }

    // Contabiliza hold de Q em tempo real (inclusive durante hitstop) para Switch Combo responsivo
    if (this.running && this.p1 && this.p2 && !this.matchEnded && !this.isSpectatorView &&
      this.assistHoldActive && !this.assistHoldConsumed && !this.onlineDisconnectPaused && this.roundTransitionTimer <= 0) {
      this.assistHoldElapsed += frameDt;
      if (this.assistHoldElapsed >= ASSIST_HOLD_SWITCH_SECONDS) {
        this.assistHoldConsumed = true;
        this.assistHoldActive = false;
        const localSide: 0 | 1 = this.localFighterSlot === 1 ? 1 : 0;
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'switch' });
        else this.switchLeader(localSide);
      }
    }

    if (this.hitstopTimer > 0 && dt > 0) {
      const paused = step ? dt : Math.min(this.hitstopTimer, dt);
      this.hitstopTimer = Math.max(0, this.hitstopTimer - paused);
      dt -= paused;
      if (dt <= 0) {
        this.renderLocalFighterPositions(1);
        this.vfx.updateEffects(isKirin ? 0 : clockDt);
        if (labClock) this.updateHud(frameDt);
        this.updateCamera(frameDt);
        this.renderScene();
        return;
      }
    }

    if (this.running && this.p1 && this.p2 && !this.matchEnded) {
      if ((this.matchMode === 'online_host' || this.matchMode === 'online_guest') && this.net) {
        this.pingAccum += dt;
        if (this.pingAccum >= 1.0) {
          this.pingAccum = 0;
          this.net.sendPing();
        }
      }

      if (this.isRemoteMirror) {
        // Guest streams movement & block to Host at ~30Hz; Spectator only interpolates smoothly
        if (this.matchMode === 'online_guest') {
          this.netSyncAccum += dt;
          if (this.netSyncAccum >= 0.033 && this.net) {
            this.netSyncAccum = 0;
            this.sendGuestInputNow();
          }
        }
        this.updateGuestFighterVisuals(dt, this.p1, this.p2);
        const p1Assist = this.assistFighters[0];
        const p2Assist = this.assistFighters[1];
        if (p1Assist?.rig.root.visible) {
          p1Assist.updateGuestVisuals(dt, this.guestAssist1TargetPos, this.guestAssist1TargetYaw);
        }
        if (p2Assist?.rig.root.visible) {
          p2Assist.updateGuestVisuals(dt, this.guestAssist2TargetPos, this.guestAssist2TargetYaw);
        }
        // Smooth dead-reckoning for Guest projectiles at 60fps
        const pAlpha = 1 - Math.exp(-20 * dt);
        for (let i = 0; i < this.guestProjMeshes.length; i++) {
          const st = this.guestProjStates[i];
          if (st && st.active) {
            st.pos.addScaledVector(st.vel, dt);
            this.guestProjMeshes[i].position.lerp(st.pos, pAlpha);
          }
        }
        this.updateHud(dt);
      } else {
        this.simulationAccumulator += dt;
        while (this.simulationAccumulator + 1e-8 >= SIMULATION_STEP && !this.matchEnded && !this.assistRescue) {
          this.previousRenderPositions[0].copy(this.p1.position);
          this.previousRenderPositions[1].copy(this.p2.position);
          this.previousRenderYaws[0] = this.p1.yaw;
          this.previousRenderYaws[1] = this.p2.yaw;
          this.localRenderReady = true;
          this.simulationAccumulator = Math.max(0, this.simulationAccumulator - SIMULATION_STEP);
          this.runSimulationTick(SIMULATION_STEP);
          if (this.hitstopTimer > 0) {
            const paused = Math.min(this.hitstopTimer, this.simulationAccumulator);
            this.hitstopTimer -= paused;
            this.simulationAccumulator -= paused;
          }
        }
        this.renderLocalFighterPositions(paused || this.hitstopTimer > 0 || this.matchEnded ? 1 :
          Math.min(1, this.simulationAccumulator / SIMULATION_STEP));
        this.updateHud(frameDt);
      }
    }

    this.updateShowcase(dt);
    this.vfx.updateEffects(isKirin ? dt : this.cinematicTimer > 0 && !step ? clockDt * 0.25 : clockDt);
    this.updateCamera(frameDt);
    this.renderScene();
  };

  public dispose() {
    cancelAnimationFrame(this.rafId);
    this.abortController.abort();
    this.clearFighters();
    this.labViewer?.dispose();
    this.vfx.dispose();

    if (this.showcaseP1Rig) {
      this.showcaseP1Rig.root.removeFromParent();
      disposeObject3D(this.showcaseP1Rig.root);
      this.showcaseP1Rig = null;
    }
    if (this.showcaseP2Rig) {
      this.showcaseP2Rig.root.removeFromParent();
      disposeObject3D(this.showcaseP2Rig.root);
      this.showcaseP2Rig = null;
    }
    this.guestProjGeo.dispose();
    this.reconnectOverlay?.remove();
    this.reconnectOverlay = null;
    disposeObject3D(this.scene);
    this.scene.clear();
    this.postFx.dispose();
    this.renderer.dispose();
  }
}

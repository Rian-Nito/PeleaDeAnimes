import * as THREE from 'three';
import { ActiveTowerStageRules, ComboRoute, FighterId, FighterLoadout, FighterSkin, MatchConfig, MatchMode, TrainingDummyMode } from './types';
import { FIGHTER_CONFIGS, FIGHTER_LIST } from './fighters/configs';
import { ARENA_RADIUS, buildArena } from './arena';
import { Fighter, CombatCallbacks } from './fighter';
import { applyFighterLoadout, buildFighterRig, FighterRig } from './fighters/models';
import { animateWhitebeardRig } from './fighters/animations';
import { FighterAI } from './ai';
import { VfxManager } from './vfx';
import { disposeObject3D } from './vfxShaders';
import { sound } from './audio';
import { FighterSnapshot, GuestAction, NetManager, NetMessage, ProjectileSnapshot, StateSyncPayload } from './net';
import { createAnimeComposer } from './techArt';
import { formatBindLabel, KeybindMap, loadKeybinds } from './keybinds';
import { getPortraitUrl } from './ui/portraits';
import { sphereHitboxIntersectsFighter, sweptHitboxIntersectsFighter } from './hitboxes';

const HP_PER_BAR = 600;
const ASSIST_COOLDOWN = 14;
const ASSIST_ACTIVE_DURATION = 1.35;
const ASSIST_MAX_DISTANCE = 14;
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
  matchTimer: HTMLElement | null;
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
  p1HpPips: HTMLElement | null;
  p1GuardFill: HTMLElement | null;
  p1StormFill: HTMLElement | null;
  p1StormText: HTMLElement | null;
  p1AwakenBadge: HTMLElement | null;
  p2Name: HTMLElement | null;
  p2Title: HTMLElement | null;
  p2Portrait: HTMLElement | null;
  p2HpFill: HTMLElement | null;
  p2HpUnder: HTMLElement | null;
  p2HpTrail: HTMLElement | null;
  p2HpText: HTMLElement | null;
  p2HpPips: HTMLElement | null;
  p2GuardFill: HTMLElement | null;
  p2StormFill: HTMLElement | null;
  p2StormText: HTMLElement | null;
  p2AwakenBadge: HTMLElement | null;
  skillNames: (HTMLElement | null)[];
  skillCds: (HTMLElement | null)[];
  tpLastHit: HTMLElement | null;
  tpFrameData: HTMLElement | null;
  tpMaxCombo: HTMLElement | null;
  tpDummyState: HTMLElement | null;
}

export class BattleGame {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private postFx: ReturnType<typeof createAnimeComposer>;
  private vfx: VfxManager;
  private abortController = new AbortController();
  private combatCallbacks: CombatCallbacks;
  private hud: HudCache;

  // Scratch vectors to avoid per-frame GC allocations
  private _camForward = new THREE.Vector3();
  private _camRight = new THREE.Vector3();
  private _moveDir = new THREE.Vector3();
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
  private lastSkillNames = ['', '', '', ''];
  private lastSkillCdTexts = ['', '', '', ''];
  private lastUltSlotName = '';
  private lastPingText = '';
  private lastP1StormText = '';
  private lastP2StormText = '';
  private lastTpLastHit = '';
  private lastTpFrameData = '';
  private lastTpMaxCombo = '';
  private lastTpDummyState = '';

  private p1: Fighter | null = null;
  private p2: Fighter | null = null;
  private assistFighters: [Fighter | null, Fighter | null] = [null, null];
  private assistIds: [FighterId, FighterId] = ['whitebeard', 'gojo'];
  private assistActiveTimers: [number, number] = [0, 0];
  private assistCooldowns: [number, number] = [0, 0];
  private guestAssist1TargetPos = new THREE.Vector3();
  private guestAssist2TargetPos = new THREE.Vector3();
  private guestAssist1TargetYaw = 0;
  private guestAssist2TargetYaw = 0;
  private difficulty: MatchConfig['difficulty'] = 'normal';
  private aiAssistSeenHit = false;
  private ai: FighterAI | null = null;
  private net: NetManager | null = null;
  private matchMode: MatchMode = 'ai';
  private netSyncAccum = 0;
  private pingAccum = 0;
  private netSeq = 0;
  private lastSyncSeq = -1;
  private onlineDisconnectPaused = false;
  private reconnectOverlay: HTMLDivElement | null = null;
  private remoteMoveVec = new THREE.Vector3();
  private remoteBlocking = false;
  private guestP1TargetPos = new THREE.Vector3(-8, 0, 8);
  private guestP2TargetPos = new THREE.Vector3(8, 0, -8);
  private guestP1TargetYaw = 0;
  private guestP2TargetYaw = 0;
  private guestProjGeo = new THREE.SphereGeometry(1, 16, 16);
  private guestProjMeshes: THREE.Mesh[] = [];
  private guestProjStates: { pos: THREE.Vector3; vel: THREE.Vector3; active: boolean }[] = [];

  // P2 combo tracking (for Online Guest HUD)
  private p2ComboCount = 0;
  private p2ComboDamage = 0;
  private p2ComboTimer = 0;

  // Training Mode state
  private dummyMode: TrainingDummyMode = 'stand';
  private trainingInfStorm = true;
  private trainingZeroCd = false;
  private trainingAutoHp = true;
  private trainingPanelVisible = true;
  private trainingMaxComboDmg = 0;
  private trainingLastHitText = '—';
  private trainingFrameDataText = '—';
  private dummyActionTimer = 0;
  private dummyWasInHitstun = false;

  private keys = new Set<string>();
  private keybinds: KeybindMap = loadKeybinds();
  private lockedOn = true;
  private camYaw = 0;

  private running = false;
  private matchEnded = false;
  private matchTime = 180;
  private roundNumber = 1;
  private p1Rounds = 0;
  private p2Rounds = 0;
  private roundTransitionTimer = 0;
  private lastCountdownStage = '';
  private roundHudEl: HTMLElement | null = null;
  private hitstopTimer = 0;
  private shakeIntensity = 0;

  private cinematicTimer = 0;
  private cinematicDuration = 1.15;
  private cinematicMode: 'awakening' | 'ultimate' = 'awakening';
  private cinematicFocus: Fighter | null = null;
  private finisherZoomTimer = 0;
  private finisherZoomFocus: Fighter | null = null;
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
  private p1PedestalRing!: THREE.Mesh;
  private p2PedestalRing!: THREE.Mesh;
  private armoryFocusId: FighterId | null = null;
  private armorySpinYaw = 0;
  private armoryDragging = false;
  private armoryLastMouseX = 0;

  private onMatchEndCallback: (winnerName: string, subtitle: string, winnerSlot: 0 | 1) => void;
  private onBackToMenuCallback: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    onMatchEnd: (winnerName: string, subtitle: string, winnerSlot: 0 | 1) => void,
    onBackToMenu: () => void,
    net?: NetManager
  ) {
    this.canvas = canvas;
    this.onMatchEndCallback = onMatchEnd;
    this.onBackToMenuCallback = onBackToMenu;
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
    this.camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 260);
    this.camera.position.set(0, 2.55, 12.6);

    buildArena(this.scene);
    this.initShowcaseStage();
    this.postFx = createAnimeComposer(this.renderer, this.scene, this.camera);
    this.vfx = new VfxManager(this.scene);
    this.vfx.onFxSpawn = (payload) => {
      if (this.matchMode === 'online_host' && this.net) {
        this.net.send({ type: 'event_fx', ...payload });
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
      matchTimer: byId('match-timer'),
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
      p1HpPips: byId('p1-hp-pips'),
      p1GuardFill: byId('p1-guard-fill'),
      p1StormFill: byId('p1-storm-fill'),
      p1StormText: byId('p1-storm-text'),
      p1AwakenBadge: byId('p1-awaken-badge'),
      p2Name: byId('p2-name'),
      p2Title: byId('p2-title'),
      p2Portrait: byId('p2-portrait'),
      p2HpFill: byId('p2-hp-fill'),
      p2HpUnder: byId('p2-hp-under'),
      p2HpTrail: byId('p2-hp-trail'),
      p2HpText: byId('p2-hp-text'),
      p2HpPips: byId('p2-hp-pips'),
      p2GuardFill: byId('p2-guard-fill'),
      p2StormFill: byId('p2-storm-fill'),
      p2StormText: byId('p2-storm-text'),
      p2AwakenBadge: byId('p2-awaken-badge'),
      skillNames: [byId('skill-name-0'), byId('skill-name-1'), byId('skill-name-2'), byId('skill-name-3')],
      skillCds: [byId('skill-cd-0'), byId('skill-cd-1'), byId('skill-cd-2'), byId('skill-cd-3')],
      tpLastHit: byId('tp-last-hit'),
      tpFrameData: byId('tp-frame-data'),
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

  public setArmoryFocus(fighterId: FighterId | null) {
    if (this.armoryFocusId !== fighterId) {
      this.armorySpinYaw = 0;
    }
    this.armoryFocusId = fighterId;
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
      applyFighterLoadout(this.showcaseP1Rig, p1Loadout);
      this.showcaseP1Rig.setAwakened(awakenPreview);
    }
    if (this.showcaseP2Rig) {
      applyFighterLoadout(this.showcaseP2Rig, p2Loadout);
      this.showcaseP2Rig.setAwakened(awakenPreview);
    }
    (this.p1PedestalRing.material as THREE.MeshBasicMaterial).color.setHex(FIGHTER_CONFIGS[p1Id].accentHex);
    (this.p2PedestalRing.material as THREE.MeshBasicMaterial).color.setHex(FIGHTER_CONFIGS[p2Id].secondaryHex);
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
      rig.updateVisuals(dt, lt, this.showcaseAwaken);
    };

    animateSlot(this.showcaseP1Rig, this.showcaseP1Id, this.showcaseP1Flash, 0);
    animateSlot(this.showcaseP2Rig, this.showcaseP2Id, this.showcaseP2Flash, 1.7);

    if (this.showcaseP1Rig) {
      const targetYaw1 =
        this.armoryFocusId && this.showcaseP1Id === this.armoryFocusId ? 0.25 + this.armorySpinYaw : 0.42;
      this.showcaseP1Rig.root.rotation.y = THREE.MathUtils.lerp(
        this.showcaseP1Rig.root.rotation.y,
        targetYaw1,
        1 - Math.exp(-14 * dt)
      );
    }
    if (this.showcaseP2Rig) {
      const targetYaw2 =
        this.armoryFocusId && this.showcaseP2Id === this.armoryFocusId ? -0.25 + this.armorySpinYaw : -0.42;
      this.showcaseP2Rig.root.rotation.y = THREE.MathUtils.lerp(
        this.showcaseP2Rig.root.rotation.y,
        targetYaw2,
        1 - Math.exp(-14 * dt)
      );
    }

    this.p1PedestalRing.rotation.z += dt * 0.9;
    this.p2PedestalRing.rotation.z -= dt * 0.9;
  }
  private bindTrainingUi() {
    const { signal } = this.abortController;
    const dummyBtns = document.querySelectorAll<HTMLButtonElement>('#training-panel .tp-btn');
    dummyBtns.forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const mode = btn.dataset.dummy as TrainingDummyMode;
          if (!mode) return;
          this.dummyMode = mode;
          this.dummyActionTimer = 0.35;
          dummyBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          if (this.p2) this.p2.setBlocking(mode === 'block');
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
    toggleBtn('tp-inf-storm', () => this.trainingInfStorm, (v) => (this.trainingInfStorm = v));
    toggleBtn('tp-zero-cd', () => this.trainingZeroCd, (v) => (this.trainingZeroCd = v));
    toggleBtn('tp-auto-hp', () => this.trainingAutoHp, (v) => (this.trainingAutoHp = v));

    document.getElementById('tp-reset-btn')?.addEventListener(
      'click',
      () => {
        this.resetTrainingPositions();
      },
      { signal }
    );
  }

  private resetTrainingPositions() {
    if (this.matchMode !== 'training' || !this.p1 || !this.p2) return;
    this.vfx.clear();
    this.p1.resetForTraining(new THREE.Vector3(-8, 0, 8), this.p2);
    this.p2.resetForTraining(new THREE.Vector3(8, 0, -8), this.p1);
    if (this.trainingInfStorm && !this.p1.awakened) this.p1.stormGauge = 100;
    this.p2.setBlocking(this.dummyMode === 'block');
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;
    this.p1HpTrail = this.p1.maxHp;
    this.p2HpTrail = this.p2.maxHp;
    this.showToast('POSIÇÕES RESETADAS', '#38bdf8');
    sound.select();
  }

  private sendGuestInputNow(blockingOverride?: boolean, action?: GuestAction) {
    if (this.matchMode !== 'online_guest' || !this.net) return;
    const mv = this.getMoveVector();
    const blocking = blockingOverride ?? this.keys.has(this.keybinds.block);
    this.net.send({
      type: 'guest_input',
      moveX: mv.x,
      moveZ: mv.z,
      blocking,
      action,
    });
  }

  private sendGuestAction(action: GuestAction) {
    this.sendGuestInputNow(undefined, action);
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
      (this.matchMode === 'online_host' || this.matchMode === 'online_guest');
  }

  public handleConnectionLost() {
    if (!this.isOnlineMatchActive()) return;
    this.onlineDisconnectPaused = true;
    this.keys.clear();
    this.p1?.setBlocking(false);
    this.p2?.setBlocking(false);
    this.remoteMoveVec.set(0, 0, 0);
    this.remoteBlocking = false;
    this.reconnectOverlay?.classList.remove('hidden');
    this.updateReconnectOverlay();
  }

  public handleNetworkReconnect() {
    if (this.matchMode !== 'online_host' || !this.onlineDisconnectPaused || !this.net) return;
    this.net.send({ type: 'reconnect_sync', ...this.createStateSyncPayload() });
  }

  public handleConnectionExpired() {
    if (!this.isOnlineMatchActive() || !this.p1 || !this.p2) return;
    this.onlineDisconnectPaused = false;
    this.reconnectOverlay?.classList.add('hidden');
    this.matchEnded = true;
    const winnerSlot: 0 | 1 =
      this.matchMode === 'online_guest' && this.net?.remotePeerUnavailable ? 1 : 0;
    const winner = winnerSlot === 0 ? this.p1 : this.p2;
    const subtitle = 'Vitória por W.O. (adversário desconectou)';
    this.net?.send({ type: 'event_ko', winner: winner.config.name, subtitle, winnerSlot });
    sound.ko();
    this.onMatchEndCallback(winner.config.name, subtitle, winnerSlot);
  }

  private updateReconnectOverlay() {
    if (!this.reconnectOverlay) return;
    const seconds = this.net?.reconnectRemainingSeconds ?? 15;
    this.reconnectOverlay.textContent =
      `CONEXÃO PERDIDA — TENTANDO RECONECTAR (${seconds}s)`;
  }

  private getDefaultAssistId(fighterId: FighterId, preferredId?: FighterId): FighterId {
    if (preferredId && preferredId !== fighterId) return preferredId;
    const fighterIndex = FIGHTER_LIST.findIndex((fighter) => fighter.id === fighterId);
    return FIGHTER_LIST[(fighterIndex + 1) % FIGHTER_LIST.length].id;
  }

  private updateAssistPortrait(element: HTMLElement | null, fighterId: FighterId, cooldown: number) {
    if (!element) return;
    const progress = Math.round(((ASSIST_COOLDOWN - cooldown) / ASSIST_COOLDOWN) * 100);
    element.style.setProperty('--assist-charge', `${THREE.MathUtils.clamp(progress, 0, 100)}%`);
    element.classList.toggle('on-cooldown', cooldown > 0);
    element.classList.toggle('ready', cooldown <= 0);
    const img = element.querySelector('img');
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
    element.title = `Assistência: ${fighterConfig.name}${cooldown > 0 ? ` • ${cooldown.toFixed(1)}s` : ' • pronta'}`;
  }

  private summonAssist(side: 0 | 1): boolean {
    const owner = side === 0 ? this.p1 : this.p2;
    const target = side === 0 ? this.p2 : this.p1;
    const assist = this.assistFighters[side];
    if (!owner || !target || !assist || this.roundTransitionTimer > 0) return false;
    if (this.assistCooldowns[side] > 0 || this.assistActiveTimers[side] > 0) return false;
    if (
      owner.state === 'hitstun' ||
      owner.state === 'knockdown' ||
      owner.state === 'getup' ||
      owner.state === 'ultimate' ||
      target.invulnTimer > 0
    ) {
      return false;
    }

    const toTarget = target.position.clone().sub(owner.position).setY(0);
    const distance = toTarget.length();
    if (distance < 0.01 || distance > ASSIST_MAX_DISTANCE) return false;
    toTarget.divideScalar(distance);

    assist.position.copy(target.position).addScaledVector(toTarget, -3.2);
    assist.position.y = target.position.y;
    assist.velocity.set(0, 0, 0);
    assist.onGround = target.onGround;
    assist.state = 'idle';
    assist.stateTimer = 0;
    assist.attackElapsed = 0;
    assist.comboStep = 0;
    assist.faceTarget(target);
    assist.rig.root.visible = true;
    assist.attackM1(target, this.vfx, this.combatCallbacks, 'neutral');

    this.assistActiveTimers[side] = ASSIST_ACTIVE_DURATION;
    this.assistCooldowns[side] = ASSIST_COOLDOWN;
    this.vfx.spawnAfterimage(assist.position, assist.yaw, assist.config.accentHex);
    this.vfx.spawnShockwave(assist.position, assist.config.accentHex, 3.2, 0.24);
    if (side === 0) {
      this.showToast(`ASSISTÊNCIA: ${assist.config.name}`, assist.config.primaryColor);
    }
    return true;
  }

  private updateAssists(dt: number) {
    for (const side of [0, 1] as const) {
      this.assistCooldowns[side] = Math.max(0, this.assistCooldowns[side] - dt);
      const assist = this.assistFighters[side];
      const target = side === 0 ? this.p2 : this.p1;
      if (!assist || !target || this.assistActiveTimers[side] <= 0) continue;

      this.assistActiveTimers[side] = Math.max(0, this.assistActiveTimers[side] - dt);
      if (this.assistActiveTimers[side] <= 0 || target.hp <= 0) {
        assist.rig.root.visible = false;
        assist.state = 'idle';
        assist.velocity.set(0, 0, 0);
        continue;
      }
      assist.update(dt, this.vfx, this.combatCallbacks, target);
    }
  }

  private dismissAssists() {
    for (const side of [0, 1] as const) {
      const assist = this.assistFighters[side];
      this.assistActiveTimers[side] = 0;
      if (!assist) continue;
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
      this.remoteMoveVec.set(msg.moveX, 0, msg.moveZ);
      this.remoteBlocking = this.roundTransitionTimer > 0 ? false : msg.blocking;
      if (msg.action && !this.matchEnded) {
        const cb = this.combatCallbacks;
        const a = msg.action;
        if (a.kind === 'jump') this.p2.jump();
        else if (a.kind === 'dash') this.p2.dash(this._v1.set(a.dirX, 0, a.dirZ), this.p1, this.vfx, cb, a.lateral);
        else if (this.roundTransitionTimer <= 0) {
          if (a.kind === 'attack') this.p2.attackM1(this.p1, this.vfx, cb, a.route);
          else if (a.kind === 'skill') this.p2.useSkill(a.slot, this.p1, this.vfx, cb);
          else if (a.kind === 'assist') this.summonAssist(1);
          else if (a.kind === 'awaken') this.p2.activateAwakening(this.vfx, cb);
          else if (a.kind === 'ultimate') this.p2.activateUltimate(this.p1, this.vfx, cb);
        }
      }
      return;
    }

    if (this.matchMode === 'online_guest') {
      if (msg.type === 'state_sync' || msg.type === 'reconnect_sync') {
        if (msg.seq <= this.lastSyncSeq) return; // Drop stale out-of-order packets
        this.lastSyncSeq = msg.seq;
        this.matchTime = msg.matchTime;
        if (msg.roundNumber !== undefined) this.roundNumber = msg.roundNumber;
        if (msg.p1Rounds !== undefined) this.p1Rounds = msg.p1Rounds;
        if (msg.p2Rounds !== undefined) this.p2Rounds = msg.p2Rounds;
        this.roundTransitionTimer = msg.roundTransitionTimer ?? (msg.roundTransition ? 0.5 : 0);
        this.updateRoundHud();
        this.applySnapshot(this.p1, msg.p1, true);
        this.applySnapshot(this.p2, msg.p2, false);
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
        if (msg.p1AssistCooldown !== undefined) this.assistCooldowns[0] = msg.p1AssistCooldown;
        if (msg.p2AssistCooldown !== undefined) this.assistCooldowns[1] = msg.p2AssistCooldown;
        if (msg.p2ComboCount !== undefined && msg.p2ComboCount >= 2) {
          this.comboCount = msg.p2ComboCount;
          this.comboDamage = msg.p2ComboDamage ?? 0;
          this.comboTimer = 2.0;
        }
        this.syncGuestProjectiles(msg.projectiles ?? []);
        if (msg.type === 'reconnect_sync' && this.onlineDisconnectPaused) {
          this.onlineDisconnectPaused = false;
          this.net?.confirmReconnect();
          this.reconnectOverlay?.classList.add('hidden');
          this.net?.send({ type: 'reconnect_ack' });
          this.showToast('CONEXÃO RESTABELECIDA!', '#4ade80');
        }
      } else if (msg.type === 'event_feel') {
        if (msg.shake) this.shakeIntensity = Math.max(this.shakeIntensity, msg.shake);
        if (msg.hitstop) this.hitstopTimer = Math.max(this.hitstopTimer, msg.hitstop);
        if (msg.fovKick) this.fovKick = Math.max(this.fovKick, msg.fovKick);
        if (msg.impactFrame) {
          this.impactFrameTimer = Math.max(this.impactFrameTimer, msg.impactFrame);
          this.hud.impactFrame?.classList.remove('hidden');
        }
        if (msg.finisherSlot !== undefined) {
          this.finisherZoomTimer = 0.42;
          this.finisherZoomFocus = msg.finisherSlot === 0 ? this.p1 : this.p2;
        }
      } else if (msg.type === 'event_cinematic') {
        const f = msg.slot === 0 ? this.p1 : this.p2;
        this.triggerCinematic(f, msg.mode);
        if (msg.mode === 'awakening') sound.awaken();
        else sound.ultimateStart(f.config.id);
      } else if (msg.type === 'event_toast') {
        this.showToast(msg.text, msg.color);
      } else if (msg.type === 'event_round') {
        this.showToast(msg.text, msg.color);
        if (msg.soundKind === 'ko') sound.ko();
        else if (msg.soundKind === 'fight') sound.awaken();
        else if (msg.soundKind === 'tick') sound.select();
      } else if (msg.type === 'event_fx') {
        const pos = new THREE.Vector3(msg.x, msg.y, msg.z);
        if (msg.fx === 'shockwave') this.vfx.spawnShockwave(pos, msg.color ?? 0x38bdf8, msg.scale ?? 6, 0.4);
        else if (msg.fx === 'sparks') this.vfx.spawnHitSparks(pos, msg.color ?? 0x38bdf8, msg.scale ?? 12);
        else if (msg.fx === 'slash') this.vfx.spawnSlashArc(pos, msg.yaw ?? 0, msg.color ?? 0x38bdf8, msg.scale ?? 2.4);
        else if (msg.fx === 'quake') {
          this.vfx.spawnQuakeCrack(pos, msg.scale ?? 4.5);
          sound.quake();
        } else if (msg.fx === 'afterimage') this.vfx.spawnAfterimage(pos, msg.yaw ?? 0, msg.color ?? 0x38bdf8);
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
          this.vfx.spawnBlackFlashRays(pos);
          sound.blackFlash();
        } else if (msg.fx === 'laser') this.vfx.spawnPurpleErasureTrail(pos, new THREE.Vector3(msg.tx ?? 0, msg.ty ?? 0, msg.tz ?? 1), msg.scale ?? 55);
        else if (msg.fx === 'purple') {
          this.vfx.spawnHollowPurpleExplosion(pos);
          sound.ultimateImpact('gojo');
        } else if (msg.fx === 'wallsplat') {
          this.vfx.spawnWallSplat(pos, msg.yaw ?? 0, msg.color ?? 0xf97316);
          sound.wallSplat();
        }
      } else if (msg.type === 'event_ko') {
        this.matchEnded = true;
        sound.ko();
        this.onMatchEndCallback(msg.winner, msg.subtitle, msg.winnerSlot ?? 0);
      }
    }
  }

  private captureSnapshot(f: Fighter): FighterSnapshot {
    return {
      x: f.position.x,
      y: f.position.y,
      z: f.position.z,
      vx: f.velocity.x,
      vy: f.velocity.y,
      vz: f.velocity.z,
      yaw: f.yaw,
      hp: f.hp,
      guard: f.guard,
      stormGauge: f.stormGauge,
      state: f.state,
      awakened: f.awakened,
      awakeningTimer: f.awakeningTimer,
      isBlocking: f.isBlocking,
      parryWindow: f.isParryWindowActive(),
      comboStep: f.comboStep,
      comboRoute: f.comboRoute,
      attackElapsed: f.attackElapsed,
      attackStartup: f.attackStartup,
      attackDuration: f.attackDuration,
      activeSkillId: f.activeSkillId,
      skillElapsed: f.skillElapsed,
      skillStartup: f.skillStartup,
      onGround: f.onGround,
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
      p1AssistCooldown: this.assistCooldowns[0],
      p2AssistCooldown: this.assistCooldowns[1],
      p2ComboCount: this.p2ComboCount,
      p2ComboDamage: this.p2ComboDamage,
      projectiles: this.vfx.projectiles.map((p) => ({
        x: p.position.x,
        y: p.position.y,
        z: p.position.z,
        vx: p.velocity.x,
        vy: p.velocity.y,
        vz: p.velocity.z,
        radius: p.radius,
        color: p.color,
      })),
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
        if (!st.active || m.position.distanceToSquared(this._v1) > 64) {
          m.position.copy(this._v1);
        }
        st.pos.copy(this._v1);
        st.vel.set(p.vx, p.vy, p.vz);
        st.active = true;
        m.visible = true;
        m.scale.setScalar(Math.max(0.5, p.radius));
        (m.material as THREE.MeshBasicMaterial).color.setHex(p.color);
      } else {
        st.active = false;
        m.visible = false;
      }
    }
  }

  private applySnapshot(f: Fighter, s: FighterSnapshot, isP1: boolean, isAssist = false) {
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
    const prevComboStep = f.comboStep;
    const prevSkillId = f.activeSkillId;
    f.velocity.set(s.vx, s.vy, s.vz);
    f.hp = s.hp;
    f.guard = s.guard;
    f.stormGauge = s.stormGauge;
    f.state = s.state;
    f.onGround = s.onGround;
    f.guestBisentoSpinning = s.bisentoSpinning;
    if (f.awakened !== s.awakened) {
      f.awakened = s.awakened;
      f.rig.setAwakened(s.awakened);
    }
    f.awakeningTimer = s.awakeningTimer;
    f.isBlocking = s.isBlocking;
    f.wantBlock = s.isBlocking;
    f.guestParryWindow = s.parryWindow ?? false;
    f.comboStep = s.comboStep;
    f.comboRoute = s.comboRoute;
    f.attackStartup = s.attackStartup;
    f.attackDuration = s.attackDuration || 0.36;
    f.activeSkillId = s.activeSkillId || '';
    f.skillStartup = s.skillStartup || 0.3;
    // Avoid micro-stutter: only snap attackElapsed / skillElapsed when entering a new action or drift > 80ms
    if (prevState !== 'attack' || prevComboStep !== s.comboStep || Math.abs(f.attackElapsed - s.attackElapsed) > 0.08) {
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

    window.addEventListener(
      'resize',
      () => {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.postFx.resize(window.innerWidth, window.innerHeight);
      },
      { signal }
    );

    window.addEventListener(
      'keydown',
      (e) => {
        const code = e.code;
        if (this.onlineDisconnectPaused) {
          this.keys.clear();
          return;
        }
        this.keys.add(code);
        if (!this.running || this.matchEnded || !this.p1 || !this.p2) return;

        if (code === 'Escape') {
          this.stopMatch();
          this.onBackToMenuCallback();
          return;
        }

        const isBoundAction = Object.values(this.keybinds).includes(code);
        if (!isBoundAction && code === 'KeyT' && this.matchMode === 'training') {
          this.trainingPanelVisible = !this.trainingPanelVisible;
          this.hud.trainingPanel?.classList.toggle('hidden', !this.trainingPanelVisible);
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
    if (!this.running || this.matchEnded || this.onlineDisconnectPaused || !this.p1 || !this.p2) return;
    const kb = this.keybinds;

    if (code === kb.lockon) {
      this.lockedOn = !this.lockedOn;
      if (this.hud.lockonIndicator) this.hud.lockonIndicator.textContent = `LOCK-ON: ${this.lockedOn ? 'ON' : 'OFF'}`;
    } else if (code === kb.jump) {
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'jump' });
      else this.p1.jump();
    } else if (code === kb.dash) {
      const lateral = (this.keys.has(kb.moveRight) ? 1 : 0) - (this.keys.has(kb.moveLeft) ? 1 : 0);
      const forwardHeld = this.keys.has(kb.moveUp);
      const mv = this.getMoveVector();
      if (this.matchMode === 'online_guest') {
        this.sendGuestAction({ kind: 'dash', dirX: mv.x, dirZ: mv.z, lateral: forwardHeld ? 0 : lateral });
      } else {
        this.p1.dash(mv, this.p2, this.vfx, this.combatCallbacks, forwardHeld ? 0 : lateral);
      }
    } else if (this.roundTransitionTimer > 0) {
      return;
    } else if (code === kb.attack) {
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'attack', route: this.getComboRoute() });
      else this.p1.attackM1(this.p2, this.vfx, this.combatCallbacks, this.getComboRoute());
    } else if (code === kb.block) {
      this.keys.add(kb.block);
      if (this.matchMode === 'online_guest') this.sendGuestInputNow(true);
      else this.p1.setBlocking(true);
    } else if (code === kb.skill1) {
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'skill', slot: 0 });
      else this.p1.useSkill(0, this.p2, this.vfx, this.combatCallbacks);
    } else if (code === kb.skill2) {
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'skill', slot: 1 });
      else this.p1.useSkill(1, this.p2, this.vfx, this.combatCallbacks);
    } else if (code === kb.skill3) {
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'skill', slot: 2 });
      else this.p1.useSkill(2, this.p2, this.vfx, this.combatCallbacks);
    } else if (code === kb.skill4) {
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'skill', slot: 3 });
      else this.p1.useSkill(3, this.p2, this.vfx, this.combatCallbacks);
    } else if (code === kb.awaken) {
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'awaken' });
      else this.p1.activateAwakening(this.vfx, this.combatCallbacks);
    } else if (code === kb.ultimate) {
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'ultimate' });
      else this.p1.activateUltimate(this.p2, this.vfx, this.combatCallbacks);
    } else if (code === kb.assist) {
      if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'assist' });
      else this.summonAssist(0);
    }
  }

  private handleActionUp(code: string) {
    this.keys.delete(code);
    if (code === this.keybinds.block && this.p1) {
      if (this.matchMode === 'online_guest') this.sendGuestInputNow(false);
      else this.p1.setBlocking(false);
    }
  }

  private createCombatCallbacks(): CombatCallbacks {
    const emitFeel = (feel: { shake?: number; hitstop?: number; impactFrame?: number; fovKick?: number; finisherSlot?: 0 | 1 }) => {
      if (this.matchMode === 'online_host' && this.net) {
        this.net.send({ type: 'event_feel', ...feel });
      }
    };
    return {
      onHit: (attacker, defender, damage, isHeavy, blocked, parried) => {
        if (this.activeTowerRules && !parried && !blocked && damage > 0) {
  if (isHeavy && this.activeTowerRules.heavyDamageMult && this.activeTowerRules.heavyDamageMult > 1) {
    const bonus = Math.round(damage * (this.activeTowerRules.heavyDamageMult - 1));
    defender.hp = Math.max(0, defender.hp - bonus);
  }
}
        if (attacker.slotIndex === 0 && !parried && damage > 0) {
          this.comboCount++;
          this.comboDamage += damage;
          this.comboTimer = 2.6;
          if (this.comboDamage > this.trainingMaxComboDmg) {
            this.trainingMaxComboDmg = this.comboDamage;
          }
        } else if (attacker.slotIndex === 1 && !parried && damage > 0) {
          this.p2ComboCount++;
          this.p2ComboDamage += damage;
          this.p2ComboTimer = 2.6;
        }
        if (this.matchMode === 'training' && attacker.slotIndex === 0) {
          const tag = parried ? 'PARRY' : blocked ? 'BLOCK' : isHeavy ? 'HEAVY' : 'HIT';
          this.trainingLastHitText = `${damage} DMG (${tag})`;
          const fd = attacker.config.frameData;
          const stF = Math.round((isHeavy ? fd.heavyStartup : fd.lightStartup) * 60);
          const totF = Math.round((isHeavy ? fd.heavyTotal : fd.lightTotal) * 60);
          this.trainingFrameDataText = `${stF}f / ${totF}f`;
        }
        if (defender.hp <= 0 && !this.matchEnded && this.roundTransitionTimer <= 0) {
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
      onCinematic: (fighter, mode) => {
        this.triggerCinematic(fighter, mode);
        if (this.matchMode === 'online_host' && this.net) {
          this.net.send({ type: 'event_cinematic', slot: fighter.slotIndex as 0 | 1, mode });
        }
      },
      onFinisherZoom: (attacker, _defender) => {
        this.finisherZoomTimer = 0.42;
        this.finisherZoomFocus = attacker;
        this.fovKick = Math.max(this.fovKick, 12);
        emitFeel({ fovKick: 12, finisherSlot: attacker.slotIndex as 0 | 1 });
      },
      onImpactFrame: (duration = 0.07) => {
        this.impactFrameTimer = Math.max(this.impactFrameTimer, duration);
        this.hud.impactFrame?.classList.remove('hidden');
        emitFeel({ impactFrame: duration });
      },
      onFovKick: (amount) => {
        this.fovKick = Math.max(this.fovKick, amount);
        emitFeel({ fovKick: amount });
      },
      onShake: (amount) => {
        this.shakeIntensity = Math.max(this.shakeIntensity, amount);
        emitFeel({ shake: amount });
      },
      onHitstop: (duration) => {
        this.hitstopTimer = Math.max(this.hitstopTimer, duration);
        emitFeel({ hitstop: duration });
      },
      onToast: (text, color = '#38bdf8') => {
        this.showToast(text, color);
        if (this.matchMode === 'online_host' && this.net) {
          this.net.send({ type: 'event_toast', text, color });
        }
      },
    };
  }

  private triggerCinematic(fighter: Fighter, mode: 'awakening' | 'ultimate') {
    this.cinematicDuration = mode === 'ultimate' ? 1.55 : 1.15;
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
      title.textContent = mode === 'ultimate' ? fighter.activeUltimate.name : fighter.config.awakening.name;
      quote.textContent = mode === 'ultimate' ? fighter.activeUltimate.quote : fighter.config.awakening.quote;
    }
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
    this.showcaseGroup.visible = false;
    this.clearFighters();
    this.vfx.clear();

    const c1 = FIGHTER_CONFIGS[config.p1];
    const c2 = FIGHTER_CONFIGS[config.p2];

    this.p1 = new Fighter(0, c1, this.scene, new THREE.Vector3(-8, 0, 8), config.p1Skin ?? 'default', config.p1Loadout);
    this.p2 = new Fighter(1, c2, this.scene, new THREE.Vector3(8, 0, -8), config.p2Skin ?? 'default', config.p2Loadout);
    this.assistIds = [
      this.getDefaultAssistId(config.p1, config.p1AssistId),
      this.getDefaultAssistId(config.p2, config.p2AssistId),
    ];
    this.assistFighters = [
      new Fighter(0, FIGHTER_CONFIGS[this.assistIds[0]], this.scene, new THREE.Vector3(-10, 0, 8)),
      new Fighter(1, FIGHTER_CONFIGS[this.assistIds[1]], this.scene, new THREE.Vector3(10, 0, -8)),
    ];
    this.assistFighters[0]!.rig.root.visible = false;
    this.assistFighters[1]!.rig.root.visible = false;
    this.assistActiveTimers = [0, 0];
    this.assistCooldowns = [0, 0];
    this.difficulty = config.difficulty;
    this.aiAssistSeenHit = false;
    this.p1.faceTarget(this.p2);
    this.p2.faceTarget(this.p1);
    this.guestP1TargetPos.copy(this.p1.position);
    this.guestP2TargetPos.copy(this.p2.position);
    this.guestP1TargetYaw = this.p1.yaw;
    this.guestP2TargetYaw = this.p2.yaw;
    this.guestProjMeshes.forEach((m) => (m.visible = false));
    this.guestProjStates.forEach((s) => (s.active = false));

    this.matchMode = config.mode ?? 'ai';
    this.ai = this.matchMode === 'ai' ? new FighterAI(config.difficulty) : null;
    this.onlineDisconnectPaused = false;
    this.reconnectOverlay?.classList.add('hidden');
    this.remoteMoveVec.set(0, 0, 0);
    this.remoteBlocking = false;
    this.netSyncAccum = 0;
    this.pingAccum = 0;
    this.netSeq = 0;
    this.lastSyncSeq = -1;
    this.matchTime = 99;
    this.roundNumber = 1;
    this.p1Rounds = 0;
    this.p2Rounds = 0;
    this.roundTransitionTimer = 0;
    this.lastCountdownStage = '';
    this.updateRoundHud();
    this.matchEnded = false;
    this.running = true;
    this.lockedOn = true;
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;
    this.p2ComboCount = 0;
    this.p2ComboDamage = 0;
    this.p2ComboTimer = 0;
    this.trainingMaxComboDmg = 0;
    this.trainingLastHitText = '—';
    this.trainingFrameDataText = '—';
    this.dummyActionTimer = 0.5;
    this.dummyWasInHitstun = false;
    this.p1HpTrail = c1.maxHp;
    this.p2HpTrail = c2.maxHp;
    this.p1LastBarCount = -1;
    this.p2LastBarCount = -1;
    this.cinematicTimer = 0;
    this.camSmoothedAirY = 0;
    this.camLookTarget.set(0, 2, 0);

    // Reset HUD dirty-check cache
    this.lastTimerText = '';
    this.lastSpeedlinesVisible = false;
    this.lastSkillNames.fill('');
    this.lastSkillCdTexts.fill('__dirty__');
    this.lastUltSlotName = '';
    this.lastPingText = '';
    this.lastP1StormText = '';
    this.lastP2StormText = '';
    this.lastTpLastHit = '';
    this.lastTpFrameData = '';
    this.lastTpMaxCombo = '';
    this.lastTpDummyState = '';
    this.activeTowerRules = config.towerRules ?? null;

    if (this.activeTowerRules) {
      if (this.activeTowerRules.opponentHpMult && this.activeTowerRules.opponentHpMult !== 1) {
        this.p2.maxHp = Math.round(c2.maxHp * this.activeTowerRules.opponentHpMult);
        this.p2.hp = this.p2.maxHp;
        this.p2HpTrail = this.p2.maxHp;
      }
      if (this.activeTowerRules.opponentDamageMult && this.activeTowerRules.opponentDamageMult !== 1) {
        this.p2.externalDamageMult = this.activeTowerRules.opponentDamageMult;
      }
      if (this.activeTowerRules.opponentStartsAwakened) {
        this.p2.stormGauge = 100;
        this.p2.activateAwakening(this.vfx, this.combatCallbacks);
      }
      this.showToast(
        `ANDAR ${this.activeTowerRules.stageNumber}/${this.activeTowerRules.totalStages} • ${this.activeTowerRules.modifierLabel}`,
        '#facc15'
      );
    }
    // Populate HUD labels & toggle Training / Ping overlays
    this.setupHudStatic(c1, c2, this.assistIds[0], this.assistIds[1]);
    if (this.hud.lockonIndicator) this.hud.lockonIndicator.textContent = 'LOCK-ON: ON';
    const isOnline = this.matchMode === 'online_host' || this.matchMode === 'online_guest';
    this.hud.netPingPill?.classList.toggle('hidden', !isOnline);
    this.hud.trainingPanel?.classList.toggle('hidden', this.matchMode !== 'training' || !this.trainingPanelVisible);
    if (this.matchMode === 'training') {
      this.p2.setBlocking(this.dummyMode === 'block');
    }
    this.hud.cinematicBanner?.classList.add('hidden');
    this.hud.comboDisplay?.classList.add('hidden');
  }

  public stopMatch() {
    this.running = false;
    this.onlineDisconnectPaused = false;
    this.reconnectOverlay?.classList.add('hidden');
    this.activeTowerRules = null;
    this.clearFighters();
    this.vfx.clear();
    this.showcaseGroup.visible = true;
    this.hud.cinematicBanner?.classList.add('hidden');
    this.hud.trainingPanel?.classList.add('hidden');
    this.hud.netPingPill?.classList.add('hidden');
  }

  private clearFighters() {
    if (this.p1) {
      this.scene.remove(this.p1.rig.root);
      disposeObject3D(this.p1.rig.root);
      this.p1 = null;
    }
    if (this.p2) {
      this.scene.remove(this.p2.rig.root);
      disposeObject3D(this.p2.rig.root);
      this.p2 = null;
    }
    for (const assist of this.assistFighters) {
      if (!assist) continue;
      this.scene.remove(assist.rig.root);
      disposeObject3D(assist.rig.root);
    }
    this.assistFighters = [null, null];
    this.assistActiveTimers = [0, 0];
    this.assistCooldowns = [0, 0];
  }

  private activeTowerRules: ActiveTowerStageRules | null = null;

  private setupHudStatic(
    c1: (typeof FIGHTER_CONFIGS)['gojo'],
    c2: (typeof FIGHTER_CONFIGS)['gojo'],
    p1AssistId: FighterId,
    p2AssistId: FighterId
  ) {
    if (this.hud.p1Name) this.hud.p1Name.textContent = c1.name;
    if (this.hud.p1Title) this.hud.p1Title.textContent = c1.title;
    if (this.hud.p2Name) this.hud.p2Name.textContent = c2.name;
    if (this.hud.p2Title) this.hud.p2Title.textContent = c2.title;

    const applyPortrait = (el: HTMLElement | null, config: typeof c1) => {
      if (!el) return;
      el.style.background = `linear-gradient(135deg, ${config.primaryColor}, ${config.secondaryColor})`;
      el.replaceChildren();
      const img = document.createElement('img');
      img.src = getPortraitUrl(config.id);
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

    applyPortrait(this.hud.p1Portrait, c1);
    applyPortrait(this.hud.p2Portrait, c2);
    this.updateAssistPortrait(this.hud.p1AssistPortrait, p1AssistId, this.assistCooldowns[0]);
    this.updateAssistPortrait(this.hud.p2AssistPortrait, p2AssistId, this.assistCooldowns[1]);

    c1.skills.forEach((s, i) => {
      const el = this.hud.skillNames[i];
      if (el) el.textContent = s.name;
      this.lastSkillNames[i] = s.name;
    });
    if (this.hud.ultSlotName) this.hud.ultSlotName.textContent = c1.ultimate.shortName;
    this.lastUltSlotName = c1.ultimate.shortName;
  }

  private getComboRoute(): ComboRoute {
    if (this.keys.has(this.keybinds.moveUp)) return 'up';
    if (this.keys.has(this.keybinds.moveDown)) return 'down';
    return 'neutral';
  }

  private getMoveVector(): THREE.Vector3 {
    this.camera.getWorldDirection(this._camForward);
    this._camForward.y = 0;
    this._camForward.normalize();
    this._camRight.crossVectors(this._camForward, WORLD_UP).normalize();

    this._moveDir.set(0, 0, 0);
    if (this.keys.has(this.keybinds.moveUp)) this._moveDir.add(this._camForward);
    if (this.keys.has(this.keybinds.moveDown)) this._moveDir.sub(this._camForward);
    if (this.keys.has(this.keybinds.moveRight)) this._moveDir.add(this._camRight);
    if (this.keys.has(this.keybinds.moveLeft)) this._moveDir.sub(this._camRight);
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

  private broadcastRoundEvent(text: string, color: string, soundKind?: 'ko' | 'tick' | 'fight') {
    this.showToast(text, color);
    if (soundKind === 'ko') sound.ko();
    else if (soundKind === 'fight') sound.awaken();
    else if (soundKind === 'tick') sound.select();

    if (this.matchMode === 'online_host' && this.net) {
      this.net.send({ type: 'event_round', text, color, soundKind });
    }
  }

  private handleRoundEnd(winner: Fighter, loser: Fighter, subtitle: string) {
    this.dismissAssists();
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
    this.lastCountdownStage = 'ko';
    this.hitstopTimer = 0.14;
    this.shakeIntensity = 0.75;
    this.cinematicTimer = 0;
    this.hud.cinematicBanner?.classList.add('hidden');
    this.vfx.clear();

    winner.prepareForRoundTransition(false);
    loser.prepareForRoundTransition(true);
    this.p1HpTrail = this.p1!.maxHp;
    this.p2HpTrail = this.p2!.maxHp;
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;
    this.p2ComboCount = 0;
    this.p2ComboDamage = 0;
    this.p2ComboTimer = 0;
    this.hud.comboDisplay?.classList.add('hidden');

    this.broadcastRoundEvent(
      `ROUND ${this.roundNumber} K.O.! (${this.p1Rounds} - ${this.p2Rounds})`,
      winner.config.primaryColor,
      'ko'
    );
  }

  private updateRoundTransition(dt: number) {
    if (this.roundTransitionTimer <= 0 || !this.p1 || !this.p2) return;

    this.roundTransitionTimer -= dt;
    this.p1.invulnTimer = 0.25;
    this.p2.invulnTimer = 0.25;

    const t = this.roundTransitionTimer;
    if (t <= 0) {
      this.roundTransitionTimer = 0;
      this.lastCountdownStage = '';
      this.roundNumber++;
      this.matchTime = 99;
      this.updateRoundHud();
      this.broadcastRoundEvent(`ROUND ${this.roundNumber} — LUTEM!`, '#4ade80', 'fight');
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
    this.matchEnded = true;
    sound.ko();
    this.hitstopTimer = 0.25;
    this.shakeIntensity = 1.0;
    const winnerSlot: 0 | 1 = winner === this.p1 ? 0 : 1;
    const label =
      this.matchMode === 'ai'
        ? winner === this.p1
          ? `${winner.config.name} (VOCÊ) VENCE!`
          : `${winner.config.name} (IA) VENCE!`
        : winner === this.p1
          ? `${winner.config.name} (P1 HOST) VENCE!`
          : `${winner.config.name} (P2) VENCE!`;
    if (this.matchMode === 'online_host' && this.net) {
      this.net.send({ type: 'event_ko', winner: label, subtitle, winnerSlot });
    }
    setTimeout(() => {
      this.onMatchEndCallback(label, subtitle, winnerSlot);
    }, 900);
  }

  private resolveProjectiles(dt: number) {
    if (!this.p1 || !this.p2) return;
    const cb = this.combatCallbacks;

    for (let i = this.vfx.projectiles.length - 1; i >= 0; i--) {
      const p = this.vfx.projectiles[i];
      if (!p) continue;
      const attacker = p.ownerId === 0 ? this.p1 : this.p2;
      const target = p.ownerId === 0 ? this.p2 : this.p1;

      // === GOJO BLUE: Mid-air remote control for first 1.5s, then locks stationary for 4s! ===
      if (p.tag === 'gojo_blue') {
        if (p.controlTime !== undefined && p.age < p.controlTime) {
          const steerSpeed = 19;
          if (p.ownerId === 0) {
            const steer = this.getMoveVector();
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
          sphereHitboxIntersectsFighter(p.position, p.radius + 8.5, target.position, target.config.scale) &&
          dist > 1.3
        ) {
          this._v3.subVectors(p.position, this._v2).normalize();
          target.position.addScaledVector(this._v3, p.pullStrength * dt);
          target.clampToArena();
        }
        if (
          sphereHitboxIntersectsFighter(p.position, p.radius, target.position, target.config.scale) &&
          (!p.tickCooldown || p.tickCooldown <= 0)
        ) {
          p.tickCooldown = 0.55;
          this._v3.subVectors(p.position, this._v2).normalize().multiplyScalar(4);
          target.receiveHit(attacker, p.damage, this._v3, false, this.vfx, cb);
          this.vfx.spawnShockwave(p.position, 0x38bdf8, 4.2, 0.25);
        }
        continue;
      }

      // === GOJO RED + BLUE FUSION -> UNLIMITED HOLLOW PURPLE NUKE! ===
      if (p.tag === 'gojo_red') {
        const blueIdx = this.vfx.projectiles.findIndex(
          (other) => other.ownerId === p.ownerId && other.tag === 'gojo_blue'
        );
        if (blueIdx !== -1) {
          const blueOrb = this.vfx.projectiles[blueIdx];
          if (p.position.distanceTo(blueOrb.position) <= 3.8) {
            const fusionPos = blueOrb.position.clone().lerp(p.position, 0.5);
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
            this.vfx.spawnHollowPurpleExplosion(fusionPos);
            sound.ultimate();
            sound.quake();
            cb.onImpactFrame(0.08);
            cb.onFovKick(16);
            cb.onShake(1.3);
            cb.onHitstop(0.12);
            cb.onToast('VAZIO ROXO ILIMITADO! (FUSÃO)', '#a855f7');

            this._v2.set(target.position.x, target.position.y + 1.5, target.position.z);
            if (sphereHitboxIntersectsFighter(fusionPos, 14.5, target.position, target.config.scale)) {
              const dmg = Math.round(185 * attacker.damageMult);
              this._v3.subVectors(this._v2, fusionPos).normalize();
              this._v3.y = 0.55;
              target.receiveHit(attacker, dmg, this._v3.multiplyScalar(34), true, this.vfx, cb);
            }
            continue;
          }
        }
      }

      this._v2.set(target.position.x, target.position.y + 1.5, target.position.z);
      const dist = p.position.distanceTo(this._v2);

      if (
        p.pullStrength > 0 &&
        target.invulnTimer <= 0 &&
        sphereHitboxIntersectsFighter(p.position, p.radius + 7.5, target.position, target.config.scale) &&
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
          target.config.scale
        ) &&
        (!p.hitOnce || !p.piercing)
      ) {
        this._v3.copy(p.velocity).normalize();
        this._v3.y = 0.28;
        target.receiveHit(attacker, p.damage, this._v3.multiplyScalar(p.knockback), p.damage >= 90, this.vfx, cb);
        this.vfx.spawnShockwave(p.position, p.color, p.radius * 3.2, 0.35);

        if (p.piercing) {
          p.hitOnce = true;
        } else {
          this.vfx.removeProjectile(i);
        }
      }
    }
  }

  /** Prevents camera from clipping behind outer temple pillars or underground (y >= 1.65, r <= ARENA_RADIUS - 1.4). */
  private clampCameraToArena(pos: THREE.Vector3): number {
    if (pos.y < 1.65) pos.y = 1.65;
    const r = Math.hypot(pos.x, pos.z);
    const maxCamR = ARENA_RADIUS - 1.4;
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
    if (!this.running || !this.p1 || !this.p2) {
      const t = performance.now() * 0.001;
      if (this.armoryFocusId) {
        const focusX = this.showcaseP2Id === this.armoryFocusId && this.showcaseP1Id !== this.armoryFocusId ? 2.15 : -2.15;
        // Desloca a câmera e o alvo 1.35m para a esquerda para o boneco aparecer centralizado no lado direito livre!
        this._desiredPos.set(focusX - 2.3, 1.95, 9.7);
        this.camera.position.lerp(this._desiredPos, 1 - Math.exp(-8 * dt));
        this.camera.lookAt(focusX - 2.3, 1.55, 3.5);
        return;
      }
      this._desiredPos.set(Math.sin(t * 0.55) * 0.42, 2.55 + Math.cos(t * 0.8) * 0.06, 12.65);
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

    // Dramatic M1 Finisher Camera Zoom (Storm 4 / Demon Slayer punchy knockback angle!)
    if (this.finisherZoomTimer > 0 && this.finisherZoomFocus) {
      const f = this.finisherZoomFocus;
      const forward = this._v1.set(Math.sin(f.yaw), 0, Math.cos(f.yaw));
      const side = this._v2.set(forward.z, 0, -forward.x);
      this._desiredPos.copy(f.position).addScaledVector(forward, 3.8).addScaledVector(side, 3.2);
      this._desiredPos.y += 2.2;
      this.clampCameraToArena(this._desiredPos);
      this.camera.position.lerp(this._desiredPos, 1 - Math.exp(-14 * dt));
      this._lookTarget.set(f.position.x + forward.x * 1.5, f.position.y + 1.8, f.position.z + forward.z * 1.5);
      this.camLookTarget.lerp(this._lookTarget, 1 - Math.exp(-18 * dt));
      this.camera.lookAt(this.camLookTarget);
      return;
    }

    // Storm 4 / Battlegrounds Over-the-shoulder Dynamic Lock-on Camera (adapts to P2 when Online Guest!)
    const myFighter = this.matchMode === 'online_guest' ? this.p2 : this.p1;
    const oppFighter = this.matchMode === 'online_guest' ? this.p1 : this.p2;
    let wallCompression = 0;

    if (this.lockedOn) {
      const meToOpp = this._v1.subVectors(oppFighter.position, myFighter.position);
      const flatDist = Math.max(3.5, Math.hypot(meToOpp.x, meToOpp.z));
      const verticalGap = Math.abs(myFighter.position.y - oppFighter.position.y);
      const dir = this._v2.set(meToOpp.x, 0, meToOpp.z);
      if (dir.lengthSq() < 0.000001) dir.set(0, 0, 1);
      else dir.normalize();

      // Smoothly track airborne elevation (faster ascent on launches, gentle descent on landings!)
      const rawAvgY = (myFighter.position.y + oppFighter.position.y) * 0.5;
      const airRate = rawAvgY > this.camSmoothedAirY ? 8.5 : 5.5;
      this.camSmoothedAirY += (rawAvgY - this.camSmoothedAirY) * (1 - Math.exp(-airRate * dt));

      const right = this._v3.set(-dir.z, 0, dir.x);
      // Pull back automatically when vertical gap is huge (e.g. sky-high launch) so airborne target stays in frame!
      const camBack = 9.4 + Math.min(5.2, flatDist * 0.15) + Math.min(4.2, verticalGap * 0.36);
      this._desiredPos
        .copy(myFighter.position)
        .addScaledVector(dir, -camBack)
        .addScaledVector(right, 2.35);
      this._desiredPos.y += 4.9 + this.camSmoothedAirY * 0.65;

      this._lookTarget.copy(myFighter.position).lerp(oppFighter.position, 0.62);
      this._lookTarget.y = 1.85 + this.camSmoothedAirY * 0.82;
    } else {
      const back = this._v1.set(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
      this._desiredPos.copy(myFighter.position).addScaledVector(back, 11);
      this._desiredPos.y += 6;
      this._lookTarget.set(myFighter.position.x, myFighter.position.y + 2, myFighter.position.z);
    }

    wallCompression = this.clampCameraToArena(this._desiredPos);
    this.camera.position.lerp(this._desiredPos, 1 - Math.exp(-9.5 * dt));
    this.clampCameraToArena(this.camera.position);

    // Apply camera shake (never allowing y below floor safe margin)
    if (this.shakeIntensity > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      this.camera.position.y = Math.max(1.55, this.camera.position.y + (Math.random() - 0.5) * this.shakeIntensity * 1.4);
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 3.5);
    }

    // Dynamic Anime FOV Kick (58 -> 74 -> 58 smooth decay + subtle widen when pressed against arena wall!)
    const targetFov = 58 + this.fovKick + wallCompression * 4.5;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-14 * dt));
      this.camera.updateProjectionMatrix();
    }
    this.fovKick = Math.max(0, this.fovKick - dt * 28);

    // Toggle radial anime speedlines during Dash, Finisher Zoom, or Ultimate!
    const localF = this.matchMode === 'online_guest' ? this.p2 : this.p1;
    const showSpeedlines =
      this.cinematicTimer > 0 ||
      this.finisherZoomTimer > 0 ||
      Boolean(localF && (localF.state === 'dash' || localF.state === 'ultimate'));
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

  private updateHud(dt: number) {
    if (!this.p1 || !this.p2) return;

    this.p1HpTrail = THREE.MathUtils.lerp(this.p1HpTrail, this.p1.hp, Math.min(1, dt * 4.5));
    this.p2HpTrail = THREE.MathUtils.lerp(this.p2HpTrail, this.p2.hp, Math.min(1, dt * 4.5));

    const setWidth = (el: HTMLElement | null, pct: number) => {
      if (el) el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    };

    this.p1LastBarCount = this.updateMultiBarHp('p1', this.p1.hp, this.p1.maxHp, this.p1HpTrail, this.p1LastBarCount);
    setWidth(this.hud.p1GuardFill, (this.p1.guard / this.p1.maxGuard) * 100);
    setWidth(this.hud.p1StormFill, this.p1.awakened ? (this.p1.awakeningTimer / this.p1.config.awakening.duration) * 100 : this.p1.stormGauge);
    const p1StormTxt = this.p1.awakened
      ? `AWAKENING ${this.p1.awakeningTimer.toFixed(1)}s`
      : this.p1.stormExhaustionTimer > 0
        ? `EXAUSTO ${this.p1.stormExhaustionTimer.toFixed(1)}s`
        : this.p1.stormGauge >= 100
          ? `PRONTO! [${formatBindLabel(this.keybinds.awaken)}] / [${formatBindLabel(this.keybinds.ultimate)}]`
          : this.p1.stormGauge >= 50
            ? `ULT [${formatBindLabel(this.keybinds.ultimate)}] • ${Math.floor(this.p1.stormGauge)}%`
            : `STORM ${Math.floor(this.p1.stormGauge)}%`;
    if (p1StormTxt !== this.lastP1StormText) {
      this.lastP1StormText = p1StormTxt;
      if (this.hud.p1StormText) this.hud.p1StormText.textContent = p1StormTxt;
    }

    this.p2LastBarCount = this.updateMultiBarHp('p2', this.p2.hp, this.p2.maxHp, this.p2HpTrail, this.p2LastBarCount);
    setWidth(this.hud.p2GuardFill, (this.p2.guard / this.p2.maxGuard) * 100);
    setWidth(this.hud.p2StormFill, this.p2.awakened ? (this.p2.awakeningTimer / this.p2.config.awakening.duration) * 100 : this.p2.stormGauge);
    const p2StormTxt = this.p2.awakened
      ? `AWAKENING ${this.p2.awakeningTimer.toFixed(1)}s`
      : this.p2.stormExhaustionTimer > 0
        ? `EXAUSTO ${this.p2.stormExhaustionTimer.toFixed(1)}s`
        : this.p2.stormGauge >= 100
          ? `PRONTO! [${formatBindLabel(this.keybinds.awaken)}] / [${formatBindLabel(this.keybinds.ultimate)}]`
          : this.p2.stormGauge >= 50
            ? `ULT [${formatBindLabel(this.keybinds.ultimate)}] • ${Math.floor(this.p2.stormGauge)}%`
            : `STORM ${Math.floor(this.p2.stormGauge)}%`;
    if (p2StormTxt !== this.lastP2StormText) {
      this.lastP2StormText = p2StormTxt;
      if (this.hud.p2StormText) this.hud.p2StormText.textContent = p2StormTxt;
    }

    this.hud.p1AwakenBadge?.classList.toggle('hidden', !this.p1.awakened);
    this.hud.p2AwakenBadge?.classList.toggle('hidden', !this.p2.awakened);

    const timerText = this.matchMode === 'training' ? '∞' : String(Math.ceil(this.matchTime));
    if (timerText !== this.lastTimerText) {
      this.lastTimerText = timerText;
      if (this.hud.matchTimer) this.hud.matchTimer.textContent = timerText;
    }

    // Skill cooldowns & dynamic Awakening skill names (shows P2's skills when Online Guest!)
    const localFighter = this.matchMode === 'online_guest' ? this.p2 : this.p1;
    this.hud.hotbarContainer?.classList.toggle('awakened-active', localFighter.awakened);
    this.updateAssistPortrait(this.hud.p1AssistPortrait, this.assistIds[0], this.assistCooldowns[0]);
    this.updateAssistPortrait(this.hud.p2AssistPortrait, this.assistIds[1], this.assistCooldowns[1]);
    for (let i = 0; i < 4; i++) {
      const skillName = localFighter.activeSkills[i].name;
      if (skillName !== this.lastSkillNames[i]) {
        this.lastSkillNames[i] = skillName;
        const nameEl = this.hud.skillNames[i];
        if (nameEl) nameEl.textContent = skillName;
      }
      const cd = localFighter.skillCooldowns[i];
      const cdText = cd > 0 ? cd.toFixed(1) : '';
      if (cdText !== this.lastSkillCdTexts[i]) {
        this.lastSkillCdTexts[i] = cdText;
        const cdEl = this.hud.skillCds[i];
        if (cdEl) {
          cdEl.textContent = cdText;
          cdEl.style.opacity = cd > 0 ? '1' : '0';
        }
      }
    }

    const awakenReady = !localFighter.awakened && localFighter.stormGauge >= 100;
    const ultReady = localFighter.awakened || localFighter.stormGauge >= 50;
    this.hud.slotAwaken?.classList.toggle('ready', awakenReady);
    this.hud.slotUlt?.classList.toggle('ready', ultReady);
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
      }
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
        this.comboDamage = 0;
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
      if (this.trainingLastHitText !== this.lastTpLastHit) {
        this.lastTpLastHit = this.trainingLastHitText;
        if (this.hud.tpLastHit) this.hud.tpLastHit.textContent = this.trainingLastHitText;
      }
      if (this.trainingFrameDataText !== this.lastTpFrameData) {
        this.lastTpFrameData = this.trainingFrameDataText;
        if (this.hud.tpFrameData) this.hud.tpFrameData.textContent = this.trainingFrameDataText;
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

  private updateTrainingMode(dt: number, cb: CombatCallbacks) {
    if (!this.p1 || !this.p2) return;
    if (this.trainingInfStorm && !this.p1.awakened) {
      this.p1.stormGauge = 100;
    }
    for (let i = 0; i < 4; i++) {
      if (this.p1.skillCooldowns[i] > 0) {
        this.p1.skillCooldowns[i] = this.trainingZeroCd ? 0 : Math.max(0, this.p1.skillCooldowns[i] - dt);
      }
    }
    if (this.trainingAutoHp && this.comboTimer <= 0 && this.p2.hp < this.p2.maxHp && (this.p2.state === 'idle' || this.p2.state === 'block')) {
      this.p2.hp = Math.min(this.p2.maxHp, this.p2.hp + dt * 1100);
    }

    // Configurable Dummy Behavior
    const p2InStun = this.p2.state === 'hitstun' || this.p2.state === 'knockdown';
    if (this.dummyMode === 'block') {
      this.p2.setBlocking(true);
      this.p2.faceTarget(this.p1);
    } else if (this.dummyMode === 'counter') {
      this.p2.setBlocking(false);
      if (p2InStun) {
        this.dummyWasInHitstun = true;
      } else if (this.dummyWasInHitstun && this.p2.canAct()) {
        // Instantly retaliate on first actionable frame to test true-combo gaps!
        this.dummyWasInHitstun = false;
        this.p2.attackM1(this.p1, this.vfx, cb, 'neutral');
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
      }
    } else {
      this.p2.setBlocking(false);
      this.p2.faceTarget(this.p1);
    }
  }

  private loop = () => {
    this.rafId = requestAnimationFrame(this.loop);
    const now = performance.now();
    let dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.onlineDisconnectPaused) {
      this.updateReconnectOverlay();
      this.updateCamera(dt);
      this.postFx.composer.render();
      return;
    }

    // Impact Frame (2-3 frames B&W high-contrast anime flash!)
    if (this.impactFrameTimer > 0) {
      this.impactFrameTimer -= dt;
      if (this.impactFrameTimer <= 0) {
        this.hud.impactFrame?.classList.add('hidden');
      }
    }

    if (this.cinematicTimer > 0) {
      this.cinematicTimer -= dt;
      if (this.cinematicTimer <= 0) {
        this.hud.cinematicBanner?.classList.add('hidden');
      }
      dt *= 0.25;
    } else if (this.finisherZoomTimer > 0) {
      this.finisherZoomTimer -= dt;
      // Brief punchy slow-mo on M1 Finisher impact!
      if (this.finisherZoomTimer > 0.24) {
        dt *= 0.45;
      }
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateCamera(dt);
      this.postFx.composer.render();
      return;
    }

    if (this.running && this.p1 && this.p2 && !this.matchEnded) {
      if ((this.matchMode === 'online_host' || this.matchMode === 'online_guest') && this.net) {
        this.pingAccum += dt;
        if (this.pingAccum >= 1.0) {
          this.pingAccum = 0;
          this.net.sendPing();
        }
      }

      if (this.matchMode === 'online_guest') {
        // Guest streams movement & block to Host at ~30Hz and renders smoothly interpolated state
        this.netSyncAccum += dt;
        if (this.netSyncAccum >= 0.033 && this.net) {
          this.netSyncAccum = 0;
          this.sendGuestInputNow();
        }
        this.p1.updateGuestVisuals(dt, this.guestP1TargetPos, this.guestP1TargetYaw);
        this.p2.updateGuestVisuals(dt, this.guestP2TargetPos, this.guestP2TargetYaw);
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
        if (this.p2ComboTimer > 0) {
          this.p2ComboTimer -= dt;
          if (this.p2ComboTimer <= 0) {
            this.p2ComboCount = 0;
            this.p2ComboDamage = 0;
          }
        }
        const cb = this.combatCallbacks;
        if (this.roundTransitionTimer > 0) {
          this.updateRoundTransition(dt);
        } else if (this.matchMode !== 'training') {
          this.matchTime = Math.max(0, this.matchTime - dt);
          if (this.matchTime <= 0) {
            const p1Pct = this.p1.hp / this.p1.maxHp;
            const p2Pct = this.p2.hp / this.p2.maxHp;
            const winner = p1Pct >= p2Pct ? this.p1 : this.p2;
            const loser = winner === this.p1 ? this.p2 : this.p1;
            this.handleRoundEnd(winner, loser, 'Tempo esgotado!');
          }
        } else {
          this.updateTrainingMode(dt, cb);
        }

        this.p1.move(this.getMoveVector(), dt, this.p2, this.lockedOn);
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
            this.ai?.update(dt, this.p2, this.p1, this.vfx, cb);
          }
        } else if (this.matchMode === 'online_host') {
          this.p2.setBlocking(this.roundTransitionTimer > 0 ? false : this.remoteBlocking);
          this.p2.move(this._remoteMoveCopy.copy(this.remoteMoveVec), dt, this.p1, true);
        }
        this.p1.update(dt, this.vfx, cb, this.p2);
        this.p2.update(dt, this.vfx, cb, this.p1);
        if (this.matchMode === 'ai') {
          if (!this.p2.attackConnected) {
            this.aiAssistSeenHit = false;
          } else if (!this.aiAssistSeenHit) {
            this.aiAssistSeenHit = true;
            const assistChance = this.difficulty === 'hard' ? 0.65 : this.difficulty === 'normal' ? 0.35 : 0.12;
            if (Math.random() < assistChance) this.summonAssist(1);
          }
        }
        this.updateAssists(dt);
        this.resolveProjectiles(dt);
        this.updateHud(dt);

                if (this.activeTowerRules?.stormGainMult && this.activeTowerRules.stormGainMult > 1) {
          const extraRate = (this.activeTowerRules.stormGainMult - 1) * 6.5 * dt;
          if (!this.p1.awakened && this.p1.stormExhaustionTimer <= 0) {
            this.p1.stormGauge = Math.min(100, this.p1.stormGauge + extraRate);
          }
          if (!this.p2.awakened && this.p2.stormExhaustionTimer <= 0) {
            this.p2.stormGauge = Math.min(100, this.p2.stormGauge + extraRate);
          }
        }

        // Host broadcasts authoritative state snapshot at ~30Hz with sequence number & projectile velocities
        if (this.matchMode === 'online_host' && this.net) {
          this.netSyncAccum += dt;
          if (this.netSyncAccum >= 0.033) {
            this.netSyncAccum = 0;
            this.net.send({ type: 'state_sync', ...this.createStateSyncPayload() });
          }
        }
      }
    }

    this.updateShowcase(dt);
    this.vfx.update(dt);
    this.updateCamera(dt);
    this.postFx.composer.render();
  };

  public dispose() {
    cancelAnimationFrame(this.rafId);
    this.abortController.abort();
    this.clearFighters();
    this.vfx.clear();

    if (this.showcaseP1Rig) {
      disposeObject3D(this.showcaseP1Rig.root);
      this.showcaseP1Rig = null;
    }
    if (this.showcaseP2Rig) {
      disposeObject3D(this.showcaseP2Rig.root);
      this.showcaseP2Rig = null;
    }
    this.guestProjGeo.dispose();
    this.guestProjMeshes.forEach((m) => {
      (m.material as THREE.Material).dispose();
      this.scene.remove(m);
    });
    this.guestProjMeshes = [];
    this.guestProjStates = [];
    this.reconnectOverlay?.remove();
    this.reconnectOverlay = null;
    this.renderer.dispose();
  }
}
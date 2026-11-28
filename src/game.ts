import * as THREE from 'three';
import { FighterId, MatchConfig, MatchMode, TrainingDummyMode } from './types';
import { FIGHTER_CONFIGS } from './fighters/configs';
import { ARENA_RADIUS, buildArena } from './arena';
import { Fighter, CombatCallbacks, ComboRoute } from './fighter';
import { buildFighterRig, FighterRig } from './fighters/models';
import { animateWhitebeardRig } from './fighters/animations';
import { FighterAI } from './ai';
import { VfxManager } from './vfx';
import { disposeObject3D } from './vfxShaders';
import { sound } from './audio';
import { FighterSnapshot, GuestAction, NetManager, NetMessage, ProjectileSnapshot } from './net';
import { createAnimeComposer } from './techArt';

const HP_PER_BAR = 800;
const HP_BAR_GRADIENTS = [
  'linear-gradient(90deg, #dc2626, #f97316)', // Barra 1 (última): Vermelho-Laranja
  'linear-gradient(90deg, #eab308, #fde047)', // Barra 2: Amarelo
  'linear-gradient(90deg, #16a34a, #4ade80)', // Barra 3: Verde
  'linear-gradient(90deg, #0284c7, #38bdf8)', // Barra 4: Azul Ciano
  'linear-gradient(90deg, #7e22ce, #c084fc)', // Barra 5+: Roxo
];
const HP_PIP_COLORS = ['#ef4444', '#facc15', '#4ade80', '#38bdf8', '#c084fc'];

export class BattleGame {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private postFx: ReturnType<typeof createAnimeComposer>;
  private vfx: VfxManager;

  private p1: Fighter | null = null;
  private p2: Fighter | null = null;
  private ai: FighterAI | null = null;
  private net: NetManager | null = null;
  private matchMode: MatchMode = 'ai';
  private netSyncAccum = 0;
  private pingAccum = 0;
  private netSeq = 0;
  private lastSyncSeq = -1;
  private remoteMoveVec = new THREE.Vector3();
  private remoteBlocking = false;
  private guestP1TargetPos = new THREE.Vector3(-8, 0, 8);
  private guestP2TargetPos = new THREE.Vector3(8, 0, -8);
  private guestP1TargetYaw = 0;
  private guestP2TargetYaw = 0;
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
  private lockedOn = true;
  private camYaw = 0;

  private running = false;
  private matchEnded = false;
  private matchTime = 180;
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

  /** Updates the live 3D P1 & P2 models on the Character Select screen with zero memory leaks! */
  public setMenuShowcase(p1Id: FighterId, p2Id: FighterId, awakenPreview = false) {
    const p1Changed = this.showcaseP1Id !== p1Id;
    const p2Changed = this.showcaseP2Id !== p2Id;
    this.showcaseAwaken = awakenPreview;

    if (p1Changed) {
      if (this.showcaseP1Rig) {
        this.showcaseGroup.remove(this.showcaseP1Rig.root);
        disposeObject3D(this.showcaseP1Rig.root);
      }
      const cfg1 = FIGHTER_CONFIGS[p1Id];
      this.showcaseP1Rig = buildFighterRig(cfg1.id, cfg1.scale);
      this.showcaseP1Rig.root.position.set(-2.15, 0, 3.5);
      this.showcaseP1Rig.root.rotation.y = 0.42;
      this.showcaseGroup.add(this.showcaseP1Rig.root);
      this.showcaseP1Id = p1Id;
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
      this.showcaseP2Rig = buildFighterRig(cfg2.id, cfg2.scale);
      this.showcaseP2Rig.root.position.set(2.15, 0, 3.5);
      this.showcaseP2Rig.root.rotation.y = -0.42;
      this.showcaseGroup.add(this.showcaseP2Rig.root);
      this.showcaseP2Id = p2Id;
      this.showcaseP2Flash = 0.45;
      if (!this.running && this.vfx) {
        this.vfx.spawnShockwave(new THREE.Vector3(2.15, 0.05, 3.5), cfg2.accentHex, 3.6, 0.35);
        this.vfx.spawnHitSparks(new THREE.Vector3(2.15, 1.5, 3.5), cfg2.accentHex, 12);
      }
    }

    this.showcaseP1Rig?.setAwakened(awakenPreview);
    this.showcaseP2Rig?.setAwakened(awakenPreview);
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
    this.p1PedestalRing.rotation.z += dt * 0.9;
    this.p2PedestalRing.rotation.z -= dt * 0.9;
  }

  private bindTrainingUi() {
    document.querySelectorAll<HTMLButtonElement>('#training-panel .tp-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.dummy as TrainingDummyMode;
        if (!mode) return;
        this.dummyMode = mode;
        this.dummyActionTimer = 0.35;
        document.querySelectorAll('#training-panel .tp-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        if (this.p2) this.p2.setBlocking(mode === 'block');
        sound.select();
      });
    });

    const toggleBtn = (id: string, getter: () => boolean, setter: (v: boolean) => void) => {
      const el = document.getElementById(id);
      el?.addEventListener('click', () => {
        const next = !getter();
        setter(next);
        el.classList.toggle('active', next);
        sound.select();
      });
    };
    toggleBtn('tp-inf-storm', () => this.trainingInfStorm, (v) => (this.trainingInfStorm = v));
    toggleBtn('tp-zero-cd', () => this.trainingZeroCd, (v) => (this.trainingZeroCd = v));
    toggleBtn('tp-auto-hp', () => this.trainingAutoHp, (v) => (this.trainingAutoHp = v));

    document.getElementById('tp-reset-btn')?.addEventListener('click', () => {
      this.resetTrainingPositions();
    });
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
    const blocking = blockingOverride ?? this.keys.has('KeyF');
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

  public handleNetMessage(msg: NetMessage) {
    if (!this.running || !this.p1 || !this.p2) return;

    if (this.matchMode === 'online_host' && msg.type === 'guest_input') {
      this.remoteMoveVec.set(msg.moveX, 0, msg.moveZ);
      this.remoteBlocking = msg.blocking;
      if (msg.action && !this.matchEnded) {
        const cb = this.callbacks();
        const a = msg.action;
        if (a.kind === 'jump') this.p2.jump();
        else if (a.kind === 'dash') this.p2.dash(new THREE.Vector3(a.dirX, 0, a.dirZ), this.p1, this.vfx, cb, a.lateral);
        else if (a.kind === 'attack') this.p2.attackM1(this.p1, this.vfx, cb, a.route);
        else if (a.kind === 'skill') this.p2.useSkill(a.slot, this.p1, this.vfx, cb);
        else if (a.kind === 'awaken') this.p2.activateAwakening(this.vfx, cb);
        else if (a.kind === 'ultimate') this.p2.activateUltimate(this.p1, this.vfx, cb);
      }
      return;
    }

    if (this.matchMode === 'online_guest') {
      if (msg.type === 'state_sync') {
        if (msg.seq <= this.lastSyncSeq) return; // Drop stale out-of-order packets
        this.lastSyncSeq = msg.seq;
        this.matchTime = msg.matchTime;
        this.applySnapshot(this.p1, msg.p1, true);
        this.applySnapshot(this.p2, msg.p2, false);
        if (msg.p2ComboCount !== undefined && msg.p2ComboCount >= 2) {
          this.comboCount = msg.p2ComboCount;
          this.comboDamage = msg.p2ComboDamage ?? 0;
          this.comboTimer = 2.0;
        }
        this.syncGuestProjectiles(msg.projectiles ?? []);
      } else if (msg.type === 'event_feel') {
        if (msg.shake) this.shakeIntensity = Math.max(this.shakeIntensity, msg.shake);
        if (msg.hitstop) this.hitstopTimer = Math.max(this.hitstopTimer, msg.hitstop);
        if (msg.fovKick) this.fovKick = Math.max(this.fovKick, msg.fovKick);
        if (msg.impactFrame) {
          this.impactFrameTimer = Math.max(this.impactFrameTimer, msg.impactFrame);
          document.getElementById('impact-frame')?.classList.remove('hidden');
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

  private syncGuestProjectiles(list: ProjectileSnapshot[]) {
    while (this.guestProjMeshes.length < list.length) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(1, 16, 16),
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
        if (!st.active || m.position.distanceToSquared(new THREE.Vector3(p.x, p.y, p.z)) > 64) {
          m.position.set(p.x, p.y, p.z);
        }
        st.pos.set(p.x, p.y, p.z);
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

  private applySnapshot(f: Fighter, s: FighterSnapshot, isP1: boolean) {
    if (isP1) {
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
    f.skillCooldowns = [...s.skillCooldowns];
  }

  private bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.postFx.resize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      this.keys.add(code);
      if (!this.running || this.matchEnded || !this.p1 || !this.p2) return;

      if (code === 'Tab') {
        e.preventDefault();
        this.lockedOn = !this.lockedOn;
        const el = document.getElementById('lockon-indicator');
        if (el) el.textContent = `LOCK-ON: ${this.lockedOn ? 'ON' : 'OFF'}`;
      } else if (code === 'Escape') {
        this.stopMatch();
        this.onBackToMenuCallback();
      } else if (code === 'Space') {
        e.preventDefault();
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'jump' });
        else this.p1.jump();
      } else if (code === 'ShiftLeft' || code === 'KeyQ') {
        const lateral =
          (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
          (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
        const forwardHeld = this.keys.has('KeyW') || this.keys.has('ArrowUp');
        const mv = this.getMoveVector();
        if (this.matchMode === 'online_guest') {
          this.sendGuestAction({ kind: 'dash', dirX: mv.x, dirZ: mv.z, lateral: forwardHeld ? 0 : lateral });
        } else {
          this.p1.dash(mv, this.p2, this.vfx, this.callbacks(), forwardHeld ? 0 : lateral);
        }
      } else if (code === 'KeyJ') {
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'attack', route: this.getComboRoute() });
        else this.p1.attackM1(this.p2, this.vfx, this.callbacks(), this.getComboRoute());
      } else if (code === 'KeyF') {
        if (this.matchMode === 'online_guest') this.sendGuestInputNow(true);
        else this.p1.setBlocking(true);
      } else if (code === 'KeyT' && this.matchMode === 'training') {
        this.trainingPanelVisible = !this.trainingPanelVisible;
        document.getElementById('training-panel')?.classList.toggle('hidden', !this.trainingPanelVisible);
      } else if (code === 'Backspace' && this.matchMode === 'training') {
        e.preventDefault();
        this.resetTrainingPositions();
      } else if (code === 'Digit1') {
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'skill', slot: 0 });
        else this.p1.useSkill(0, this.p2, this.vfx, this.callbacks());
      } else if (code === 'Digit2') {
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'skill', slot: 1 });
        else this.p1.useSkill(1, this.p2, this.vfx, this.callbacks());
      } else if (code === 'Digit3') {
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'skill', slot: 2 });
        else this.p1.useSkill(2, this.p2, this.vfx, this.callbacks());
      } else if (code === 'Digit4') {
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'skill', slot: 3 });
        else this.p1.useSkill(3, this.p2, this.vfx, this.callbacks());
      } else if (code === 'KeyG') {
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'awaken' });
        else this.p1.activateAwakening(this.vfx, this.callbacks());
      } else if (code === 'KeyR') {
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'ultimate' });
        else this.p1.activateUltimate(this.p2, this.vfx, this.callbacks());
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyF' && this.p1) {
        if (this.matchMode === 'online_guest') this.sendGuestInputNow(false);
        else this.p1.setBlocking(false);
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.running || this.matchEnded || !this.p1 || !this.p2) return;
      if (e.button === 0) {
        if (this.matchMode === 'online_guest') this.sendGuestAction({ kind: 'attack', route: this.getComboRoute() });
        else this.p1.attackM1(this.p2, this.vfx, this.callbacks(), this.getComboRoute());
      } else if (e.button === 2) {
        if (this.matchMode === 'online_guest') {
          this.keys.add('KeyF');
          this.sendGuestInputNow(true);
        } else this.p1.setBlocking(true);
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 2 && this.p1) {
        if (this.matchMode === 'online_guest') {
          this.keys.delete('KeyF');
          this.sendGuestInputNow(false);
        } else this.p1.setBlocking(false);
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private callbacks(): CombatCallbacks {
    const emitFeel = (feel: { shake?: number; hitstop?: number; impactFrame?: number; fovKick?: number; finisherSlot?: 0 | 1 }) => {
      if (this.matchMode === 'online_host' && this.net) {
        this.net.send({ type: 'event_feel', ...feel });
      }
    };
    return {
      onHit: (attacker, defender, damage, isHeavy, blocked, parried) => {
        if (attacker === this.p1 && !parried && damage > 0) {
          this.comboCount++;
          this.comboDamage += damage;
          this.comboTimer = 2.6;
          if (this.comboDamage > this.trainingMaxComboDmg) {
            this.trainingMaxComboDmg = this.comboDamage;
          }
        } else if (attacker === this.p2 && !parried && damage > 0) {
          this.p2ComboCount++;
          this.p2ComboDamage += damage;
          this.p2ComboTimer = 2.6;
        }
        if (this.matchMode === 'training' && attacker === this.p1) {
          const tag = parried ? 'PARRY' : blocked ? 'BLOCK' : isHeavy ? 'HEAVY' : 'HIT';
          this.trainingLastHitText = `${damage} DMG (${tag})`;
          const fd = attacker.config.frameData;
          const stF = Math.round((isHeavy ? fd.heavyStartup : fd.lightStartup) * 60);
          const totF = Math.round((isHeavy ? fd.heavyTotal : fd.lightTotal) * 60);
          this.trainingFrameDataText = `${stF}f / ${totF}f`;
        }
        if (defender.hp <= 0 && !this.matchEnded) {
          if (this.matchMode === 'training') {
            defender.hp = defender.maxHp;
          } else {
            this.finishMatch(attacker, defender, blocked ? 'Nocaute na defesa!' : 'Nocaute Devastador!');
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
        document.getElementById('impact-frame')?.classList.remove('hidden');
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

    const banner = document.getElementById('cinematic-banner');
    const stripe = document.getElementById('cine-stripe');
    const tag = document.getElementById('cine-tag');
    const title = document.getElementById('cine-title');
    const quote = document.getElementById('cine-quote');

    if (banner && stripe && tag && title && quote) {
      banner.classList.remove('hidden');
      stripe.style.borderColor = fighter.config.primaryColor;
      stripe.style.boxShadow = `0 0 40px ${fighter.config.primaryColor}88`;
      tag.style.color = fighter.config.primaryColor;
      tag.textContent = mode === 'ultimate' ? `ULTIMATE • ${fighter.config.name}` : `AWAKENING • ${fighter.config.name}`;
      title.textContent = mode === 'ultimate' ? fighter.config.ultimate.name : fighter.config.awakening.name;
      quote.textContent = mode === 'ultimate' ? fighter.config.ultimate.quote : fighter.config.awakening.quote;
    }
  }

  private showToast(text: string, color: string) {
    const el = document.getElementById('status-toast');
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

    this.p1 = new Fighter(0, c1, this.scene, new THREE.Vector3(-8, 0, 8));
    this.p2 = new Fighter(1, c2, this.scene, new THREE.Vector3(8, 0, -8));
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
    this.remoteMoveVec.set(0, 0, 0);
    this.remoteBlocking = false;
    this.netSyncAccum = 0;
    this.pingAccum = 0;
    this.netSeq = 0;
    this.lastSyncSeq = -1;
    this.matchTime = 180;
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

    // Populate HUD labels & toggle Training / Ping overlays
    this.setupHudStatic(c1, c2);
    const lockEl = document.getElementById('lockon-indicator');
    if (lockEl) lockEl.textContent = 'LOCK-ON: ON';
    const isOnline = this.matchMode === 'online_host' || this.matchMode === 'online_guest';
    document.getElementById('net-ping-pill')?.classList.toggle('hidden', !isOnline);
    document.getElementById('training-panel')?.classList.toggle('hidden', this.matchMode !== 'training' || !this.trainingPanelVisible);
    if (this.matchMode === 'training') {
      this.p2.setBlocking(this.dummyMode === 'block');
    }
    document.getElementById('cinematic-banner')?.classList.add('hidden');
    document.getElementById('combo-display')?.classList.add('hidden');
  }

  public stopMatch() {
    this.running = false;
    this.clearFighters();
    this.vfx.clear();
    this.showcaseGroup.visible = true;
    document.getElementById('cinematic-banner')?.classList.add('hidden');
    document.getElementById('training-panel')?.classList.add('hidden');
    document.getElementById('net-ping-pill')?.classList.add('hidden');
  }

  private clearFighters() {
    if (this.p1) {
      this.scene.remove(this.p1.rig.root);
      this.p1 = null;
    }
    if (this.p2) {
      this.scene.remove(this.p2.rig.root);
      this.p2 = null;
    }
  }

  private setupHudStatic(c1: (typeof FIGHTER_CONFIGS)['gojo'], c2: (typeof FIGHTER_CONFIGS)['gojo']) {
    const setText = (id: string, txt: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };
    setText('p1-name', c1.name);
    setText('p1-title', c1.title);
    setText('p2-name', c2.name);
    setText('p2-title', c2.title);

    const p1Port = document.getElementById('p1-portrait');
    if (p1Port) {
      p1Port.style.background = `linear-gradient(135deg, ${c1.primaryColor}, ${c1.secondaryColor})`;
      p1Port.textContent = c1.name.slice(0, 2);
    }
    const p2Port = document.getElementById('p2-portrait');
    if (p2Port) {
      p2Port.style.background = `linear-gradient(135deg, ${c2.primaryColor}, ${c2.secondaryColor})`;
      p2Port.textContent = c2.name.slice(0, 2);
    }

    c1.skills.forEach((s, i) => {
      setText(`skill-name-${i}`, s.name);
    });
    setText('ult-slot-name', c1.ultimate.shortName);
  }

  private getComboRoute(): ComboRoute {
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) return 'up';
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) return 'down';
    return 'neutral';
  }

  private getMoveVector(): THREE.Vector3 {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

    const dir = new THREE.Vector3();
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dir.add(forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dir.sub(forward);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dir.add(right);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dir.sub(right);
    return dir;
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
    const cb = this.callbacks();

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
              steer.normalize().multiplyScalar(steerSpeed);
              p.velocity.lerp(steer, Math.min(1, dt * 8));
            } else {
              // Gentle homing toward target if player isn't steering manually
              const toT = target.position.clone().add(new THREE.Vector3(0, 2.2, 0)).sub(p.position);
              if (toT.length() > 1.5) {
                toT.normalize().multiplyScalar(14);
                p.velocity.lerp(toT, Math.min(1, dt * 4));
              }
            }
          } else {
            // AI smoothly steers Blue toward P1
            const toT = target.position.clone().add(new THREE.Vector3(0, 2.2, 0)).sub(p.position);
            if (toT.length() > 1.5) {
              toT.normalize().multiplyScalar(15);
              p.velocity.lerp(toT, Math.min(1, dt * 5));
            }
          }
          // Keep Blue hovering nicely in mid-air
          p.position.y = THREE.MathUtils.lerp(p.position.y, Math.max(2.3, target.position.y + 1.8), Math.min(1, dt * 5));
        }

        // Gravitational pull + periodic tick damage without destroying Blue (respects invulnTimer & arena bounds!)
        const targetCenter = target.position.clone().add(new THREE.Vector3(0, 1.5, 0));
        const dist = p.position.distanceTo(targetCenter);
        if (target.invulnTimer <= 0 && dist < p.radius + 8.5 && dist > 1.3) {
          const pullDir = p.position.clone().sub(targetCenter).normalize();
          target.position.addScaledVector(pullDir, p.pullStrength * dt);
          target.clampToArena();
        }
        if (dist <= p.radius + 1.35 && (!p.tickCooldown || p.tickCooldown <= 0)) {
          p.tickCooldown = 0.55;
          const pullImpulse = p.position.clone().sub(targetCenter).normalize().multiplyScalar(4);
          target.receiveHit(attacker, p.damage, pullImpulse, false, this.vfx, cb);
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

            const targetCenter = target.position.clone().add(new THREE.Vector3(0, 1.5, 0));
            const blastDist = fusionPos.distanceTo(targetCenter);
            if (blastDist <= 14.5) {
              const dmg = Math.round(185 * attacker.damageMult);
              const blastDir = targetCenter.clone().sub(fusionPos).normalize();
              blastDir.y = 0.55;
              target.receiveHit(attacker, dmg, blastDir.multiplyScalar(34), true, this.vfx, cb);
            }
            continue;
          }
        }
      }

      const targetCenter = target.position.clone().add(new THREE.Vector3(0, 1.5, 0));
      const dist = p.position.distanceTo(targetCenter);

      if (p.pullStrength > 0 && target.invulnTimer <= 0 && dist < p.radius + 7.5 && dist > 1.2) {
        const pullDir = p.position.clone().sub(targetCenter).normalize();
        target.position.addScaledVector(pullDir, p.pullStrength * dt);
        target.clampToArena();
      }

      if (dist <= p.radius + 1.15 && (!p.hitOnce || !p.piercing)) {
        const pushDir = p.velocity.clone().normalize();
        pushDir.y = 0.28;
        target.receiveHit(attacker, p.damage, pushDir.multiplyScalar(p.knockback), p.damage >= 90, this.vfx, cb);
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
      // Heroic Storm 4 / Sparking! Zero Character Select 3D Face-Off Camera!
      const t = performance.now() * 0.001;
      const targetCam = new THREE.Vector3(Math.sin(t * 0.55) * 0.42, 2.55 + Math.cos(t * 0.8) * 0.06, 12.65);
      if (Math.abs(this.camera.fov - 52) > 0.1) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 52, 1 - Math.exp(-8 * dt));
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.lerp(targetCam, 1 - Math.exp(-6 * dt));
      this.camera.lookAt(0, 1.92, 3.5);
      return;
    }

    // Dedicated Per-Fighter Choreographed Camera during Awakening & Ultimates!
    if (this.cinematicTimer > 0 && this.cinematicFocus) {
      const f = this.cinematicFocus;
      const opp = f === this.p1 ? this.p2 : this.p1;
      const progress = 1 - Math.max(0, Math.min(1, this.cinematicTimer / Math.max(0.1, this.cinematicDuration)));
      const forward = new THREE.Vector3(Math.sin(f.yaw), 0, Math.cos(f.yaw));
      const side = new THREE.Vector3(forward.z, 0, -forward.x);

      let desiredPos: THREE.Vector3;
      let cineLook: THREE.Vector3;

      if (this.cinematicMode === 'ultimate' && f.config.id === 'gojo') {
        // GOJO UNLIMITED VOID: Low Six-Eyes close-up -> Wide upward sweep framing the Cosmic Black Hole!
        const dist = THREE.MathUtils.lerp(4.2, 9.8, progress);
        const sideAmt = THREE.MathUtils.lerp(1.4, -2.6, progress);
        const height = THREE.MathUtils.lerp(2.3, 3.8, progress);
        desiredPos = f.position.clone().add(new THREE.Vector3(0, height, 0)).addScaledVector(forward, dist).addScaledVector(side, sideAmt);
        cineLook = f.position.clone().lerp(opp.position, progress * 0.35).add(new THREE.Vector3(0, THREE.MathUtils.lerp(2.3, 3.6, progress), 0));
      } else if (this.cinematicMode === 'ultimate' && f.config.id === 'whitebeard') {
        // BARBA BRANCA CATACLISMO: Ultra-low Titan hero shot -> High wide panorama framing the Twin Tsunamis!
        const dist = THREE.MathUtils.lerp(5.2, 14.5, progress);
        const sideAmt = THREE.MathUtils.lerp(2.4, 5.5, progress);
        const height = THREE.MathUtils.lerp(1.75, 7.6, progress);
        desiredPos = f.position.clone().add(new THREE.Vector3(0, height, 0)).addScaledVector(forward, dist).addScaledVector(side, sideAmt);
        cineLook = f.position.clone().lerp(opp.position, progress * 0.55).add(new THREE.Vector3(0, THREE.MathUtils.lerp(2.7, 3.2, progress), 0));
      } else if (this.cinematicMode === 'ultimate' && f.config.id === 'simon') {
        // SIMON GIGA DRILL BREAK: Spiraling orbit around Kamina glasses -> Dramatic diagonal shot of towering Giga Drill!
        const orbitAngle = progress * 1.35;
        const dist = THREE.MathUtils.lerp(4.6, 13.8, progress);
        const height = THREE.MathUtils.lerp(2.2, 5.8, progress);
        desiredPos = f.position
          .clone()
          .add(new THREE.Vector3(0, height, 0))
          .addScaledVector(forward, Math.cos(orbitAngle) * dist)
          .addScaledVector(side, Math.sin(orbitAngle) * dist + 2.5);
        cineLook = f.position.clone().lerp(opp.position, progress * 0.45).add(new THREE.Vector3(0, THREE.MathUtils.lerp(2.2, 5.2, progress), 0));
      } else {
        // AWAKENING: Heroic low-angle power-up orbit!
        const orbit = progress * 0.65;
        desiredPos = f.position
          .clone()
          .add(new THREE.Vector3(0, 2.2 + progress * 0.9, 0))
          .addScaledVector(forward, Math.cos(orbit) * 5.4)
          .addScaledVector(side, Math.sin(orbit) * 3.2 + 1.8);
        cineLook = f.position.clone().add(new THREE.Vector3(0, 2.1, 0));
      }

      this.clampCameraToArena(desiredPos);
      this.camera.position.lerp(desiredPos, 1 - Math.exp(-10 * dt));
      this.camLookTarget.lerp(cineLook, 1 - Math.exp(-14 * dt));
      this.camera.lookAt(this.camLookTarget);
      return;
    }

    // Dramatic M1 Finisher Camera Zoom (Storm 4 / Demon Slayer punchy knockback angle!)
    if (this.finisherZoomTimer > 0 && this.finisherZoomFocus) {
      const f = this.finisherZoomFocus;
      const forward = new THREE.Vector3(Math.sin(f.yaw), 0, Math.cos(f.yaw));
      const side = new THREE.Vector3(forward.z, 0, -forward.x);
      const desiredPos = f.position
        .clone()
        .add(new THREE.Vector3(0, 2.2, 0))
        .addScaledVector(forward, 3.8)
        .addScaledVector(side, 3.2);
      this.clampCameraToArena(desiredPos);
      this.camera.position.lerp(desiredPos, 1 - Math.exp(-14 * dt));
      const finLook = new THREE.Vector3(f.position.x + forward.x * 1.5, f.position.y + 1.8, f.position.z + forward.z * 1.5);
      this.camLookTarget.lerp(finLook, 1 - Math.exp(-18 * dt));
      this.camera.lookAt(this.camLookTarget);
      return;
    }

    // Storm 4 / Battlegrounds Over-the-shoulder Dynamic Lock-on Camera (adapts to P2 when Online Guest!)
    const myFighter = this.matchMode === 'online_guest' ? this.p2 : this.p1;
    const oppFighter = this.matchMode === 'online_guest' ? this.p1 : this.p2;
    let desiredPos: THREE.Vector3;
    let lookTarget: THREE.Vector3;
    let wallCompression = 0;

    if (this.lockedOn) {
      const meToOpp = oppFighter.position.clone().sub(myFighter.position);
      const flatDist = Math.max(3.5, Math.hypot(meToOpp.x, meToOpp.z));
      const verticalGap = Math.abs(myFighter.position.y - oppFighter.position.y);
      const dir = meToOpp.clone().setY(0).normalize();
      if (dir.lengthSq() < 0.001) dir.set(0, 0, 1);

      // Smoothly track airborne elevation (faster ascent on launches, gentle descent on landings!)
      const rawAvgY = (myFighter.position.y + oppFighter.position.y) * 0.5;
      const airRate = rawAvgY > this.camSmoothedAirY ? 8.5 : 5.5;
      this.camSmoothedAirY += (rawAvgY - this.camSmoothedAirY) * (1 - Math.exp(-airRate * dt));

      const right = new THREE.Vector3(-dir.z, 0, dir.x);
      // Pull back automatically when vertical gap is huge (e.g. sky-high launch) so airborne target stays in frame!
      const camBack = 9.4 + Math.min(5.2, flatDist * 0.15) + Math.min(4.2, verticalGap * 0.36);
      desiredPos = myFighter.position
        .clone()
        .addScaledVector(dir, -camBack)
        .addScaledVector(right, 2.35)
        .add(new THREE.Vector3(0, 4.9 + this.camSmoothedAirY * 0.65, 0));

      lookTarget = myFighter.position
        .clone()
        .lerp(oppFighter.position, 0.62);
      lookTarget.y = 1.85 + this.camSmoothedAirY * 0.82;
    } else {
      const back = new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
      desiredPos = myFighter.position
        .clone()
        .addScaledVector(back, 11)
        .add(new THREE.Vector3(0, 6, 0));
      lookTarget = myFighter.position.clone().add(new THREE.Vector3(0, 2, 0));
    }

    wallCompression = this.clampCameraToArena(desiredPos);
    this.camera.position.lerp(desiredPos, 1 - Math.exp(-9.5 * dt));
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
      (localF && (localF.state === 'dash' || localF.state === 'ultimate'));
    document.getElementById('speedlines-overlay')?.classList.toggle('hidden', !showSpeedlines);

    // Smoothly damp camera lookTarget so instant teleports / air launches whip-pan cleanly without 1-frame snap!
    this.camLookTarget.lerp(lookTarget, 1 - Math.exp(-15 * dt));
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

    const fillEl = document.getElementById(`${prefix}-hp-fill`);
    const underEl = document.getElementById(`${prefix}-hp-under`);
    const trailEl = document.getElementById(`${prefix}-hp-trail`);
    const textEl = document.getElementById(`${prefix}-hp-text`);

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
      const pipsEl = document.getElementById(`${prefix}-hp-pips`);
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

    const setWidth = (id: string, pct: number) => {
      const el = document.getElementById(id);
      if (el) el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    };
    const setText = (id: string, txt: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    this.p1LastBarCount = this.updateMultiBarHp('p1', this.p1.hp, this.p1.maxHp, this.p1HpTrail, this.p1LastBarCount);
    setWidth('p1-guard-fill', (this.p1.guard / this.p1.maxGuard) * 100);
    setWidth('p1-storm-fill', this.p1.awakened ? (this.p1.awakeningTimer / this.p1.config.awakening.duration) * 100 : this.p1.stormGauge);
    setText(
      'p1-storm-text',
      this.p1.awakened
        ? `AWAKENING ${this.p1.awakeningTimer.toFixed(1)}s`
        : this.p1.stormGauge >= 100
          ? 'PRONTO! [G] / [R]'
          : `STORM ${Math.floor(this.p1.stormGauge)}%`
    );

    this.p2LastBarCount = this.updateMultiBarHp('p2', this.p2.hp, this.p2.maxHp, this.p2HpTrail, this.p2LastBarCount);
    setWidth('p2-guard-fill', (this.p2.guard / this.p2.maxGuard) * 100);
    setWidth('p2-storm-fill', this.p2.awakened ? (this.p2.awakeningTimer / this.p2.config.awakening.duration) * 100 : this.p2.stormGauge);
    setText(
      'p2-storm-text',
      this.p2.awakened ? `AWAKENING ${this.p2.awakeningTimer.toFixed(1)}s` : `STORM ${Math.floor(this.p2.stormGauge)}%`
    );

    document.getElementById('p1-awaken-badge')?.classList.toggle('hidden', !this.p1.awakened);
    document.getElementById('p2-awaken-badge')?.classList.toggle('hidden', !this.p2.awakened);

    setText('match-timer', this.matchMode === 'training' ? '∞' : String(Math.ceil(this.matchTime)));

    // Skill cooldowns & dynamic Awakening skill names (shows P2's skills when Online Guest!)
    const localFighter = this.matchMode === 'online_guest' ? this.p2 : this.p1;
    document.querySelector('.hotbar-container')?.classList.toggle('awakened-active', localFighter.awakened);
    for (let i = 0; i < 4; i++) {
      setText(`skill-name-${i}`, localFighter.activeSkills[i].name);
      const cd = localFighter.skillCooldowns[i];
      const cdEl = document.getElementById(`skill-cd-${i}`);
      if (cdEl) {
        cdEl.textContent = cd > 0 ? cd.toFixed(1) : '';
        cdEl.style.opacity = cd > 0 ? '1' : '0';
      }
    }

    const awakenReady = !localFighter.awakened && localFighter.stormGauge >= 100;
    const ultReady = localFighter.awakened || localFighter.stormGauge >= 100;
    document.getElementById('slot-awaken')?.classList.toggle('ready', awakenReady);
    document.getElementById('slot-ult')?.classList.toggle('ready', ultReady);
    setText('ult-slot-name', localFighter.config.ultimate.shortName);

    // Combo counter
    const comboEl = document.getElementById('combo-display');
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (comboEl && this.comboCount >= 2) {
        comboEl.classList.remove('hidden');
        setText('combo-num', String(this.comboCount));
        setText('combo-dmg', `${this.comboDamage} DMG`);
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
        document.getElementById('status-toast')?.classList.add('hidden');
      }
    }

    // Online Ping Telemetry
    if ((this.matchMode === 'online_host' || this.matchMode === 'online_guest') && this.net) {
      const pingEl = document.getElementById('net-ping-pill');
      if (pingEl) {
        const rtt = this.net.rttMs;
        pingEl.textContent = rtt > 0 ? `PING: ${rtt}ms` : 'PING: --ms';
        pingEl.style.color = rtt > 130 ? '#ef4444' : rtt > 65 ? '#facc15' : '#4ade80';
      }
    }

    // Training Mode Live Telemetry
    if (this.matchMode === 'training') {
      setText('tp-last-hit', this.trainingLastHitText);
      setText('tp-frame-data', this.trainingFrameDataText);
      setText('tp-max-combo', `${this.trainingMaxComboDmg} DMG`);
      setText('tp-dummy-state', this.p2.state.toUpperCase());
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
        const toP1 = this.p1.position.clone().sub(this.p2.position).setY(0).normalize();
        this.p2.move(toP1, dt, this.p1, true);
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

    // Impact Frame (2-3 frames B&W high-contrast anime flash!)
    if (this.impactFrameTimer > 0) {
      this.impactFrameTimer -= dt;
      if (this.impactFrameTimer <= 0) {
        document.getElementById('impact-frame')?.classList.add('hidden');
      }
    }

    if (this.cinematicTimer > 0) {
      this.cinematicTimer -= dt;
      if (this.cinematicTimer <= 0) {
        document.getElementById('cinematic-banner')?.classList.add('hidden');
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
        const cb = this.callbacks();
        if (this.matchMode !== 'training') {
          this.matchTime = Math.max(0, this.matchTime - dt);
          if (this.matchTime <= 0) {
            const winner = this.p1.hp >= this.p2.hp ? this.p1 : this.p2;
            const loser = winner === this.p1 ? this.p2 : this.p1;
            this.finishMatch(winner, loser, 'Tempo esgotado!');
          }
        } else {
          this.updateTrainingMode(dt, cb);
        }

        this.p1.move(this.getMoveVector(), dt, this.p2, this.lockedOn);
        if (this.matchMode === 'ai') {
          this.ai?.update(dt, this.p2, this.p1, this.vfx, cb);
        } else if (this.matchMode === 'online_host') {
          this.p2.setBlocking(this.remoteBlocking);
          this.p2.move(this.remoteMoveVec.clone(), dt, this.p1, true);
        }

        this.p1.update(dt, this.vfx, cb, this.p2);
        this.p2.update(dt, this.vfx, cb, this.p1);
        this.resolveProjectiles(dt);
        this.updateHud(dt);

        // Host broadcasts authoritative state snapshot at ~30Hz with sequence number & projectile velocities
        if (this.matchMode === 'online_host' && this.net) {
          this.netSyncAccum += dt;
          if (this.netSyncAccum >= 0.033) {
            this.netSyncAccum = 0;
            this.net.send({
              type: 'state_sync',
              seq: ++this.netSeq,
              matchTime: this.matchTime,
              p1: this.captureSnapshot(this.p1),
              p2: this.captureSnapshot(this.p2),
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
            });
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
  }
}

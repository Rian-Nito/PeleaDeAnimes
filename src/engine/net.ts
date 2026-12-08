import type { GyroSnapshot } from '../fighters/gyro/steelBalls';
import type { AssistRescuePath } from '../combat/assistRescue';
import Peer, { DataConnection } from 'peerjs';
import { ActionState, ChargeTier, CombatToastCue, ComboRoute, FighterId, FighterLoadout, FighterSkin, GrabPhase, UltimateSelection } from '../types';
import type { PowerVisualSelection } from '../cosmetics/powerCatalog';
import type { VoidOrbSnapshot } from '../towers/arenaHazards';

export type NetRole = 'none' | 'host' | 'guest';

export interface FighterSnapshot {
  gyro?: GyroSnapshot;
  gyroAging?: number;
  gyroUltimateName?: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp?: number;
  externalCombatModifiers?: {
    meleeDamage: number;
    meleeRange: number;
    movement: number;
    hurtboxScale: number;
    hpBonus: number;
  };
  guard: number;
  stormGauge: number;
  state: ActionState;
  rollElapsed?: number;
  grab?: { id: number; style: FighterId; phase: GrabPhase; elapsed: number; recovery: number; skillCapture?: boolean };
  awakened: boolean;
  awakeningTimer: number;
  isBlocking: boolean;
  parryWindow?: boolean;
  comboStep: number;
  insightRemaining?: number;
  chargeInsight?: boolean;
  chargeTier?: ChargeTier;
  skillMotionActive?: boolean;
  atmosphericPreparation?: number;
  mandaMark?: [number, number, number];
  predictiveM1?: boolean;
  m1Awakened?: boolean;
  wings?: { spent: boolean; glideRemaining: number; gliding: boolean; dashing: boolean; rebirthUsed: boolean };
  comboAerial?: boolean;
  comboRoute: ComboRoute;
  attackElapsed: number;
  attackStartup: number;
  attackDuration: number;
  actionRecovery?: number;
  skillInputMask?: number;
  stateRemaining?: number;
  invulnerabilityRemaining?: number;
  comboHitsTaken?: number;
  activeSkillId: string;
  skillElapsed: number;
  skillStartup: number;
  onGround: boolean;
  switchDashIn?: boolean;
  bisentoSpinning: boolean;
  skillCooldowns: [number, number, number, number];
}

export type GuestAction =
  | { kind: 'jump' }
  | { kind: 'dash'; dirX: number; dirZ: number; lateral: number; forward?: boolean }
  | { kind: 'attack'; route: ComboRoute }
  | { kind: 'grab' }
  | { kind: 'skill'; slot: number; hold?: boolean }
  | { kind: 'skill_release'; slot: number }
  | { kind: 'assist' }
  | { kind: 'switch' }
  | { kind: 'pushblock' }
  | { kind: 'awaken' }
  | { kind: 'ultimate'; selection?: UltimateSelection };

export interface ProjectileSnapshot {
  id?: number;
  visual?: 'slash' | 'arrow' | 'hebi_shuriken' | 'hebi_dragon';
  power?: PowerVisualSelection;
  powerCue?: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  color: number;
}

export interface StateSyncPayload {
  seq: number;
  matchTime: number;
  roundNumber?: number;
  p1Rounds?: number;
  p2Rounds?: number;
  roundTransition?: boolean;
  roundTransitionTimer?: number;
  p1: FighterSnapshot;
  p2: FighterSnapshot;
  p1Assist?: FighterSnapshot;
  p2Assist?: FighterSnapshot;
  p1AssistActive?: boolean;
  p2AssistActive?: boolean;
  p1Swapped?: boolean;
  p2Swapped?: boolean;
  assistCharges?: [number, number];
  assistRecharge?: [number, number];
  supportGauge?: [number, number];
  p2ComboCount?: number;
  p2ComboDamage?: number;
  p2ComboRatio?: number;
  p2ComboMove?: string;
  projectiles?: ProjectileSnapshot[];
  towerOrbs?: VoidOrbSnapshot[];
}

export interface KirinCinematicSnapshot {
  slot: 0 | 1;
  duration: number;
  remaining: number;
  prepared: boolean;
}

export type FxEventPayload = {
  fx:
  | 'shockwave'
  | 'divergent_echo'
  | 'hebi_finisher'
  | 'hebi_smoke'
  | 'hebi_manda'
  | 'hebi_eiso'
  | 'hebi_lightning'
  | 'kirin_storm'
  | 'sparks'
  | 'slash'
  | 'gyro_spin'
  | 'quake'
  | 'afterimage'
  | 'rocks'
  | 'tsunamis'
  | 'pillars'
  | 'haki'
  | 'stun'
  | 'domain'
  | 'drills'
  | 'gigadrill'
  | 'blackflash'
  | 'laser'
  | 'purple'
  | 'wallsplat'
  | 'cursed_cuts'
  | 'rotation_orbit'
  | 'awakening_power'
  | 'shrine'
  | 'ult_telegraph';
  x: number;
  y: number;
  z: number;
  color?: number;
  scale?: number;
  yaw?: number;
  tilt?: number;
  pattern?: number;
  duration?: number;
  tx?: number;
  ty?: number;
  tz?: number;
  power?: PowerVisualSelection;
};

export type NetMessage =
  | { type: 'lobby_select'; fighter: FighterId; skin?: FighterSkin; assistId?: FighterId; loadout?: FighterLoadout }
  | { type: 'lobby_ready'; ready: boolean }
  | { type: 'lobby_rematch_request' }
  | {
      type: 'start_match';
      p1: FighterId;
      p2: FighterId;
      p1Skin?: FighterSkin;
      p2Skin?: FighterSkin;
      p1AssistId?: FighterId;
      p2AssistId?: FighterId;
      p1Loadout?: FighterLoadout;
      p2Loadout?: FighterLoadout;
    }
  | { type: 'guest_input'; moveX: number; moveZ: number; blocking: boolean; lockedOn?: boolean; guidedAim?: [number, number, number]; guidedHeld?: boolean; glideHeld?: boolean; action?: GuestAction }
  | ({ type: 'state_sync' } & StateSyncPayload)
  | ({ type: 'reconnect_sync'; kirin?: KirinCinematicSnapshot } & StateSyncPayload)
  | { type: 'reconnect_ack' }
  | {
    type: 'event_feel';
    shake?: number;
    hitstop?: number;
    impactFrame?: number;
    fovKick?: number;
    finisherSlot?: 0 | 1;
    breakerSlot?: 0 | 1;
    assistRescue?: AssistRescuePath;
  }
  | { type: 'ping'; t: number }
  | { type: 'pong'; t: number }
  | { type: 'event_cinematic'; slot: 0 | 1; mode: 'awakening' | 'ultimate'; duration?: number; ultimateName?: string }
  | { type: 'event_toast'; text: string; color: string; cue?: CombatToastCue }
  | { type: 'event_ko'; winner: string; subtitle: string; winnerSlot?: 0 | 1 }
  | {
      type: 'event_round';
      text: string;
      color: string;
      soundKind?: 'ko' | 'tick' | 'fight';
    }
  | ({ type: 'event_fx' } & FxEventPayload);

const ROOM_PREFIX = 'ab3d-storm-';

const PEER_OPTIONS = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ],
  },
};

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export class NetManager {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private lobbyPingTimer: number | null = null;
  private connectTimeout: number | null = null;
  private reconnectTimeout: number | null = null;
  private reconnectAttemptTimer: number | null = null;
  private connectionWatchdogTimer: number | null = null;
  private reconnectDeadline = 0;
  private reconnecting = false;
  private reconnectPending = false;
  private lastPongAt = 0;

  public role: NetRole = 'none';
  public roomCode = '';
  public connected = false;
  public rttMs = 0;
  public simulatedLatencyMs = 0;
  public remotePeerUnavailable = false;

  public onStatus: (text: string, isReady?: boolean) => void = () => { };
  public onPingUpdate: (rttMs: number) => void = () => { };
  public onMessage: (msg: NetMessage) => void = () => { };
  public onConnectionLost: () => void = () => { };
  public onConnectionRestored: () => void = () => { };
  public onDisconnect: () => void = () => { };

  public get reconnectRemainingSeconds(): number {
    return this.reconnecting || this.reconnectPending
      ? Math.max(0, Math.ceil((this.reconnectDeadline - Date.now()) / 1000))
      : 0;
  }

  constructor() {
    if (typeof window !== 'undefined') {
      const lag = Number(new URLSearchParams(window.location.search).get('lag') || '0');
      if (Number.isFinite(lag) && lag > 0) {
        this.simulatedLatencyMs = Math.min(500, lag);
      }
    }
  }

  private clearConnectTimeout() {
    if (this.connectTimeout !== null) {
      window.clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
  }

  private clearReconnectTimers() {
    if (this.reconnectTimeout !== null) window.clearTimeout(this.reconnectTimeout);
    if (this.reconnectAttemptTimer !== null) window.clearTimeout(this.reconnectAttemptTimer);
    this.reconnectTimeout = null;
    this.reconnectAttemptTimer = null;
  }

  private clearConnectionWatchdog() {
    if (this.connectionWatchdogTimer !== null) window.clearInterval(this.connectionWatchdogTimer);
    this.connectionWatchdogTimer = null;
  }

  private startReconnectWindow() {
    if (this.role === 'none') return;
    if (this.reconnecting || this.reconnectPending) {
      this.reconnectPending = false;
      this.reconnecting = true;
      this.scheduleReconnectAttempt();
      return;
    }

    this.reconnecting = true;
    this.reconnectDeadline = Date.now() + 15000;
    this.remotePeerUnavailable = false;
    this.onConnectionLost();
    this.onStatus('Conexão perdida — tentando reconectar (15s)...', false);
    this.reconnectTimeout = window.setTimeout(() => {
      this.reconnecting = false;
      this.reconnectPending = false;
      this.clearReconnectTimers();
      this.clearConnectionWatchdog();
      this.onDisconnect();
    }, 15000);
    this.scheduleReconnectAttempt();
  }

  private scheduleReconnectAttempt() {
    if (!this.reconnecting || this.role !== 'guest' || this.conn) return;
    if (this.reconnectAttemptTimer !== null) window.clearTimeout(this.reconnectAttemptTimer);
    this.reconnectAttemptTimer = window.setTimeout(() => {
      this.reconnectAttemptTimer = null;
      if (!this.reconnecting || this.role !== 'guest' || this.conn || !this.peer) return;
      if (this.peer.disconnected) {
        this.peer.reconnect();
        this.scheduleReconnectAttempt();
        return;
      }
      if (this.peer.open) {
        this.setupConnection(this.peer.connect(ROOM_PREFIX + this.roomCode, { reliable: true }));
      } else {
        this.scheduleReconnectAttempt();
      }
    }, 1000);
  }

  public createRoom() {
    this.disconnect();
    this.role = 'host';
    this.roomCode = generateRoomCode();
    this.onStatus('Criando sala...', false);

    const peer = new Peer(ROOM_PREFIX + this.roomCode, PEER_OPTIONS);
    this.peer = peer;

    peer.on('open', () => {
      this.onStatus(`Sala criada! Código: ${this.roomCode} — Aguardando amigo...`, false);
    });

    peer.on('connection', (conn) => {
      if (this.conn?.open) {
        conn.close();
        return;
      }
      this.setupConnection(conn);
    });

    peer.on('disconnected', () => {
      if (this.peer && !this.peer.destroyed) {
        this.peer.reconnect();
      }
    });

    peer.on('error', (err) => {
      this.onStatus(`Erro de conexão: ${err.type}`, false);
    });
  }

  public joinRoom(codeRaw: string) {
    let cleaned = codeRaw.trim();
    // Support pasting full invite URL (?room=XXXXX) directly into the input box!
    if (cleaned.includes('room=')) {
      try {
        const u = new URL(cleaned);
        cleaned = u.searchParams.get('room') ?? cleaned;
      } catch {
        const m = cleaned.match(/room=([A-Za-z0-9]+)/i);
        if (m) cleaned = m[1];
      }
    }
    const code = cleaned.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      this.onStatus('Digite um código válido (ex: A7K9X).', false);
      return;
    }

    this.disconnect();
    this.role = 'guest';
    this.roomCode = code;
    this.onStatus(`Conectando à sala ${code}...`, false);

    const peer = new Peer(PEER_OPTIONS);
    this.peer = peer;

    this.connectTimeout = window.setTimeout(() => {
      if (!this.connected) {
        this.disconnect();
        this.onStatus(`Tempo esgotado na sala ${code}. Verifique o código ou a rede (NAT/4G).`, false);
      }
    }, 12000);

    peer.on('open', () => {
      const conn = peer.connect(ROOM_PREFIX + code, { reliable: true });
      this.setupConnection(conn);
    });

    peer.on('disconnected', () => {
      if (this.peer && !this.peer.destroyed) this.peer.reconnect();
      this.scheduleReconnectAttempt();
    });

    peer.on('error', (err) => {
      this.clearConnectTimeout();
      if (this.reconnecting && err.type === 'peer-unavailable') {
        this.remotePeerUnavailable = true;
      }
      this.onStatus(`Não foi possível entrar (${err.type}). Confira o código.`, false);
    });
  }

  private setupConnection(conn: DataConnection) {
    this.conn = conn;

    conn.on('open', () => {
      if (this.conn !== conn) return;
      const restored = this.reconnecting;
      this.clearConnectTimeout();
      this.clearConnectionWatchdog();
      this.connected = true;
      this.lastPongAt = Date.now();
      this.sendPing();
      if (this.lobbyPingTimer !== null) window.clearInterval(this.lobbyPingTimer);
      this.lobbyPingTimer = window.setInterval(() => {
        if (this.connected) this.sendPing();
      }, 1500);
      this.connectionWatchdogTimer = window.setInterval(() => {
        if (this.connected && Date.now() - this.lastPongAt > 5000) {
          this.conn?.close();
        }
      }, 1000);
      if (restored) {
        this.reconnecting = false;
        this.reconnectPending = true;
        this.remotePeerUnavailable = false;
      }
      this.onStatus(
        this.role === 'host'
          ? `Amigo conectado na sala ${this.roomCode}! Confira os lutadores e inicie!`
          : `Conectado à sala ${this.roomCode}! Escolha seu lutador e marque PRONTO!`,
        true
      );
      if (restored) this.onConnectionRestored();
    });

    conn.on('data', (data) => {
      if (this.conn !== conn || !this.connected) return;
      if (data && typeof data === 'object' && 'type' in data) {
        const msg = data as NetMessage;
        if (msg.type === 'ping') {
          this.sendRaw({ type: 'pong', t: msg.t });
          return;
        }
        if (msg.type === 'pong') {
          this.lastPongAt = Date.now();
          const sample = Math.max(1, Math.round(performance.now() - msg.t));
          this.rttMs = this.rttMs === 0 ? sample : Math.round(this.rttMs * 0.7 + sample * 0.3);
          this.onPingUpdate(this.rttMs);
          return;
        }
        this.onMessage(msg);
      }
    });

    conn.on('error', (err) => {
      if (this.conn !== conn) return;
      this.clearConnectTimeout();
      this.onStatus(`Erro P2P: ${err.message || err.type}`, false);
      if (this.conn === conn && (this.connected || this.reconnecting)) {
        this.connected = false;
        this.conn = null;
        this.clearConnectionWatchdog();
        conn.close();
        this.startReconnectWindow();
      }
    });

    conn.on('close', () => {
      if (this.conn !== conn) return;
      this.clearConnectTimeout();
      this.clearConnectionWatchdog();
      this.connected = false;
      this.conn = null;
      this.rttMs = 0;
      if (this.lobbyPingTimer !== null) {
        window.clearInterval(this.lobbyPingTimer);
        this.lobbyPingTimer = null;
      }
      this.startReconnectWindow();
    });
  }

  public sendPing() {
    this.sendRaw({ type: 'ping', t: performance.now() });
  }

  private sendRaw(msg: NetMessage) {
    const connection = this.conn;
    if (!connection || !this.connected) return;
    if (this.simulatedLatencyMs > 0) {
      const delay = this.simulatedLatencyMs * 0.5;
      setTimeout(() => {
        if (this.conn === connection && this.connected) connection.send(msg);
      }, delay);
    } else {
      connection.send(msg);
    }
  }

  public send(msg: NetMessage) {
    this.sendRaw(msg);
  }

  public confirmReconnect() {
    if (!this.reconnectPending) return;
    this.reconnectPending = false;
    this.reconnectDeadline = 0;
    this.clearReconnectTimers();
  }

  public disconnect() {
    this.clearConnectTimeout();
    this.clearReconnectTimers();
    this.clearConnectionWatchdog();
    this.reconnecting = false;
    this.reconnectPending = false;
    this.reconnectDeadline = 0;
    this.connected = false;
    this.role = 'none';
    this.roomCode = '';
    this.rttMs = 0;
    if (this.lobbyPingTimer !== null) {
      window.clearInterval(this.lobbyPingTimer);
      this.lobbyPingTimer = null;
    }
    if (this.conn) {
      this.conn.close();
      this.conn = null;
    }
    if (this.peer) {
      this.peer.destroy();
      this.peer = null;
    }
  }
}

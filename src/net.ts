import Peer, { DataConnection } from 'peerjs';
import { ActionState, FighterId, FighterLoadout, FighterSkin } from './types';
import { ComboRoute } from './fighter';

export type NetRole = 'none' | 'host' | 'guest';

export interface FighterSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  hp: number;
  guard: number;
  stormGauge: number;
  state: ActionState;
  awakened: boolean;
  awakeningTimer: number;
  isBlocking: boolean;
  comboStep: number;
  comboRoute: ComboRoute;
  attackElapsed: number;
  attackStartup: number;
  attackDuration: number;
  activeSkillId: string;
  skillElapsed: number;
  skillStartup: number;
  onGround: boolean;
  bisentoSpinning: boolean;
  skillCooldowns: [number, number, number, number];
}

export type GuestAction =
  | { kind: 'jump' }
  | { kind: 'dash'; dirX: number; dirZ: number; lateral: number }
  | { kind: 'attack'; route: ComboRoute }
  | { kind: 'skill'; slot: number }
  | { kind: 'awaken' }
  | { kind: 'ultimate' };

export interface ProjectileSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  color: number;
}

export type FxEventPayload = {
  fx:
  | 'shockwave'
  | 'sparks'
  | 'slash'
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
  | 'wallsplat';
  x: number;
  y: number;
  z: number;
  color?: number;
  scale?: number;
  yaw?: number;
  tx?: number;
  ty?: number;
  tz?: number;
};

export type NetMessage =
  | { type: 'lobby_select'; fighter: FighterId; skin?: FighterSkin; loadout?: FighterLoadout }
  | { type: 'lobby_ready'; ready: boolean }
  | { type: 'lobby_rematch_request' }
  | {
      type: 'start_match';
      p1: FighterId;
      p2: FighterId;
      p1Skin?: FighterSkin;
      p2Skin?: FighterSkin;
      p1Loadout?: FighterLoadout;
      p2Loadout?: FighterLoadout;
    }
  | { type: 'guest_input'; moveX: number; moveZ: number; blocking: boolean; action?: GuestAction }
  | {
      type: 'state_sync';
      seq: number;
      matchTime: number;
      roundNumber?: number;
      p1Rounds?: number;
      p2Rounds?: number;
      roundTransition?: boolean;
      p1: FighterSnapshot;
      p2: FighterSnapshot;
      p2ComboCount?: number;
      p2ComboDamage?: number;
      projectiles?: ProjectileSnapshot[];
    }
  | {
    type: 'event_feel';
    shake?: number;
    hitstop?: number;
    impactFrame?: number;
    fovKick?: number;
    finisherSlot?: 0 | 1;
  }
  | { type: 'ping'; t: number }
  | { type: 'pong'; t: number }
  | { type: 'event_cinematic'; slot: 0 | 1; mode: 'awakening' | 'ultimate' }
  | { type: 'event_toast'; text: string; color: string }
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

  public role: NetRole = 'none';
  public roomCode = '';
  public connected = false;
  public rttMs = 0;
  public simulatedLatencyMs = 0;

  public onStatus: (text: string, isReady?: boolean) => void = () => { };
  public onPingUpdate: (rttMs: number) => void = () => { };
  public onMessage: (msg: NetMessage) => void = () => { };
  public onDisconnect: () => void = () => { };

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
      if (this.conn) {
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

    peer.on('error', (err) => {
      this.clearConnectTimeout();
      this.onStatus(`Não foi possível entrar (${err.type}). Confira o código.`, false);
    });
  }

  private setupConnection(conn: DataConnection) {
    this.conn = conn;

    conn.on('open', () => {
      this.clearConnectTimeout();
      this.connected = true;
      this.sendPing();
      if (this.lobbyPingTimer !== null) window.clearInterval(this.lobbyPingTimer);
      this.lobbyPingTimer = window.setInterval(() => {
        if (this.connected) this.sendPing();
      }, 1500);
      this.onStatus(
        this.role === 'host'
          ? `Amigo conectado na sala ${this.roomCode}! Confira os lutadores e inicie!`
          : `Conectado à sala ${this.roomCode}! Escolha seu lutador e marque PRONTO!`,
        true
      );
    });

    conn.on('data', (data) => {
      if (data && typeof data === 'object' && 'type' in data) {
        const msg = data as NetMessage;
        if (msg.type === 'ping') {
          this.sendRaw({ type: 'pong', t: msg.t });
          return;
        }
        if (msg.type === 'pong') {
          const sample = Math.max(1, Math.round(performance.now() - msg.t));
          this.rttMs = this.rttMs === 0 ? sample : Math.round(this.rttMs * 0.7 + sample * 0.3);
          this.onPingUpdate(this.rttMs);
          return;
        }
        this.onMessage(msg);
      }
    });

    conn.on('error', (err) => {
      this.clearConnectTimeout();
      this.onStatus(`Erro P2P: ${err.message || err.type}`, false);
    });

    conn.on('close', () => {
      this.clearConnectTimeout();
      this.connected = false;
      this.conn = null;
      this.rttMs = 0;
      if (this.lobbyPingTimer !== null) {
        window.clearInterval(this.lobbyPingTimer);
        this.lobbyPingTimer = null;
      }
      this.onStatus('Conexão encerrada.', false);
      this.onDisconnect();
    });
  }

  public sendPing() {
    this.sendRaw({ type: 'ping', t: performance.now() });
  }

  private sendRaw(msg: NetMessage) {
    if (!this.conn || !this.connected) return;
    if (this.simulatedLatencyMs > 0) {
      const delay = this.simulatedLatencyMs * 0.5;
      setTimeout(() => {
        if (this.conn && this.connected) this.conn.send(msg);
      }, delay);
    } else {
      this.conn.send(msg);
    }
  }

  public send(msg: NetMessage) {
    this.sendRaw(msg);
  }

  public disconnect() {
    this.clearConnectTimeout();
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
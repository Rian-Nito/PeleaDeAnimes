import Peer, { DataConnection } from 'peerjs';
import { ActionState, FighterId } from './types';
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
    | 'purple';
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
  | { type: 'lobby_select'; fighter: FighterId }
  | { type: 'start_match'; p1: FighterId; p2: FighterId }
  | { type: 'guest_input'; moveX: number; moveZ: number; blocking: boolean; action?: GuestAction }
  | {
      type: 'state_sync';
      matchTime: number;
      p1: FighterSnapshot;
      p2: FighterSnapshot;
      projectiles?: ProjectileSnapshot[];
    }
  | { type: 'event_cinematic'; slot: 0 | 1; mode: 'awakening' | 'ultimate' }
  | { type: 'event_toast'; text: string; color: string }
  | { type: 'event_ko'; winner: string; subtitle: string }
  | ({ type: 'event_fx' } & FxEventPayload);

const ROOM_PREFIX = 'ab3d-storm-';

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

  public role: NetRole = 'none';
  public roomCode = '';
  public connected = false;

  public onStatus: (text: string, isReady?: boolean) => void = () => {};
  public onMessage: (msg: NetMessage) => void = () => {};
  public onDisconnect: () => void = () => {};

  public createRoom() {
    this.disconnect();
    this.role = 'host';
    this.roomCode = generateRoomCode();
    this.onStatus('Criando sala...', false);

    const peer = new Peer(ROOM_PREFIX + this.roomCode);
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

    peer.on('error', (err) => {
      this.onStatus(`Erro de conexão: ${err.type}`, false);
    });
  }

  public joinRoom(codeRaw: string) {
    const code = codeRaw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      this.onStatus('Digite um código válido (ex: A7K9X).', false);
      return;
    }

    this.disconnect();
    this.role = 'guest';
    this.roomCode = code;
    this.onStatus(`Conectando à sala ${code}...`, false);

    const peer = new Peer();
    this.peer = peer;

    peer.on('open', () => {
      const conn = peer.connect(ROOM_PREFIX + code, { reliable: true });
      this.setupConnection(conn);
    });

    peer.on('error', (err) => {
      this.onStatus(`Não foi possível entrar (${err.type}). Confira o código.`, false);
    });
  }

  private setupConnection(conn: DataConnection) {
    this.conn = conn;
    conn.on('open', () => {
      this.connected = true;
      this.onStatus(
        this.role === 'host'
          ? `Amigo conectado na sala ${this.roomCode}! Clique em LUTA!`
          : `Conectado à sala ${this.roomCode}! Aguardando o Host iniciar...`,
        true
      );
    });

    conn.on('data', (data) => {
      if (data && typeof data === 'object' && 'type' in data) {
        this.onMessage(data as NetMessage);
      }
    });

    conn.on('close', () => {
      this.connected = false;
      this.conn = null;
      this.onStatus('Conexão encerrada.', false);
      this.onDisconnect();
    });
  }

  public send(msg: NetMessage) {
    if (this.conn && this.connected) {
      this.conn.send(msg);
    }
  }

  public disconnect() {
    this.connected = false;
    this.role = 'none';
    this.roomCode = '';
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

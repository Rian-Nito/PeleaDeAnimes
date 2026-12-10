import type { NetMessage } from './net';

export const DODGE_SNAPSHOT_WINDOW = 12;

export type FastCombatMessage = Extract<NetMessage, { type: 'guest_input' | 'state_sync' | 'dash_notice' }>;

const CHANNEL_ID = 42;
const MAX_BUFFERED_BYTES = 16_384;
const MAX_MESSAGE_LENGTH = 65_536;

export class FastCombatChannel {
  private readonly channel: RTCDataChannel;
  public remoteReady = false;
  public onMessage?: (epoch: string, message: FastCombatMessage) => void;

  constructor(peer: RTCPeerConnection) {
    // Both sides allocate the same stream without changing PeerJS's primary data channel.
    this.channel = peer.createDataChannel('pelea-combat-v1', {
      negotiated: true, id: CHANNEL_ID, ordered: false, maxRetransmits: 0,
    });
    this.channel.addEventListener('message', ({ data }) => {
      if (typeof data !== 'string' || data.length > MAX_MESSAGE_LENGTH) return;
      let packet;
      try { packet = JSON.parse(data); }
      catch { return; }
      if (typeof packet?.epoch !== 'string') return;
      const msg = packet.message;
      if (msg?.type === 'state_sync' && Number.isSafeInteger(msg.seq) && msg.p1 && msg.p2) {
        this.onMessage?.(packet.epoch, msg);
      } else if (msg?.type === 'dash_notice' && Number.isSafeInteger(msg.seq) &&
        Number.isSafeInteger(msg.round) && Number.isSafeInteger(msg.snapshot) && msg.effect?.fx === 'afterimage') {
        this.onMessage?.(packet.epoch, msg);
      } else if (msg?.type === 'guest_input' && Number.isSafeInteger(msg.inputSeq) &&
        typeof msg.blocking === 'boolean' && Number.isFinite(msg.moveX) && Number.isFinite(msg.moveZ) &&
        (msg.action === undefined || (msg.action?.kind === 'dash' && Number.isSafeInteger(msg.dodgeUntil)))) {
        this.onMessage?.(packet.epoch, msg);
      }
    });
  }

  public get ready(): boolean {
    return this.remoteReady && this.channel.readyState === 'open';
  }

  public send(epoch: string, message: FastCombatMessage) {
    if (this.ready && this.channel.bufferedAmount < MAX_BUFFERED_BYTES) {
      this.channel.send(JSON.stringify({ epoch, message }));
    }
  }
}

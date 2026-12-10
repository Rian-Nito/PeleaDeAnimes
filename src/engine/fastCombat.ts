import type { NetMessage } from './net';

export const DODGE_SNAPSHOT_WINDOW = 12;

export type FastCombatMessage = Extract<NetMessage, { type: 'guest_input' | 'state_sync' | 'dash_notice' }>;

const INPUT_CHANNEL_ID = 42;
const SNAPSHOT_CHANNEL_ID = 44;
const MAX_BUFFERED_BYTES = 16_384;
const MAX_MESSAGE_LENGTH = 65_536;

export class FastCombatChannel {
  private readonly channel: RTCDataChannel;
  private readonly snapshotChannel: RTCDataChannel;
  public remoteReady = false;
  public remoteSnapshots = false;
  public onMessage?: (epoch: string, message: FastCombatMessage) => void;

  constructor(peer: RTCPeerConnection) {
    // Both sides allocate the same stream without changing PeerJS's primary data channel.
    const open = (label: string, id: number) => peer.createDataChannel(label, {
      negotiated: true, id, ordered: false, maxRetransmits: 0,
    });
    this.channel = open('pelea-combat-v1', INPUT_CHANNEL_ID);
    this.snapshotChannel = open('pelea-snapshots-v2', SNAPSHOT_CHANNEL_ID);
    const receive = ({ data }: MessageEvent) => {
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
    };
    this.channel.addEventListener('message', receive);
    this.snapshotChannel.addEventListener('message', receive);
  }

  public get ready(): boolean {
    return this.remoteReady && this.channel.readyState === 'open';
  }

  public send(epoch: string, message: FastCombatMessage) {
    const snapshot = message.type === 'state_sync';
    const channel = snapshot && this.remoteSnapshots && this.snapshotChannel.readyState === 'open'
      ? this.snapshotChannel : this.channel;
    if (!this.ready || channel.bufferedAmount >= MAX_BUFFERED_BYTES ||
      (snapshot && channel === this.snapshotChannel && channel.bufferedAmount > 0)) return;
    channel.send(JSON.stringify({ epoch, message }));
  }
}

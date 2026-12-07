import type { GameAction } from '../engine/keybinds';

export type DummyInput = { action: GameAction; down: boolean };
type Frame = readonly DummyInput[] | undefined;

export const LAB_RECORD_LIMIT = 30 * 60;
const SLOT_COUNT = 5;

export class LabRecording {
  private readonly slots: (Frame[] | undefined)[] = Array(SLOT_COUNT);
  private recording?: { slot: number; frames: Frame[]; pending: DummyInput[] };
  private playback?: {
    slot: number; random: boolean; loop: boolean; delay: number;
    waiting: number; frame: number; reset: boolean;
  };
  readonly held = new Set<GameAction>();

  get isRecording() { return !!this.recording; }
  get isPlaying() { return !!this.playback; }
  get elapsed() { return this.recording?.frames.length; }
  length(slot: number) { return this.slots[slot]?.length ?? 0; }

  record(slot: number) {
    this.stop();
    this.recording = { slot, frames: [], pending: [] };
  }

  queue(action: GameAction, down: boolean) {
    const recording = this.recording;
    if (!recording) return;
    let held = this.held.has(action);
    for (let i = recording.pending.length - 1; i >= 0; i--) {
      if (recording.pending[i].action !== action) continue;
      held = recording.pending[i].down;
      break;
    }
    if (held !== down) recording.pending.push({ action, down });
  }

  releaseInputs() {
    if (!this.recording) return;
    const held = new Set(this.held);
    for (const input of this.recording.pending) {
      if (input.down) held.add(input.action);
      else held.delete(input.action);
    }
    for (const action of held) this.queue(action, false);
  }

  clear(slot: number) {
    this.stop();
    this.slots[slot] = undefined;
  }

  play(slot: number, random: boolean, loop: boolean, delay: number, reset: boolean) {
    this.stop();
    const first = random ? this.randomSlot() : this.length(slot) ? slot : undefined;
    if (first === undefined) return;
    this.playback = { slot: first, random, loop, delay, waiting: delay, frame: 0, reset };
  }

  stop() {
    if (this.recording?.frames.some(Boolean)) this.slots[this.recording.slot] = this.recording.frames;
    this.recording = undefined;
    this.playback = undefined;
    this.held.clear();
  }

  private randomSlot() {
    const populated = Array.from({ length: SLOT_COUNT }, (_, slot) => slot).filter(slot => this.length(slot));
    return populated[Math.floor(Math.random() * populated.length)];
  }

  tick(apply: (input: DummyInput) => void, beginPlayback: (reset: boolean) => void) {
    let inputs: Frame;
    const recording = this.recording;
    const playback = this.playback;
    if (recording) {
      if (recording.frames.length >= LAB_RECORD_LIMIT) {
        this.stop();
        return;
      }
      inputs = recording.pending.length ? recording.pending : undefined;
      recording.frames.push(inputs);
      recording.pending = [];
    } else if (playback) {
      if (playback.frame >= this.length(playback.slot)) {
        if (!playback.loop) {
          this.stop();
          return;
        }
        this.held.clear();
        if (playback.random) playback.slot = this.randomSlot();
        playback.waiting = playback.delay;
        playback.frame = 0;
        // One neutral tick releases guard even when the loop has no configured delay.
        return;
      }
      if (playback.waiting > 0) {
        playback.waiting--;
        return;
      }
      if (playback.frame === 0) beginPlayback(playback.reset);
      inputs = this.slots[playback.slot]?.[playback.frame++];
    }
    for (const input of inputs ?? []) {
      if (input.down) this.held.add(input.action);
      else this.held.delete(input.action);
      apply(input);
    }
  }
}

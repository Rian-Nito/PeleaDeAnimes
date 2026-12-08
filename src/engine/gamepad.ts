import type { GameAction } from './keybinds';

export interface GamepadCombatSink {
  isMatchRunning(): boolean;
  setAnalogMove(x: number, y: number): void;
  triggerActionDown(action: GameAction): void;
  triggerActionUp(action: GameAction): void;
}

const STICK_DEADZONE = 0.16;

// Mapeamento padrão Xbox / PlayStation (Standard Gamepad)
const BUTTON_ACTION_MAP: ReadonlyArray<{ index: number; action: GameAction }> = [
  { index: 2, action: 'attack' },   // X / Quadrado -> M1
  { index: 0, action: 'jump' },     // A / Cross -> Pulo
  { index: 1, action: 'dash' },     // B / Círculo -> Avanço / Cancelamento
  { index: 3, action: 'grab' },     // Y / Triângulo -> Agarrão
  { index: 4, action: 'block' },    // LB / L1 -> Guarda / Defesa Perfeita
  { index: 5, action: 'assist' },   // RB / R1 -> Assistência / Quebra
  { index: 6, action: 'awaken' },   // LT / L2 -> Despertar
  { index: 7, action: 'ultimate' }, // RT / R2 -> Golpe Supremo
  { index: 12, action: 'skill1' },  // D-Pad Cima -> Técnica 1
  { index: 15, action: 'skill2' },  // D-Pad Direita -> Técnica 2
  { index: 13, action: 'skill3' },  // D-Pad Baixo -> Técnica 3
  { index: 14, action: 'skill4' },  // D-Pad Esquerda -> Técnica 4
  { index: 11, action: 'lockon' },  // R3 -> Travar Mira
];

export class GamepadCombatController {
  private readonly sink: GamepadCombatSink;
  private readonly heldActions = new Set<GameAction>();
  private hadStickInput = false;
  private rafId = 0;
  private disposed = false;
  private readonly onConnected = () => {
    if (!this.disposed && !this.rafId && typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(this.poll);
    }
  };
  private readonly onDisconnected = () => {
    if (!this.hasConnectedPad()) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      this.reset();
    }
  };

  constructor(sink: GamepadCombatSink) {
    this.sink = sink;
    if (typeof window !== 'undefined') {
      window.addEventListener('gamepadconnected', this.onConnected);
      window.addEventListener('gamepaddisconnected', this.onDisconnected);
    }
    if (this.hasConnectedPad() && typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(this.poll);
    }
  }

  private hasConnectedPad(): boolean {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return false;
    const pads = navigator.getGamepads();
    if (!pads) return false;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i]?.connected) return true;
    }
    return false;
  }

  public reset(): void {
    for (const action of this.heldActions) {
      this.sink.triggerActionUp(action);
    }
    this.heldActions.clear();
    if (this.hadStickInput) {
      this.sink.setAnalogMove(0, 0);
      this.hadStickInput = false;
    }
  }

  private readonly poll = (): void => {
    if (this.disposed) return;
    if (!this.sink.isMatchRunning()) {
      if (this.heldActions.size > 0 || this.hadStickInput) this.reset();
      this.rafId = requestAnimationFrame(this.poll);
      return;
    }

    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      const pads = navigator.getGamepads();
      const pad = pads ? Array.from(pads).find((p) => p && p.connected) : null;
      if (pad) {
        const rawX = pad.axes[0] ?? 0;
        const rawY = pad.axes[1] ?? 0;
        const mag = Math.hypot(rawX, rawY);
        if (mag > STICK_DEADZONE) {
          const norm = Math.min(1, (mag - STICK_DEADZONE) / (1 - STICK_DEADZONE));
          this.sink.setAnalogMove((rawX / mag) * norm, (rawY / mag) * norm);
          this.hadStickInput = true;
        } else if (this.hadStickInput) {
          this.sink.setAnalogMove(0, 0);
          this.hadStickInput = false;
        }

        for (const { index, action } of BUTTON_ACTION_MAP) {
          const btn = pad.buttons[index];
          const pressed = Boolean(btn && (btn.pressed || btn.value > 0.45));
          const wasHeld = this.heldActions.has(action);
          if (pressed && !wasHeld) {
            this.heldActions.add(action);
            this.sink.triggerActionDown(action);
          } else if (!pressed && wasHeld) {
            this.heldActions.delete(action);
            this.sink.triggerActionUp(action);
          }
        }
      } else if (this.heldActions.size > 0 || this.hadStickInput) {
        this.reset();
      }
    }

    this.rafId = requestAnimationFrame(this.poll);
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('gamepadconnected', this.onConnected);
      window.removeEventListener('gamepaddisconnected', this.onDisconnected);
    }
    this.reset();
  }
}

import type { GameAction } from './keybinds';
import { GameSettings, isCoarsePointer, isTouchControlsActive } from './settings';

export interface TouchHudSnapshot {
  skills: Array<{ name: string; cooldown: number }>;
  storm: number;
  awakened: boolean;
  canAwaken: boolean;
  canUltimate: boolean;
  assistCharges: number;
  assistNextSec: number;
  blocking: boolean;
}

export interface TouchControlsHost {
  isMatchRunning(): boolean;
  isRoundTransitioning(): boolean;
  setAnalogMove(x: number, y: number): void;
  triggerActionDown(action: GameAction): void;
  triggerActionUp(action: GameAction): void;
  getLocalTouchHudState(): TouchHudSnapshot | null;
}

const STICK_DEADZONE = 0.12;
const STICK_MAX_RADIUS = 46;

export class TouchControls {
  private readonly host: TouchControlsHost;
  private readonly layer: HTMLElement | null;
  private readonly stickZone: HTMLElement | null;
  private readonly stickBase: HTMLElement | null;
  private readonly stickKnob: HTMLElement | null;
  private readonly portraitNotice: HTMLElement | null;
  private readonly fullscreenBtn: HTMLButtonElement | null;
  private readonly dismissPortraitBtn: HTMLButtonElement | null;
  private readonly buttons = new Map<HTMLElement, GameAction>();
  private readonly pointerToButton = new Map<number, { el: HTMLElement; action: GameAction }>();

  private stickPointerId: number | null = null;
  private stickOriginX = 0;
  private stickOriginY = 0;
  private portraitDismissed = false;
  private enabled = false;
  private touchScale = 1;
  private rafId = 0;
  private disposed = false;
  private readonly abortController = new AbortController();

  constructor(host: TouchControlsHost, initialSettings: GameSettings) {
    this.host = host;
    this.layer = document.getElementById('touch-controls-layer');
    this.stickZone = document.getElementById('touch-stick-zone');
    this.stickBase = document.getElementById('touch-stick-base');
    this.stickKnob = document.getElementById('touch-stick-knob');
    this.portraitNotice = document.getElementById('portrait-notice');
    this.fullscreenBtn = document.getElementById('btn-landscape-fullscreen') as HTMLButtonElement | null;
    this.dismissPortraitBtn = document.getElementById('btn-portrait-dismiss') as HTMLButtonElement | null;

    this.applySettings(initialSettings);
    this.bindEvents();
    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(this.syncLoop);
    }
  }

  public applySettings(settings: GameSettings): void {
    this.enabled = isTouchControlsActive(settings);
    this.touchScale = settings.touchScale;
    this.updateVisibility();
    this.updatePortraitNotice();
  }

  public reset(): void {
    if (this.stickPointerId !== null) {
      this.stickPointerId = null;
      this.host.setAnalogMove(0, 0);
      this.resetStickVisual();
    }
    if (this.pointerToButton.size > 0) {
      for (const { el, action } of this.pointerToButton.values()) {
        el.classList.remove('is-pressed');
        this.host.triggerActionUp(action);
      }
      this.pointerToButton.clear();
    }
  }

  private resetStickVisual(): void {
    if (this.stickBase) {
      this.stickBase.classList.remove('is-active');
      this.stickBase.style.left = '';
      this.stickBase.style.right = '';
      this.stickBase.style.top = '';
      this.stickBase.style.bottom = '';
    }
    if (this.stickKnob) {
      this.stickKnob.style.transform = 'translate(0px, 0px)';
    }
  }

  private updateVisibility(): void {
    const active = this.enabled && this.host.isMatchRunning() && !this.host.isRoundTransitioning();
    if (this.layer) {
      const wasHidden = this.layer.classList.contains('hidden');
      this.layer.classList.toggle('hidden', !active);
      if (!active && !wasHidden) {
        this.reset();
      }
    }
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('touch-active', this.enabled && this.host.isMatchRunning());
    }
  }

  private updatePortraitNotice(): void {
    if (!this.portraitNotice) return;
    const isPortrait = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
    const shouldShow = (this.enabled || isCoarsePointer()) && isPortrait && !this.portraitDismissed;
    this.portraitNotice.classList.toggle('hidden', !shouldShow);
  }

  private bindEvents(): void {
    const signal = this.abortController.signal;

    if (this.stickZone) {
      this.stickZone.addEventListener('pointerdown', (e) => {
        if (!this.enabled || !this.host.isMatchRunning() || this.host.isRoundTransitioning()) return;
        if (this.stickPointerId !== null) return;
        e.preventDefault();
        this.stickPointerId = e.pointerId;
        this.stickZone?.setPointerCapture?.(e.pointerId);

        const zoneRect = this.stickZone!.getBoundingClientRect();
        this.stickOriginX = e.clientX;
        this.stickOriginY = e.clientY;
        if (this.stickBase) {
          const half = (116 * this.touchScale) / 2;
          const localX = Math.max(half, Math.min(zoneRect.width - half, e.clientX - zoneRect.left));
          const localY = Math.max(half, Math.min(zoneRect.height - half, e.clientY - zoneRect.top));
          this.stickOriginX = zoneRect.left + localX;
          this.stickOriginY = zoneRect.top + localY;
          this.stickBase.style.left = `${localX - half}px`;
          this.stickBase.style.top = `${localY - half}px`;
          this.stickBase.style.right = 'auto';
          this.stickBase.style.bottom = 'auto';
          this.stickBase.classList.add('is-active');
        }
        this.updateStickFromPoint(e.clientX, e.clientY);
      }, { signal });

      this.stickZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.stickPointerId) return;
        e.preventDefault();
        this.updateStickFromPoint(e.clientX, e.clientY);
      }, { signal });

      const endStick = (e: PointerEvent) => {
        if (e.pointerId !== this.stickPointerId) return;
        this.stickPointerId = null;
        this.host.setAnalogMove(0, 0);
        this.resetStickVisual();
      };
      this.stickZone.addEventListener('pointerup', endStick, { signal });
      this.stickZone.addEventListener('pointercancel', endStick, { signal });
    }

    if (this.layer) {
      const btnNodes = this.layer.querySelectorAll<HTMLElement>('[data-touch-action]');
      btnNodes.forEach((el) => {
        const action = el.dataset.touchAction as GameAction | undefined;
        if (!action) return;
        this.buttons.set(el, action);

        el.addEventListener('pointerdown', (e) => {
          if (!this.enabled || !this.host.isMatchRunning() || this.host.isRoundTransitioning()) return;
          e.preventDefault();
          e.stopPropagation();
          el.setPointerCapture?.(e.pointerId);
          this.pointerToButton.set(e.pointerId, { el, action });
          el.classList.add('is-pressed');
          this.host.triggerActionDown(action);
        }, { signal });

        const releaseBtn = (e: PointerEvent) => {
          const entry = this.pointerToButton.get(e.pointerId);
          if (!entry) return;
          this.pointerToButton.delete(e.pointerId);
          entry.el.classList.remove('is-pressed');
          this.host.triggerActionUp(entry.action);
        };
        el.addEventListener('pointerup', releaseBtn, { signal });
        el.addEventListener('pointercancel', releaseBtn, { signal });
      });
    }

    this.fullscreenBtn?.addEventListener('click', async () => {
      try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
        const orient = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
        if (orient && typeof orient.lock === 'function') {
          await orient.lock('landscape');
        }
      } catch {
        // Alguns navegadores bloqueiam orientation.lock fora de PWA/fullscreen
      }
      this.updatePortraitNotice();
    }, { signal });

    this.dismissPortraitBtn?.addEventListener('click', () => {
      this.portraitDismissed = true;
      this.updatePortraitNotice();
    }, { signal });

    window.addEventListener('blur', () => this.reset(), { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.reset();
    }, { signal });
    window.addEventListener('resize', () => this.updatePortraitNotice(), { signal });
    window.addEventListener('orientationchange', () => {
      this.portraitDismissed = false;
      this.updatePortraitNotice();
    }, { signal });
  }

  private updateStickFromPoint(clientX: number, clientY: number): void {
    const maxR = STICK_MAX_RADIUS * this.touchScale;
    const dx = clientX - this.stickOriginX;
    const dy = clientY - this.stickOriginY;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, maxR);
    const nx = dist > 0.001 ? dx / dist : 0;
    const ny = dist > 0.001 ? dy / dist : 0;

    if (this.stickKnob) {
      this.stickKnob.style.transform = `translate(${(nx * clampedDist).toFixed(1)}px, ${(ny * clampedDist).toFixed(1)}px)`;
    }

    const ratio = clampedDist / maxR;
    if (ratio < STICK_DEADZONE) {
      this.host.setAnalogMove(0, 0);
      return;
    }
    const scaled = (ratio - STICK_DEADZONE) / (1 - STICK_DEADZONE);
    this.host.setAnalogMove(nx * scaled, ny * scaled);
  }

  private readonly syncLoop = (): void => {
    if (this.disposed) return;
    this.updateVisibility();
    if (this.enabled && this.host.isMatchRunning()) {
      const snap = this.host.getLocalTouchHudState();
      if (snap) {
        for (let i = 0; i < 4; i++) {
          const skill = snap.skills[i];
          const cd = skill?.cooldown ?? 0;
          const cdEl = document.getElementById(`touch-cd-${i}`);
          const nameEl = document.getElementById(`touch-name-${i}`);
          const btnEl = document.getElementById(`touch-btn-skill${i + 1}`);
          if (nameEl && skill?.name && nameEl.textContent !== skill.name) {
            nameEl.textContent = skill.name;
            btnEl?.setAttribute('aria-label', skill.name);
          }
          if (cdEl) cdEl.textContent = cd > 0.05 ? `${cd.toFixed(1)}s` : '';
          btnEl?.classList.toggle('on-cooldown', cd > 0.05);
        }
        const assistMeta = document.getElementById('touch-meta-assist');
        const assistBtn = document.getElementById('touch-btn-assist');
        if (assistMeta) {
          assistMeta.textContent = snap.assistCharges > 0 ? String(snap.assistCharges) : `${snap.assistNextSec}s`;
        }
        assistBtn?.classList.toggle('on-cooldown', snap.assistCharges <= 0);

        const awakenBtn = document.getElementById('touch-btn-awaken');
        const awakenMeta = document.getElementById('touch-meta-awaken');
        awakenBtn?.classList.toggle('is-ready', snap.canAwaken);
        if (awakenMeta) awakenMeta.textContent = snap.awakened ? 'ATIVO' : `${Math.floor(snap.storm)}%`;

        const ultBtn = document.getElementById('touch-btn-ultimate');
        const ultMeta = document.getElementById('touch-meta-ultimate');
        ultBtn?.classList.toggle('is-ready', snap.canUltimate);
        if (ultMeta) ultMeta.textContent = snap.canUltimate ? 'PRONTO' : `${Math.floor(snap.storm)}%`;
      }
    }
    this.rafId = requestAnimationFrame(this.syncLoop);
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.abortController.abort();
    this.reset();
  }
}

import type { GameAction } from './keybinds';
import { GameSettings, isCoarsePointer, isTouchControlsActive, saveSettings, TouchControlOverride } from './settings';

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
  private touchLayout: Record<string, TouchControlOverride> = {};
  private editorActive = false;
  private editorSelectedKey = 'attack';
  private editorDragPointerId: number | null = null;
  private editorDragStartX = 0;
  private editorDragStartY = 0;
  private editorDragBaseDx = 0;
  private editorDragBaseDy = 0;
  private rafId = 0;
  private disposed = false;
  private readonly abortController = new AbortController();
  private lastHudSyncAt = 0;
  private skillDom: Array<{ cd: HTMLElement | null; name: HTMLElement | null; btn: HTMLElement | null }> = [];
  private assistMetaEl: HTMLElement | null = null;
  private assistBtnEl: HTMLElement | null = null;
  private awakenMetaEl: HTMLElement | null = null;
  private awakenBtnEl: HTMLElement | null = null;
  private ultMetaEl: HTMLElement | null = null;
  private ultBtnEl: HTMLElement | null = null;

  constructor(host: TouchControlsHost, initialSettings: GameSettings) {
    this.host = host;
    this.layer = document.getElementById('touch-controls-layer');
    this.stickZone = document.getElementById('touch-stick-zone');
    this.stickBase = document.getElementById('touch-stick-base');
    this.stickKnob = document.getElementById('touch-stick-knob');
    this.portraitNotice = document.getElementById('portrait-notice');
    this.fullscreenBtn = document.getElementById('btn-landscape-fullscreen') as HTMLButtonElement | null;
    this.dismissPortraitBtn = document.getElementById('btn-portrait-dismiss') as HTMLButtonElement | null;
    this.skillDom = [0, 1, 2, 3].map((i) => ({
      cd: document.getElementById(`touch-cd-${i}`),
      name: document.getElementById(`touch-name-${i}`),
      btn: document.getElementById(`touch-btn-skill${i + 1}`),
    }));
    this.assistMetaEl = document.getElementById('touch-meta-assist');
    this.assistBtnEl = document.getElementById('touch-btn-assist');
    this.awakenMetaEl = document.getElementById('touch-meta-awaken');
    this.awakenBtnEl = document.getElementById('touch-btn-awaken');
    this.ultMetaEl = document.getElementById('touch-meta-ultimate');
    this.ultBtnEl = document.getElementById('touch-btn-ultimate');

    this.applySettings(initialSettings);
    this.bindEvents();
    this.ensureSyncLoop();
  }

  private ensureSyncLoop(): void {
    const needed = !this.disposed && (this.enabled || this.editorActive);
    if (needed && !this.rafId && typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(this.syncLoop);
    } else if (!needed && this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  public applySettings(settings: GameSettings): void {
    this.enabled = isTouchControlsActive(settings);
    this.touchScale = settings.touchScale;
    this.touchLayout = { ...(settings.touchLayout ?? {}) };
    this.applyCustomLayout();
    this.updateVisibility();
    this.updatePortraitNotice();
    this.ensureSyncLoop();
  }

  public openHudEditor(): void {
    this.editorActive = true;
    this.reset();
    this.layer?.classList.remove('hidden');
    this.layer?.classList.add('is-editing');
    document.getElementById('touch-hud-editor-bar')?.classList.remove('hidden');
    this.selectEditorControl('attack');
    this.applyCustomLayout();
    this.ensureSyncLoop();
  }

  public closeHudEditor(): void {
    if (!this.editorActive) return;
    this.editorActive = false;
    this.editorDragPointerId = null;
    this.layer?.classList.remove('is-editing');
    this.layer?.querySelectorAll('.is-editor-selected').forEach((el) => el.classList.remove('is-editor-selected'));
    document.getElementById('touch-hud-editor-bar')?.classList.add('hidden');
    saveSettings({ touchLayout: this.touchLayout });
    this.updateVisibility();
    this.ensureSyncLoop();
  }

  private getControlElementByKey(key: string): HTMLElement | null {
    if (key === 'stick') return this.stickBase;
    return this.layer?.querySelector<HTMLElement>(`[data-touch-action="${key}"]`) ?? null;
  }

  private getOverride(key: string): TouchControlOverride {
    return this.touchLayout[key] ?? { dx: 0, dy: 0, scale: 1, opacity: 1 };
  }

  private applyCustomLayout(): void {
    if (!this.layer) return;
    const keys = ['stick', ...Array.from(this.buttons.values())];
    for (const key of keys) {
      const el = this.getControlElementByKey(key);
      if (!el) continue;
      const ov = this.touchLayout[key];
      if (!ov) {
        el.style.translate = '';
        el.style.scale = '';
        el.style.opacity = '';
      } else {
        el.style.translate = `${Math.round(ov.dx)}px ${Math.round(ov.dy)}px`;
        el.style.scale = ov.scale.toFixed(2);
        el.style.opacity = ov.opacity < 0.99 ? ov.opacity.toFixed(2) : '';
      }
    }
  }

  private selectEditorControl(key: string): void {
    this.editorSelectedKey = key;
    this.layer?.querySelectorAll('.is-editor-selected').forEach((el) => el.classList.remove('is-editor-selected'));
    const el = this.getControlElementByKey(key);
    el?.classList.add('is-editor-selected');

    const labelEl = document.getElementById('touch-editor-selected');
    const scaleInput = document.getElementById('touch-editor-scale') as HTMLInputElement | null;
    const scaleVal = document.getElementById('touch-editor-scale-val');
    const opInput = document.getElementById('touch-editor-opacity') as HTMLInputElement | null;
    const opVal = document.getElementById('touch-editor-opacity-val');
    const ov = this.getOverride(key);
    const friendly = key === 'stick' ? 'JOYSTICK' : (el?.getAttribute('aria-label') ?? key.toUpperCase());
    if (labelEl) labelEl.textContent = `Editando: ${friendly}`;
    if (scaleInput) scaleInput.value = String(Math.round(ov.scale * 100));
    if (scaleVal) scaleVal.textContent = `${Math.round(ov.scale * 100)}%`;
    if (opInput) opInput.value = String(Math.round(ov.opacity * 100));
    if (opVal) opVal.textContent = `${Math.round(ov.opacity * 100)}%`;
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
    if (this.editorActive) {
      this.layer?.classList.remove('hidden');
      return;
    }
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
        if (this.editorActive) {
          e.preventDefault();
          this.selectEditorControl('stick');
          const ov = this.getOverride('stick');
          this.editorDragPointerId = e.pointerId;
          this.editorDragStartX = e.clientX;
          this.editorDragStartY = e.clientY;
          this.editorDragBaseDx = ov.dx;
          this.editorDragBaseDy = ov.dy;
          this.stickZone?.setPointerCapture?.(e.pointerId);
          return;
        }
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
        if (this.editorActive && e.pointerId === this.editorDragPointerId) {
          e.preventDefault();
          const cur = this.getOverride('stick');
          this.touchLayout.stick = {
            ...cur,
            dx: Math.max(-420, Math.min(420, this.editorDragBaseDx + (e.clientX - this.editorDragStartX))),
            dy: Math.max(-320, Math.min(320, this.editorDragBaseDy + (e.clientY - this.editorDragStartY))),
          };
          this.applyCustomLayout();
          return;
        }
        if (e.pointerId !== this.stickPointerId) return;
        e.preventDefault();
        this.updateStickFromPoint(e.clientX, e.clientY);
      }, { signal });

      const endStick = (e: PointerEvent) => {
        if (this.editorActive && e.pointerId === this.editorDragPointerId) {
          this.editorDragPointerId = null;
          return;
        }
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
          if (this.editorActive) {
            e.preventDefault();
            e.stopPropagation();
            this.selectEditorControl(action);
            const ov = this.getOverride(action);
            this.editorDragPointerId = e.pointerId;
            this.editorDragStartX = e.clientX;
            this.editorDragStartY = e.clientY;
            this.editorDragBaseDx = ov.dx;
            this.editorDragBaseDy = ov.dy;
            el.setPointerCapture?.(e.pointerId);
            return;
          }
          if (!this.enabled || !this.host.isMatchRunning() || this.host.isRoundTransitioning()) return;
          e.preventDefault();
          e.stopPropagation();
          el.setPointerCapture?.(e.pointerId);
          this.pointerToButton.set(e.pointerId, { el, action });
          el.classList.add('is-pressed');
          this.host.triggerActionDown(action);
        }, { signal });

        el.addEventListener('pointermove', (e) => {
          if (!this.editorActive || e.pointerId !== this.editorDragPointerId || this.editorSelectedKey !== action) return;
          e.preventDefault();
          const cur = this.getOverride(action);
          this.touchLayout[action] = {
            ...cur,
            dx: Math.max(-420, Math.min(420, this.editorDragBaseDx + (e.clientX - this.editorDragStartX))),
            dy: Math.max(-320, Math.min(320, this.editorDragBaseDy + (e.clientY - this.editorDragStartY))),
          };
          this.applyCustomLayout();
        }, { signal });

        const releaseBtn = (e: PointerEvent) => {
          if (this.editorActive && e.pointerId === this.editorDragPointerId) {
            this.editorDragPointerId = null;
            return;
          }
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

    document.getElementById('touch-editor-scale')?.addEventListener('input', (e) => {
      if (!this.editorActive) return;
      const val = Number((e.target as HTMLInputElement).value) / 100;
      const cur = this.getOverride(this.editorSelectedKey);
      this.touchLayout[this.editorSelectedKey] = { ...cur, scale: val };
      const label = document.getElementById('touch-editor-scale-val');
      if (label) label.textContent = `${Math.round(val * 100)}%`;
      this.applyCustomLayout();
    }, { signal });

    document.getElementById('touch-editor-opacity')?.addEventListener('input', (e) => {
      if (!this.editorActive) return;
      const val = Number((e.target as HTMLInputElement).value) / 100;
      const cur = this.getOverride(this.editorSelectedKey);
      this.touchLayout[this.editorSelectedKey] = { ...cur, opacity: val };
      const label = document.getElementById('touch-editor-opacity-val');
      if (label) label.textContent = `${Math.round(val * 100)}%`;
      this.applyCustomLayout();
    }, { signal });

    document.getElementById('touch-editor-reset')?.addEventListener('click', () => {
      this.touchLayout = {};
      this.applyCustomLayout();
      this.selectEditorControl(this.editorSelectedKey);
      saveSettings({ touchLayout: {} });
    }, { signal });

    document.getElementById('touch-editor-save')?.addEventListener('click', () => {
      this.closeHudEditor();
    }, { signal });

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

  private readonly syncLoop = (now = 0): void => {
    if (this.disposed || (!this.enabled && !this.editorActive)) {
      this.rafId = 0;
      return;
    }
    this.updateVisibility();
    if (this.enabled && this.host.isMatchRunning() && now - this.lastHudSyncAt >= 66) {
      this.lastHudSyncAt = now;
      const snap = this.host.getLocalTouchHudState();
      if (snap) {
        for (let i = 0; i < 4; i++) {
          const skill = snap.skills[i];
          const cd = skill?.cooldown ?? 0;
          const { cd: cdEl, name: nameEl, btn: btnEl } = this.skillDom[i];
          if (nameEl && skill?.name && nameEl.textContent !== skill.name) {
            nameEl.textContent = skill.name;
            btnEl?.setAttribute('aria-label', skill.name);
          }
          const cdText = cd > 0.05 ? `${cd.toFixed(1)}s` : '';
          if (cdEl && cdEl.textContent !== cdText) cdEl.textContent = cdText;
          btnEl?.classList.toggle('on-cooldown', cd > 0.05);
        }
        const assistText = snap.assistCharges > 0 ? String(snap.assistCharges) : `${snap.assistNextSec}s`;
        if (this.assistMetaEl && this.assistMetaEl.textContent !== assistText) {
          this.assistMetaEl.textContent = assistText;
        }
        this.assistBtnEl?.classList.toggle('on-cooldown', snap.assistCharges <= 0);

        this.awakenBtnEl?.classList.toggle('is-ready', snap.canAwaken);
        const awakenText = snap.awakened ? 'ATIVO' : `${Math.floor(snap.storm)}%`;
        if (this.awakenMetaEl && this.awakenMetaEl.textContent !== awakenText) {
          this.awakenMetaEl.textContent = awakenText;
        }

        this.ultBtnEl?.classList.toggle('is-ready', snap.canUltimate);
        const ultText = snap.canUltimate ? 'PRONTO' : `${Math.floor(snap.storm)}%`;
        if (this.ultMetaEl && this.ultMetaEl.textContent !== ultText) {
          this.ultMetaEl.textContent = ultText;
        }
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

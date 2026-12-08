export type GraphicsQuality = 'auto' | 'high' | 'medium' | 'low';
export type ResolvedGraphicsQuality = 'high' | 'medium' | 'low';
export type TouchControlsMode = 'auto' | 'on' | 'off';

export interface GraphicsProfile {
  tier: ResolvedGraphicsQuality;
  maxPixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  postFx: boolean;
  particleScale: number;
}

export interface TouchControlOverride {
  dx: number;      // offset horizontal em px relativos ao layout padrão
  dy: number;      // offset vertical em px relativos ao layout padrão
  scale: number;   // 0.65 a 1.45
  opacity: number; // 0.30 a 1.00
}

export interface GameSettings {
  graphics: GraphicsQuality;
  reduceFlashes: boolean;
  reduceMotion: boolean;
  uiScale: number;
  haptics: boolean;
  touchMode: TouchControlsMode;
  touchScale: number;
  touchOpacity: number;
  touchLeftHanded: boolean;
  touchLayout: Record<string, TouchControlOverride>;
}

const SETTINGS_STORAGE_KEY = 'pelea_settings_v1';
const LEGACY_REDUCED_EFFECTS_KEY = 'pelea_reduced_effects_v1';

const GRAPHICS_PROFILES: Record<ResolvedGraphicsQuality, GraphicsProfile> = {
  high: {
    tier: 'high',
    maxPixelRatio: 2,
    shadows: true,
    shadowMapSize: 2048,
    postFx: true,
    particleScale: 1.0,
  },
  medium: {
    tier: 'medium',
    maxPixelRatio: 1.25,
    shadows: true,
    shadowMapSize: 1024,
    postFx: false,
    particleScale: 0.65,
  },
  low: {
    tier: 'low',
    maxPixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 512,
    postFx: false,
    particleScale: 0.38,
  },
};

export function isCoarsePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

export function prefersSystemReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function detectHardwareTier(): ResolvedGraphicsQuality {
  if (typeof window === 'undefined') return 'high';
  const cores = typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
    ? navigator.hardwareConcurrency
    : 4;
  const dpr = typeof window.devicePixelRatio === 'number' ? window.devicePixelRatio : 1;
  const minSide = Math.min(window.innerWidth || 1280, window.innerHeight || 720);
  const coarse = isCoarsePointer();

  if (coarse) {
    if (cores <= 6 || minSide <= 460 || dpr >= 2.5) return 'low';
    return 'medium';
  }
  if (cores <= 4 || minSide <= 680) return 'low';
  if (cores <= 6 || dpr > 1.5) return 'medium';
  return 'high';
}

export function resolveGraphicsProfile(quality: GraphicsQuality): GraphicsProfile {
  const tier: ResolvedGraphicsQuality = quality === 'auto' ? detectHardwareTier() : quality;
  return GRAPHICS_PROFILES[tier];
}

export function isTouchControlsActive(settings: GameSettings): boolean {
  if (settings.touchMode === 'on') return true;
  if (settings.touchMode === 'off') return false;
  return isCoarsePointer();
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function defaultSettings(): GameSettings {
  let legacyReduced = false;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      legacyReduced = window.localStorage.getItem(LEGACY_REDUCED_EFFECTS_KEY) === '1';
    }
  } catch {
    // ignore storage errors
  }
  return {
    graphics: 'auto',
    reduceFlashes: false,
    reduceMotion: legacyReduced || prefersSystemReducedMotion(),
    uiScale: 1,
    haptics: true,
    touchMode: 'auto',
    touchScale: 1,
    touchOpacity: 0.86,
    touchLeftHanded: false,
    touchLayout: {},
  };
}

function sanitizeTouchLayout(raw: unknown): Record<string, TouchControlOverride> {
  const out: Record<string, TouchControlOverride> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const item = val as Partial<TouchControlOverride>;
    const dx = typeof item.dx === 'number' && Number.isFinite(item.dx) ? clamp(item.dx, -420, 420) : 0;
    const dy = typeof item.dy === 'number' && Number.isFinite(item.dy) ? clamp(item.dy, -320, 320) : 0;
    const scale = typeof item.scale === 'number' && Number.isFinite(item.scale) ? clamp(item.scale, 0.65, 1.45) : 1;
    const opacity = typeof item.opacity === 'number' && Number.isFinite(item.opacity) ? clamp(item.opacity, 0.3, 1) : 1;
    out[key] = { dx, dy, scale, opacity };
  }
  return out;
}

function sanitizeSettings(raw: Partial<GameSettings> | null | undefined): GameSettings {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  const graphics: GraphicsQuality =
    raw.graphics === 'auto' || raw.graphics === 'high' || raw.graphics === 'medium' || raw.graphics === 'low'
      ? raw.graphics
      : base.graphics;
  const touchMode: TouchControlsMode =
    raw.touchMode === 'auto' || raw.touchMode === 'on' || raw.touchMode === 'off'
      ? raw.touchMode
      : base.touchMode;
  return {
    graphics,
    reduceFlashes: typeof raw.reduceFlashes === 'boolean' ? raw.reduceFlashes : base.reduceFlashes,
    reduceMotion: typeof raw.reduceMotion === 'boolean' ? raw.reduceMotion : base.reduceMotion,
    uiScale: typeof raw.uiScale === 'number' && Number.isFinite(raw.uiScale) ? clamp(raw.uiScale, 0.85, 1.25) : base.uiScale,
    haptics: typeof raw.haptics === 'boolean' ? raw.haptics : base.haptics,
    touchMode,
    touchScale: typeof raw.touchScale === 'number' && Number.isFinite(raw.touchScale) ? clamp(raw.touchScale, 0.8, 1.3) : base.touchScale,
    touchOpacity: typeof raw.touchOpacity === 'number' && Number.isFinite(raw.touchOpacity) ? clamp(raw.touchOpacity, 0.4, 1.0) : base.touchOpacity,
    touchLeftHanded: typeof raw.touchLeftHanded === 'boolean' ? raw.touchLeftHanded : base.touchLeftHanded,
    touchLayout: sanitizeTouchLayout(raw.touchLayout),
  };
}

const listeners = new Set<(settings: GameSettings) => void>();
let cachedSettings: GameSettings | null = null;

export function loadSettings(): GameSettings {
  if (cachedSettings) return { ...cachedSettings };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        cachedSettings = sanitizeSettings(JSON.parse(raw) as Partial<GameSettings>);
        return { ...cachedSettings };
      }
    }
  } catch {
    // fallback to defaults
  }
  cachedSettings = defaultSettings();
  return { ...cachedSettings };
}

export function applySettingsToDocument(settings: GameSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--ui-scale', settings.uiScale.toFixed(2));
  root.style.setProperty('--touch-scale', settings.touchScale.toFixed(2));
  root.style.setProperty('--touch-opacity', settings.touchOpacity.toFixed(2));
  document.body.classList.toggle('reduced-effects', settings.reduceMotion);
  document.body.classList.toggle('reduce-flashes', settings.reduceFlashes);
  document.body.classList.toggle('touch-left-handed', settings.touchLeftHanded);
}

export function saveSettings(patch: Partial<GameSettings>): GameSettings {
  const next = sanitizeSettings({ ...loadSettings(), ...patch });
  cachedSettings = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      window.localStorage.setItem(LEGACY_REDUCED_EFFECTS_KEY, next.reduceMotion ? '1' : '0');
    }
  } catch {
    // ignore storage errors
  }
  applySettingsToDocument(next);
  for (const listener of listeners) {
    listener({ ...next });
  }
  return { ...next };
}

export function resetSettings(): GameSettings {
  cachedSettings = defaultSettings();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(SETTINGS_STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_REDUCED_EFFECTS_KEY);
    }
  } catch {
    // ignore
  }
  applySettingsToDocument(cachedSettings);
  for (const listener of listeners) {
    listener({ ...cachedSettings });
  }
  return { ...cachedSettings };
}

export function onSettingsChanged(listener: (settings: GameSettings) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function triggerHaptic(durationMs: number, enabled: boolean): void {
  if (!enabled || durationMs <= 0) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(durationMs);
  } catch {
    // unsupported or blocked
  }
}

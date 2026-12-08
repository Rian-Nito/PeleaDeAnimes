/**
 * Fonte única de constantes de gameplay, game feel e câmera de combate.
 * Todos os valores são pontos de partida calibrados para 60 Hz e ajustáveis por playtest.
 */

export const SIMULATION_STEP = 1 / 60;

export const MOVEMENT_TUNING = {
  dashDuration: 0.22,
  dashCancelMinElapsed: 0.06,
  rollDuration: 0.32,
  airChaseRange: 24,
} as const;

export const PUSHBLOCK_TUNING = {
  guardCost: 20,
  cooldown: 1.2,
  pushSpeed: 22,
  blockstop: 0.04,
  maxRange: 5.5,
} as const;

export const COMBO_TUNING = {
  scalingStartHit: 4,
  scalingStep: 0.12,
  scalingFloor: 0.35,
  ultimateScalingFloor: 0.65,
  antiInfiniteHits: 20,
  antiInfiniteSeconds: 9.0,
  globalSkillLockBase: 0.90,
  globalSkillLockConfirmed: 0.42,
} as const;

export const SUPPORT_TUNING = {
  rechargeSeconds: 13,
  activeDuration: 2.5,
  maxDistance: 26,
  chargeLimit: 2,
  holdSwitchSeconds: 0.22,
  switchNeutralCooldown: 1.6,
  switchComboCooldown: 2.0,
  switchNeutralRechargeDelay: 1.2,
  switchComboRechargeDelay: 1.5,
} as const;

export const SWITCH_DASH_TUNING = {
  duration: 0.34,
  speed: 40,
  invulnSeconds: 0.14,
  hitboxRadius: 1.15,
  damage: 36,
  guardDamage: 14,
  hitstun: 0.58,
  knockback: 2.2,
  hitstop: 0.055,
  fovKick: 7,
  shake: 0.28,
  postHitRecovery: 0.04,
} as const;

/**
 * Escada de impacto por etapa do M1 (etapas 1, 2, 3, 4/Finisher) inspirada na
 * leitura rítmica de 4-6f observada no Hinokami Chronicles 2.
 */
export const M1_FEEL_TUNING = {
  hitstopByStep: [0.065, 0.065, 0.082, 0.115] as readonly [number, number, number, number],
  fovKickByStep: [1.5, 1.5, 2.5, 5.0] as readonly [number, number, number, number],
  shakeByStep: [0.10, 0.12, 0.18, 0.30] as readonly [number, number, number, number],
  hitFlashSeconds: 0.075,
  hitRecoilSeconds: 0.14,
  impactStarDuration: 0.09,
} as const;

export const CAMERA_FLANK_TUNING = {
  closeRangeThreshold: 6.5,
  comboCameraHold: 0.55,
  closeFlankOffset: 3.1,
  closePullIn: 0.65,
} as const;

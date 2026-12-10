/**
 * Fonte única de constantes de gameplay, game feel e câmera de combate.
 * Todos os valores são pontos de partida calibrados para 60 Hz e ajustáveis por playtest.
 */

export const SIMULATION_STEP = 1 / 60;

export const MOVEMENT_TUNING = {
  locomotion: {
    inputDeadzone: 0.032,
    groundAccelerationRate: 24,
    groundReversalRate: 32,
    groundBrakeRate: 20,
    groundTurnRate: 24,
    airSpeedMultiplier: 0.32,
    airSteeringRate: 3,
    groundDragRate: 10,
    airDragRate: 2.8,
  },
  jump: {
    launchSpeed: 16.2,
    gravity: -34,
    suspendedGravityMultiplier: 0.35,
  },
  dash: {
    duration: 0.22,
    cancelMinElapsed: 0.06,
    cooldown: 1.05,
    awakenedCooldown: 0.75,
    cancelStormCost: 10,
    inputDeadzone: 0.1,
    lateralInputThreshold: 0.5,
    forwardInputMinDot: 0.8,
    freeForwardCone: 35 * Math.PI / 180,
    trackingBreakAngle: 70 * Math.PI / 180,
    trackingTurnRate: 240 * Math.PI / 180,
    trackingMinSpeedMultiplier: 0.4,
    sidestepSpeed: 30,
    directionalSpeed: 33,
    forwardSpeed: 34,
    cancelSpeed: 38,
    invulnerability: 0.14,
    guardCancelVelocityMultiplier: 0.35,
    targetGap: 1.42,
    offensiveContactDelay: 0.035,
    offensiveContactEndRemaining: 0.04,
    blockedRecovery: 0.24,
    blockedRecoilSpeed: 7,
    airChaseRange: 24,
    launchedTargetMinHeight: 2.2,
    airChaseSuspension: 0.35,
    airChaseMinTimeRemaining: 0.055,
    airChaseMinVerticalSpeed: -36,
    airChaseMaxVerticalSpeed: 38,
    airM1Buffer: 0.15,
    rawAirM1MinStartup: 10 / 60,
    rawAirM1MinTimeFromDash: 17 / 60,
    followupMaxRange: 3.1,
    followupMaxHeightGap: 1.3,
  },
  roll: {
    duration: 0.32,
    speed: 25,
    inputDeadzone: 0.1,
    maxTowardTargetDot: 0.35,
    invulnerability: 0.1,
    dragRate: 2.15,
  },
} as const;

export const DASH_FEEL_TUNING = {
  trailDistance: 1.65,
  trailLimit: 4,
  minTrailSpeed: 12,
  fov: { ground: 4, air: 6, opponentWeight: 0.4, rise: 15, release: 9, fullSpeed: 30 },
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
  m1Buffer: 0.25,
  authoredCancelBufferGrace: 0.1,
  cancelBuffer: 0.30,
  skillM1Buffer: 0.35,
  skillM1Recovery: 0.18,
  skillCancelRecovery: 0.28,
  globalSkillLockBase: 0.90,
  globalSkillLockConfirmed: 0.42,
} as const;

export const M1_TRACKING_TUNING = {
  freeCameraEntryTurn: Math.PI / 6,
  unconfirmedChainTurn: Math.PI * 16 / 180,
  startupTurn: Math.PI / 12,
  startupTurnRate: 2.4,
  breakAngle: Math.PI * 70 / 180,
  engageRangeMultiplier: 1.65,
  confirmed: {
    maxTurn: Math.PI / 10,
    turnRate: 120 * Math.PI / 180,
    maxDistance: 3.8,
    maxHeightGap: 1.25,
    desiredDistance: 1.85,
    catchUpSpeed: 1.8,
  },
} as const;

export const SUPPORT_TUNING = {
  rechargeSeconds: 13,
  activeDuration: 2.5,
  maxDistance: 26,
  chargeLimit: 2,
  holdSwitchSeconds: 0.16,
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
  hitFlashIntensity: 0.24,
  guardPulseBaseOpacity: 0.23,
  guardPulsePeakAddition: 0.18,
  impactStarDuration: 0.09,
} as const;

export const GRAB_CAMERA_TUNING = {
  enterRate: 12,
  exitRate: 7,
  releaseMinWeight: 0.35,
  reducedMotionWeight: 0.45,
  lookHeight: 1.6,
  gapPullback: 0.36,
  liftTracking: 0.5,
} as const;

export const CAMERA_FLANK_TUNING = {
  closeRangeThreshold: 6.5,
  closeNeutralWeight: 0.25,
  comboCameraHold: 0.32,
  airborneLookBias: 0.16,
  airborneLookBiasLimit: 0.85,
  closeFlankOffset: 3.1,
  closePullIn: 0.65,
} as const;

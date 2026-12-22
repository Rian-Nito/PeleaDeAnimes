import type { Fighter } from './fighter';

const RECOVERY_ESTIMATE = 0.32;
const STAGGER_ESTIMATE = 0.42;
const KNOCKDOWN_ESTIMATE = 0.48;

export function observablePhase(fighter: Fighter) {
  return fighter.actionRecovery > 0 ? 'recovery' : fighter.state;
}

export function observeOpponent(fighter: Fighter, phaseAge = 0) {
  const { state } = fighter;
  const phase = observablePhase(fighter);
  const stunned = state === 'hitstun' || state === 'knockdown';
  return {
    state,
    position: fighter.position,
    velocity: fighter.velocity,
    onGround: fighter.onGround,
    isBlocking: fighter.isBlocking,
    guard: fighter.guard,
    hp: fighter.hp,
    maxHp: fighter.maxHp,
    combatScale: fighter.combatScale,
    hurtboxScale: fighter.hurtboxScale,
    arenaRadius: fighter.arenaRadius,
    protectedPose: state === 'getup' || state === 'roll' || state === 'awakening' || state === 'ultimate' || state === 'captured',
    attackBeat: state === 'attack' ? fighter.comboStep : 0,
    swinging: state === 'attack' && !fighter.attackHitDone,
    recovering: phase === 'recovery',
    recovery: phase === 'recovery' ? Math.max(0, RECOVERY_ESTIMATE - phaseAge) : 0,
    stagger: stunned ? Math.max(0, (state === 'knockdown' ? KNOCKDOWN_ESTIMATE : STAGGER_ESTIMATE) - phaseAge) : 0,
  };
}

export type ObservedOpponent = ReturnType<typeof observeOpponent>;
export type ObservedAction = '' | 'attack' | 'skill' | 'dash' | 'grab' | 'ultimate' | 'projectile' | 'recovery';

export function readAction(target: ObservedOpponent, incoming: boolean, distance: number): ObservedAction {
  if (incoming) return 'projectile';
  if (target.recovering) return 'recovery';
  if (distance > 7) return '';
  switch (target.state) {
    case 'attack': return target.swinging ? 'attack' : '';
    case 'skill':
    case 'dash':
    case 'grab':
    case 'ultimate': return target.state;
    default: return '';
  }
}

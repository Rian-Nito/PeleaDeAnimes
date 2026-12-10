import { SIMULATION_STEP } from '../combat/combatTuning';
import type { Fighter } from '../combat/fighter';
import type { ActionState } from '../types';

type DashContact = 'hit' | 'blocked' | 'parried' | 'ignored';

export type LabDashEvent =
  | { type: 'start'; offensive: boolean }
  | { type: 'step' }
  | { type: 'contact'; result: DashContact }
  | { type: 'm1' };

const stateLabels: Record<ActionState, string> = {
  idle: 'Parado', move: 'Movendo', jump: 'No ar', dash: 'Dash', roll: 'Rolagem',
  attack: 'Ataque', skill: 'Habilidade', ultimate: 'Ultimate', awakening: 'Despertar',
  block: 'Guarda', hitstun: 'Atordoado', knockdown: 'Queda', getup: 'Levantando',
  grab: 'Agarrão', captured: 'Capturado',
};

const contactLabels: Record<DashContact, string> = {
  hit: 'Acerto', blocked: 'Bloqueado', parried: 'Defesa perfeita', ignored: 'Contato sem efeito',
};

interface DashTrace {
  fighter: Fighter;
  startedAt: number;
  ticks: number;
  endedAt?: number;
  lastStep?: number;
  contactTick?: number;
  offensive: boolean;
  horizontalTravel: number;
  peakSpeed: number;
  x: number;
  z: number;
  startGap: string;
  endGap: string;
  contact?: DashContact;
  exit?: string;
  firstGuard?: number;
  firstM1?: number;
}

function gap(fighter: Fighter, target: Fighter): string {
  const horizontal = Math.hypot(target.position.x - fighter.position.x, target.position.z - fighter.position.z);
  const vertical = target.position.y - fighter.position.y;
  return `${horizontal.toFixed(2)} u H / ${vertical.toFixed(2)} u V`;
}

function frames(seconds: number): number {
  return Math.max(0, Math.ceil(seconds / SIMULATION_STEP - 1e-8));
}

function actionLabel(fighter: Fighter, opponent: Fighter): string {
  const horizontal = Math.hypot(fighter.velocity.x, fighter.velocity.z).toFixed(1);
  const vertical = fighter.velocity.y.toFixed(1);
  const recovery = fighter.canAct()
    ? fighter.blockstunRemaining
    : Math.max(fighter.stateTimer, fighter.actionRecovery);
  const guard = fighter.canStartGuard() ? 'sim' : '—';
  const m1 = fighter.canStartM1(opponent) ? 'sim' : '—';
  return `P${fighter.slotIndex + 1} ${stateLabels[fighter.state]} · ${horizontal} H / ${vertical} V u/s · trava ${frames(recovery)}f · guarda ${guard} · M1 ${m1}`;
}

export class LabMovement {
  private tick = 0;
  private dash?: DashTrace;

  recordDash(fighter: Fighter, opponent: Fighter, event: LabDashEvent) {
    if (event.type === 'start') {
      const distance = gap(fighter, opponent);
      this.dash = {
        fighter, startedAt: this.tick, ticks: 0, offensive: event.offensive,
        horizontalTravel: 0, peakSpeed: 0, x: fighter.position.x, z: fighter.position.z,
        startGap: distance, endGap: distance,
      };
      return;
    }

    const dash = this.dash;
    if (!dash || dash.fighter !== fighter || dash.endedAt !== undefined) return;
    if (event.type === 'contact') {
      dash.contact = event.result;
      dash.contactTick = this.tick + 1;
      dash.endGap = gap(fighter, opponent);
    } else if (event.type === 'm1') {
      dash.firstM1 ??= this.tick + 1 - dash.startedAt;
    } else {
      const { x, z } = fighter.position;
      const traveled = Math.hypot(x - dash.x, z - dash.z);
      dash.horizontalTravel += traveled;
      dash.peakSpeed = Math.max(dash.peakSpeed, traveled / SIMULATION_STEP);
      dash.x = x;
      dash.z = z;
      dash.lastStep = this.tick + 1;
    }
  }

  finishTick(fighter: Fighter, opponent: Fighter) {
    this.tick++;
    const dash = this.dash;
    if (!dash || dash.fighter !== fighter) return;
    if (dash.firstGuard === undefined && fighter.canStartGuard()) dash.firstGuard = this.tick - dash.startedAt;
    if (dash.firstM1 === undefined && fighter.canStartM1(opponent)) dash.firstM1 = this.tick - dash.startedAt;
    if (dash.endedAt !== undefined) return;

    if (dash.lastStep === this.tick || dash.contactTick === this.tick) dash.ticks++;
    if (dash.lastStep === this.tick || fighter.state === 'dash') dash.endGap = gap(fighter, opponent);
    if (fighter.state === 'dash') return;

    dash.endedAt = this.tick;
    if (dash.contact) dash.exit = contactLabels[dash.contact];
    else if (fighter.state === 'hitstun' || fighter.state === 'knockdown' || fighter.state === 'captured') {
      dash.exit = 'Interrompido';
    } else if (dash.lastStep !== this.tick) dash.exit = 'Cancelado';
    else dash.exit = dash.offensive ? 'Errou' : 'Sem ataque';
  }

  movementLines(p1: Fighter, p2: Fighter): string[] {
    return [actionLabel(p1, p2), actionLabel(p2, p1), `Distância P1 → P2 · ${gap(p1, p2)}`];
  }

  dashLines(): string[] {
    const dash = this.dash;
    if (!dash) return ['Dash P1 · Aguardando dash'];
    const elapsed = dash.ticks;
    const first = (frame?: number) => frame === undefined ? '—' : `${frame}f`;
    const result = dash.exit ?? (dash.contact ? contactLabels[dash.contact] : 'Em curso');
    return [
      `Dash P1 · ${result} · ${elapsed}f (${Math.round(elapsed * SIMULATION_STEP * 1000)} ms)`,
      `Percurso ${dash.horizontalTravel.toFixed(2)} u · pico H ${dash.peakSpeed.toFixed(1)} u/s`,
      `Distância inicial ${dash.startGap}`,
      `Distância ${dash.endedAt === undefined ? 'atual' : 'final'} ${dash.endGap}`,
      `Desde o início · 1ª guarda ${first(dash.firstGuard)} · 1º M1 ${first(dash.firstM1)}`,
    ];
  }
}

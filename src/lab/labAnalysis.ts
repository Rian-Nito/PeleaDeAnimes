import type { Fighter } from '../combat/fighter';

export interface LabContact {
  result: 'hit' | 'block';
  damage: number;
  scaling?: number;
  guardDamage?: number;
  startup?: number;
  active?: number;
  step?: number;
  actionElapsed?: number;
}

export type LabMetric = 'contact' | 'combo' | 'gap' | 'timing' | 'recovery' | 'advantage' | 'resources' | 'movement' | 'dash';

export class LabAnalysis {
  private tick = 0;
  private firstTick = 0;
  private lastTick = 0;
  private attackerFree: number | undefined;
  private defenderFree: number | undefined;
  private attacker: Fighter | undefined;
  private defender: Fighter | undefined;
  private startStorm = 0;
  private startCharges = 0;
  private currentStorm = 0;
  private currentCharges = 0;
  private stages = new Set<number>();
  private comboOpen = false;
  private gap = 0;
  private hits = 0;
  private damage = 0;
  private best = 0;
  private latest?: LabContact;
  private lastAttackElapsed = 0;
  private advantage?: number;
  private recovery?: number;
  private stun?: number;

  beginTick(storm: number, charges: number) {
    this.tick++;
    if (!this.comboOpen || this.defenderFree === undefined) {
      this.currentStorm = storm;
      this.currentCharges = charges;
    }
  }

  contact(attacker: Fighter, defender: Fighter, info: LabContact) {
    const previousGap = !this.comboOpen || this.defenderFree === undefined ? 0 : Math.max(0, this.tick - this.defenderFree + 1);
    if (this.comboOpen && this.hits > 0) this.gap = Math.max(this.gap, previousGap);
    if (info.result === 'hit') {
      if (!this.comboOpen || previousGap > 0) {
        this.hits = 0;
        this.damage = 0;
        this.firstTick = this.tick;
        this.startStorm = this.currentStorm;
        this.startCharges = this.currentCharges;
        this.stages.clear();
        this.gap = Math.max(0, previousGap);
      }
      this.comboOpen = true;
      this.hits++;
      this.damage += info.damage;
      this.best = Math.max(this.best, this.damage);
      if (info.step !== undefined && info.actionElapsed !== undefined) {
        this.stages.add(this.tick - Math.round(info.actionElapsed * 60));
      }
      this.lastTick = this.tick;
    } else {
      this.comboOpen = false;
    }
    this.attacker = attacker;
    this.defender = defender;
    this.attackerFree = this.defenderFree = undefined;
    this.advantage = this.recovery = this.stun = undefined;
    this.latest = info;
    this.lastAttackElapsed = info.actionElapsed ?? 0;
  }

  finishTick(storm: number, charges: number) {
    if (this.comboOpen && this.defenderFree === undefined) {
      this.currentStorm = storm;
      this.currentCharges = charges;
    }
    // Availability between simulation ticks is what matters for the next input.
    if (this.attacker && this.latest?.step !== undefined && this.attackerFree === undefined) {
      const { state, comboStep, attackElapsed } = this.attacker;
      if ((state === 'attack' && (comboStep !== this.latest.step || attackElapsed < this.lastAttackElapsed - 1e-6)) ||
        state === 'skill' || state === 'dash' || state === 'ultimate' || state === 'awakening') {
        this.attacker = undefined;
      } else if (state === 'attack') this.lastAttackElapsed = attackElapsed;
    }
    if (this.attacker && this.attacker.canAct() && !this.attacker.inBlockstun && this.attackerFree === undefined) {
      this.attackerFree = this.tick + 1;
      this.recovery = this.attackerFree - this.lastContactTick;
    }
    if (this.defender && this.defender.canAct() && !this.defender.inBlockstun && this.defenderFree === undefined) {
      this.defenderFree = this.tick + 1;
      this.stun = this.defenderFree - this.lastContactTick;
    }
    if (this.attackerFree !== undefined && this.defenderFree !== undefined) {
      this.advantage = this.defenderFree - this.attackerFree;
      if (this.tick - this.defenderFree > 45) this.comboOpen = false;
    }
  }

  private lastContactTick = 0;

  record(attacker: Fighter, defender: Fighter, info: LabContact) {
    this.lastContactTick = this.tick;
    this.contact(attacker, defender, info);
  }

  get metrics(): Partial<Record<LabMetric, string>> {
    if (!this.latest) return {};
    const hit = this.latest;
    const frames = (value?: number) => value === undefined ? '—' : value + 'f';
    const signed = (value: number) => (value > 0 ? '+' : '') + value;
    const result = hit.result === 'block' ? 'Bloqueio' : 'Acerto';
    return {
      contact: result + ' · ' + hit.damage + ' dano' + (hit.scaling === undefined ? '' : ' · escala ' + Math.round(hit.scaling * 100) + '%'),
      combo: this.hits + (this.hits === 1 ? ' impacto' : ' impactos') + ' · ' + this.stages.size + (this.stages.size === 1 ? ' etapa M1 ' : ' etapas M1 ') + '· ' + this.damage + ' dano (máx. ' + this.best + ')',
      gap: 'Intervalo dos impactos ' + Math.max(0, this.lastTick - this.firstTick) + 'f · gap observado ' + (this.gap ? this.gap + 'f' : '—'),
      timing: 'Startup ' + frames(hit.startup) + ' · ativo ' + frames(hit.active),
      recovery: 'Do contato ao controle ' + frames(this.recovery) + ' / ' + frames(this.stun),
      advantage: 'Vantagem observada ' + (this.advantage === undefined ? '—' : signed(this.advantage) + 'f') +
        ' · guarda ' + (hit.guardDamage ?? '—'),
      resources: 'Saldo da sequência · Storm ' + signed(Math.round(this.currentStorm - this.startStorm)) +
        ' · Q ' + Math.max(0, this.startCharges - this.currentCharges) + ' gastas',
    };
  }

  get summary(): string {
    return Object.values(this.metrics).join('\n') || 'Aguardando contato';
  }
}

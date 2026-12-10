import type { ComboHitEvent, ComboStepData } from '../types';

export interface ScheduledHit {
  definition: ComboHitEvent;
  start: number;
  end: number;
  share: number;
  budgetStart: number;
  dominant: boolean;
  attempted: boolean;
  consumed: boolean;
}

const LEGACY_HIT: ComboHitEvent = { id: 'legacy', at: 0, weight: 1 };
const TIME_EPSILON = 1e-8;

export class AttackTimeline {
  private readonly events: ScheduledHit[];
  public readonly authored: boolean;
  public hitstunUntil: number | undefined;
  public blocked = false;
  public lastContactBlocked = false;
  public lastConfirmedEvent?: string;
  public confirmedContacts = 0;

  public constructor(hits: readonly ComboHitEvent[] | undefined, startup: number, duration: number) {
    this.authored = hits !== undefined;
    const definitions = [...(hits ?? [LEGACY_HIT])].sort((a, b) => a.at - b.at);
    const weight = definitions.reduce((sum, event) => sum + event.weight, 0);
    if (!definitions.length || !Number.isFinite(weight) || weight <= 0 ||
      new Set(definitions.map((event) => event.id)).size !== definitions.length ||
      definitions.some((event) => !event.id || !Number.isFinite(event.at) || event.at < 0 ||
        event.at > 1 || event.weight <= 0 ||
        (event.activeFor !== undefined && (!Number.isFinite(event.activeFor) || event.activeFor < 0)))) {
      throw new Error('Invalid combo step hit timeline');
    }
    let budgetStart = 0;
    this.events = definitions.map((definition, index) => {
      const start = startup + Math.max(0, duration - startup) * definition.at;
      const share = definition.weight / weight;
      const event = {
        definition, start, share, budgetStart,
        end: Math.min(duration, start + (definition.activeFor ?? 0)),
        dominant: index === definitions.length - 1,
        attempted: false,
        consumed: false,
      };
      budgetStart += share;
      return event;
    });
  }

  public get finished(): boolean {
    return this.events.every((event) => event.consumed);
  }

  public isActiveAt(elapsed: number): boolean {
    return this.events.some(event => !event.consumed &&
      elapsed + TIME_EPSILON >= event.start && (!event.attempted || elapsed <= event.end + TIME_EPSILON));
  }

  public eventEnd(id: string): number | undefined {
    return this.events.find((event) => event.definition.id === id)?.end;
  }

  public advance(elapsed: number, resolve: (event: ScheduledHit, firstSample: boolean) => boolean, canContinue: () => boolean) {
    for (const event of this.events) {
      if (!canContinue()) break;
      if (event.consumed || elapsed + TIME_EPSILON < event.start) continue;
      const firstSample = !event.attempted;
      event.attempted = true;
      const inWindow = firstSample || elapsed <= event.end + TIME_EPSILON;
      event.consumed = !inWindow || resolve(event, firstSample) || elapsed >= event.end - TIME_EPSILON;
    }
  }
}

export function impactPortion(total: number, event: Pick<ScheduledHit, 'budgetStart' | 'share'>): number {
  return Math.round(total * (event.budgetStart + event.share)) - Math.round(total * event.budgetStart);
}

export function sampleAttackMotion(keys: NonNullable<ComboStepData['motion']>, progress: number) {
  let previous = { at: 0, forward: 0, side: 0 };
  for (const key of keys) {
    if (progress < key.at) {
      const fraction = (progress - previous.at) / (key.at - previous.at);
      const t = key.ease === 'smooth' ? fraction * fraction * (3 - 2 * fraction) : fraction;
      return { forward: previous.forward + (key.forward - previous.forward) * t,
        side: previous.side + (key.side - previous.side) * t };
    }
    previous = key;
  }
  return previous;
}

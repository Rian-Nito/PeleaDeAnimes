import type { BoxId } from '../cosmetics/multiverseLoot';
import type { TowerStage } from '../towers/types';
import type { FighterConfig, FighterId } from '../types';
import { cycleIndex, profileDay, validDay } from './localProfile';

type Reward = { xp: number; box?: BoxId };
export type Mission = { label: string; reward: Reward };

export const DAILY_MISSIONS = {
  fights: { label: 'Conclua 3 lutas contra a IA', goal: 3, reward: { xp: 75 } },
  wins: { label: 'Vença 2 lutas contra a IA', goal: 2, reward: { xp: 100 } },
  expedition: { label: 'Vença uma etapa do Multiverso', goal: 1, reward: { xp: 0, box: 'bronze' } },
} as const satisfies Record<string, Mission & { goal: number }>;
export type DailyId = keyof typeof DAILY_MISSIONS;
const dailyIds = Object.keys(DAILY_MISSIONS) as DailyId[];
type DailyVariant = 'wins' | 'grabs';

export interface MissionProgress {
  day: string;
  daily: Record<DailyId, number>;
  variant: DailyVariant;
  previous?: { day: string; daily: MissionProgress['daily']; variant: DailyVariant };
  stageBonuses: Record<string, true>;
}

type MissionStage = Pick<TowerStage, 'stageNumber' | 'isFinalBoss'>;
export type StageMission = Mission & { goal: number } & (
  { kind: 'grab' } | { kind: 'skill'; fighterId: FighterId; skillIds: readonly string[] }
);
export type MissionCast = { round: number; skillId?: string };

export const signatureSkills: Record<FighterId, readonly string[]> = {
  gojo: ['red'], whitebeard: ['air_shatter', 'conqueror_haki'],
  simon: ['core_throw', 'spiral_boomerang'], itadori: ['divergent_fist', 'dismantle'],
  gyro: ['guided_spin'], sasuke: ['hebi_chidori', 'hebi_onyx'],
};

export function stageMission(stage: MissionStage, fighter: FighterConfig): StageMission {
  const skillChallenge = stage.isFinalBoss || stage.stageNumber % 2 === 0;
  const goal = stage.isFinalBoss || stage.stageNumber < 3 ? 2 : 3;
  if (!skillChallenge) return {
    kind: 'grab', goal, label: `Vença um round acertando ${goal} agarrões`,
    reward: { xp: stage.stageNumber < 3 ? 65 : 75 },
  };
  const skillIds = signatureSkills[fighter.id];
  const names = skillIds.map(id => [...fighter.skills, ...(fighter.awakenedSkills ?? [])].find(skill => skill.id === id)!.name);
  return {
    kind: 'skill', fighterId: fighter.id, skillIds, goal,
    label: `Vença um round com ${goal} acertos de ${names.join(' ou ')}`,
    reward: stage.isFinalBoss ? { xp: 0, box: 'silver' } : { xp: 85 },
  };
}

export function stageMissionKey(world: string, stage: MissionStage): string {
  return `${world}:${stage.stageNumber}`;
}

export class RoundMissionProgress {
  private hits = 0;
  private readonly casts = new Set<MissionCast>();
  completed = false;

  constructor(readonly mission: StageMission) {}

  get count() { return this.completed ? this.mission.goal : this.hits; }

  recordHit(round: number, grab: boolean, cast?: MissionCast) {
    if (this.completed || this.hits >= this.mission.goal) return;
    if (this.mission.kind === 'grab' ? !grab : !cast || cast.round !== round || this.casts.has(cast)) return;
    if (cast) this.casts.add(cast);
    this.hits++;
  }

  finishRound(won: boolean) {
    this.completed ||= won && this.hits >= this.mission.goal;
    this.hits = 0;
    this.casts.clear();
  }
}

export function dailyMissions(variant: DailyVariant): Record<DailyId, Mission & { goal: number }> {
  return variant === 'wins' ? DAILY_MISSIONS : {
    ...DAILY_MISSIONS, wins: { label: 'Acerte 3 agarrões contra a IA', goal: 3, reward: { xp: 100 } },
  };
}

export function readMissionProgress(raw?: Partial<MissionProgress>, now = new Date()): MissionProgress {
  const today = profileDay(now);
  const savedDay = validDay(raw?.day) ? raw.day : '';
  const day = savedDay >= today ? savedDay : today;
  const variant = savedDay === day ? (raw?.variant === 'grabs' ? 'grabs' : 'wins')
    : cycleIndex(day) % 2 === 0 ? 'wins' : 'grabs';
  const normalize = (source: Partial<MissionProgress['daily']> | undefined, type: DailyVariant) => {
    const daily = { fights: 0, wins: 0, expedition: 0 };
    const definitions = dailyMissions(type);
    for (const id of dailyIds) {
      const value = source?.[id];
      if (typeof value === 'number' && Number.isFinite(value)) {
        daily[id] = Math.max(0, Math.min(definitions[id].goal, Math.floor(value)));
      }
    }
    return daily;
  };
  const old = savedDay && savedDay < day ? { day: savedDay, daily: raw?.daily, variant: raw?.variant } : raw?.previous;
  const oldVariant: DailyVariant = old?.variant === 'grabs' ? 'grabs' : 'wins';
  const previous = old && validDay(old.day) && cycleIndex(day) - cycleIndex(old.day) === 1
    ? { day: old.day, variant: oldVariant, daily: normalize(old.daily, oldVariant) } : undefined;
  const stageBonuses = Object.fromEntries(Object.entries(raw?.stageBonuses ?? {})
    .filter(([key, value]) => /^tower_[a-z0-9_]+:[1-9]\d*$/.test(key) && value === true));
  return { day, daily: normalize(savedDay === day ? raw?.daily : undefined, variant), variant, previous, stageBonuses };
}

export function recordMissions(progress: MissionProgress, won: boolean,
  expedition?: { world: string; stage: MissionStage; mission: StageMission; completed: boolean }, now = new Date(),
  options?: { grabs?: number; startedAt?: number; eligible?: boolean }) {
  const next = readMissionProgress(progress, now);
  const dailyRewards: Mission[] = [];
  const startedAt = options?.startedAt;
  const today = profileDay(now);
  const previous = startedAt !== undefined && now.getTime() >= startedAt && now.getTime() - startedAt <= 20 * 60_000
    && next.previous?.day === profileDay(new Date(startedAt)) ? next.previous : undefined;
  const target = previous ?? next;
  const definitions = dailyMissions(target.variant);
  const increments = { fights: 1, wins: target.variant === 'grabs' ? (options?.grabs ?? 0) : Number(won), expedition: Number(won && Boolean(expedition)) };
  for (const id of dailyIds) {
    const mission = definitions[id];
    if (options?.eligible === false || today !== next.day || !increments[id] || target.daily[id] >= mission.goal) continue;
    target.daily[id] = Math.min(mission.goal, target.daily[id] + increments[id]);
    if (target.daily[id] === mission.goal) dailyRewards.push(mission);
  }
  let stageBonus: Mission | undefined;
  if (expedition?.completed) {
    const key = stageMissionKey(expedition.world, expedition.stage);
    if (!next.stageBonuses[key]) {
      next.stageBonuses[key] = true;
      stageBonus = expedition.mission;
    }
  }
  return { next, dailyRewards, stageBonus };
}

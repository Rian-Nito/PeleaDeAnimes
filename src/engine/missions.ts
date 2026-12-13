import type { BoxId } from '../cosmetics/multiverseLoot';
import type { TowerStage } from '../towers/types';
import type { FighterConfig, FighterId } from '../types';

type Reward = { xp: number; box?: BoxId };
type Mission = { label: string; reward: Reward };

export const DAILY_MISSIONS = {
  fights: { label: 'Conclua 3 lutas contra a IA', goal: 3, reward: { xp: 75 } },
  wins: { label: 'Vença 2 lutas contra a IA', goal: 2, reward: { xp: 100 } },
  expedition: { label: 'Vença uma etapa do Multiverso', goal: 1, reward: { xp: 0, box: 'bronze' } },
} as const satisfies Record<string, Mission & { goal: number }>;
type DailyId = keyof typeof DAILY_MISSIONS;
const dailyIds = Object.keys(DAILY_MISSIONS) as DailyId[];

export interface MissionProgress {
  day: string;
  daily: Record<DailyId, number>;
  stageBonuses: Record<string, true>;
}

type MissionStage = Pick<TowerStage, 'stageNumber' | 'isFinalBoss'>;
export type StageMission = Mission & { goal: number } & (
  { kind: 'grab' } | { kind: 'skill'; fighterId: FighterId; skillIds: readonly string[] }
);
export type MissionCast = { round: number };

const signatureSkills: Record<FighterId, readonly string[]> = {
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

function localDay(now: Date) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(value => String(value).padStart(2, '0')).join('-');
}

export function readMissionProgress(raw?: Partial<MissionProgress>, now = new Date()): MissionProgress {
  const day = localDay(now);
  const savedDay = typeof raw?.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.day) ? raw.day : '';
  const daily = { fights: 0, wins: 0, expedition: 0 };
  if (savedDay >= day) {
    for (const id of dailyIds) {
      const value = raw?.daily?.[id];
      if (typeof value === 'number' && Number.isFinite(value)) {
        daily[id] = Math.max(0, Math.min(DAILY_MISSIONS[id].goal, Math.floor(value)));
      }
    }
  }
  const stageBonuses = Object.fromEntries(Object.entries(raw?.stageBonuses ?? {})
    .filter(([key, value]) => /^tower_[a-z0-9_]+:[1-9]\d*$/.test(key) && value === true));
  return { day: savedDay > day ? savedDay : day, daily, stageBonuses };
}

export function recordMissions(progress: MissionProgress, won: boolean,
  expedition?: { world: string; stage: MissionStage; mission: StageMission; completed: boolean }, now = new Date()) {
  const next = readMissionProgress(progress, now);
  const dailyRewards: Mission[] = [];
  const increments = { fights: true, wins: won, expedition: won && Boolean(expedition) };
  for (const id of dailyIds) {
    const mission = DAILY_MISSIONS[id];
    if (!increments[id] || next.daily[id] >= mission.goal) continue;
    next.daily[id]++;
    if (next.daily[id] === mission.goal) dailyRewards.push(mission);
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

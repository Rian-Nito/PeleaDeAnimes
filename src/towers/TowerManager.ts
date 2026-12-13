import { Difficulty, FighterId, TowerModifierId } from '../types';
import {
  expandLegacyRewards,
  getLevelInfo,
  grantCosmeticRewards,
  PlayerProgression,
  saveProgression,
} from '../engine/progression';
import type { BoxId } from '../cosmetics/multiverseLoot';
import { MAX_LOCAL_XP } from '../engine/localProfile';
import { getTowerById, TOWER_MODIFIERS } from './catalog';
import {
  TowerDefinition,
  TowerModifier,
  TowerRunState,
  TowerStage,
} from './types';

export interface StageClearRewardSummary {
  newlyUnlockedGearIds: string[];
  alreadyUnlockedGearIds: string[];
  newlyUnlockedSkin?: TowerDefinition['rewardSkin'];
  bonusXpEarned: number;
  leveledUp: boolean;
  newLevel: number;
  towerCompleted: boolean;
  box: BoxId;
}

const TOWER_BOXES: Readonly<Record<string, BoxId>> = {
  tower_gojo_cyber: 'gold',
  tower_simon_gold: 'silver',
  tower_itadori_grade: 'epic',
  tower_magal_iron: 'legendary',
  tower_hebi: 'silver',
};

export const getTowerCompletionBox = (towerId: string): BoxId => TOWER_BOXES[towerId] ?? 'bronze';

export class TowerManager {
  private activeRun: TowerRunState | null = null;

  public getActiveRun(): TowerRunState | null {
    return this.activeRun ? { ...this.activeRun } : null;
  }

  public getCurrentTower(): TowerDefinition | null {
    if (!this.activeRun) return null;
    return getTowerById(this.activeRun.towerId) ?? null;
  }

  public getCurrentStage(): TowerStage | null {
    const tower = this.getCurrentTower();
    if (!tower || !this.activeRun) return null;
    const stage = tower.stages[this.activeRun.currentStageIndex];
    return stage ? { ...stage, modifierId: this.activeRun.activeModifierId } : null;
  }

  private rollModifier(tower: TowerDefinition, stage: TowerStage): TowerStage['modifierId'] {
    const pool = tower.modifierPool?.length ? tower.modifierPool : [stage.modifierId];
    return pool[Math.floor(Math.random() * pool.length)] ?? stage.modifierId;
  }

  public getCurrentModifier(): TowerModifier {
    const stage = this.getCurrentStage();
    if (!stage) return TOWER_MODIFIERS.none;
    return TOWER_MODIFIERS[stage.modifierId] ?? TOWER_MODIFIERS.none;
  }

  public startRun(towerId: string, rotationXpMultiplier = 1, playerModifierId?: TowerModifierId): {
    run: TowerRunState;
    stage: TowerStage;
    modifier: TowerModifier;
  } {
    const tower = getTowerById(towerId);
    if (!tower || tower.stages.length === 0) {
      throw new Error(`Torre "${towerId}" não encontrada ou sem andares configurados.`);
    }

    this.activeRun = {
      towerId: tower.id,
      currentStageIndex: 0,
      activeModifierId: this.rollModifier(tower, tower.stages[0]),
      playerModifierId,
      winsInRun: 0,
      attemptsUsed: 1,
      completed: false,
      claimedGearIds: [],
      bonusXpAwarded: 0,
      rotationXpMultiplier: Math.max(1, rotationXpMultiplier),
    };

    const stage = this.getCurrentStage();
    if (!stage) throw new Error(`Torre "${tower.id}" não possui primeiro andar válido.`);
    return {
      run: { ...this.activeRun },
      stage,
      modifier: this.getCurrentModifier(),
    };
  }

  public retryCurrentStage(): {
    run: TowerRunState;
    stage: TowerStage;
    modifier: TowerModifier;
  } | null {
    if (!this.activeRun) return null;
    const stage = this.getCurrentStage();
    if (!stage) return null;

    this.activeRun.attemptsUsed++;
    return {
      run: { ...this.activeRun },
      stage,
      modifier: this.getCurrentModifier(),
    };
  }

  public clearRun(): void {
    this.activeRun = null;
  }

  /**
   * Chamado quando o jogador vence o andar atual.
   * Se não for o último andar, avança para o próximo estágio.
   * Se for o último andar (Luta Final), desbloqueia as peças da torre e concede XP bônus!
   */
  public completeCurrentStage(progression: PlayerProgression, deferSave = false): {
    nextStage: TowerStage | null;
    rewardSummary: StageClearRewardSummary | null;
  } {
    if (!this.activeRun || this.activeRun.completed) return { nextStage: null, rewardSummary: null };
    const tower = this.getCurrentTower();
    if (!tower) return { nextStage: null, rewardSummary: null };

    this.activeRun.winsInRun++;
    const isLastStage = this.activeRun.currentStageIndex >= tower.stages.length - 1;

    if (!isLastStage) {
      this.activeRun.currentStageIndex++;
      const next = tower.stages[this.activeRun.currentStageIndex];
      if (next) this.activeRun.activeModifierId = this.rollModifier(tower, next);
      return {
        nextStage: tower.stages[this.activeRun.currentStageIndex] ?? null,
        rewardSummary: null,
      };
    }

    // Luta Final vencida — concede recompensas da Torre!
    const prevLevel = getLevelInfo(progression.xp).level;
    const newlyUnlockedGearIds: string[] = [];
    const alreadyUnlockedGearIds: string[] = [];

    const originalOwned = new Set(progression.unlockedGearIds);
    for (const gearId of expandLegacyRewards(tower.rewardGearIds)) {
      if (!progression.unlockedGearIds.includes(gearId)) {
        progression.unlockedGearIds.push(gearId);
        newlyUnlockedGearIds.push(gearId);
      } else {
        alreadyUnlockedGearIds.push(gearId);
      }
    }

    const newlyUnlockedSkin = tower.rewardSkin && !progression.unlockedSkins.includes(tower.rewardSkin)
      ? tower.rewardSkin
      : undefined;
    if (newlyUnlockedSkin) progression.unlockedSkins.push(newlyUnlockedSkin);

    // A caixa pode ser conquistada novamente. O XP de conclusão é um marco permanente.
    const firstClear = !progression.profile.clears.includes(tower.id);
    const duplicateBonusXp = tower.rewardGearIds.filter(id => originalOwned.has(id)).length * 45;
    const bonusXpEarned = firstClear ? Math.min(MAX_LOCAL_XP - progression.xp,
      Math.round(tower.bonusXpOnClear * this.activeRun.rotationXpMultiplier) + duplicateBonusXp) : 0;
    if (firstClear) progression.profile.clears.push(tower.id);
    progression.xp += bonusXpEarned;
    const box = getTowerCompletionBox(tower.id);
    grantCosmeticRewards(progression, { box });
    if (!deferSave) saveProgression(progression);

    const newLevel = getLevelInfo(progression.xp).level;
    this.activeRun.completed = true;
    this.activeRun.claimedGearIds = [...newlyUnlockedGearIds];
    this.activeRun.bonusXpAwarded = bonusXpEarned;

    return {
      nextStage: null,
      rewardSummary: {
        newlyUnlockedGearIds,
        alreadyUnlockedGearIds,
        newlyUnlockedSkin,
        bonusXpEarned,
        leveledUp: newLevel > prevLevel,
        newLevel,
        towerCompleted: true,
        box,
      },
    };
  }
}

export interface BuiltStageMatchConfig {
  p1: FighterId;
  p2: FighterId;
  difficulty: Difficulty;
  hpMultP2: number;
  damageMultP2: number;
  stormGainMult: number;
  heavyDamageMult: number;
  guardDamageMult: number;
  opponentStartsAwakened: boolean;
  modifierId: TowerStage['modifierId'];
  modifierIcon: string;
  modifierLabel: string;
  modifierDescription: string;
  arenaRadius?: number;
  blackFlashFinisher: boolean;
  roundAnomalyPool?: TowerStage['modifierId'][];
}

export function buildStageMatchConfig(opts: {
  p1Fighter: FighterId;
  tower: TowerDefinition;
  stage: TowerStage;
  modifier: TowerModifier;
}): BuiltStageMatchConfig {
  return {
    p1: opts.p1Fighter,
    p2: opts.stage.opponentId,
    difficulty: opts.stage.difficulty,
    hpMultP2: opts.stage.opponentHpMult ?? 1.0,
    damageMultP2: opts.stage.opponentDamageMult ?? 1.0,
    stormGainMult: opts.modifier.stormGainMult ?? 1.0,
    heavyDamageMult: opts.modifier.heavyDamageMult ?? 1.0,
    guardDamageMult: opts.modifier.guardDamageMult ?? 1.0,
    opponentStartsAwakened: Boolean(opts.stage.isFinalBoss || opts.modifier.opponentStartsAwakened),
    modifierId: opts.modifier.id,
    modifierIcon: opts.modifier.icon,
    modifierLabel: opts.modifier.label,
    modifierDescription: opts.modifier.description,
    arenaRadius: opts.tower.arenaRadius,
    blackFlashFinisher: Boolean(opts.tower.blackFlashFinisher),
    roundAnomalyPool: opts.tower.roundAnomalyPool,
  };
}

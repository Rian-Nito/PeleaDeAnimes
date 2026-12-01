import { Difficulty, FighterId } from '../types';
import {
  getLevelInfo,
  PlayerProgression,
  saveProgression,
} from '../progression';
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
  bonusXpEarned: number;
  leveledUp: boolean;
  newLevel: number;
  towerCompleted: boolean;
}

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
    return tower.stages[this.activeRun.currentStageIndex] ?? null;
  }

  public getCurrentModifier(): TowerModifier {
    const stage = this.getCurrentStage();
    if (!stage) return TOWER_MODIFIERS.none;
    return TOWER_MODIFIERS[stage.modifierId] ?? TOWER_MODIFIERS.none;
  }

  public startRun(towerId: string): {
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
      winsInRun: 0,
      attemptsUsed: 1,
      completed: false,
      claimedGearIds: [],
      bonusXpAwarded: 0,
    };

    return {
      run: { ...this.activeRun },
      stage: tower.stages[0],
      modifier: TOWER_MODIFIERS[tower.stages[0].modifierId] ?? TOWER_MODIFIERS.none,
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
  public completeCurrentStage(progression: PlayerProgression): {
    nextStage: TowerStage | null;
    rewardSummary: StageClearRewardSummary | null;
  } {
    if (!this.activeRun) return { nextStage: null, rewardSummary: null };
    const tower = this.getCurrentTower();
    if (!tower) return { nextStage: null, rewardSummary: null };

    this.activeRun.winsInRun++;
    const isLastStage = this.activeRun.currentStageIndex >= tower.stages.length - 1;

    if (!isLastStage) {
      this.activeRun.currentStageIndex++;
      return {
        nextStage: tower.stages[this.activeRun.currentStageIndex] ?? null,
        rewardSummary: null,
      };
    }

    // Luta Final vencida — concede recompensas da Torre!
    const prevLevel = getLevelInfo(progression.xp).level;
    const newlyUnlockedGearIds: string[] = [];
    const alreadyUnlockedGearIds: string[] = [];

    for (const gearId of tower.rewardGearIds) {
      if (!progression.unlockedGearIds.includes(gearId)) {
        progression.unlockedGearIds.push(gearId);
        newlyUnlockedGearIds.push(gearId);
      } else {
        alreadyUnlockedGearIds.push(gearId);
      }
    }

    // XP bônus da torre + compensação por peças já possuídas
    const duplicateBonusXp = alreadyUnlockedGearIds.length * 45;
    const bonusXpEarned = tower.bonusXpOnClear + duplicateBonusXp;
    progression.xp += bonusXpEarned;
    saveProgression(progression);

    const newLevel = getLevelInfo(progression.xp).level;
    this.activeRun.completed = true;
    this.activeRun.claimedGearIds = [...newlyUnlockedGearIds];
    this.activeRun.bonusXpAwarded = bonusXpEarned;

    return {
      nextStage: null,
      rewardSummary: {
        newlyUnlockedGearIds,
        alreadyUnlockedGearIds,
        bonusXpEarned,
        leveledUp: newLevel > prevLevel,
        newLevel,
        towerCompleted: true,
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
}

export function buildStageMatchConfig(opts: {
  p1Fighter: FighterId;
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
    opponentStartsAwakened: Boolean(opts.modifier.opponentStartsAwakened),
  };
}
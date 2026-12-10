import type { FighterId, GearItem, GearRarity, GearSlot } from '../types';
import { MULTIVERSE_PALETTES, MULTIVERSE_PIECES } from './multiverseCatalog';
import { RECOLOR_MIGRATIONS } from './legacyAppearance';
import { POWER_PROFILES } from './powerCatalog';
import { isActiveCosmetic } from './curation';

export const BOX_IDS = ['bronze', 'silver', 'gold', 'epic', 'legendary'] as const;
export type BoxId = (typeof BOX_IDS)[number];
export const LOOT_RARITIES = ['common', 'uncommon', 'rare', 'epic', 'mythic'] as const;

interface LootTable {
  name: string;
  count: number;
  weights: readonly [number, number, number, number, number];
  guarantee?: GearRarity;
  fighter?: FighterId;
  slots?: readonly GearSlot[];
}

export const LOOT_TABLES: Record<BoxId, LootTable> = {
  bronze: { name: 'Caixa Bronze', count: 3, weights: [45, 28, 17, 8, 2] },
  silver: { name: 'Caixa Prata', count: 3, weights: [30, 34, 22, 11, 3], guarantee: 'uncommon' },
  gold: { name: 'Caixa Ouro', count: 3, weights: [17, 27, 33, 17, 6], guarantee: 'rare' },
  epic: { name: 'Caixa Épica', count: 4, weights: [8, 20, 34, 29, 9], guarantee: 'epic' },
  legendary: { name: 'Caixa Lendária', count: 4, weights: [5, 12, 28, 38, 17], guarantee: 'mythic' },
};

export const MULTIVERSE_REWARDS: readonly GearItem[] = [
  ...MULTIVERSE_PIECES, ...MULTIVERSE_PALETTES, ...RECOLOR_MIGRATIONS.flatMap(({ model, palette }) => [model, palette]),
  ...POWER_PROFILES,
].filter(isActiveCosmetic);
const DUPLICATE_CREDITS: Record<GearRarity, number> = { common: 5, uncommon: 10, rare: 20, epic: 40, mythic: 80 };

export interface LootReward {
  itemId?: string;
  rarity: GearRarity;
  credits: number;
}

export interface LootReceipt {
  id: string;
  boxId: BoxId;
  rewards: LootReward[];
}

export function rollRewards(table: LootTable, owned: Set<string>, random = Math.random): LootReward[] {
  const eligible = MULTIVERSE_REWARDS.filter((item) =>
    (!table.fighter || item.fighterId === 'universal' || item.fighterId === table.fighter)
    && (!table.slots || table.slots.includes(item.slot)));
  return Array.from({ length: table.count }, (_, index) => {
    const minimum = index === 0 && table.guarantee ? LOOT_RARITIES.indexOf(table.guarantee) : 0;
    const weights = table.weights.map((weight, rank) => rank >= minimum ? weight : 0);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let ticket = random() * total;
    const rolled = weights.findIndex((weight) => (ticket -= weight) < 0);
    const rarity = LOOT_RARITIES[rolled === -1 ? minimum : rolled];
    const pool: GearItem[] = eligible.filter((item) => item.rarity === rarity);
    const unowned = pool.filter((item) => !owned.has(item.id));
    const item = unowned[Math.floor(random() * unowned.length)];
    if (item) {
      owned.add(item.id);
      return { itemId: item.id, rarity, credits: 0 };
    }
    // Keep the rolled rarity even when a restricted table has no items in its pool.
    const duplicate = pool[Math.floor(random() * pool.length)];
    return { itemId: duplicate?.id, rarity, credits: DUPLICATE_CREDITS[rarity] };
  });
}

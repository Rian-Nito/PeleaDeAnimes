import {
  Difficulty,
  FighterId,
  FighterLoadout,
  FighterSkin,
  GearItem,
  GearSlot,
  MatchMode,
} from '../types';
import { GEAR_SLOTS, MULTIVERSE_PALETTES, MULTIVERSE_PIECES } from '../cosmetics/multiverseCatalog';
import { POWER_PROFILES } from '../cosmetics/powerCatalog';
import { applyOutfitPieces, EXPANSION_OUTFITS } from '../cosmetics/expansionCatalog';
import { ALTERNATE_SKINS, MAGALHAES_LOADOUT } from '../cosmetics/skins';
import { getRecolorMigration, LEGACY_GEOMETRIC_GEAR, legacyPaletteId, RECOLOR_MIGRATIONS } from '../cosmetics/legacyAppearance';
import { BOX_IDS, LOOT_RARITIES, LOOT_TABLES, rollRewards } from '../cosmetics/multiverseLoot';
import type { BoxId, LootReceipt } from '../cosmetics/multiverseLoot';
import { isActiveCosmetic, resolveCosmeticId } from '../cosmetics/curation';
import { readMissionProgress, recordMissions, type MissionProgress } from './missions';
import { FIGHTER_IDS, LEVEL_REWARDS, MAX_LOCAL_XP, localLevel, migrateLegacyXp, readLocalProfile, safeCount, weeklyMissions, type LocalProfile, type MatchObservation } from './localProfile';
import { TIME_TOWERS } from '../towers/catalog';

const STORAGE_KEY = 'ab3d_progression_v1';

export interface PlayerProgression {
  xp: number;
  totalWins: number;
  totalMatches: number;
  bestStreak: number;
  fighterWins: Record<FighterId, number>;
  unlockedGearIds: string[];
  unlockedSkins: FighterSkin[];
  equipped: Record<FighterId, FighterLoadout>;
  redeemedCodes: string[];
  multiverse: MultiverseProgress;
  missions: MissionProgress;
  profile: LocalProfile;
}

interface CosmeticPreset {
  name: string;
  loadout: FighterLoadout;
  skin?: FighterSkin;
}

interface MultiverseProgress {
  version: 3;
  boxes: Partial<Record<BoxId, number>>;
  credits: number;
  receipt: LootReceipt | null;
  presets: Partial<Record<FighterId, (CosmeticPreset | null)[]>>;
  activePreset: Partial<Record<FighterId, number>>;
}

export interface SessionScoreboard {
  p1Wins: number;
  p2Wins: number;
  currentStreak: number;
  streakHolder: 'p1' | 'p2' | null;
}

export const GEAR_CATALOG: GearItem[] = [
  ...MULTIVERSE_PIECES,
  ...MULTIVERSE_PALETTES,
  ...POWER_PROFILES,
  ...LEGACY_GEOMETRIC_GEAR,
  ...RECOLOR_MIGRATIONS.flatMap(({ model, palette }) => [model, palette]),
].filter(isActiveCosmetic);

const RANK_TIERS = [
  { minLevel: 1, title: 'Novato da Arena', color: '#94a3b8' },
  { minLevel: 3, title: 'Lutador Promissor', color: '#38bdf8' },
  { minLevel: 6, title: 'Guerreiro Classe S', color: '#10b981' },
  { minLevel: 10, title: 'Comandante Supremo', color: '#a855f7' },
  { minLevel: 15, title: 'Imperador Crossover', color: '#f59e0b' },
  { minLevel: 22, title: 'Lenda dos Animes', color: '#ef4444' },
];

const createEmptyLoadout = (): FighterLoadout => ({
  head: null,
  torso: null,
  body: null,
  weapon: null,
  steelBall: null,
  hair: null,
  palette: null,
  power: null,
  powerStyle: null,
  mount: null,
});

const createDefaultEquipped = (): Record<FighterId, FighterLoadout> => ({
  gojo: createEmptyLoadout(),
  whitebeard: createEmptyLoadout(),
  simon: createEmptyLoadout(),
  itadori: createEmptyLoadout(),
  gyro: createEmptyLoadout(),
  sasuke: createEmptyLoadout(),
});

const EMPTY_MULTIVERSE = (): MultiverseProgress => ({
  version: 3, boxes: {}, credits: 0, receipt: null, presets: {}, activePreset: {},
});

const gearIndex = new Map(GEAR_CATALOG.map((item) => [item.id, item]));
const paletteRecipes = new Map(RECOLOR_MIGRATIONS.map(({ palette }) => [palette.id, palette]));
export const getInheritedPalette = (id: string) => paletteRecipes.get(id);
const isBoxId = (id: unknown): id is BoxId => BOX_IDS.some((box) => box === id);
const nonnegativeCount = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;

export function isGearCompatible(item: GearItem, fighter: FighterId, skin: FighterSkin = 'default') {
  if (item.fighterId !== 'universal' && item.fighterId !== fighter) return false;
  if (item.slot === 'palette' || item.slot === 'powerStyle') return true;
  if (skin === 'magalhaes') return item.id.startsWith('wb_magal_');
  if (skin === 'gojo_glb') return false;
  return true;
}

export function sanitizeLoadout(fighter: FighterId, source?: FighterLoadout, skin: FighterSkin = 'default',
  owned?: readonly string[]): FighterLoadout {
  const result = createEmptyLoadout();
  let displacedHair: string | undefined;
  for (const slot of GEAR_SLOTS) {
    const id = slot === 'steelBall' && source?.steelBall === undefined && source?.weapon === 'mv_gyro_ball'
      ? 'mv_gyro_ball' : source?.[slot];
    const item = typeof id === 'string' ? gearIndex.get(resolveCosmeticId(id)) : undefined;
    if (!item || !isGearCompatible(item, fighter, skin) || (owned && !owned.includes(item.id))) continue;
    if (item.slot === slot) result[slot] = item.id;
    else if (id === 'mvx_itadori_delinquent_head' && slot === 'head' && item.slot === 'hair') {
      displacedHair = item.id;
    }
  }
  if (displacedHair && !result.hair) result.hair = displacedHair;
  if (Array.isArray(source?.inheritedPalettes)) {
    const inherited = [...new Set(source.inheritedPalettes.slice(0, 4))].filter(id => {
      const item = typeof id === 'string' ? getInheritedPalette(id) : undefined;
      return item && isGearCompatible(item, fighter, skin) && (!owned || owned.includes(resolveCosmeticId(id)));
    });
    if (inherited.length) result.inheritedPalettes = inherited;
  }
  if (fighter === 'whitebeard' && skin === 'magalhaes') Object.assign(result, MAGALHAES_LOADOUT);
  return result;
}

function expandRecolors(ids: readonly string[]) {
  return ids.flatMap(id => {
    const migrated = getRecolorMigration(id);
    return migrated ? [id, migrated.palette.id] : [id];
  });
}

const activeRewardIds = (ids: readonly string[]) => [...new Set(ids.map(resolveCosmeticId).filter(id => gearIndex.has(id)))];
export const expandLegacyRewards = (ids: readonly string[]) => activeRewardIds(expandRecolors(ids));
const expeditionRewardIds = new Set(TIME_TOWERS.flatMap(tower => expandLegacyRewards(tower.rewardGearIds)));

function migrateLoadout(loadout: FighterLoadout | undefined): FighterLoadout | undefined {
  if (!loadout) return loadout;
  const inheritedPalettes = GEAR_SLOTS.flatMap(slot => {
    const id = loadout[slot];
    const entry = typeof id === 'string' && getRecolorMigration(id);
    return entry ? [entry.palette.id] : [];
  });
  return { ...loadout, inheritedPalettes };
}

function readMultiverse(data: Partial<MultiverseProgress> | undefined, fighters: FighterId[],
  owned: string[], migrate: boolean): MultiverseProgress {
  const state = EMPTY_MULTIVERSE();
  for (const id of BOX_IDS) state.boxes[id] = nonnegativeCount(data?.boxes?.[id]);
  state.credits = nonnegativeCount(data?.credits);
  const receipt = data?.receipt;
  if (isBoxId(receipt?.boxId) && Array.isArray(receipt?.rewards)) {
    state.receipt = {
      id: typeof receipt.id === 'string' ? receipt.id : 'legacy',
      boxId: receipt.boxId,
      rewards: receipt.rewards.filter((reward) => reward && LOOT_RARITIES.includes(reward.rarity)).map((reward) => ({
        rarity: reward.rarity, itemId: activeRewardIds(reward.itemId ? [reward.itemId] : [])[0],
        credits: nonnegativeCount(reward.credits),
      })),
    };
  }
  for (const fighter of fighters) {
    const raw = data?.presets?.[fighter];
    if (Array.isArray(raw)) {
      state.presets[fighter] = [0, 1, 2].map((i) => {
        const preset = raw[i];
        if (typeof preset?.name !== 'string') return null;
        return {
          name: preset.name.slice(0, 28),
          skin: preset.skin === ALTERNATE_SKINS[fighter] ? preset.skin : 'default',
          loadout: sanitizeLoadout(fighter, migrate ? migrateLoadout(preset.loadout) : preset.loadout, 'default', owned),
        };
      });
    }
    const active = data?.activePreset?.[fighter];
    if (typeof active === 'number' && state.presets[fighter]?.[active]) state.activePreset[fighter] = active;
  }
  return state;
}

export function loadProgression(): PlayerProgression {
  const defaultEquipped = createDefaultEquipped();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerProgression>;
      const originalUnlocked = Array.isArray(parsed.unlockedGearIds)
        ? parsed.unlockedGearIds.filter((id) => typeof id === 'string') : [];
      const migrate = Number(parsed.multiverse?.version ?? 0) < 2;
      const unlocked = migrate ? expandLegacyRewards(originalUnlocked) : activeRewardIds(originalUnlocked);
      const fighters = Object.keys(defaultEquipped) as FighterId[];
      const needsProfile = parsed.profile?.version !== 1;
      const profile = readLocalProfile(parsed.profile);
      if (needsProfile) profile.legacyXp = safeCount(parsed.xp);
      const progression: PlayerProgression = {
        xp: needsProfile ? migrateLegacyXp(profile.legacyXp) : safeCount(parsed.xp, MAX_LOCAL_XP),
        totalWins: parsed.totalWins ?? 0,
        totalMatches: parsed.totalMatches ?? 0,
        bestStreak: parsed.bestStreak ?? 0,
        fighterWins: {
          gojo: parsed.fighterWins?.gojo ?? 0,
          whitebeard: parsed.fighterWins?.whitebeard ?? 0,
          simon: parsed.fighterWins?.simon ?? 0,
          itadori: parsed.fighterWins?.itadori ?? 0,
          gyro: parsed.fighterWins?.gyro ?? 0,
          sasuke: parsed.fighterWins?.sasuke ?? 0,
        },
        unlockedGearIds: unlocked,
        unlockedSkins: Array.isArray(parsed.unlockedSkins) ? parsed.unlockedSkins : [],
        equipped: Object.fromEntries(fighters.map((fighter) =>
          [fighter, sanitizeLoadout(fighter, migrate ? migrateLoadout(parsed.equipped?.[fighter]) : parsed.equipped?.[fighter],
            'default', unlocked)]
        )) as PlayerProgression['equipped'],
        redeemedCodes: Array.isArray(parsed.redeemedCodes) ? parsed.redeemedCodes : [],
        multiverse: readMultiverse(parsed.multiverse, fighters, unlocked, migrate),
        missions: readMissionProgress(parsed.missions),
        profile,
      };
      const earned = applyLevelRewards(progression);
      if (Number(parsed.multiverse?.version ?? 0) < 3 || needsProfile || earned.length) saveProgression(progression);
      return progression;
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
  return {
    xp: 0,
    totalWins: 0,
    totalMatches: 0,
    bestStreak: 0,
    fighterWins: { gojo: 0, whitebeard: 0, simon: 0, itadori: 0, gyro: 0, sasuke: 0 },
    unlockedGearIds: [], // Tudo começa bloqueado
    unlockedSkins: [],
    equipped: defaultEquipped,
    redeemedCodes: [],
    multiverse: EMPTY_MULTIVERSE(),
    missions: readMissionProgress(),
    profile: readLocalProfile(),
  };
}

export function saveProgression(prog: PlayerProgression, strict = false) {
  try {
    applyLevelRewards(prog);
    for (const id of FIGHTER_IDS) {
      const trail = prog.profile.trails[id];
      if (!trail?.signature || !trail.awakenedWin || trail.drills !== 7 || prog.profile.trailRewards.includes(id)) continue;
      prog.profile.trailRewards.push(id);
      grantCosmeticRewards(prog, { box: 'bronze' });
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prog));
  } catch (error) {
    if (strict) throw error;
  }
}

export async function transactProgression<T>(prog: PlayerProgression, action: (save: PlayerProgression) => T): Promise<T> {
  const commit = () => {
    const latest = loadProgression();
    const result = action(latest);
    Object.assign(prog, latest);
    return result;
  };
  return navigator.locks ? navigator.locks.request(STORAGE_KEY, commit) : commit();
}

export function onProgressionChanged(prog: PlayerProgression, changed: () => void) {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    Object.assign(prog, loadProgression());
    changed();
  });
}

export function getLevelInfo(xp: number): {
  level: number;
  currentXp: number;
  nextLevelXp: number;
  pct: number;
  rankTitle: string;
  rankColor: string;
} {
  const { level, currentXp, nextLevelXp } = localLevel(xp);
  let rank = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (level >= tier.minLevel) rank = tier;
  }
  return {
    level,
    currentXp,
    nextLevelXp,
    pct: Math.min(100, Math.round((currentXp / nextLevelXp) * 100)),
    rankTitle: rank.title,
    rankColor: rank.color,
  };
}

export function recordMatchOutcome(
  prog: PlayerProgression,
  session: SessionScoreboard,
  opts: {
    winnerSlot: 0 | 1;
    localSlot: 0 | 1;
    p1Fighter: FighterId;
    p2Fighter: FighterId;
    mode: MatchMode;
    difficulty: Difficulty;
    observations?: MatchObservation;
    startedAt?: number;
    eligible?: boolean;
    opponentKey?: string;
    deferSave?: boolean;
    missionAttempt?: { expedition?: Parameters<typeof recordMissions>[2] };
  }
) {
  const prevLevel = getLevelInfo(prog.xp).level;
  if (opts.mode === 'training' || opts.mode === 'online_spectator') {
    return { xpGained: 0, leveledUp: false, newLevel: prevLevel, missions: undefined, weeklyRewards: [], levelRewards: [] };
  }

  if (opts.winnerSlot === 0) {
    session.p1Wins++;
    session.currentStreak = session.streakHolder === 'p1' ? session.currentStreak + 1 : 1;
    session.streakHolder = 'p1';
  } else {
    session.p2Wins++;
    session.currentStreak = session.streakHolder === 'p2' ? session.currentStreak + 1 : 1;
    session.streakHolder = 'p2';
  }

  const localWon = opts.winnerSlot === opts.localSlot;
  const localFighter = opts.localSlot === 0 ? opts.p1Fighter : opts.p2Fighter;
  const expedition = opts.missionAttempt?.expedition;
  const mode = opts.mode === 'ai' ? (expedition ? 'expedition' : 'ai') : 'online';
  const profile = prog.profile = readLocalProfile(prog.profile);
  const valid = opts.eligible !== false && (mode !== 'ai' || opts.observations?.participated !== false);
  prog.totalMatches++;
  const stats = profile.fighters[localFighter] ??= { matches: 0, wins: 0 };
  stats.matches++;
  profile.modes[mode].matches++;

  if (localWon) {
    prog.totalWins++;
    stats.wins++;
    profile.modes[mode].wins++;
    prog.fighterWins[localFighter] = (prog.fighterWins[localFighter] ?? 0) + 1;
    if (session.currentStreak > prog.bestStreak) {
      prog.bestStreak = session.currentStreak;
    }
  }
  let xpGained = 0;
  if (valid) {
    const opponent = opts.localSlot === 0 ? opts.p2Fighter : opts.p1Fighter;
    const repeatKey = mode === 'online' ? `online:${opts.opponentKey?.replace(/[^a-z0-9_.-]/gi, '').toLowerCase().slice(0, 65) || opponent}`
      : expedition ? `${expedition.world}:${expedition.stage.stageNumber}` : `ai:${opponent}:${opts.difficulty}`;
    const count = profile.repeats[repeatKey] ?? 0;
    profile.repeats[repeatKey] = Math.min(6, count + 1);
    const base = mode === 'online' ? (localWon ? 60 : 25) : !localWon ? 20
      : mode === 'expedition' ? 70 : { easy: 40, normal: 65, hard: 85, expert: 100 }[opts.difficulty];
    xpGained = count < 3 ? base : count < 6 ? Math.floor(base / 2) : 0;
    if (mode !== 'online') {
      xpGained = Math.min(xpGained, 400 - profile.pveXp);
      profile.pveXp += xpGained;
    }
    if (localWon) {
      profile.weeklyWins = Math.min(8, profile.weeklyWins + 1);
      if (!profile.weeklyModes.includes(mode)) profile.weeklyModes.push(mode);
      if (expedition && !profile.weeklyStages.includes(repeatKey)) profile.weeklyStages.push(repeatKey);
    }
    for (const id of new Set([...(opts.observations?.signature ?? []), ...(localWon ? opts.observations?.awakened ?? [] : [])])) {
      const trail = profile.trails[id] ??= { drills: 0, signature: false, awakenedWin: false };
      trail.signature ||= opts.observations?.signature.includes(id) === true;
      trail.awakenedWin ||= localWon && opts.observations?.awakened.includes(id) === true;
    }
  }

  const missions = opts.mode === 'ai' && opts.missionAttempt
    ? recordMissions(prog.missions, localWon, expedition, new Date(), { eligible: valid, grabs: opts.observations?.grabs, startedAt: opts.startedAt })
    : undefined;
  if (missions) {
    prog.missions = missions.next;
    const rewards = [...missions.dailyRewards, ...(missions.stageBonus ? [missions.stageBonus] : [])];
    for (const { reward } of rewards) {
      xpGained += reward.xp;
      if (reward.box) prog.multiverse.boxes[reward.box] = (prog.multiverse.boxes[reward.box] ?? 0) + 1;
    }
  }
  const weeklyRewards = weeklyMissions(profile).filter((mission, index) => {
    if (!mission.done || profile.weeklyPaid.includes(index)) return false;
    profile.weeklyPaid.push(index);
    xpGained += mission.xp;
    return true;
  });
  const oldXp = prog.xp;
  prog.xp = Math.min(MAX_LOCAL_XP, oldXp + xpGained);
  const levelRewards = applyLevelRewards(prog);
  if (!opts.deferSave) saveProgression(prog);

  const newLevel = getLevelInfo(prog.xp).level;
  return {
    xpGained: prog.xp - oldXp,
    leveledUp: newLevel > prevLevel,
    newLevel,
    missions,
    weeklyRewards,
    levelRewards,
  };
}

function applyLevelRewards(prog: PlayerProgression) {
  const level = localLevel(prog.xp).level;
  const earned = LEVEL_REWARDS.filter(reward => reward.level <= level && !prog.profile.levels.includes(reward.level));
  for (const reward of earned) {
    if ('item' in reward) grantCosmeticRewards(prog, { itemIds: [reward.item] });
    if ('box' in reward) grantCosmeticRewards(prog, { box: reward.box });
    prog.profile.levels.push(reward.level);
  }
  return earned;
}

export function levelRewardOptions(prog: PlayerProgression, level: 10 | 25, fighter: FighterId) {
  const slots = ['head', 'torso', 'body', 'weapon', 'hair', 'mount', 'steelBall'];
  return GEAR_CATALOG.filter(item => item.fighterId === fighter && !prog.unlockedGearIds.includes(item.id) &&
    !expeditionRewardIds.has(item.id) && (slots.includes(item.slot) || (level === 25 && ['palette', 'powerStyle'].includes(item.slot))));
}

export function claimLevelChoice(prog: PlayerProgression, level: 10 | 25, fighter: FighterId, id: string) {
  if (!prog.profile.levels.includes(level) || prog.profile.choices[level]) return false;
  if (id === 'credits') {
    if (FIGHTER_IDS.some(other => levelRewardOptions(prog, level, other).length)) return false;
    grantCosmeticRewards(prog, { credits: 150 });
  } else {
    if (!levelRewardOptions(prog, level, fighter).some(item => item.id === id)) return false;
    grantCosmeticRewards(prog, { itemIds: [id] });
  }
  prog.profile.choices[level] = id;
  saveProgression(prog, true);
  return true;
}

export function recordTrainingDrill(prog: PlayerProgression, fighter: FighterId, drill: number) {
  if (!Number.isInteger(drill) || drill < 0 || drill > 2) return false;
  const trail = prog.profile.trails[fighter] ??= { drills: 0, signature: false, awakenedWin: false };
  const flag = 1 << drill;
  if (trail.drills & flag) return false;
  trail.drills |= flag;
  saveProgression(prog, true);
  return true;
}

export function isGearUnlocked(gearId: string, prog: PlayerProgression = loadProgression()): boolean {
  return prog.unlockedGearIds.includes(gearId);
}

export function getFighterLoadout(
  fighterId: FighterId,
  prog: PlayerProgression = loadProgression()
): FighterLoadout {
  return sanitizeLoadout(fighterId, prog.equipped[fighterId], 'default', prog.unlockedGearIds);
}

export function equipExpansionOutfit(fighter: FighterId, outfitId: string, prog: PlayerProgression) {
  const outfit = EXPANSION_OUTFITS.find(entry => entry.id === outfitId && entry.fighterId === fighter);
  if (!outfit || outfit.pieces.some(piece => !prog.unlockedGearIds.includes(piece.id))) return false;
  prog.equipped[fighter] = applyOutfitPieces(getFighterLoadout(fighter, prog), outfit);
  delete prog.multiverse.activePreset[fighter];
  saveProgression(prog);
  return true;
}

export function baseAppearance(loadout: FighterLoadout): FighterLoadout {
  return { ...createEmptyLoadout(), palette: loadout.palette, powerStyle: loadout.powerStyle,
    inheritedPalettes: loadout.inheritedPalettes };
}

export function equipBaseAppearance(fighter: FighterId, prog: PlayerProgression) {
  prog.equipped[fighter] = baseAppearance(getFighterLoadout(fighter, prog));
  delete prog.multiverse.activePreset[fighter];
  saveProgression(prog);
}

export function equipGear(
  fighterId: FighterId,
  slot: GearSlot,
  gearId: string | null,
  prog: PlayerProgression = loadProgression()
): boolean {
  const item = getGearById(gearId);
  if (gearId !== null && (!item || item.slot !== slot || !isGearCompatible(item, fighterId)
    || !prog.unlockedGearIds.includes(gearId))) {
    return false;
  }
  prog.equipped[fighterId][slot] = gearId;
  if (slot === 'palette') delete prog.equipped[fighterId].inheritedPalettes;
  delete prog.multiverse.activePreset[fighterId];
  saveProgression(prog);
  return true;
}

export function getGearById(gearId: string | null): GearItem | undefined {
  if (!gearId) return undefined;
  return gearIndex.get(gearId);
}

export function saveCosmeticPreset(fighter: FighterId, index: number, name: string, prog: PlayerProgression,
  skin: FighterSkin = 'default') {
  if (![0, 1, 2].includes(index)) return;
  const presets = prog.multiverse.presets[fighter] ??= [null, null, null];
  presets[index] = { name: name.trim().slice(0, 28) || `Visual ${index + 1}`, loadout: getFighterLoadout(fighter, prog), skin };
  prog.multiverse.activePreset[fighter] = index;
  saveProgression(prog);
}

export function restoreCosmeticPreset(fighter: FighterId, index: number, prog: PlayerProgression) {
  const preset = prog.multiverse.presets[fighter]?.[index];
  prog.equipped[fighter] = sanitizeLoadout(fighter, preset?.loadout, 'default', prog.unlockedGearIds);
  if (preset) prog.multiverse.activePreset[fighter] = index;
  else delete prog.multiverse.activePreset[fighter];
  saveProgression(prog);
  return preset?.skin ?? 'default';
}

export function grantCosmeticRewards(prog: PlayerProgression, reward: {
  box?: BoxId; quantity?: number; itemIds?: readonly string[]; credits?: number;
}) {
  if (reward.box) {
    const count = (prog.multiverse.boxes[reward.box] ?? 0) + nonnegativeCount(reward.quantity ?? 1);
    prog.multiverse.boxes[reward.box] = Math.min(count, Number.MAX_SAFE_INTEGER);
  }
  prog.multiverse.credits = Math.min(prog.multiverse.credits + nonnegativeCount(reward.credits), Number.MAX_SAFE_INTEGER);
  for (const id of activeRewardIds(reward.itemIds ?? [])) {
    if (gearIndex.has(id) && !prog.unlockedGearIds.includes(id)) prog.unlockedGearIds.push(id);
  }
}

export function openMultiverseBox(boxId: BoxId, prog: PlayerProgression): LootReceipt {
  if (prog.multiverse.receipt) return prog.multiverse.receipt;
  if (!isBoxId(boxId) || !prog.multiverse.boxes[boxId]) throw new Error('Você ainda não tem esta caixa.');
  const owned = new Set(prog.unlockedGearIds);
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, '0')).join('');
  const receipt = { id, boxId, rewards: rollRewards(LOOT_TABLES[boxId], owned) };
  const next: PlayerProgression = {
    ...prog, unlockedGearIds: [...owned], multiverse: {
      ...prog.multiverse, receipt, boxes: { ...prog.multiverse.boxes, [boxId]: prog.multiverse.boxes[boxId] - 1 },
      credits: Math.min(prog.multiverse.credits + receipt.rewards.reduce((sum, reward) => sum + reward.credits, 0), Number.MAX_SAFE_INTEGER),
    },
  };
  saveProgression(next, true);
  Object.assign(prog, next);
  return receipt;
}

export function acknowledgeLoot(prog: PlayerProgression, receiptId: string) {
  if (prog.multiverse.receipt?.id !== receiptId) return;
  const multiverse = { ...prog.multiverse, receipt: null };
  saveProgression({ ...prog, multiverse }, true);
  prog.multiverse = multiverse;
}

export function resetMultiverseForDevelopment(prog: PlayerProgression) {
  if (!import.meta.env.DEV) return;
  prog.multiverse = EMPTY_MULTIVERSE();
  prog.unlockedGearIds = prog.unlockedGearIds.filter((id) => !id.startsWith('mv_') && !getRecolorMigration(id));
  for (const fighter of Object.keys(prog.equipped) as FighterId[]) {
    prog.equipped[fighter] = getFighterLoadout(fighter, prog);
  }
  saveProgression(prog, true);
}

export interface PromoResult {
  ok: boolean;
  message: string;
  unlockedIds?: string[];
}

export function redeemPromoCode(
  rawCode: string,
  prog: PlayerProgression = loadProgression()
): PromoResult {
  const code = rawCode.trim().toLowerCase();
  if (!code) {
    return { ok: false, message: 'Digite um código promocional.' };
  }

  // Reseta apenas os unlocks e outfits equipados, preservando XP, vitórias e patentes
  if (code === 'cleanall') {
    prog.unlockedGearIds = prog.unlockedGearIds.filter((id) => id.startsWith('mv_'));
    for (const fighter of Object.keys(prog.equipped) as FighterId[]) {
      prog.equipped[fighter] = getFighterLoadout(fighter, prog);
    }
    prog.redeemedCodes = [];
    saveProgression(prog);
    return {
      ok: true,
      message: 'Todos os itens e outfits foram bloqueados novamente.',
      unlockedIds: [],
    };
  }

  // Código Admin: libera 100% do catálogo
  if (code === 'riankachi') {
    const allIds = expandLegacyRewards(GEAR_CATALOG.filter((g) => !g.id.startsWith('mv_')).map((g) => g.id));
    prog.unlockedGearIds = Array.from(new Set([...prog.unlockedGearIds, ...allIds]));
    if (!prog.redeemedCodes.includes('riankachi')) prog.redeemedCodes.push('riankachi');
    saveProgression(prog);
    return {
      ok: true,
      message: `ADMIN: ${allIds.length} peças desbloqueadas em todos os personagens!`,
      unlockedIds: allIds,
    };
  }

  // Código Magalhães: libera as 4 partes do Magalhães e já equipa no Barba Branca
  if (code === 'magal') {
    const magalIds = expandLegacyRewards(['wb_magal_head', 'wb_magal_torso', 'wb_magal_body', 'wb_magal_weapon']);
    prog.unlockedGearIds = Array.from(new Set([...prog.unlockedGearIds, ...magalIds]));
    prog.equipped.whitebeard = {
      head: 'wb_magal_head',
      torso: 'wb_magal_torso',
      body: 'wb_magal_body',
      weapon: 'wb_magal_weapon',
      inheritedPalettes: [legacyPaletteId('wb_magal_body')],
    };
    if (!prog.redeemedCodes.includes('magal')) prog.redeemedCodes.push('magal');
    saveProgression(prog);
    return {
      ok: true,
      message: 'CONJUNTO MAGALHÃES (4/4) desbloqueado e equipado!',
      unlockedIds: magalIds,
    };
  }

  return { ok: false, message: 'Código inválido ou expirado.' };
}

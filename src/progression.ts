import {
  Difficulty,
  FighterId,
  FighterLoadout,
  FighterSkin,
  GearItem,
  GearSlot,
  MatchMode,
} from './types';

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
}

export interface SessionScoreboard {
  p1Wins: number;
  p2Wins: number;
  currentStreak: number;
  streakHolder: 'p1' | 'p2' | null;
}

export const GEAR_CATALOG: GearItem[] = [
  // === BARBA BRANCA: CONJUNTO MAGALHÃES (4 PARTES) ===
  {
    id: 'wb_magal_head',
    fighterId: 'whitebeard',
    slot: 'head',
    name: 'Cabelo & Óculos do Magalhães',
    setName: 'Magalhães (Maromba)',
    rarity: 'mythic',
    colorHex: 0x1c1917,
    secondaryHex: 0x09090b,
    meshId: 'wb_magal_head',
  },
  {
    id: 'wb_magal_torso',
    fighterId: 'whitebeard',
    slot: 'torso',
    name: 'Camiseta Oversized Cinza',
    setName: 'Magalhães (Maromba)',
    rarity: 'mythic',
    colorHex: 0xd4d4d8,
    secondaryHex: 0xf4f4f5,
    roughness: 0.85,
    meshId: 'wb_magal_torso',
  },
  {
    id: 'wb_magal_body',
    fighterId: 'whitebeard',
    slot: 'body',
    name: 'Bermuda & Tênis de Treino',
    setName: 'Magalhães (Maromba)',
    rarity: 'mythic',
    colorHex: 0x18181b,
    secondaryHex: 0x27272a,
  },
  {
    id: 'wb_magal_weapon',
    fighterId: 'whitebeard',
    slot: 'weapon',
    name: 'Barra Olímpica de Supino',
    setName: 'Magalhães (Maromba)',
    rarity: 'mythic',
    colorHex: 0xe4e4e7,
    secondaryHex: 0x18181b,
    metalness: 0.75,
    roughness: 0.25,
    meshId: 'wb_magal_weapon',
  },

  // === BARBA BRANCA: ALMIRANTE DA MARINHA ===
  {
    id: 'wb_admiral_head',
    fighterId: 'whitebeard',
    slot: 'head',
    name: 'Quepe & Bigode Platinado',
    setName: 'Almirante da Marinha',
    rarity: 'epic',
    colorHex: 0xf8fafc,
    secondaryHex: 0xfacc15,
  },
  {
    id: 'wb_admiral_torso',
    fighterId: 'whitebeard',
    slot: 'torso',
    name: 'Sobretudo da Justiça',
    setName: 'Almirante da Marinha',
    rarity: 'epic',
    colorHex: 0xffffff,
    secondaryHex: 0xeab308,
  },
  {
    id: 'wb_admiral_body',
    fighterId: 'whitebeard',
    slot: 'body',
    name: 'Calça Naval & Botas',
    setName: 'Almirante da Marinha',
    rarity: 'rare',
    colorHex: 0x1e3a8a,
    secondaryHex: 0x0f172a,
  },
  {
    id: 'wb_admiral_weapon',
    fighterId: 'whitebeard',
    slot: 'weapon',
    name: 'Bisento Dourada Celestial',
    setName: 'Almirante da Marinha',
    rarity: 'epic',
    colorHex: 0xfacc15,
    emissiveHex: 0x854d0e,
    metalness: 0.85,
  },

  // === GOJO SATORU: VAZIO INVERSO (CARMESIM) ===
  {
    id: 'gojo_crimson_head',
    fighterId: 'gojo',
    slot: 'head',
    name: 'Cabelo Rosa & Lentes Carmesim',
    setName: 'Rei das Maldições (Inverso)',
    rarity: 'epic',
    colorHex: 0xf472b6,
    secondaryHex: 0xdc2626,
    emissiveHex: 0x7f1d1d,
  },
  {
    id: 'gojo_crimson_torso',
    fighterId: 'gojo',
    slot: 'torso',
    name: 'Uniforme Branco Marfim',
    setName: 'Rei das Maldições (Inverso)',
    rarity: 'epic',
    colorHex: 0xf8fafc,
    secondaryHex: 0xf59e0b,
  },
  {
    id: 'gojo_crimson_body',
    fighterId: 'gojo',
    slot: 'body',
    name: 'Calça Obsidiana & Aura Rubi',
    setName: 'Rei das Maldições (Inverso)',
    rarity: 'rare',
    colorHex: 0x09090b,
    emissiveHex: 0x450a0a,
  },
  {
    id: 'gojo_crimson_weapon',
    fighterId: 'gojo',
    slot: 'weapon',
    name: 'Energia Solar Carmesim',
    setName: 'Rei das Maldições (Inverso)',
    rarity: 'epic',
    colorHex: 0xf43f5e,
    emissiveHex: 0xbe123c,
  },

  // === SIMON: ANTI-ESPIRAL (ABISMO) ===
  {
    id: 'simon_anti_head',
    fighterId: 'simon',
    slot: 'head',
    name: 'Cabelo Anil & Visor Branco',
    setName: 'Anti-Espiral',
    rarity: 'epic',
    colorHex: 0x1e1b4b,
    secondaryHex: 0xffffff,
    emissiveHex: 0x312e81,
  },
  {
    id: 'simon_anti_torso',
    fighterId: 'simon',
    slot: 'torso',
    name: 'Jaqueta Abissal Violeta',
    setName: 'Anti-Espiral',
    rarity: 'epic',
    colorHex: 0x09090b,
    secondaryHex: 0x7e22ce,
  },
  {
    id: 'simon_anti_body',
    fighterId: 'simon',
    slot: 'body',
    name: 'Traje Sombrio Dimensional',
    setName: 'Anti-Espiral',
    rarity: 'rare',
    colorHex: 0x18181b,
    secondaryHex: 0x581c87,
  },
  {
    id: 'simon_anti_weapon',
    fighterId: 'simon',
    slot: 'weapon',
    name: 'Broca do Vazio Roxo',
    setName: 'Anti-Espiral',
    rarity: 'epic',
    colorHex: 0x9333ea,
    emissiveHex: 0x581c87,
  },

  // === ITADORI YUJI: ERA HEIAN ===
  {
    id: 'itadori_heian_head',
    fighterId: 'itadori',
    slot: 'head',
    name: 'Cabelo Neve & Marcas Ancestrais',
    setName: 'Era Heian',
    rarity: 'epic',
    colorHex: 0xf1f5f9,
    secondaryHex: 0x7e22ce,
  },
  {
    id: 'itadori_heian_torso',
    fighterId: 'itadori',
    slot: 'torso',
    name: 'Kimono Sombrio Rasgado',
    setName: 'Era Heian',
    rarity: 'epic',
    colorHex: 0x1e1b4b,
    secondaryHex: 0xe2e8f0,
  },
  {
    id: 'itadori_heian_body',
    fighterId: 'itadori',
    slot: 'body',
    name: 'Tatuagens Arcanas & Hakama',
    setName: 'Era Heian',
    rarity: 'rare',
    colorHex: 0x0f172a,
    secondaryHex: 0x6b21a8,
  },
  {
    id: 'itadori_heian_weapon',
    fighterId: 'itadori',
    slot: 'weapon',
    name: 'Kokusen Azul-Elétrico',
    setName: 'Era Heian',
    rarity: 'epic',
    colorHex: 0x38bdf8,
    emissiveHex: 0x0284c7,
  },
  // === GOJO SATORU: VAZIO CIBERNÉTICO 2099 ===
  {
    id: 'gojo_cyber_head',
    fighterId: 'gojo',
    slot: 'head',
    name: 'Cabelo Prata & Visor Neon',
    setName: 'Vazio Cibernético 2099',
    rarity: 'mythic',
    colorHex: 0xcbd5e1,
    secondaryHex: 0x06b6d4,
    emissiveHex: 0x0e7490,
  },
  {
    id: 'gojo_cyber_torso',
    fighterId: 'gojo',
    slot: 'torso',
    name: 'Sobretudo Carbono Neon',
    setName: 'Vazio Cibernético 2099',
    rarity: 'mythic',
    colorHex: 0x0f172a,
    secondaryHex: 0x22d3ee,
    emissiveHex: 0x083344,
  },
  {
    id: 'gojo_cyber_body',
    fighterId: 'gojo',
    slot: 'body',
    name: 'Traje Grafite & Botas Ciano',
    setName: 'Vazio Cibernético 2099',
    rarity: 'epic',
    colorHex: 0x1e293b,
    secondaryHex: 0x06b6d4,
  },
  {
    id: 'gojo_cyber_weapon',
    fighterId: 'gojo',
    slot: 'weapon',
    name: 'Energia Verde-Ácido & Magenta',
    setName: 'Vazio Cibernético 2099',
    rarity: 'mythic',
    colorHex: 0x4ade80,
    emissiveHex: 0x15803d,
  },

  // === BARBA BRANCA: TITÃ VULCÂNICO ===
  {
    id: 'wb_magma_head',
    fighterId: 'whitebeard',
    slot: 'head',
    name: 'Bandana Cinzas & Bigode Brasa',
    setName: 'Titã Vulcânico',
    rarity: 'mythic',
    colorHex: 0x1c1917,
    secondaryHex: 0xf97316,
    emissiveHex: 0x9a3412,
  },
  {
    id: 'wb_magma_torso',
    fighterId: 'whitebeard',
    slot: 'torso',
    name: 'Capa Carvão & Ombreiras Magma',
    setName: 'Titã Vulcânico',
    rarity: 'mythic',
    colorHex: 0x18181b,
    secondaryHex: 0xea580c,
    emissiveHex: 0x7c2d12,
  },
  {
    id: 'wb_magma_body',
    fighterId: 'whitebeard',
    slot: 'body',
    name: 'Calça Basalto & Botas Lava',
    setName: 'Titã Vulcânico',
    rarity: 'epic',
    colorHex: 0x27272a,
    secondaryHex: 0xdc2626,
  },
  {
    id: 'wb_magma_weapon',
    fighterId: 'whitebeard',
    slot: 'weapon',
    name: 'Bisento de Obsidiana Fundida',
    setName: 'Titã Vulcânico',
    rarity: 'mythic',
    colorHex: 0xf97316,
    secondaryHex: 0x18181b,
    emissiveHex: 0xc2410c,
  },

  // === SIMON: IMPERADOR DOURADO ===
  {
    id: 'simon_gold_head',
    fighterId: 'simon',
    slot: 'head',
    name: 'Cabelo Dourado & Óculos Chama',
    setName: 'Imperador Dourado',
    rarity: 'mythic',
    colorHex: 0xfacc15,
    secondaryHex: 0xf43f5e,
    emissiveHex: 0x854d0e,
  },
  {
    id: 'simon_gold_torso',
    fighterId: 'simon',
    slot: 'torso',
    name: 'Túnica Real Branca & Capa Rubi',
    setName: 'Imperador Dourado',
    rarity: 'mythic',
    colorHex: 0xf8fafc,
    secondaryHex: 0xe11d48,
  },
  {
    id: 'simon_gold_body',
    fighterId: 'simon',
    slot: 'body',
    name: 'Calça Perolada & Botas Ouro',
    setName: 'Imperador Dourado',
    rarity: 'epic',
    colorHex: 0xe2e8f0,
    secondaryHex: 0xfacc15,
  },
  {
    id: 'simon_gold_weapon',
    fighterId: 'simon',
    slot: 'weapon',
    name: 'Broca Solar Super Tengen',
    setName: 'Imperador Dourado',
    rarity: 'mythic',
    colorHex: 0xfacc15,
    secondaryHex: 0xfef08a,
    emissiveHex: 0xca8a04,
  },

  // === ITADORI YUJI: GRAU ESPECIAL ===
  {
    id: 'itadori_special_head',
    fighterId: 'itadori',
    slot: 'head',
    name: 'Cabelo Castanho-Escuro & Faixa',
    setName: 'Feiticeiro Grau Especial',
    rarity: 'rare',
    colorHex: 0x451a03,
    secondaryHex: 0x0f172a,
  },
  {
    id: 'itadori_special_torso',
    fighterId: 'itadori',
    slot: 'torso',
    name: 'Uniforme Jujutsu Azul-Meia-Noite',
    setName: 'Feiticeiro Grau Especial',
    rarity: 'epic',
    colorHex: 0x172554,
    secondaryHex: 0xfacc15,
  },
  {
    id: 'itadori_special_body',
    fighterId: 'itadori',
    slot: 'body',
    name: 'Calça Grafite & Tênis Gelo',
    setName: 'Feiticeiro Grau Especial',
    rarity: 'rare',
    colorHex: 0x1e293b,
    secondaryHex: 0xf8fafc,
  },
  {
    id: 'itadori_special_weapon',
    fighterId: 'itadori',
    slot: 'weapon',
    name: 'Kokusen Esmeralda',
    setName: 'Feiticeiro Grau Especial',
    rarity: 'mythic',
    colorHex: 0x10b981,
    emissiveHex: 0x047857,
  },
];

const RANK_TIERS = [
  { minLevel: 1, title: 'Novato da Arena', color: '#94a3b8' },
  { minLevel: 3, title: 'Lutador Promissor', color: '#38bdf8' },
  { minLevel: 6, title: 'Guerreiro Classe S', color: '#10b981' },
  { minLevel: 10, title: 'Comandante Supremo', color: '#a855f7' },
  { minLevel: 15, title: 'Imperador Crossover', color: '#f59e0b' },
  { minLevel: 22, title: 'Lenda dos Animes', color: '#ef4444' },
];

export const XP_PER_LEVEL = 250;

const createEmptyLoadout = (): FighterLoadout => ({
  head: null,
  torso: null,
  body: null,
  weapon: null,
});

const createDefaultEquipped = (): Record<FighterId, FighterLoadout> => ({
  gojo: createEmptyLoadout(),
  whitebeard: createEmptyLoadout(),
  simon: createEmptyLoadout(),
  itadori: createEmptyLoadout(),
  gyro: createEmptyLoadout(),
});

export function loadProgression(): PlayerProgression {
  const defaultEquipped = createDefaultEquipped();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerProgression>;
      return {
        xp: parsed.xp ?? 0,
        totalWins: parsed.totalWins ?? 0,
        totalMatches: parsed.totalMatches ?? 0,
        bestStreak: parsed.bestStreak ?? 0,
        fighterWins: {
          gojo: parsed.fighterWins?.gojo ?? 0,
          whitebeard: parsed.fighterWins?.whitebeard ?? 0,
          simon: parsed.fighterWins?.simon ?? 0,
          itadori: parsed.fighterWins?.itadori ?? 0,
          gyro: parsed.fighterWins?.gyro ?? 0,
        },
        unlockedGearIds: Array.isArray(parsed.unlockedGearIds) ? parsed.unlockedGearIds : [],
        unlockedSkins: Array.isArray(parsed.unlockedSkins) ? parsed.unlockedSkins : [],
        equipped: {
          gojo: { ...defaultEquipped.gojo, ...parsed.equipped?.gojo },
          whitebeard: { ...defaultEquipped.whitebeard, ...parsed.equipped?.whitebeard },
          simon: { ...defaultEquipped.simon, ...parsed.equipped?.simon },
          itadori: { ...defaultEquipped.itadori, ...parsed.equipped?.itadori },
          gyro: { ...defaultEquipped.gyro, ...parsed.equipped?.gyro },
        },
        redeemedCodes: Array.isArray(parsed.redeemedCodes) ? parsed.redeemedCodes : [],
      };
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
  return {
    xp: 0,
    totalWins: 0,
    totalMatches: 0,
    bestStreak: 0,
    fighterWins: { gojo: 0, whitebeard: 0, simon: 0, itadori: 0, gyro: 0 },
    unlockedGearIds: [], // Tudo começa bloqueado
    unlockedSkins: [],
    equipped: defaultEquipped,
    redeemedCodes: [],
  };
}

export function saveProgression(prog: PlayerProgression) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prog));
  } catch {
    // ignore storage errors
  }
}

export function getLevelInfo(xp: number): {
  level: number;
  currentXp: number;
  nextLevelXp: number;
  pct: number;
  rankTitle: string;
  rankColor: string;
} {
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const currentXp = xp % XP_PER_LEVEL;
  let rank = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (level >= tier.minLevel) rank = tier;
  }
  return {
    level,
    currentXp,
    nextLevelXp: XP_PER_LEVEL,
    pct: Math.min(100, Math.round((currentXp / XP_PER_LEVEL) * 100)),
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
  }
): { xpGained: number; leveledUp: boolean; newLevel: number } {
  const prevLevel = getLevelInfo(prog.xp).level;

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

  prog.totalMatches++;
  let xpGained = 45; // Participation base XP

  if (localWon) {
    prog.totalWins++;
    prog.fighterWins[localFighter] = (prog.fighterWins[localFighter] ?? 0) + 1;
    xpGained = 120;
    if (opts.mode === 'ai' && opts.difficulty === 'hard') xpGained += 40;
    else if (opts.mode === 'online_host' || opts.mode === 'online_guest') xpGained += 35;
    if (session.currentStreak >= 2) {
      xpGained += Math.min(75, (session.currentStreak - 1) * 20);
    }
    if (session.currentStreak > prog.bestStreak) {
      prog.bestStreak = session.currentStreak;
    }
  }

  prog.xp += xpGained;
  saveProgression(prog);

  const newLevel = getLevelInfo(prog.xp).level;
  return {
    xpGained,
    leveledUp: newLevel > prevLevel,
    newLevel,
  };
}

export function isGearUnlocked(gearId: string, prog: PlayerProgression = loadProgression()): boolean {
  return prog.unlockedGearIds.includes(gearId);
}

export function getFighterLoadout(
  fighterId: FighterId,
  prog: PlayerProgression = loadProgression()
): FighterLoadout {
  return { ...prog.equipped[fighterId] };
}

export function equipGear(
  fighterId: FighterId,
  slot: GearSlot,
  gearId: string | null,
  prog: PlayerProgression = loadProgression()
): boolean {
  if (gearId !== null && !prog.unlockedGearIds.includes(gearId)) {
    return false;
  }
  prog.equipped[fighterId][slot] = gearId;
  saveProgression(prog);
  return true;
}

export function getGearById(gearId: string | null): GearItem | undefined {
  if (!gearId) return undefined;
  return GEAR_CATALOG.find((g) => g.id === gearId);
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
    prog.unlockedGearIds = [];
    prog.equipped = createDefaultEquipped();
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
    const allIds = GEAR_CATALOG.map((g) => g.id);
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
    const magalIds = ['wb_magal_head', 'wb_magal_torso', 'wb_magal_body', 'wb_magal_weapon'];
    prog.unlockedGearIds = Array.from(new Set([...prog.unlockedGearIds, ...magalIds]));
    prog.equipped.whitebeard = {
      head: 'wb_magal_head',
      torso: 'wb_magal_torso',
      body: 'wb_magal_body',
      weapon: 'wb_magal_weapon',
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

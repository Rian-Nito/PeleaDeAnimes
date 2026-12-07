import { TowerDefinition, TowerModifier, TowerModifierId } from './types';
import { SASUKE_CRIMSON_REWARD_IDS } from '../cosmetics/expansionCatalog';

export const TOWER_MODIFIERS: Record<TowerModifierId, TowerModifier> = {
  none: {
    id: 'none',
    label: 'DUELO LIMPO',
    icon: '⚔️',
    description: 'Sem modificadores extras. Regras padrão da arena.',
    accentColor: '#94a3b8',
  },
  storm_surge: {
    id: 'storm_surge',
    label: 'MARÉ DE STORM',
    icon: '⚡',
    description: 'Barra Storm carrega 50% mais rápido para Awakening e Ultimates.',
    accentColor: '#38bdf8',
    stormGainMult: 1.5,
  },
  heavy_impact: {
    id: 'heavy_impact',
    label: 'IMPACTO BRUTAL',
    icon: '💥',
    description: 'Golpes pesados causam +25% de dano.',
    accentColor: '#f97316',
    heavyDamageMult: 1.25,
  },
  guard_pressure: {
    id: 'guard_pressure',
    label: 'PRESSÃO NA GUARDA',
    icon: '🛡️',
    description: 'Dano de guarda aumentado em +35%; defender exige mais precisão.',
    accentColor: '#facc15',
    guardDamageMult: 1.35,
  },
  awakened_boss: {
    id: 'awakened_boss',
    label: 'DESPERTAR SUPREMO',
    icon: '🔥',
    description: 'Luta final: o oponente inicia desperto com aura e poder amplificados.',
    accentColor: '#ef4444',
    stormGainMult: 1.35,
    opponentStartsAwakened: true,
  },
  magnetism: {
    id: 'magnetism',
    label: 'MAGNETISMO',
    icon: '🧲',
    description: 'Uma força suave aproxima os dois lutadores continuamente.',
    accentColor: '#a78bfa',
    magnetism: true,
  },
  mirror_controls: {
    id: 'mirror_controls',
    label: 'ESPELHO DE COMANDO',
    icon: '🪞',
    description: 'A cada 6s, controles de movimento ficam invertidos por 2.5s. O aviso sonoro antecipa cada pulso.',
    accentColor: '#c084fc',
    mirrorControls: true,
  },
  elastic_gravity: {
    id: 'elastic_gravity',
    label: 'GRAVIDADE ELÁSTICA',
    icon: '🪀',
    description: 'A gravidade oscila em ondas: 3.2s de flutuação e 2.8s de impacto pesado.',
    accentColor: '#38bdf8',
    elasticGravity: true,
  },
  storm_shuffle: {
    id: 'storm_shuffle',
    label: 'STORM EMBARALHADA',
    icon: '🔀',
    description: 'A cada 18s, as porcentagens de Storm dos dois lutadores são trocadas, com aviso sonoro 3s antes.',
    accentColor: '#facc15',
    stormShuffle: true,
  },
  uchiha_reflexes: {
    id: 'uchiha_reflexes', label: 'Reflexos Uchiha', icon: '眼', accentColor: '#fb7185',
    description: 'Leitura Sharingan dura 2 s a mais.', fighter: 'sasuke', rarity: 'rare', fighterEffects: { insightSeconds: 2 },
  },
  perfect_lightning: {
    id: 'perfect_lightning', label: 'Relâmpago Perfeito', icon: '⚡', accentColor: '#60a5fa',
    description: 'Chidori Perfeito causa 15% a mais de dano.',
    fighter: 'sasuke', rarity: 'rare', fighterEffects: { perfectChargeDamageMult: 1.15 },
  },
  dragons_breath: {
    id: 'dragons_breath', label: 'Sopro do Dragão', icon: '火', accentColor: '#fb923c',
    description: 'Projéteis e explosões Katon próprios têm raio 20% maior.',
    fighter: 'sasuke', rarity: 'rare', fighterEffects: { fireRadiusMult: 1.2 },
  },
  serpent_vitality: {
    id: 'serpent_vitality', label: 'Vitalidade da Serpente', icon: '蛇', accentColor: '#86efac',
    description: 'Renascimento da Serpente cura 25% a mais dentro do teto normal.',
    fighter: 'sasuke', rarity: 'epic', fighterEffects: { healingMult: 1.25 },
  },
  curse_amplification: {
    id: 'curse_amplification', label: 'Amplificação da Marca', icon: '呪', accentColor: '#c084fc',
    description: 'Antes do despertar, Sasuke ganha 20% a mais de Storm de combate.',
    fighter: 'sasuke', rarity: 'epic', fighterEffects: { awakeningStormGainMult: 1.2 },
  },
  heavenly_wrath: {
    id: 'heavenly_wrath', label: 'Fúria dos Céus', icon: '雷', accentColor: '#facc15',
    description: 'O bônus de dano do Kirin preparado sobe de 10% para 25%.',
    fighter: 'sasuke', rarity: 'legendary', fighterEffects: { preparedUltimateDamageMult: 1.25 },
  },
};

export function getTowerFighterModifier(fighter: TowerModifier['fighter'], id?: TowerModifierId) {
  const modifier = id && TOWER_MODIFIERS[id];
  return modifier && modifier.fighterEffects && modifier.fighter === fighter ? modifier : undefined;
}

export const TIME_TOWERS: TowerDefinition[] = [
  {
    id: 'tower_hebi', name: 'TRILHA DO HEBI', subtitle: 'Duelos de conversão, defesa e resistência a controle',
    permanent: true, themeColor: '#a78bfa', rotationSeconds: 3600, recommendedFighter: 'sasuke',
    rewardGearIds: SASUKE_CRIMSON_REWARD_IDS, bonusXpOnClear: 200,
    stages: [
      { stageNumber: 1, title: 'O desafio do feiticeiro', opponentId: 'itadori', difficulty: 'normal', modifierId: 'none' },
      { stageNumber: 2, title: 'O peso do impacto', opponentId: 'whitebeard', difficulty: 'hard', modifierId: 'heavy_impact' },
      { stageNumber: 3, title: 'Predador Amaldiçoado', opponentId: 'sasuke', difficulty: 'expert',
        modifierId: 'awakened_boss', isFinalBoss: true, controlResistant: true, opponentHpMult: 1.2 },
    ],
  },
  {
    id: 'tower_magal_iron',
    permanent: true,
    name: 'TORRE DA ACADEMIA',
    subtitle: 'Treino de força: assistência, impacto e combate de curta distância',
    themeColor: '#f59e0b',
    rotationSeconds: 3600,
    recommendedFighter: 'whitebeard',
    rewardGearIds: ['wb_magal_head', 'wb_magal_torso', 'wb_magal_body', 'wb_magal_weapon'],
    bonusXpOnClear: 300,
    modifierPool: ['heavy_impact', 'guard_pressure', 'magnetism'],
    stages: [
      {
        stageNumber: 1,
        title: 'Aquecimento no Ringue',
        opponentId: 'itadori',
        difficulty: 'easy',
        modifierId: 'none',
        opponentHpMult: 0.9,
      },
      {
        stageNumber: 2,
        title: 'Choque de Pesos',
        opponentId: 'simon',
        difficulty: 'normal',
        modifierId: 'heavy_impact',
        opponentHpMult: 1.0,
      },
      {
        stageNumber: 3,
        title: 'Fissura no Limite',
        opponentId: 'gojo',
        difficulty: 'hard',
        modifierId: 'guard_pressure',
        opponentHpMult: 1.1,
      },
      {
        stageNumber: 4,
        title: 'LUTA FINAL • O COLOSSO DESPERTO',
        opponentId: 'whitebeard',
        difficulty: 'hard',
        modifierId: 'awakened_boss',
        isFinalBoss: true,
        opponentHpMult: 1.25,
        opponentDamageMult: 1.15,
      },
    ],
  },
  {
    id: 'tower_gojo_cyber',
    name: 'TORRE DO VAZIO 2099',
    subtitle: 'Fluxo acelerado e precisão espacial até o duelo final',
    themeColor: '#06b6d4',
    rotationSeconds: 5400,
    recommendedFighter: 'gojo',
    rewardGearIds: ['gojo_cyber_head', 'gojo_cyber_torso', 'gojo_cyber_body', 'gojo_cyber_weapon'],
    bonusXpOnClear: 320,
    modifierPool: ['storm_surge', 'guard_pressure', 'magnetism'],
    roundAnomalyPool: ['mirror_controls', 'elastic_gravity', 'storm_shuffle'],
    stages: [
      {
        stageNumber: 1,
        title: 'Pulso de Energia',
        opponentId: 'simon',
        difficulty: 'easy',
        modifierId: 'storm_surge',
        opponentHpMult: 0.95,
      },
      {
        stageNumber: 2,
        title: 'Cerco de Guarda',
        opponentId: 'whitebeard',
        difficulty: 'normal',
        modifierId: 'guard_pressure',
        opponentHpMult: 1.05,
      },
      {
        stageNumber: 3,
        title: 'LUTA FINAL • SENHOR DO VAZIO',
        opponentId: 'gojo',
        difficulty: 'hard',
        modifierId: 'awakened_boss',
        isFinalBoss: true,
        opponentHpMult: 1.25,
        opponentDamageMult: 1.15,
      },
    ],
  },
  {
    id: 'tower_simon_gold',
    name: 'TORRE DA BROCA DOURADA',
    subtitle: 'Ímpeto espiral em ritmo crescente até o confronto decisivo',
    themeColor: '#facc15',
    rotationSeconds: 7200,
    recommendedFighter: 'simon',
    rewardGearIds: ['simon_gold_head', 'simon_gold_torso', 'simon_gold_body', 'simon_gold_weapon'],
    bonusXpOnClear: 320,
    modifierPool: ['storm_surge', 'heavy_impact', 'magnetism'],
    stages: [
      {
        stageNumber: 1,
        title: 'Primeira Faísca',
        opponentId: 'gojo',
        difficulty: 'easy',
        modifierId: 'storm_surge',
        opponentHpMult: 0.95,
      },
      {
        stageNumber: 2,
        title: 'Pressão Contínua',
        opponentId: 'itadori',
        difficulty: 'normal',
        modifierId: 'heavy_impact',
        opponentHpMult: 1.05,
      },
      {
        stageNumber: 3,
        title: 'LUTA FINAL • IMPERADOR ESPIRAL',
        opponentId: 'simon',
        difficulty: 'hard',
        modifierId: 'awakened_boss',
        isFinalBoss: true,
        opponentHpMult: 1.25,
        opponentDamageMult: 1.15,
      },
    ],
  },
  {
    id: 'tower_itadori_grade',
    name: 'TORRE DO GRAU ESPECIAL',
    subtitle: 'Combates diretos de alto impacto até o estágio final',
    themeColor: '#10b981',
    arenaRadius: 21,
    blackFlashFinisher: true,
    rotationSeconds: 4800,
    recommendedFighter: 'itadori',
    rewardGearIds: [
      'itadori_special_head',
      'itadori_special_torso',
      'itadori_special_body',
      'itadori_special_weapon',
    ],
    bonusXpOnClear: 300,
    modifierPool: ['heavy_impact', 'guard_pressure', 'magnetism'],
    stages: [
      {
        stageNumber: 1,
        title: 'Teste de Reação',
        opponentId: 'whitebeard',
        difficulty: 'easy',
        modifierId: 'none',
        opponentHpMult: 0.95,
      },
      {
        stageNumber: 2,
        title: 'Impacto Severo',
        opponentId: 'simon',
        difficulty: 'normal',
        modifierId: 'heavy_impact',
        opponentHpMult: 1.05,
      },
      {
        stageNumber: 3,
        title: 'LUTA FINAL • FÚRIA DO GRAU ESPECIAL',
        opponentId: 'itadori',
        difficulty: 'hard',
        modifierId: 'awakened_boss',
        isFinalBoss: true,
        opponentHpMult: 1.25,
        opponentDamageMult: 1.15,
      },
    ],
  },
  {
    id: 'tower_valorant',
    name: 'TORRE VALORANT',
    subtitle: 'Precisão, pressão e domínio tático no multiverso',
    themeColor: '#a78bfa',
    rotationSeconds: 7200,
    recommendedFighter: 'gojo',
    rewardSkin: 'gojo_glb',
    rewardGearIds: ['gojo_cyber_head', 'gojo_cyber_torso', 'gojo_cyber_body', 'gojo_cyber_weapon'],
    bonusXpOnClear: 340,
    modifierPool: ['storm_surge', 'heavy_impact', 'guard_pressure'],
    stages: [
      {
        stageNumber: 1,
        title: 'Ângulo de Entrada',
        opponentId: 'simon',
        difficulty: 'easy',
        modifierId: 'storm_surge',
        opponentHpMult: 0.95,
      },
      {
        stageNumber: 2,
        title: 'Controle de Área',
        opponentId: 'itadori',
        difficulty: 'normal',
        modifierId: 'guard_pressure',
        opponentHpMult: 1.05,
      },
      {
        stageNumber: 3,
        title: 'LUTA FINAL • ISO: ESCUDO PERFEITO',
        opponentId: 'gojo',
        opponentSkin: 'gojo_glb',
        difficulty: 'hard',
        modifierId: 'awakened_boss',
        isFinalBoss: true,
        opponentHpMult: 1.25,
        opponentDamageMult: 1.1,
      },
    ],
  },
];

export const TOWER_ROTATION_WINDOW_MS = 4 * 60 * 60 * 1000;
export const TOWER_ROTATION_XP_MULTIPLIER = 1.25;
export const TOWER_ROTATION_FEATURED_COUNT = 2;

export function getTowerRotationState(now = Date.now()): {
  windowIndex: number;
  nextRotationAt: number;
  activeTowerIds: string[];
} {
  const windowIndex = Math.floor(now / TOWER_ROTATION_WINDOW_MS);
  const rotating = TIME_TOWERS.filter((tower) => !tower.permanent);
  if (rotating.length === 0) {
    return { windowIndex, nextRotationAt: (windowIndex + 1) * TOWER_ROTATION_WINDOW_MS, activeTowerIds: [] };
  }
  const count = Math.min(TOWER_ROTATION_FEATURED_COUNT, rotating.length);
  const start = ((windowIndex * count) % rotating.length + rotating.length) % rotating.length;
  const activeTowerIds = Array.from({ length: count }, (_, offset) =>
    rotating[(start + offset) % rotating.length].id
  );
  return {
    windowIndex,
    nextRotationAt: (windowIndex + 1) * TOWER_ROTATION_WINDOW_MS,
    activeTowerIds,
  };
}

export function getTowerById(towerId: string): TowerDefinition | undefined {
  return TIME_TOWERS.find((t) => t.id === towerId);
}

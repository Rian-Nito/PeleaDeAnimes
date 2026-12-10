import type { FighterId, GearItem, GearRarity, GearSlot } from '../types';
import type { PaletteChannels } from './paletteChannels';
import { EXPANSION_PIECES } from './expansionCatalog';

export const GEAR_SLOTS: readonly GearSlot[] = ['hair', 'head', 'torso', 'body', 'weapon', 'steelBall', 'mount', 'power', 'palette', 'powerStyle'];

export const GEAR_SLOT_LABELS: Record<GearSlot, string> = {
  hair: 'Cabelo', head: 'Cabeça', torso: 'Tronco', body: 'Parte inferior',
  weapon: 'Equipamento', mount: 'Montaria', power: 'Aura', palette: 'Paleta',
  steelBall: 'Steel Balls',
  powerStyle: 'Poderes',
};

export const RARITY_LABELS: Record<GearRarity, string> = {
  common: 'Comum', uncommon: 'Incomum', rare: 'Raro', epic: 'Épico', mythic: 'Lendário',
};

function piece(
  key: string, fighterId: FighterId, slot: GearSlot, name: string, setName: string,
  rarity: GearRarity, colorHex: number, secondaryHex: number, description: string,
): GearItem {
  const id = `mv_${key}`;
  return { id, fighterId, slot, name, setName, rarity, colorHex, secondaryHex, description, meshId: id };
}

const paletteThemes: Record<string, string> = {
  obsidian: 'Grafite e aço nas áreas de roupa e armadura.',
  crimson: 'Vermelho escuro aplicado ao tronco, com detalhes quentes e ferragens escuras.',
  arctic: 'Azul-gelo em áreas amplas e índigo nas partes de tecido secundárias.',
  emerald: 'Verde profundo, menta e dourado nos detalhes.',
  amethyst: 'Violeta de tom médio com faixas em lavanda e acentos claros.',
  celestial: 'Marfim e pervinca na roupa, cabelo azul-claro e ornamentos frios no Despertar.',
  abyss: 'Carvão violeta, máscara escura e acentos roxos em pele, marcas e lâmina compatíveis.',
  sakura: 'Rosa claro nas áreas amplas, ameixa nas secundárias.',
  desert: 'Ocre, cinza mineral e areia nos detalhes.',
  neon: 'Verde luminoso e magenta sobre tecido escuro.',
  imperial: 'Preto e ouro com canais próprios para venda, arma e montaria.',
  bloodmoon: 'Vinho nas áreas amplas e vermelho vivo nas faixas e acentos.',
  ocean: 'Azul-petróleo, água-marinha e espuma clara.',
  sunset: 'Coral e laranja com acentos de luz dourada.',
  arcade: 'Azul, rosa e amarelo em faixas de contraste.',
  inverse: 'Uniforme claro, cabelo escuro e venda marfim quando compatível.',
  forest: 'Oliva, terra e couro, com cor própria para a pelagem de Valkyrie.',
};

function palette(
  key: string, name: string, rarity: GearRarity, colorHex: number, secondaryHex: number, accentHex: number,
  channels: PaletteChannels = {
    'upperBody.primary': colorHex, 'upperBody.secondary': secondaryHex, 'upperBody.details': accentHex,
    'collar.primary': colorHex, 'sleeves.primary': colorHex, 'armor.primary': colorHex, 'armor.details': accentHex,
    'lowerBody.primary': colorHex, 'lowerBody.details': secondaryHex, 'footwear.primary': secondaryHex,
    'footwear.details': accentHex, 'belt.primary': secondaryHex, 'gloves.primary': secondaryHex,
    'equipment.details': accentHex, 'weapon.details': accentHex,
  },
  awakeningChannels?: PaletteChannels,
): GearItem {
  return { id: `mv_palette_${key}`, fighterId: 'universal', slot: 'palette', name, setName: 'Paletas', rarity,
    colorHex, secondaryHex, accentHex, channels, awakeningChannels, description: paletteThemes[key] };
}

export const MULTIVERSE_PIECES: readonly GearItem[] = [
  ...EXPANSION_PIECES,
  piece('gojo_wind', 'gojo', 'hair', 'Cabelo ao Vento', 'Ronin', 'uncommon', 0xe9eef9, 0xb8c8df, 'Mechas longas projetadas para trás.'),
  piece('gojo_fringe', 'gojo', 'hair', 'Franja Descontraída', 'Urbano', 'common', 0xe9eef9, 0xb8c8df, 'Franja assimétrica de mechas largas.'),
  piece('gojo_wrap', 'gojo', 'head', 'Faixa do Feiticeiro', 'Ronin', 'common', 0x37415a, 0xdccdbc, 'Faixa facetada com nó lateral.'),
  piece('gojo_specs', 'gojo', 'head', 'Óculos do Professor', 'Urbano', 'rare', 0x182332, 0xb9d6e7, 'Lentes redondas e armação metálica.'),
  piece('gojo_collar', 'gojo', 'torso', 'Casaco de Viajante', 'Ronin', 'rare', 0x404f62, 0xb5a18c, 'Gola aberta, lapelas cruzadas e abas traseiras.'),
  piece('gojo_cyber', 'gojo', 'torso', 'Jaqueta Vetorial', 'Cyber', 'epic', 0x233049, 0x46def1, 'Peitoral segmentado e ombros chanfrados.'),
  piece('gojo_greaves', 'gojo', 'body', 'Caneleiras Vetoriais', 'Cyber', 'uncommon', 0x233049, 0x46def1, 'Placas trapezoidais ajustadas às botas.'),
  piece('gojo_cuffs', 'gojo', 'weapon', 'Braceletes de Trânsito', 'Ronin', 'uncommon', 0x4a5367, 0xb5a18c, 'Par de braceletes de tecido e metal.'),
  piece('gojo_orbit', 'gojo', 'power', 'Órbita Celestial', 'Celestial', 'mythic', 0x83bcff, 0xcbdcff, 'Arco de estrelas que surge durante o Awakening.'),
  piece('wb_crown', 'whitebeard', 'head', 'Diadema do Capitão', 'Imperial', 'rare', 0x32232b, 0xe0ad57, 'Coroa baixa sobre a bandana.'),
  piece('wb_epaulettes', 'whitebeard', 'torso', 'Dragonas Imperiais', 'Imperial', 'epic', 0x762b38, 0xe0ad57, 'Ombreiras grandes com franjas de metal.'),
  piece('wb_boots', 'whitebeard', 'body', 'Botas de Comando', 'Imperial', 'uncommon', 0x392831, 0xe0ad57, 'Protetores altos e biqueiras de capitão.'),
  piece('wb_bisento', 'whitebeard', 'weapon', 'Bisento do Eclipse', 'Abissal', 'mythic', 0x434668, 0xa58add, 'Lâmina bifurcada, haste escura e contrapeso.'),
  piece('itadori_band', 'itadori', 'head', 'Faixa de Treino', 'Urbano', 'common', 0x882b41, 0xdd9b92, 'Tira esportiva com costura elevada.'),
  piece('itadori_vest', 'itadori', 'torso', 'Colete de Campo', 'Ronin', 'rare', 0x37423e, 0xd6b88a, 'Colete curto com placas e bolsos.'),
  piece('itadori_knees', 'itadori', 'body', 'Joelheiras de Impacto', 'Urbano', 'uncommon', 0x392d3d, 0xef5550, 'Joelheiras facetadas sobre cintas largas.'),
  piece('itadori_gauntlet', 'itadori', 'weapon', 'Manoplas de Choque', 'Cyber', 'epic', 0x4c384a, 0xe85f72, 'Proteção articulada com cristas sobre os punhos.'),
  piece('simon_goggles', 'simon', 'head', 'Óculos de Oficina', 'Arcade', 'common', 0x3e4659, 0xf8b668, 'Visor duplo com bordas sextavadas.'),
  piece('simon_flight', 'simon', 'torso', 'Arnês de Piloto', 'Arcade', 'rare', 0x334971, 0xf8b668, 'Correias cruzadas, fivela e mochila compacta.'),
  piece('simon_boots', 'simon', 'body', 'Botas de Escavação', 'Arcade', 'uncommon', 0x393a48, 0xffb34c, 'Carcaças mecânicas com pistões na canela.'),
  piece('simon_drill', 'simon', 'weapon', 'Broca Triangular', 'Cyber', 'epic', 0x2b5260, 0x98f3cb, 'Três estágios em metal com aletas externas.'),
  piece('gyro_hat', 'gyro', 'head', 'Chapéu do Viajante', 'Ronin', 'rare', 0x5d3955, 0xe5ba78, 'Copa chanfrada e aba com bordas elevadas.'),
  piece('gyro_coat', 'gyro', 'torso', 'Sobretudo de Viajante', 'Ronin', 'epic', 0x5d3955, 0xe5ba78, 'Lapelas e caudas divididas.'),
  piece('gyro_holster', 'gyro', 'body', 'Coldres de Trilha', 'Ronin', 'uncommon', 0x3b2d3f, 0xe5ba78, 'Coldres rígidos montados no quadril.'),
  piece('gyro_spurs', 'gyro', 'weapon', 'Bracelete de Rotação', 'Celestial', 'common', 0x3b4757, 0x93dba4, 'Disco de latão no antebraço livre.'),
  piece('gyro_ball', 'gyro', 'steelBall', 'Steel Ball Armilar', 'Celestial', 'mythic', 0x526783, 0xdfc284, 'Núcleo facetado cercado por nervuras metálicas.'),
  piece('gyro_saddle', 'gyro', 'mount', 'Sela do Desfiladeiro', 'Ronin', 'rare', 0x483040, 0xd7ac72, 'Manta facetada e bolsas laterais para Valkyrie.'),
];

export const MULTIVERSE_PALETTES: readonly GearItem[] = [
  palette('obsidian', 'Obsidiana', 'common', 0x262935, 0x707889, 0xb4c7d2),
  palette('crimson', 'Carmesim', 'common', 0x833442, 0x3a252e, 0xe9a18e, {
    'upperBody.primary': 0x833442, 'collar.primary': 0x833442, 'sleeves.primary': 0x833442,
    'upperBody.details': 0x23181b, 'armor.primary': 0x833442, 'armor.details': 0xe9a18e,
  }),
  palette('royal', 'Ouro Real', 'rare', 0x51426b, 0xb68033, 0xffdc81),
  palette('arctic', 'Ártica', 'uncommon', 0xa8d0e2, 0x394d74, 0xf4fcff),
  palette('midnight', 'Meia-noite', 'common', 0x222751, 0x464c78, 0x88a0d5),
  palette('emerald', 'Esmeralda', 'uncommon', 0x245c52, 0x9dc8a6, 0xdbba69),
  palette('amethyst', 'Ametista', 'rare', 0x624277, 0xa98fc3, 0xecccfa),
  palette('celestial', 'Celestial', 'mythic', 0xe5dfdb, 0x5e75ac, 0xf7dd98, {
    'hair.primary': 0xa8caf1, 'hair.secondary': 0x748fbe, 'eyes.iris': 0x9a70e2, 'face.brows': 0x587397,
    'headAccessory.details': 0xc2cdd9, 'glasses.frame': 0xc2cdd9, 'glasses.lens': 0x5e75ac,
    'upperBody.primary': 0xe5dfdb, 'upperBody.details': 0x5e75ac, 'collar.primary': 0xe5dfdb,
    'armor.primary': 0xe5dfdb, 'armor.details': 0x5e75ac, 'mount.details': 0xc2cdd9,
  }, { 'awakening.trim': 0xa7c9ff, 'awakening.weapon': 0x8dc9ed }),
  palette('abyss', 'Abissal', 'mythic', 0x1d2335, 0x75469f, 0xbfa7ff, {
    'skin.base': 0xb9a4ad, 'face.marks': 0x613e80, 'eyes.iris': 0xa17be0,
    'mask.primary': 0x1d2335, 'mask.details': 0x9162bd, 'upperBody.primary': 0x1d2335,
    'armor.primary': 0x30273e, 'weapon.blade': 0x75469f, 'accessory.primary': 0x504474,
  }),
  palette('sakura', 'Sakura', 'uncommon', 0xd898aa, 0x61445c, 0xffdee8),
  palette('desert', 'Deserto', 'common', 0x907253, 0x4b5252, 0xe9c08c),
  palette('neon', 'Neon', 'epic', 0x282848, 0x20c09e, 0xff5eac),
  palette('mono', 'Monocromática', 'common', 0x33363c, 0x9e9ea8, 0xe9ecef),
  palette('imperial', 'Imperial', 'epic', 0x292631, 0xb88a4d, 0xffdda0, {
    'hair.primary': 0xf1edf0, 'eyes.iris': 0xe5ab4e, 'blindfold.fabric': 0xb88a4d, 'blindfold.details': 0xffdda0,
    'upperBody.primary': 0x292631, 'upperBody.secondary': 0x49303e, 'upperBody.details': 0xffdda0,
    'armor.primary': 0x292631, 'armor.details': 0xffdda0, 'lowerBody.primary': 0x25222a,
    'hat.details': 0xb88a4d, 'belt.primary': 0xb88a4d, 'footwear.primary': 0x3b2924,
    'weapon.blade': 0xd2b483, 'weapon.handle': 0x463237, 'mount.primary': 0x49303e, 'mount.details': 0xffdda0,
  }, { 'awakening.trim': 0xffbf63, 'awakening.weapon': 0xffd889, 'awakening.mount': 0xdbb97b }),
  palette('bloodmoon', 'Lua de Sangue', 'rare', 0x4a293c, 0xaa4043, 0xfca98e),
  palette('ocean', 'Oceano', 'uncommon', 0x275876, 0x418f98, 0xa6ebde),
  palette('sunset', 'Poente', 'rare', 0x934e62, 0xbd754e, 0xffcb81),
  palette('arcade', 'Arcade', 'uncommon', 0x475a94, 0xc75175, 0xf2d566),
  palette('inverse', 'Contraluz', 'uncommon', 0xcac3b5, 0x2f414e, 0xfb9954, {
    'hair.primary': 0x22202a, 'hair.secondary': 0x373144, 'blindfold.fabric': 0xf2ecdf,
    'upperBody.primary': 0xcac3b5, 'upperBody.details': 0x2f414e, 'lowerBody.primary': 0x2a272f,
  }),
  palette('forest', 'Mata', 'common', 0x414e3b, 0x756343, 0xc5d284, {
    'upperBody.primary': 0x414e3b, 'lowerBody.primary': 0x302c26, 'belt.primary': 0x756343,
    'footwear.primary': 0x4d3d31, 'mount.coat': 0x6f4a36, 'mount.primary': 0x414e3b,
    'mount.hooves': 0x302c26, 'mount.details': 0x7f6042,
  }),
];

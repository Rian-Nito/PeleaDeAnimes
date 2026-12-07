import type { FxEventPayload } from '../engine/net';
import type { FighterId, GearItem, GearRarity } from '../types';

export type PowerShape = 'prism' | 'orbit' | 'crystal' | 'circuit' | 'horizon' | 'glacier' | 'ember'
  | 'bolt' | 'void' | 'rupture' | 'spirit' | 'seal' | 'gear' | 'spiral' | 'ratio';

interface PowerAppearance {
  shape: PowerShape;
  color: number;
  detail: number;
  emission: number;
}

export interface PowerProfile extends GearItem {
  fighterId: FighterId;
  slot: 'powerStyle';
  appearance: PowerAppearance;
  awakening?: Partial<PowerAppearance>;
}

const schools = {
  gojo: ['Ilimitado', 'Ilimitado Clássico'], whitebeard: ['Gura Gura', 'Gura Clássica'],
  itadori: ['Energia Amaldiçoada', 'Energia Clássica'], simon: ['Energia Espiral', 'Espiral Clássica'],
  gyro: ['Rotação', 'Rotação Clássica'],
  sasuke: ['Chakra', 'Chakra Clássico'],
} satisfies Record<FighterId, [string, string]>;

export const classicPowerName = (fighter: FighterId) => schools[fighter][1];

function profile(fighterId: FighterId, key: string, name: string, rarity: GearRarity, shape: PowerShape,
  color: number, detail: number, description: string, awakening?: Partial<PowerAppearance>): PowerProfile {
  return { id: `mvc_${fighterId}_${key}`, fighterId, name, rarity, slot: 'powerStyle', setName: schools[fighterId][0],
    colorHex: color, secondaryHex: detail, description, awakening,
    appearance: { shape, color, detail, emission: rarity === 'rare' ? .54 : .72 } };
}

export const POWER_PROFILES: readonly PowerProfile[] = [
  profile('whitebeard', 'crystal', 'Gura Cristalina', 'rare', 'crystal', 0x9ceaf2, 0xe8ffff, 'Núcleos facetados e lascas compridas quebram a superfície das bolhas sísmicas.'),
  profile('whitebeard', 'glacial', 'Gura Glacial', 'rare', 'glacier', 0x75b9ed, 0xeffbff, 'Fissuras em seis direções e lâminas de gelo acompanham os impactos sísmicos.'),
  profile('whitebeard', 'infernal', 'Gura Infernal', 'epic', 'ember', 0xf96c27, 0xffd899, 'Bolhas de brasa, fissuras incandescentes e um rastro curto de brasas.', { detail: 0xfff4ad }),
  profile('whitebeard', 'storm', 'Gura Tempestuosa', 'epic', 'bolt', 0x7d9cff, 0xe6f8ff, 'Descargas quebradas convergem sobre o núcleo das rupturas.'),
  profile('whitebeard', 'abyss', 'Gura Abissal', 'epic', 'void', 0x7451ba, 0xdfbeff, 'Fissuras violetas atravessam um núcleo escuro com bordas luminosas.'),
  profile('whitebeard', 'rupture', 'Ruptura do Mundo', 'mythic', 'rupture', 0x5ee5f1, 0xfff0bb, 'Aros fendidos e fissuras em camadas. No despertar, os arcos se abrem em placas tectônicas.', { color: 0xa0e9f1, detail: 0xffd277, emission: .86 }),
  profile('gojo', 'prism', 'Ilimitado Prismático', 'rare', 'prism', 0xa5e9ff, 0xf4ceff, 'Prismas suspensos refratam a cor original de cada manifestação.'),
  profile('gojo', 'astral', 'Ilimitado Astral', 'epic', 'orbit', 0x9ca9ff, 0xffecb2, 'Anéis orbitais e estrelas acompanham as manifestações do Ilimitado.'),
  profile('gojo', 'crystal', 'Ilimitado Cristalino', 'epic', 'crystal', 0xa6dcea, 0xe9ffff, 'Fragmentos compridos emolduram núcleos de geometria angular.'),
  profile('gojo', 'cyber', 'Ilimitado Cibernético', 'epic', 'circuit', 0x59e5e6, 0xaaf4ff, 'Segmentos de circuito e fragmentos digitais desenham as distorções.'),
  profile('gojo', 'horizon', 'Horizonte de Eventos', 'mythic', 'horizon', 0x9976ef, 0xffedca, 'Órbitas interrompidas comprimem o núcleo. No despertar, uma segunda órbita se abre.', { detail: 0xffe68d, emission: .85 }),
  profile('itadori', 'spirit', 'Punhos Espirituais', 'rare', 'spirit', 0x77d9ce, 0xd1fff0, 'Anéis translúcidos e fragmentos triangulares marcam o eco do Punho Divergente.'),
  profile('itadori', 'storm', 'Energia Tempestuosa', 'rare', 'bolt', 0x90a7ff, 0xe1e8ff, 'Pequenas descargas angulares acompanham punhos e impactos.'),
  profile('itadori', 'infernal', 'Energia Infernal', 'epic', 'ember', 0xf9934b, 0xffdf83, 'Brasas alongadas se desprendem dos punhos e dos cortes.'),
  profile('itadori', 'corrupted', 'Energia Corrompida', 'epic', 'void', 0x9464ca, 0xedb2e6, 'Fragmentos irregulares abrem espaço para a assinatura de Sukuna.', { shape: 'rupture', detail: 0xff9caa }),
  profile('itadori', 'calamity', 'Selos da Calamidade', 'mythic', 'seal', 0xb58b55, 0xffdfb3, 'Placas de contenção cercam o impacto. Em Sukuna, os selos se rompem junto aos cortes.', { shape: 'rupture', detail: 0xffa27b, emission: .86 }),
  profile('simon', 'industrial', 'Espiral Industrial', 'rare', 'gear', 0x9cb8a7, 0xffd89c, 'Aros mecânicos dentados acompanham as brocas energéticas.'),
  profile('simon', 'celestial', 'Espiral Celeste', 'epic', 'orbit', 0x73d8bb, 0xdef4ff, 'Órbitas luminosas e poeira estelar acompanham a propulsão.'),
  profile('simon', 'cyber', 'Espiral Cibernética', 'epic', 'circuit', 0x67f1c8, 0x9ad9ff, 'Guia segmentada e fragmentos digitais ao redor das brocas.'),
  profile('simon', 'infinite', 'Espiral Infinita', 'mythic', 'spiral', 0x88e5a7, 0xffe799, 'Arcos helicoidais cercam a broca e ganham uma camada na forma desperta.', { detail: 0xfff4b8, emission: .87 }),
  profile('gyro', 'steel', 'Rotação de Aço', 'rare', 'gear', 0x94c2ad, 0xd1e9e5, 'Aros mecânicos pontuam os impactos sem cobrir os anéis de fase.'),
  profile('gyro', 'spectral', 'Rotação Espectral', 'epic', 'spirit', 0xa1a9ff, 0xe4cefb, 'Rastros e fragmentos espectrais acompanham a Rotação.'),
  profile('gyro', 'ratio', 'Proporção Celeste', 'mythic', 'ratio', 0x83e2af, 0xeac568, 'Arcos em proporção áurea e ornamentos do Ball Breaker.', { detail: 0xffecab, emission: .86 }),
];

const profiles = new Map(POWER_PROFILES.map(item => [item.id, item]));
export function getPowerProfile(id: string | null | undefined, fighter?: FighterId) {
  const profile = id ? profiles.get(id) : undefined;
  return fighter && profile?.fighterId !== fighter ? undefined : profile;
}

export interface PowerVisualSelection {
  id: string;
  awakened: boolean;
  detail?: number;
}

export function resolvePowerAppearance(selection?: PowerVisualSelection) {
  const profile = getPowerProfile(selection?.id);
  if (!profile) return undefined;
  const form = { ...profile.appearance, ...(selection?.awakened ? profile.awakening : undefined) };
  const detail = selection?.detail;
  return { ...form, detail: typeof detail === 'number' && Number.isInteger(detail) && detail >= 0 && detail <= 0xffffff ? detail : form.detail };
}

export const POWER_EVENTS: Record<FighterId, readonly FxEventPayload['fx'][]> = {
  gojo: ['domain', 'purple', 'laser', 'afterimage', 'shockwave', 'awakening_power'],
  whitebeard: ['quake', 'rocks', 'pillars', 'tsunamis', 'shockwave', 'awakening_power'],
  itadori: ['divergent_echo', 'cursed_cuts', 'shrine', 'shockwave', 'awakening_power'],
  simon: ['drills', 'gigadrill', 'shockwave', 'awakening_power'],
  gyro: ['gyro_spin', 'rotation_orbit', 'shockwave', 'afterimage', 'awakening_power'],
  sasuke: [],
};

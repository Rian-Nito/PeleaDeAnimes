import type { FighterId, FighterLoadout, GearItem, GearRarity, GearSlot } from '../types';
import { CURATED_OUTFIT_IDS } from './curation';

export type HeadPattern = 'scrub' | 'desert' | 'winter' | 'racer' | 'tricorn' | 'tracker' | 'hood' | 'knight'
  | 'visor' | 'specter' | 'orbit' | 'sweatband' | 'sport' | 'street' | 'tape' | 'festival'
  | 'goggles' | 'ring' | 'slick' | 'scar' | 'tactical' | 'oni' | 'heian' | 'seal' | 'monocle' | 'worn' | 'pilot';
export type CoatPattern = 'apron' | 'poncho' | 'parka' | 'racing' | 'asymmetric' | 'duster'
  | 'ceremony' | 'plate' | 'panels' | 'tattered' | 'sunburst' | 'hoodie' | 'jersey' | 'bomber'
  | 'zipper' | 'yukata' | 'oversized' | 'ring' | 'gakuran' | 'shibuya' | 'tactical' | 'oni' | 'heian' | 'bound'
  | 'hebi_disciple' | 'hebi_taka' | 'hebi_dark' | 'hebi_crimson';
export type LegPattern = 'medical' | 'travel' | 'winter' | 'race' | 'flared' | 'chaps' | 'ceremony' | 'plate'
  | 'servo' | 'ragged' | 'golden' | 'denim' | 'track' | 'casual' | 'jogger' | 'sandals'
  | 'cargo' | 'shorts' | 'school' | 'torn' | 'tactical' | 'hakama' | 'wrap';
export type BallPattern = 'braced' | 'segment' | 'gear' | 'polyhedral' | 'royal' | 'cyber' | 'infinite';
export type MountPattern = 'traveler' | 'racing' | 'hunter' | 'royal' | 'cyber' | 'spectral' | 'golden';
export type FistPattern = 'training' | 'mma' | 'reinforced' | 'exorcist' | 'talismans' | 'cyber' | 'calamity' | 'chains';
export type AccessoryPattern = 'loose' | 'tail' | 'braids' | 'swept' | 'tied' | 'relaxed' | 'spiked' | 'slick' | 'undercut' | 'messy'
  | 'sheriff' | 'longbrim' | 'worn' | 'topper' | 'slit' | 'pilot' | 'monocle' | 'cowboy' | 'traveler' | 'scar';
export type WeaponPattern = 'twin' | 'imperial' | 'anchor' | 'piston' | 'segmented' | 'helix'
  | 'kusanagi_disciple' | 'kusanagi_taka' | 'kusanagi_dark' | 'kusanagi_crimson';

export type ExpansionAppearance =
  | { kind: 'head'; pattern: HeadPattern }
  | { kind: 'coat'; pattern: CoatPattern }
  | { kind: 'legs'; pattern: LegPattern }
  | { kind: 'ball'; pattern: BallPattern }
  | { kind: 'mount'; pattern: MountPattern }
  | { kind: 'fists'; pattern: FistPattern }
  | { kind: 'weapon'; pattern: WeaponPattern }
  | { kind: 'hair' | 'accessory'; pattern: AccessoryPattern };

type ThemeFighter = FighterId;
export interface OutfitTheme {
  id: string;
  fighterId: ThemeFighter;
  name: string;
  rarity: GearRarity;
  collection: string;
  description: string;
  pieces: readonly ExpansionItem[];
}
export interface ExpansionItem extends GearItem {
  appearance: ExpansionAppearance;
}

const COL = {
  cyber: 'Cyber', royal: 'Real', abyss: 'Abissal', golden: 'Rotação Áurea',
  worn: 'Marcas de Batalha', traditional: 'Tradição',
  frontier: 'Fronteira', campus: 'Sugisawa', street: 'Urbano',
};

function outfit(fighterId: ThemeFighter, key: string, name: string, rarity: GearRarity, collection: string,
  base: number, trim: number, description: string,
  head: [HeadPattern, string, string], coat: [CoatPattern, string, string], legs: [LegPattern, string, string],
  weapon?: [WeaponPattern, string, string],
): OutfitTheme {
  const id = `${fighterId}_${key}`;
  const create = (slot: GearSlot, label: string, details: string, appearance: ExpansionAppearance): ExpansionItem => {
    const itemId = `mvx_${id}_${slot}`;
    return { id: itemId, meshId: itemId, fighterId, slot, name: label, setName: name, rarity, colorHex: base,
      secondaryHex: trim, description: details, appearance };
  };
  return { id, fighterId, name, rarity, collection, description, pieces: [
    create('head', head[1], head[2], { kind: 'head', pattern: head[0] }),
    create('torso', coat[1], coat[2], { kind: 'coat', pattern: coat[0] }),
    create('body', legs[1], legs[2], { kind: 'legs', pattern: legs[0] }),
    ...(weapon ? [create('weapon', weapon[1], weapon[2], { kind: 'weapon', pattern: weapon[0] })] : []),
  ] };
}

export const GYRO_OUTFITS: readonly OutfitTheme[] = [
  outfit('gyro', 'executioner', 'Carrasco de Nápoles', 'epic', COL.traditional, 0x45334e, 0xbd9c59,
    'Túnica cerimonial de gola alta e ombreiras circulares. No despertar, o capuz abre em duas placas.',
    ['hood', 'Capuz do Carrasco', 'Capuz facetado com abertura frontal e gola cervical.'],
    ['ceremony', 'Túnica do Carrasco', 'Manto curto de bordas pesadas com medalhões e ombros esféricos.'],
    ['ceremony', 'Botas do Carrasco', 'Caneleiras altas e coldres cobertos por abas cerimoniais.']),
  outfit('gyro', 'winter', 'Expedição Invernal', 'rare', COL.frontier, 0x606c79, 0xdad4c3,
    'Casaco de volume amplo, forro de pelagem facetada e botas com cano pesado.',
    ['winter', 'Chapéu de Inverno', 'Copa baixa com abas que protegem as orelhas.'],
    ['parka', 'Parka da Expedição', 'Forro espesso, painel de botões e punhos largos.'],
    ['winter', 'Botas da Expedição', 'Botas isoladas com duas costuras em relevo.']),
  outfit('gyro', 'bounty', 'Caçador de Recompensas', 'rare', COL.frontier, 0x544039, 0xb36e56,
    'Sobretudo de couro, chapéu de aba quebrada e chaps. O lenço desce no despertar.',
    ['tracker', 'Chapéu e Lenço do Caçador', 'Aba curva e tecido que protege o maxilar.'],
    ['duster', 'Sobretudo de Rastreador', 'Lapelas longas, caudas divididas e costura de couro.'],
    ['chaps', 'Chaps e Esporas', 'Perneiras abertas e esporas arredondadas.']),
  outfit('gyro', 'knight', 'Cavaleiro de Nápoles', 'epic', COL.royal, 0x43556a, 0xcaa468,
    'Placas renascentistas com capa real curta e coldres articulados.',
    ['knight', 'Elmo Renascentista', 'Capacete facetado em coroa baixa e face aberta.'],
    ['plate', 'Couraça de Nápoles', 'Peitoral convexo, falhas gravadas e ombreiras sobrepostas.'],
    ['plate', 'Grevas e Coldres Reais', 'Placas de canela sobre botas largas e bolsas articuladas.']),
  outfit('gyro', 'infinite', 'Mestre da Rotação Infinita', 'mythic', COL.golden, 0x30564c, 0xd6b568,
    'Capa radial e medalhões. No despertar, uma coroa de espirais se destaca das costas.',
    ['orbit', 'Chapéu dos Meridianos', 'Copa poligonal e órbitas gravadas sobre a aba.'],
    ['sunburst', 'Manto da Rotação Infinita', 'Capa em leque com relevo concêntrico e painel em espiral.'],
    ['golden', 'Coldres dos Meridianos', 'Coldres duplos com berços circulares e placas curvadas.']),
  outfit('gyro', 'surgeon', 'Cirurgião Zeppeli', 'uncommon', COL.frontier, 0xb6c2b4, 0x466b68,
    'Avental de instrumentos e touca. A máscara se dobra sobre a gola durante a Rotação Áurea.',
    ['scrub', 'Touca e Máscara Médica', 'Touca de tecido com costuras e máscara pregueada.'],
    ['apron', 'Avental Cirúrgico', 'Túnica transpassada e bolso duplo para instrumentos.'],
    ['medical', 'Calça do Cirurgião', 'Calça de tecido solto e sapatos baixos com bico redondo.']),
  outfit('gyro', 'dunes', 'Viajante do Deserto', 'common', COL.frontier, 0x94805d, 0xc1a674,
    'Poncho largo, aba circular e bolsas de tecido sobre botas de viagem.',
    ['desert', 'Chapéu das Dunas', 'Abas largas e base baixa com tira de tecido.'],
    ['poncho', 'Poncho das Dunas', 'Tecido contínuo na cintura com abertura assimétrica.'],
    ['travel', 'Calça e Botas das Dunas', 'Calças reforçadas e tiras de couro nas botas.']),
  outfit('gyro', 'final_race', 'Última Corrida', 'rare', COL.worn, 0x505b52, 0xb4926a,
    'Jaqueta de corrida compacta, caneleiras finas e placas gastas nos ombros.',
    ['racer', 'Chapéu da Última Corrida', 'Aba esportiva curvada e ponte de óculos estreita.'],
    ['racing', 'Jaqueta da Última Corrida', 'Peitoral recortado, ombros baixos e costura oblíqua gasta.'],
    ['race', 'Perneiras da Última Corrida', 'Reforços justos nos joelhos e tornozelos.']),
  outfit('gyro', 'bizarre', 'Bizarre Fashion', 'rare', COL.street, 0x593b62, 0xaac095,
    'Chapéu de três pontas, casaco diagonal e calças acampanadas.',
    ['tricorn', 'Tricórnio Bizarre', 'Aba triangular erguida em três pontos.'],
    ['asymmetric', 'Casaco Bizarre', 'Uma lapela longa e uma cauda torcida com fivela grande.'],
    ['flared', 'Calça Bizarre', 'Pernas abertas com bainhas geométricas.']),
  outfit('gyro', 'cyber_rider', 'Cyber Rider', 'epic', COL.cyber, 0x29394e, 0x68c2c5,
    'Casaco mecânico e visor estreito. Os módulos se abrem com a Rotação.',
    ['visor', 'Visor Cyber Rider', 'Visor de duas lentes com cobertura angular.'],
    ['panels', 'Casaco Cyber Rider', 'Casaco segmentado com placas deslocadas e dutos.'],
    ['servo', 'Botas Cyber Rider', 'Botas facetadas com guias externas e coldres leves.']),
  outfit('gyro', 'specter', 'Cavaleiro Fantasma', 'mythic', COL.abyss, 0x39384e, 0x9db3dc,
    'Casaco com bainhas rompidas e máscara mineral. No despertar, lascas acompanham o movimento da capa.',
    ['specter', 'Máscara do Cavaleiro Fantasma', 'Máscara de planos quebrados sob uma aba irregular.'],
    ['tattered', 'Sobretudo do Cavaleiro Fantasma', 'Casaco de painéis serrilhados e dragona assimétrica.'],
    ['ragged', 'Perneiras do Cavaleiro Fantasma', 'Reforços quebrados e botas de sola chanfrada.']),
];

export const ITADORI_OUTFITS: readonly OutfitTheme[] = [
  outfit('itadori', 'culling', 'Culling Game', 'rare', COL.worn, 0x495674, 0xb8525c, 'Jaqueta esportiva com zíper e jogger. Sukuna abre o fecho sobre a mesma silhueta.',
    ['tape', 'Curativos do Culling Game', 'Faixas estreitas sobre as maçãs do rosto.'], ['zipper', 'Jaqueta do Culling Game', 'Casaco com zíper contínuo, capuz e painéis diagonais.'], ['jogger', 'Jogger do Culling Game', 'Pernas afuniladas e punhos no tornozelo.']),
  outfit('itadori', 'shibuya', 'Sobrevivente de Shibuya', 'epic', COL.worn, 0x383e4b, 0xa05e54, 'Uniforme com bainha recortada e gola deslocada. As rupturas se abrem na forma Sukuna.',
    ['scar', 'Cicatrizes de Shibuya', 'Cicatrizes angulares e uma tira lateral de tecido.'], ['shibuya', 'Uniforme de Shibuya', 'Colete fechado com bordas rompidas e assimetria nas mangas.'], ['torn', 'Calça de Shibuya', 'Calça articulada com fendas sobre as joelheiras.']),
  outfit('itadori', 'champion', 'Campeão do Ringue', 'rare', COL.campus, 0x52495e, 0xd57b61, 'Torso exposto, shorts de luta e tornozeleiras. A transformação evidencia as marcas do tórax.',
    ['ring', 'Protetor do Campeão', 'Faixa baixa e proteção de boca discreta.'], ['ring', 'Arnês do Campeão', 'Torso exposto com faixa baixa e placas leves nos ombros.'], ['shorts', 'Shorts do Ringue', 'Shorts de boxe com cós largo e tornozeleiras.']),
  outfit('itadori', 'heir', 'Herdeiro da Era Heian', 'mythic', COL.royal, 0x53405d, 0xdbba7e, 'Hakama plissado, mangas largas e gola cerimonial. Sukuna abre painéis laterais e revela a faixa interior.',
    ['heian', 'Diadema do Herdeiro', 'Frontal de contas facetadas e pente cerimonial.'], ['heian', 'Vestes do Herdeiro', 'Lapelas duplas, faixa larga e abas traseiras em leque.'], ['hakama', 'Hakama do Herdeiro', 'Pernas largas com vincos contínuos e sandálias chapadas.']),
  outfit('itadori', 'imprisoned', 'Maldição Aprisionada', 'mythic', COL.abyss, 0x434659, 0xcca678, 'Selos e amarras fecham o peito. No despertar, os fechos se rompem e fragmentos se abrem nas costas.',
    ['seal', 'Mordaça de Contenção', 'Protetor rígido com selo central e tiras laterais.'], ['bound', 'Vestimenta de Contenção', 'Camadas presas por presilhas, correntes ligadas e talismãs.'], ['wrap', 'Amarras do Receptáculo', 'Calças com tiras de contenção e placas de tornozelo.']),
  outfit('itadori', 'student', 'Estudante de Sugisawa', 'common', COL.campus, 0x627891, 0xc0ae83, 'Moletom casual, jeans e tênis. O volume do capuz cai atrás da gola na transformação.',
    ['street', 'Faixa Casual de Sugisawa', 'Faixa de tecido estreita com aba lateral.'], ['hoodie', 'Moletom de Sugisawa', 'Capuz arredondado, bolso canguru e punhos grossos.'], ['denim', 'Jeans de Sugisawa', 'Corte reto, barras viradas e tênis de sola clara.']),
  outfit('itadori', 'athlete', 'Atleta de Sugisawa', 'common', COL.campus, 0x5c4458, 0xd99668, 'Camiseta esportiva, shorts de pista e munhequeiras.',
    ['sweatband', 'Faixa do Atleta', 'Faixa esportiva canelada com emenda lateral.'], ['jersey', 'Camiseta do Atleta', 'Gola em V e mangas curtas com faixas.'], ['track', 'Shorts de Pista', 'Barras abertas e calçado com biqueira fina.']),
  outfit('itadori', 'paradise', 'Lost in Paradise', 'uncommon', COL.street, 0x736081, 0xe0a890, 'Bomber urbana e tênis largos. A gola se abre no despertar.',
    ['sport', 'Óculos Urbanos', 'Armação curta com lentes estreitas.'], ['bomber', 'Bomber Lost in Paradise', 'Casaco curto de punhos espessos e peito amplo.'], ['casual', 'Calça Lost in Paradise', 'Perna afunilada, cós alto e tênis urbanos.']),
  outfit('itadori', 'festival', 'Festival Japonês', 'rare', COL.traditional, 0x5d657f, 0xd2b274, 'Yukata amarrado e sandálias. A faixa abre uma camada cerimonial no despertar.',
    ['festival', 'Faixa do Festival', 'Tecido trançado com nó traseiro.'], ['yukata', 'Yukata do Festival', 'Lapelas cruzadas e mangas largas com bainha.'], ['sandals', 'Sandálias do Festival', 'Sandálias baixas com tiras em V e barras curtas.']),
  outfit('itadori', 'street', 'Street Fighter', 'rare', COL.street, 0x414d58, 0xca7051, 'Jaqueta oversized, cargo e correntes curtas. O lado da jaqueta se abre ao despertar.',
    ['goggles', 'Óculos de Rua', 'Armação angular e ponte frontal estreita.'], ['oversized', 'Jaqueta de Rua', 'Casaco largo com golas abertas, punhos baixos e corrente.'], ['cargo', 'Cargo de Rua', 'Bolsos laterais e tênis com sola espessa.']),
  outfit('itadori', 'delinquent', 'Delinquente', 'rare', COL.street, 0x3b394a, 0xa190b8, 'Casaco escolar de gola em pé e caudas retas. A frente se abre em painéis no despertar.',
    ['slick', 'Penteado Delinquente', 'Mechas largas penteadas para trás.'], ['gakuran', 'Sobretudo Escolar', 'Gola alta, fileira vertical de fechos e caudas longas.'], ['school', 'Calça e Botas Escolares', 'Calça reta com barra pesada e botas curtas.']),
  outfit('itadori', 'elite', 'Feiticeiro de Elite', 'epic', COL.worn, 0x3a574e, 0xc5b47a, 'Colete tático de placas e bolsas. A camada externa abre pequenos selos no despertar.',
    ['tactical', 'Comunicador de Elite', 'Suporte lateral e máscara pequena com três segmentos.'], ['tactical', 'Colete de Elite', 'Placas sobrepostas, reforços e dois bolsos largos.'], ['tactical', 'Calça Tática de Elite', 'Joelheiras articuladas, tiras de fixação e botas altas.']),
  outfit('itadori', 'cyber_vessel', 'Cyber Vessel', 'epic', COL.cyber, 0x344356, 0x82c4ba, 'Jaqueta tecnológica com peito segmentado. O visor se retrai e as placas revelam circuitos corrompidos.',
    ['visor', 'Visor Cyber Vessel', 'Visor monobloco em trapézio com suportes laterais.'], ['panels', 'Jaqueta Cyber Vessel', 'Peitoral angular com dutos e três placas sobrepostas.'], ['servo', 'Botas Cyber Vessel', 'Botas mecânicas com guias externas sobre o calcanhar.']),
  outfit('itadori', 'oni', 'Receptáculo Oni', 'epic', COL.traditional, 0x653c46, 0xc69b67, 'Máscara facetada e cordas cerimoniais. A máscara se divide junto aos ombros e libera as marcas.',
    ['oni', 'Máscara do Receptáculo Oni', 'Máscara angular com chifres curtos e presas laterais.'], ['oni', 'Peitoral do Receptáculo Oni', 'Placas curvas, cordas grossas e faixa de cintura.'], ['hakama', 'Calça do Receptáculo Oni', 'Pernas amplas presas em tiras e calçado tradicional.']),
];

export const ROSTER_OUTFITS: readonly OutfitTheme[] = [
  outfit('gojo', 'teacher', 'Professor de Campo', 'common', COL.campus, 0x333c46, 0xa0b0bf,
    'Casaco curto, óculos e sapatos de campo. A armação recua para revelar os Seis Olhos.',
    ['goggles', 'Óculos de Campo', 'Armação baixa facetada.'], ['zipper', 'Casaco de Campo', 'Jaqueta de trabalho com fecho alto.'], ['casual', 'Calça de Campo', 'Calça reta e sapatos reforçados.']),
  outfit('gojo', 'pilgrim', 'Peregrino do Ilimitado', 'uncommon', COL.traditional, 0x646879, 0xded8c8,
    'Mangas de peregrino, sandálias e coroa ritual. A cintura abre uma camada no despertar.',
    ['festival', 'Coroa do Peregrino', 'Faixa de tecido com contas geométricas.'], ['yukata', 'Vestes do Peregrino', 'Tecido cruzado com mangas abertas.'], ['sandals', 'Sandálias do Peregrino', 'Sandálias com tiras.']),
  outfit('gojo', 'winter', 'Vigia da Nevasca', 'rare', COL.frontier, 0x53677b, 0xe2e0d6,
    'Parka ampla, botas forradas e chapéu de gola baixa. As lapelas ganham brilho frio.',
    ['winter', 'Gorro da Nevasca', 'Gorro facetado com abas laterais.'], ['parka', 'Parka da Nevasca', 'Casaco pesado com forro e gola.'], ['winter', 'Botas da Nevasca', 'Botas isoladas de cano largo.']),
  outfit('gojo', 'prism_guard', 'Guardião Prismático', 'epic', COL.cyber, 0x344963, 0x83e1ee,
    'Viseira baixa, ombros de cristal e polainas segmentadas. A viseira recua ao despertar.',
    ['visor', 'Viseira Prismática', 'Duas lentes poligonais de perfil estreito.'], ['panels', 'Couraça Prismática', 'Placas escalonadas em torno da gola.'], ['servo', 'Polainas Prismáticas', 'Proteções de canela segmentadas.']),
  outfit('gojo', 'astral_regent', 'Regente Astral', 'mythic', COL.royal, 0x29334f, 0xe2c589,
    'Manto radial e adorno orbital. O despertar acrescenta arcos atrás dos ombros.',
    ['orbit', 'Adorno Astral', 'Copa alta com marcos orbitais.'], ['sunburst', 'Manto do Regente', 'Capa radial com camadas e medalhões.'], ['ceremony', 'Botas do Regente', 'Botas cerimoniais de cano rígido.']),
  outfit('whitebeard', 'deckhand', 'Capitão de Convés', 'common', COL.frontier, 0x5c5445, 0xbea982,
    'Poncho curto, calças de trabalho e chapéu em tricórnio. No despertar abrem-se abas traseiras.',
    ['tricorn', 'Tricórnio de Convés', 'Aba triangular com medalhão.'], ['poncho', 'Poncho de Convés', 'Tecido de peso visual largo nos ombros.'], ['travel', 'Botas de Convés', 'Solado reforçado e tiras de couro.']),
  outfit('whitebeard', 'watch', 'Vigia do Mar do Norte', 'uncommon', COL.frontier, 0x465b69, 0xcbd9d4,
    'Parka naval, gorro largo e botas isoladas. Os ombros recebem reforços luminosos no despertar.',
    ['winter', 'Gorro do Mar do Norte', 'Copa baixa com abas.'], ['parka', 'Parka Naval', 'Casaco naval com gola larga.'], ['winter', 'Botas Navais', 'Botas largas com polainas.']),
  outfit('whitebeard', 'corsair', 'Corsário da Fronteira', 'rare', COL.frontier, 0x573a31, 0xbc8655,
    'Sobretudo assimétrico e botas com chaps. A armação do monóculo recua ao despertar.',
    ['monocle', 'Monóculo do Corsário', 'Uma lente protegida por aro facetado.'], ['asymmetric', 'Casaco do Corsário', 'Caudas assimétricas e lapelas cruzadas.'], ['chaps', 'Perneiras do Corsário', 'Grevas de couro sobre botas de viagem.']),
  outfit('whitebeard', 'imperial', 'Imperador da Maré', 'epic', COL.royal, 0x742f38, 0xe0ad62,
    'Ombreiras redondas, torso de autoridade e grevas. No despertar, medalhões e debruns se acendem.',
    ['heian', 'Diadema da Maré', 'Faixa alta com pedras em relevo.'], ['ceremony', 'Manto da Maré', 'Ombros circulares e ornamentação frontal.'], ['ceremony', 'Grevas da Maré', 'Grevas altas com detalhes facetados.']),
  outfit('whitebeard', 'leviathan', 'Soberano do Abismo', 'mythic', COL.abyss, 0x413a59, 0x9e86dd,
    'Sobretudo rompido e grevas irregulares. Fragmentos conquistam espaço atrás do manto desperto.',
    ['worn', 'Chapéu do Abismo', 'Aba assimétrica com cortes largos.'], ['tattered', 'Casaco do Abismo', 'Bainha de cortes profundos e caudas abertas.'], ['ragged', 'Grevas do Abismo', 'Placas riscadas e bainhas irregulares.']),
  outfit('simon', 'miner', 'Mineiro de Giha', 'common', COL.frontier, 0x594b3f, 0xd5a068,
    'Avental de ferramentas e botas escuras. O despertar energiza os encaixes no ombro.',
    ['pilot', 'Lentes de Giha', 'Lentes de trabalho com armações sextavadas.'], ['apron', 'Avental de Giha', 'Avental transpassado com bolsos duplos.'], ['travel', 'Botas de Giha', 'Botas utilitárias com solado largo.']),
  outfit('simon', 'mechanic', 'Mecânico de Hangar', 'uncommon', COL.street, 0x375363, 0xe9bd75,
    'Jaqueta de hangar, visor e calça utilitária. O visor recua quando a Espiral desperta.',
    ['visor', 'Visor de Hangar', 'Visor angular de inspeção.'], ['bomber', 'Jaqueta de Hangar', 'Jaqueta curta com bolsos e barra fechada.'], ['cargo', 'Calça de Hangar', 'Calça cargo e sapato de oficina.']),
  outfit('simon', 'ace', 'Ás da Brigada', 'rare', COL.worn, 0x782c3f, 0xf2ad74,
    'Traje de piloto de corrida e perneiras finas. As bordas do uniforme ganham luz da Espiral.',
    ['racer', 'Capacete da Brigada', 'Capacete aberto com óculos de voo.'], ['racing', 'Traje da Brigada', 'Jaqueta de corrida com faixas e gola estreita.'], ['race', 'Botas da Brigada', 'Botas aerodinâmicas com caneleiras finas.']),
  outfit('simon', 'engineer', 'Engenheiro Espiral', 'epic', COL.cyber, 0x34585d, 0x7df6c2,
    'Casaco mecânico com painéis articulados e botas segmentadas. As placas brilham no despertar.',
    ['tactical', 'Máscara do Engenheiro', 'Respirador de tecido e placas finas.'], ['panels', 'Couraça do Engenheiro', 'Proteção angular com placas em níveis.'], ['servo', 'Botas do Engenheiro', 'Caneleiras articuladas com bordas metálicas.']),
  outfit('simon', 'celestial', 'Comandante Celeste', 'mythic', COL.royal, 0x384274, 0xded397,
    'Manto de comando com capa radial, diadema e grevas. As órbitas abrem atrás do corpo no despertar.',
    ['festival', 'Diadema Celeste', 'Diadema baixo com ornamentos facetados.'], ['sunburst', 'Manto do Comandante', 'Capa radial com medalhões.'], ['plate', 'Grevas do Comandante', 'Grevas com placas sobrepostas.']),
];

const SASUKE_CRIMSON = outfit('sasuke', 'crimson', 'Hebi: Crimson', 'mythic', 'Hebi', 0x542234, 0xf47168,
  'Traje vinho com lapelas angulares e ferragens carmesim. Recompensa da Trilha do Hebi.',
  ['heian', 'Faixa Carmesim', 'Faixa escura com fecho carmesim.'],
  ['hebi_crimson', 'Casaco Carmesim', 'Casaco vinho com lapelas e fecho angulares.'],
  ['wrap', 'Perneiras Carmesim', 'Faixas de combate com acabamento vermelho.'],
  ['kusanagi_crimson', 'Kusanagi Carmesim', 'Espada com guarda facetada e fio carmesim.']);

export const SASUKE_CRIMSON_REWARD_IDS = SASUKE_CRIMSON.pieces.map(piece => piece.id);

export const SASUKE_OUTFITS: readonly OutfitTheme[] = [
  outfit('sasuke', 'disciple', 'Discípulo de Orochimaru', 'rare', 'Hebi', 0xd6cfce, 0x79549d,
    'Túnica clara, lapelas abertas e obi de corda roxa.',
    ['festival', 'Faixa do Discípulo', 'Faixa clara com ornamento roxo.'],
    ['hebi_disciple', 'Túnica do Discípulo', 'Túnica clara com gola aberta.'],
    ['sandals', 'Sandálias do Discípulo', 'Calças claras, sandálias e obi de corda.'],
    ['kusanagi_disciple', 'Kusanagi do Discípulo', 'Espada prateada com guarda estreita.']),
  outfit('sasuke', 'taka', 'Taka — Akatsuki', 'epic', 'Hebi', 0x201e2b, 0xe34a54,
    'Manto longo de gola alta com nuvens vermelhas.',
    ['street', 'Faixa da Taka', 'Faixa escura com placa vermelha.'],
    ['hebi_taka', 'Manto Akatsuki', 'Manto com gola alta, fenda e emblemas em nuvem.'],
    ['jogger', 'Calças da Taka', 'Peças escuras de corte estreito.'],
    ['kusanagi_taka', 'Kusanagi da Taka', 'Espada de aço com guarda octogonal.']),
  outfit('sasuke', 'dark', 'Dark Hebi', 'epic', 'Hebi', 0x29263c, 0xa281e5,
    'Casaco assimétrico escuro com bainha irregular e detalhes violeta.',
    ['tactical', 'Máscara Dark Hebi', 'Meia-máscara escura com presilhas violeta.'],
    ['hebi_dark', 'Casaco Dark Hebi', 'Casaco assimétrico com reforço no ombro.'],
    ['tactical', 'Botas Dark Hebi', 'Botas escuras e bolsos de combate.'],
    ['kusanagi_dark', 'Kusanagi Dark Hebi', 'Espada escurecida com guarda diagonal.']),
  SASUKE_CRIMSON,
];

const authoredOutfits = [...GYRO_OUTFITS, ...ITADORI_OUTFITS, ...ROSTER_OUTFITS, ...SASUKE_OUTFITS];
export const EXPANSION_OUTFITS = authoredOutfits.filter(outfit => CURATED_OUTFIT_IDS.has(outfit.id));

export function applyOutfitPieces(loadout: FighterLoadout, outfit: OutfitTheme): FighterLoadout {
  const next = { ...loadout };
  for (const piece of outfit.pieces) next[piece.slot] = piece.id;
  return next;
}

function piece(fighterId: ThemeFighter, key: string, slot: GearSlot, name: string, setName: string,
  rarity: GearRarity, colorHex: number, secondaryHex: number, description: string, appearance: ExpansionAppearance): ExpansionItem {
  const id = `mvx_${fighterId}_${key}`;
  return { id, meshId: id, fighterId, slot, name, setName, rarity, colorHex, secondaryHex, description, appearance };
}

const ball = (pattern: BallPattern, name: string, rarity: GearRarity, setName: string, base: number, trim: number, text: string) =>
  piece('gyro', `ball_${pattern}`, 'steelBall', name, setName, rarity, base, trim, text, { kind: 'ball', pattern });
const mount = (pattern: MountPattern, name: string, rarity: GearRarity, setName: string, base: number, trim: number, text: string) =>
  piece('gyro', `mount_${pattern}`, 'mount', name, setName, rarity, base, trim, text, { kind: 'mount', pattern });
const fists = (pattern: FistPattern, name: string, rarity: GearRarity, setName: string, base: number, trim: number, text: string) =>
  piece('itadori', `fists_${pattern}`, 'weapon', name, setName, rarity, base, trim, text, { kind: 'fists', pattern });
const detail = (fighter: ThemeFighter, kind: 'hair' | 'accessory', pattern: AccessoryPattern, name: string,
  rarity: GearRarity, text: string) => piece(fighter, `${kind}_${pattern}`, kind === 'hair' ? 'hair' : 'head', name,
  fighter === 'gyro' ? COL.frontier : COL.street, rarity, fighter === 'gyro' ? 0xb28a56 : 0xcc7883, 0xb7abb8, text, { kind, pattern });
const weapon = (fighter: 'whitebeard' | 'simon', pattern: WeaponPattern, name: string, rarity: GearRarity,
  set: string, color: number, trim: number, description: string) => piece(fighter, `weapon_${pattern}`, 'weapon', name,
  set, rarity, color, trim, description, { kind: 'weapon', pattern });

export const EXPANSION_PIECES: readonly ExpansionItem[] = [
  ...authoredOutfits.flatMap(theme => theme.pieces),
  weapon('whitebeard', 'twin', 'Bisento de Duas Marés', 'rare', COL.frontier, 0x5c5461, 0xc0e0e2, 'Lâminas assimétricas sobrepostas e aros na haste.'),
  weapon('whitebeard', 'imperial', 'Lâmina do Imperador', 'epic', COL.royal, 0x642e3a, 0xf3c476, 'Lâmina larga com guarda ornamentada e contrapeso.'),
  weapon('whitebeard', 'anchor', 'Âncora do Abismo', 'mythic', COL.abyss, 0x433852, 0xb19bdf, 'Lâmina recurvada com gancho estrutural e anéis no despertar.'),
  weapon('simon', 'piston', 'Broca de Pistões', 'uncommon', COL.frontier, 0x454a4e, 0xe1b06b, 'Perfis de aço com três pistões expostos.'),
  weapon('simon', 'segmented', 'Broca de Fragmentação', 'rare', COL.cyber, 0x3e6670, 0x84e8bd, 'Três lâminas seccionadas com intervalos escuros.'),
  weapon('simon', 'helix', 'Broca da Hélice Celeste', 'mythic', COL.royal, 0x3e4669, 0xe6df88, 'Aros helicoidais com núcleo escalonado. No despertar surgem arcos adicionais.'),
  piece('gojo', 'wrap_training', 'weapon', 'Faixas de Contenção', COL.traditional, 'common', 0x414457, 0xb2c8d3,
    'Faixas sobrepostas presas por uma tira de tecido.', { kind: 'fists', pattern: 'training' }),
  piece('gojo', 'guard_prism', 'weapon', 'Braçadeiras Prismáticas', COL.cyber, 'rare', 0x485771, 0x8cf5e7,
    'Placas facetadas em torno das articulações.', { kind: 'fists', pattern: 'reinforced' }),
  piece('gojo', 'seals_astral', 'weapon', 'Selos do Regente', COL.royal, 'mythic', 0x39355a, 0xf0c889,
    'Talismãs suspensos em torno dos punhos que se abrem ao despertar.', { kind: 'fists', pattern: 'talismans' }),
  ball('braced', 'Steel Ball Reforçada', 'common', COL.frontier, 0x54646a, 0x98a8a5, 'Esfera de gomos espessos com aro central.'),
  ball('segment', 'Steel Ball Segmentada', 'uncommon', COL.frontier, 0x536b72, 0xc4aa71, 'Quatro cascas abertas deixam o núcleo à vista.'),
  ball('gear', 'Steel Ball Industrial', 'rare', COL.frontier, 0x3d5559, 0xbb9359, 'Aros dentados cruzam o núcleo em dois eixos.'),
  ball('polyhedral', 'Steel Ball Poliédrica', 'rare', COL.street, 0x66558b, 0xb1a4d7, 'Sólido de faces inclinadas com vértices rebaixados.'),
  ball('royal', 'Steel Ball Imperial', 'epic', COL.royal, 0x64536f, 0xd5b569, 'Pétalas metálicas cercam um núcleo de latão.'),
  ball('cyber', 'Steel Ball Cyber', 'epic', COL.cyber, 0x2e435a, 0x6ad2d0, 'Painéis blindados contornam um núcleo com guias salientes.'),
  ball('infinite', 'Núcleo da Rotação Infinita', 'mythic', COL.golden, 0x2e5c52, 0xe0be77, 'Arcos com raios proporcionais se abrem no despertar.'),
  mount('traveler', 'Montaria de Viajante', 'common', COL.frontier, 0x685148, 0xb79d70, 'Alforjes macios e manta de expedição.'),
  mount('racing', 'Montaria de Corrida', 'uncommon', COL.frontier, 0x526b70, 0xcda26d, 'Sela baixa com carenagem estreita e protetor leve.'),
  mount('hunter', 'Montaria de Caçador', 'rare', COL.frontier, 0x594840, 0xad7350, 'Bolsas reforçadas, tiras largas e rolo de viagem.'),
  mount('royal', 'Montaria Real', 'epic', COL.royal, 0x43546d, 0xd5b373, 'Armadura de peito e fronte com manta cerimonial.'),
  mount('cyber', 'Montaria Cyber', 'epic', COL.cyber, 0x35495c, 0x69cdd0, 'Painéis mecânicos e estribos facetados.'),
  mount('spectral', 'Montaria Espectral', 'mythic', COL.abyss, 0x48405f, 0x99accb, 'Manta serrilhada e proteção frontal com fragmentos no despertar.'),
  mount('golden', 'Valkyrie Áurea', 'mythic', COL.golden, 0x3f5c54, 0xd9bb77, 'Proteções concêntricas em matriz radial e sela ornamentada.'),
  fists('training', 'Bandagens de Treino', 'common', COL.campus, 0xd6c6ac, 0x8f625e, 'Faixas espessas sobrepostas com pontas nos punhos.'),
  fists('mma', 'Luvas MMA', 'uncommon', COL.street, 0x3b414e, 0xcb866b, 'Dorço acolchoado e dedos expostos.'),
  fists('reinforced', 'Punhos Reforçados', 'rare', COL.worn, 0x526176, 0x9aafbe, 'Placas chanfradas com articulações visíveis.'),
  fists('exorcist', 'Punhos do Exorcista', 'rare', COL.traditional, 0x51406a, 0xcbb67b, 'Braceletes e fechos ornados sobre faixas.'),
  fists('talismans', 'Selos Amaldiçoados', 'epic', COL.traditional, 0x9e765e, 0xddd196, 'Talismãs rígidos que se abrem nas laterais no despertar.'),
  fists('cyber', 'Cyber Fists', 'epic', COL.cyber, 0x35435a, 0x7bcec5, 'Manoplas articuladas com guias segmentadas.'),
  fists('calamity', 'Punhos da Calamidade', 'mythic', COL.abyss, 0x50354e, 0xdc9287, 'Placas dentadas que se afastam das garras de Sukuna.'),
  fists('chains', 'Correntes do Receptáculo', 'mythic', COL.abyss, 0x4d5560, 0xd8af68, 'Elos presos por um selo. O fecho se rompe durante o despertar.'),
  detail('gyro', 'hair', 'loose', 'Cabelo Solto', 'common', 'Mechas soltas sobre a nuca em duas camadas.'),
  detail('gyro', 'hair', 'tail', 'Rabo de Cavalo Zeppeli', 'uncommon', 'Mechas unidas numa cauda central.'),
  detail('gyro', 'hair', 'braids', 'Tranças Zeppeli', 'rare', 'Duas tranças volumosas regularizam a silhueta.'),
  detail('gyro', 'hair', 'swept', 'Cabelo Recuado', 'common', 'Mechas penteadas em diagonal para trás.'),
  detail('gyro', 'hair', 'tied', 'Meio-Preso Zeppeli', 'uncommon', 'O volume lateral termina em uma tira na nuca.'),
  detail('gyro', 'accessory', 'sheriff', 'Chapéu de Xerife', 'uncommon', 'Copa alta com estrela em relevo.'),
  detail('gyro', 'accessory', 'longbrim', 'Chapéu de Aba Longa', 'common', 'Abas laterais inclinadas para baixo e faixa fina.'),
  detail('gyro', 'accessory', 'worn', 'Chapéu Rasgado', 'rare', 'Aba assimétrica recortada e bainha aparente.'),
  detail('gyro', 'accessory', 'topper', 'Cartola Extravagante', 'rare', 'Copa larga e alta com aro deslocado.'),
  detail('gyro', 'accessory', 'cowboy', 'Chapéu de Cowboy', 'common', 'Aba arqueada com copa chanfrada.'),
  detail('gyro', 'accessory', 'slit', 'Óculos com Fendas', 'uncommon', 'Placas estreitas que deixam uma abertura horizontal.'),
  detail('gyro', 'accessory', 'pilot', 'Óculos de Piloto', 'rare', 'Lentes assimétricas em aro facetado.'),
  detail('gyro', 'accessory', 'monocle', 'Monóculo Zeppeli', 'rare', 'Lente única sobre uma armação em arco.'),
  detail('itadori', 'hair', 'relaxed', 'Cabelo Relaxado', 'common', 'Mechas baixas e franja caída.'),
  detail('itadori', 'hair', 'spiked', 'Cabelo Espetado', 'uncommon', 'Pontas angulares abertas no alto da cabeça.'),
  detail('itadori', 'hair', 'slick', 'Cabelo Penteado para Trás', 'rare', 'Mechas alinhadas com perfil contínuo.'),
  detail('itadori', 'hair', 'undercut', 'Laterais Raspadas', 'uncommon', 'Volume estreito na coroa e laterais baixas.'),
  detail('itadori', 'hair', 'messy', 'Cabelo Desgrenhado', 'rare', 'Pontas irregulares e franja assimétrica.'),
  detail('itadori', 'accessory', 'scar', 'Cicatriz Alternativa', 'uncommon', 'Dois recortes estreitos no rosto.'),
];

const itemIndex = new Map(EXPANSION_PIECES.map(item => [item.id, item]));
export const getExpansionItem = (id: string) => itemIndex.get(id);
export function getExpansionCollection(item: GearItem) {
  return EXPANSION_OUTFITS.find(theme => theme.pieces.some(piece => piece.id === item.id))?.collection ?? item.setName;
}

import * as THREE from 'three';
import { chamferedBand, chamferedBlock } from '../fighters/shared/chamferedProfile';
import type { FighterId, GearItem, GearSlot } from '../types';
import type { MountedGearHandle } from './gearMeshes';
import type { FighterRig } from '../fighters/models';
import type { PaletteChannel } from './paletteChannels';
import { createArmillaryAwakening } from '../fighters/gyro/steelBallVisual';
import { getExpansionItem } from './expansionCatalog';
import { expansionAwakeningRule, mountExpansionAwakening } from './expansionAwakening';

type Adaptation = 'preserve' | 'enhance' | 'transform' | 'repurpose' | 'hide';
type Design = 'scarf' | 'temples' | 'collar' | 'conduits' | 'spatial' | 'seals' | 'sukuna-band'
  | 'sukuna-vest' | 'sukuna-robe' | 'sukuna-uniform' | 'sukuna-cuffs'
  | 'seismic-coat' | 'seismic-blade' | 'seismic-barbell' | 'spiral-coat' | 'spiral-drill'
  | 'rotation-coat' | 'rotation-bracelet' | 'rotation-saddle' | 'rotation-ball';

export interface AwakeningRule {
  action: Adaptation;
  design?: Design;
  description: string;
  style?: 'crown' | 'fracture' | 'helix';
}

export interface AwakeningAttachment {
  roots: THREE.Group[];
  setAwakened(active: boolean): void;
  update?(dt: number, elapsed: number): void;
}

const PRESERVE: AwakeningRule = { action: 'preserve', description: 'Mantém a geometria e os canais de cor.' };
const HEAD_SCARF: AwakeningRule = {
  action: 'repurpose', design: 'scarf', description: 'Vira uma faixa de gola com as cores do acessório facial.',
};
const HEAD_TEMPLES: AwakeningRule = {
  action: 'repurpose', design: 'temples', description: 'As peças do visor passam às têmporas e deixam os olhos livres.',
};
const enhance = (design: Design, description: string, style?: AwakeningRule['style']): AwakeningRule =>
  ({ action: 'enhance', design, description, style });
const transform = (design: Design, description: string, style?: AwakeningRule['style']): AwakeningRule =>
  ({ action: 'transform', design, description, style });

const ITEM_RULES: Partial<Record<string, AwakeningRule>> = {
  mv_gojo_specs: HEAD_TEMPLES,
  gojo_cyber_head: HEAD_TEMPLES,
  gojo_crimson_head: HEAD_SCARF,
  mv_gojo_collar: { action: 'enhance', design: 'collar', description: 'A gola e as lapelas recebem fechos facetados.' },
  mv_gojo_cyber: { action: 'enhance', design: 'conduits', description: 'Os ombros recebem condutos segmentados.' },
  gojo_cyber_torso: { action: 'enhance', design: 'conduits', description: 'Os ombros recebem condutos segmentados.' },
  gojo_crimson_torso: { action: 'enhance', design: 'spatial', description: 'Placas suspensas seguem as lapelas do uniforme.' },
  mv_gojo_cuffs: { action: 'enhance', design: 'seals', description: 'Selos facetados se abrem sobre os punhos.' },
  gojo_crimson_weapon: { action: 'enhance', design: 'seals', description: 'Selos facetados se abrem sobre os punhos.' },
  gojo_cyber_weapon: { action: 'enhance', design: 'seals', description: 'Selos facetados se abrem sobre os punhos.' },
  mv_gojo_orbit: { action: 'enhance', description: 'O arco ornamental de estrelas é exibido durante o despertar.' },
  mv_itadori_vest: enhance('sukuna-vest', 'O colete de campo recebe bordas rompidas e selos abaixo da gola.'),
  itadori_heian_torso: enhance('sukuna-robe', 'O quimono conserva as lapelas. As pontas e o cordão de cintura se abrem.'),
  itadori_special_torso: enhance('sukuna-uniform', 'A jaqueta mantém gola e bolsos sob placas cerimoniais fendidas.'),
  mv_itadori_gauntlet: transform('sukuna-cuffs', 'A armadura dos punhos se abre em placas de osso em torno das garras.', 'crown'),
  itadori_heian_weapon: transform('sukuna-cuffs', 'As placas dos selos se afastam, expondo garras e marcas.', 'helix'),
  itadori_special_weapon: transform('sukuna-cuffs', 'As manoplas se abrem em aletas fendidas junto às garras.', 'fracture'),
  mv_wb_epaulettes: enhance('seismic-coat', 'Fraturas iluminadas acompanham as dragonas imperiais.', 'crown'),
  wb_admiral_torso: enhance('seismic-coat', 'Fendas em zigue-zague cortam o sobretudo naval.', 'helix'),
  wb_magma_torso: enhance('seismic-coat', 'Lascas de basalto emolduram as ombreiras de magma.', 'fracture'),
  wb_magal_torso: enhance('seismic-coat', 'A camiseta ganha marcas de tensão sobre os ombros.', 'helix'),
  mv_wb_bisento: enhance('seismic-blade', 'Dentes de cristal sísmico acompanham a lâmina bifurcada.', 'fracture'),
  wb_admiral_weapon: enhance('seismic-blade', 'Duas costelas de maré seguem a curva da lâmina e a âncora.', 'helix'),
  wb_magma_weapon: enhance('seismic-blade', 'A borda serrilhada ganha cristais irregulares de basalto.', 'crown'),
  wb_magal_weapon: enhance('seismic-barbell', 'Dois colares sísmicos energizam os discos da barra de supino.'),
  mv_simon_flight: enhance('spiral-coat', 'O arnês recebe módulos gêmeos junto aos ombros.', 'helix'),
  simon_anti_torso: enhance('spiral-coat', 'As placas de ombro ganham cristas triangulares.', 'fracture'),
  simon_gold_torso: enhance('spiral-coat', 'Uma coroa de placas radiais abre acima das ombreiras.', 'crown'),
  mv_simon_drill: transform('spiral-drill', 'A broca triangular abre três aletas em hélice.', 'helix'),
  simon_anti_weapon: transform('spiral-drill', 'O núcleo vazado cresce e recebe aletas de ruptura alternadas.', 'fracture'),
  simon_gold_weapon: transform('spiral-drill', 'O núcleo recua dentro de anéis escalonados e dentes de coroa.', 'crown'),
  mv_gyro_coat: enhance('rotation-coat', 'Broches facetados e ornamentos espirais surgem junto às lapelas.'),
  mv_gyro_spurs: enhance('rotation-bracelet', 'O disco no antebraço livre se abre em dois arcos de rotação.'),
  mv_gyro_ball: enhance('rotation-ball', 'A Steel Ball Armilar ganha meridianos abertos e vértices em rotação.'),
  mv_gyro_saddle: enhance('rotation-saddle', 'Arcos dourados passam pelas bolsas sem mudar a montaria.'),
};

const SLOT_RULES: Partial<Record<FighterId, Partial<Record<GearSlot, AwakeningRule>>>> = {
  gojo: { head: HEAD_SCARF },
  itadori: { head: {
    action: 'repurpose', design: 'sukuna-band', description: 'A faixa ou o adorno desce para o braço, deixando livres as marcas faciais.',
  } },
};

export function getAwakeningRule(fighter: FighterId, slot: GearSlot, id: string): AwakeningRule {
  const expansion = getExpansionItem(id);
  if (expansion) return expansionAwakeningRule(expansion.appearance);
  return ITEM_RULES[id] ?? SLOT_RULES[fighter]?.[slot] ?? PRESERVE;
}

export function mountAwakeningAppearance(rig: FighterRig, item: GearItem, handle: MountedGearHandle): AwakeningAttachment {
  const expansion = getExpansionItem(item.id);
  if (expansion) return mountExpansionAwakening(rig, expansion, handle);
  const rule = getAwakeningRule(rig.fighterId, item.slot, item.id);
  return createAttachment(rig, item.id, item.colorHex, item.secondaryHex ?? item.colorHex, rule, handle);
}

export function mountBaseGojoAwakening(rig: FighterRig) {
  return createAttachment(rig, 'gojo-base-blindfold', 0x171b30, 0x383d5c, HEAD_SCARF);
}

function createAttachment(rig: FighterRig, id: string, primary: number, trim: number, rule: AwakeningRule, handle?: MountedGearHandle): AwakeningAttachment {
  const roots: THREE.Group[] = [];
  const restingScales = rule.action === 'transform' ? handle?.roots.map(root => root.scale.clone()) : undefined;
  const headHeight = rig.head.position.y;
  function socket(parent: THREE.Object3D) {
    const group = new THREE.Group();
    group.name = `${id}-awakened`;
    parent.add(group);
    roots.push(group);
    return (geometry: THREE.BufferGeometry, channel: PaletteChannel, x: number, y: number, z: number, glow = false, color = trim) => {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshPhongMaterial({
        color, emissive: glow ? color : 0, emissiveIntensity: glow ? .38 : 0, flatShading: true,
      }));
      mesh.userData.paletteChannel = channel;
      mesh.userData.awakeningEmissive = glow;
      mesh.position.set(x, y, z);
      mesh.castShadow = !glow;
      group.add(mesh);
      return mesh;
    };
  }
  switch (rule.design) {
    case 'scarf': {
      const add = socket(rig.body);
      const y = headHeight - .24;
      const cloth: PaletteChannel = id === 'gojo_crimson_head' ? 'mask.primary' : 'blindfold.fabric';
      const knot: PaletteChannel = id === 'gojo_crimson_head' ? 'mask.details' : 'blindfold.details';
      add(chamferedBand(.238, .197, .105, .062, .93), cloth, 0, y, -.016, false, primary);
      add(new THREE.OctahedronGeometry(.088), knot, -.185, y - .012, .033).scale.y = .67;
      add(chamferedBlock(.093, .27, .032), cloth, -.21, y - .135, .04, false, primary).rotation.z = -.24;
      add(chamferedBlock(.07, .21, .033), knot, -.165, y - .131, .063).rotation.z = .34;
      break;
    }
    case 'temples': {
      const add = socket(rig.head);
      for (const side of [-1, 1]) {
        const lens = id === 'mv_gojo_specs' ? new THREE.CircleGeometry(.064, 10) : new THREE.BoxGeometry(.124, .069, .028);
        add(lens, 'glasses.lens', side * .225, .091, .099, false, primary).rotation.y = side * 1.24;
        add(new THREE.TorusGeometry(.075, .011, 4, id === 'mv_gojo_specs' ? 10 : 4),
          'glasses.frame', side * .231, .091, .102, true).rotation.y = side * 1.24;
      }
      break;
    }
    case 'collar':
    case 'spatial': {
      const add = socket(rig.body);
      const spatial = rule.design === 'spatial';
      for (const side of [-1, 1]) {
        for (let i = 0; i < (spatial ? 3 : 2); i++) {
          const plate = add(new THREE.OctahedronGeometry(.059 - i * .009),
            'awakening.trim', side * (.19 - i * .032), headHeight - .49 - i * .123, .362 + .023 * i, true);
          plate.scale.set(.77, 1.39, .44);
          plate.rotation.z = side * .34;
        }
      }
      break;
    }
    case 'conduits':
      for (const arm of [rig.leftArm, rig.rightArm]) {
        const add = socket(arm);
        for (let i = -1; i <= 1; i++) {
          add(chamferedBlock(.051, .22 - Math.abs(i) * .047, .052), 'awakening.trim',
            i * .065, .07, .173, true).rotation.x = -.3;
        }
      }
      break;
    case 'seals':
      for (const forearm of [rig.leftForearm, rig.rightForearm]) {
        const add = socket(forearm);
        add(new THREE.TorusGeometry(.165, .019, 5, 7), 'awakening.weapon', 0, -.32, 0, true).rotation.x = Math.PI / 2;
        add(new THREE.OctahedronGeometry(.067), 'awakening.weapon', 0, -.31, .166, true).scale.y = 1.63;
      }
      break;
    case 'sukuna-band': {
      const add = socket(rig.leftArm);
      add(chamferedBand(.166, .141, .097, .042, 1.06), 'headAccessory.primary',
        0, -.13, 0, false, primary);
      for (let i = 0; i < (id === 'itadori_heian_head' ? 4 : 2); i++) {
        add(new THREE.OctahedronGeometry(.041), 'headAccessory.details', -.117 + i * .055, -.145, .149).scale.y = 1.4;
      }
      add(new THREE.BoxGeometry(.062, .161, .029), 'headAccessory.primary', -.15, -.213, .058, false, primary).rotation.z = -.39;
      break;
    }
    case 'sukuna-vest':
    case 'sukuna-robe':
    case 'sukuna-uniform': {
      const add = socket(rig.body);
      const robe = rule.design === 'sukuna-robe';
      const coat = rule.design === 'sukuna-uniform';
      for (const side of [-1, 1]) {
        const edge = new THREE.Shape();
        edge.moveTo(-.065, 0);
        edge.lineTo(-.024, -.23);
        edge.lineTo(.019, -.16);
        edge.lineTo(.065, -.27);
        edge.lineTo(.074, .043);
        edge.closePath();
        const split = add(new THREE.ExtrudeGeometry(edge, { depth: .026, bevelEnabled: false }),
          'upperBody.primary', side * (robe ? .273 : .213), robe ? 1.34 : 1.23, robe ? .149 : .289, false, primary);
        split.rotation.y = side * .36;
        if (robe) add(new THREE.BoxGeometry(.071, .44, .032), 'upperBody.details', side * .208, 1.18, .263).rotation.z = side * .19;
        else add(new THREE.OctahedronGeometry(coat ? .097 : .067), 'awakening.trim',
          side * .22, coat ? 1.823 : 1.674, .374, true).scale.set(.69, 1.53, .31);
      }
      break;
    }
    case 'sukuna-cuffs':
      for (const forearm of [rig.leftForearm, rig.rightForearm]) {
        const add = socket(forearm);
        const style = rule.style;
        for (const side of [-1, 1]) {
          const flank = add(new THREE.CylinderGeometry(.044, .075, .213, 3), 'gloves.details', side * .139, -.35, .01);
          flank.rotation.y = side * .44;
          const splinter = add(new THREE.OctahedronGeometry(style === 'fracture' ? .077 : .056),
            'awakening.weapon', side * .122, style === 'helix' ? -.274 : -.423, .108, true);
          splinter.scale.set(.57, style === 'crown' ? 2.04 : 1.5, .62);
          splinter.rotation.z = side * .26;
        }
      }
      break;
    case 'seismic-coat':
    case 'spiral-coat':
      for (const arm of [rig.leftArm, rig.rightArm]) {
        const add = socket(arm);
        const broad = rig.fighterId === 'whitebeard';
        const size = broad ? .085 : .051;
        for (let i = -1; i <= 1; i++) {
          const slab = add(rule.style === 'helix' ? new THREE.BoxGeometry(size * .67, size * 1.68, size * .44)
            : new THREE.OctahedronGeometry(size), 'awakening.trim', i * size * 1.1, .122 - Math.abs(i) * .05,
          (broad ? .277 : .17) - Math.abs(i) * .013, true);
          slab.scale.set(.86, 1.24, .62);
          slab.rotation.z = rule.style === 'fracture' ? i * 1.08 : -.45 + i * .33;
        }
      }
      break;
    case 'seismic-blade': {
      const add = socket(rig.weapon!);
      for (let i = 0; i < 4; i++) {
        const curved = rule.style === 'helix';
        const edge = add(new THREE.OctahedronGeometry(.064 + i * .008), 'awakening.weapon',
          (curved ? -.058 : .078) - i * .055, 1.75 + i * .114, .047, true);
        edge.scale.set(curved ? .57 : 1.1, curved ? 1.85 : 1.4, .59);
        edge.rotation.z = (rule.style === 'crown' ? .42 : -.36) + i * .21;
      }
      break;
    }
    case 'seismic-barbell': {
      const add = socket(handle!.roots[0]);
      for (const y of [-.66, 1.77]) {
        add(new THREE.TorusGeometry(.256, .029, 4, 10), 'awakening.weapon', 0, y, 0, true).rotation.x = Math.PI / 2;
      }
      break;
    }
    case 'spiral-drill': {
      const add = socket(rig.spiralDrill!);
      const count = rule.style === 'crown' ? 6 : 3;
      for (let i = 0; i < count; i++) {
        const a = i * Math.PI * 2 / count;
        const fin = add(new THREE.OctahedronGeometry(rule.style === 'fracture' ? .127 : .094),
          'awakening.weapon', Math.sin(a) * .178, -.18 - (rule.style === 'helix' ? i * .085 : 0),
        Math.cos(a) * .178, true);
        fin.scale.set(.52, rule.style === 'fracture' ? 1.78 : 1.32, .64);
        fin.rotation.set(.34, a, .25);
      }
      for (let i = 0; i < (rule.style === 'crown' ? 3 : 2); i++) {
        add(new THREE.TorusGeometry(.19 - i * .045, .015, 4, rule.style === 'helix' ? 6 : 9),
          'awakening.weapon', 0, -.27 - i * .17, 0, true).rotation.set(Math.PI / 2, i * .25, 0);
      }
      break;
    }
    case 'rotation-coat': {
      const add = socket(rig.body);
      for (const side of [-1, 1]) {
        add(new THREE.TorusGeometry(.075, .012, 4, 8), 'awakening.trim', side * .192, 1.71, .309, true);
        add(new THREE.OctahedronGeometry(.043), 'awakening.trim', side * .192, 1.686, .321, true).scale.y = 1.77;
      }
      break;
    }
    case 'rotation-bracelet': {
      const add = socket(rig.leftForearm);
      for (const side of [-1, 1]) {
        add(new THREE.TorusGeometry(.13, .015, 4, 9, Math.PI * 1.32), 'awakening.weapon', 0, -.31, 0, true)
          .rotation.set(Math.PI / 2, side * .4, side * 1.2);
      }
      break;
    }
    case 'rotation-saddle': {
      const add = socket(rig.mount!);
      for (const side of [-1, 1]) {
        const loop = add(new THREE.TorusGeometry(.148, .017, 4, 8), 'awakening.mount',
          side * .484, 1.43, -.316, true);
        loop.rotation.y = Math.PI / 2;
        loop.scale.y = .9;
      }
      break;
    }
    case 'rotation-ball': {
      const add = socket(rig.handBall!);
      add(createArmillaryAwakening(.157), 'awakening.weapon', 0, 0, 0, true);
      const breaker = socket(rig.breaker!);
      breaker(createArmillaryAwakening(.226), 'awakening.weapon', 0, .572, 0, true);
      break;
    }
  }
  return {
    roots,
    setAwakened(active) {
      for (const root of roots) root.visible = active;
      if (restingScales && handle) {
        handle.roots.forEach((root, i) => {
          root.scale.copy(restingScales[i]);
          if (active && rule.design === 'spiral-drill') root.scale.multiplyScalar(rule.style === 'crown' ? .92 : 1.12);
          if (active && rule.design === 'sukuna-cuffs') root.scale.set(root.scale.x * 1.08, root.scale.y * .86, root.scale.z * 1.08);
        });
      }
      if (rule.action === 'repurpose' || rule.action === 'hide') {
        for (const root of handle?.roots ?? []) root.visible = !active;
      }
    },
  };
}

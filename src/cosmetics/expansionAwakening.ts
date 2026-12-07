import * as THREE from 'three';
import type { AwakeningAttachment, AwakeningRule } from './awakeningAppearance';
import type { ExpansionAppearance, ExpansionItem } from './expansionCatalog';
import type { MountedGearHandle } from './gearMeshes';
import type { FighterRig } from '../fighters/models';
import type { PaletteChannel } from './paletteChannels';
import { createBallAwakening } from '../fighters/gyro/steelBallVisual';
import { faceOutfitFit, fitOutfitSocket } from './outfitFit';
import { chamferedBlock } from '../fighters/shared/chamferedProfile';

const OPEN_FACE = new Set(['scrub', 'tracker', 'visor', 'tactical', 'sport', 'goggles', 'slit', 'pilot', 'monocle']);
const MASKS = new Set(['hood', 'oni', 'specter', 'seal']);
const TRANSFORM_COAT = new Set(['sunburst', 'bound', 'shibuya', 'heian', 'poncho', 'zipper', 'oversized', 'gakuran', 'panels']);

export function expansionAwakeningRule(appearance: ExpansionAppearance): AwakeningRule {
  const { kind, pattern } = appearance;
  switch (kind) {
    case 'head':
    case 'accessory':
      if (OPEN_FACE.has(pattern)) return { action: 'repurpose', description: 'O acessório facial recua e vira um fecho de gola ou de ombro.' };
      if (MASKS.has(pattern)) return { action: 'transform', description: 'A cobertura facial se abre em placas laterais e deixa o rosto livre.' };
      if (pattern === 'slick') return { action: 'transform', description: 'As mechas penteadas se erguem ao despertar.' };
      return { action: 'preserve', description: 'Mantém a peça de cabeça e deixa o rosto livre.' };
    case 'coat':
      return TRANSFORM_COAT.has(pattern)
        ? { action: 'transform', description: 'Painéis ou fechos do traje se abrem, preservando seu desenho e suas cores.' }
        : { action: 'enhance', description: 'As bordas e ombros recebem detalhes da forma desperta.' };
    case 'legs':
      return { action: 'preserve', description: 'Mantém calças, calçados e coldres na forma desperta.' };
    case 'hair':
      return { action: 'transform', description: 'A silhueta do penteado permanece e as mechas ganham volume no despertar.' };
    case 'fists':
      return ['chains', 'calamity', 'cyber', 'talismans'].includes(pattern)
        ? { action: 'transform', description: 'Selos e partes externas se abrem ao redor das garras de Sukuna.' }
        : { action: 'enhance', description: 'Abre espaço para as marcas e adiciona reforços ao punho.' };
    case 'weapon':
      return { action: 'enhance', description: 'A arma preserva a lâmina e recebe arcos energizados no mesmo encaixe.' };
    case 'ball':
      return { action: pattern === 'infinite' ? 'transform' : 'enhance',
        description: 'Mais arcos acompanham a Steel Ball na Rotação Áurea. Os indicadores de fase mantêm suas cores.' };
    case 'mount':
      return { action: ['golden', 'spectral'].includes(pattern) ? 'transform' : 'enhance',
        description: 'Fechos e proteções ganham ornamentos da Rotação Áurea enquanto Valkyrie está montada.' };
  }
}

export function mountExpansionAwakening(rig: FighterRig, item: ExpansionItem, handle: MountedGearHandle): AwakeningAttachment {
  const { kind, pattern } = item.appearance;
  const action = expansionAwakeningRule(item.appearance).action;
  const roots: THREE.Group[] = [];
  const floating: { mesh: THREE.Mesh; origin: THREE.Vector3; tilt: number }[] = [];
  let active = false;
  const storedScales = handle.roots.map(node => node.scale.clone());
  const facewear: THREE.Object3D[] = [];
  const coatFasteners: THREE.Object3D[] = [];
  const hoods: { node: THREE.Object3D; angle: number; y: number }[] = [];
  if (action === 'repurpose') {
    for (const root of handle.roots) root.traverse(node => {
      if (node.userData.expansionFacewear) facewear.push(node);
    });
  }
  if (kind === 'coat') for (const root of handle.roots) root.traverse(node => {
    if (node.userData.expansionClosure && action === 'transform') coatFasteners.push(node);
    if (node.userData.expansionHood) hoods.push({ node, angle: node.rotation.x, y: node.position.y });
  });

  function at(parent: THREE.Object3D) {
    const group = new THREE.Group();
    group.name = `${item.id}-awakened`;
    group.visible = false;
    fitOutfitSocket(rig, parent, group, kind);
    parent.add(group);
    roots.push(group);
    return (geometry: THREE.BufferGeometry, channel: PaletteChannel, x: number, y: number, z: number,
      luminous = false, primary = false) => {
      const color = primary ? item.colorHex : item.secondaryHex!;
      const mesh = new THREE.Mesh(geometry, new THREE.MeshPhongMaterial({
        color, emissive: luminous ? color : 0, emissiveIntensity: luminous ? .32 : 0,
        flatShading: true, shininess: 12, side: THREE.DoubleSide,
      }));
      mesh.userData.paletteChannel = channel;
      mesh.userData.awakeningEmissive = luminous;
      mesh.position.set(x, y, z);
      group.add(mesh);
      return mesh;
    };
  }
  const diamond = (size: number) => new THREE.OctahedronGeometry(size);
  const arch = (radius: number, length = Math.PI * 1.36) => new THREE.TorusGeometry(radius, .013, 4, 12, length);
  const remember = (mesh: THREE.Mesh, tilt: number) => floating.push({ mesh, origin: mesh.position.clone(), tilt });

  if ((kind === 'head' || kind === 'accessory') && action === 'repurpose') {
    const add = at(rig.body);
    const y = rig.leftArm.position.y + .11;
    const channel: PaletteChannel = ['scrub', 'tracker', 'tactical'].includes(pattern) ? 'mask.primary' : 'glasses.frame';
    for (const side of [-1, 1]) add(chamferedBlock(.154, .075, .05), channel,
      side * .127, y, .196, false, true).rotation.z = side * .23;
    add(diamond(.049), 'awakening.trim', 0, y, .223, true);
  } else if ((kind === 'head' || kind === 'accessory') && action === 'transform' && pattern !== 'slick') {
    const add = at(rig.head);
    const y = faceOutfitFit(rig).eyes - .073;
    for (const side of [-1, 1]) {
      const fragment = add(diamond(pattern === 'hood' ? .126 : .085), 'mask.primary',
        side * .273, y + .028, -.057, false, true);
      fragment.scale.set(.55, 1.75, .82);
      fragment.rotation.z = side * .39;
      add(diamond(.044), 'awakening.trim', side * .307, y -.014, .015, true).scale.y = 1.45;
      if (pattern === 'specter' || pattern === 'seal') remember(fragment, side);
    }
  } else if (kind === 'coat') {
    const add = at(rig.body);
    const y = rig.leftArm.position.y;
    const gyro = rig.fighterId === 'gyro';
    const depth = rig.fighterId === 'sasuke' ? .268 : gyro ? .323 : .367;
    if (pattern === 'hebi_crimson') {
      for (const side of [-1, 1]) for (let index = 0; index < 3; index++) {
        const shard = add(diamond(.057 - index * .009), 'awakening.trim',
          side * (.147 + index * .048), y - .28 + index * .09, depth - index * .011, true);
        shard.scale.set(.62, 1.64, .35);
        shard.rotation.z = -side * .45;
        remember(shard, side);
      }
    } else if (pattern === 'bound' || pattern === 'tattered') {
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        const shard = add(pattern === 'bound' ? arch(.072 - i * .009, 2.1) : diamond(.069 - i * .01),
          'awakening.trim', side * (.342 + i * .065), y - .18 - i * .093, -.229 - i * .082, true);
        shard.scale.y = 1.45 - i * .13;
        shard.rotation.z = side * .42;
        remember(shard, side);
      }
    } else if (pattern === 'sunburst') {
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        const orbit = add(arch(.12 + i * .057), 'awakening.trim', side * (.247 + i * .058), y -.145 - i * .13,
          -.299 - i * .023, true);
        orbit.rotation.set(.21, side * .24, side * (i + .29));
        remember(orbit, side);
      }
    } else if (pattern === 'heian' || pattern === 'poncho') {
      for (const side of [-1, 1]) {
        const cloth = add(new THREE.CylinderGeometry(.089, .198, .43, 4, 1, true, side * .19, 3.3),
          'upperBody.secondary', side * .343, y - .46, -.166);
        cloth.rotation.z = side * .64;
        add(arch(.073, 3.1), 'awakening.trim', side * .213, y - .352, depth, true).rotation.z = side * .55;
      }
    } else {
      for (const side of [-1, 1]) {
        const shard = add(diamond(pattern === 'plate' || pattern === 'ceremony' ? .085 : .056),
          pattern === 'ring' ? 'face.marks' : 'awakening.trim', side * .225, y -.085, depth,
          pattern !== 'ring');
        shard.scale.set(.6, 1.53, .33);
        shard.rotation.z = side * .38;
        if (pattern === 'ring') {
          (shard.material as THREE.MeshPhongMaterial).color.setHex(0x38212b);
          shard.userData.keepFormColor = true;
        }
        if (pattern === 'panels' || pattern === 'zipper' || pattern === 'shibuya') {
          add(chamferedBlock(.037, .247, .025), 'awakening.trim', side * .293, y -.268, depth -.021, true)
            .rotation.z = side * .27;
        }
      }
    }
  } else if (kind === 'fists') {
    for (const forearm of [rig.leftForearm, rig.rightForearm]) {
      const add = at(forearm);
      for (const side of [-1, 1]) {
        const fragment = add(pattern === 'chains' ? arch(.08, 2.12) : diamond(pattern === 'calamity' ? .083 : .048),
          'awakening.weapon', side * .17, -.305, .068, true);
        fragment.scale.y = 1.73;
        fragment.rotation.z = side * .41;
        if (pattern === 'chains' || pattern === 'talismans') remember(fragment, side);
      }
    }
  } else if (kind === 'weapon' && rig.weapon) {
    const add = at(rig.weapon);
    const bisento = rig.fighterId === 'whitebeard';
    const kusanagi = rig.fighterId === 'sasuke';
    const count = ['anchor', 'helix', 'kusanagi_crimson'].includes(pattern) ? 3 : 2;
    for (let index = 0; index < count; index++) {
      const radius = kusanagi ? .083 - index * .012 : bisento ? .14 + index * .037 : .2 - index * .039;
      const height = kusanagi ? -.23 - index * .31 : bisento ? 1.49 + index * .164 : -.12 - index * .154;
      const flare = add(arch(radius, 3.8), 'awakening.weapon', 0, height, 0, true);
      flare.rotation.set(bisento ? .16 : Math.PI * .5, .38 * index, 1.15 * index);
    }
  } else if (item.appearance.kind === 'ball') {
    at(rig.handBall!)(createBallAwakening(item.appearance.pattern, .14), 'awakening.weapon', 0, 0, 0, true);
    at(rig.breaker!)(createBallAwakening(item.appearance.pattern, .225), 'awakening.weapon', 0, .564, 0, true);
  } else if (kind === 'mount') {
    const add = at(rig.mount!);
    for (const side of [-1, 1]) {
      const herald = add(arch(pattern === 'golden' ? .171 : .105), 'awakening.mount',
        side * .483, 1.415, -.269, true);
      herald.rotation.y = side * Math.PI / 2;
      if (pattern === 'spectral' || pattern === 'golden') {
        const fragment = add(diamond(.073), 'awakening.mount', side * .561, 1.526, -.497, true);
        fragment.scale.set(.64, 1.38, .84);
        remember(fragment, side);
      }
    }
  }

  return {
    roots,
    setAwakened(awakened) {
      active = awakened;
      for (const root of roots) root.visible = awakened;
      for (const mesh of facewear) mesh.visible = !awakened;
      for (const mesh of coatFasteners) mesh.visible = !awakened;
      for (const { node, angle, y } of hoods) {
        node.rotation.x = angle - (awakened ? .37 : 0);
        node.position.y = y - (awakened ? .11 : 0);
      }
      handle.roots.forEach((root, i) => {
        root.scale.copy(storedScales[i]);
        if ((kind === 'hair' || pattern === 'slick') && awakened) root.scale.y *= 1.17;
        if (kind === 'head' && pattern === 'slick') root.visible = !rig.mountedMeshIds?.hair;
        if ((kind === 'head' || kind === 'accessory') && MASKS.has(pattern)) root.visible = !awakened;
        if (kind === 'fists' && action === 'transform' && awakened) {
          root.scale.x *= 1.10;
          root.scale.y *= .88;
          root.scale.z *= 1.10;
        }
      });
    },
    update(dt, elapsed) {
      if (!active) return;
      for (const { mesh, origin, tilt } of floating) {
        mesh.position.y = origin.y + .034 * Math.sin(elapsed * 3.25 + tilt);
        mesh.rotation.y += dt * .67 * tilt;
      }
    },
  };
}

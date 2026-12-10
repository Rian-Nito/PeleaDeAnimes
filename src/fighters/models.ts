import * as THREE from 'three';
import { buildGyro } from './gyro/model';
import { buildSasuke } from './sasuke/model';
import { attachHebiSkillVisuals, attachMandaMarker } from './sasuke/visuals';
import { FighterId, FighterLoadout, FighterSkin, GearSlot, GearItem } from '../types';
import { SpringBone } from '../rendering/techArt';
import { createFaceDecalTexture, type FaceExpression } from '../rendering/textures';
import { createAnimeAuraMaterial, createEnergyShaderMaterial, disposeObject3D } from '../rendering/vfxShaders';
import { getGearById, getInheritedPalette, sanitizeLoadout } from '../engine/progression';
import { GEAR_SLOTS } from '../cosmetics/multiverseCatalog';
import { LEGACY_GEOMETRIC_GEAR } from '../cosmetics/legacyAppearance';
import { readTint, type PaletteChannels } from '../cosmetics/paletteChannels';
import { applyPaletteMesh, getPaletteChannel, inheritsFormColor } from '../cosmetics/paletteMaterials';
import { mountAwakeningAppearance, mountBaseGojoAwakening } from '../cosmetics/awakeningAppearance';
import { getPowerProfile, resolvePowerAppearance, type PowerProfile, type PowerVisualSelection } from '../cosmetics/powerCatalog';
import { createPowerMotif } from '../cosmetics/powerVisual';
import { GEAR_MESH_FACTORIES, MountedGearHandle } from '../cosmetics/gearMeshes';
import {
  addNormalOutline,
  applyUniformInkOutlines,
  buildAnimeHead,
  buildArticulatedLimb,
  createSculptedHandGeometry,
  inferMeshSlot,
  mergeParts,
  tagPart,
  toonMat,
} from './shared';
import { buildGojoRig } from './gojo';
import type { GojoGeometry } from './gojo/angularGeometry';
import { buildFighterArcadeHair } from './shared/arcadeHair';
import { blockyBoot, blockyGrip, blockySegments } from './shared/blockyLimbs';
import type { ArticulatedLimbOptions } from './shared/builders';
import { chamferedProfile } from './shared/chamferedProfile';
import { createGojoImportedVisual } from './gojo/importedVisual';
import { buildWhitebeardRig } from './whitebeard';

// Re-exporta para manter compatibilidade com ./gearMeshes
export { buildArticulatedLimb, toonMat } from './shared';
const legacyMeshes = new Set(LEGACY_GEOMETRIC_GEAR.map(item => item.id));

export interface FighterRig {
  fighterId: FighterId;
  skin: FighterSkin;
  awakened: boolean;
  root: THREE.Group;
  body: THREE.Group;
  hips?: THREE.Group;
  hipHeight?: number;
  head: THREE.Group;
  leftArm: THREE.Group;
  leftForearm: THREE.Group;
  rightArm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  leftShin: THREE.Group;
  rightLeg: THREE.Group;
  rightShin: THREE.Group;
  auraGroup: THREE.Group;
  weapon?: THREE.Object3D;
  mount?: THREE.Group;
  mountLimbs?: THREE.Group[];
  breaker?: THREE.Group;
  handBall?: THREE.Mesh;
  holsteredSteelBalls?: THREE.Group[];
  riderPivot?: THREE.Group;
  blindfold?: THREE.Object3D;
  sixEyes?: THREE.Object3D;
  insightEyes?: THREE.Object3D;
  updateHebiForm?: ReturnType<typeof buildSasuke>['updateHebiForm'];
  updateHebiSkillVisuals?: ReturnType<typeof attachHebiSkillVisuals>;
  updateMandaMarker?: ReturnType<typeof attachMandaMarker>;
  quakeFists?: THREE.Object3D[];
  spiralDrill?: THREE.Object3D;
  awakeningExtras: THREE.Object3D[];
  mountedGear?: Partial<Record<GearSlot, MountedGearHandle>>;
  mountedMeshIds?: Partial<Record<GearSlot, string | null>>;
  setAwakened: (active: boolean) => void;
  setFaceExpression?: (expression: FaceExpression) => void;
  updateVisuals: (dt: number, elapsed: number, awakened: boolean) => void;
  legacyVisual?: boolean;
  paletteChannels?: PaletteChannels;
  basePaletteChannels?: PaletteChannels;
  awakenedPaletteChannels?: PaletteChannels;
  powerProfile?: PowerProfile;
  powerAttachments?: THREE.Group[];
  powerAttachmentKey?: string;
  updateImportedVisual?: (dt: number, awakened: boolean) => void;
}

export function getRigPower(rig: FighterRig): PowerVisualSelection | undefined {
  const profile = rig.powerProfile;
  if (!profile) return undefined;
  const colors = rig.awakened ? rig.awakenedPaletteChannels : rig.basePaletteChannels;
  const detail = colors && readTint(colors, 'power.decorative')?.color;
  return { id: profile.id, awakened: rig.awakened, detail };
}

function clearPowerAppearance(rig: FighterRig) {
  rig.powerAttachments?.forEach(root => { root.removeFromParent(); disposeObject3D(root); });
  rig.powerAttachments = [];
  rig.powerAttachmentKey = undefined;
}

function mountPowerAppearance(rig: FighterRig) {
  const profile = rig.powerProfile;
  const baseDetail = readTint(rig.basePaletteChannels ?? {}, 'power.decorative')?.color;
  const awakeDetail = readTint(rig.awakenedPaletteChannels ?? {}, 'power.decorative')?.color;
  const key = profile && JSON.stringify([profile.id, baseDetail, awakeDetail]);
  if (rig.powerAttachmentKey === key) return;
  clearPowerAppearance(rig);
  rig.powerAttachmentKey = key;
  if (!profile) return;
  const profileId = profile.id;
  function mount(parent: THREE.Object3D, radius: number, y: number, z: number, awakeOnly: boolean, cue?: number) {
    for (const awakened of awakeOnly ? [true] : [false, true]) {
      const detail = awakened ? awakeDetail : baseDetail;
      const motif = createPowerMotif({ id: profileId, awakened, detail }, radius, cue);
      if (!motif) continue;
      motif.root.position.set(0, y, z);
      motif.root.userData.powerForm = awakened;
      parent.add(motif.root);
      rig.powerAttachments!.push(motif.root);
    }
  }
  switch (profile.fighterId) {
    case 'whitebeard':
      rig.quakeFists?.forEach(fist => mount(fist, .36, 0, 0, false));
      if (rig.weapon) mount(rig.weapon, .29, 1.58, .05, true);
      break;
    case 'gojo':
      if (rig.sixEyes) mount(rig.sixEyes, .28, 0, -.11, true, 0x7bd5ff);
      break;
    case 'itadori':
      for (const hand of [rig.leftForearm, rig.rightForearm]) mount(hand, .17, -.43, .035, true, 0xdb315e);
      break;
    case 'simon':
      mount(rig.rightForearm, .26, -.64, .035, true);
      break;
    case 'gyro':
      if (rig.breaker) mount(rig.breaker, .47, .29, 0, true, 0xffc04e);
      break;
  }
}

export function applyFighterLoadout(rig: FighterRig, loadout?: FighterLoadout): void {
  const selected = sanitizeLoadout(rig.fighterId, loadout, rig.skin);
  rig.mountedGear ??= {};
  rig.mountedMeshIds ??= {};

  const slotMap: Partial<Record<GearSlot, GearItem>> = Object.fromEntries(
    GEAR_SLOTS.map((slot) => [slot, getGearById(selected[slot] ?? null)]));
  const inherited = selected.inheritedPalettes?.map(id => getInheritedPalette(id)?.channels) ?? [];
  const basePalette: PaletteChannels = Object.assign({}, ...inherited, slotMap.palette?.channels);
  const awakeningOverrides = selected.inheritedPalettes?.map(id => getInheritedPalette(id)?.awakeningChannels) ?? [];
  rig.basePaletteChannels = basePalette;
  rig.awakenedPaletteChannels = Object.assign({}, basePalette, ...awakeningOverrides, slotMap.palette?.awakeningChannels);
  rig.powerProfile = getPowerProfile(selected.powerStyle, rig.fighterId);
  if (rig.powerAttachments?.length && rig.mountedMeshIds.weapon !== (slotMap.weapon?.meshId ?? null)) clearPowerAppearance(rig);

  // 1. Monta ou desmonta geometrias 3D customizadas sob demanda (com cache por meshId)
  for (const slot of GEAR_SLOTS) {
    const targetMeshId = slotMap[slot]?.meshId ?? null;
    if (rig.mountedMeshIds[slot] === targetMeshId) continue;

    const prev = rig.mountedGear[slot];
    if (prev) {
      prev.onRemove?.();
      prev.replaced?.forEach((part) => { part.visible = true; });
      const detached = [...(prev.awakening?.roots ?? []), ...prev.roots];
      for (const root of detached) root.removeFromParent();
      disposeObject3D(detached);
      delete rig.mountedGear[slot];
    }

    if (targetMeshId && GEAR_MESH_FACTORIES[targetMeshId]) {
      const handle = GEAR_MESH_FACTORIES[targetMeshId](rig);
      handle.awakening = mountAwakeningAppearance(rig, slotMap[slot]!, handle);
      rig.mountedGear[slot] = handle;
      rig.mountedMeshIds[slot] = targetMeshId;
    } else {
      rig.mountedMeshIds[slot] = null;
    }
  }

  rig.root.traverse((obj) => {
    const slot = inferMeshSlot(obj);
    const equipped = slot ? slotMap[slot] : undefined;
    const legacy = equipped && legacyMeshes.has(equipped.id) ? equipped : undefined;
    if (obj.userData.isDefaultMesh && slot) {
      obj.visible = !legacy || !rig.mountedMeshIds?.[slot];
    }
    if (obj.userData.energyOnlyWhenEquipped) obj.visible = false;
  });
  mountPowerAppearance(rig);
  rig.setAwakened(rig.awakened);
  updateRigPalette(rig);
}

const AWAKENING_PALETTE_FALLBACKS = {
  'awakening.trim': 'upperBody.details',
  'awakening.weapon': 'weapon.details',
  'awakening.mount': 'mount.details',
} as const;

function updateRigPalette(rig: FighterRig) {
  const palette = (rig.awakened ? rig.awakenedPaletteChannels : rig.basePaletteChannels) ?? {};
  rig.paletteChannels = palette;
  rig.root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const slot = inferMeshSlot(obj);
    const id = slot && rig.mountedMeshIds?.[slot];
    const legacy = id && legacyMeshes.has(id) ? getGearById(id) : undefined;
    const channel = getPaletteChannel(obj, slot);
    const protectedColor = inheritsFormColor(obj, rig);
    const fallback = channel && AWAKENING_PALETTE_FALLBACKS[channel as keyof typeof AWAKENING_PALETTE_FALLBACKS];
    const tint = protectedColor ? undefined : readTint(palette, channel) || readTint(palette, fallback || undefined);
    const legacyStyle = legacy && !obj.userData.isSkin && !protectedColor ? {
      color: obj.userData.isSecondary ? legacy.secondaryHex ?? legacy.colorHex : legacy.colorHex,
      emissive: legacy.emissiveHex, metalness: legacy.metalness, roughness: legacy.roughness,
    } : undefined;
    const style = { ...legacyStyle, ...tint };
    if (obj.userData.awakeningEmissive && style.emissive === undefined) style.emissive = style.color;
    applyPaletteMesh(obj, style, protectedColor ? {} : palette);
  });
}

function buildTekkenLimb(
  upperMat: THREE.Material,
  lowerMat: THREE.Material,
  endMat: THREE.Material,
  rTop: number,
  rMid: number,
  rBot: number,
  len: number,
  isLeg: boolean,
  isRight: boolean,
  slot: GearSlot = 'body',
  opts?: {
    upperSlot?: GearSlot;
    upperIsSkin?: boolean;
    lowerIsSkin?: boolean;
    endIsSkin?: boolean;
    endIsSecondary?: boolean;
    retro?: boolean;
    geometry?: ArticulatedLimbOptions['geometry'];
  }
): {
  upperGroup: THREE.Group;
  lowerGroup: THREE.Group;
  upperMesh: THREE.Object3D;
  lowerMesh: THREE.Object3D;
  endMesh: THREE.Object3D;
} {
  if (opts?.retro) {
    return buildArticulatedLimb(upperMat, lowerMat, endMat, rTop, rMid, rBot, len, isLeg, isRight, slot, {
      ...opts, sculptedProfileSegments: 10, arcadeShape: true,
    });
  }
  const upperGroup = new THREE.Group();
  const half = len * 0.5;

  const upperGeo = mergeParts([
    { geo: new THREE.OctahedronGeometry(rTop * 1.08, 0), pos: [0, 0.01, 0], scale: [1.05, 0.95, 1.0] },
    { geo: new THREE.CylinderGeometry(rTop * 1.04, rMid * 0.96, half, 6), pos: [0, -half * 0.5, 0] },
  ]);
  const upperRaw = new THREE.Mesh(upperGeo, upperMat);
  tagPart(upperRaw, opts?.upperSlot ?? slot, { isSkin: opts?.upperIsSkin,
    paletteChannel: opts?.upperIsSkin ? 'skin.base' : isLeg ? 'lowerBody.primary' : 'sleeves.primary' });
  const upperMesh = addNormalOutline(upperRaw, 0.018);
  upperMesh.castShadow = true;
  upperGroup.add(upperMesh);

  const lowerGroup = new THREE.Group();
  lowerGroup.position.y = -half;
  upperGroup.add(lowerGroup);

  const lowerGeo = mergeParts([
    { geo: new THREE.OctahedronGeometry(rMid * 0.98, 0), pos: [0, 0, 0] },
    { geo: new THREE.CylinderGeometry(rMid * 1.05, rBot, half * 0.88, 6), pos: [0, -half * 0.44, 0] },
  ]);
  const lowerRaw = new THREE.Mesh(lowerGeo, lowerMat);
  tagPart(lowerRaw, slot, { isSkin: opts?.lowerIsSkin,
    paletteChannel: opts?.lowerIsSkin ? 'skin.base' : isLeg ? 'lowerBody.primary' : 'sleeves.primary' });
  const lowerMesh = addNormalOutline(lowerRaw, 0.018);
  lowerMesh.castShadow = true;
  lowerGroup.add(lowerMesh);

  let endMesh: THREE.Object3D;
  if (isLeg) {
    const shoeGeo = mergeParts([
      { geo: new THREE.BoxGeometry(rBot * 2.1, 0.13, 0.34), pos: [0, -half * 0.91, 0.09] },
      { geo: new THREE.CylinderGeometry(rBot * 1.15, rBot * 1.08, 0.14, 6), pos: [0, -half * 0.76, 0] },
    ]);
    const shoeRaw = new THREE.Mesh(shoeGeo, endMat);
    tagPart(shoeRaw, slot, { isSkin: opts?.endIsSkin, isSecondary: opts?.endIsSecondary, paletteChannel: 'footwear.primary' });
    endMesh = addNormalOutline(shoeRaw, 0.018);
    endMesh.castShadow = true;
    lowerGroup.add(endMesh);
  } else {
    const handScale = rBot / 0.092;
    const handGeo = createSculptedHandGeometry(handScale, isRight);
    const hand = new THREE.Mesh(handGeo, endMat);
    hand.position.y = -half * 0.88;
    hand.castShadow = true;
    tagPart(hand, slot, { isSkin: opts?.endIsSkin, isSecondary: opts?.endIsSecondary,
      paletteChannel: opts?.endIsSkin ? 'skin.base' : 'gloves.primary' });
    endMesh = addNormalOutline(hand, 0.015);
    lowerGroup.add(endMesh);
  }

  return { upperGroup, lowerGroup, upperMesh, lowerMesh, endMesh };
}

export function buildFighterRig(
  id: FighterId,
  scale = 1.0,
  skin: FighterSkin = 'default',
  legacyVisual = false,
  gojoGeometry?: GojoGeometry,
): FighterRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  let auraGroup = new THREE.Group();
  const awakeningExtras: THREE.Object3D[] = [];
  const springs: SpringBone[] = [];
  const baseFormParts: THREE.Object3D[] = [];
  const awakenedFormParts: THREE.Object3D[] = [];
  const fittedForms: { slot: GearSlot; base: THREE.Object3D[]; awakened: THREE.Object3D[] }[] = [];
  const mountedGear: Partial<Record<GearSlot, MountedGearHandle>> = {};
  const mountedMeshIds: Partial<Record<GearSlot, string | null>> = {};

  const auraColor =
    id === 'gojo'
      ? 0x38bdf8
      : id === 'whitebeard'
        ? 0xf59e0b
        : id === 'gyro' ? 0xfbc454 : id === 'itadori'
          ? 0xdc2626
          : 0x10b981;

  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.8, 36),
    new THREE.MeshBasicMaterial({
      color: auraColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.08;
  auraGroup.add(auraRing);

  const auraShellMat = createAnimeAuraMaterial(auraColor);
  const auraShell = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.42, 3.25, 24, 1, true),
    auraShellMat
  );
  auraShell.name = 'awakening-aura-shell';
  auraShell.position.y = 1.55;
  auraGroup.add(auraShell);
  auraGroup.visible = false;

  const skinMat = toonMat(
    id === 'whitebeard' ? 0xeab692 : id === 'gojo' ? 0xfae0cf : id === 'itadori' ? 0xf7c9a6 : 0xf4c5a3,
    0x000000,
    0,
    THREE.FrontSide,
    id === 'itadori'
  );
  const bootMat = toonMat(0x111827);

  let head!: THREE.Group;
  let leftArm!: THREE.Group;
  let leftForearm!: THREE.Group;
  let rightArm!: THREE.Group;
  let rightForearm!: THREE.Group;
  let leftLeg!: THREE.Group;
  let leftShin!: THREE.Group;
  let rightLeg!: THREE.Group;
  let rightShin!: THREE.Group;

  let blindfold: THREE.Object3D | undefined;
  let sixEyes: THREE.Object3D | undefined;
  let insightEyes: THREE.Object3D | undefined;
  let updateHebiForm: FighterRig['updateHebiForm'];
  let quakeFists: THREE.Object3D[] | undefined;
  let spiralDrill: THREE.Object3D | undefined;
  let weapon: THREE.Object3D | undefined;

  const gyro = id === 'gyro' ? buildGyro(body) : undefined;
  if (gyro) {
    ({ head, leftArm, leftForearm, rightArm, rightForearm, leftLeg, leftShin, rightLeg, rightShin } = gyro);
    root.add(gyro.mount, gyro.riderPivot);
    gyro.riderPivot.add(body);
  } else if (id === 'sasuke') {
    ({ head, leftArm, leftForearm, rightArm, rightForearm, leftLeg, leftShin, rightLeg, rightShin, weapon, insightEyes, updateHebiForm } =
      buildSasuke(body));
  } else if (id === 'gojo') {
    const gojo = buildGojoRig(1.0, legacyVisual || skin === 'gojo_glb' ? undefined : 'arcade-v2', gojoGeometry);
    head = gojo.head;
    leftArm = gojo.leftArm;
    leftForearm = gojo.leftForearm;
    rightArm = gojo.rightArm;
    rightForearm = gojo.rightForearm;
    leftLeg = gojo.leftLeg;
    leftShin = gojo.leftShin;
    rightLeg = gojo.rightLeg;
    rightShin = gojo.rightShin;
    weapon = gojo.weapon;
    blindfold = gojo.awakening.blindfold;
    sixEyes = gojo.awakening.sixEyes;
    awakeningExtras.push(...gojo.awakening.awakeningExtras);
    springs.push(...gojo.springs);
    auraGroup = gojo.awakening.auraGroup;
    body.add(gojo.body);
  } else if (id === 'whitebeard') {
  const wb = buildWhitebeardRig(1.0, legacyVisual);
  head = wb.head;
  leftArm = wb.leftArm;
  leftForearm = wb.leftForearm;
  rightArm = wb.rightArm;
  rightForearm = wb.rightForearm;
  leftLeg = wb.leftLeg;
  leftShin = wb.leftShin;
  rightLeg = wb.rightLeg;
  rightShin = wb.rightShin;
  weapon = wb.weapon;
  quakeFists = wb.awakening.quakeFists;
  springs.push(...wb.springs);
  auraGroup = wb.awakening.auraGroup;
  body.add(wb.body);
  } else if (id === 'itadori') {
    const hoodieMat = toonMat(legacyVisual ? 0x1b1d24 : 0x343946, 0x090a0f, legacyVisual ? .08 : 0.04, THREE.FrontSide, legacyVisual);
    const hoodieInnerMat = toonMat(0x4b5563, 0x000000, 0, THREE.DoubleSide, true);
    const zipperMat = toonMat(0x9ca3af, 0x374151, 0.15, THREE.FrontSide, true);
    const redAccentMat = toonMat(0xdc2626, 0x7f1d1d, 0.25, THREE.FrontSide, true);
    const pantsMat = toonMat(legacyVisual ? 0x14161c : 0x2d3340, 0x000000, 0, THREE.FrontSide, true);
    const sneakerMat = toonMat(0xdc2626, 0x450a0a, 0.1, THREE.FrontSide, true);
    const pinkHairMat = toonMat(0xf29ca3, 0x9d174d, 0.12, THREE.FrontSide, true);
    const undercutMat = toonMat(0x18181b, 0x000000, 0, THREE.FrontSide, true);

    const kimonoMat = toonMat(0xeef2f6, 0x334155, 0.06, THREE.DoubleSide, true);
    const navyTrimMat = toonMat(0x171d2e, 0x090d16, 0.12, THREE.DoubleSide, true);
    const tattooMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const sukunaEyeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const clawMat = toonMat(0x0f0f12, 0x450a0a, 0.2, THREE.FrontSide, true);

    const itadoriTorsoGroup = new THREE.Group();
    itadoriTorsoGroup.name = 'itadori-base-torso';
    const hoodiePts = [
      new THREE.Vector2(0.0, 1.02),
      new THREE.Vector2(0.36, 1.02),
      new THREE.Vector2(legacyVisual ? 0.33 : 0.314, 1.32),
      new THREE.Vector2(legacyVisual ? 0.46 : 0.475, 1.9),
      new THREE.Vector2(0.42, 2.02),
      new THREE.Vector2(0.22, 2.08),
      new THREE.Vector2(0.0, 2.08),
    ];
    const hoodieGeo = legacyVisual ? new THREE.LatheGeometry(hoodiePts, 8).scale(1.06, 1, .66) : chamferedProfile([
      [1.02, .327, .201, .069], [1.10, .369, .219, .068], [1.33, .346, .224, .067],
      [1.62, .428, .261, .099], [1.89, .480, .295, .103], [2.005, .416, .229, .083],
      [2.08, .229, .176, .068],
    ]);
    const hoodieMesh = new THREE.Mesh(hoodieGeo, hoodieMat);
    hoodieMesh.castShadow = true;
    tagPart(hoodieMesh, 'torso', { isDefaultMesh: true });
    itadoriTorsoGroup.add(addNormalOutline(hoodieMesh, 0.02));

    const zipperGeo = legacyVisual ? new THREE.BoxGeometry(.04, .96, .04)
      : chamferedProfile([
        [1.10, .010, .006, .004, .221], [1.33, .010, .006, .004, .227],
        [1.62, .010, .006, .004, .264], [1.89, .010, .006, .004, .298],
        [2.005, .010, .006, .004, .233],
      ]);
    const zipper = new THREE.Mesh(zipperGeo, zipperMat);
    if (legacyVisual) zipper.position.set(0, 1.54, .295);
    tagPart(zipper, 'torso', { isSecondary: true, isDefaultMesh: true });
    itadoriTorsoGroup.add(zipper);

    const hoodOuterGeo = legacyVisual ? new THREE.CylinderGeometry(.36, .3, .28, 8, 1, true).scale(1.12, 1, .92)
      : chamferedProfile([
        [-.105, .307, .265, .108], [-.061, .352, .288, .107], [.078, .392, .314, .114, -.027],
        [.115, .354, .288, .105, -.029], [.079, .315, .261, .097, -.031], [-.105, .286, .238, .094],
      ], false);
    if (!legacyVisual) {
      const vertices = hoodOuterGeo.getAttribute('position');
      for (let i = 0; i < vertices.count; i++) {
        const front = Math.max(0, vertices.getZ(i));
        vertices.setY(i, vertices.getY(i) - front * 0.3);
      }
      hoodOuterGeo.computeVertexNormals();
    }
    const hoodOuter = new THREE.Mesh(hoodOuterGeo, hoodieMat);
    hoodOuter.position.set(0, 2.12, -0.04);
    tagPart(hoodOuter, 'torso', { isDefaultMesh: true, paletteChannel: 'collar.primary' });
    const hoodInner = new THREE.Mesh(hoodOuterGeo, hoodieInnerMat);
    hoodInner.scale.set(0.94, 0.96, 0.94);
    hoodInner.position.set(0, 2.12, -0.04);
    tagPart(hoodInner, 'torso', { isSecondary: true, isDefaultMesh: true });
    const drawstringsGeo = mergeParts([
      { geo: new THREE.TorusGeometry(0.032, 0.011, 5, 8), pos: [-0.1, 1.98, 0.27] },
      { geo: new THREE.TorusGeometry(0.032, 0.011, 5, 8), pos: [0.1, 1.98, 0.27] },
    ]);
    const drawstrings = new THREE.Mesh(drawstringsGeo, redAccentMat);
    tagPart(drawstrings, 'torso', { isSecondary: true, isDefaultMesh: true });
    itadoriTorsoGroup.add(addNormalOutline(hoodOuter, 0.018), hoodInner, drawstrings);
    body.add(itadoriTorsoGroup);

    const sukunaTorsoGroup = new THREE.Group();
    const kimonoGeo = legacyVisual ? new THREE.LatheGeometry(hoodiePts, 8).scale(1.09, 1, .68) : chamferedProfile([
      [1.02, .388, .225, .091], [1.25, .378, .236, .102], [1.54, .405, .258, .090],
      [1.94, .497, .287, .095], [2.05, .367, .239, .088], [2.09, .241, .201, .068],
    ]);
    const kimonoMesh = new THREE.Mesh(kimonoGeo, kimonoMat);
    kimonoMesh.castShadow = true;
    tagPart(kimonoMesh, 'torso');
    sukunaTorsoGroup.add(addNormalOutline(kimonoMesh, 0.02));

    const lapelGeo = mergeParts([
      { geo: new THREE.BoxGeometry(0.11, 0.95, 0.08), pos: [0.06, 1.58, 0.28], rot: [0, 0, -0.34] },
      { geo: new THREE.CylinderGeometry(0.38, 0.39, 0.24, 8), pos: [0, 1.15, 0], scale: [1.1, 1, 0.72] },
    ]);
    const lapelMesh = new THREE.Mesh(lapelGeo, navyTrimMat);
    tagPart(lapelMesh, 'torso', { isSecondary: true });
    sukunaTorsoGroup.add(addNormalOutline(lapelMesh, 0.018));

    const scarfGeo = mergeParts([
      { geo: new THREE.TorusGeometry(0.28, 0.085, 6, 8), pos: [0, 2.08, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(0.25, 0.075, 6, 8), pos: [0, 2.18, -0.01], rot: [Math.PI / 2, 0, 0.1] },
    ]);
    const scarfMesh = new THREE.Mesh(scarfGeo, navyTrimMat);
    tagPart(scarfMesh, 'torso', { isSecondary: true });
    sukunaTorsoGroup.add(addNormalOutline(scarfMesh, 0.018));

    const kimonoSkirtPivot = new THREE.Group();
    kimonoSkirtPivot.position.set(0, 1.08, 0);
    const kimonoSkirtGeo = new THREE.CylinderGeometry(0.38, legacyVisual ? 0.56 : 0.47, 0.92, 8, 1, true);
    kimonoSkirtGeo.scale(1.08, 1.0, 0.7);
    const kimonoSkirtMesh = new THREE.Mesh(kimonoSkirtGeo, kimonoMat);
    kimonoSkirtMesh.position.y = -0.45;
    kimonoSkirtMesh.castShadow = true;
    tagPart(kimonoSkirtMesh, 'torso');

    const sashTail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.88, 0.04), navyTrimMat);
    sashTail.position.set(-0.08, -0.44, 0.34);
    sashTail.rotation.z = 0.08;
    tagPart(sashTail, 'torso', { isSecondary: true });
    kimonoSkirtPivot.add(addNormalOutline(kimonoSkirtMesh, 0.02), addNormalOutline(sashTail, 0.014));
    sukunaTorsoGroup.add(kimonoSkirtPivot);
    springs.push(
      new SpringBone(kimonoSkirtPivot, { axis: 'x', restAngle: 0.04, stiffness: 65, damping: 9, minAngle: -0.25, maxAngle: 0.4 })
    );

    sukunaTorsoGroup.visible = false;
    body.add(sukunaTorsoGroup);
    const fittedTorso = { slot: 'torso' as const, base: [itadoriTorsoGroup] as THREE.Object3D[],
      awakened: [sukunaTorsoGroup] as THREE.Object3D[] };
    const fittedWrists = { slot: 'weapon' as const, base: [], awakened: [] as THREE.Object3D[] };
    fittedForms.push(fittedTorso, fittedWrists);

    const { headGroup } = buildAnimeHead('itadori', skinMat, 0x92400e, 0.295, true, !legacyVisual,
      legacyVisual ? undefined : chamferedProfile([
        [-.274, .093, .104, .039, .042], [-.212, .181, .182, .062, .025],
        [-.114, .227, .217, .077, .012], [.027, .268, .245, .095],
        [.144, .265, .235, .104, -.009], [.254, .180, .158, .073, -.018],
        [.293, .080, .071, .042, -.017],
      ]));
    head = headGroup;
    head.position.set(0, 2.44, 0);
    body.add(head);

    const undercut = new THREE.Mesh(
      new THREE.SphereGeometry(0.298, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      undercutMat
    );
    undercut.position.set(0, 0.05, -0.02);
    tagPart(undercut, 'head', { isSecondary: true, isDefaultMesh: true, paletteChannel: 'hair.secondary' });
    head.add(undercut);

    const itadoriHairParts: Parameters<typeof mergeParts>[0] = legacyVisual ? [
      { geo: new THREE.SphereGeometry(0.312, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.44), pos: [0, 0.11, -0.01] },
    ] : [];
    if (legacyVisual) for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      itadoriHairParts.push({
        geo: new THREE.ConeGeometry(0.11, 0.34, 4),
        pos: [Math.cos(angle) * 0.19, 0.3 + (i % 2) * 0.05, Math.sin(angle) * 0.19 - 0.01],
        rot: [Math.sin(angle) * 0.58, 0, -Math.cos(angle) * 0.58],
      });
    }
    const itadoriHairRaw = new THREE.Mesh(legacyVisual ? mergeParts(itadoriHairParts) : buildFighterArcadeHair('itadori'), pinkHairMat);
    itadoriHairRaw.name = 'itadori-base-hair';
    tagPart(itadoriHairRaw, 'head', { isDefaultMesh: true, paletteChannel: 'hair.primary' });
    const itadoriHair = legacyVisual ? addNormalOutline(itadoriHairRaw, 0.016) : itadoriHairRaw;
    itadoriHair.castShadow = true;
    head.add(itadoriHair);
    baseFormParts.push(itadoriHair);

    const sukunaHeadGroup = new THREE.Group();
    const sukunaHairParts: Parameters<typeof mergeParts>[0] = legacyVisual ? [
      { geo: new THREE.SphereGeometry(0.31, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), pos: [0, 0.12, -0.03] },
    ] : [];
    if (legacyVisual) for (let i = 0; i < 11; i++) {
      const spread = ((i / 10) - 0.5) * 2.2;
      sukunaHairParts.push({
        geo: new THREE.ConeGeometry(0.115, 0.42, 4),
        pos: [Math.sin(spread) * 0.22, 0.33 + (1 - Math.abs(spread) * 0.3) * 0.08, -0.08 - Math.cos(spread) * 0.12],
        rot: [-0.85, 0, -spread * 0.45],
      });
    }
    const sukunaHairRaw = new THREE.Mesh(legacyVisual ? mergeParts(sukunaHairParts) : buildFighterArcadeHair('sukuna'), pinkHairMat);
    sukunaHairRaw.name = 'itadori-awakened-hair';
    tagPart(sukunaHairRaw, 'head', { paletteChannel: 'hair.primary' });
    const sukunaHair = legacyVisual ? addNormalOutline(sukunaHairRaw, 0.016) : sukunaHairRaw;
    sukunaHair.castShadow = true;
    sukunaHeadGroup.add(sukunaHair);

    const marksGeo = mergeParts([
      { geo: new THREE.BoxGeometry(0.18, 0.025, 0.02), pos: [0, 0.13, 0.285] },
      { geo: new THREE.BoxGeometry(0.14, 0.022, 0.02), pos: [0, 0.03, 0.295] },
      { geo: new THREE.BoxGeometry(0.14, 0.022, 0.02), pos: [-0.15, -0.06, 0.25], rot: [0, -0.45, -0.25] },
      { geo: new THREE.BoxGeometry(0.14, 0.022, 0.02), pos: [0.15, -0.06, 0.25], rot: [0, 0.45, 0.25] },
    ]);
    const extraEyesGeo = mergeParts([
      { geo: new THREE.SphereGeometry(0.028, 6, 6), pos: [-0.11, -0.045, 0.285], scale: [1.3, 0.55, 0.4] },
      { geo: new THREE.SphereGeometry(0.028, 6, 6), pos: [0.11, -0.045, 0.285], scale: [1.3, 0.55, 0.4] },
    ]);
    const marksMesh = new THREE.Mesh(marksGeo, tattooMat);
    tagPart(marksMesh, 'head', { isSecondary: true });
    const extraEyes = new THREE.Mesh(extraEyesGeo, sukunaEyeMat);
    marksMesh.userData.keepFormColor = true;
    extraEyes.userData.keepFormColor = true;
    sukunaHeadGroup.add(marksMesh, extraEyes);
    sukunaHeadGroup.visible = false;
    head.add(sukunaHeadGroup);
    awakenedFormParts.push(sukunaHeadGroup);

    const strikerArm = legacyVisual ? undefined : blockySegments(.47, .149, .113, .096, .90, .047,
      { upper: 1.03, lower: 1.24, offset: .012 });
    const lA = buildTekkenLimb(hoodieMat, skinMat, skinMat, 0.14, 0.11, 0.09, 0.94, false, false, 'body', {
      retro: !legacyVisual,
      geometry: strikerArm && { ...strikerArm, end: blockyGrip(.103, .148, .070, false) },
      upperSlot: 'torso',
      lowerIsSkin: true,
      endIsSkin: true,
    });
    const rA = buildTekkenLimb(hoodieMat, skinMat, skinMat, 0.14, 0.11, 0.09, 0.94, false, true, 'body', {
      retro: !legacyVisual,
      geometry: strikerArm && { ...strikerArm, end: blockyGrip(.103, .148, .070, true) },
      upperSlot: 'torso',
      lowerIsSkin: true,
      endIsSkin: true,
    });
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    lA.upperMesh.name = 'base-outfit-sleeve';
    rA.upperMesh.name = 'base-outfit-sleeve';
    leftArm.position.set(-0.49, 1.94, 0);
    rightArm.position.set(0.49, 1.94, 0);
    body.add(leftArm, rightArm);
    fittedTorso.base.push(lA.upperMesh, rA.upperMesh);

    for (const forearm of [leftForearm, rightForearm]) {
      const fistEnergy = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending })
      );
      fistEnergy.position.set(0, -0.44, 0.03);
      fistEnergy.visible = false;
      tagPart(fistEnergy, 'weapon', { energyOnlyWhenEquipped: true, isDefaultMesh: true });
      forearm.add(fistEnergy);
      if (forearm === rightForearm) weapon = fistEnergy;
    }

    const makeSukunaSleeve = (armGroup: THREE.Group, forearmGroup: THREE.Group) => {
      const upperRaw = new THREE.Mesh(legacyVisual ? new THREE.CylinderGeometry(.16, .23, .48, 6) : chamferedProfile([
        [-.24, .216, .199, .066], [-.192, .233, .212, .071], [.097, .192, .171, .069], [.24, .145, .136, .063],
      ]), kimonoMat);
      tagPart(upperRaw, 'torso');
      const upperSleeve = addNormalOutline(upperRaw, 0.018);
      upperSleeve.position.y = -0.23;
      upperSleeve.castShadow = true;
      upperSleeve.visible = false;
      armGroup.add(upperSleeve);
      fittedTorso.awakened.push(upperSleeve);

      const cuffRaw = new THREE.Mesh(legacyVisual ? new THREE.CylinderGeometry(.22, .28, .3, 6, 1, true)
        : chamferedProfile([[-.15, .262, .233, .082], [-.103, .273, .235, .080], [.15, .211, .191, .075]], false), kimonoMat);
      tagPart(cuffRaw, 'torso');
      const wideCuff = addNormalOutline(cuffRaw, 0.016);
      wideCuff.position.y = -0.14;
      wideCuff.visible = false;
      forearmGroup.add(wideCuff);
      fittedWrists.awakened.push(wideCuff);

      const wristMark = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.016, 5, 8), tattooMat);
      wristMark.rotation.x = Math.PI / 2;
      wristMark.position.y = -0.34;
      wristMark.visible = false;
      tagPart(wristMark, 'body', { isSecondary: true });
      wristMark.userData.keepFormColor = true;
      forearmGroup.add(wristMark);
      awakenedFormParts.push(wristMark);

      const clawMesh = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 5), clawMat);
      clawMesh.rotation.x = Math.PI;
      clawMesh.position.set(0, -0.5, 0.02);
      clawMesh.visible = false;
      tagPart(clawMesh, 'body', { isSecondary: true });
      clawMesh.userData.keepFormColor = true;
      forearmGroup.add(clawMesh);
      awakenedFormParts.push(clawMesh);
    };
    makeSukunaSleeve(leftArm, leftForearm);
    makeSukunaSleeve(rightArm, rightForearm);

    const strikerLeg = legacyVisual ? undefined : {
      ...blockySegments(.48, .162, .129, .114, .92, .047, { upper: 1.07, lower: 1.10, offset: .016 }),
      end: blockyBoot(-.482, .119, .191, .178, .087, .101),
    };
    const lL = buildTekkenLimb(pantsMat, pantsMat, sneakerMat, 0.155, 0.125, 0.105, 0.96, true, false, 'body', {
      retro: !legacyVisual,
      geometry: strikerLeg,
      endIsSecondary: true,
    });
    const rL = buildTekkenLimb(pantsMat, pantsMat, sneakerMat, 0.155, 0.125, 0.105, 0.96, true, true, 'body', {
      retro: !legacyVisual,
      geometry: strikerLeg,
      endIsSecondary: true,
    });
    leftLeg = lL.upperGroup; leftShin = lL.lowerGroup;
    rightLeg = rL.upperGroup; rightShin = rL.lowerGroup;
    leftLeg.position.set(-0.2, 0.96, 0);
    rightLeg.position.set(0.2, 0.96, 0);
    tagPart(leftLeg, 'body');
    tagPart(rightLeg, 'body');
    body.add(leftLeg, rightLeg);
    const fittedFootwear = { slot: 'body' as const, base: [lL.endMesh, rL.endMesh] as THREE.Object3D[],
      awakened: [] as THREE.Object3D[] };
    fittedForms.push(fittedFootwear);

    const makeSukunaSandal = (shinGroup: THREE.Group) => {
      const sandalGeo = mergeParts([
        { geo: new THREE.BoxGeometry(0.22, 0.06, 0.34), pos: [0, -0.45, 0.08] },
        { geo: new THREE.CylinderGeometry(0.11, 0.1, 0.14, 6), pos: [0, -0.36, 0] },
      ]);
      const sandalRaw = new THREE.Mesh(sandalGeo, navyTrimMat);
      tagPart(sandalRaw, 'body', { isSecondary: true });
      const sandal = addNormalOutline(sandalRaw, 0.016);
      sandal.visible = false;
      shinGroup.add(sandal);
      fittedFootwear.awakened.push(sandal);
    };
    makeSukunaSandal(leftShin);
    makeSukunaSandal(rightShin);

    for (let i = 0; i < 2; i++) {
      const slashRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.32 + i * 0.28, 0.045, 6, 20),
        new THREE.MeshBasicMaterial({
          color: i === 0 ? 0xef4444 : 0x18181b,
          transparent: true,
          opacity: 0.85,
          blending: i === 0 ? THREE.AdditiveBlending : THREE.NormalBlending,
        })
      );
      slashRing.position.y = 1.55;
      slashRing.rotation.x = Math.PI / 2.6 + i * 0.85;
      if (i === 0) tagPart(slashRing, 'weapon');
      auraGroup.add(slashRing);
      awakeningExtras.push(slashRing);
    }
  } else {
    // SIMON (Tengen Toppa Gurren Lagann)
    const jacketMat = toonMat(legacyVisual ? 0x2563eb : 0x365eaa, 0x1e3a8a, legacyVisual ? 0.14 : 0.08);
    const capeMat = toonMat(0xdc2626, 0x7f1d1d, 0.2, THREE.DoubleSide);
    const goldMat = toonMat(0xfacc15, 0xca8a04, 0.28);
    const hairMat = toonMat(0x1e3a8a, 0x1d4ed8, 0.16);
    const glassesMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const drillMat = toonMat(0x10b981, 0x059669, 0.8);

    const torsoPts = [
      new THREE.Vector2(0.0, 1.0),
      new THREE.Vector2(0.35, 1.0),
      new THREE.Vector2(legacyVisual ? 0.32 : 0.295, 1.35),
      new THREE.Vector2(legacyVisual ? 0.45 : 0.465, 1.9),
      new THREE.Vector2(0.42, 2.0),
      new THREE.Vector2(0.24, 2.04),
      new THREE.Vector2(0.0, 2.04),
    ];
    const torsoGeo = legacyVisual ? new THREE.LatheGeometry(torsoPts, 16).scale(1.04, 1, .65) : chamferedProfile([
      [1.0, .348, .198, .085, -.021], [1.10, .357, .222, .085, -.014],
      [1.35, .300, .210, .066, -.012], [1.60, .373, .254, .076],
      [1.87, .479, .274, .070, -.009], [1.97, .423, .224, .065, -.018],
      [2.04, .232, .176, .074, -.020],
    ]);
    const torsoMesh = new THREE.Mesh(torsoGeo, jacketMat);
    torsoMesh.castShadow = true;
    tagPart(torsoMesh, 'torso', { isDefaultMesh: true });
    body.add(addNormalOutline(torsoMesh, 0.02));

    const collar = new THREE.Mesh(legacyVisual ? new THREE.CylinderGeometry(.28, .25, .16, 14, 1, true)
      : chamferedProfile([
        [-.080, .244, .195, .073], [-.026, .267, .222, .082],
        [.081, .286, .235, .074, -.012], [.093, .265, .213, .068, -.012],
        [.068, .226, .188, .062, -.012], [-.080, .211, .164, .067],
      ], false), capeMat);
    collar.position.y = 2.06;
    tagPart(collar, 'torso', { isSecondary: true, isDefaultMesh: true, paletteChannel: 'collar.primary' });
    body.add(collar);

    const coreDrill = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.24, 8), drillMat);
    coreDrill.rotation.x = Math.PI;
    coreDrill.position.set(0, 1.66, 0.29);
    tagPart(coreDrill, 'weapon', { paletteChannel: 'equipment.primary' });
    body.add(coreDrill);

    const capePivot = new THREE.Group();
    capePivot.position.set(0, 2.02, -0.18);
    const capeSections = legacyVisual ? 16 : 6;
    const capeGeo = new THREE.CylinderGeometry(0.42, 0.86, 1.56, capeSections, 1, true, Math.PI * 0.66, Math.PI * 0.68);
    const capeMesh = new THREE.Mesh(capeGeo, capeMat);
    capeMesh.position.set(0, -0.78, 0.16);
    capeMesh.castShadow = true;
    tagPart(capeMesh, 'torso', { isSecondary: true, isDefaultMesh: true, paletteChannel: 'upperBody.secondary' });
    capePivot.add(addNormalOutline(capeMesh, 0.02));

    const trimGeo = new THREE.CylinderGeometry(0.855, 0.875, 0.09, capeSections, 1, true, Math.PI * 0.66, Math.PI * 0.68);
    const trimMesh = new THREE.Mesh(trimGeo, goldMat);
    trimMesh.position.set(0, -1.52, 0.16);
    tagPart(trimMesh, 'torso', { isSecondary: true, isDefaultMesh: true });
    capePivot.add(trimMesh);

    body.add(capePivot);
    springs.push(new SpringBone(capePivot, { axis: 'x', restAngle: 0.1, stiffness: 52, damping: 7.5, minAngle: -0.1, maxAngle: 0.72 }));

    const { headGroup } = buildAnimeHead('simon', skinMat, 0x10b981, .29, !legacyVisual, !legacyVisual,
      legacyVisual ? undefined : chamferedProfile([
        [-.278, .081, .092, .034, .040], [-.221, .154, .170, .061, .033],
        [-.122, .220, .220, .076, .014], [.023, .270, .242, .095],
        [.135, .268, .225, .088, -.021], [.251, .161, .152, .066, -.022],
        [.290, .071, .081, .036, -.019],
      ]));
    head = headGroup;
    head.position.set(0, 2.38, 0);
    body.add(head);

    const lensPoints = [
      new THREE.Vector2(-0.157, 0.068), new THREE.Vector2(0.16, 0.041),
      new THREE.Vector2(0.105, -0.074), new THREE.Vector2(0.018, -0.101),
    ];
    const lensOptions = { depth: 0.018, bevelEnabled: false };
    const leftLens = new THREE.ExtrudeGeometry(new THREE.Shape(lensPoints), lensOptions);
    const rightLens = new THREE.ExtrudeGeometry(new THREE.Shape(lensPoints.map(point => new THREE.Vector2(-point.x, point.y)).reverse()), lensOptions);
    const glassesGeo = legacyVisual ? mergeParts([
      { geo: new THREE.ConeGeometry(0.13, 0.36, 3), pos: [-0.17, 0.025, 0.285], rot: [0, 0, Math.PI * 0.36] },
      { geo: new THREE.ConeGeometry(0.13, 0.36, 3), pos: [0.17, 0.025, 0.285], rot: [0, 0, -Math.PI * 0.36] },
    ]) : mergeParts([
      { geo: leftLens, pos: [-0.14, 0.025, 0.275], rot: [0, -0.24, -0.13] },
      { geo: rightLens, pos: [0.14, 0.025, 0.275], rot: [0, 0.24, 0.13] },
      { geo: new THREE.BoxGeometry(0.10, 0.035, 0.024), pos: [0, 0.03, 0.292] },
    ]);
    leftLens.dispose();
    rightLens.dispose();
    const glassesMesh = new THREE.Mesh(glassesGeo, glassesMat);
    glassesMesh.name = 'simon-base-goggles';
    tagPart(glassesMesh, 'head', { isSecondary: true, isDefaultMesh: true, paletteChannel: 'glasses.lens' });
    head.add(addNormalOutline(glassesMesh, legacyVisual ? 0.012 : 0.006));

    const hairParts: Parameters<typeof mergeParts>[0] = legacyVisual ? [
      { geo: new THREE.SphereGeometry(0.305, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), pos: [0, 0.1, -0.01] },
    ] : [];
    if (legacyVisual) for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      hairParts.push({
        geo: new THREE.ConeGeometry(0.11, 0.38, 5),
        pos: [Math.cos(angle) * 0.2, 0.3 + (i % 2) * 0.07, Math.sin(angle) * 0.2 - 0.02],
        rot: [Math.sin(angle) * 0.65, 0, -Math.cos(angle) * 0.65],
      });
    }
    const hairMesh = new THREE.Mesh(legacyVisual ? mergeParts(hairParts) : buildFighterArcadeHair('simon'), hairMat);
    hairMesh.castShadow = true;
    tagPart(hairMesh, 'head', { isDefaultMesh: true, paletteChannel: 'hair.primary' });
    head.add(legacyVisual ? addNormalOutline(hairMesh, 0.018) : hairMesh);

    const pilotArm = legacyVisual ? undefined : blockySegments(.45, .139, .111, .092, .83, .037,
      { upper: 1.14, lower: 1.05, offset: -.012 });
    const lA = buildArticulatedLimb(jacketMat, jacketMat, bootMat, 0.135, 0.11, 0.09, 0.9, false, false, 'body', {
      sculptedProfileSegments: legacyVisual ? undefined : 10, arcadeShape: !legacyVisual,
      geometry: pilotArm && { ...pilotArm, end: blockyGrip(.085, .128, .06, false) },
      endIsSecondary: true,
    });
    const rA = buildArticulatedLimb(jacketMat, jacketMat, bootMat, 0.135, 0.11, 0.09, 0.9, false, true, 'body', {
      sculptedProfileSegments: legacyVisual ? undefined : 10, arcadeShape: !legacyVisual,
      geometry: pilotArm && { ...pilotArm, end: blockyGrip(.085, .128, .06, true) },
      endIsSecondary: true,
    });
    leftArm = lA.upperGroup; leftForearm = lA.lowerGroup;
    rightArm = rA.upperGroup; rightForearm = rA.lowerGroup;
    leftArm.position.set(-0.48, 1.9, 0);
    rightArm.position.set(0.48, 1.9, 0);
    body.add(leftArm, rightArm);

    const drillGroup = new THREE.Group();
    tagPart(drillGroup, 'weapon', { isDefaultMesh: true });
    const drillCone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.78, legacyVisual ? 10 : 6), drillMat);
    drillCone.rotation.x = Math.PI;
    drillCone.position.y = -0.39;
    tagPart(drillCone, 'weapon', { paletteChannel: 'weapon.blade' });
    drillGroup.add(addNormalOutline(drillCone, 0.016));

    const drillRingsGeo = mergeParts([
      { geo: new THREE.TorusGeometry(0.2, 0.028, 6, 14), pos: [0, -0.1, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(0.15, 0.024, 6, 14), pos: [0, -0.32, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(0.09, 0.02, 6, 14), pos: [0, -0.54, 0], rot: [Math.PI / 2, 0, 0] },
    ]);
    const drillRingsMesh = new THREE.Mesh(
      drillRingsGeo,
      new THREE.MeshBasicMaterial({ color: 0x6ee7b7, blending: THREE.AdditiveBlending })
    );
    tagPart(drillRingsMesh, 'weapon', { isSecondary: true, paletteChannel: 'weapon.details' });
    drillGroup.add(drillRingsMesh);
    drillGroup.position.set(0, -0.44, 0.04);
    rightForearm.add(drillGroup);
    spiralDrill = drillGroup;
    weapon = drillGroup;

    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.4 + i * 0.32, 0.055, 8, 24),
        new THREE.MeshBasicMaterial({
          color: 0x34d399,
          transparent: true,
          opacity: 0.8,
          blending: THREE.AdditiveBlending,
        })
      );
      ring.position.y = 1.6;
      ring.rotation.x = Math.PI / 3 + i * 0.7;
      tagPart(ring, 'weapon');
      auraGroup.add(ring);
      awakeningExtras.push(ring);
    }

    const pilotLeg = legacyVisual ? undefined : {
      ...blockySegments(.48, .151, .117, .097, .87, .038, { upper: 1.04, lower: 1.12, offset: .006 }),
      end: blockyBoot(-.481, .112, .181, .186, .083, .091),
    };
    const pilotPants = toonMat(0x111827);
    const lL = buildArticulatedLimb(pilotPants, pilotPants, capeMat, 0.145, 0.12, 0.1, 0.96, true, false, 'body', {
      sculptedProfileSegments: legacyVisual ? undefined : 10, arcadeShape: !legacyVisual,
      geometry: pilotLeg,
      endIsSecondary: true,
    });
    const rL = buildArticulatedLimb(pilotPants, pilotPants, capeMat, 0.145, 0.12, 0.1, 0.96, true, true, 'body', {
      sculptedProfileSegments: legacyVisual ? undefined : 10, arcadeShape: !legacyVisual,
      geometry: pilotLeg,
      endIsSecondary: true,
    });
    leftLeg = lL.upperGroup; leftShin = lL.lowerGroup;
    rightLeg = rL.upperGroup; rightShin = rL.lowerGroup;
    leftLeg.position.set(-0.19, 0.96, 0);
    rightLeg.position.set(0.19, 0.96, 0);
    tagPart(leftLeg, 'body');
    tagPart(rightLeg, 'body');
    body.add(leftLeg, rightLeg);
  }

  root.add(auraGroup);
  root.scale.setScalar(scale);
  let gojoScarf: ReturnType<typeof mountBaseGojoAwakening> | undefined;

  const hipHeight = (leftLeg.position.y + rightLeg.position.y) * 0.5;
  const hips = new THREE.Group();
  hips.name = 'rig-hips';
  hips.rotation.order = 'ZYX';
  const legParent = leftLeg.parent ?? body;
  hips.add(leftLeg, rightLeg);
  legParent.add(hips);

  let faceDecalMesh: THREE.Mesh | undefined;
  let currentFaceExpr: FaceExpression = 'neutral';
  let neutralFaceMap: THREE.Texture | null = null;
  head.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.userData.faceDecal) {
      faceDecalMesh = obj;
      const mat = obj.material as THREE.MeshBasicMaterial;
      neutralFaceMap = mat.map;
    }
  });

  const rig: FighterRig = {
    fighterId: id,
    skin,
    awakened: false,
    root,
    body,
    hips,
    hipHeight,
    head,
    leftArm,
    leftForearm,
    rightArm,
    rightForearm,
    leftLeg,
    leftShin,
    rightLeg,
    rightShin,
    auraGroup,
    weapon,
    blindfold,
    sixEyes,
    insightEyes,
    updateHebiForm,
    updateHebiSkillVisuals: id === 'sasuke' ? attachHebiSkillVisuals(root, rightForearm) : undefined,
    updateMandaMarker: id === 'sasuke' ? attachMandaMarker(root) : undefined,
    quakeFists,
    spiralDrill,
    awakeningExtras,
    mount: gyro?.mount,
    mountLimbs: gyro?.limbs,
    breaker: gyro?.breaker,
    handBall: gyro?.handBall,
    riderPivot: gyro?.riderPivot,
    legacyVisual,
    mountedGear,
    mountedMeshIds,
    setFaceExpression(expression: FaceExpression) {
      if (!faceDecalMesh || currentFaceExpr === expression) return;
      const mat = faceDecalMesh.material as THREE.MeshBasicMaterial;
      if (currentFaceExpr === 'neutral') neutralFaceMap = mat.map;
      currentFaceExpr = expression;
      mat.map = expression === 'neutral' ? neutralFaceMap : createFaceDecalTexture(id, {}, expression);
      mat.needsUpdate = true;
    },
    setAwakened(active: boolean) {
      const changed = rig.awakened !== active;
      rig.awakened = active;
      rig.updateHebiForm?.(0, active, 0, false);
      for (const attachment of rig.powerAttachments ?? []) attachment.visible = attachment.userData.powerForm === active;
      auraGroup.visible = active;
      const usesBaseBlindfold = !mountedMeshIds.head || mountedGear.head?.keepsBlindfold;
      if (blindfold && sixEyes) {
        blindfold.visible = !active && !!usesBaseBlindfold;
        sixEyes.visible = active;
      }
      if (quakeFists) {
        quakeFists.forEach((q) => (q.visible = active));
        const material = (quakeFists[0] as THREE.Mesh).material as THREE.ShaderMaterial;
        const power = resolvePowerAppearance(getRigPower(rig));
        material.uniforms.uColor.value.setHex(power?.color ?? 0x7dd3fc);
        material.uniforms.uCore.value.setHex(power?.detail ?? 0xffffff);
        material.uniforms.uOpacity.value = power ? .57 : .78;
      }
      if (spiralDrill) {
        spiralDrill.scale.setScalar(active ? 1.55 : 1.0);
      }
      for (const p of baseFormParts) p.visible = !active;
      for (const p of awakenedFormParts) p.visible = active;
      for (const form of fittedForms) {
        const usesDefaultForm = active && !mountedMeshIds[form.slot];
        for (const part of form.base) part.visible = !usesDefaultForm;
        for (const part of form.awakened) part.visible = usesDefaultForm;
      }
      gojoScarf?.setAwakened(active && !!usesBaseBlindfold);
      for (const handle of Object.values(mountedGear)) handle?.awakening?.setAwakened(active);
      for (const handle of Object.values(mountedGear)) {
        for (const part of handle?.replaced ?? []) part.visible = false;
      }
      if (changed) updateRigPalette(rig);
    },
    updateVisuals(dt: number, elapsed: number, awakened: boolean) {
      for (const attachment of rig.powerAttachments ?? []) if (attachment.visible) attachment.rotation.y += dt * 3;
      for (const s of springs) {
        s.update(dt, elapsed, awakened ? 1.0 : 0.25);
      }

      for (const handle of Object.values(mountedGear)) {
        handle?.onUpdate?.(dt, elapsed);
        handle?.awakening?.update?.(dt, elapsed);
      }

      rig.updateImportedVisual?.(dt, awakened);

      if (spiralDrill) {
        spiralDrill.rotation.y += dt * (awakened ? 22 : 9);
      }
      if (quakeFists && quakeFists.length > 0) {
        const qShader = (quakeFists[0] as THREE.Mesh).material as THREE.ShaderMaterial;
        if (qShader.uniforms?.uTime) {
          qShader.uniforms.uTime.value = elapsed * 1.4;
        }
      }
      if (awakened) {
        auraRing.rotation.z += dt * 3.5;
        auraShell.rotation.y -= dt * 1.4;
        auraShellMat.uniforms.uTime.value = elapsed;
        const pulse = 1 + Math.sin(elapsed * 12) * 0.06;
        auraShell.scale.set(pulse, 1, pulse);
        if (id === 'gojo' && awakeningExtras.length >= 3) {
          awakeningExtras[0].position.set(
            Math.cos(elapsed * 3.5) * 1.3,
            2.15 + Math.sin(elapsed * 5) * 0.2,
            Math.sin(elapsed * 3.5) * 1.3
          );
          awakeningExtras[1].position.set(
            Math.cos(elapsed * 3.5 + Math.PI) * 1.3,
            2.15 + Math.cos(elapsed * 5) * 0.2,
            Math.sin(elapsed * 3.5 + Math.PI) * 1.3
          );
          awakeningExtras[2].rotation.z += dt * 3;
        }
        if (id === 'simon' || id === 'itadori') {
          awakeningExtras.forEach((ring, i) => {
            ring.rotation.z += dt * (4.5 + i * 2);
            ring.rotation.y += dt * (2.5 - i);
          });
        }
        if (quakeFists) {
          quakeFists.forEach((q) => {
            q.rotation.x += dt * 5;
            q.rotation.y += dt * 6;
          });
        }
      }
    },
  };

  applyUniformInkOutlines(body);

  rig.setAwakened(false);
  if (id === 'gojo' && skin === 'gojo_glb') rig.updateImportedVisual = createGojoImportedVisual(rig);
  if (id === 'gojo') {
    gojoScarf = mountBaseGojoAwakening(rig);
    gojoScarf.setAwakened(false);
  }

  if (skin === 'magalhaes' && id === 'whitebeard') {
    applyFighterLoadout(rig);
  }

  return rig;
}

/**
 * Mantém a pelve/pernas estabilizadas quando o tronco gira ou inclina (fim do efeito "pebolim"),
 * preservando o corpo inteiro unido durante rolagem (`roll`) ou queda (`knockdown`).
 */
export function stabilizeRigHips(rig: FighterRig, active: boolean): void {
  const { body, hips, hipHeight = 1.0 } = rig;
  if (!hips) return;
  if (!active) {
    hips.rotation.set(0, 0, 0);
    hips.position.set(0, 0, 0);
    return;
  }
  hips.rotation.x = -body.rotation.x * 0.88;
  hips.rotation.z = -body.rotation.z * 0.88;
  hips.rotation.y = -body.rotation.y * 0.55;
  hips.position.set(
    -Math.sin(body.rotation.z) * hipHeight * 0.45,
    (1 - Math.cos(body.rotation.x)) * hipHeight * 0.35,
    Math.sin(body.rotation.x) * hipHeight * 0.55,
  );
}

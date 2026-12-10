import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Box3, Scene, SphereGeometry, Vector3 } from 'three';
import { createServer } from 'vite';

const canvasContext = new Proxy({}, { get: () => () => canvasContext });
globalThis.document = { createElement: () => ({ getContext: () => canvasContext }) };
globalThis.window = { location: { search: '' } };

const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
after(() => vite.close());
const {
  acknowledgeLoot, equipGear, getFighterLoadout, grantCosmeticRewards, loadProgression,
  openMultiverseBox, restoreCosmeticPreset, sanitizeLoadout, saveCosmeticPreset, getGearById, GEAR_CATALOG, equipExpansionOutfit,
  redeemPromoCode, getInheritedPalette,
} = await vite.ssrLoadModule('/src/engine/progression.ts');
const { LOOT_TABLES, MULTIVERSE_REWARDS, rollRewards } = await vite.ssrLoadModule('/src/cosmetics/multiverseLoot.ts');
const { RECOLOR_MIGRATIONS, LEGACY_GEOMETRIC_GEAR } = await vite.ssrLoadModule('/src/cosmetics/legacyAppearance.ts');
const { MULTIVERSE_PIECES, MULTIVERSE_PALETTES } = await vite.ssrLoadModule('/src/cosmetics/multiverseCatalog.ts');
const { resolveCosmeticId, isActiveCosmetic } = await vite.ssrLoadModule('/src/cosmetics/curation.ts');
const { applyFighterLoadout, buildFighterRig, getRigPower } = await vite.ssrLoadModule('/src/fighters/models.ts');
const { disposeObject3D } = await vite.ssrLoadModule('/src/rendering/vfxShaders.ts');
const { Fighter } = await vite.ssrLoadModule('/src/combat/fighter.ts');
const { FIGHTER_CONFIGS } = await vite.ssrLoadModule('/src/fighters/configs.ts');
const { TowerManager } = await vite.ssrLoadModule('/src/towers/TowerManager.ts');
const { getAwakeningRule } = await vite.ssrLoadModule('/src/cosmetics/awakeningAppearance.ts');
const { EXPANSION_OUTFITS, EXPANSION_PIECES, SASUKE_OUTFITS } = await vite.ssrLoadModule('/src/cosmetics/expansionCatalog.ts');
const { getSteelBallStyle, createBallSurface } = await vite.ssrLoadModule('/src/fighters/gyro/steelBallVisual.ts');
const { POWER_PROFILES, getPowerProfile, resolvePowerAppearance } = await vite.ssrLoadModule('/src/cosmetics/powerCatalog.ts');
const { VfxManager } = await vite.ssrLoadModule('/src/rendering/vfx.ts');
const { BattleGame } = await vite.ssrLoadModule('/src/engine/game.ts');

const empty = { head: null, torso: null, weapon: null, body: null };
const storageKey = 'ab3d_progression_v1';

function storageWith(data = {}) {
  const store = new Map([[storageKey, JSON.stringify(data)]]);
  globalThis.localStorage = { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) };
}

test('curation keeps 153 live entries and all 172 archived entries resolve to a compatible reward', () => {
  const before = [...MULTIVERSE_PIECES, ...MULTIVERSE_PALETTES, ...POWER_PROFILES, ...LEGACY_GEOMETRIC_GEAR,
    ...RECOLOR_MIGRATIONS.flatMap(({ model, palette }) => [model, palette])];
  assert.equal(before.length, 325);
  assert.deepEqual([GEAR_CATALOG.length, GEAR_CATALOG.filter(item => item.meshId).length,
    GEAR_CATALOG.filter(item => item.slot === 'palette').length,
    GEAR_CATALOG.filter(item => item.slot === 'powerStyle').length], [153, 115, 25, 13]);
  assert.equal(MULTIVERSE_REWARDS.length, 150);
  const retired = before.filter(item => !isActiveCosmetic(item));
  assert.equal(retired.length, 172);
  for (const item of retired) {
    assert.equal(getGearById(item.id), undefined);
    const target = getGearById(resolveCosmeticId(item.id));
    assert.ok(target, item.id);
    assert.ok(target.fighterId === item.fighterId || target.fighterId === 'universal', item.id);
    assert.ok(target.slot === item.slot || item.id === 'mvx_itadori_delinquent_head' && target.slot === 'hair', item.id);
  }
  storageWith({ unlockedGearIds: before.map(item => item.id), multiverse: { version: 2 } });
  assert.equal(loadProgression().unlockedGearIds.length, 153);
  assert.ok(EXPANSION_OUTFITS.every(outfit => outfit.pieces.every(piece => getGearById(piece.id))));
});

test('V3 migration resolves presets, a cross-slot conflict, a pending receipt and the MAGAL unlock', () => {
  const originalId = 'mvx_itadori_delinquent_head';
  const outfit = { ...empty, head: originalId, torso: 'mvx_itadori_delinquent_torso' };
  storageWith({ unlockedGearIds: [originalId, outfit.torso, 'mvx_itadori_hair_relaxed'], unlockedSkins: ['gojo_glb'],
    equipped: { itadori: { ...outfit, hair: 'mvx_itadori_hair_relaxed' } }, multiverse: {
      version: 2, credits: 15, boxes: { silver: 2 }, receipt: { id: 'open', boxId: 'bronze', rewards: [{ itemId: originalId, rarity: 'rare', credits: 0 }] },
      activePreset: { itadori: 1 }, presets: { itadori: [null, { name: 'Antes', loadout: outfit }, { name: 'Com cabelo', loadout: { ...outfit, hair: 'mvx_itadori_hair_relaxed' } }] },
    } });
  const migrated = loadProgression();
  assert.equal(migrated.equipped.itadori.head, null);
  assert.equal(migrated.equipped.itadori.hair, 'mvx_itadori_hair_relaxed');
  assert.equal(migrated.multiverse.presets.itadori[1].loadout.hair, 'mvx_itadori_hair_slick');
  assert.equal(migrated.multiverse.presets.itadori[2].loadout.hair, 'mvx_itadori_hair_relaxed');
  assert.equal(migrated.multiverse.activePreset.itadori, 1);
  assert.deepEqual(migrated.multiverse.receipt, { id: 'open', boxId: 'bronze', rewards: [{ itemId: 'mvx_itadori_hair_slick', rarity: 'rare', credits: 0 }] });
  assert.equal(migrated.multiverse.credits, 15);
  assert.equal(migrated.multiverse.boxes.silver, 2);
  assert.deepEqual(loadProgression(), migrated);
  assert.equal(redeemPromoCode('MAGAL', migrated).ok, true);
  assert.equal(sanitizeLoadout('whitebeard', loadProgression().equipped.whitebeard, 'magalhaes').weapon, 'wb_magal_weapon');
  assert.deepEqual(loadProgression().unlockedSkins, ['gojo_glb']);
});

test('power cosmetics save independently, stay compatible with fixed skins and restore Classic', () => {
  const power = 'mvc_whitebeard_infernal';
  const palette = 'mv_palette_imperial';
  const bisento = 'mvx_whitebeard_weapon_imperial';
  storageWith();
  const save = loadProgression();
  assert.equal(equipGear('whitebeard', 'powerStyle', power, save), false);
  grantCosmeticRewards(save, { itemIds: [power, palette, bisento] });
  assert.equal(equipGear('gojo', 'powerStyle', power, save), false);
  assert.equal(equipGear('whitebeard', 'weapon', bisento, save), true);
  assert.equal(equipGear('whitebeard', 'palette', palette, save), true);
  assert.equal(equipGear('whitebeard', 'powerStyle', power, save), true);
  const equipped = getFighterLoadout('whitebeard', loadProgression());
  assert.equal(equipped.weapon, bisento);
  assert.equal(equipped.palette, palette);
  assert.equal(equipped.powerStyle, power);
  assert.equal(sanitizeLoadout('whitebeard', equipped, 'magalhaes').powerStyle, power);
  assert.equal(sanitizeLoadout('gojo', { ...empty, power: 'mv_gojo_orbit', powerStyle: 'mvc_gojo_astral' }).power, 'mv_gojo_orbit');
  assert.equal(sanitizeLoadout('gojo', { ...empty, powerStyle: 'mvc_gojo_astral' }, 'gojo_glb').powerStyle, 'mvc_gojo_horizon');
  assert.equal(equipGear('whitebeard', 'powerStyle', null, save), true);
  assert.equal(getFighterLoadout('whitebeard', loadProgression()).powerStyle, null);
  assert.ok(POWER_PROFILES.filter(isActiveCosmetic).every(item => MULTIVERSE_REWARDS.some(reward => reward.id === item.id)));
});

test('each profile renders an owned effect with bounded geometry, classic fallback and cleanup', () => {
  const events = { whitebeard: 'quake', gojo: 'domain', itadori: 'divergent_echo', simon: 'drills', gyro: 'gyro_spin' };
  const scene = new Scene();
  const vfx = new VfxManager(scene);
  const baseline = scene.children.length;
  for (const profile of POWER_PROFILES) {
    const root = { id: profile.id, awakened: false };
    vfx.renderPowerEvent(root, { fx: events[profile.fighterId], x: 0, y: 0, z: 0, scale: 5 });
    const group = scene.children.at(-1);
    assert.equal(group.name, `power-theme-${profile.appearance.shape}`);
    const extent = new Box3().setFromObject(group).getSize(new Vector3());
    assert.ok(Math.max(...extent.toArray()) <= 5, profile.id);
    let disposed = 0;
    group.children[0].geometry.addEventListener('dispose', () => disposed++);
    vfx.updateEffects(.6);
    assert.equal(scene.children.length, baseline);
    assert.equal(disposed, 1);
  }
  vfx.renderPowerEvent({ id: 'retired', awakened: true }, { fx: 'quake', x: 0, y: 0, z: 0 });
  assert.equal(scene.children.length, baseline);
  vfx.renderPowerEvent({ id: 'mvc_itadori_calamity', awakened: true }, { fx: 'blackflash', x: 0, y: 0, z: 0 });
  assert.equal(scene.children.length, baseline);
  assert.equal(resolvePowerAppearance({ id: 'mvc_itadori_calamity', awakened: false }).shape, 'seal');
  assert.equal(resolvePowerAppearance({ id: 'mvc_itadori_calamity', awakened: true }).shape, 'rupture');
  vfx.dispose();
});

test('projectile themes preserve Gojo cues and simulation parameters through advance', () => {
  const scene = new Scene();
  const vfx = new VfxManager(scene);
  const stats = { ownerId: 0, position: new Vector3(1, 2, 3), velocity: new Vector3(0, 0, 11),
    radius: 1.3, maxAge: 1.5, damage: 25, knockback: 6, kind: 'orb' };
  for (const color of [0x38bdf8, 0xf43f5e, 0xb67cff]) {
    vfx.spawnProjectile({ ...stats, color });
    vfx.spawnProjectile({ ...stats, color, power: { id: 'mvc_gojo_prism', awakened: false } });
    const [classic, custom] = vfx.projectiles.slice(-2);
    assert.equal(custom.mesh.getObjectByName('power-theme-prism').children[0].material.color.getHex(), color);
    assert.equal(custom.color, classic.color);
    assert.equal(custom.maxAge, classic.maxAge);
    assert.equal(custom.radius, classic.radius);
    assert.equal(custom.damage, classic.damage);
    assert.equal(custom.knockback, classic.knockback);
    vfx.updateProjectiles(.05);
    assert.deepEqual(custom.position.toArray(), classic.position.toArray());
  }
  vfx.dispose();
});

test('Gura theme follows equip, Awakening and expiry independently for each rig', () => {
  const rig = buildFighterRig('whitebeard');
  const other = buildFighterRig('whitebeard');
  const look = { ...empty, powerStyle: 'mvc_whitebeard_rupture', weapon: 'mvx_whitebeard_weapon_imperial' };
  applyFighterLoadout(rig, look);
  const attachments = [...rig.powerAttachments];
  assert.ok(attachments.some(root => root.visible));
  assert.equal(getRigPower(other), undefined);
  applyFighterLoadout(rig, look);
  assert.deepEqual(rig.powerAttachments, attachments);
  rig.setAwakened(true);
  assert.equal(getRigPower(rig).awakened, true);
  assert.equal(rig.mountedGear.weapon.awakening.roots[0].visible, true);
  assert.ok(attachments.filter(root => root.visible).every(root => root.userData.powerForm));
  const changedWeapon = { ...look, weapon: 'mv_wb_bisento' };
  applyFighterLoadout(rig, changedWeapon);
  assert.ok(rig.powerAttachments.some(root => root.visible && root.parent === rig.weapon));
  assert.ok(attachments.every(root => root.parent === null));
  const currentAttachments = [...rig.powerAttachments];
  rig.setAwakened(false);
  assert.equal(getRigPower(rig).awakened, false);
  applyFighterLoadout(rig, empty);
  assert.equal(getRigPower(rig), undefined);
  assert.ok(currentAttachments.every(root => root.parent === null));
  assert.equal(getPowerProfile(look.powerStyle, 'gojo'), undefined);
  disposeObject3D(rig.root);
  disposeObject3D(other.root);
});

test('guest projectile presentation decodes a power theme and drops it on pooled reuse', () => {
  const game = Object.assign(Object.create(BattleGame.prototype), {
    scene: new Scene(), guestProjMeshes: [], guestProjStates: [], guestProjGeo: new SphereGeometry(1), _v1: new Vector3(),
  });
  const orb = { x: 1, y: 2, z: 3, vx: 0, vy: 0, vz: 10, radius: 1.3, color: 0x38bdf8 };
  game.syncGuestProjectiles([{ ...orb, power: { id: 'mvc_gojo_prism', awakened: true }, powerCue: true }]);
  const [mesh] = game.guestProjMeshes;
  const motif = mesh.getObjectByName('power-theme-prism');
  assert.equal(motif.children[0].material.color.getHex(), orb.color);
  assert.equal(mesh.scale.x, orb.radius);
  game.syncGuestProjectiles([orb]);
  assert.equal(motif.parent, null);
  assert.equal(mesh.material.visible, true);
  assert.equal(mesh.getObjectByName('power-theme-prism'), undefined);
  disposeObject3D(mesh);
});

test('Guest projectile pool snaps to a new Hebi projectile and releases owned assets after the match', () => {
  const geo = new SphereGeometry(1);
  const game = Object.assign(Object.create(BattleGame.prototype), {
    scene: new Scene(), guestProjMeshes: [], guestProjStates: [], guestProjGeo: geo, _v1: new Vector3(),
  });
  const dragon = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 1, radius: 0.73, color: 0xff8833, visual: 'hebi_dragon' };
  game.syncGuestProjectiles([{ ...dragon, id: 1 }, { ...dragon, id: 2, z: 4 }]);
  game.syncGuestProjectiles([{ ...dragon, id: 2, z: 5 }]);
  const [mesh] = game.guestProjMeshes;
  assert.equal(mesh.position.z, 5);
  const head = mesh.userData.classicVisual.children[0];
  const releases = { head: 0, shell: 0, shared: 0 };
  head.geometry.addEventListener('dispose', () => releases.head++);
  mesh.material.addEventListener('dispose', () => releases.shell++);
  geo.addEventListener('dispose', () => releases.shared++);
  game.clearGuestProjectiles();
  game.clearGuestProjectiles();
  assert.deepEqual(releases, { head: 1, shell: 1, shared: 0 });
  assert.equal(game.scene.children.length, 0);
  assert.equal(game.guestProjStates.length, 0);
  geo.dispose();
});

test('each catalog piece mounts renderable geometry on the existing fighter rig and can be removed', () => {
  for (const item of GEAR_CATALOG.filter(item => item.meshId)) {
    const rig = buildFighterRig(item.fighterId);
    const position = rig.rightForearm.position.clone();
    const awakeVisibility = new Map();
    rig.setAwakened(true);
    rig.root.traverse(part => awakeVisibility.set(part, part.visible));
    rig.setAwakened(false);
    applyFighterLoadout(rig, { ...empty, [item.slot]: item.id });
    const handle = rig.mountedGear[item.slot];
    assert.ok(handle?.roots.length, item.id);
    let meshes = 0;
    for (const root of handle.roots) root.traverse(node => {
      if (node.isMesh && node.geometry.attributes.position.count > 0) meshes++;
    });
    assert.ok(meshes > 0, item.id);
    assert.deepEqual(rig.rightForearm.position, position);
    const roots = [...handle.roots];
    const replaced = [...(handle.replaced ?? [])];
    const adaptation = getAwakeningRule(item.fighterId, item.slot, item.id);
    const awakeningRoots = [...handle.awakening.roots];
    const initialScales = roots.map(root => root.scale.toArray());
    for (let cycle = 0; cycle < 2; cycle++) {
      rig.setAwakened(true);
      assert.deepEqual(handle.awakening.roots, awakeningRoots, item.id);
      assert.ok(awakeningRoots.every(root => root.visible && root.children.length), item.id);
      assert.ok(awakeningRoots.length || roots.some(root => root.visible) || adaptation.action === 'hide', item.id);
      rig.setAwakened(false);
      assert.ok(roots.every(root => root.visible), item.id);
      assert.ok(awakeningRoots.every(root => !root.visible), item.id);
      assert.deepEqual(roots.map(root => root.scale.toArray()), initialScales, item.id);
    }
    rig.setAwakened(true);
    applyFighterLoadout(rig, empty);
    assert.ok(roots.every(root => root.parent === null), item.id);
    assert.ok(awakeningRoots.every(root => root.parent === null), item.id);
    assert.ok(replaced.every(part => part.visible === awakeVisibility.get(part)), item.id);
    disposeObject3D(rig.root);
  }
});

test('all expansion outfit recipes form distinct coats and never equip locked pieces', () => {
  assert.equal(EXPANSION_OUTFITS.length, 22);
  assert.ok(EXPANSION_PIECES.filter(isActiveCosmetic).every(piece => MULTIVERSE_REWARDS.some(item => item.id === piece.id)));
  const signatures = new Set();
  for (const outfit of EXPANSION_OUTFITS) {
    const rig = buildFighterRig(outfit.fighterId);
    const outfitLook = { ...empty, ...Object.fromEntries(outfit.pieces.map(piece => [piece.slot, piece.id])) };
    applyFighterLoadout(rig, outfitLook);
    const bounds = new Box3().setFromObject(rig.mountedGear.torso.roots[0]);
    assert.ok(bounds.min.y <= rig.leftLeg.position.y - .08, outfit.id);
    const mesh = rig.mountedGear.torso.roots[0].children.find(child => child.isMesh);
    const positions = mesh.geometry.getAttribute('position').array;
    const signature = `${outfit.fighterId}:${Array.from(positions).map(value => value.toFixed(3)).join(',')}`;
    assert.ok(!signatures.has(signature), outfit.id);
    signatures.add(signature);
    disposeObject3D(rig.root);
  }
  const profile = EXPANSION_OUTFITS[0];
  storageWith({ unlockedGearIds: ['mv_gyro_ball'], equipped: { gyro: { ...empty, weapon: 'mv_gyro_ball' } } });
  const save = loadProgression();
  assert.equal(equipExpansionOutfit('gyro', profile.id, save), false);
  grantCosmeticRewards(save, { itemIds: profile.pieces.map(piece => piece.id) });
  assert.equal(equipExpansionOutfit('gyro', profile.id, save), true);
  const look = getFighterLoadout('gyro', loadProgression());
  assert.equal(look.steelBall, 'mv_gyro_ball');
  assert.equal(look.weapon, null);
  for (const piece of profile.pieces) assert.equal(look[piece.slot], piece.id);
});

test('V3 costume soles meet the ground on each fitted rig and release shared materials once', () => {
  const seen = new Set();
  for (const outfit of EXPANSION_OUTFITS) {
    const legs = outfit.pieces.find(piece => piece.slot === 'body');
    if (!legs) continue;
    const rig = buildFighterRig(outfit.fighterId);
    applyFighterLoadout(rig, { ...empty, body: legs.id });
    rig.root.updateMatrixWorld(true);
    const handle = rig.mountedGear.body;
    const shins = handle.roots.filter(root => root.parent === rig.leftShin || root.parent === rig.rightShin);
    assert.equal(shins.length, 2, legs.id);
    const releases = new Map();
    for (const shin of shins) {
      const sole = shin.children.find(part => part.userData.paletteChannel === 'footwear.details');
      assert.ok(sole, legs.id);
      const bounds = new Box3().setFromObject(sole, true);
      assert.ok(Math.abs(bounds.min.y) < .001 && bounds.max.z > .15,
        `${legs.id} has sole floor ${bounds.min.y} and toe ${bounds.max.z}`);
      if (!releases.has(sole.material)) {
        releases.set(sole.material, 0);
        sole.material.addEventListener('dispose', () => releases.set(sole.material, releases.get(sole.material) + 1));
      }
    }
    assert.equal(releases.size, 1, legs.id);
    applyFighterLoadout(rig);
    assert.ok(shins.every(root => root.parent === null), legs.id);
    assert.ok([...releases.values()].every(count => count === 1), legs.id);
    disposeObject3D(rig.root);
    seen.add(outfit.fighterId);
  }
  assert.ok(seen.has('gojo') && seen.has('whitebeard') && seen.has('gyro') && seen.has('sasuke'));
});

test('Magalhães follows the animated weapon socket and restores the bisento on removal', () => {
  const rig = buildFighterRig('whitebeard');
  const originals = [...rig.weapon.children];
  applyFighterLoadout(rig, { ...empty, weapon: 'wb_magal_weapon' });
  const barbell = rig.mountedGear.weapon.roots[0];
  assert.equal(barbell.parent, rig.weapon);
  assert.equal(rig.weapon.visible, true);
  assert.ok(originals.every(child => !child.visible));
  rig.setAwakened(true);
  assert.equal(rig.mountedGear.weapon.awakening.roots[0].parent, barbell);
  applyFighterLoadout(rig);
  assert.equal(barbell.parent, null);
  assert.ok(originals.every(child => child.visible));
  disposeObject3D(rig.root);
});

test('three retained Steel Ball silhouettes keep the reference radius and phase presentation', () => {
  const ids = GEAR_CATALOG.filter(item => item.slot === 'steelBall').map(item => item.id);
  assert.equal(ids.length, 3);
  const shapes = new Set();
  for (const id of ids) {
    const surface = createBallSurface(getSteelBallStyle(id).pattern, .33);
    surface.computeBoundingSphere();
    assert.ok(surface.boundingSphere.radius <= .352, id);
    const points = surface.getAttribute('position').array;
    const signature = Array.from(points).map(value => value.toFixed(3)).join(',');
    assert.ok(!shapes.has(signature), id);
    shapes.add(signature);
    surface.dispose();

    const scene = new Scene();
    const fighter = new Fighter(0, FIGHTER_CONFIGS.gyro, scene, new Vector3(), 'default', {
      ...empty, steelBall: id, weapon: 'mv_gyro_spurs', palette: 'mv_palette_imperial',
    });
    assert.equal(fighter.rig.mountedMeshIds.weapon, 'mv_gyro_spurs');
    assert.equal(fighter.rig.mountedMeshIds.steelBall, id);
    assert.equal(fighter.rig.holsteredSteelBalls.length, 2);
    assert.ok(fighter.rig.handBall.getObjectByName(id));
    const stockBelt = fighter.rig.body.getObjectByName('gyro-base-belt-balls');
    assert.equal(stockBelt.visible, false);
    for (const phase of ['guided', 'falling', 'rolling', 'setup', 'recall', 'return', 'golden', 'breaker']) {
      fighter.gyro.applySnapshot({ stock: 1, mounted: true, balls: [{ id: 1, phase, position: [0, 1, 1], velocity: [0, 0, 0], warning: false }] });
      assert.equal(fighter.gyro.stock, 1);
      const orb = fighter.gyro.balls[0];
      assert.equal(orb.phase, phase);
      if (phase === 'recall') assert.equal(orb.mesh.children[1].material.color.getHex(), 0x9cf1ff);
      if (phase === 'return') assert.equal(orb.mesh.children[1].material.color.getHex(), 0xaab6ad);
      if (phase === 'golden') assert.equal(orb.mesh.children[1].material.color.getHex(), 0xffc04e);
    }
    fighter.gyro.dispose();
    disposeObject3D(fighter.rig.root);
  }
});

test('palette leaves hair and Awakening cues intact while recoloring independent gear', () => {
  const rig = buildFighterRig('gojo');
  const loadout = { ...empty, hair: 'mv_gojo_wind', head: 'mv_gojo_specs', torso: 'mv_gojo_cyber' };
  applyFighterLoadout(rig, loadout);
  const hair = rig.root.getObjectByName('mv_gojo_wind').children[0];
  const coat = rig.mountedGear.torso.roots[0].children[0];
  const hairColor = hair.material.color.getHex();
  const coatColor = coat.material.color.getHex();
  applyFighterLoadout(rig, { ...loadout, palette: 'mv_palette_crimson' });
  assert.equal(hair.material.color.getHex(), hairColor);
  assert.equal(coat.material.color.getHex(), 0x833442);
  assert.equal(rig.mountedGear.torso.roots[0].children[0], coat);
  rig.setAwakened(true);
  const glasses = rig.root.getObjectByName('mv_gojo_specs');
  assert.equal(glasses.visible, false);
  const sideLens = rig.mountedGear.head.awakening.roots[0];
  assert.equal(sideLens.visible, true);
  assert.equal(sideLens.parent, rig.head);
  assert.equal(rig.mountedGear.torso.roots[0].visible, true);
  assert.equal(rig.sixEyes.visible, true);
  rig.setAwakened(false);
  assert.equal(glasses.visible, true);
  assert.equal(sideLens.visible, false);
  applyFighterLoadout(rig, loadout);
  assert.equal(coat.material.color.getHex(), coatColor);
  disposeObject3D(rig.root);
});

test('Gojo keeps the blindfold colors on the scarf and uses the palette Awakening overrides', () => {
  const rig = buildFighterRig('gojo');
  applyFighterLoadout(rig, { ...empty, head: 'mv_gojo_wrap', torso: 'gojo_crimson_torso', palette: 'mv_palette_imperial' });
  const head = rig.mountedGear.head;
  const scarf = head.awakening.roots[0];
  const coat = rig.mountedGear.torso;
  const body = coat.roots[0].children[0];
  const trim = coat.awakening.roots[0].children[0];
  const color = body.material.color.getHex();
  assert.equal(scarf.visible, false);
  rig.setAwakened(true);
  assert.equal(head.roots[0].visible, false);
  assert.equal(scarf.visible, true);
  assert.equal(scarf.children[0].material.color.getHex(), 0xb88a4d);
  assert.equal(trim.material.color.getHex(), 0xffbf63);
  assert.equal(body.material.color.getHex(), color);
  assert.equal(rig.sixEyes.children[1].material.color.getHex(), 0x38bdf8);
  rig.setAwakened(false);
  assert.equal(scarf.visible, false);
  assert.equal(head.roots[0].visible, true);
  assert.equal(coat.awakening.roots[0].visible, false);
  disposeObject3D(rig.root);
});

test('Sukuna keeps selected cloth, boots and tattoos while gauntlets open, then restores the fit', () => {
  const rig = buildFighterRig('itadori');
  const outfit = { ...empty, head: 'mvx_itadori_imprisoned_head', torso: 'itadori_heian_torso',
    body: 'itadori_special_body', weapon: 'itadori_heian_weapon', palette: 'mv_palette_celestial' };
  applyFighterLoadout(rig, outfit);
  const [head, torso, boots, gloves] = ['head', 'torso', 'body', 'weapon'].map(slot => rig.mountedGear[slot]);
  const marks = rig.head.children.flatMap(node => node.children).filter(node => node.userData.keepFormColor);
  assert.ok(marks.length > 0);
  const colors = marks.map(mark => mark.material.color.getHex());
  const baseScale = gloves.roots[0].scale.toArray();
  rig.setAwakened(true);
  assert.equal(head.roots[0].visible, false);
  assert.equal(head.awakening.roots[0].parent, rig.head);
  assert.equal(head.awakening.roots[0].visible, true);
  assert.equal(torso.roots[0].visible, true);
  assert.equal(boots.roots[0].visible, true);
  assert.ok(marks.every(mark => mark.parent.visible));
  assert.deepEqual(marks.map(mark => mark.material.color.getHex()), colors);
  assert.notDeepEqual(gloves.roots[0].scale.toArray(), baseScale);
  rig.setAwakened(false);
  assert.deepEqual(gloves.roots[0].scale.toArray(), baseScale);
  assert.ok(marks.every(mark => !mark.parent.visible));
  disposeObject3D(rig.root);
});

test('Gyro adds armillary geometry to replicated active projectiles and keeps phase colors and stock', () => {
  const scene = new Scene();
  const fighter = new Fighter(0, FIGHTER_CONFIGS.gyro, scene, new Vector3(), 'default',
    { ...empty, weapon: 'mv_gyro_ball', powerStyle: 'mvc_gyro_ratio' });
  const ball = phase => ({ id: 1, phase, position: [0, 1, 1], velocity: [0, 0, 0], warning: false });
  fighter.gyro.applySnapshot({ stock: 1, mounted: false, balls: [ball('recall')] });
  const projectile = fighter.gyro.balls[0];
  assert.equal(projectile.awakenedOrnament.visible, false);
  assert.ok(projectile.mesh.getObjectByName('power-theme-ratio'));
  fighter.awakened = true;
  fighter.syncAwakeningAppearance();
  fighter.gyro.applySnapshot({ stock: 1, mounted: true, balls: [ball('recall')] });
  assert.equal(projectile.awakenedOrnament.visible, true);
  assert.equal(projectile.mesh.children[1].material.color.getHex(), 0x9cf1ff);
  assert.equal(fighter.gyro.stock, 1);
  assert.equal(fighter.rig.mount.visible, true);
  fighter.hp = 0;
  fighter.syncAwakeningAppearance();
  assert.equal(fighter.awakened, true);
  fighter.gyro.applySnapshot({ stock: 1, mounted: false, balls: [ball('return')] });
  assert.equal(projectile.awakenedOrnament.visible, false);
  assert.equal(fighter.rig.awakened, false);
  fighter.gyro.dispose();
  disposeObject3D(fighter.rig.root);
});

test('weapons preserve the animated sockets and a cosmetic Gyro keeps base combat resources', () => {
  for (const [id, weapon] of [['simon', 'mvx_simon_weapon_piston'], ['whitebeard', 'mvx_whitebeard_weapon_anchor'], ['gyro', 'mv_gyro_ball']]) {
    const scene = new Scene();
    const config = FIGHTER_CONFIGS[id];
    const original = new Fighter(0, config, scene, new Vector3());
    const cosmetic = new Fighter(1, config, scene, new Vector3(), 'default', { ...empty, weapon });
    assert.equal(cosmetic.maxHp, original.maxHp);
    assert.equal(cosmetic.hurtboxScale, original.hurtboxScale);
    const socket = id === 'gyro' ? cosmetic.rig.handBall : cosmetic.rig.weapon;
    assert.equal(cosmetic.rig.root.getObjectByName(weapon).parent, socket);
    assert.equal(cosmetic.gyro?.stock, original.gyro?.stock);
    for (const fighter of [original, cosmetic]) {
      fighter.gyro?.dispose();
      disposeObject3D(fighter.rig.root);
    }
  }
});

test('loot keeps fixed rarities and converts an exhausted or empty pool into credits', () => {
  assert.deepEqual(LOOT_TABLES.bronze.weights, [45, 28, 17, 8, 2]);
  const owned = new Set();
  const first = rollRewards(LOOT_TABLES.legendary, owned, () => 0);
  assert.equal(first.length, 4);
  assert.equal(first[0].rarity, 'mythic');
  assert.equal(new Set(first.map(reward => reward.itemId)).size, 4);
  const all = new Set(MULTIVERSE_REWARDS.map(item => item.id));
  assert.ok(rollRewards(LOOT_TABLES.legendary, all, () => 0.5).every(reward => reward.credits > 0));
  const [fallback] = rollRewards({ ...LOOT_TABLES.legendary, slots: ['mount'], fighter: 'itadori' }, new Set(), () => 0);
  assert.deepEqual(fallback, { itemId: undefined, rarity: 'mythic', credits: 80 });
});

test('an interrupted opening can be resumed and a failed write spends nothing', () => {
  storageWith({ xp: 720, multiverse: { boxes: { bronze: 2 } } });
  const prog = loadProgression();
  const write = localStorage.setItem;
  localStorage.setItem = () => { throw new Error('storage full'); };
  assert.throws(() => openMultiverseBox('bronze', prog), /storage full/);
  assert.equal(prog.multiverse.boxes.bronze, 2);
  assert.equal(prog.multiverse.receipt, null);
  assert.equal(prog.unlockedGearIds.length, 0);
  localStorage.setItem = write;
  const receipt = openMultiverseBox('bronze', prog);
  const recovered = loadProgression();
  assert.equal(recovered.xp, 720);
  assert.deepEqual(recovered.multiverse.receipt, receipt);
  assert.deepEqual(openMultiverseBox('bronze', recovered), receipt);
  assert.equal(recovered.multiverse.boxes.bronze, 1);
  acknowledgeLoot(recovered, receipt.id);
  const next = openMultiverseBox('bronze', recovered);
  acknowledgeLoot(recovered, receipt.id);
  assert.equal(loadProgression().multiverse.receipt.id, next.id);
  assert.equal(loadProgression().multiverse.boxes.bronze, 0);
});

test('a tower only grants a box on final clear and records it with existing rewards', () => {
  storageWith({ xp: 240 });
  const prog = loadProgression();
  const tower = new TowerManager();
  tower.startRun('tower_gojo_cyber');
  while (tower.getCurrentStage().stageNumber < tower.getCurrentTower().stages.length) {
    assert.ok(tower.completeCurrentStage(prog).nextStage);
    assert.equal(loadProgression().multiverse.boxes.gold, 0);
  }
  assert.equal(tower.completeCurrentStage(prog).rewardSummary.box, 'gold');
  assert.equal(tower.completeCurrentStage(prog).rewardSummary, null);
  const saved = loadProgression();
  assert.equal(saved.multiverse.boxes.gold, 1);
  assert.ok(saved.xp > 240);
  assert.ok(saved.unlockedGearIds.includes('mvx_gojo_prism_guard_torso'));
  assert.ok(saved.unlockedGearIds.includes('mv_palette_neon'));
});

test('Hebi tower unlocks Crimson on final clear and its four pieces survive a save reload', () => {
  storageWith();
  const progress = loadProgression();
  const crimson = SASUKE_OUTFITS.find(outfit => outfit.id === 'sasuke_crimson');
  const tower = new TowerManager();
  tower.startRun('tower_hebi');
  while (tower.getCurrentStage().stageNumber < tower.getCurrentTower().stages.length) {
    assert.ok(tower.completeCurrentStage(progress).nextStage);
    assert.equal(equipExpansionOutfit('sasuke', crimson.id, progress), false);
  }
  assert.equal(tower.completeCurrentStage(progress).rewardSummary.box, 'silver');
  assert.equal(equipExpansionOutfit('sasuke', crimson.id, loadProgression()), true);
  const look = getFighterLoadout('sasuke', loadProgression());
  for (const piece of crimson.pieces) assert.equal(look[piece.slot], piece.id);

  const scene = new Scene();
  const classic = new Fighter(0, FIGHTER_CONFIGS.sasuke, scene, new Vector3());
  const equipped = new Fighter(1, FIGHTER_CONFIGS.sasuke, scene, new Vector3(), 'default', look);
  const { rig } = equipped;
  for (const awakened of [false, true]) {
    for (const fighter of [classic, equipped]) {
      fighter.awakened = awakened;
      fighter.rig.setAwakened(awakened);
    }
    assert.equal(equipped.maxHp, classic.maxHp);
    assert.equal(equipped.hurtboxScale, classic.hurtboxScale);
    assert.equal(equipped.activeSkills, classic.activeSkills);
    assert.equal(rig.body.getObjectByName('hebi-wing-left').visible, awakened);
    assert.equal(rig.mountedGear.weapon.roots[0].parent, rig.weapon);
    assert.equal(rig.mountedGear.weapon.awakening.roots[0].visible, awakened);
    assert.equal(rig.body.getObjectByName('sasuke-base-torso').visible, false);
  }
  applyFighterLoadout(rig);
  assert.equal(rig.body.getObjectByName('sasuke-base-torso').visible, true);
  assert.ok(rig.weapon.children.every(part => part.visible));
  disposeObject3D(rig.root);
  disposeObject3D(classic.rig.root);
});

test('old saves, wrong-character IDs and full skins use compatible appearance after reload', () => {
  storageWith({ totalWins: 14, unlockedGearIds: ['removed', 'wb_magal_head'], equipped: {
    gojo: { ...empty, head: 'removed', weapon: 'mv_wb_bisento' },
    whitebeard: { ...empty, head: 'wb_magal_head' },
  } });
  const prog = loadProgression();
  assert.equal(prog.totalWins, 14);
  assert.deepEqual(prog.unlockedGearIds, ['wb_magal_head']);
  assert.equal(getFighterLoadout('whitebeard', prog).head, 'wb_magal_head');
  assert.equal(getFighterLoadout('gojo', prog).head, null);
  grantCosmeticRewards(prog, { itemIds: ['mv_gojo_specs', 'mv_palette_crimson', 'mv_wb_bisento'] });
  assert.equal(equipGear('gojo', 'weapon', 'mv_wb_bisento', prog), false);
  assert.equal(equipGear('gojo', 'head', 'mv_gojo_specs', prog), true);
  assert.equal(equipGear('gojo', 'palette', 'mv_palette_crimson', prog), true);
  saveCosmeticPreset('gojo', 2, 'Carmesim', prog);
  restoreCosmeticPreset('gojo', -1, prog);
  assert.equal(getFighterLoadout('gojo', prog).palette, null);
  const recovered = loadProgression();
  restoreCosmeticPreset('gojo', 2, recovered);
  const look = getFighterLoadout('gojo', recovered);
  assert.equal(look.head, 'mv_gojo_specs');
  assert.equal(look.palette, 'mv_palette_crimson');
  assert.equal(sanitizeLoadout('gojo', look, 'gojo_glb').head, null);
  assert.equal(sanitizeLoadout('gojo', look, 'gojo_glb').palette, 'mv_palette_crimson');
  assert.equal(sanitizeLoadout('gojo', { ...look, torso: 'missing', weapon: 'mv_wb_bisento' }).weapon, null);
});

test('legacy recolors grant curated equivalents once while preserving inherited colors', () => {
  assert.equal(RECOLOR_MIGRATIONS.length, 33);
  for (const { old, model, palette } of RECOLOR_MIGRATIONS) {
    assert.equal(model.rarity, old.rarity);
    assert.equal(palette.rarity, old.rarity);
    assert.equal(palette.name, old.name);
    assert.equal(palette.colorHex, old.colorHex);
    assert.equal(getInheritedPalette(palette.id), palette);
    assert.ok(getGearById(resolveCosmeticId(model.id))?.meshId);
    assert.ok(MULTIVERSE_REWARDS.some(reward => reward.id === resolveCosmeticId(palette.id)));
  }
  const ids = RECOLOR_MIGRATIONS.map(({ old }) => old.id);
  storageWith({ totalWins: 14, unlockedGearIds: ids, unlockedSkins: ['gojo_glb'],
    equipped: { gojo: { ...empty, head: 'gojo_cyber_head', torso: 'gojo_cyber_torso' } },
    multiverse: { version: 1, credits: 80, presets: { gojo: [
      { name: 'Carmesim antigo', loadout: { ...empty, torso: 'gojo_crimson_torso', weapon: 'gojo_crimson_weapon' } },
    ] } },
  });
  const recovered = loadProgression();
  assert.equal(recovered.multiverse.version, 3);
  assert.equal(recovered.multiverse.credits, 80);
  const equivalents = [...new Set(RECOLOR_MIGRATIONS.flatMap(({model, palette}) => [resolveCosmeticId(model.id), resolveCosmeticId(palette.id)]))];
  assert.deepEqual(recovered.unlockedGearIds, equivalents);
  assert.deepEqual(getFighterLoadout('gojo', recovered).inheritedPalettes,
    ['mv_legacy_palette_gojo_cyber_head', 'mv_legacy_palette_gojo_cyber_torso']);
  const preset = recovered.multiverse.presets.gojo[0];
  assert.deepEqual(preset.loadout.inheritedPalettes,
    ['mv_legacy_palette_gojo_crimson_torso', 'mv_legacy_palette_gojo_crimson_weapon']);
  assert.deepEqual(loadProgression(), recovered);
  assert.equal(equipGear('gojo', 'palette', 'mv_palette_neon', recovered), true);
  assert.equal(getFighterLoadout('gojo', loadProgression()).inheritedPalettes, undefined);
  storageWith({ unlockedGearIds: ['gojo_cyber_torso'], multiverse: { version: 2 } });
  assert.deepEqual(loadProgression().unlockedGearIds, ['mvx_gojo_prism_guard_torso']);
});

test('semantic palette overrides target hair, eyes, lens, skin and mount separately without touching other rigs', () => {
  const gojo = buildFighterRig('gojo');
  const other = buildFighterRig('gojo');
  const baseHair = gojo.head.getObjectByName('gojo-base-hair');
  const originalColor = baseHair.material.color.getHex();
  applyFighterLoadout(gojo, { ...empty, palette: 'mv_palette_imperial' });
  assert.equal(baseHair.material.color.getHex(), 0xf1edf0);
  assert.equal(gojo.blindfold.material.color.getHex(), 0xb88a4d);
  assert.equal(other.head.getObjectByName('gojo-base-hair').material.color.getHex(), originalColor);
  applyFighterLoadout(gojo, { ...empty, head: 'mv_gojo_wrap', palette: 'mv_palette_inverse' });
  const fold = gojo.mountedGear.head.roots[0].children[0];
  assert.equal(fold.material.color.getHex(), 0xf2ecdf);
  applyFighterLoadout(gojo, { ...empty, head: 'mv_gojo_specs', palette: 'mv_palette_celestial' });
  const [lens, frame] = gojo.mountedGear.head.roots[0].children;
  assert.equal(lens.material.color.getHex(), 0x5e75ac);
  assert.equal(frame.material.color.getHex(), 0xc2cdd9);
  assert.equal(gojo.sixEyes.children[1].material.color.getHex(), 0x38bdf8);
  applyFighterLoadout(gojo, { ...empty, head: 'mv_gojo_specs', palette: 'mv_palette_crimson' });
  assert.equal(baseHair.material.color.getHex(), originalColor);
  assert.equal(lens.material.color.getHex(), 0x182332);

  const itadori = buildFighterRig('itadori');
  const face = itadori.head.children.find(part => part.userData.faceDecal);
  const originalDecal = face.material.map;
  applyFighterLoadout(itadori, { ...empty, head: 'mvx_itadori_imprisoned_head', body: 'itadori_heian_body', palette: 'mv_palette_abyss' });
  assert.notEqual(face.material.map, originalDecal);
  const iris = itadori.head.children.find(part => part.children.some(mesh => mesh.userData.paletteChannel === 'eyes.iris')).children[1];
  assert.equal(iris.material.color.getHex(), 0xa17be0);
  const skull = itadori.head.children.find(part => part.userData.isSkin && part.isMesh && !part.userData.faceDecal);
  assert.equal(skull.material.color.getHex(), 0xb9a4ad);
  itadori.setAwakened(true);
  assert.equal(itadori.mountedGear.head.roots[0].visible, false);
  assert.equal(itadori.mountedGear.body.roots[0].visible, true);
  itadori.setAwakened(false);
  assert.equal(itadori.mountedGear.body.roots[0].visible, true);
  applyFighterLoadout(itadori, empty);
  assert.equal(face.material.map, originalDecal);

  const gyro = buildFighterRig('gyro');
  applyFighterLoadout(gyro, { ...empty, palette: 'mv_palette_forest' });
  assert.equal(gyro.mount.children[0].material.color.getHex(), 0x6f4a36);
  for (const rig of [gojo, other, itadori, gyro]) disposeObject3D(rig.root);
});

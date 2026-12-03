import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Scene, Texture, Vector3 } from 'three';
import { createServer } from 'vite';

// Fighter builds procedural textures and attempts audio playback during combat.
const canvasContext = new Proxy({}, { get: () => () => canvasContext });
globalThis.document = { createElement: () => ({ getContext: () => canvasContext }), getElementById: () => null };
globalThis.window = { location: { search: '' } };

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
});
after(() => vite.close());

const { Fighter } = await vite.ssrLoadModule('/src/fighter.ts');
const { FIGHTER_CONFIGS } = await vite.ssrLoadModule('/src/fighters/configs.ts');
const { FighterAI } = await vite.ssrLoadModule('/src/ai.ts');
const { CombatLab } = await vite.ssrLoadModule('/src/combatLab.ts');
const { AssistRescue, planAssistRescue } = await vite.ssrLoadModule('/src/assistRescue.ts');
const { LabInputHistory } = await vite.ssrLoadModule('/src/labInputHistory.ts');
const { LabRecording } = await vite.ssrLoadModule('/src/labRecording.ts');
const { VfxManager } = await vite.ssrLoadModule('/src/vfx.ts');
const { BattleGame } = await vite.ssrLoadModule('/src/game.ts');
const { ACADEMY_TOWER_ID } = await vite.ssrLoadModule('/src/towers/academy.ts');
const { TIME_TOWERS } = await vite.ssrLoadModule('/src/towers/catalog.ts');
const { TowerManager } = await vite.ssrLoadModule('/src/towers/TowerManager.ts');
const { loadProgression } = await vite.ssrLoadModule('/src/progression.ts');
const { buildFighterRig } = await vite.ssrLoadModule('/src/fighters/models.ts');
const { disposeObject3D } = await vite.ssrLoadModule('/src/vfxShaders.ts');
const { SKILL_SLOT_CATEGORY } = await vite.ssrLoadModule('/src/types.ts');

const tick = 1 / 60;
const strikes = [
  { id: 'jab', at: 0, activeFor: 0.05, weight: 1 },
  { id: 'kick', at: 0.6, weight: 1 },
];
const noOp = () => {};

test('VALORANT awards the Gojo GLB skin only on final clear, independently of owned gear', () => {
  const storage = new Map([['ab3d_progression_v1', JSON.stringify({
    unlockedGearIds: TIME_TOWERS.find(tower => tower.id === 'tower_valorant').rewardGearIds,
  })]]);
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  try {
    const progression = loadProgression();
    const manager = new TowerManager();
    manager.startRun('tower_valorant');
    assert.deepEqual(progression.unlockedSkins, []);
    while (manager.getCurrentStage().opponentSkin !== 'gojo_glb') {
      assert.ok(manager.completeCurrentStage(progression).nextStage);
      assert.deepEqual(progression.unlockedSkins, []);
    }
    const { rewardSummary } = manager.completeCurrentStage(progression);
    assert.equal(rewardSummary.newlyUnlockedSkin, 'gojo_glb');
    assert.deepEqual(rewardSummary.newlyUnlockedGearIds, []);
    assert.deepEqual(loadProgression().unlockedSkins, ['gojo_glb']);
    assert.equal(manager.completeCurrentStage(progression).rewardSummary, null);
    assert.equal(buildFighterRig('gojo', 1).updateImportedVisual, undefined);
    assert.equal(typeof buildFighterRig('gojo', 1, 'gojo_glb').updateImportedVisual, 'function');
  } finally {
    delete globalThis.localStorage;
  }
});

test('breaker rescue picks up, carries and sets down inside the arena even at the wall', () => {
  const { attacker, target: owner } = makeMatch();
  const assist = new Fighter(1, FIGHTER_CONFIGS.simon, new Scene(), new Vector3());
  const rim = owner.arenaRadius - 1.2;
  for (const x of [0, rim]) {
    owner.position.set(x, 0, 0);
    attacker.position.set(x - 2, 0, 0);
    const path = planAssistRescue(owner, attacker);
    const end = new Vector3().fromArray(path.end);
    assert.ok(end.distanceTo(owner.position) > 3);
    assert.ok(end.distanceTo(attacker.position) > 2);
    const rescue = new AssistRescue(1, path);
    for (let i = 0; i < 13; i++) assert.equal(rescue.advance(tick, owner, assist, true), false);
    assert.ok(owner.position.y > 0.45);
    assert.ok(Math.hypot(owner.position.x, owner.position.z) <= rim + 1e-8);
    assert.equal(rescue.advance(1, owner, assist, true), true);
    assert.ok(owner.position.distanceTo(end) < 1e-8);
    assert.equal(owner.onGround, true);
  }
});

test('protection from knockdown ends when control returns across the roster', () => {
  for (const fighterId of Object.keys(FIGHTER_CONFIGS)) for (const hits of [0, 19]) {
    const { attacker: defender, target: source, vfx, cb } = makeMatch(undefined, 'neutral', true, fighterId);
    defender.hitsTakenInCombo = hits;
    defender.receiveHit(source, 30, new Vector3(), true, vfx, cb);
    assert.equal(defender.state, 'knockdown');
    if (hits === 19) {
      assert.equal(defender.receiveHit(source, 30, new Vector3(), false, vfx, cb), 'ignored');
    }
    for (let i = 0; i < 120 && defender.state === 'knockdown'; i++) defender.update(tick, vfx, cb, source);
    assert.ok(defender.canAct());
    assert.equal(defender.invulnTimer, 0);
    assert.equal(defender.receiveHit(source, 30, new Vector3(), false, vfx, cb), 'hit');
  }
});

test('AI spends the same breaker input at difficulty-specific combo thresholds', () => {
  for (const [level, threshold] of [['easy', 5], ['normal', 4], ['hard', 3]]) {
    const { attacker: source, target: defender, vfx, cb } = makeMatch();
    const ai = new FighterAI(level);
    defender.state = 'hitstun';
    let requests = 0;
    const context = { avoidance: null, tryBreaker: () => { requests++; return false; } };
    for (let hits = 2; hits <= 6; hits++) {
      defender.hitsTakenInCombo = hits;
      ai.update(tick, defender, source, vfx, cb, context);
      assert.equal(requests, Number(hits >= threshold));
    }
  }
});

test('tower difficulty is progressive and bosses use the highest AI profile', () => {
  const ranks = { easy: 0, normal: 1, hard: 2 };
  for (const tower of TIME_TOWERS) {
    const stages = tower.stages.map(stage => ranks[stage.difficulty]);
    assert.equal(stages.at(-1), ranks.hard);
    assert.deepEqual(stages, [...stages].sort());
  }
});

test('four M1 inputs may whiff, but special cancels, guard and free recovery skips stay unavailable', () => {
  const { attacker, target, vfx, cb, contacts } = makeMatch(undefined, 'neutral', true);
  target.position.z = 20;
  attacker.stormGauge = 100;
  attacker.attackM1(target, vfx, cb);
  for (let step = 1; step <= 4; step++) {
    assert.equal(attacker.comboStep, step);
    assert.equal(attacker.attackConnected, false);
    attacker.setBlocking(true);
    assert.equal(attacker.isBlocking, false);
    assert.equal(attacker.canComboCancel('dash'), false);
    assert.equal(attacker.canComboCancel('skill'), false);
    if (step === 4) break;
    for (let i = 0; i < 60 && !attacker.canComboCancel('m1'); i++) attacker.update(tick, vfx, cb, target);
    assert.ok(attacker.canComboCancel('m1'));
    attacker.attackM1(target, vfx, cb);
  }
  assert.equal(attacker.canAct(), false);
  assert.deepEqual(contacts, []);
  assert.equal(attacker.receiveHit(target, 30, new Vector3(), false, vfx, cb), 'hit');
  assert.equal(attacker.state, 'hitstun');
});

test('dummy recording keeps direction and command ordering and replays after a tick delay', () => {
  const recording = new LabRecording();
  const observed = [];
  const apply = input => observed.push([input.action, input.down, recording.held.has('moveUp')]);
  const advance = () => recording.tick(apply, reset => observed.push(['begin', reset]));
  recording.record(2);
  recording.queue('moveUp', true);
  recording.queue('attack', true);
  recording.queue('attack', true);
  advance();
  recording.releaseInputs();
  advance();
  recording.stop();
  const live = observed.splice(0);
  assert.deepEqual(live, [
    ['moveUp', true, true], ['attack', true, true], ['moveUp', false, false], ['attack', false, false],
  ]);
  recording.play(2, false, false, 2, true);
  advance();
  advance();
  assert.deepEqual(observed, []);
  advance();
  advance();
  advance();
  assert.equal(recording.isPlaying, false);
  assert.deepEqual(observed, [['begin', true], ...live]);
});

test('dummy playback loops a populated random slot and releases held inputs between runs', () => {
  const recording = new LabRecording();
  const events = [];
  const advance = () => recording.tick(input => events.push(input.action), () => events.push('begin'));
  recording.record(4);
  recording.queue('block', true);
  advance();
  recording.stop();
  events.length = 0;
  recording.play(0, true, true, 0, false);
  advance();
  assert.equal(recording.held.has('block'), true);
  advance();
  assert.equal(recording.held.has('block'), false);
  advance();
  assert.deepEqual(events, ['begin', 'block', 'begin', 'block']);
  recording.clear(4);
  recording.play(4, true, true, 0, false);
  assert.equal(recording.isPlaying, false);
  assert.equal(recording.held.size, 0);
});

test('Lab input history measures holds in simulation ticks and releases on focus loss', () => {
  const history = new LabInputHistory();
  history.press(0, 'KeyD', 'Right');
  history.advance();
  history.press(0, 'KeyD', 'Right');
  history.advance();
  assert.deepEqual(history.format(0, false), ['Right · 2t …']);
  history.releaseAll(0);
  history.advance();
  assert.deepEqual(history.format(0, false), ['Right · 2t']);
  assert.deepEqual(history.format(1, false), []);
});

test('Lab input history keeps recent commands per side and filters confirmed rejects', () => {
  const history = new LabInputHistory();
  for (let i = 0; i < 40; i++) history.pulse(0, 'M1 ' + i);
  history.pulse(1, 'Skill 1', false);
  assert.deepEqual(history.format(0, false), ['M1 39 · 1t', 'M1 38 · 1t', 'M1 37 · 1t', 'M1 36 · 1t']);
  assert.deepEqual(history.format(1, false), []);
  assert.deepEqual(history.format(1, true), ['× Skill 1 · 1t']);
  history.clear();
  assert.deepEqual(history.format(0, true), []);
  assert.deepEqual(history.format(1, true), []);
});

function makeMatch(stepOverride, route = 'neutral', pilot = false, fighterId = 'itadori',
  targetId = fighterId === 'gojo' ? 'itadori' : 'gojo') {
  const scene = new Scene();
  const config = structuredClone(FIGHTER_CONFIGS[fighterId]);
  if (!pilot) {
    delete config.m1ComboMode;
    for (const step of config.attackRoutes[route].steps) {
      delete step.hits;
      delete step.motion;
      delete step.poseKeys;
      delete step.groundHop;
      if (step.cancelWindow) delete step.cancelWindow.afterEvent;
    }
  }
  if (stepOverride) Object.assign(config.attackRoutes[route].steps[0], stepOverride);
  const attacker = new Fighter(0, config, scene, new Vector3());
  const target = new Fighter(1, FIGHTER_CONFIGS[targetId], scene, new Vector3(0, 0, 2));
  const vfx = new VfxManager(scene);
  const contacts = [];
  const cb = new Proxy({
    onHit: (_attacker, _target, damage, _heavy, blocked, parried) => {
      contacts.push({ damage, blocked, parried });
    },
  }, { get: (callbacks, key) => callbacks[key] ?? noOp });
  return { attacker, target, vfx, cb, contacts, step() {
    attacker.update(tick, vfx, cb, target);
    target.update(tick, vfx, cb, attacker);
  } };
}

function run(match, ticks = 24) {
  for (let i = 0; i < ticks; i++) match.step();
}

function projectileTick(match) {
  const { attacker, target, vfx, cb } = match;
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1: attacker, p2: target, vfx, combatCallbacks: cb,
    _v1: new Vector3(), _v2: new Vector3(), _v3: new Vector3(),
  });
  return () => {
    vfx.updateProjectiles(tick);
    game.resolveProjectiles(tick);
    vfx.expireProjectiles();
  };
}

test('all roster skill slots follow the universal categories', () => {
  assert.deepEqual([...SKILL_SLOT_CATEGORY], ['offense', 'utility', 'engage', 'signature']);
  const exceptions = [];
  let count = 0;
  for (const config of Object.values(FIGHTER_CONFIGS)) {
    for (const kit of [config.skills, config.awakenedSkills]) {
      assert.equal(kit.length, 4);
      for (const [slot, skill] of kit.entries()) {
        if (skill.category !== SKILL_SLOT_CATEGORY[slot]) exceptions.push(skill.id);
        assert.ok(SKILL_SLOT_CATEGORY.includes(skill.category), skill.id);
        assert.ok(skill.tags.length > 0, skill.id);
        count++;
      }
    }
  }
  assert.equal(count, Object.keys(FIGHTER_CONFIGS).length * 8);
  assert.deepEqual(exceptions, []);
  assert.deepEqual(FIGHTER_CONFIGS.itadori.skills.map(({ id }) => id),
    ['divergent_fist', 'manji_kick', 'cursed_rush', 'black_flash']);
  assert.deepEqual(FIGHTER_CONFIGS.itadori.awakenedSkills.map(({ id }) => id),
    ['dismantle', 'sukuna_rush', 'cleave', 'fuga_arrow']);
  assert.equal(FIGHTER_CONFIGS.simon.skills[2].id, 'spiral_upper');
});

test('all eight Itadori skills execute and their damage budgets resolve', () => {
  for (const awakened of [false, true]) {
    for (let slot = 0; slot < 4; slot++) {
      const match = makeMatch(undefined, 'neutral', true);
      const { attacker, target, vfx, cb, contacts } = match;
      attacker.awakened = awakened;
      attacker.awakeningTimer = awakened ? 8 : 0;
      const advance = projectileTick(match);
      attacker.useSkill(slot, target, vfx, cb);
      for (let frame = 0; frame < 75; frame++) {
        match.step();
        advance();
      }
      const expected = (awakened ? [112, 135, 128, 180] : [96, 61, 104, 152])[slot];
      assert.equal(contacts.reduce((sum, contact) => sum + contact.damage, 0), expected,
        `${awakened ? 'awakened' : 'base'} slot ${slot + 1}`);
      assert.equal(contacts.length, awakened ? 1 : [2, 1, 3, 1][slot]);
    }
  }
});

test('skill activation retains the move and damage when Awakening expires during startup', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.awakened = true;
  attacker.awakeningTimer = 0.03;
  attacker.useSkill(0, target, vfx, cb);
  const advance = projectileTick(match);
  for (let frame = 0; frame < 32; frame++) {
    match.step();
    advance();
  }
  assert.equal(attacker.awakened, false);
  assert.equal(attacker.activeSkillId, 'dismantle');
  assert.deepEqual(contacts.map(({ damage }) => damage), [112]);
});

test('Divergent Fist does not continue after a parry', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.useSkill(0, target, vfx, cb);
  run(match, 8);
  target.setBlocking(true);
  run(match, 30);
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0].parried, true);
  assert.equal(attacker.state, 'hitstun');
});

test('Gojo Red and Purple confirm up close and against elevated opponents', () => {
  for (const slot of [0, 3]) {
    for (const height of [0, 5]) {
      const match = makeMatch(undefined, 'neutral', true, 'gojo');
      const { attacker, target, vfx, cb, contacts } = match;
      target.position.set(0, height, height > 0 ? 8 : 1.37);
      target.onGround = height === 0;
      const advance = projectileTick(match);
      attacker.useSkill(slot, target, vfx, cb);
      for (let frame = 0; frame < 60 && contacts.length === 0; frame++) {
        attacker.update(tick, vfx, cb, target);
        advance();
      }
      assert.deepEqual(contacts.map(({ damage }) => damage), [slot === 0 ? 105 : 155]);
    }
  }
});

test('a projectile resolves its last swept segment before expiring', () => {
  const match = makeMatch();
  const { target, vfx, contacts } = match;
  target.position.z = 1.56;
  vfx.spawnProjectile({
    ownerId: 0, position: new Vector3(0, 1.2, 0), velocity: new Vector3(0, 0, 60),
    radius: 0.1, damage: 30, knockback: 4, maxAge: tick, color: 0xf43f5e, kind: 'orb',
  });
  projectileTick(match)();
  assert.equal(vfx.projectiles.length, 0);
  assert.deepEqual(contacts.map(({ damage }) => damage), [30]);
});

test('a projectile ignores invulnerable overlap without reporting or spending a contact', () => {
  const match = makeMatch();
  const { target, vfx, contacts } = match;
  target.invulnTimer = 0.12;
  vfx.spawnProjectile({
    ownerId: 0, position: target.position.clone().setY(1.2), velocity: new Vector3(),
    radius: 0.5, damage: 30, knockback: 4, maxAge: 0.5, color: 0xa855f7, kind: 'beam', piercing: true,
  });
  const advance = projectileTick(match);
  advance();
  assert.equal(contacts.length, 0);
  assert.equal(vfx.projectiles[0].hitOnce, false);
  target.invulnTimer = 0;
  advance();
  advance();
  assert.deepEqual(contacts.map(({ damage }) => damage), [30]);
});

test('Red and Blue can fuse when they cross between two simulation samples', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gojo');
  const { vfx, contacts } = match;
  for (const tag of ['gojo_blue', 'gojo_red']) {
    const side = tag === 'gojo_blue' ? -1 : 1;
    vfx.spawnProjectile({
      ownerId: 0, position: new Vector3(0, 1.8, side * 5), velocity: new Vector3(0, 0, -side * 600),
      radius: 0.7, damage: 0, knockback: 0, maxAge: 0.6, color: 0xffffff, tag, kind: 'orb',
    });
  }
  projectileTick(match)();
  assert.equal(vfx.projectiles.length, 0);
  assert.deepEqual(contacts.map(({ damage }) => damage), [185]);
});

test('disposing a rig releases owned textures once and keeps shared assets', () => {
  const owned = new Texture();
  const shared = new Texture();
  shared.userData.__sharedAsset = true;
  const geometry = new BoxGeometry();
  const material = new MeshBasicMaterial({ map: owned });
  const root = new Group();
  root.add(new Mesh(geometry, material), new Mesh(geometry, material),
    new Mesh(geometry, new MeshBasicMaterial({ map: shared })));
  const calls = { owned: 0, shared: 0, geometry: 0 };
  owned.addEventListener('dispose', () => calls.owned++);
  shared.addEventListener('dispose', () => calls.shared++);
  geometry.addEventListener('dispose', () => calls.geometry++);
  disposeObject3D(root);
  assert.deepEqual(calls, { owned: 1, shared: 0, geometry: 1 });
});

test('hit sparks use an instanced mesh, reuse it after expiry and dispose the pool', () => {
  const scene = new Scene();
  const vfx = new VfxManager(scene);
  vfx.spawnHitSparks(new Vector3(), 0xffffff, 18);
  const burst = scene.children.find((child) => child.isInstancedMesh);
  assert.equal(burst.count, 18);
  vfx.updateEffects(0.4);
  assert.equal(burst.parent, null);
  vfx.spawnHitSparks(new Vector3(3, 0, 0), 0xff0000, 6);
  assert.equal(scene.children.find((child) => child.isInstancedMesh), burst);
  assert.equal(burst.count, 6);
  vfx.dispose();
  assert.equal(scene.children.length, 0);
});

test('local render interpolation smooths movement without writing to simulation positions', () => {
  const { attacker, target } = makeMatch();
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1: attacker, p2: target, localRenderReady: true, matchMode: 'training',
    previousRenderPositions: [new Vector3(), target.position.clone()],
    previousRenderYaws: [Math.PI - 0.1, target.yaw],
  });
  attacker.position.x = 1;
  attacker.yaw = -Math.PI + 0.1;
  game.renderLocalFighterPositions(0.5);
  assert.equal(attacker.rig.root.position.x, 0.5);
  assert.equal(attacker.position.x, 1);
  assert.ok(Math.abs(attacker.rig.root.rotation.y - Math.PI) < 1e-8);
  attacker.position.x = 8;
  game.renderLocalFighterPositions(0.5);
  assert.equal(attacker.rig.root.position.x, 8);
});

test('Itadori captures held guard, moves the pair and deals damage only on release', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb, contacts } = match;
  assert.equal(attacker.startGrab(target), true);
  run(match, 12);
  target.setBlocking(true);
  assert.equal(target.isParryWindowActive(), true);
  run(match, 3);
  assert.equal(target.state, 'captured');
  const beforeThrow = attacker.position.clone();
  run(match, 30);
  assert.ok(attacker.position.distanceTo(beforeThrow) > 1);
  assert.equal(contacts.length, 0);
  run(match, 15);
  assert.equal(attacker.grabPhase, 'recover');
  assert.equal(target.state, 'knockdown');
  assert.equal(target.canAct(), false);
  assert.deepEqual(contacts.map(({ damage }) => damage), [108]);
  assert.ok(target.invulnTimer > 0);
  target.receiveHit(attacker, 52, new Vector3(), false, vfx, cb);
  assert.equal(contacts.length, 1);
});

test('grab misses incur recovery, and M1 can interrupt the startup', () => {
  const whiff = makeMatch();
  whiff.target.position.z = 7;
  assert.equal(whiff.attacker.startGrab(whiff.target), true);
  run(whiff, 59);
  assert.equal(whiff.attacker.grabPhase, 'recover');
  assert.equal(whiff.attacker.startGrab(whiff.target), false);
  run(whiff, 1);
  assert.equal(whiff.attacker.canAct(), true);
  assert.equal(whiff.contacts.length, 0);

  const match = makeMatch();
  const { attacker, target, vfx, cb } = match;
  attacker.startGrab(target);
  target.attackM1(attacker, vfx, cb);
  run(match, 16);
  assert.equal(attacker.state, 'hitstun');
  assert.equal(attacker.grabPhase, null);
  assert.notEqual(target.state, 'captured');
});

test('blockstun forbids grab startup and prevents capture during the active window', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb } = match;
  attacker.parryCooldown = 1;
  attacker.setBlocking(true);
  attacker.receiveHit(target, 20, new Vector3(), false, vfx, cb);
  attacker.setBlocking(false);
  assert.equal(attacker.startGrab(target), false);
  run(match, 11);
  assert.equal(attacker.startGrab(target), true);
  run(match, 13);
  target.parryCooldown = 1;
  target.setBlocking(true);
  target.receiveHit(attacker, 20, new Vector3(), false, vfx, cb);
  run(match, 12);
  assert.equal(attacker.grabPhase, 'recover');
  assert.equal(target.state, 'block');
});

test('grab near a reduced arena rim stays inside and an assist hit releases the pair', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.arenaRadius = target.arenaRadius = 21;
  attacker.position.set(19, 0, 0);
  target.position.set(19, 0, 1.9);
  attacker.startGrab(target);
  run(match, 15);
  assert.equal(target.state, 'captured');
  for (let i = 0; i < 30; i++) {
    match.step();
    assert.ok(Math.hypot(attacker.position.x, attacker.position.z) <= 19.80001);
    assert.ok(Math.hypot(target.position.x, target.position.z) <= 19.80001);
  }
  const assist = new Fighter(1, FIGHTER_CONFIGS.simon, new Scene(), new Vector3());
  target.receiveHit(assist, 32, new Vector3(), false, vfx, cb);
  assert.equal(target.state, 'hitstun');
  assert.equal(attacker.grabPhase, 'recover');
  run(match, 50);
  assert.equal(attacker.canAct(), true);
  assert.deepEqual(contacts.map(({ damage }) => damage), [32]);
});

test('simultaneous grab attempts both recover without capturing', () => {
  const { attacker, vfx, cb, contacts } = makeMatch();
  const mirror = new Fighter(1, FIGHTER_CONFIGS.itadori, new Scene(), new Vector3(0, 0, 2));
  assert.equal(attacker.startGrab(mirror), true);
  assert.equal(mirror.startGrab(attacker), true);
  for (let i = 0; i < 18; i++) {
    attacker.update(tick, vfx, cb, mirror);
    mirror.update(tick, vfx, cb, attacker);
  }
  assert.equal(attacker.grabPhase, 'recover');
  assert.equal(mirror.grabPhase, 'recover');
  assert.equal(contacts.length, 0);
});

test('authoritative snapshots identify the same grab for both roles and then clear it', () => {
  const match = makeMatch();
  const { attacker, target } = match;
  const game = Object.create(BattleGame.prototype);
  attacker.startGrab(target);
  run(match, 26);
  const initiator = game.captureSnapshot(attacker);
  const captured = game.captureSnapshot(target);
  assert.equal(initiator.state, 'grab');
  assert.equal(captured.state, 'captured');
  assert.deepEqual(captured.grab, initiator.grab);
  run(match, 34);
  const released = game.captureSnapshot(target);
  assert.equal(released.state, 'knockdown');
  assert.equal(released.grab, undefined);
});

test('offensive dash hits once and spends a buffered M1 on the first step', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.z = 4;
  attacker.dash(new Vector3(0, 0, 1), target, vfx, cb);
  assert.equal(attacker.invulnTimer, 0);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.state, 'dash');
  run(match, 23);
  assert.equal(attacker.comboStep, 1);
  assert.deepEqual(contacts.map(({ damage }) => damage), [22, 52]);
});

test('ground slam and neutral finishers allow guard or skill before a dash can restart M1', () => {
  for (const route of ['down', 'neutral']) {
    for (const defense of ['guard', 'skill']) {
      const match = makeMatch(undefined, route, true, 'gojo');
      const { attacker, target, vfx, cb } = match;
      attacker.position.z = attacker.arenaRadius - 3.6;
      target.position.z = attacker.arenaRadius - 1.6;
      attacker.attackM1(target, vfx, cb);
      for (let i = 0; i < 240 && !target.finisherWakeupGrace; i++) {
        match.step();
        if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb, route);
      }
      assert.ok(target.finisherWakeupGrace > 0);
      if (defense === 'guard') target.setBlocking(true, false);
      let dashed = false;
      let defended = false;
      for (let i = 0; i < 140 && !(dashed && defended); i++) {
        if (!dashed && attacker.canAct()) {
          attacker.dash(new Vector3(), target, vfx, cb);
          dashed = attacker.state === 'dash';
        }
        if (dashed) attacker.attackM1(target, vfx, cb);
        match.step();
        if (defense === 'guard') defended = target.isBlocking;
        else if (!defended && target.canAct()) defended = target.useSkill(0, attacker, vfx, cb);
        assert.equal(attacker.dashHitConfirmed, false, route);
      }
      assert.ok(dashed && defended, [route, defense, dashed, defended, target.state, attacker.state].join(' '));
      run(match, 8);
      assert.equal(target.finisherWakeupGrace, 0);
    }
  }
});

test('blocked, parried, missed and defensive dashes do not confirm M1', () => {
  for (const outcome of ['block', 'parry', 'miss', 'retreat', 'side']) {
    const match = makeMatch(undefined, 'neutral', true);
    const { attacker, target, vfx, cb, contacts } = match;
    if (outcome === 'miss') target.position.z = 15;
    if (outcome === 'block') target.parryCooldown = 0.65;
    if (outcome === 'block' || outcome === 'parry') target.setBlocking(true);
    const direction = outcome === 'retreat' ? new Vector3(0, 0, -1)
      : outcome === 'side' ? new Vector3(1, 0, 0) : new Vector3();
    attacker.dash(direction, target, vfx, cb, outcome === 'side' ? 1 : 0);
    attacker.attackM1(target, vfx, cb);
    run(match, 13);
    assert.equal(attacker.comboStep, 0, outcome);
    assert.equal(attacker.canComboCancel('m1'), false, outcome);
    if (outcome === 'block' || outcome === 'parry') {
      assert.equal(attacker.state, 'hitstun', outcome);
      assert.equal(contacts.length, 1);
      assert.equal(contacts[0].blocked, true);
      assert.equal(contacts[0].parried, outcome === 'parry');
    } else {
      assert.equal(contacts.length, 0, outcome);
    }
  }
});

test('forward dash adjusts its course in the air and stops short of a moving opponent', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.position.set(0, 4.8, 0);
  target.position.set(0, 6.1, 4.4);
  attacker.onGround = target.onGround = false;
  attacker.state = 'jump';
  target.state = 'hitstun';
  target.stateTimer = 0.8;
  attacker.dash(new Vector3(1, 0, 0), target, vfx, cb, 0, true, true);
  run(match, 3);
  target.position.x = 1.3;
  run(match, 10);
  assert.ok(attacker.position.x > 0.4);
  const gap = target.position.clone().sub(attacker.position);
  assert.ok(gap.z > 0 && gap.length() < 2.3, JSON.stringify(gap.toArray()));
  assert.equal(contacts.length, 0);
});

test('wake-up roll is free, travels out of pressure and can be used once per knockdown', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb } = match;
  attacker.state = 'hitstun';
  attacker.stateTimer = 0.55;
  attacker.stormGauge = 0;
  attacker.dash(new Vector3(-1, 0, 0), target, vfx, cb);
  assert.equal(attacker.state, 'hitstun');
  assert.equal(attacker.stormGauge, 0);
  attacker.state = 'knockdown';
  attacker.onGround = false;
  attacker.dash(new Vector3(-1, 0, 0), target, vfx, cb);
  assert.equal(attacker.state, 'knockdown');
  attacker.onGround = true;
  attacker.dash(new Vector3(), target, vfx, cb);
  assert.equal(attacker.state, 'knockdown');
  attacker.dash(new Vector3(0, 0, 1), target, vfx, cb);
  assert.equal(attacker.state, 'knockdown');
  attacker.dash(new Vector3(-1, 0, 0), target, vfx, cb);
  assert.equal(attacker.state, 'roll');
  assert.equal(attacker.stormGauge, 0);
  run(match, 6);
  const elapsed = attacker.rollElapsed;
  attacker.dash(new Vector3(1, 0, 0), target, vfx, cb);
  assert.equal(attacker.rollElapsed, elapsed);
  run(match, 9);
  assert.ok(attacker.position.x < -4.5);
  attacker.receiveHit(target, 20, new Vector3(), true, vfx, cb);
  assert.equal(attacker.state, 'knockdown');
  const stormAfterHit = attacker.stormGauge;
  attacker.dash(new Vector3(-1, 0, 0), target, vfx, cb);
  assert.equal(attacker.state, 'roll');
  assert.equal(attacker.stormGauge, stormAfterHit);
});

test('an ordinary forward dash is free and does not steer into a defender’s sideways wake-up roll', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.stormGauge = 0;
  target.position.z = 4.6;
  target.state = 'knockdown';
  target.stateTimer = 0.6;
  attacker.dash(new Vector3(), target, vfx, cb);
  run(match, 2);
  target.dash(new Vector3(1, 0, 0), attacker, vfx, cb);
  assert.equal(target.state, 'roll');
  run(match, 12);
  assert.ok(target.position.x > 3);
  assert.ok(Math.abs(attacker.position.x) < 0.1);
  assert.equal(attacker.stormGauge, 0);
  assert.equal(contacts.length, 0);
});

test('back roll stays inside the arena, blocks early projectiles and can be hit late', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.position.set(0, 0, 12);
  target.position.set(0, 0, 18);
  target.arenaRadius = 21;
  target.state = 'knockdown';
  target.stateTimer = 0.6;
  const advance = projectileTick(match);
  const shoot = () => vfx.spawnProjectile({
    ownerId: 0, position: target.position.clone().setY(1.2), velocity: new Vector3(),
    radius: 0.6, damage: 31, knockback: 4, maxAge: tick, color: 0xffffff, kind: 'orb',
  });
  target.dash(new Vector3(0, 0, 1), attacker, vfx, cb);
  shoot();
  advance();
  assert.equal(contacts.length, 0);
  run(match, 12);
  assert.ok(target.position.z <= 19.8 + 1e-8 && target.position.z > 19);
  shoot();
  advance();
  assert.equal(contacts.at(-1).damage, 31);
  assert.equal(target.state, 'hitstun');
});

test('AI can take the same free wake-up option and expose roll phase in a Host snapshot', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb } = match;
  target.state = 'knockdown';
  target.stateTimer = 0.2;
  target.stormGauge = 0;
  new FighterAI('normal').update(tick, target, attacker, vfx, cb);
  assert.equal(target.state, 'roll');
  run(match, 2);
  const game = Object.create(BattleGame.prototype);
  const snapshot = game.captureSnapshot(target);
  assert.equal(snapshot.state, 'roll');
  assert.ok(snapshot.rollElapsed > 0);
  assert.equal(snapshot.stormGauge, 0);
});

test('grounded Dash Cancel spends Storm and opens a new M1 without a dash impact', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb);
  for (let i = 0; i < 60 && !attacker.canComboCancel('dash'); i++) {
    match.step();
    if (attacker.comboStep === 1 && attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb);
  }
  assert.equal(attacker.comboStep, 2);
  assert.equal(contacts.length, 3);
  attacker.stormGauge = 9;
  attacker.dash(new Vector3(), target, vfx, cb);
  assert.equal(attacker.state, 'attack');
  attacker.stormGauge = 30;
  attacker.dash(new Vector3(), target, vfx, cb);
  assert.equal(attacker.stormGauge, 20);
  attacker.attackM1(target, vfx, cb);
  run(match, 15);
  assert.equal(attacker.comboStep, 1);
  assert.deepEqual(contacts.map(({ damage }) => damage), [52, 23, 29, 52]);
});

test('summoned support performs its signature move in a regular match and in the Academy', () => {
  for (const academy of [false, true]) {
    const { attacker, target, vfx, cb, contacts } = makeMatch();
    const assist = new Fighter(0, FIGHTER_CONFIGS.simon, new Scene(), new Vector3());
    const game = Object.assign(Object.create(BattleGame.prototype), {
      p1: attacker, p2: target, vfx, combatCallbacks: cb, showToast: noOp,
      assistFighters: [assist, null], assistRecharge: [0, 0],
      assistActiveTimers: [0, 0], assistCharges: [2, 2], roundTransitionTimer: 0, academyDumbbells: [null, null],
      activeTowerRules: academy ? { towerId: ACADEMY_TOWER_ID } : undefined,
    });
    assert.equal(game.summonAssist(0), true);
    assert.equal(assist.state, 'jump');
    assert.ok(assist.position.distanceTo(attacker.position) < 2.1);
    assert.equal(attacker.activeSkillId === 'academy_lift', academy);
    for (let frame = 0; frame < 25; frame++) game.updateAssists(tick);
    assert.equal(contacts.length, 0);
    for (let frame = 0; frame < 40; frame++) game.updateAssists(tick);
    assert.equal(assist.activeSkillId, 'drill_barrage');
    assert.deepEqual(contacts.map(({ damage }) => damage), [33, 25]);
  }
});

test('legacy routes accept four commands and resolve four hits', () => {
  for (const route of ['neutral', 'up', 'down']) {
    const match = makeMatch(undefined, route);
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.attackM1(target, vfx, cb, route);
    let commands = 1;
    for (let i = 0; i < 110 && contacts.length < 4; i++) {
      match.step();
      if (commands < 4 && attacker.canComboCancel('m1')) {
        attacker.attackM1(target, vfx, cb, 'neutral');
        commands++;
      }
    }
    assert.equal(attacker.comboRoute, route);
    assert.equal(commands, 4);
    assert.equal(contacts.length, 4);
  }
});

test('Gojo shares a three-step opening and selects three distinct finishers on the fourth input', () => {
  for (const route of ['neutral', 'up', 'down']) {
    const match = makeMatch(undefined, route, true, 'gojo');
    const { attacker, target, vfx, cb, contacts } = match;
    const events = [];
    attacker.attackM1(target, vfx, cb, 'down');
    for (let i = 0; i < 200 && contacts.length < 7; i++) {
      const strike = attacker.currentAttackStep?.hits?.[0]?.id;
      if (strike && events.at(-1) !== strike) events.push(strike);
      match.step();
      if (attacker.canComboCancel('m1')) {
        attacker.attackM1(target, vfx, cb, attacker.comboStep === 3 ? route : 'up');
      }
    }
    const finishers = { neutral: 'repellingPalm', up: 'risingKick', down: 'sweepingHeel' };
    assert.deepEqual(events, ['leadPalm', 'checkingKick', 'pivotElbow', finishers[route]]);
    assert.deepEqual(contacts.map(({ damage }) => damage), [50, 23, 27, 18, 9, 15, 54]);
    assert.equal(attacker.comboRoute, route);
    assert.ok(target.stateTimer > 0.76);
    if (route === 'up') assert.ok(target.velocity.y > 18);
    if (route === 'down') {
      assert.equal(target.velocity.y, 0);
      assert.equal(target.onGround, true);
      assert.equal(target.state, 'knockdown');
    }
    if (route === 'neutral') assert.ok(Math.hypot(target.velocity.x, target.velocity.z) > 20);
  }
});

test('Gojo moves his world position during each M1 even at body-contact distance', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gojo');
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.z = 1.35;
  const displacements = [];
  let stepStart = attacker.position.clone();
  attacker.attackM1(target, vfx, cb);
  for (let frame = 0; frame < 200 && displacements.length < 4; frame++) {
    match.step();
    if (attacker.attackConnected && attacker.comboStep > displacements.length) {
      displacements.push(attacker.position.distanceTo(stepStart));
    }
    if (attacker.canComboCancel('m1')) {
      stepStart = attacker.position.clone();
      attacker.attackM1(target, vfx, cb);
    }
  }
  assert.equal(displacements.length, 4);
  assert.ok(displacements.every((distance) => distance >= 0.4), JSON.stringify(displacements));
});

test('Gojo and Gyro retain a confirmed string until the seventh impact on foot and in the saddle', () => {
  for (const [fighterId, mounted, stock] of [['gojo', false, 0], ['gyro', false, 0], ['gyro', true, 2]]) {
    const match = makeMatch(undefined, 'neutral', true, fighterId);
    const { attacker, target, contacts, cb, vfx } = match;
    attacker.gyro?.applySnapshot({ stock, mounted, balls: [] });
    attacker.attackM1(target, vfx, cb);
    const stages = [];
    for (let frame = 0; frame < 200 && stages.length < 7; frame++) {
      match.step();
      if (contacts.length > stages.length) stages.push(attacker.comboStep);
      if (stages.length > 0) assert.equal(target.canAct(), false, `${fighterId}, frame ${frame}`);
      if (attacker.comboStep === 3) assert.equal(attacker.canComboCancel('skill'), false);
      if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb);
    }
    assert.deepEqual(stages, fighterId === 'gojo' ? [1, 2, 2, 3, 3, 3, 4] : [1, 1, 2, 3, 3, 3, 4]);
  }
});

test('five neutral strings keep their impacts and cadence across render rates', t => {
  for (const fighterId of ['gojo', 'simon', 'whitebeard', 'itadori', 'gyro']) {
    let baseline;
    for (const fps of [30, 60, 120]) {
      const match = makeMatch(undefined, 'neutral', true, fighterId);
      const { attacker, target, contacts, vfx, cb } = match;
      attacker.gyro?.applySnapshot({ stock: 0, mounted: false, balls: [] });
      let freeze = 0;
      let accumulator = 0;
      let frames = 0;
      cb.onHitstop = seconds => { freeze = Math.max(freeze, seconds); };
      attacker.attackM1(target, vfx, cb);
      while (frames++ < 6 * fps && attacker.state === 'attack') {
        accumulator += 1 / fps;
        while (accumulator > 0) {
          const paused = Math.min(accumulator, freeze);
          accumulator -= paused;
          freeze -= paused;
          if (accumulator + 1e-8 < tick) break;
          accumulator = Math.max(0, accumulator - tick);
          match.step();
          if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb);
        }
      }
      const duration = (frames - 1) / fps;
      assert.equal(contacts.length, { gojo: 7, simon: 8, whitebeard: 7, itadori: 6, gyro: 7 }[fighterId]);
      assert.ok(duration < 6);
      if (baseline !== undefined) assert.ok(Math.abs(duration - baseline) < 0.05, fighterId);
      baseline = duration;
    }
    t.diagnostic(`${fighterId} ${baseline.toFixed(2)} s`);
  }
});

test('a full guard survives every ground string and a depleted guard can still break', () => {
  for (const id of ['gojo', 'simon', 'whitebeard', 'itadori', 'gyro']) {
    for (const route of ['neutral', 'up', 'down']) {
      const match = makeMatch(undefined, route, true, id);
      const { attacker, target, vfx, cb, contacts } = match;
      target.setBlocking(true, false);
      attacker.attackM1(target, vfx, cb);
      for (let frame = 0; frame < 300 && attacker.state === 'attack'; frame++) {
        match.step();
        if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb, route);
      }
      assert.ok(target.guard > 0 && target.guard < target.maxGuard, id + route);
      assert.ok(target.isBlocking && contacts.every(hit => hit.blocked) && target.counterWindowTimer > 0, id + route);
    }
  }
  const match = makeMatch(undefined, 'neutral', true, 'whitebeard');
  match.target.guard = 10;
  match.target.setBlocking(true, false);
  match.attacker.attackM1(match.target, match.vfx, match.cb);
  for (let i = 0; i < 40 && match.target.isBlocking; i++) match.step();
  assert.equal(match.target.state, 'hitstun');
});

test('ordinary guard lets Gojo complete seven blocked contacts and punish the finisher', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gojo', 'itadori');
  const { attacker, target, vfx, cb, contacts } = match;
  target.setBlocking(true, false);
  attacker.attackM1(target, vfx, cb);
  for (let frame = 0; frame < 200 && contacts.length < 7; frame++) {
    match.step();
    assert.equal(attacker.canComboCancel('skill'), false);
    if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb);
  }
  assert.equal(contacts.length, 7);
  assert.ok(contacts.every(hit => hit.blocked && !hit.parried));
  assert.equal(contacts[0]?.blocked, true);
  assert.equal(attacker.canAct(), false);
  while (target.inBlockstun) match.step();
  assert.equal(attacker.canAct(), false);
  target.setBlocking(false);
  target.attackM1(attacker, vfx, cb);
  assert.equal(target.state, 'attack');
  assert.ok(target.attackStartup < attacker.stateTimer);
  for (let frame = 0; frame < 10 && contacts.length < 8; frame++) match.step();
  assert.equal(contacts[7]?.blocked, false);
  assert.equal(attacker.state, 'hitstun');
});

test('Gojo exposes all eight casts to interruption after a 200 ms reaction and Teleport can be guarded on reaction', () => {
  for (const awakened of [false, true]) {
    for (const slot of [0, 1, 2, 3]) {
      const match = makeMatch(undefined, 'neutral', true, 'gojo');
      const { attacker, target, vfx, cb, contacts } = match;
      attacker.awakened = awakened;
      attacker.awakeningTimer = awakened ? 10 : 0;
      assert.ok(attacker.useSkill(slot, target, vfx, cb));
      run(match, 12);
      assert.ok(attacker.pendingSkillCast);
      assert.equal(vfx.projectiles.length, 0);
      assert.equal(contacts.length, 0);
      if (slot === 2) {
        target.setBlocking(true, false);
        run(match, 20);
        assert.ok(contacts[0]?.blocked);
      } else {
        target.attackM1(attacker, vfx, cb);
        run(match, 60);
        assert.equal(attacker.pendingSkillCast, null);
        assert.equal(vfx.projectiles.length, 0);
        assert.equal(target.hp, target.maxHp);
        assert.ok(attacker.hp < attacker.maxHp);
      }
    }
  }
});

test('Gojo’s four skills start with distinct pose and world motion before the effect', () => {
  const poses = new Set();
  for (const slot of [0, 1, 2, 3]) {
    const match = makeMatch(undefined, 'neutral', true, 'gojo', 'itadori');
    const { attacker, target, vfx, cb, contacts } = match;
    target.position.z = 8;
    const origin = attacker.position.clone();
    assert.equal(attacker.useSkill(slot, target, vfx, cb), true);
    run(match, Math.floor(attacker.skillStartup / tick) - 1);
    assert.ok(attacker.position.distanceTo(origin) > 0.1);
    assert.equal(contacts.length, 0);
    assert.equal(vfx.projectiles.length, 0);
    poses.add(attacker.rig.rightArm.rotation.x.toFixed(2));
    if (slot === 2) {
      run(match, 3);
      assert.equal(contacts.length, 1);
      assert.ok(target.stateTimer > 0.38 && target.stateTimer <= 0.44);
    }
  }
  assert.equal(poses.size, 4);
});

test('Itadori pilot resolves six hits from four commands', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb);
  const hitsPerStep = [];
  const contactTicks = [];
  let previousContacts = 0;
  for (let i = 0; i < 110 && contacts.length < 6; i++) {
    match.step();
    if (contacts.length > contactTicks.length) contactTicks.push(i);
    if (contacts.length > 0) assert.equal(target.canAct(), false);
    if (attacker.canComboCancel('m1')) {
      hitsPerStep.push(contacts.length - previousContacts);
      previousContacts = contacts.length;
      attacker.attackM1(target, vfx, cb);
    }
  }
  hitsPerStep.push(contacts.length - previousContacts);
  assert.deepEqual(hitsPerStep, [1, 2, 1, 2]);
  assert.equal(contactTicks[5] - contactTicks[4], 16);
  assert.equal(attacker.comboStep, 4);
  assert.ok(target.invulnTimer <= 0);
  assert.deepEqual(contacts.map(({ damage }) => damage), [52, 23, 29, 52, 42, 30]);
});

test('Itadori can land the hook while the knee misses a displaced target', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb);
  run(match, 15);
  attacker.attackM1(target, vfx, cb);
  for (let i = 0; i < 15 && contacts.length < 2; i++) match.step();
  assert.deepEqual(contacts.map(({ damage }) => damage), [52, 23]);
  target.position.z = 10;
  run(match, 16);
  assert.equal(contacts.length, 2);
  assert.ok(attacker.canComboCancel('m1'));
});

test('Itadori Cima has five impacts and launches on its fourth command', () => {
  const match = makeMatch(undefined, 'up', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb, 'up');
  for (let i = 0; i < 100 && contacts.length < 5; i++) {
    match.step();
    if (contacts.length > 0) assert.equal(target.canAct(), false);
    if (attacker.canComboCancel('m1')) {
      assert.equal(attacker.comboRoute, 'neutral');
      attacker.attackM1(target, vfx, cb, attacker.comboStep === 3 ? 'up' : 'down');
    }
  }
  assert.equal(attacker.comboRoute, 'up');
  assert.equal(attacker.comboStep, 4);
  assert.deepEqual(contacts.map(({ damage }) => damage), [52, 23, 29, 52, 77]);
  assert.ok(target.velocity.y > 18);
  assert.equal(target.onGround, false);
  assert.equal(target.groundBouncePending, false);
});

test('Itadori can chase the launcher with a two-impact aerial string that ends downward', () => {
  const match = makeMatch(undefined, 'up', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb);
  for (let i = 0; i < 110; i++) {
    match.step();
    if (attacker.comboStep < 4 && attacker.canComboCancel('m1')) {
      attacker.attackM1(target, vfx, cb, attacker.comboStep === 3 ? 'up' : 'neutral');
    }
    if (attacker.comboStep === 4 && attacker.canComboCancel('dash')) break;
  }
  assert.equal(contacts.length, 5);
  assert.ok(attacker.canComboCancel('dash'));
  const stormBeforeChase = attacker.stormGauge;
  attacker.dash(new Vector3(), target, vfx, cb);
  assert.equal(attacker.stormGauge, stormBeforeChase - 10);
  for (let i = 0; i < 18 && !attacker.canAct(); i++) match.step();
  assert.ok(!attacker.onGround && !target.onGround);

  attacker.attackM1(target, vfx, cb, 'neutral');
  assert.equal(attacker.comboAerial, true);
  assert.equal(attacker.comboLength, 2);
  const samples = [];
  for (let i = 0; i < 25 && contacts.length < 7; i++) {
    match.step();
    if (i % 4 === 0) samples.push([i, ...attacker.position.toArray(), ...target.position.toArray(), target.state]);
    if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb, 'up');
  }
  assert.equal(contacts.length, 7, JSON.stringify(samples));
  assert.equal(attacker.comboStep, 2);
  assert.equal(attacker.comboRoute, 'down');
  assert.ok(target.velocity.y < -25);
  assert.equal(target.invulnTimer, 0);
  assert.equal(target.groundBouncePending, false);
  assert.equal(attacker.canComboCancel('m1'), false);
});

test('a buffered fourth command selects the falling Kokusen and leaves the target knocked down', () => {
  const match = makeMatch(undefined, 'down', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb, 'up');
  let buffered = false;
  let peak = 0;
  for (let i = 0; i < 100 && contacts.length < 5; i++) {
    match.step();
    peak = Math.max(peak, attacker.position.y);
    if (attacker.comboStep < 3 && attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb, 'up');
    if (attacker.comboStep === 3 && !buffered) {
      assert.equal(attacker.canComboCancel('m1'), false);
      attacker.attackM1(target, vfx, cb, 'down');
      buffered = true;
    }
  }
  assert.equal(attacker.comboRoute, 'down');
  assert.equal(attacker.comboStep, 4);
  assert.deepEqual(contacts.map(({ damage }) => damage), [52, 23, 29, 52, 77]);
  assert.ok(peak > 0.8);
  assert.equal(attacker.position.y, 0);
  assert.equal(target.velocity.y, 0);
  assert.equal(target.onGround, true);
  assert.equal(target.state, 'knockdown');
  assert.equal(target.groundBouncePending, false);
});

test('repeating M1 cannot restart Itadori during the same stun, but Dash releases the lock', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb);
  for (let i = 0; i < 110 && !attacker.canAct(); i++) {
    match.step();
    if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb);
  }
  assert.equal(contacts.length, 6);
  assert.ok(attacker.canAct());
  assert.equal(target.canAct(), false);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.comboStep, 4);
  const stormBeforeDash = attacker.stormGauge;
  attacker.dash(new Vector3(), target, vfx, cb);
  assert.equal(attacker.stormGauge, stormBeforeDash - 10);
  run(match, 14);
  assert.equal(target.canAct(), false);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.comboStep, 1);
});

test('M1 stays locked after either directional finisher until the opponent regains control', () => {
  for (const route of ['up', 'down']) {
    const match = makeMatch(undefined, route, true);
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.attackM1(target, vfx, cb);
    for (let i = 0; i < 110 && !attacker.canAct(); i++) {
      match.step();
      if (attacker.canComboCancel('m1')) {
        attacker.attackM1(target, vfx, cb, attacker.comboStep === 3 ? route : 'neutral');
      }
    }
    assert.equal(contacts.length, 5);
    assert.equal(attacker.comboRoute, route);
    assert.equal(target.canAct(), false);
    for (let i = 0; i < 90 && !target.canAct(); i++) {
      attacker.attackM1(target, vfx, cb);
      assert.equal(attacker.comboStep, 4);
      match.step();
    }
    assert.ok(target.canAct());
    attacker.attackM1(target, vfx, cb);
    assert.equal(attacker.comboStep, 1);
  }
});

test('a two-hit step spends the same damage and Storm as the legacy step', () => {
  const legacy = makeMatch();
  const authored = makeMatch({ hits: strikes });
  for (const match of [legacy, authored]) {
    const { attacker, target, vfx, cb } = match;
    attacker.attackM1(target, vfx, cb);
    run(match);
  }
  assert.equal(legacy.contacts.length, 1);
  assert.equal(authored.contacts.length, 2);
  assert.equal(authored.target.hp, legacy.target.hp);
  assert.ok(Math.abs(authored.attacker.stormGauge - legacy.attacker.stormGauge) < 1e-9);
  assert.ok(Math.abs(authored.target.stormGauge - legacy.target.stormGauge) < 1e-9);
  assert.ok(Math.abs(authored.target.stateTimer - legacy.target.stateTimer) < 1e-9);
});

test('an active window can catch entry once, while a later event can miss', () => {
  const match = makeMatch({ hits: strikes });
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.z = 9;
  attacker.attackM1(target, vfx, cb);
  run(match, 7);
  assert.equal(contacts.length, 0);
  target.position.z = 2;
  run(match, 3);
  assert.equal(contacts.length, 1);
  target.position.z = 9;
  run(match);
  assert.equal(contacts.length, 1);
  assert.equal(attacker.attackConnected, true);
});

test('parry, block and invulnerability are resolved per contact', () => {
  for (const defense of ['parry', 'block', 'invulnerability']) {
    const match = makeMatch({ hits: strikes });
    const { attacker, target, vfx, cb, contacts } = match;
    if (defense === 'invulnerability') {
      target.invulnTimer = 1;
    } else {
      if (defense === 'block') target.parryCooldown = 1;
      target.setBlocking(true);
    }
    attacker.attackM1(target, vfx, cb);
    run(match);
    assert.equal(contacts.length, defense === 'invulnerability' ? 0 : defense === 'block' ? 2 : 1);
    if (defense !== 'invulnerability') {
      assert.equal(contacts[0].blocked, true);
      assert.equal(contacts[0].parried, defense === 'parry');
    }
    assert.equal(attacker.attackConnected, false);
  }
});

test('AI waits for a cancel window anchored to the second hit', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const match = makeMatch({
      hits: strikes,
      cancelWindow: { afterEvent: 'kick', afterStartup: 0, duration: 0.06, toM1: true, requiresHit: true },
    });
    const { attacker, target, vfx, cb, contacts } = match;
    const ai = new FighterAI(difficulty);
    attacker.attackM1(target, vfx, cb);
    for (let i = 0; i < 25 && attacker.comboStep === 1; i++) {
      ai.update(tick, attacker, target, vfx, cb);
      match.step();
    }
    assert.equal(contacts.length, 2);
    assert.equal(attacker.comboStep, 2);
  }
});

test('a buffered command is spent on one step after the anchored event', () => {
  const match = makeMatch({
    hits: strikes,
    cancelWindow: { afterEvent: 'kick', afterStartup: 0, duration: 0.06, toM1: true, requiresHit: true },
  });
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb);
  run(match, 8);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.comboStep, 1);
  run(match);
  assert.equal(attacker.comboStep, 2);
  assert.equal(contacts.length, 3);
});

test('Itadori turns gradually on a confirmed continuation without exceeding the stage heading budget', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb } = match;
  attacker.attackM1(target, vfx, cb);
  target.position.x = 0.45;
  while (!attacker.canComboCancel('m1') && attacker.attackElapsed < 0.35) {
    match.step();
    assert.equal(attacker.yaw, 0);
  }
  assert.ok(attacker.attackConnected);
  target.position.set(1.5, 0, attacker.position.z + 2);
  target.velocity.set(0, 0, 0);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.yaw, 0);
  match.step();
  assert.ok(attacker.yaw > 0 && attacker.yaw <= Math.PI / 90 + 1e-8);
  run(match, 9);
  assert.ok(Math.abs(attacker.yaw - Math.PI / 10) < 1e-8);
});

test('Rajada takes another real step from the cross into the final kick', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.z = 4.2;
  assert.equal(attacker.useSkill(2, target, vfx, cb), true);
  for (let frame = 0; frame < 30 && contacts.length < 2; frame++) match.step();
  assert.equal(contacts.length, 2);
  const cross = attacker.position.clone();
  for (let frame = 0; frame < 20 && contacts.length < 3; frame++) match.step();
  assert.equal(contacts.length, 3);
  assert.ok(attacker.position.distanceTo(cross) > 0.5);
  assert.ok(Math.abs(attacker.rig.body.rotation.x) < 0.22);
});

test('Divergent echo sends one directional effect only after its second confirmed contact', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  const echoes = [];
  vfx.onFxSpawn = event => { if (event.fx === 'divergent_echo') echoes.push(event); };
  assert.equal(attacker.useSkill(0, target, vfx, cb), true);
  for (let frame = 0; frame < 30 && contacts.length === 0; frame++) match.step();
  assert.equal(contacts.length, 1);
  assert.equal(echoes.length, 0);
  for (let frame = 0; frame < 22 && contacts.length < 2; frame++) match.step();
  assert.equal(contacts.length, 2);
  assert.equal(echoes.length, 1);
  assert.equal(echoes[0].yaw, attacker.yaw);
});

test('knee, buffered Rajada and a paid Dash Cancel reach ten hits without automatic recovery', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  const lab = new CombatLab();
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1: attacker, p2: target, vfx, combatLab: lab, dummyMode: 'block_after_hit',
  });
  attacker.stormGauge = 40;
  attacker.attackM1(target, vfx, cb);
  run(match, 15);
  assert.equal(attacker.canComboCancel('m1'), true);
  lab.observeContact(false);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.useSkill(2, target, vfx, cb), true);
  assert.equal(attacker.useSkill(2, target, vfx, cb), false);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.skillCooldowns[2], 0);

  let queuedFollowup = false;
  for (let frame = 0; frame < 100 && contacts.length < 10; frame++) {
    game.updateTrainingMode(tick, cb);
    match.step();
    assert.equal(target.canAct(), false);
    if (attacker.state === 'skill' && !queuedFollowup) {
      assert.equal(attacker.canComboCancel('m1'), false);
      attacker.attackM1(target, vfx, cb);
      queuedFollowup = true;
    }
    if (queuedFollowup && attacker.state === 'attack' && attacker.canComboCancel('m1') && contacts.length < 10) {
      assert.equal(target.invulnTimer, 0);
      if (contacts.length === 9) {
        assert.equal(attacker.canComboCancel('dash'), true);
        const stormBeforeDash = attacker.stormGauge;
        attacker.dash(new Vector3(), target, vfx, cb);
        assert.equal(attacker.stormGauge, stormBeforeDash - 10);
      }
      attacker.attackM1(target, vfx, cb);
    }
  }
  assert.equal(attacker.skillCooldowns[2] > 0, true);
  assert.equal(contacts.length, 10);
  assert.equal(attacker.comboStep, 1);
  assert.equal(target.invulnTimer, 0);
  assert.equal(target.hitsTakenInCombo, 10);
  assert.ok(contacts.every(contact => !contact.blocked && !contact.parried));
});

test('calling Gyro during the M1 string covers recovery after Itadori’s third command', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  const lab = new CombatLab();
  const assist = new Fighter(0, FIGHTER_CONFIGS.gyro, new Scene(), new Vector3(), 'default', undefined, attacker);
  const advanceProjectiles = projectileTick(match);
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1: attacker, p2: target, vfx, combatCallbacks: cb, showToast: noOp, combatLab: lab, dummyMode: 'block_after_hit',
    assistFighters: [assist, null], assistActiveTimers: [0, 0], assistCharges: [2, 2], roundTransitionTimer: 0,
  });
  attacker.attackM1(target, vfx, cb);
  let called = false;
  for (let frame = 0; frame < 85 && contacts.length < 5; frame++) {
    game.updateTrainingMode(tick, cb);
    match.step();
    game.updateAssists(tick);
    advanceProjectiles();
    if (contacts.length === 1) lab.observeContact(false);
    if (contacts.length > 0) assert.equal(target.canAct(), false);
    if (!called && contacts.length === 1) {
      assert.equal(attacker.comboStep, 1);
      assert.equal(game.summonAssist(0), true);
      assert.equal(attacker.state, 'attack');
      called = true;
    }
    if (attacker.comboStep < 3 && attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb);
  }
  assert.equal(game.assistCharges[0], 1);
  assert.equal(contacts.length, 5);
  assert.deepEqual(contacts.slice(0, 4).map(contact => contact.damage), [52, 23, 29, 52]);
  assert.ok(contacts.every(contact => !contact.blocked && !contact.parried));
  assert.equal(target.state, 'knockdown');
});

test('buffered skill expires without spending cooldown after a whiff or block', () => {
  for (const blocked of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true);
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.attackM1(target, vfx, cb);
    run(match, 15);
    attacker.attackM1(target, vfx, cb);
    assert.equal(attacker.useSkill(2, target, vfx, cb), true);
    if (blocked) {
      target.state = 'idle';
      target.setBlocking(true, false);
    } else {
      target.position.z = 12;
    }
    run(match, 44);
    assert.equal(attacker.skillCooldowns[2], 0);
    assert.equal(contacts.length, blocked ? 3 : 1);
    if (blocked) assert.equal(contacts[1].blocked, true);
  }
});

test('early Dash Cancel spends Storm only when the knee opens the window', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb);
  run(match, 15);
  attacker.attackM1(target, vfx, cb);
  attacker.stormGauge = 30;
  attacker.dash(new Vector3(), target, vfx, cb);
  assert.equal(attacker.stormGauge, 30);
  for (let frame = 0; frame < 25 && attacker.state === 'attack'; frame++) match.step();
  assert.equal(attacker.state, 'dash');
  assert.equal(contacts.length, 3);
  assert.ok(attacker.stormGauge >= 20 && attacker.stormGauge < 30);
});

test('Ultimate buffered in a skill waits for recovery and spends Storm once', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb } = match;
  attacker.stormGauge = 65;
  assert.equal(attacker.useSkill(1, target, vfx, cb), true);
  assert.equal(attacker.activateUltimate(target, vfx, cb), true);
  assert.equal(attacker.stormGauge, 65);
  for (let frame = 0; frame < 20 && attacker.state === 'skill'; frame++) match.step();
  assert.equal(attacker.state, 'ultimate');
  assert.ok(attacker.stormGauge >= 15 && attacker.stormGauge < 25);
});

test('authored attack motion reaches contact but stops at the opponent body', () => {
  const match = makeMatch({ hits: strikes, motion: [{ at: 0.7, forward: 12, side: 0 }] });
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.z = 5.5;
  attacker.attackM1(target, vfx, cb);
  run(match);
  assert.equal(contacts.length, 2);
  assert.ok(target.position.z - attacker.position.z > 1);
});

test('the twentieth confirmed impact triggers combo recovery', () => {
  const hits = Array.from({ length: 21 }, (_, i) => ({ id: String(i), at: 0, weight: 1 }));
  const match = makeMatch({ hits });
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb);
  run(match);
  assert.equal(contacts.length, 20);
  assert.ok(target.invulnTimer > 0);
  assert.equal(target.state, 'knockdown');
});

test('continuous loss of control triggers protected recovery on the next hit after nine seconds', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb, contacts } = match;
  const hit = () => target.receiveHit(attacker, 24, new Vector3(), false, vfx, cb, false, { hitstun: 5 });
  assert.equal(hit(), 'hit');
  run(match, 269);
  assert.equal(hit(), 'hit');
  assert.equal(target.invulnTimer, 0);
  run(match, 270);
  assert.equal(hit(), 'hit');
  assert.equal(target.invulnTimer, 0);
  match.step();
  assert.equal(hit(), 'hit');
  assert.equal(contacts.length, 4);
  assert.equal(target.state, 'knockdown');
  assert.ok(target.invulnTimer > 0);
});

test('regaining control clears the combo clock before a hit in the same tick', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb } = match;
  assert.equal(target.receiveHit(attacker, 24, new Vector3(), false, vfx, cb, false, { hitstun: 9 }), 'hit');
  for (let frame = 0; frame < 545 && !target.canAct(); frame++) match.step();
  assert.ok(target.canAct());
  assert.equal(target.receiveHit(attacker, 24, new Vector3(), false, vfx, cb), 'hit');
  assert.equal(target.state, 'hitstun');
  assert.equal(target.invulnTimer, 0);
});

test('render cadence produces the same fixed-tick attack outcome', () => {
  const outcomes = [30, 60, 120].map((fps) => {
    const match = makeMatch({ hits: strikes });
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.attackM1(target, vfx, cb);
    let accumulator = 0;
    for (let i = 0; i < fps / 2; i++) {
      accumulator += 1 / fps;
      while (accumulator + 1e-8 >= tick) {
        accumulator = Math.max(0, accumulator - tick);
        match.step();
      }
    }
    return { contacts, hp: target.hp, storm: attacker.stormGauge, state: target.state };
  });
  assert.deepEqual(outcomes[0], outcomes[1]);
  assert.deepEqual(outcomes[1], outcomes[2]);
});

test('Itadori and Sukuna skills have distinct poses and collision-limited world motion', () => {
  const signatures = new Set();
  for (const awakened of [false, true]) {
    for (let slot = 0; slot < 4; slot++) {
      const match = makeMatch(undefined, 'neutral', true);
      const { attacker, target, vfx, cb } = match;
      attacker.awakened = awakened;
      attacker.awakeningTimer = awakened ? 8 : 0;
      attacker.useSkill(slot, target, vfx, cb);
      let travel = 0;
      const signature = [];
      while (attacker.state === 'skill') {
        const before = attacker.position.clone();
        match.step();
        travel += before.distanceTo(attacker.position);
        assert.ok(attacker.position.z < target.position.z, attacker.activeSkillId);
        if (attacker.skillElapsed < attacker.skillStartup) {
          const { body, leftArm, rightArm, rightLeg } = attacker.rig;
          signature.push([body.rotation.y, leftArm.rotation.x, rightArm.rotation.x, rightLeg.rotation.x]
            .map((angle) => angle.toFixed(2)).join(','));
        }
      }
      assert.ok(travel > 0.2, attacker.activeSkillId);
      signatures.add(signature.join('|'));
    }
  }
  assert.equal(signatures.size, 8);
});

test('Itadori melee skills and the first M1 whiff at range even when aimed at the target', () => {
  for (const action of [0, 1, 2, 3, 'm1']) {
    const match = makeMatch(undefined, 'neutral', true);
    const { attacker, target, vfx, cb, contacts } = match;
    target.position.z = 7;
    if (action === 'm1') attacker.attackM1(target, vfx, cb);
    else attacker.useSkill(action, target, vfx, cb);
    run(match, 56);
    assert.equal(contacts.length, 0, String(action));
  }
});

test('every Ultimate gives a free defender time to raise guard and retains startup on true confirms', () => {
  const loadouts = [...Object.keys(FIGHTER_CONFIGS).map(id => ({ id, mounted: false })), { id: 'gyro', mounted: true }];
  for (const { id, mounted } of loadouts) for (const awakened of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true, id);
    const { attacker, target, vfx, cb, contacts } = match;
    const label = `${id}/${awakened}/${mounted}`;
    if (mounted) attacker.gyro.applySnapshot({ stock: 2, mounted, balls: [] });
    attacker.awakened = awakened;
    attacker.awakeningTimer = awakened ? 10 : 0;
    attacker.stormGauge = 100;
    const sequence = attacker.config.ultimateSequence;
    const base = awakened ? sequence.awakenedStartup : sequence.baseStartup;
    for (const state of ['attack', 'hitstun']) {
      target.state = state;
      target.stateTimer = 0.9;
      assert.equal(attacker.ultimateStartupAgainst(target), base, label);
    }
    target.state = 'idle';
    target.stateTimer = 0;
    let cinematics = 0;
    cb.onCinematic = () => { cinematics++; };
    assert.equal(attacker.activateUltimate(target, vfx, cb), true, label);
    assert.ok(attacker.skillStartup > base + 0.1, label);
    run(match, Math.ceil(base / tick));
    assert.equal(contacts.length, 0, label);
    target.setBlocking(true, false);
    run(match, 110);
    assert.ok(contacts.every(contact => contact.blocked), label);
    assert.equal(cinematics, 0, label);
  }
});

test('Gojo cannot cancel Teleport directly into Ultimate and the defender can block after recovery', () => {
  for (const awakened of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true, 'gojo');
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.awakened = awakened;
    attacker.awakeningTimer = awakened ? 10 : 0;
    attacker.stormGauge = 100;
    assert.equal(attacker.useSkill(2, target, vfx, cb), true);
    assert.equal(attacker.activateUltimate(target, vfx, cb), false);
    for (let frame = 0; frame < 45 && !contacts.length; frame++) match.step();
    assert.equal(contacts.length, 1);
    assert.equal(target.state, 'hitstun');
    assert.equal(attacker.canComboCancel('ultimate'), false);
    assert.equal(attacker.activateUltimate(target, vfx, cb), false);
    assert.equal(attacker.stormGauge, 100);
    for (let frame = 0; frame < 24 && !attacker.canAct(); frame++) match.step();
    assert.equal(attacker.activateUltimate(target, vfx, cb), true);
    for (let frame = 0; frame < 50 && contacts.length < 2; frame++) {
      if (target.canAct()) target.setBlocking(true, false);
      match.step();
    }
    assert.equal(contacts.length, 2);
    assert.equal(contacts[1].blocked, true);
    assert.equal(attacker.state, 'hitstun');
  }
});

test('Itadori Kokusen Ultimate needs a close confirm and resolves three separate impacts', () => {
  for (const defense of ['none', 'range', 'block', 'evade']) {
    const match = makeMatch(undefined, 'neutral', true);
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.stormGauge = 50;
    if (defense === 'range') target.position.z = 6;
    if (defense === 'block') {
      target.setBlocking(true);
      run(match, 20);
    }
    assert.equal(attacker.activateUltimate(target, vfx, cb), true);
    run(match, Math.ceil(attacker.skillStartup / tick) + 1);
    if (defense === 'evade') target.position.x = 4;
    run(match, 60);
    if (defense === 'none') assert.deepEqual(contacts.map(({ damage }) => damage), [70, 70, 110]);
    if (defense === 'range') assert.equal(contacts.length, 0);
    if (defense === 'block') assert.deepEqual(contacts.map(({ blocked }) => blocked), [true]);
    if (defense === 'evade') assert.deepEqual(contacts.map(({ damage }) => damage), [70]);
    assert.equal(attacker.stormGauge, 0);
  }
});

test('Sukuna shrine appears on confirmed Ultimate and its visual resources expire', () => {
  for (const defended of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true);
    const { attacker, target, vfx, cb } = match;
    const events = [];
    vfx.onFxSpawn = (event) => events.push(event);
    attacker.awakened = true;
    attacker.awakeningTimer = 8;
    if (defended) {
      target.setBlocking(true);
      run(match, 20);
    }
    assert.equal(attacker.activateUltimate(target, vfx, cb), true);
    run(match, Math.ceil(attacker.skillStartup / tick) + 1);
    const shrines = events.filter(({ fx }) => fx === 'shrine');
    assert.equal(shrines.length, defended ? 0 : 1);
    if (defended) continue;

    const item = vfx.items.find(({ mesh }) => mesh.name === 'Malevolent Shrine');
    assert.ok(item);
    const geometry = item.mesh.children[0].geometry;
    let releases = 0;
    geometry.addEventListener('dispose', () => releases++);
    vfx.updateEffects(shrines[0].scale * 0.4);
    assert.ok(item.mesh.scale.y > 0.9);
    run(match, 44);
    assert.equal(events.filter(({ fx }) => fx === 'cursed_cuts').length, 2);
    vfx.updateEffects(2);
    assert.equal(item.mesh.parent, null);
    assert.equal(releases, 1);
  }
});

test('Itadori can land Manji at step-in range and Divergent Fist against slight lateral movement', () => {
  const manji = makeMatch(undefined, 'neutral', true);
  manji.target.position.z = 3.22;
  manji.attacker.useSkill(1, manji.target, manji.vfx, manji.cb);
  run(manji, 30);
  assert.deepEqual(manji.contacts.map(({ damage }) => damage), [61]);

  const divergent = makeMatch(undefined, 'neutral', true);
  divergent.target.position.z = 2.8;
  divergent.attacker.useSkill(0, divergent.target, divergent.vfx, divergent.cb);
  for (let frame = 0; frame < 10; frame++) {
    divergent.target.position.x -= 0.13;
    divergent.step();
  }
  run(divergent, 30);
  assert.equal(divergent.contacts.length, 2);
});

test('Itadori grab takes a real step to catch nearby guard but a jump evades it', () => {
  for (const jumping of [false, true]) {
    const match = makeMatch();
    const { attacker, target } = match;
    target.position.z = 3.15;
    if (!jumping) target.setBlocking(true);
    assert.equal(attacker.startGrab(target), true);
    run(match, 4);
    if (jumping) target.jump();
    run(match, 19);
    assert.equal(attacker.grabPhase, jumping ? 'recover' : 'throw');
    assert.equal(target.state === 'captured', !jumping);
  }
});

test('the longer grab window can catch a defender entering on frame 22', () => {
  const match = makeMatch();
  match.target.position.z = 4.6;
  match.attacker.startGrab(match.target);
  run(match, 21);
  assert.equal(match.attacker.grabPhase, 'attempt');
  match.target.position.z = 3.15;
  match.step();
  assert.equal(match.target.state, 'captured');
});

test('a full sidestep still avoids Divergent Fist after the windup correction', () => {
  const match = makeMatch(undefined, 'neutral', true);
  match.target.position.z = 2.8;
  match.attacker.useSkill(0, match.target, match.vfx, match.cb);
  for (let frame = 0; frame < 10; frame++) {
    match.target.position.x -= 0.32;
    match.step();
  }
  run(match, 30);
  assert.equal(match.contacts.length, 0);
});

test('Itadori can queue a grounded grab near the end of an isolated M1 and catch recovered guard', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.z = 3.2;
  attacker.attackM1(target, vfx, cb);
  run(match, 19);
  assert.equal(contacts.length, 1);
  assert.equal(attacker.state, 'attack');
  assert.equal(attacker.startGrab(target), true);
  run(match, 9);
  assert.equal(attacker.grabPhase, 'attempt');
  run(match, 6);
  target.setBlocking(true);
  run(match, 18);
  assert.equal(target.state, 'captured');
});

test('Itadori grab reaches a grounded opponent at 4.05 units', () => {
  const match = makeMatch();
  match.target.position.z = 4.05;
  assert.equal(match.attacker.startGrab(match.target), true);
  run(match, 23);
  assert.equal(match.target.state, 'captured');
});

test('the widened M1 catches a close lateral step but misses a full sidestep', () => {
  for (const [side, expected] of [[1.56, 1], [2.7, 0]]) {
    const match = makeMatch(undefined, 'neutral', true);
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.attackM1(target, vfx, cb);
    target.position.x = -side;
    run(match, 34);
    assert.equal(contacts.length, expected);
  }
});

test('Whitebeard links seven hits through four commands and chooses its climax on the last input', () => {
  for (const route of ['neutral', 'up', 'down']) {
    const match = makeMatch(undefined, route, true, 'whitebeard');
    const { attacker, target, vfx, cb, contacts } = match;
    const impacts = [];
    const initial = attacker.position.clone();
    attacker.attackM1(target, vfx, cb, route === 'down' ? 'up' : 'down');
    for (let frame = 0; frame < 210 && contacts.length < 7; frame++) {
      match.step();
      if (contacts.length > impacts.length) impacts.push([attacker.comboStep, frame]);
      if (contacts.length > 0) assert.equal(target.canAct(), false, route);
      if (attacker.comboStep === 3) assert.equal(attacker.canComboCancel('skill'), false);
      if (attacker.comboStep < 4 && attacker.canComboCancel('m1')) {
        attacker.attackM1(target, vfx, cb, attacker.comboStep === 3 ? route : 'down');
      }
    }
    assert.deepEqual(impacts.map(([step]) => step), [1, 2, 2, 3, 3, 3, 4], route);
    assert.ok(impacts[3][1] - impacts[2][1] >= 4);
    assert.ok(impacts[5][1] - impacts[4][1] >= 4);
    assert.equal(contacts[1].damage + contacts[2].damage, 66);
    assert.ok(attacker.position.distanceTo(initial) > 0.5);
    assert.equal(attacker.comboRoute, route);
    if (route === 'up') assert.ok(target.velocity.y > 18);
    if (route === 'down') assert.equal(target.state, 'knockdown');
  }
});

test('Simon moves through eight spaced combo contacts and branches on the fourth input', () => {
  for (const route of ['neutral', 'up', 'down']) {
    const match = makeMatch(undefined, 'neutral', true, 'simon');
    const { attacker, target, vfx, cb, contacts } = match;
    const opposite = route === 'up' ? 'down' : 'up';
    const initial = attacker.position.clone();
    const impactSteps = [];
    const impactFrames = [];
    let lateralTravel = 0;
    let secondStepHeight = 0;
    let pivotTravel = 0;
    attacker.attackM1(target, vfx, cb, opposite);
    for (let frame = 0; frame < 240 && contacts.length < 8; frame++) {
      const previousX = attacker.position.x;
      match.step();
      lateralTravel += Math.abs(attacker.position.x - previousX);
      if (attacker.comboStep === 2) secondStepHeight = Math.max(secondStepHeight, attacker.position.y);
      if (attacker.comboStep === 3) pivotTravel += Math.abs(attacker.position.x - previousX);
      if (contacts.length > impactSteps.length) {
        impactSteps.push(attacker.comboStep);
        impactFrames.push(frame);
      }
      if (contacts.length) assert.equal(target.canAct(), false,
        `${route}, frame ${frame}, step ${attacker.comboStep}, impacts ${impactFrames}, fighter ${attacker.position.toArray()}, target ${target.position.toArray()}`);
      if (attacker.comboStep === 3) assert.equal(attacker.canComboCancel('skill'), false);
      if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb, attacker.comboStep === 3 ? route : opposite);
    }
    assert.deepEqual(impactSteps, [1, 1, 2, 2, 3, 3, 3, 4], route);
    assert.ok(impactFrames.at(-1) >= 140, `${route}: ${impactFrames}`);
    assert.ok(impactFrames.slice(1).every((frame, index) => frame - impactFrames[index] >= 11), route);
    assert.ok(attacker.position.distanceTo(initial) > 1.5, route);
    assert.ok(lateralTravel < 0.05, `${route}: lateral travel ${lateralTravel}`);
    assert.ok(pivotTravel < 0.05, `${route}: pivot travel ${pivotTravel}`);
    assert.ok(secondStepHeight > 0.50, route);
    assert.equal(attacker.comboRoute, route);
    assert.equal(target.state, 'knockdown');
    assert.equal(target.onGround, route === 'down');
  }
});

test('Simon follows confirmed M1s from short and long range near the arena rim', () => {
  for (const distance of [1.40, 3.3]) {
    for (const angle of [-0.9, 0.6]) {
      const match = makeMatch(undefined, 'neutral', true, 'simon');
      const { attacker, target, vfx, cb, contacts } = match;
      target.position.set(0, 0, attacker.arenaRadius - 1.35);
      attacker.position.copy(target.position).add(new Vector3(-Math.sin(angle) * distance, 0, -Math.cos(angle) * distance));
      attacker.attackM1(target, vfx, cb);
      let lastContactStep = 0;
      let previousContacts = 0;
      for (let frame = 0; frame < 240 && lastContactStep < 4; frame++) {
        match.step();
        if (contacts.length > previousContacts) lastContactStep = attacker.comboStep;
        previousContacts = contacts.length;
        if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb);
      }
      assert.equal(lastContactStep, 4, `distance ${distance}, angle ${angle}`);
      assert.ok(contacts.length >= 8, `distance ${distance}, angle ${angle}, contacts ${contacts.length}`);
    }
  }
});

test('a light hit interrupts Whitebeard in late M1 startup, a finisher, and the active Bisento spin', () => {
  for (const action of ['opener', 'finisher', 'skill']) {
    const match = makeMatch(undefined, 'neutral', true, 'whitebeard');
    const { attacker, target, vfx, cb } = match;
    if (action === 'skill') {
      assert.equal(attacker.useSkill(1, target, vfx, cb), true);
      run(match, 20);
      assert.equal(attacker.isBisentoSpinning(), true);
    } else {
      attacker.attackM1(target, vfx, cb);
      if (action === 'finisher') {
        for (let frame = 0; frame < 150 && attacker.comboStep < 4; frame++) {
          match.step();
          if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb);
        }
        assert.equal(attacker.comboStep, 4);
      }
      run(match, Math.floor((attacker.attackStartup * 0.75) / tick));
      assert.equal(attacker.state, 'attack');
      assert.ok(attacker.attackElapsed > attacker.attackStartup * 0.55);
      assert.ok(attacker.attackElapsed < attacker.attackStartup);
    }
    const hp = attacker.hp;
    assert.equal(attacker.receiveHit(target, 42, new Vector3(0, 0, -4), false, vfx, cb), 'hit');
    assert.equal(attacker.hp, hp - 42);
    assert.equal(attacker.state, 'hitstun');
    match.step();
    assert.equal(attacker.isBisentoSpinning(), false);
  }
});

test('Whitebeard’s first Bisento cut gains forward reach while still whiffing farther away', () => {
  const first = FIGHTER_CONFIGS.whitebeard.attackRoutes.neutral.steps[0];
  for (const [distance, useBonus, expected] of [[7.45, false, 0], [7.45, true, 1], [8.1, true, 0]]) {
    const override = useBonus ? undefined : { hits: first.hits.map(hit => ({ ...hit, reachBonus: 0 })) };
    const match = makeMatch(override, 'neutral', true, 'whitebeard', 'itadori');
    const { attacker, target, vfx, cb, contacts } = match;
    target.position.z = distance;
    attacker.attackM1(target, vfx, cb);
    run(match, 36);
    assert.equal(contacts.length, expected, `${distance}/${useBonus}`);
  }
});

test('Whitebeard spin starts while walking and immediately locks movement for the whole spin', () => {
  const match = makeMatch(undefined, 'neutral', true, 'whitebeard');
  const { attacker, target, vfx, cb } = match;
  attacker.move(new Vector3(1, 0, 0), tick, target, false);
  assert.equal(attacker.state, 'move');
  const start = attacker.position.clone();
  attacker.useSkill(1, target, vfx, cb);
  assert.equal(attacker.state, 'skill');
  assert.equal(attacker.velocity.x, 0);
  run(match, 60);
  assert.ok(attacker.position.distanceTo(start) < 1e-5);
  assert.equal(attacker.state, 'skill');
  assert.equal(attacker.isBisentoSpinning(), true);
  assert.equal(attacker.canComboCancel('dash'), false);
  const position = attacker.position.clone();
  attacker.move(new Vector3(1, 0, 0), tick, target, false);
  attacker.jump();
  run(match, 8);
  assert.ok(attacker.position.distanceTo(position) < 1e-5);
  run(match, 38);
  assert.equal(attacker.isBisentoSpinning(), false);
  assert.equal(attacker.canAct(), true);
});

test('Whitebeard uses two rear quakes for a real leap and one committed headbutt', () => {
  const match = makeMatch(undefined, 'neutral', true, 'whitebeard');
  const { attacker, target, vfx, cb, contacts } = match;
  const origins = [];
  vfx.onFxSpawn = (event) => { if (event.fx === 'quake') origins.push(event.z); };
  target.position.z = 10.4;
  attacker.useSkill(2, target, vfx, cb);
  run(match, 45);
  assert.deepEqual(origins.map((z) => z < 0), [true, true]);
  assert.ok(attacker.position.z > 7.7);
  assert.deepEqual(contacts.map(({ damage }) => damage), [112]);
  assert.equal(attacker.canComboCancel('m1'), false);
});

test('Simon rising drill catches an airborne opponent and stays punishable after landing', () => {
  const match = makeMatch(undefined, 'neutral', true, 'simon');
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.set(0, 3.3, 4.65);
  target.onGround = false;
  attacker.useSkill(1, target, vfx, cb);
  run(match, 19);
  assert.ok(attacker.position.y > 1.5);
  assert.equal(contacts.length, 1);
  assert.equal(attacker.canComboCancel('dash'), false);
  run(match, 24);
  assert.ok(attacker.position.y > 3);
  run(match, 29);
  assert.equal(attacker.onGround, true);
  assert.equal(attacker.canAct(), false);
  run(match, 16);
  assert.equal(attacker.canAct(), true);
});

test('awakened Simon retains the drill screen under a hit, erases projectiles and can still be grabbed', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker: itadori, vfx, cb } = match;
  const simon = new Fighter(1, FIGHTER_CONFIGS.simon, new Scene(), new Vector3(0, 0, 2));
  simon.awakened = true;
  simon.awakeningTimer = 7;
  simon.useSkill(1, itadori, vfx, cb);
  const step = () => { itadori.update(tick, vfx, cb, simon); simon.update(tick, vfx, cb, itadori); };
  for (let frame = 0; frame < 25; frame++) step();
  assert.equal(simon.projectileGuardActive, true);
  const spiral = simon.rig.root.getObjectByName('Simon skill spiral');
  assert.equal(spiral.visible, true);
  const rotation = spiral.children[0].rotation.z;
  step();
  assert.notEqual(spiral.children[0].rotation.z, rotation);
  assert.ok(Math.abs((spiral.position.z + spiral.scale.z) * simon.combatScale - 2.75) < 1e-6);
  const hp = simon.hp;
  simon.receiveHit(itadori, 36, new Vector3(0, 0, 4), true, vfx, cb);
  assert.equal(simon.hp, hp - 36);
  assert.equal(simon.state, 'skill');
  vfx.spawnProjectile({ ownerId: 0, position: new Vector3(0, 1.4, -1),
    velocity: new Vector3(0, 0, 150), radius: 0.25, damage: 44, knockback: 4, maxAge: 1,
    kind: 'orb', color: 0xffffff });
  projectileTick({ attacker: itadori, target: simon, vfx, cb })();
  assert.equal(vfx.projectiles.length, 0);
  assert.equal(simon.hp, hp - 36);
  itadori.resetForTraining(new Vector3(), simon);
  simon.resetForTraining(new Vector3(0, 0, 2), itadori);
  simon.awakened = true;
  simon.awakeningTimer = 7;
  simon.useSkill(1, itadori, vfx, cb);
  for (let frame = 0; frame < 13; frame++) step();
  assert.equal(itadori.startGrab(simon), true);
  for (let frame = 0; frame < 16; frame++) step();
  assert.equal(simon.state, 'captured');
  assert.equal(spiral.visible, false);
});

test('Whitebeard headbutt avoids extending hitstun and still pressures a grounded knockdown', () => {
  for (const [state, expected] of [['hitstun', 0], ['knockdown', 1]]) {
    const match = makeMatch(undefined, 'neutral', true, 'whitebeard');
    const { attacker, target, vfx, cb, contacts } = match;
    target.position.z = 6.5;
    target.state = state;
    target.stateTimer = 1;
    attacker.useSkill(2, target, vfx, cb);
    run(match, 42);
    assert.equal(contacts.length, expected);
  }
});

test('Simon recovers before his opponent on rising drill hit while landing remains punishable on whiff', () => {
  for (const whiff of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true, 'simon');
    const { attacker, target, vfx, cb, contacts } = match;
    target.position.z = whiff ? 15 : 3.35;
    attacker.useSkill(1, target, vfx, cb);
    run(match, 74);
    assert.equal(contacts.length, whiff ? 0 : 1);
    assert.equal(attacker.onGround, true);
    assert.equal(attacker.canAct(), false);
    assert.ok(attacker.actionRecovery > 0);
    assert.equal(target.canAct(), whiff);
    if (!whiff) assert.ok(target.position.z - attacker.position.z > 4.5);
    run(match, 13);
    assert.equal(attacker.canAct(), true);
    assert.equal(target.canAct(), whiff);
  }
});

test('AI prioritizes Simons situational utility and filters invulnerability and cooldown', async () => {
  const { rankAvailableSkills } = await vite.ssrLoadModule('/src/aiSkillPolicy.ts');
  const { attacker: simon, target, vfx } = makeMatch(undefined, 'neutral', true, 'simon');
  target.onGround = false;
  assert.equal(rankAvailableSkills(simon, target, 3, [])[0].skill.id, 'core_throw');
  simon.skillCooldowns[1] = 5;
  assert.ok(rankAvailableSkills(simon, target, 3, []).every(({ slot }) => slot !== 1));
  simon.awakened = true;
  simon.skillCooldowns[1] = 0;
  vfx.spawnProjectile({ ownerId: 1, position: new Vector3(0, 1.3, 14),
    velocity: new Vector3(0, 0, -35), radius: 0.6, damage: 60, knockback: 5, maxAge: 1,
    kind: 'orb', color: 0xffffff });
  assert.equal(rankAvailableSkills(simon, target, 14, vfx.projectiles)[0].skill.id, 'spiral_boomerang');
  target.invulnTimer = 1;
  assert.deepEqual(rankAvailableSkills(simon, target, 14, vfx.projectiles), []);
});

test('all four assists resolve their signature instead of the generic support move', () => {
  for (const [id, expected] of [['gojo', [58]], ['whitebeard', [76]], ['simon', [33, 25]], ['itadori', [62]]]) {
    const match = makeMatch(undefined, 'neutral', true, id);
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.startAssistAction(target);
    const projectileUpdate = projectileTick(match);
    for (let frame = 0; frame < 65; frame++) {
      match.step();
      projectileUpdate();
    }
    assert.deepEqual(contacts.map(({ damage }) => damage), expected, id);
  }
});

test('tower hazard avoidance steers away from armed red orbs and ignores safe orb states', async () => {
  const { TowerArenaHazards } = await vite.ssrLoadModule('/src/towers/arenaHazards.ts');
  const hazards = new TowerArenaHazards(new Scene());
  const location = new Vector3(2, 0, 0);
  hazards.syncRemote([{ id: 1, kind: 'red', x: 0, z: 0, age: 0.9, pulsed: false }]);
  assert.ok(hazards.avoidanceDirection(location, 32)?.x > 0.9);
  hazards.syncRemote([{ id: 2, kind: 'blue', x: 0, z: 0, age: 0.9, pulsed: false }]);
  assert.equal(hazards.avoidanceDirection(location, 32), null);
  hazards.clear();
});

test('close assist approaches from its caller before attacking while ranged assist stays at entry', () => {
  for (const id of ['itadori', 'whitebeard', 'simon', 'gojo']) {
    const match = makeMatch();
    const { attacker, target, vfx, cb, contacts } = match;
    const assist = new Fighter(0, FIGHTER_CONFIGS[id], new Scene(), new Vector3(0, 1.5, 0));
    target.position.z = 8;
    assist.startAssistEntry(target);
    const tickProjectiles = projectileTick(match);
    let dashed = false;
    for (let frame = 0; frame < 85; frame++) {
      assist.update(tick, vfx, cb, target);
      tickProjectiles();
      dashed ||= assist.state === 'dash';
      if (frame === 24) assert.equal(contacts.length, 0);
    }
    const approaches = id === 'itadori' || id === 'whitebeard';
    assert.equal(dashed, approaches, id);
    assert.ok(approaches ? assist.position.z > 4 : assist.position.z < 0.1, id);
    assert.ok(contacts.length > 0, id);
    assert.equal(attacker.hp, attacker.maxHp);
  }
});

test('M1 can interrupt a falling support without confirming against its summoner', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.z = 10;
  const support = new Fighter(1, FIGHTER_CONFIGS.gojo, new Scene(), new Vector3(0, 1.5, 2.25));
  support.startAssistEntry(attacker);
  attacker.attackM1(target, vfx, cb);
  for (let frame = 0; frame < 26; frame++) {
    attacker.update(tick, vfx, cb, target, support);
    support.update(tick, vfx, cb, attacker);
  }
  assert.equal(support.canInterruptAssist, false);
  assert.equal(attacker.attackConnected, false);
  assert.deepEqual(contacts, []);
  for (let frame = 0; frame < 45; frame++) support.update(tick, vfx, cb, attacker);
  assert.equal(vfx.projectiles.length, 0);
});

test('a projectile can cancel an assist during the dash', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb } = match;
  target.position.z = 12;
  const support = new Fighter(1, FIGHTER_CONFIGS.itadori, new Scene(), new Vector3(0, 1.5, 10));
  support.startAssistEntry(attacker);
  for (let frame = 0; frame < 40 && support.state !== 'dash'; frame++) support.update(tick, vfx, cb, attacker);
  assert.equal(support.state, 'dash');
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1: attacker, p2: target, vfx, combatCallbacks: cb, assistActiveTimers: [0, 1],
    assistFighters: [null, support], _v1: new Vector3(), _v2: new Vector3(), _v3: new Vector3(),
  });
  const shot = support.position.clone().add(new Vector3(0, 1.1, -1.5));
  vfx.spawnProjectile({ ownerId: 0, position: shot, velocity: new Vector3(0, 0, 120),
    radius: 0.3, damage: 48, knockback: 5, maxAge: 1, kind: 'orb', color: 0xffffff });
  vfx.updateProjectiles(tick);
  game.resolveProjectiles(tick);
  assert.equal(support.state, 'hitstun');
  assert.equal(support.canInterruptAssist, false);
  assert.equal(vfx.projectiles.length, 0);
  assert.equal(target.hp, target.maxHp);
});

test('assist breaker spends exactly two match charges and stops a combo with no damage', () => {
  const { attacker: owner, target: aggressor, vfx, cb, contacts } = makeMatch();
  const assist = new Fighter(0, FIGHTER_CONFIGS.simon, new Scene(), new Vector3());
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1: owner, p2: aggressor, vfx, combatCallbacks: cb, showToast: noOp,
    assistFighters: [assist, null], assistRecharge: [0, 0],
    assistCharges: [2, 2], assistActiveTimers: [0, 0], roundTransitionTimer: 0,
  });
  aggressor.state = 'attack';
  owner.state = 'hitstun';
  owner.hitsTakenInCombo = 1;
  assert.equal(game.summonAssist(0), false);
  assert.deepEqual(game.assistCharges, [2, 2]);
  game.assistActiveTimers[0] = 1;
  {
    owner.state = 'hitstun';
    owner.hitsTakenInCombo = 3;
    owner.invulnTimer = 0;
    aggressor.state = 'attack';
    aggressor.attackConnected = true;
    assert.equal(game.summonAssist(0), true);
    assert.equal(game.assistCharges[0], 0);
    assert.equal(owner.canAct(), true);
    assert.equal(aggressor.state, 'hitstun');
    assert.ok(aggressor.velocity.z > 0);
    assert.ok(owner.invulnTimer > 0);
    for (let i = 0; i < 35; i++) game.updateAssists(tick);
  }
  owner.state = 'hitstun';
  owner.hitsTakenInCombo = 4;
  owner.invulnTimer = 0;
  assert.equal(game.summonAssist(0), false);
  assert.deepEqual(contacts, []);
});

test('assist breaker refuses an active ultimate and preserves the charge', () => {
  const { attacker: owner, target: aggressor, vfx, cb } = makeMatch();
  const assist = new Fighter(0, FIGHTER_CONFIGS.simon, new Scene(), new Vector3());
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1: owner, p2: aggressor, vfx, combatCallbacks: cb,
    assistFighters: [assist, null], assistRecharge: [0, 0], assistCharges: [2, 2],
    assistActiveTimers: [0, 0], roundTransitionTimer: 0,
  });
  owner.state = 'hitstun';
  owner.hitsTakenInCombo = 3;
  aggressor.state = 'ultimate';
  assert.equal(game.summonAssist(0), false);
  assert.equal(game.assistCharges[0], 2);
  assert.equal(owner.state, 'hitstun');
});

test('assist charge progress pauses between rounds and is included in the Host snapshot', () => {
  const { attacker, target, vfx } = makeMatch();
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1: attacker, p2: target, vfx, matchMode: 'online_host', netSeq: 0,
    assistFighters: [null, null], assistActiveTimers: [0, 0], assistCharges: [0, 2],
    assistRecharge: [5, 0], roundTransitionTimer: 1, towerHazards: { snapshots: () => [] },
  });
  game.rechargeAssists(tick);
  game.roundTransitionTimer = 0;
  game.cinematicTimer = 1;
  game.rechargeAssists(tick);
  assert.deepEqual(game.assistRecharge, [5, 0]);
  game.cinematicTimer = 0;
  game.rechargeAssists(tick);
  const snapshot = game.createStateSyncPayload();
  assert.deepEqual(snapshot.assistCharges, [0, 2]);
  assert.deepEqual(snapshot.assistRecharge, [5 + tick, 0]);
  assert.notEqual(snapshot.assistRecharge, game.assistRecharge);
});

test('assist attack and breaker share charges independently of CD Zero in the Lab', () => {
  const { attacker: owner, target, vfx, cb } = makeMatch();
  const assist = new Fighter(0, FIGHTER_CONFIGS.simon, new Scene(), new Vector3());
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1: owner, p2: target, vfx, combatCallbacks: cb, showToast: noOp,
    assistFighters: [assist, null], assistRecharge: [0, 0],
    assistCharges: [2, 2], assistActiveTimers: [0, 0], roundTransitionTimer: 0, matchMode: 'training',
  });
  assert.equal(game.summonAssist(0), true);
  assert.deepEqual(game.assistCharges, [1, 2]);
  assert.equal(game.summonAssist(0), false);
  game.dismissAssists();
  owner.state = 'hitstun';
  owner.hitsTakenInCombo = 2;
  assert.equal(game.summonAssist(0), false);
  owner.state = 'idle';
  assert.equal(game.summonAssist(0), true);
  assert.deepEqual(game.assistCharges, [0, 2]);
  game.dismissAssists();
  game.trainingZeroCd = true;
  assert.equal(game.summonAssist(0), false);
  for (let i = 0; i < 1199; i++) game.rechargeAssists(tick);
  assert.equal(game.assistCharges[0], 0);
  game.rechargeAssists(tick);
  assert.equal(game.assistCharges[0], 1);
  assert.equal(game.summonAssist(0), true);
  game.dismissAssists();
  game.combatLab = new CombatLab();
  game.combatLab.charges = 'infinite';
  assert.equal(game.summonAssist(0), true);
  assert.deepEqual(game.assistCharges, [0, 2]);
  game.dismissAssists();
  owner.state = 'hitstun';
  owner.hitsTakenInCombo = 2;
  assert.equal(game.summonAssist(0), true);
  assert.deepEqual(game.assistCharges, [0, 2]);
});

test('F2 and CD Zero are restricted to local training', () => {
  const { attacker, target } = makeMatch();
  const game = Object.assign(Object.create(BattleGame.prototype), {
    trainingZeroCd: true, running: true, p1: attacker, p2: target, keybinds: {},
    setCombatDebugVisible(visible) { this.debugVisible = visible; },
  });
  for (const mode of ['online_host', 'online_guest', 'ai', 'training']) {
    game.matchMode = mode;
    game.debugVisible = false;
    game.dispatchActionDown('F2');
    assert.equal(game.debugVisible, mode === 'training');
    assert.equal(game.zeroCooldowns, mode === 'training');
  }
});

test('Combat Lab guard waits for a real gap and uses ordinary guard instead of parry', () => {
  const { attacker, target: dummy, vfx, cb } = makeMatch();
  const lab = new CombatLab();
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1: attacker, p2: dummy, vfx, combatLab: lab, dummyMode: 'block_after_hit',
  });
  game.updateTrainingMode(tick, cb);
  assert.equal(dummy.isBlocking, false);
  dummy.state = 'hitstun';
  lab.observeContact(false);
  game.updateTrainingMode(tick, cb);
  assert.equal(dummy.isBlocking, false);
  dummy.state = 'idle';
  game.updateTrainingMode(tick, cb);
  assert.equal(dummy.isBlocking, true);
  assert.equal(dummy.isParryWindowActive(), false);
});

test('Combat Lab counter waits out blockstun and wake-up uses real roll', () => {
  const { attacker, target: dummy, vfx, cb } = makeMatch();
  const lab = new CombatLab();
  lab.counterAfterBlock = true;
  const labInputs = new LabInputHistory();
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1: attacker, p2: dummy, vfx, combatLab: lab, dummyMode: 'block', _v1: new Vector3(),
    labInputs, labInputOptions: { enabled: true, side: 1, rejected: false },
  });
  dummy.setBlocking(true, false);
  assert.equal(dummy.receiveHit(attacker, 30, new Vector3(), false, vfx, cb), 'blocked');
  lab.observeContact(true);
  game.updateTrainingMode(tick, cb);
  assert.equal(dummy.state, 'block');
  assert.equal(lab.pendingBlockResponse, true);
  for (let i = 0; i < 11; i++) dummy.update(tick, vfx, cb, attacker);
  game.updateTrainingMode(tick, cb);
  assert.equal(dummy.state, 'attack');
  lab.wakeup = 'back';
  dummy.state = 'knockdown';
  dummy.onGround = true;
  game.updateTrainingMode(tick, cb);
  assert.equal(dummy.state, 'roll');
  assert.deepEqual(labInputs.format(1, false), ['Rolagem back · 1t', 'M1 · 1t']);
  assert.ok(dummy.velocity.z > 0);
});

test('Lab observes the first available defensive tick as a one-frame gap', async () => {
  const { LabAnalysis } = await vite.ssrLoadModule('/src/labAnalysis.ts');
  const { attacker, target } = makeMatch();
  const analysis = new LabAnalysis();
  attacker.state = 'attack';
  attacker.comboStep = 1;
  attacker.attackElapsed = 10 * tick;
  target.state = 'hitstun';
  analysis.beginTick(25, 2);
  analysis.record(attacker, target, { result: 'hit', damage: 30, scaling: 0.9, step: 1,
    startup: 10, active: 1, actionElapsed: attacker.attackElapsed });
  analysis.finishTick(27, 2);
  analysis.beginTick(27, 2);
  target.state = 'idle';
  analysis.finishTick(27, 2);
  analysis.beginTick(27, 2);
  analysis.record(attacker, target, { result: 'block', damage: 3, guardDamage: 10 });
  assert.match(analysis.summary, /gap observado 1f/);
  assert.match(analysis.summary, /guarda 10/);
});

test('Lab collision observer receives the actual lateral tolerance and projectile sweep', async () => {
  const { observeCollisionTests, hitboxIntersectsFighter, sweptHitboxIntersectsFighter } =
    await vite.ssrLoadModule('/src/hitboxes.ts');
  const volumes = [];
  observeCollisionTests((volume) => volumes.push(volume), () => {
    assert.equal(hitboxIntersectsFighter({ shape: 'capsule', radius: 0.75, range: 3, lateralScale: 1.42 },
      new Vector3(), 0, 1, new Vector3(1.6, 0, 2), 1), true);
    sweptHitboxIntersectsFighter(new Vector3(0, 1, 0), new Vector3(0, 1, 6), 0.5, new Vector3(0, 0, 4), 1);
  });
  assert.equal(volumes[0].radius, 0.75 + 0.58);
  assert.equal(volumes[0].lateralScale, 1.42);
  assert.equal(volumes[1].swept, true);
  assert.equal(volumes[1].end.z, 6);
});

test('Combat Lab presets use finite resources and restore an airborne saved setup', async () => {
  const { LAB_SCENARIOS } = await vite.ssrLoadModule('/src/combatLab.ts');
  assert.equal(LAB_SCENARIOS.resources.storm, 25);
  assert.equal(LAB_SCENARIOS.resources.charges, 1);
  assert.equal(LAB_SCENARIOS.resources.zeroCd, false);
  assert.equal(LAB_SCENARIOS.combo.dummy, 'block_after_hit');
  assert.equal(LAB_SCENARIOS.wakeup.location, 'wall');
  const { attacker: p1, target: p2 } = makeMatch();
  const game = Object.assign(Object.create(BattleGame.prototype), { p1, p2, labSwapPositions: true });
  game.applyLabPositions({ p1: new Vector3(2, 0, 2), p2: new Vector3(2, 2.6, 6), p2State: 'air' });
  assert.deepEqual(p1.position.toArray(), [2, 0, 2]);
  assert.deepEqual(p2.position.toArray(), [2, 2.6, 6]);
  assert.equal(p2.onGround, false);
  assert.equal(p2.state, 'jump');
});

test('an already launched Guided Spin can interrupt the opponent while Gyro is in hitstun', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker: gyro, target, vfx, cb, contacts } = match;
  target.position.z = 4.2;
  gyro.gyro.held = true;
  gyro.gyro.aim.set(0, 0, 1);
  assert.equal(gyro.useSkill(0, target, vfx, cb), true);
  for (let frame = 0; frame < 30 && gyro.gyro.snapshot().balls.length === 0; frame++) match.step();
  assert.equal(gyro.gyro.snapshot().balls[0]?.phase, 'guided');
  target.state = 'attack';
  target.stateTimer = 0.4;
  assert.equal(gyro.receiveHit(target, 45, new Vector3(0, 0, -2), false, vfx, cb), 'hit');
  for (let frame = 0; frame < 18 && contacts.length < 2; frame++) match.step();
  assert.deepEqual(contacts.map(contact => contact.damage), [45, 88]);
  assert.equal(gyro.state, 'hitstun');
  assert.equal(target.state, 'hitstun');
  assert.ok(target.velocity.z > 15);
});

test('a setup within pickup distance still pulses while Gyro attacks', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker: gyro, target, vfx, cb, contacts } = match;
  target.position.z = 1.55;
  gyro.gyro.applySnapshot({ stock: 1, mounted: false, balls: [{
    id: 1, phase: 'setup', position: [0, 0.33, 0.9], velocity: [0, 0, 0], warning: false,
  }] });
  gyro.attackM1(target, vfx, cb);
  match.step();
  assert.equal(gyro.state, 'attack');
  assert.equal(gyro.gyro.stock, 1);
  assert.equal(contacts[0]?.damage, 30);
});

test('Guided Spin owns one ball and defers cooldown until it settles', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, vfx, cb } = match;
  const spin = attacker.gyro;
  target.position.set(20, 0, 0);
  assert.equal(spin.stock, 2);
  assert.equal(attacker.canUseSkill(1), false);
  spin.held = true;
  spin.aim.set(0, 0, 1);
  assert.equal(attacker.useSkill(0, target, vfx, cb), true);
  run(match, 34);
  assert.equal(spin.stock, 1);
  assert.equal(spin.guiding, true);
  assert.equal(attacker.skillCooldowns[0], 0);
  assert.equal(attacker.canUseSkill(3), false);
  attacker.setBlocking(true);
  assert.equal(attacker.isBlocking, false);
  spin.held = false;
  run(match, 100);
  assert.equal(spin.snapshot().balls[0].phase, 'setup');
  assert.ok(attacker.skillCooldowns[0] > 6);
  assert.equal(attacker.useSkill(1, target, vfx, cb), true);
  run(match, 210);
  assert.equal(spin.stock, 2);
  assert.equal(spin.snapshot().balls.length, 0);
});

test('Valkyrie rushes in the previous movement direction and only the entry has invulnerability', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, vfx, cb } = match;
  target.position.z = 8;
  for (let frame = 0; frame < 6; frame++) {
    attacker.move(new Vector3(1, 0, 0), tick, target, true);
    match.step();
  }
  const origin = attacker.position.clone();
  assert.equal(attacker.useSkill(2, target, vfx, cb), true);
  assert.equal(attacker.invulnTimer, 0);
  for (let frame = 0; frame < 20 && !attacker.gyro.mounted; frame++) match.step();
  assert.equal(attacker.gyro.mounted, true);
  assert.equal(attacker.receiveHit(target, 30, new Vector3(-18, 0, 0), false, vfx, cb), 'ignored');
  run(match, 13);
  assert.equal(attacker.invulnTimer, 0);
  assert.ok(attacker.position.x - origin.x > 5);
  assert.ok(Math.abs(attacker.position.z - origin.z) < 0.05);
  assert.equal(attacker.receiveHit(target, 30, new Vector3(-18, 0, 0), false, vfx, cb), 'hit');
  match.step();
  assert.equal(attacker.gyro.mounted, false);
});

test('Valkyrie startup remains interruptible and cancels the pending rush', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, vfx, cb } = match;
  assert.equal(attacker.useSkill(2, target, vfx, cb), true);
  run(match, 4);
  assert.equal(attacker.receiveHit(target, 30, new Vector3(0, 0, -3), false, vfx, cb), 'hit');
  run(match, 45);
  assert.equal(attacker.gyro.mounted, false);
  assert.equal(attacker.skillCooldowns[2], 0);
});

test('Valkyrie starts its cooldown on dismount and reset clears Gyro state', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, vfx, cb } = match;
  assert.equal(attacker.useSkill(2, target, vfx, cb), true);
  run(match, 65);
  assert.equal(attacker.gyro.mounted, true);
  assert.equal(attacker.skillCooldowns[2], 0);
  assert.equal(attacker.speedMult, 1.35);
  assert.equal(attacker.activeUltimate.name, 'Lesson 5');
  attacker.stormGauge = 100;
  assert.equal(attacker.activeUltimate.name, 'Lesson 5');
  assert.equal(attacker.useSkill(2, target, vfx, cb), true);
  run(match, 27);
  assert.equal(attacker.gyro.mounted, false);
  assert.ok(attacker.skillCooldowns[2] > 14);
  attacker.gyro.finish('up');
  attacker.applyGyroAging();
  attacker.resetForTraining(new Vector3(), target);
  assert.equal(attacker.gyro.stock, 2);
  assert.equal(attacker.gyroAging, 0);
  assert.equal(attacker.gyro.snapshot().balls.length, 0);
});

test('Spin Barrage starts without hit-confirm and launches sequentially', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, vfx, cb } = match;
  target.position.set(0, 0, 22);
  attacker.stormGauge = 50;
  assert.equal(attacker.activateUltimate(target, vfx, cb), true);
  run(match, Math.ceil(attacker.skillStartup / tick) + 1);
  assert.equal(attacker.gyro.snapshot().balls.length, 1);
  run(match, 120);
  assert.equal(attacker.stormGauge, 0);
  assert.equal(attacker.gyro.stock, 2);
  assert.equal(attacker.gyro.snapshot().balls.length, 6);
  assert.ok(attacker.gyro.snapshot().balls.every(ball => ball.phase === 'setup'));
  assert.equal(attacker.state, 'idle');
});

test('two Gyros own distinct balls and guest snapshots render without simulating combat', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const first = match.attacker;
  const second = new Fighter(1, FIGHTER_CONFIGS.gyro, new Scene(), new Vector3(8, 0, 0));
  first.gyro.finish('down');
  second.gyro.finish('up');
  const snapshot = first.gyro.snapshot();
  assert.equal(snapshot.stock, 1);
  assert.equal(snapshot.balls.length, 1);
  assert.notDeepEqual(snapshot.balls[0].position, second.gyro.snapshot().balls[0].position);
  const replica = new Fighter(0, FIGHTER_CONFIGS.gyro, new Scene(), new Vector3());
  replica.gyro.applySnapshot(snapshot);
  assert.deepEqual(replica.gyro.snapshot(), snapshot);
  first.prepareForRoundTransition(false);
  assert.equal(first.gyro.snapshot().balls.length, 0);
  assert.equal(second.gyro.snapshot().balls.length, 1);
});

test('return deadline, field cap and full inventory are deterministic', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target } = match;
  target.position.set(-21, 0, 0);
  for (let i = 0; i < 12; i++) attacker.gyro.barrage(i % 6, 38);
  assert.deepEqual(attacker.gyro.snapshot().balls.map(ball => ball.id), [5, 6, 7, 8, 9, 10, 11, 12]);
  run(match, 1700);
  assert.ok(attacker.gyro.snapshot().balls.some(ball => ball.warning));
  run(match, 420);
  assert.equal(attacker.gyro.snapshot().balls.length, 0);
  assert.equal(attacker.gyro.stock, 2);
  assert.equal(target.hp, target.maxHp);
});

test('Haki of the King preserves automatic escape when it is the twentieth hit', () => {
  const match = makeMatch(undefined, 'neutral', true, 'whitebeard', 'itadori');
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.awakened = true;
  attacker.awakeningTimer = 10;
  target.state = 'hitstun';
  target.stateTimer = 0.65;
  target.hitsTakenInCombo = 19;
  assert.equal(attacker.useSkill(1, target, vfx, cb), true);
  for (let frame = 0; frame < 30 && contacts.length === 0; frame++) match.step();
  assert.equal(contacts.length, 1);
  assert.equal(target.state, 'knockdown');
  assert.ok(target.invulnTimer > 0);
  assert.ok(target.velocity.y > 0);
});

test('Golden Spin carries the target backward through the arena after impact', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, vfx, cb, contacts } = match;
  assert.equal(attacker.useSkill(3, target, vfx, cb), true);
  for (let frame = 0; frame < 40 && contacts.length === 0; frame++) match.step();
  assert.equal(contacts[0]?.blocked, false);
  assert.ok(target.velocity.z > 35);
  const impactPosition = target.position.z;
  run(match, 18);
  assert.ok(target.position.z - impactPosition > 7);
  while (!attacker.canAct()) match.step();
  assert.equal(target.canAct(), false);
  assert.ok(target.stateTimer > 0.15);
});

test('Guided Spin allows pursuit and Recall brings a target back into M1 range', () => {
  for (const slot of [0, 1]) {
    const match = makeMatch(undefined, 'neutral', true, 'gyro');
    const { attacker, target, vfx, cb, contacts } = match;
    target.position.set(0, 0, 5);
    if (slot === 0) {
      attacker.gyro.held = true;
      attacker.gyro.aim.set(0, 0, 1);
    } else {
      attacker.gyro.applySnapshot({ stock: 1, mounted: false, balls: [{
        id: 1, phase: 'setup', position: [0, 0.33, 7.25], velocity: [0, 0, 0], warning: false,
      }] });
    }
    assert.equal(attacker.useSkill(slot, target, vfx, cb), true);
    for (let frame = 0; frame < 60 && contacts.length === 0; frame++) match.step();
    assert.equal(contacts[0]?.blocked, false);
    assert.equal(contacts[0].damage, slot === 0 ? 88 : 62);
    assert.ok(slot === 0 ? target.velocity.z > 0 : target.velocity.z < 0);
    assert.equal(attacker.gyro.guiding, false);
    let meleeConfirmed = false;
    for (let frame = 0; frame < 70 && !meleeConfirmed; frame++) {
      assert.equal(target.canAct(), false, [slot, frame, attacker.state, contacts.length, attacker.position.z, target.position.z].join(" "));
      if (slot === 0 && attacker.canAct()) attacker.dash(new Vector3(), target, vfx, cb);
      if (attacker.state === 'dash' || (slot === 1 && (attacker.canAct() || attacker.state === 'skill'))) attacker.attackM1(target, vfx, cb);
      match.step();
      meleeConfirmed = attacker.state === 'attack' && attacker.attackConnected;
    }
    assert.ok(meleeConfirmed, 'slot ' + slot);
  }
});

test('Gyro assist corrects its Golden Spin toward a lateral step and respects ordinary guard', () => {
  for (const blocked of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true);
    const { attacker, target, vfx, cb, contacts } = match;
    const assist = new Fighter(0, FIGHTER_CONFIGS.gyro, new Scene(), new Vector3(0, 1.5, 0), 'default', undefined, attacker);
    target.position.z = 8;
    if (blocked) target.setBlocking(true, false);
    assist.startAssistEntry(target);
    for (let frame = 0; frame < 90 && assist.gyro.snapshot().balls.length === 0; frame++) {
      assist.update(tick, vfx, cb, target);
    }
    const launch = assist.gyro.snapshot().balls[0];
    assert.equal(launch?.phase, 'golden');
    target.position.x = 1.4;
    assist.update(tick, vfx, cb, target);
    assert.ok(assist.gyro.snapshot().balls[0].velocity[0] > launch.velocity[0]);
    for (let frame = 0; frame < 30 && contacts.length === 0; frame++) assist.update(tick, vfx, cb, target);
    assert.equal(contacts.length, 1);
    assert.equal(contacts[0].blocked, blocked);
    assert.equal(target.maxGuard - target.guard, blocked ? 18 : 0);
    if (!blocked) assert.ok(target.stateTimer >= 0.55 && target.velocity.z > 20);
  }
});

test('Golden Spin repositions multiple owned setups without spending stock', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, vfx, cb } = match;
  const spin = attacker.gyro;
  target.position.set(0, 0, 24);
  spin.applySnapshot({ stock: 0, mounted: false, balls: [5, 8].map((z, id) => ({
    id: id + 1, phase: 'setup', position: [0, 0.33, z], velocity: [0, 0, 0], warning: false,
  })) });
  assert.equal(attacker.useSkill(3, target, vfx, cb), true);
  run(match, 42);
  const ricochets = spin.snapshot().balls.filter(ball => ball.phase === 'ricochet');
  assert.equal(ricochets.length, 2);
  assert.equal(spin.stock, 0);
  run(match, 92);
  assert.ok(spin.snapshot().balls.every(ball => ball.phase === 'setup'));
});

test('Infinite Rotation confirms before cut-in and a miss incurs recovery', () => {
  for (const confirm of [true, false]) {
    const match = makeMatch(undefined, 'neutral', true, 'gyro');
    const { attacker, target, vfx, cb } = match;
    const cinematics = [];
    cb.onCinematic = (_fighter, mode) => cinematics.push(mode);
    attacker.gyro.applySnapshot({ stock: 2, mounted: true, balls: [] });
    target.position.set(0, 0, confirm ? 6 : 30);
    attacker.awakened = true;
    attacker.awakeningTimer = 12;
    assert.equal(attacker.activateUltimate(target, vfx, cb), true);
    assert.equal(attacker.activeUltimate.name, 'Infinite Rotation');
    assert.deepEqual(cinematics, []);
    run(match, Math.ceil(attacker.skillStartup / tick) + 1);
    assert.deepEqual(cinematics, confirm ? ['ultimate'] : []);
    if (confirm) {
      run(match, 38);
      assert.ok(target.gyroAging > 0);
      assert.ok(target.hp <= target.maxHp - 350);
    } else {
      assert.equal(attacker.state, 'hitstun');
      assert.ok(attacker.stateTimer > 1);
      assert.equal(target.hp, target.maxHp);
    }
  }
});

test('an interrupted Guided Spin startup spends neither a ball nor its cooldown', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, vfx, cb } = match;
  attacker.gyro.held = true;
  assert.equal(attacker.useSkill(0, target, vfx, cb), true);
  run(match, 3);
  attacker.receiveHit(target, 60, new Vector3(0, 0, -4), false, vfx, cb);
  run(match, 30);
  assert.equal(attacker.gyro.stock, 2);
  assert.equal(attacker.skillCooldowns[0], 0);
});

test('at 100 Storm without Awakening, both Gyro stances spend only 50', () => {
  const mounted = makeMatch(undefined, 'neutral', true, 'gyro');
  mounted.attacker.gyro.applySnapshot({ stock: 2, mounted: true, balls: [] });
  mounted.target.position.set(0, 0, 14);
  mounted.attacker.stormGauge = 100;
  const cine = [];
  mounted.cb.onCinematic = () => cine.push(true);
  assert.equal(mounted.attacker.activateUltimate(mounted.target, mounted.vfx, mounted.cb), true);
  run(mounted, Math.ceil(mounted.attacker.skillStartup / tick) + 1);
  assert.equal(mounted.attacker.activeUltimate.name, 'Lesson 5');
  assert.equal(mounted.attacker.stormGauge, 50);
  assert.ok(mounted.attacker.gyro.snapshot().balls.some(ball => ball.phase === 'lesson'));
  run(mounted, 37);
  assert.ok(mounted.target.hp < mounted.target.maxHp);
  assert.deepEqual(cine, []);

  const foot = makeMatch(undefined, 'neutral', true, 'gyro');
  foot.target.position.set(0, 0, 21);
  foot.attacker.stormGauge = 100;
  foot.cb.onCinematic = mounted.cb.onCinematic;
  assert.equal(foot.attacker.activateUltimate(foot.target, foot.vfx, foot.cb), true);
  assert.equal(foot.attacker.activeUltimate.name, 'Spin Barrage');
  run(foot, 29);
  assert.ok(foot.attacker.gyro.snapshot().balls.some(ball => ball.phase === 'falling'));
  assert.equal(foot.attacker.stormGauge, 50);
  run(foot, 205);
  assert.deepEqual(cine, []);
  assert.equal(foot.attacker.gyro.snapshot().balls.length, 6);
});

test('Gyro M1 spends only at the directional finisher event and can fight at zero stock', () => {
  for (const [route, stock] of [['up', 2], ['down', 2], ['neutral', 0]]) {
    const match = makeMatch(undefined, 'neutral', true, 'gyro');
    const { attacker, target, vfx, cb } = match;
    attacker.gyro.applySnapshot({ stock, mounted: false, balls: [] });
    target.position.z = 20;
    for (let step = 1; step <= 4; step++) {
      attacker.attackM1(target, vfx, cb, step === 4 ? route : 'neutral');
      assert.equal(attacker.comboStep, step);
      assert.equal(attacker.gyro.stock, stock);
      if (step < 4) {
        for (let i = 0; i < 60 && !attacker.canComboCancel('m1'); i++) match.step();
        assert.equal(attacker.canComboCancel('m1'), true);
      }
    }
    assert.equal(attacker.comboRoute, route);
    run(match, 17);
    assert.equal(attacker.gyro.stock, Math.max(0, stock - 1));
    assert.equal(attacker.gyro.snapshot().balls.length, Number(stock > 0));
  }
});

test('Gyro recovers first after a confirmed slam even when a ball pulses under the defender', () => {
  for (const trap of [false, true]) {
    const match = makeMatch(undefined, 'down', true, 'gyro');
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.gyro.applySnapshot({ stock: 0, mounted: false, balls: [] });
    attacker.attackM1(target, vfx, cb);
    for (let frame = 0; frame < 200 && contacts.length < 7; frame++) {
      match.step();
      if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb, attacker.comboStep === 3 ? 'down' : 'neutral');
    }
    assert.equal(contacts.length, 7);
    assert.equal(target.state, 'knockdown');
    assert.equal(target.onGround, true);
    if (trap) attacker.gyro.applySnapshot({ stock: 0, mounted: false, balls: [{
      id: 1, phase: 'setup', position: [target.position.x, 0.33, target.position.z], velocity: [0, 0, 0], warning: false,
    }] });
    let attackerFree = 0;
    let defenderFree = 0;
    for (let frame = 1; frame < 100 && (!attackerFree || !defenderFree); frame++) {
      match.step();
      if (!attackerFree && attacker.canAct()) attackerFree = frame;
      if (!defenderFree && target.canAct()) defenderFree = frame;
    }
    assert.ok(attackerFree > 0 && defenderFree - attackerFree >= 15);
    if (trap) assert.equal(contacts.length, 10);
  }
});

test('a grounded Steel Ball ejects on its third pulse and cannot re-hit the protected defender', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, contacts } = match;
  target.position.z = 4;
  target.state = 'knockdown';
  target.stateTimer = 0.7;
  attacker.gyro.applySnapshot({ stock: 1, mounted: false, balls: [{
    id: 1, phase: 'setup', position: [0, 0.33, 4], velocity: [0, 0, 0], warning: false,
  }] });
  run(match, 16);
  assert.equal(contacts.length, 2);
  assert.equal(target.state, 'knockdown');
  assert.ok(target.stateTimer > 0.4);
  run(match, 15);
  assert.equal(contacts.length, 3);
  assert.ok(target.invulnTimer > 0);
  assert.ok(target.velocity.y > 0);
  assert.ok(target.position.z > 4);
  run(match, 12);
  assert.equal(contacts.length, 3);
});

test('a defensive roll leaves a grounded Steel Ball before its next pulse', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.z = 4;
  target.state = 'knockdown';
  target.stateTimer = 0.7;
  attacker.gyro.applySnapshot({ stock: 1, mounted: false, balls: [{
    id: 1, phase: 'setup', position: [0, 0.33, 4], velocity: [0, 0, 0], warning: false,
  }] });
  match.step();
  assert.equal(contacts.length, 1);
  target.dash(new Vector3(1, 0, 0), attacker, vfx, cb);
  assert.equal(target.state, 'roll');
  run(match, 24);
  assert.ok(target.position.x > 3);
  assert.equal(contacts.length, 1);
});

test('o vento da Steel Ball acerta durante a rolagem e repete no chão com intervalo', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, contacts } = match;
  attacker.gyro.applySnapshot({ stock: 2, mounted: false, balls: [{
    id: 1, phase: 'rolling', position: [0, 0.33, 4], velocity: [0.8, 0, 0], warning: false,
  }] });
  target.position.set(1.58, 1.5, 4);
  match.step();
  assert.equal(contacts[0].damage, 30);
  for (let i = 0; i < 20; i++) {
    target.position.set(1.58, 0, 4);
    match.step();
  }
  assert.equal(contacts.length, 1);
  run(match, 4);
  assert.equal(contacts.length, 2);
});

test('passar acima do vento evita o dano e guarda continua funcionando', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, contacts } = match;
  attacker.gyro.applySnapshot({ stock: 2, mounted: false, balls: [{
    id: 1, phase: 'setup', position: [0, 0.33, 4], velocity: [0, 0, 0], warning: false,
  }] });
  target.position.set(0, 3.6, 4);
  match.step();
  assert.equal(contacts.length, 0);
  target.position.set(0, 0, 4);
  target.setBlocking(true, false);
  match.step();
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0].blocked, true);
});

test('Resonant Recall alcança além do vento passivo e acerta uma vez por bola', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.gyro.applySnapshot({ stock: 2, mounted: false, balls: [{
    id: 1, phase: 'setup', position: [0, 0.33, 12], velocity: [0, 0, 0], warning: false,
  }] });
  target.position.set(2.45, 0, 9);
  match.step();
  assert.equal(contacts.length, 0);
  assert.equal(attacker.useSkill(1, target, vfx, cb), true);
  run(match, 26);
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0].damage, 62);
  run(match, 55);
  assert.equal(contacts.length, 1);
  assert.equal(attacker.gyro.snapshot().balls.length, 0);
});

test('Golden Spin montado ativa bolas próximas no chão e deixa passar as distantes', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, vfx, cb } = match;
  target.position.set(0, 0, 24);
  attacker.gyro.applySnapshot({ stock: 2, mounted: true, balls: [2, 4].map((x, index) => ({
    id: index + 1, phase: index === 0 ? 'rolling' : 'setup', position: [x, 0.33, 7],
    velocity: index === 0 ? [0, 0, 5] : [0, 0, 0], warning: false,
  })) });
  assert.equal(attacker.useSkill(3, target, vfx, cb), true);
  run(match, 42);
  const balls = attacker.gyro.snapshot().balls;
  assert.equal(balls.find(ball => ball.id === 1).phase, 'ricochet');
  assert.ok(balls.find(ball => ball.id === 1).velocity[0] < 0);
  assert.equal(balls.find(ball => ball.id === 2).phase, 'setup');
});

test('Ultimate desperta a pé lança seis bolas douradas que assentam na arena', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target, vfx, cb } = match;
  attacker.awakened = true;
  attacker.awakeningTimer = 12;
  target.position.set(0, 0, 16);
  assert.equal(attacker.activateUltimate(target, vfx, cb), true);
  assert.equal(attacker.activeUltimate.name, 'Golden Barrage');
  run(match, Math.ceil(attacker.skillStartup / tick) + 1);
  const [first] = attacker.gyro.snapshot().balls;
  assert.equal(first.goldenSetup, true);
  assert.equal(first.phase, 'falling');
  assert.ok(first.velocity[2] > 0);
  target.position.set(-20, 0, 16);
  run(match, 165);
  const setups = attacker.gyro.snapshot().balls;
  assert.equal(attacker.awakened, false);
  assert.equal(setups.length, 6);
  assert.ok(setups.every(ball => ball.phase === 'setup' && ball.goldenSetup && ball.position[1] === 0.33));
});

test('Guided Spin só faz a curva de retorno depois de passar perto do alvo', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro');
  const { attacker, target } = match;
  attacker.gyro.held = true;
  attacker.gyro.aim.set(0, 0, 1);
  attacker.gyro.applySnapshot({ stock: 1, mounted: false, balls: [{
    id: 1, phase: 'guided', position: [1.9, 1.15, 3], velocity: [0, 0, 17], warning: false,
  }] });
  target.position.set(0, 0, 6);
  run(match, 8);
  assert.ok(attacker.gyro.snapshot().balls[0].position[2] < 6);
  assert.equal(attacker.gyro.snapshot().balls[0].velocity[0], 0);
  run(match, 30);
  const turning = attacker.gyro.snapshot().balls[0];
  assert.ok(turning.velocity[2] < 0);
  assert.ok(turning.position[0] < 1.9);
  attacker.gyro.held = false;
  match.step();
  assert.equal(attacker.gyro.snapshot().balls[0].phase, 'falling');
});

test('dash em câmera livre segue o comando mesmo se o adversário estiver de lado', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.set(0, 0, 6);
  attacker.dash(new Vector3(1, 0, 0), target, vfx, cb, 0, false, true);
  run(match, 8);
  assert.ok(attacker.position.x > 2);
  assert.ok(Math.abs(attacker.position.z) < 0.0001);
  assert.ok(Math.abs(attacker.yaw - Math.PI / 2) < 0.0001);
  assert.equal(contacts.length, 0);
});

test('Host preserves a buffered guest cancel through reconnect and resyncs its movement and impacts', () => {
  const scene = new Scene();
  const config = FIGHTER_CONFIGS.itadori;
  const attacker = new Fighter(1, config, scene, new Vector3());
  const defender = new Fighter(0, FIGHTER_CONFIGS.gojo, scene, new Vector3(0, 0, 2));
  const remoteScene = new Scene();
  const guestAttacker = new Fighter(1, config, remoteScene, new Vector3());
  const guestDefender = new Fighter(0, FIGHTER_CONFIGS.gojo, remoteScene, new Vector3(0, 0, 2));
  const comboClasses = new Set();
  const guest = Object.assign(Object.create(BattleGame.prototype), {
    running: true, matchMode: 'online_guest', p1: guestDefender, p2: guestAttacker,
    keys: new Set(), remoteMoveVec: new Vector3(), updateReconnectOverlay: noOp, showToast: noOp,
    assistFighters: [null, null], lastSyncSeq: 0, hitstopTimer: 0, shakeIntensity: 0,
    hud: { comboDisplay: { classList: comboClasses } },
    guestP1TargetPos: new Vector3(), guestP2TargetPos: new Vector3(), guestProjMeshes: [], guestProjStates: [],
    towerHazards: { syncRemote: noOp }, updateRoundHud: noOp,
  });
  const packets = [];
  const sendToGuest = packet => guest.handleNetMessage(JSON.parse(JSON.stringify(packet)));
  const host = Object.assign(Object.create(BattleGame.prototype), {
    running: true, matchMode: 'online_host', p1: defender, p2: attacker, vfx: new VfxManager(scene),
    net: { send: packet => { packets.push(packet); sendToGuest(packet); }, confirmReconnect: noOp },
    assistFighters: [null, null], assistActiveTimers: [0, 0], assistCharges: [2, 2], assistRecharge: [0, 0],
    keys: new Set(), remoteMoveVec: new Vector3(), roundTransitionTimer: 0, netSeq: 0, updateReconnectOverlay: noOp,
    p2ComboCount: 0, p2ComboDamage: 0, hitstopTimer: 0, shakeIntensity: 0, hud: {},
    towerHazards: { snapshots: () => [] }, showToast: noOp,
  });
  const guestMessages = [];
  guest.net = { send: packet => guestMessages.push(packet), confirmReconnect: noOp };
  host.combatCallbacks = host.createCombatCallbacks();
  const sendInput = (blocking, action) => host.handleNetMessage({ type: 'guest_input', moveX: 0, moveZ: 0, blocking, action });
  const sync = () => {
    const packet = { type: 'state_sync', ...host.createStateSyncPayload() };
    sendToGuest(packet);
    return packet;
  };
  sendInput(true);
  assert.equal(attacker.isBlocking, true);
  sendInput(false, { kind: 'attack', route: 'neutral' });
  assert.equal(attacker.state, 'attack');
  sendInput(false, { kind: 'attack', route: 'neutral' });

  let skillQueued = false;
  let movementSync;
  let skillSync;
  for (let frame = 0; frame < 90 && host.p2ComboCount < 6; frame++) {
    defender.update(tick, host.vfx, host.combatCallbacks, attacker);
    attacker.update(tick, host.vfx, host.combatCallbacks, defender);
    if (attacker.comboStep === 2 && !skillQueued) {
      sendInput(false, { kind: 'skill', slot: 2 });
      assert.equal(attacker.skillCooldowns[2], 0);
      skillQueued = true;
      host.handleConnectionLost();
      guest.handleConnectionLost();
      host.handleNetMessage({ type: 'guest_input', moveX: 1, moveZ: 0, blocking: true });
      assert.equal(host.remoteMoveVec.lengthSq(), 0);
      assert.equal(host.remoteBlocking, false);
      host.handleNetworkReconnect();
      assert.equal(host.onlineDisconnectPaused, true);
      assert.equal(guest.onlineDisconnectPaused, false);
      assert.deepEqual(guestMessages, [{ type: 'reconnect_ack' }]);
      host.handleNetMessage(guestMessages.pop());
      assert.equal(host.onlineDisconnectPaused, false);
    }
    if (frame % 2 === 0) {
      const snapshot = sync();
      if (attacker.comboStep === 2 && attacker.position.lengthSq() > 0.1) movementSync = snapshot;
      if (attacker.state === 'skill') skillSync = snapshot;
    }
  }
  assert.ok(movementSync);
  assert.equal(skillSync?.p2.activeSkillId, 'cursed_rush');
  assert.equal(host.p2ComboCount, 6);
  const lastSync = sync();
  assert.equal(guest.comboCount, 6);
  assert.equal(guestDefender.hp, defender.hp);
  assert.equal(guestAttacker.activeSkillId, attacker.activeSkillId);
  assert.equal(guestAttacker.skillCooldowns[2], attacker.skillCooldowns[2]);
  assert.deepEqual(guest.guestP2TargetPos.toArray(), attacker.position.toArray());
  assert.ok(packets.some(packet => packet.type === 'event_feel' && packet.hitstop > 0));
  assert.ok(packets.some(packet => packet.type === 'reconnect_sync'));
  sendToGuest(movementSync);
  assert.equal(guest.lastSyncSeq, lastSync.seq);
  guestAttacker.updateGuestVisuals(tick, guest.guestP2TargetPos, guest.guestP2TargetYaw);
  assert.equal(guestDefender.hp, defender.hp);
  comboClasses.delete('hidden');
  sendToGuest({ ...lastSync, seq: lastSync.seq + 1, p2ComboCount: 0, p2ComboDamage: 0 });
  assert.equal(guest.comboCount, 0);
  assert.equal(guest.comboTimer, 0);
  assert.equal(comboClasses.has('hidden'), true);
});

test('Hard CPU checks the first Rajada contact before choosing a skill cancel', () => {
  for (const [remaining, expected] of [[0.15, 'attack'], [0.25, 'skill']]) {
    const match = makeMatch(undefined, 'neutral', true);
    const { attacker, target, vfx, cb } = match;
    const ai = new FighterAI('hard', () => 0);
    ai.skillBreathTimer = 0;
    attacker.attackM1(target, vfx, cb);
    for (let frame = 0; frame < 70 && !attacker.canComboCancel('skill'); frame++) {
      match.step();
      if (attacker.comboStep === 1 && attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb);
    }
    assert.equal(attacker.canComboCancel('skill'), true);
    attacker.skillCooldowns[0] = attacker.skillCooldowns[1] = attacker.skillCooldowns[3] = 5;
    target.stateTimer = remaining;
    ai.update(tick, attacker, target, vfx, cb);
    assert.equal(attacker.state, expected);
    if (expected === 'skill') assert.equal(attacker.activeSkillId, 'cursed_rush');
  }
});

test('CPU retries a confirmed continuation when the target returns during the same window', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const match = makeMatch({
      hits: strikes,
      cancelWindow: { afterEvent: 'kick', afterStartup: 0, duration: 0.10, toM1: true, requiresHit: true },
    });
    const { attacker, target, vfx, cb } = match;
    const ai = new FighterAI(difficulty, () => 0.99);
    attacker.attackM1(target, vfx, cb);
    for (let i = 0; i < 30 && !attacker.canComboCancel('m1'); i++) match.step();
    assert.equal(attacker.attackConnected, true, difficulty);
    assert.equal(attacker.canComboCancel('m1'), true, difficulty);
    const previousPosition = target.position.clone();
    target.position.z += 12;
    ai.update(tick, attacker, target, vfx, cb);
    assert.equal(attacker.comboStep, 1, difficulty);
    target.position.copy(previousPosition);
    target.state = 'idle';
    ai.update(tick, attacker, target, vfx, cb);
    assert.equal(attacker.comboStep, 2, difficulty);
  }
});

test('all CPU profiles issue a full basic string against an available target', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const match = makeMatch(undefined, 'neutral', true, 'itadori');
    const { attacker, target, vfx, cb } = match;
    const ai = new FighterAI(difficulty, () => 0);
    for (let i = 0; i < 115 && ai.metrics.finishersIssued === 0; i++) {
      ai.update(tick, attacker, target, vfx, cb);
      match.step();
    }
    assert.equal(ai.metrics.finishersIssued, 1, difficulty);
  }
});

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

test('seeded CPU duels make progress across difficulty pairs', (context) => {
  const cases = [
    ['easy', 'easy', 'gojo'],
    ['normal', 'easy', 'gojo'],
    ['hard', 'normal', 'gojo'],
    ['hard', 'hard', 'gojo'],
    ['normal', 'easy', 'itadori'],
    ['hard', 'normal', 'itadori'],
  ];
  for (const [left, right, targetId] of cases) {
    const match = makeMatch(undefined, 'neutral', true, 'itadori', targetId);
    const { attacker, target, vfx, cb } = match;
    const leftAI = new FighterAI(left, seededRandom(47));
    const rightAI = new FighterAI(right, seededRandom(219));
    const updateProjectiles = projectileTick(match);
    attacker.position.z = -6;
    target.position.z = 6;
    for (let i = 0; i < 1800 && attacker.hp > 0 && target.hp > 0; i++) {
      leftAI.update(tick, attacker, target, vfx, cb);
      rightAI.update(tick, target, attacker, vfx, cb);
      match.step();
      updateProjectiles();
    }
    const damage = [target.maxHp - target.hp, attacker.maxHp - attacker.hp];
    assert.ok(damage.every((amount) => Number.isFinite(amount) && amount > 0), left + '/' + right);
    context.diagnostic('itadori/' + targetId + ' ' + left + '/' + right + ' damage=' + damage.join('/') +
      ' M1=' + leftAI.metrics.finishersIssued + '/' + rightAI.metrics.finishersIssued);
  }
});

test('CPU guard responds only after the configured delay to a visible attack', () => {
  for (const [difficulty, earliestTick] of [['easy', 21], ['normal', 14], ['hard', 9]]) {
    const { attacker, target, vfx, cb } = makeMatch();
    const ai = new FighterAI(difficulty, () => 0.1);
    target.state = 'attack';
    target.comboStep = 1;
    for (let frame = 0; frame < earliestTick; frame++) {
      ai.update(tick, attacker, target, vfx, cb);
      assert.equal(attacker.isBlocking, false, difficulty);
    }
    for (let frame = 0; frame < 4 && !attacker.isBlocking; frame++) {
      ai.update(tick, attacker, target, vfx, cb);
    }
    assert.equal(attacker.isBlocking, true, difficulty);
  }
});

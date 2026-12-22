import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Raycaster, Scene, Texture, Vector3 } from 'three';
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

const { Fighter } = await vite.ssrLoadModule('/src/combat/fighter.ts');
const { FIGHTER_CONFIGS } = await vite.ssrLoadModule('/src/fighters/configs.ts');
const { FighterAI } = await vite.ssrLoadModule('/src/combat/ai.ts');
const { observeOpponent } = await vite.ssrLoadModule('/src/combat/aiPerception.ts');
const { rankAvailableSkills } = await vite.ssrLoadModule('/src/combat/aiSkillPolicy.ts');
const { CombatLab } = await vite.ssrLoadModule('/src/lab/combatLab.ts');
const { AssistRescue, planAssistRescue } = await vite.ssrLoadModule('/src/combat/assistRescue.ts');
const { LabInputHistory } = await vite.ssrLoadModule('/src/lab/labInputHistory.ts');
const { LabRecording } = await vite.ssrLoadModule('/src/lab/labRecording.ts');
const { LabMovement } = await vite.ssrLoadModule('/src/lab/labMovement.ts');
const { CharacterMoveHeading } = await vite.ssrLoadModule('/src/combat/combatMovement.ts');
const { steerLocomotion } = await vite.ssrLoadModule('/src/combat/locomotion.ts');
const { VfxManager } = await vite.ssrLoadModule('/src/rendering/vfx.ts');
const { meleeContactPoint } = await vite.ssrLoadModule('/src/combat/hitboxes.ts');
const { BattleGame } = await vite.ssrLoadModule('/src/engine/game.ts');
const { NetManager } = await vite.ssrLoadModule('/src/engine/net.ts');
const { MatchLobby, RETURN_TIMEOUT_MS, RETURN_COOLDOWN_MS } = await vite.ssrLoadModule('/src/engine/matchLobby.ts');
const { FastCombatChannel } = await vite.ssrLoadModule('/src/engine/fastCombat.ts');
const { ACADEMY_TOWER_ID } = await vite.ssrLoadModule('/src/towers/academy.ts');
const { TIME_TOWERS, getTowerFighterModifier } = await vite.ssrLoadModule('/src/towers/catalog.ts');
const { TowerManager } = await vite.ssrLoadModule('/src/towers/TowerManager.ts');
const { loadProgression } = await vite.ssrLoadModule('/src/engine/progression.ts');
const { buildFighterRig } = await vite.ssrLoadModule('/src/fighters/models.ts');
const { disposeObject3D } = await vite.ssrLoadModule('/src/rendering/vfxShaders.ts');
const { SKILL_SLOT_CATEGORY } = await vite.ssrLoadModule('/src/types.ts');
const { loadKeybinds, saveKeybinds } = await vite.ssrLoadModule('/src/engine/keybinds.ts');
const { fireHebiDragon } = await vite.ssrLoadModule('/src/fighters/sasuke/skills.ts');

test('match lobby rejects stale and self answers, expires requests and enforces requester cooldown', () => {
  const published = [];
  const denied = [];
  let now = 0;
  const lobby = new MatchLobby({
    publish: event => published.push(event),
    cooldown: (side, remaining) => denied.push([side, remaining]),
    rematch: () => assert.fail('unexpected rematch'),
  }, () => now);
  try {
    lobby.receive(0, { type: 'lobby_return_request' });
    const { requestId } = published.at(-1);
    lobby.receive(0, { type: 'lobby_return_accept', requestId });
    lobby.receive(1, { type: 'lobby_return_accept', requestId: requestId + 1 });
    assert.equal(published.length, 1);
    now += RETURN_TIMEOUT_MS;
    lobby.receive(1, { type: 'lobby_return_accept', requestId });
    assert.equal(published.at(-1).outcome, 'expired');
    lobby.receive(0, { type: 'lobby_return_request' });
    assert.deepEqual(denied, [[0, RETURN_COOLDOWN_MS]]);
    lobby.receive(1, { type: 'lobby_return_request' });
    const second = published.at(-1);
    assert.equal(second.side, 1);
    lobby.receive(0, { type: 'lobby_return_accept', requestId: second.requestId });
    assert.equal(published.at(-1).type, 'lobby_return_commit');
  } finally {
    lobby.close();
  }
});

test('match lobby waits for both rematch votes and accepts either fighter selecting after KO', () => {
  const published = [];
  let starts = 0;
  const host = { publish: event => published.push(event), cooldown: () => {}, rematch: () => starts++ };
  const lobby = new MatchLobby(host);
  const ready = { type: 'lobby_rematch_request' };
  lobby.receive(0, ready);
  assert.equal(published.length, 0);
  lobby.endFight();
  lobby.receive(1, ready);
  lobby.receive(1, ready);
  assert.deepEqual(published.at(-1).ready, [false, true]);
  lobby.receive(0, ready);
  assert.equal(starts, 0);
  lobby.showResult();
  lobby.receive(0, ready);
  assert.equal(starts, 1);
  const other = new MatchLobby(host);
  other.showResult();
  other.receive(1, { type: 'lobby_select_request' });
  assert.equal(published.at(-1).type, 'lobby_return_commit');
});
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

test('tower difficulty is progressive and bosses use an advanced AI profile', () => {
  const ranks = { easy: 0, normal: 1, hard: 2, expert: 3 };
  for (const tower of TIME_TOWERS) {
    const stages = tower.stages.map(stage => ranks[stage.difficulty]);
    assert.ok(stages.at(-1) >= ranks.hard);
    assert.deepEqual(stages, [...stages].sort());
  }
});

test('Hebi tower preserves its selected modifier on retries and uses the cosmetic reward flow', () => {
  const manager = new TowerManager();
  const { run, stage } = manager.startRun('tower_hebi', 1, 'heavenly_wrath');
  assert.equal(run.playerModifierId, 'heavenly_wrath');
  assert.equal(manager.retryCurrentStage().stage.modifierId, stage.modifierId);
  assert.equal(manager.getActiveRun().playerModifierId, 'heavenly_wrath');
  assert.equal(getTowerFighterModifier('gojo', run.playerModifierId), undefined);
  assert.equal(getTowerFighterModifier('sasuke', run.playerModifierId).fighterEffects.preparedUltimateDamageMult, 1.25);
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  try {
    const progression = loadProgression();
    manager.completeCurrentStage(progression);
    manager.completeCurrentStage(progression);
    assert.equal(manager.getCurrentStage().controlResistant, true);
    assert.equal(manager.completeCurrentStage(progression).rewardSummary.box, 'silver');
    assert.equal(manager.completeCurrentStage(progression).rewardSummary, null);
  } finally {
    delete globalThis.localStorage;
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

test('a técnica da missão preserva a origem no projétil e nos impactos do mesmo uso', () => {
  const ranged = makeMatch(undefined, 'neutral', true, 'gojo');
  const rangedCast = { round: 1 };
  ranged.cb.trackMissionCast = (fighter, skill) => fighter === ranged.attacker && skill === 'red' ? rangedCast : undefined;
  assert.equal(ranged.attacker.useSkill(0, ranged.target, ranged.vfx, ranged.cb), true);
  run(ranged, 35);
  assert.equal(ranged.vfx.projectiles.find(projectile => projectile.tag === 'gojo_red')?.missionCast, rangedCast);

  const melee = makeMatch(undefined, 'neutral', true, 'itadori');
  const meleeCast = { round: 1 };
  const confirmed = [];
  melee.cb.trackMissionCast = (fighter, skill) => fighter === melee.attacker && skill === 'divergent_fist' ? meleeCast : undefined;
  melee.cb.onHit = (_attacker, _target, damage, _heavy, blocked, parried, _env, _grab, source) => {
    if (damage > 0 && !blocked && !parried) confirmed.push(source);
  };
  assert.equal(melee.attacker.useSkill(0, melee.target, melee.vfx, melee.cb), true);
  run(melee, 85);
  assert.ok(confirmed.length > 0);
  assert.ok(confirmed.every(source => source === meleeCast));
});

test('Sasuke connects four stages and branches into all three directional finishers', () => {
  for (const route of ['neutral', 'up', 'down']) {
    const match = makeMatch(undefined, route, true, 'sasuke');
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.attackM1(target, vfx, cb, 'down');
    const impacts = route === 'neutral' ? 9 : 10;
    let gap = false;
    for (let frame = 0; frame < 245 && contacts.length < impacts; frame++) {
      match.step();
      if (attacker.canComboCancel('m1')) {
        attacker.attackM1(target, vfx, cb, attacker.comboStep === 3 ? route : 'neutral');
      }
      if (contacts.length && target.canAct()) gap = true;
    }
    assert.equal(attacker.comboStep, 4, route);
    assert.equal(attacker.comboRoute, route);
    assert.equal(contacts.length, impacts, route);
    assert.ok(contacts.every(({ damage }) => damage > 0));
    assert.equal(gap, false, route);
    if (route === 'neutral') assert.ok(Math.hypot(target.velocity.x, target.velocity.z) > 20);
    if (route === 'down') assert.equal(target.state, 'knockdown');
    if (route === 'up') {
      assert.ok(target.velocity.y > 12);
      for (let frame = 0; frame < 30 && !attacker.canComboCancel('dash'); frame++) match.step();
      assert.ok(attacker.canComboCancel('dash'));
      assert.ok(attacker.canComboCancel('assist'));
      assert.equal(attacker.canComboCancel('m1'), false);
      attacker.stormGauge = 20;
      attacker.dash(new Vector3(), target, vfx, cb);
      assert.equal(attacker.stormGauge, 10);
      for (let frame = 0; frame < 24 && !attacker.canComboCancel('m1'); frame++) match.step();
      assert.ok(attacker.canComboCancel('m1'));
      attacker.attackM1(target, vfx, cb);
      assert.equal(attacker.comboAerial, true);
      assert.equal(attacker.comboStep, 1);
      for (let frame = 0; frame < 90 && contacts.length < 12; frame++) {
        match.step();
        if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb);
      }
      assert.equal(contacts.length, 12);
      assert.equal(attacker.comboStep, 2);
      assert.equal(attacker.canComboCancel('m1'), false);
    }
  }
});

function startGroundM1Stage(match, stage, route = 'neutral') {
  const { attacker, target, vfx, cb } = match;
  attacker.attackM1(target, vfx, cb);
  for (let frame = 0; frame < 220 && attacker.comboStep !== stage; frame++) {
    match.step();
    if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb, route);
  }
  assert.equal(attacker.comboStep, stage);
}

test('Sasuke converts on each rival, at body contact and against the arena rim', () => {
  for (const rival of ['gojo', 'whitebeard', 'simon', 'itadori', 'gyro']) {
    for (const arenaRim of [false, true]) {
      const match = makeMatch(undefined, 'neutral', true, 'sasuke', rival);
      const { attacker, target, contacts } = match;
      const distance = arenaRim ? 2.65 : 1.5;
      const targetZ = arenaRim ? target.arenaRadius - 0.23 : distance;
      target.position.z = targetZ;
      attacker.position.z = targetZ - distance;
      startGroundM1Stage(match, 4, 'down');
      run(match, 37);
      const label = `${rival} / ${arenaRim ? 'rim' : 'close'}`;
      assert.equal(contacts.length, 10, label);
      assert.ok(Math.hypot(target.position.x, target.position.z) <= target.arenaRadius + 1e-6, label);
      assert.equal(target.state, 'knockdown', label);
    }
  }
});

test('Sasuke uses local strike geometry and Insight has a bounded reach advantage', () => {
  function starter(distance, insight) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    match.target.position.z = distance;
    match.attacker.insightRemaining = insight ? 3 : 0;
    match.attacker.attackM1(match.target, match.vfx, match.cb);
    run(match, 15);
    return match.contacts.length;
  }
  assert.equal(starter(3.5, false), 1);
  assert.equal(starter(4.82, false), 0);
  assert.equal(starter(4.82, true), 1);
  assert.equal(starter(5.3, true), 0);
});

test('Sasuke buffers an assist only on legal stages and the Host spends one charge after confirmation', () => {
  for (const interrupt of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker: owner, target, vfx, cb } = match;
    const support = new Fighter(1, FIGHTER_CONFIGS.simon, new Scene(), new Vector3());
    const game = Object.assign(Object.create(BattleGame.prototype), {
      running: true, matchMode: 'online_host', p1: target, p2: owner, vfx, combatCallbacks: cb,
      showToast: noOp, remoteMoveVec: new Vector3(), roundTransitionTimer: 0,
      assistFighters: [null, support], assistActiveTimers: [0, 0], assistCharges: [2, 2],
    });
    cb.onAssistCancel = game.createCombatCallbacks().onAssistCancel;
    const sendAssist = () => game.handleNetMessage({
      type: 'guest_input', moveX: 0, moveZ: 0, blocking: false, action: { kind: 'assist' },
    });
    owner.attackM1(target, vfx, cb);
    sendAssist();
    assert.equal(owner.pendingCancelKind, undefined);
    for (let frame = 0; frame < 40 && !owner.canComboCancel('m1'); frame++) match.step();
    assert.ok(owner.canComboCancel('m1'));
    owner.attackM1(target, vfx, cb);
    run(match, 23);
    sendAssist();
    assert.equal(owner.pendingCancelKind, 'assist');
    assert.equal(game.assistCharges[1], 2);
    sendAssist();
    if (interrupt) owner.receiveHit(target, 30, new Vector3(), false, vfx, cb);
    run(match, 50);
    assert.equal(owner.pendingCancelKind, undefined);
    assert.equal(game.assistCharges[1], interrupt ? 2 : 1);
  }
});

test('Sasuke launch and slam require clean opening contacts, and a vanished target cannot spend the chase', () => {
  for (const route of ['up', 'down']) {
    const match = makeMatch(undefined, route, true, 'sasuke');
    const { attacker, target, contacts } = match;
    startGroundM1Stage(match, 4, route);
    target.state = 'idle';
    target.stateTimer = 0;
    target.setBlocking(true, false);
    run(match, 18);
    assert.equal(contacts.length, 9);
    assert.equal(contacts.at(-1).blocked, true);
    target.setBlocking(false);
    run(match, 36);
    assert.equal(contacts.length, 9, route);
    assert.equal(attacker.canComboCancel('dash'), false);
  }
  const match = makeMatch(undefined, 'up', true, 'sasuke');
  const { attacker, target, vfx, cb } = match;
  startGroundM1Stage(match, 4, 'up');
  for (let frame = 0; frame < 60 && !attacker.canComboCancel('dash'); frame++) match.step();
  assert.equal(attacker.canComboCancel('dash'), true);
  attacker.stormGauge = 20;
  target.invulnTimer = 0.25;
  attacker.dash(new Vector3(), target, vfx, cb);
  assert.equal(attacker.state, 'attack');
  assert.equal(attacker.stormGauge, 20);
});

test('Sasuke cannot loop a grounded finisher into fresh M1s while the defender has no control', () => {
  const match = makeMatch(undefined, 'down', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  startGroundM1Stage(match, 4, 'down');
  run(match, 39);
  assert.equal(contacts.length, 10);
  for (let frames = 0; frames < 120 && !target.canAct(); frames++) {
    attacker.attackM1(target, vfx, cb);
    assert.notEqual(attacker.comboStep, 1);
    match.step();
  }
  assert.equal(contacts.length, 10);
  assert.ok(target.canAct());
});

test('Sasuke cannot keep a target locked indefinitely with repeated paid Dash Cancels', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.stormGauge = 100;
  target.position.z = target.arenaRadius - 0.4;
  attacker.position.z = target.position.z - 2;
  attacker.attackM1(target, vfx, cb);
  let paidDashes = 0;
  let recovery = false;
  for (let frame = 0; frame < 560 && !recovery; frame++) {
    match.step();
    recovery = contacts.length > 0 && (target.canAct() || (target.invulnTimer > 0 && target.state === 'knockdown'));
    if (recovery) break;
    if (attacker.comboStep === 2 && attacker.canComboCancel('dash')) {
      const meter = attacker.stormGauge;
      attacker.dash(new Vector3(), target, vfx, cb);
      assert.equal(attacker.stormGauge, meter - 10);
      paidDashes++;
    } else if (attacker.canComboCancel('m1')) {
      attacker.attackM1(target, vfx, cb);
    }
  }
  assert.ok(paidDashes >= 2);
  assert.equal(recovery, true);
  assert.equal(contacts.length, 20);
  assert.equal(target.state, 'knockdown');
  assert.ok(target.invulnTimer > 0);
});

test('Sasuke snapshot carries Insight and the current starter to the Guest', () => {
  const { attacker, target, vfx, cb } = makeMatch(undefined, 'neutral', true, 'sasuke');
  const guest = makeMatch(undefined, 'neutral', true, 'sasuke').attacker;
  const game = Object.assign(Object.create(BattleGame.prototype), { guestP1TargetPos: new Vector3() });
  attacker.setBlocking(true);
  attacker.receiveHit(target, 48, new Vector3(), false, vfx, cb);
  const apply = () => {
    game.applySnapshot(guest, JSON.parse(JSON.stringify(game.captureSnapshot(attacker))), true);
    guest.updateGuestVisuals(tick, game.guestP1TargetPos, game.guestP1TargetYaw);
  };
  apply();
  assert.equal(guest.insightRemaining, 3);
  assert.equal(guest.rig.insightEyes.visible, true);
  attacker.setBlocking(false);
  attacker.attackM1(target, vfx, cb);
  apply();
  assert.equal(guest.insightRemaining, 0);
  assert.equal(guest.comboStepData().hits[0].id, 'predictiveSlash');
  attacker.prepareForRoundTransition(false);
  apply();
  assert.equal(guest.rig.insightEyes.visible, false);
});

test('Sasuke cannot cancel blocked or missed attacks and its finisher visuals expire', () => {
  for (const blocked of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, vfx, cb, contacts } = match;
    if (blocked) target.setBlocking(true, false);
    else target.position.z = 10;
    attacker.attackM1(target, vfx, cb);
    for (let frame = 0; frame < 37; frame++) {
      match.step();
      for (const cancel of ['m1', 'dash', 'skill', 'assist']) assert.equal(attacker.canComboCancel(cancel), false);
    }
    assert.equal(contacts.length, Number(blocked));
    if (blocked) assert.equal(contacts[0].blocked, true);
    vfx.spawnHebiFinisher(new Vector3(), 0, 2, true);
    vfx.spawnHebiFinisher(new Vector3(), 0, 2, false);
    const finisherMeshes = vfx.items.slice(-2).map(({ mesh }) => mesh);
    const disposables = new Set(finisherMeshes.flatMap(mesh =>
      mesh.children.flatMap(child => [child.geometry, child.material])));
    let releases = 0;
    for (const resource of disposables) resource.addEventListener('dispose', () => releases++);
    vfx.updateEffects(0.5);
    assert.equal(vfx.items.length, 0);
    assert.ok(finisherMeshes.every(mesh => !mesh.parent));
    assert.equal(releases, disposables.size);
  }
});

test('Sasuke gains one Insight on a parry, cannot refresh it, and spends it on an accepted starter', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  const incoming = () => attacker.receiveHit(target, 48, new Vector3(), false, vfx, cb);
  attacker.setBlocking(true, false);
  assert.equal(incoming(), 'blocked');
  assert.equal(attacker.insightRemaining, 0);
  run(match, 15);
  attacker.setBlocking(false);
  attacker.setBlocking(true);
  assert.equal(incoming(), 'parried');
  assert.equal(attacker.insightRemaining, 3);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.insightRemaining, 3);
  run(match, 25);
  attacker.setBlocking(false);
  attacker.setBlocking(true);
  const remaining = attacker.insightRemaining;
  assert.equal(incoming(), 'parried');
  assert.equal(attacker.insightRemaining, remaining);
  attacker.setBlocking(false);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.insightRemaining, 0);
  assert.equal(attacker.currentAttackStep.hits[0].id, 'predictiveSlash');
  assert.equal(attacker.predictiveM1, true);
  run(match, 12);
  assert.equal(contacts.at(-1).damage, FIGHTER_CONFIGS.sasuke.attackDamage);
});

test('Sasuke Insight expires and clears on reset while an unaffordable Ultimate leaves resources untouched', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb } = match;
  attacker.setBlocking(true);
  assert.equal(attacker.receiveHit(target, 48, new Vector3(), false, vfx, cb), 'parried');
  attacker.setBlocking(false);
  run(match, 179);
  assert.ok(attacker.insightRemaining > 0);
  run(match, 1);
  assert.equal(attacker.insightRemaining, 0);
  attacker.stormGauge = 49;
  assert.equal(attacker.activateUltimate(target, vfx, cb), false);
  assert.equal(attacker.stormGauge, 49);
  assert.deepEqual(attacker.skillCooldowns, [0, 0, 0, 0]);
  attacker.setBlocking(true);
  attacker.receiveHit(target, 48, new Vector3(), false, vfx, cb);
  attacker.prepareForRoundTransition(false);
  assert.equal(attacker.insightRemaining, 0);
});

test('Sasuke loses Insight on lethal chip and its shared rig resources dispose once', () => {
  const { attacker, target, vfx, cb } = makeMatch(undefined, 'neutral', true, 'sasuke');
  attacker.hp = 1;
  attacker.insightRemaining = 2;
  attacker.setBlocking(true, false);
  assert.equal(attacker.receiveHit(target, 48, new Vector3(), false, vfx, cb), 'blocked');
  assert.equal(attacker.hp, 0);
  assert.equal(attacker.insightRemaining, 0);
  const materials = new Set();
  const geometries = new Set();
  attacker.rig.root.traverse(node => {
    if (!node.isMesh) return;
    geometries.add(node.geometry);
    for (const material of [node.material].flat()) materials.add(material);
  });
  const releases = new Map();
  const resources = [...materials, ...geometries];
  for (const resource of resources) {
    resource.addEventListener('dispose', () => releases.set(resource, (releases.get(resource) ?? 0) + 1));
  }
  disposeObject3D(attacker.rig.root);
  for (const resource of resources) assert.equal(releases.get(resource) ?? 0, resource.userData.__sharedAsset ? 0 : 1);
});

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

test('Hebi Chidori resolves the approved charge boundaries, Insight margin and auto release', () => {
  const cases = [
    [26, false, 'quick', 87], [27, false, 'quick', 87], [44, false, 'quick', 87],
    [45, false, 'perfect', 112], [63, false, 'perfect', 112], [64, false, 'full', 134],
    [40, true, 'perfect', 112], [69, true, 'perfect', 112], [70, true, 'full', 134],
    [114, false, 'full', 134],
  ];
  for (const [frames, insight, tier, damage] of cases) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, cb, vfx, contacts } = match;
    attacker.insightRemaining = insight ? 3 : 0;
    assert.equal(attacker.useSkill(0, target, vfx, cb, true), true);
    run(match, frames);
    assert.equal(contacts.length, 0, String(frames));
    if (frames < 114) assert.equal(attacker.releaseSkill(0), true);
    else assert.equal(attacker.chargeStatus, undefined);
    assert.equal(attacker.activeSkillCast.boost, tier);
    run(match, 12);
    assert.equal(contacts[0]?.damage ?? 0, damage);
    assert.equal(attacker.skillCooldowns[0] > 0, !!tier);
    if (tier) assert.equal(attacker.insightRemaining, 0);
  }
});

test('Hebi Chidori walks at capped speed, can be interrupted, and respects ordinary guard', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.useSkill(0, target, vfx, cb, true);
  for (let frame = 0; frame < 26; frame++) {
    attacker.move(new Vector3(-1, 0, 0), tick, target, true);
    match.step();
  }
  assert.ok(attacker.position.x < -0.2);
  assert.ok(attacker.velocity.length() < attacker.config.moveSpeed * 0.34);
  assert.equal(attacker.invulnTimer, 0);
  assert.equal(attacker.receiveHit(target, 42, new Vector3(), false, vfx, cb), 'hit');
  assert.equal(attacker.releaseSkill(0), false);
  run(match, 75);
  assert.equal(contacts.length, 1);
  assert.equal(attacker.skillCooldowns[0], 0);

  const guarded = makeMatch(undefined, 'neutral', true, 'sasuke');
  guarded.target.setBlocking(true, false);
  guarded.attacker.useSkill(0, guarded.target, guarded.vfx, guarded.cb);
  run(guarded, 61);
  assert.equal(guarded.contacts.length, 1);
  assert.equal(guarded.contacts[0].blocked, true);
  assert.equal(guarded.attacker.canComboCancel('m1'), false);
});

test('CPU Hebi fits Quick Chidori into Itadori hitstun and skips an already closing window', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke', 'itadori');
  const { attacker, target, vfx, cb, contacts } = match;
  const ai = new FighterAI('hard', () => 0);
  ai.decisionTimer = 0;
  ai.skillBreathTimer = 0;
  target.position.z = 4.2;
  target.state = 'hitstun';
  target.stateTimer = 0.27;
  assert.ok(rankAvailableSkills(attacker, target, 4.2, [], undefined, observeOpponent(target, 0.15))
    .every(choice => choice.slot !== 0));
  target.stateTimer = 0.50;
  ai.update(tick, attacker, target, vfx, cb);
  assert.equal(attacker.activeSkillId, 'hebi_chidori');
  for (let i = 0; i < 40 && contacts.length === 0; i++) {
    assert.equal(target.canAct(), false);
    match.step();
  }
  assert.equal(contacts[0]?.damage, Math.round(87 * (target.config.damageTakenMult ?? 1)));
});

test('CPU Hebi reserves Serpent Rush for space or enough time to summon it', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke', 'itadori');
  const { attacker, target } = match;
  const serpentAvailable = (distance, phaseAge = 0) =>
    rankAvailableSkills(attacker, target, distance, [], undefined, observeOpponent(target, phaseAge))
      .some(choice => choice.slot === 2);
  assert.equal(serpentAvailable(5), false);
  assert.equal(serpentAvailable(10), true);
  target.state = 'hitstun';
  assert.equal(serpentAvailable(5, 0.17), false);
  assert.equal(serpentAvailable(5), true);
});

test('Hebi Quick Chidori fires on a tap and closes medium distance without turning through a sidestep', () => {
  for (const sidestep of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, vfx, cb, contacts } = match;
    target.position.z = 4.7;
    assert.equal(attacker.useSkill(0, target, vfx, cb, true), true);
    assert.equal(attacker.releaseSkill(0), true);
    run(match, 20);
    if (sidestep) target.position.x += 3;
    run(match, 8);
    assert.equal(attacker.releasedChargeTier, 'quick');
    assert.ok(attacker.position.z > 1.7);
    assert.equal(contacts[0]?.damage ?? 0, sidestep ? 0 : 87);
  }
});

test('Hebi Sharingan Punish links Predictive Slash, Uchiha Flow, buffered Quick Chidori and M1', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, cb, vfx, contacts } = match;
  attacker.setBlocking(true);
  assert.equal(attacker.receiveHit(target, 48, new Vector3(), false, vfx, cb), 'parried');
  attacker.setBlocking(false);
  startGroundM1Stage(match, 2);
  run(match, 30);
  assert.equal(attacker.useSkill(0, target, vfx, cb, true), true);
  assert.equal(attacker.pendingCancelKind, 'skill');
  for (let frame = 0; frame < 45 && attacker.chargeWindow !== 'quick'; frame++) {
    match.step();
    assert.equal(target.canAct(), false);
  }
  assert.equal(attacker.chargeWindow, 'quick');
  assert.equal(attacker.releaseSkill(0), true);
  for (let frame = 0; frame < 40 && !attacker.canComboCancel('m1'); frame++) {
    match.step();
    assert.equal(target.canAct(), false);
  }
  assert.equal(attacker.releasedChargeTier, 'quick');
  assert.ok(attacker.canComboCancel('m1'));
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.comboStep, 1);
  for (let frame = 0; frame < 16 && contacts.length < 7; frame++) {
    match.step();
    assert.equal(target.canAct(), false);
  }
  assert.equal(contacts.length, 7);
  assert.equal(contacts.reduce((sum, hit) => sum + hit.damage, 0), 248);
});

test('Hebi Host resolves charge start and release while the Guest follows snapshot state', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, cb, vfx, contacts } = match;
  const guest = makeMatch(undefined, 'neutral', true, 'sasuke').attacker;
  const game = Object.assign(Object.create(BattleGame.prototype), {
    running: true, matchMode: 'online_host', p1: target, p2: attacker, combatCallbacks: cb, vfx,
    remoteMoveVec: new Vector3(), guestP2TargetPos: new Vector3(), roundTransitionTimer: 0,
  });
  const send = action => game.handleNetMessage({ type: 'guest_input', moveX: 0, moveZ: 0, blocking: false, action });
  const sync = () => game.applySnapshot(guest, JSON.parse(JSON.stringify(game.captureSnapshot(attacker))), false);
  send({ kind: 'skill', slot: 0, hold: true });
  run(match, 46);
  sync();
  assert.equal(guest.chargeWindow, 'perfect');
  assert.equal(contacts.length, 0);
  send({ kind: 'skill_release', slot: 0 });
  send({ kind: 'skill_release', slot: 0 });
  sync();
  assert.equal(guest.chargeWindow, undefined);
  assert.equal(guest.releasedChargeTier, 'perfect');
  assert.equal(guest.skillCooldowns[0], 9.5);
  run(match, 30);
  assert.deepEqual(contacts.map(contact => contact.damage), [112]);
  guest.updateGuestVisuals(tick, game.guestP2TargetPos, game.guestP2TargetYaw);
  assert.equal(guest.hp, guest.maxHp);
});

test('Hebi Shuriken Barrage emits two straight waves with a per-cast contact and stagger cap', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  const spentContacts = [];
  vfx.onFxSpawn = effect => {
    if (effect.fx === 'sparks' && effect.scale === 6 && effect.color === attacker.config.skills[1].color) spentContacts.push(effect);
  };
  attacker.insightRemaining = 3;
  attacker.useSkill(1, target, vfx, cb);
  run(match, 15);
  assert.equal(vfx.projectiles.length, 3);
  run(match, 8);
  assert.equal(vfx.projectiles.length, 6);
  assert.ok(vfx.projectiles.every(projectile => projectile.kind === 'hebi_shuriken'));
  const aim = vfx.projectiles.map(projectile => projectile.velocity.clone());
  const stepProjectiles = projectileTick(match);
  stepProjectiles();
  for (const projectile of vfx.projectiles) assert.ok(aim.some(velocity => velocity.equals(projectile.velocity)));
  for (let frame = 0; frame < 70; frame++) { match.step(); stepProjectiles(); }
  assert.equal(contacts.length, 3);
  assert.ok(spentContacts.length > 0);
  assert.ok(contacts.reduce((sum, hit) => sum + hit.damage, 0) <= 63);
  assert.ok(attacker.insightRemaining > 0);
  assert.equal(vfx.projectiles.length, 0);
});

test('Hebi Shuriken reaches its contact cap at medium range and lands both central shots at long range', () => {
  for (const [distance, count] of [[8, 3], [18, 2]]) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, vfx, cb, contacts } = match;
    target.position.z = distance;
    assert.equal(attacker.useSkill(1, target, vfx, cb), true);
    const advanceProjectiles = projectileTick(match);
    for (let frame = 0; frame < 85; frame++) { match.step(); advanceProjectiles(); }
    assert.deepEqual(contacts.map(hit => hit.damage), Array(count).fill(21), String(distance));
  }
});

test('Hebi Shuriken resumes the third M1 after a confirmed conversion from Uchiha Flow', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  startGroundM1Stage(match, 2);
  for (let frame = 0; frame < 63 && !attacker.canComboCancel('skill'); frame++) match.step();
  assert.equal(attacker.useSkill(1, target, vfx, cb), true);
  const stepProjectiles = projectileTick(match);
  for (let frame = 0; frame < 47 && !attacker.canComboCancel('m1'); frame++) { match.step(); stepProjectiles(); }
  assert.ok(attacker.canComboCancel('m1'));
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.comboStep, 3);
  for (let frame = 0; frame < 100 && !attacker.canComboCancel('m1'); frame++) { match.step(); stepProjectiles(); }
  assert.ok(attacker.canComboCancel('m1'));
  attacker.attackM1(target, vfx, cb, 'up');
  run(match, 35);
  assert.equal(attacker.comboStep, 4);
  assert.equal(attacker.comboRoute, 'up');
  assert.ok(contacts.length >= 11);
  assert.equal(contacts.reduce((sum, hit) => sum + hit.damage, 0), 297);
});

test('Hebi Serpent Rush moves a real hitbox, stops at the wall and cannot exceed three contacts', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.z = 5;
  attacker.useSkill(2, target, vfx, cb);
  run(match, 21);
  assert.equal(attacker.position.z, 0);
  assert.equal(contacts.length, 0);
  for (let i = 0; i < 80 && contacts.length < 3; i++) match.step();
  assert.equal(contacts.length, 3);
  assert.deepEqual(contacts.map(hit => hit.damage), [56, 34, 22]);
  assert.ok(attacker.position.z > 4);
  assert.equal(attacker.skillMotionActive, false);
  for (let i = 0; i < 36 && !attacker.canAct(); i++) match.step();
  assert.equal(attacker.canAct(), true);
  assert.equal(target.canAct(), false);
  for (let i = 0; i < 70 && !target.canAct(); i++) match.step();
  target.setBlocking(true, false);
  assert.equal(target.isBlocking, true);

  const rim = makeMatch(undefined, 'neutral', true, 'sasuke');
  rim.attacker.position.z = rim.attacker.arenaRadius - 2;
  rim.target.position.z = rim.attacker.arenaRadius - 1.21;
  rim.target.position.y = 18;
  rim.target.onGround = false;
  rim.attacker.useSkill(2, rim.target, rim.vfx, rim.cb);
  run(rim, 53);
  assert.equal(rim.attacker.skillMotionActive, false);
  assert.ok(rim.attacker.position.length() <= rim.attacker.arenaRadius - 1.2 + 1e-8);
});

test('Hebi Great Dragon Barrage keeps its full three-shot timing as support and only the fighter prepares the atmosphere', () => {
  for (const assisting of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, vfx, cb } = match;
    target.position.z = 16;
    if (assisting) attacker.startAssistAction(target);
    else attacker.useSkill(3, target, vfx, cb);
    run(match, 27);
    assert.equal(vfx.projectiles.length, 0);
    assert.equal(attacker.atmosphericPreparation, 0);
    run(match, 23);
    assert.equal(vfx.projectiles.length, 3);
    assert.ok(vfx.projectiles.every(projectile => projectile.kind === 'hebi_dragon' &&
      projectile.damage === FIGHTER_CONFIGS.sasuke.skills[3].damage && !!projectile.assist === assisting));
    assert.equal(attacker.atmosphericPreparation > 19, !assisting);
    run(match, 1200);
    assert.equal(attacker.atmosphericPreparation, 0);
  }
});

test('Hebi dragons obey scaling across three contacts and interruption before the first shot leaves no preparation', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  target.hitsTakenInCombo = 4;
  target.state = 'hitstun';
  target.stateTimer = 3;
  attacker.useSkill(3, target, vfx, cb);
  const stepProjectiles = projectileTick(match);
  for (let frame = 0; frame < 100; frame++) { match.step(); stepProjectiles(); }
  assert.deepEqual(contacts.map(hit => hit.damage), [53, 46, 38]);

  const interrupted = makeMatch(undefined, 'neutral', true, 'sasuke');
  const other = interrupted.attacker;
  other.useSkill(3, interrupted.target, interrupted.vfx, interrupted.cb);
  run(interrupted, 25);
  other.receiveHit(interrupted.target, 40, new Vector3(), false, interrupted.vfx, interrupted.cb);
  run(interrupted, 65);
  assert.equal(interrupted.vfx.projectiles.length, 0);
  assert.equal(other.atmosphericPreparation, 0);
});

test('Hebi Assist summons the full signature from height for one charge', () => {
  const match = makeMatch(undefined, 'neutral', true, 'itadori');
  const { attacker, target, vfx, cb } = match;
  const assist = new Fighter(0, FIGHTER_CONFIGS.sasuke, new Scene(), new Vector3());
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1: attacker, p2: target, vfx, combatCallbacks: cb, showToast: noOp, roundTransitionTimer: 0,
    assistFighters: [assist, null], assistCharges: [2, 2], assistActiveTimers: [0, 0],
  });
  attacker.position.y = 20;
  assert.equal(game.summonAssist(0), true);
  assert.equal(game.assistCharges[0], 1);
  for (let frame = 0; frame < 130; frame++) game.updateAssists(tick);
  assert.equal(vfx.projectiles.filter(projectile => projectile.kind === 'hebi_dragon').length, 3);
  assert.equal(assist.atmosphericPreparation, 0);
});

function awakenHebi(match) {
  match.attacker.stormGauge = 100;
  assert.equal(match.attacker.activateAwakening(match.vfx, match.cb), true);
  run(match, 62);
}

test('Hebi uses one ultimate command for Manda in base and Kirin during Awakening', () => {
  for (const awakened of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    if (awakened) awakenHebi(match);
    const { attacker, target, vfx, cb, contacts } = match;
    if (!awakened) {
      attacker.stormGauge = 49;
      assert.equal(attacker.activateUltimate(target, vfx, cb), false);
      attacker.stormGauge = 100;
      attacker.atmosphericPreparation = 20;
    }
    assert.equal(attacker.activateUltimate(target, vfx, cb, awakened ? 'standard' : 'maximum'), false);
    let scenes = 0;
    cb.onCinematic = () => { scenes++; };
    assert.equal(attacker.activateUltimate(target, vfx, cb), true);
    assert.equal(attacker.stormGauge, awakened ? 0 : 50);
    assert.equal(attacker.awakened, false);
    run(match, awakened ? 52 : 40);
    assert.equal(contacts.length, 1);
    assert.equal(scenes, Number(awakened));
    if (awakened) {
      run(match, 120);
      assert.equal(contacts.length, 2);
      assert.equal(target.state, 'knockdown');
    } else {
      assert.ok(target.velocity.y > 0);
    }
  }
});

test('Legacy Kirin key does not override the single Ultimate binding', () => {
  let stored;
  globalThis.localStorage = {
    getItem: () => stored,
    setItem: (_key, value) => { stored = value; },
  };
  try {
    stored = JSON.stringify({ grab: 'KeyU', ultimateMaximum: 'KeyU' });
    const migrated = loadKeybinds();
    assert.equal(migrated.grab, 'KeyU');
    assert.equal(migrated.ultimate, 'KeyR');
    assert.equal(migrated.ultimateMaximum, undefined);
    saveKeybinds({ ...migrated, ultimate: 'KeyJ' });
    assert.equal(loadKeybinds().ultimate, 'KeyJ');
  } finally {
    delete globalThis.localStorage;
  }
});

test('Hebi Ultimate effects release their scene objects on expiry and practice reset', () => {
  const scene = new Scene();
  const vfx = new VfxManager(scene);
  const spawn = () => {
    vfx.spawnMandaEmerge(new Vector3(), 0, 3.1);
    vfx.spawnHebiEiso(new Vector3(), 0, 7.6);
    vfx.spawnKirinStorm(new Vector3(), new Vector3(0, 0, 3), 1.875, true);
  };
  const initialObjects = scene.children.length;
  spawn();
  assert.equal(scene.children.length, initialObjects + 3);
  vfx.updateEffects(2);
  assert.equal(scene.children.length, initialObjects);
  spawn();
  vfx.clear();
  assert.equal(scene.children.length, initialObjects);
});

test('Hebi Manda marks a fixed position and its bite can miss, be blocked or be parried', () => {
  for (const defense of ['dodge', 'block', 'parry']) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, vfx, cb, contacts } = match;
    target.position.z = 10;
    attacker.stormGauge = 100;
    attacker.insightRemaining = 4;
    assert.equal(attacker.activateUltimate(target, vfx, cb), true);
    const mark = attacker.mandaMark.clone();
    assert.equal(attacker.skillStartup, 0.65);
    run(match, 26);
    if (defense === 'dodge') target.position.x = 8;
    if (defense === 'block') target.setBlocking(true);
    assert.ok(attacker.mandaMark.equals(mark));
    run(match, 9);
    if (defense === 'parry') target.setBlocking(true);
    run(match, 6);
    assert.equal(attacker.mandaMark, undefined);
    assert.equal(attacker.stormGauge, 50);
    assert.ok(attacker.insightRemaining > 0);
    if (defense === 'dodge') assert.equal(contacts.length, 0);
    else assert.equal(contacts[0][defense === 'block' ? 'blocked' : 'parried'], true);
  }
});

test('Hebi Kirin consumes atmosphere only on confirmation and adds ten percent to its two contacts', () => {
  for (const outcome of ['normal', 'prepared', 'block', 'miss', 'interrupt']) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    awakenHebi(match);
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.atmosphericPreparation = outcome === 'normal' ? 0 : 20;
    if (outcome === 'miss') target.position.z = 14;
    let scenes = 0;
    cb.onCinematic = () => { scenes++; };
    assert.equal(attacker.activateUltimate(target, vfx, cb, 'maximum'), true);
    assert.equal(attacker.skillStartup, 0.52);
    if (outcome === 'block') target.setBlocking(true);
    if (outcome === 'interrupt') assert.equal(attacker.receiveHit(target, 24, new Vector3(), false, vfx, cb), 'hit');
    run(match, 33);
    if (outcome === 'normal' || outcome === 'prepared') {
      assert.equal(scenes, 1, outcome);
      assert.equal(attacker.atmosphericPreparation, 0, outcome);
      assert.equal(contacts.length, 1, outcome);
      run(match, 100);
      assert.equal(contacts.length, 1, outcome);
      run(match, 18);
      assert.equal(contacts.length, 2, outcome);
      assert.equal(contacts.reduce((sum, contact) => sum + contact.damage, 0), outcome === 'prepared' ? 369 : 335);
    } else {
      assert.equal(scenes, 0, outcome);
      assert.ok(attacker.atmosphericPreparation > 0, outcome);
      assert.equal(attacker.stormGauge, 0, outcome);
    }
  }
});

test('Hebi Kirin can use the nominal startup from a clean M1 cancel', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  awakenHebi(match);
  const { attacker, target, vfx, cb } = match;
  startGroundM1Stage(match, 2);
  for (let i = 0; i < 75 && !attacker.canComboCancel('ultimate'); i++) match.step();
  assert.equal(attacker.canComboCancel('ultimate'), true);
  assert.equal(attacker.activateUltimate(target, vfx, cb, 'maximum'), true);
  assert.equal(attacker.skillStartup, 0.4);
  let scenes = 0;
  cb.onCinematic = () => { scenes++; };
  run(match, 25);
  assert.equal(scenes, 1);
});

test('Hebi can convert confirmed Shuriken recovery into Manda', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.stormGauge = 100;
  startGroundM1Stage(match, 2);
  for (let i = 0; i < 63 && !attacker.canComboCancel('skill'); i++) match.step();
  assert.equal(attacker.useSkill(1, target, vfx, cb), true);
  const stepProjectiles = projectileTick(match);
  for (let i = 0; i < 47 && !attacker.canComboCancel('ultimate'); i++) {
    match.step();
    stepProjectiles();
  }
  assert.equal(attacker.state, 'skill');
  assert.equal(attacker.canComboCancel('ultimate'), true);
  assert.equal(attacker.activateUltimate(target, vfx, cb), true);
  const previousContacts = contacts.length;
  run(match, 53);
  assert.equal(contacts.length, previousContacts + 1);
  assert.ok(target.velocity.y > 0);
});

test('Hebi Kirin deals reduced splash to an exposed assist inside its impact radius', () => {
  for (const inside of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    awakenHebi(match);
    const { attacker, target, vfx, cb } = match;
    const support = new Fighter(1, FIGHTER_CONFIGS.gojo, new Scene(), new Vector3());
    assert.equal(attacker.activateUltimate(target, vfx, cb, 'maximum'), true);
    run(match, 132);
    support.startAssistEntry(target, attacker);
    support.position.copy(target.position);
    support.position.x += inside ? 4 : 10;
    assert.equal(support.canInterruptAssist, true);
    for (let i = 0; i < 15; i++) {
      attacker.update(tick, vfx, cb, target, support);
      target.update(tick, vfx, cb, attacker);
    }
    assert.equal(target.maxHp - target.hp, 335);
    assert.equal(support.maxHp - support.hp, inside ? 151 : 0);
    assert.equal(support.canInterruptAssist, !inside);
  }
});

test('Hebi Resistant boss stays grounded for Manda and uses the short confirmed Kirin impact', () => {
  for (const selection of ['standard', 'maximum']) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    if (selection === 'maximum') awakenHebi(match);
    const { attacker, target, vfx, cb, contacts } = match;
    target.resistsControl = true;
    if (selection === 'standard') attacker.stormGauge = 100;
    attacker.atmosphericPreparation = 20;
    attacker.towerFighterEffects = getTowerFighterModifier('sasuke', 'heavenly_wrath').fighterEffects;
    let scenes = 0;
    cb.onCinematic = () => { scenes++; };
    assert.equal(attacker.activateUltimate(target, vfx, cb, selection), true);
    run(match, selection === 'standard' ? 45 : 55);
    assert.equal(scenes, 0);
    assert.equal(target.onGround, true);
    assert.equal(target.state, 'hitstun');
    assert.equal(target.groundSlamPending, false);
    assert.equal(contacts.reduce((damage, hit) => damage + hit.damage, 0), selection === 'standard' ? 225 : 419);
  }
});

test('Hebi Resistant boss takes the Cursed Predator wing hit once without capture', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  awakenHebi(match);
  target.resistsControl = true;
  assert.equal(attacker.useSkill(2, target, vfx, cb), true);
  for (let i = 0; i < 115; i++) {
    match.step();
    assert.notEqual(target.state, 'captured');
  }
  assert.equal(contacts.length, 1);
  assert.equal(target.position.y, 0);
});

test('Hebi Serpent Rush limits resistant bosses to two grounded contacts', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  target.resistsControl = true;
  assert.equal(attacker.useSkill(2, target, vfx, cb), true);
  run(match, 140);
  assert.equal(contacts.length, 2);
  assert.equal(target.position.y, 0);
});

test('Hebi Adaptive Predator prioritizes base fire and saves Rebirth for safe openings', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb } = match;
  target.position.z = 14;
  assert.equal(rankAvailableSkills(attacker, target, 14, []).at(0)?.skill.id, 'hebi_dragon_barrage');
  awakenHebi(match);
  attacker.hp = attacker.maxHp * 0.5;
  const ai = new FighterAI('expert', () => 0);
  assert.equal(rankAvailableSkills(attacker, target, 14, []).at(0)?.skill.id, 'hebi_rebirth');
  target.state = 'dash';
  assert.ok(rankAvailableSkills(attacker, target, 14, []).every(choice => choice.skill.id !== 'hebi_rebirth'));
  target.state = 'idle';
  const missingHp = attacker.maxHp - attacker.hp;
  attacker.towerFighterEffects = getTowerFighterModifier('sasuke', 'serpent_vitality').fighterEffects;
  ai.update(2.1, attacker, target, vfx, cb);
  assert.equal(attacker.activeSkillId, 'hebi_rebirth');
  run(match, 203);
  assert.equal(attacker.hp, attacker.maxHp - missingHp + attacker.maxHp * 0.12);
  assert.equal(attacker.useSkill(1, target, vfx, cb), false);
});

test('Hebi Adaptive Predator sets up aerial Descent only on an advanced awakened profile', () => {
  for (const [difficulty, awakened, launches] of [
    ['normal', true, false], ['expert', false, false], ['expert', true, true],
  ]) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, vfx, cb } = match;
    if (awakened) awakenHebi(match);
    target.position.z = 14;
    const ai = new FighterAI(difficulty, () => 0.5);
    ai.update(2.1, attacker, target, vfx, cb);
    assert.equal(!attacker.onGround, launches, difficulty);
    if (launches) {
      run(match, 5);
      ai.update(0.5, attacker, target, vfx, cb);
      assert.equal(attacker.activeSkillId, 'hebi_descent');
    }
  }
});

test('Hebi uses a Multiverse palette in both forms with the original combat data', () => {
  const scene = new Scene();
  const classic = new Fighter(0, FIGHTER_CONFIGS.sasuke, scene, new Vector3());
  const recolored = new Fighter(1, FIGHTER_CONFIGS.sasuke, scene, new Vector3(0, 0, 5), 'default', {
    head: null, torso: null, body: null, weapon: null, palette: 'mv_palette_amethyst',
  });
  assert.notDeepEqual(recolored.rig.paletteChannels, classic.rig.paletteChannels);
  for (const fighter of [classic, recolored]) {
    fighter.awakened = true;
    fighter.rig.setAwakened(true);
  }
  assert.notDeepEqual(recolored.rig.paletteChannels, classic.rig.paletteChannels);
  assert.equal(recolored.maxHp, classic.maxHp);
  assert.equal(recolored.hurtboxScale, classic.hurtboxScale);
  assert.equal(recolored.activeSkills, classic.activeSkills);
});

test('Hebi front hair covers the upper forehead in both forms', () => {
  const rig = buildFighterRig('sasuke', 1);
  for (const awakened of [false, true]) {
    rig.setAwakened(awakened);
    rig.root.updateMatrixWorld(true);
    const hair = rig.root.getObjectByName('hebi-base-hair');
    const front = hair.parent.localToWorld(new Vector3(0, 0.16, 0.8));
    const back = hair.parent.localToWorld(new Vector3(0, 0.16, 0));
    const ray = new Raycaster(front, back.sub(front).normalize());
    const hit = ray.intersectObject(hair)[0];
    assert.ok(hair.visible && hit);
    assert.ok(hair.parent.worldToLocal(hit.point).z > 0.25);
  }
  disposeObject3D(rig.root);
});

test('Hebi tower effects apply to combat events and leave assist fire at its default radius', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb } = match;
  attacker.towerFighterEffects = getTowerFighterModifier('sasuke', 'uchiha_reflexes').fighterEffects;
  attacker.setBlocking(true);
  assert.equal(attacker.receiveHit(target, 48, new Vector3(), false, vfx, cb), 'parried');
  assert.equal(attacker.insightRemaining, 5);
  attacker.setBlocking(false);
  attacker.towerFighterEffects = getTowerFighterModifier('sasuke', 'dragons_breath').fighterEffects;
  fireHebiDragon(attacker, vfx, 0, 30, false);
  fireHebiDragon(attacker, vfx, 0, 30, true);
  const radius = attacker.config.skills[3].projectileRadius;
  assert.deepEqual(vfx.projectiles.map(projectile => projectile.radius), [radius * 1.2, radius]);
});

test('Hebi tower increases Perfect Chidori and base-form combat Storm at their source', () => {
  for (const [modifier, expected] of [[undefined, 112], ['perfect_lightning', 129]]) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.towerFighterEffects = getTowerFighterModifier('sasuke', modifier)?.fighterEffects;
    assert.equal(attacker.useSkill(0, target, vfx, cb, true), true);
    run(match, 48);
    assert.equal(attacker.chargeWindow, 'perfect');
    assert.equal(attacker.releaseSkill(0), true);
    run(match, 16);
    assert.equal(contacts.at(-1).damage, expected);
  }
  for (const awakened of [false, true]) {
    const { attacker, target, vfx, cb } = makeMatch(undefined, 'neutral', true, 'sasuke');
    attacker.awakened = awakened;
    attacker.towerFighterEffects = getTowerFighterModifier('sasuke', 'curse_amplification').fighterEffects;
    attacker.setBlocking(true);
    assert.equal(attacker.receiveHit(target, 48, new Vector3(), false, vfx, cb), 'parried');
    assert.equal(attacker.stormGauge, awakened ? 0 : 18 * 1.2);
  }
});

test('Hebi Guest restores one Kirin storm after reconnect without replaying damage', () => {
  const { attacker, target } = makeMatch(undefined, 'neutral', true, 'sasuke');
  const scene = new Scene();
  const vfx = new VfxManager(scene);
  const guest = Object.assign(Object.create(BattleGame.prototype), {
    p1: attacker, p2: target, vfx, hud: {}, guestP1TargetPos: new Vector3(), guestP2TargetPos: target.position.clone(),
  });
  for (const remaining of [4.4, 2.4]) {
    guest.restoreKirinCinematic({ slot: 0, duration: 7.5, remaining, prepared: true });
    assert.equal(guest.cinematicTimer, remaining);
    assert.equal(scene.children.filter(node => node.name === 'hebi-kirin-storm').length, 1);
    assert.equal(target.hp, target.maxHp);
  }
  guest.restoreKirinCinematic(undefined);
  assert.equal(guest.cinematicTimer, 0);
  assert.equal(scene.children.some(node => node.name === 'hebi-kirin-storm'), false);
});

test('latent inputs and stale channel callbacks cannot cross a P2P reconnect', async () => {
  const makeConnection = () => {
    const handlers = new Map();
    const messages = [];
    return {
      messages,
      on: (event, callback) => handlers.set(event, callback),
      emit: (event, payload) => handlers.get(event)(payload),
      send: message => messages.push(message),
    };
  };
  const net = new NetManager();
  const oldConnection = makeConnection();
  const newConnection = makeConnection();
  const received = [];
  const statuses = [];
  net.onMessage = message => received.push(message);
  net.onStatus = message => statuses.push(message);
  net.simulatedLatencyMs = 35;
  net.setupConnection(oldConnection);
  net.connected = true;
  const input = { type: 'guest_input', moveX: 0, moveZ: 0, blocking: false,
    action: { kind: 'ultimate', selection: 'maximum' } };
  net.send(input);
  net.setupConnection(newConnection);
  oldConnection.emit('open');
  oldConnection.emit('data', input);
  oldConnection.emit('error', { message: 'stale' });
  const sync = { type: 'reconnect_ack' };
  net.send(sync);
  newConnection.emit('data', sync);
  await new Promise(resolve => setTimeout(resolve, 45));
  assert.deepEqual(oldConnection.messages, []);
  assert.deepEqual(newConnection.messages, [sync]);
  assert.deepEqual(received, [sync]);
  assert.deepEqual(statuses, []);
});

test('Hebi Guest snapshots apply Serpent Rebirth healing exactly once', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb } = match;
  const replica = makeMatch(undefined, 'neutral', true, 'sasuke').attacker;
  const game = Object.assign(Object.create(BattleGame.prototype), { guestP1TargetPos: new Vector3() });
  awakenHebi(match);
  attacker.hp = attacker.maxHp * 0.6;
  assert.equal(attacker.useSkill(1, target, vfx, cb), true);
  run(match, 38);
  const before = JSON.parse(JSON.stringify(game.captureSnapshot(attacker)));
  game.applySnapshot(replica, before, true);
  assert.equal(replica.hp, before.hp);
  assert.equal(replica.hebi.rebirthUsed, true);
  run(match, 170);
  const healed = JSON.parse(JSON.stringify(game.captureSnapshot(attacker)));
  assert.ok(healed.hp > before.hp);
  for (let i = 0; i < 3; i++) game.applySnapshot(replica, healed, true);
  assert.equal(replica.hp, healed.hp);
});

test('Hebi Ultimates carry remote input, targeting and Kirin capture in Host snapshots', () => {
  for (const selection of ['standard', 'maximum']) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    if (selection === 'maximum') awakenHebi(match);
    const { attacker, target, vfx, cb } = match;
    const guest = makeMatch(undefined, 'neutral', true, 'sasuke').attacker;
    const game = Object.assign(Object.create(BattleGame.prototype), {
      running: true, matchMode: 'online_host', p1: target, p2: attacker, combatCallbacks: cb, vfx,
      remoteMoveVec: new Vector3(), roundTransitionTimer: 0, guestP2TargetPos: new Vector3(),
    });
    const fx = [];
    vfx.onFxSpawn = effect => fx.push(effect.fx);
    if (selection === 'standard') attacker.stormGauge = 100;
    attacker.atmosphericPreparation = 20;
    game.handleNetMessage(JSON.parse(JSON.stringify({
      type: 'guest_input', moveX: 0, moveZ: 0, blocking: false, action: { kind: 'ultimate', selection },
    })));
    const sync = () => game.applySnapshot(guest, JSON.parse(JSON.stringify(game.captureSnapshot(attacker))), false);
    sync();
    assert.equal(guest.activeSkillId, selection === 'standard' ? 'hebi_manda' : 'hebi_kirin');
    assert.equal(guest.stormGauge, selection === 'standard' ? 50 : 0);
    if (selection === 'standard') assert.ok(guest.mandaMark.equals(attacker.mandaMark));
    else assert.equal(guest.mandaMark, undefined);
    run(match, 53);
    sync();
    assert.equal(guest.mandaMark, undefined);
    if (selection === 'standard') {
      assert.equal(fx.filter(effect => effect === 'hebi_manda').length, 1);
      assert.equal(fx.includes('kirin_storm'), false);
      assert.ok(guest.atmosphericPreparation > 0);
    } else {
      assert.equal(fx.filter(effect => effect === 'hebi_eiso').length, 1);
      assert.equal(fx.filter(effect => effect === 'kirin_storm').length, 1);
      assert.equal(guest.atmosphericPreparation, 0);
      assert.equal(game.captureSnapshot(target).state, 'captured');
    }
  }
});

test('Hebi Curse Mark scales from 50 to 100 and awakening replaces the bonuses and resets all cooldowns', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb } = match;
  attacker.stormGauge = 49;
  assert.equal(attacker.damageMult, 1);
  assert.equal(attacker.speedMult, 1);
  attacker.stormGauge = 75;
  assert.equal(attacker.damageMult, 1.04);
  assert.equal(attacker.speedMult, 1.025);
  attacker.stormGauge = 100;
  assert.equal(attacker.damageMult, 1.08);
  assert.equal(attacker.speedMult, 1.05);
  attacker.skillCooldowns = [4, 8, 12, 16];
  attacker.atmosphericPreparation = 19;
  awakenHebi(match);
  assert.deepEqual(attacker.skillCooldowns, [0, 0, 0, 0]);
  assert.equal(attacker.damageMult, 1.1);
  assert.equal(attacker.speedMult, 1.12);
  assert.ok(attacker.atmosphericPreparation > 17);
  assert.equal(attacker.activeSkills[0].id, 'hebi_onyx');
  assert.equal(attacker.canAffordUltimate(), true);
  attacker.awakeningTimer = tick;
  run(match, 1);
  assert.equal(attacker.activeSkills[0].id, 'hebi_chidori');
  assert.equal(attacker.rig.root.getObjectByName('hebi-wing-left').visible, false);
  assert.ok(attacker.atmosphericPreparation > 17);
});

test('Hebi awakened M1 has 12/11/12 contacts and Cursed Ascension uses the Wing Dash allowance', () => {
  for (const route of ['neutral', 'up', 'down']) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, vfx, cb, contacts } = match;
    awakenHebi(match);
    startGroundM1Stage(match, 4, route);
    const expected = route === 'up' ? 11 : 12;
    for (let i = 0; i < 70 && contacts.length < expected; i++) match.step();
    assert.equal(contacts.length, expected, route);
    assert.equal(attacker.comboRoute, route);
    if (route === 'up') {
      for (let i = 0; i < 25 && !attacker.canComboCancel('dash'); i++) match.step();
      assert.ok(attacker.canComboCancel('dash'));
      const stormBeforeDash = attacker.stormGauge;
      assert.equal(stormBeforeDash, 0);
      attacker.dash(new Vector3(), target, vfx, cb);
      assert.equal(attacker.stormGauge, stormBeforeDash);
      assert.equal(attacker.wingDashActive, true);
      assert.equal(attacker.hebi.wingDashSpent, true);
      assert.equal(attacker.invulnTimer, 0);
      for (let i = 0; i < 25 && !attacker.canComboCancel('m1'); i++) match.step();
      assert.ok(attacker.canComboCancel('m1'));
    } else if (route === 'down') {
      assert.equal(target.state, 'knockdown');
    }
  }
});

test('Hebi wings cap glide at two seconds and recharge only on a physical landing', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb } = match;
  awakenHebi(match);
  attacker.position.y = 15;
  attacker.onGround = false;
  attacker.state = 'jump';
  attacker.dash(new Vector3(1, 0, 0), target, vfx, cb, 1);
  assert.equal(attacker.wingDashActive, true);
  assert.equal(attacker.invulnTimer, 0);
  attacker.glideHeld = true;
  run(match, 53);
  assert.equal(attacker.state, 'jump');
  assert.equal(attacker.onGround, false);
  attacker.dash(new Vector3(1, 0, 0), target, vfx, cb, 1);
  assert.equal(attacker.state, 'jump');
  let frames = 0;
  while (attacker.onGround === false && frames++ < 155) match.step();
  assert.equal(attacker.onGround, true);
  assert.equal(attacker.hebi.wingDashSpent, false);
  assert.equal(attacker.hebi.glideRemaining, 2);
  attacker.jump();
  assert.equal(attacker.onGround, false);
  attacker.dash(new Vector3(1, 0, 0), target, vfx, cb, 1);
  assert.equal(attacker.wingDashActive, true);
});

test('Hebi Cursed Insight responds to actual whiff recovery and its lock survives consumption', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb } = match;
  awakenHebi(match);
  attacker.receiveHit(target, 43, new Vector3(), false, vfx, cb);
  assert.equal(attacker.insightRemaining, 0);
  run(match, 30);
  const close = target.position.clone();
  target.position.z = 12;
  target.attackM1(attacker, vfx, cb);
  for (let i = 0; i < 65 && target.actionRecovery <= 0; i++) match.step();
  assert.ok(target.actionRecovery > 0);
  target.position.copy(close);
  target.receiveHit(attacker, 24, new Vector3(), false, vfx, cb);
  assert.equal(attacker.insightRemaining, 0);
  // A real fighter action is required. Use a whiffed heavy starter's remaining recovery.
  target.state = 'idle';
  target.stateTimer = 0;
  target.position.z = 12;
  target.attackM1(attacker, vfx, cb);
  for (let i = 0; i < 65 && target.actionRecovery <= 0; i++) match.step();
  target.position.copy(close);
  attacker.attackM1(target, vfx, cb);
  run(match, 9);
  assert.ok(attacker.insightRemaining > 4.8);
  assert.ok(attacker.hebi.insightLock > 5.8);
  run(match, 44);
  assert.equal(attacker.useSkill(0, target, vfx, cb), true);
  assert.equal(attacker.insightRemaining, 0);
  run(match, 11);
  assert.equal(attacker.releasedChargeTier, 'quick');
  assert.equal(attacker.skillStartup, 0.12);
  for (let frame = 0; frame < 100 && !attacker.canAct(); frame++) match.step();
  assert.equal(attacker.canAct(), true);
  attacker.setBlocking(true);
  assert.equal(attacker.receiveHit(target, 48, new Vector3(), false, vfx, cb), 'parried');
  assert.equal(attacker.insightRemaining, 0);
});

test('Hebi Onyx confirms three ground hits or two air hits and cannot continue from guard', () => {
  for (const mode of ['ground', 'air', 'block', 'miss']) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, vfx, cb, contacts } = match;
    awakenHebi(match);
    if (mode === 'air') {
      attacker.position.y = target.position.y = 9;
      attacker.onGround = target.onGround = false;
      target.airSuspendTimer = 1.1;
    }
    if (mode === 'block') target.setBlocking(true, false);
    if (mode === 'miss') target.position.z = 12;
    assert.equal(attacker.useSkill(0, target, vfx, cb), true);
    run(match, 64);
    assert.equal(contacts.length, { ground: 3, air: 2, block: 1, miss: 0 }[mode], mode);
    if (mode === 'block') assert.ok(contacts[0].blocked);
    if (mode === 'air') assert.equal(target.state, 'knockdown');
    assert.equal(attacker.canComboCancel('m1'), false);
  }
});

test('Hebi Onyx holds a charge then lunges and confirms the sequence on release', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  awakenHebi(match);
  target.position.z = 4.5;
  attacker.towerFighterEffects = { perfectChargeDamageMult: 1.15 };
  assert.equal(attacker.useSkill(0, target, vfx, cb, true), true);
  run(match, 39);
  assert.equal(contacts.length, 0);
  assert.equal(attacker.position.z, 0);
  assert.equal(attacker.chargeWindow, 'perfect');
  assert.equal(attacker.releaseSkill(0), true);
  run(match, 45);
  assert.ok(attacker.position.z > 1.4);
  assert.equal(contacts.length, 3);
  assert.equal(contacts.reduce((total, hit) => total + hit.damage, 0), 171);
});

test('Hebi Serpent Rebirth reduces channel damage, heals within the cap and spends one use even when interrupted', () => {
  for (const interrupt of ['none', 'startup', 'heavy', 'grab']) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke', 'itadori');
    const { attacker, target, vfx, cb } = match;
    awakenHebi(match);
    attacker.hp = 550;
    assert.equal(attacker.useSkill(1, target, vfx, cb), true);
    if (interrupt === 'startup') {
      run(match, 9);
      attacker.receiveHit(target, 100, new Vector3(), false, vfx, cb);
      assert.equal(attacker.hp, 550 - Math.round(100 * (attacker.config.damageTakenMult ?? 1)));
    } else {
      run(match, 20);
      assert.equal(attacker.rebirthChannel, true);
      if (interrupt === 'grab') {
        assert.equal(target.startGrab(attacker), true);
        run(match, 20);
        assert.equal(attacker.state, 'captured');
      } else {
        attacker.receiveHit(target, 100, new Vector3(), interrupt === 'heavy', vfx, cb);
        assert.equal(attacker.hp, 550 - Math.round(Math.round(100 * (attacker.config.damageTakenMult ?? 1)) * 0.3));
      }
    }
    const afterInterrupt = attacker.hp;
    run(match, 250);
    if (interrupt === 'none') assert.equal(attacker.hp, afterInterrupt + Math.round(attacker.maxHp * 0.12));
    else assert.ok(attacker.hp <= afterInterrupt, interrupt);
    attacker.clearPracticeCooldowns();
    assert.equal(attacker.useSkill(1, target, vfx, cb), false, interrupt);
  }
});

test('Hebi Cursed Predator confirms three hits and hard knockdown while guard and whiff prohibit capture', () => {
  for (const opening of ['hit', 'block', 'miss']) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, vfx, cb, contacts } = match;
    awakenHebi(match);
    if (opening === 'block') target.setBlocking(true, false);
    if (opening === 'hit') target.position.z = 7.4;
    if (opening === 'miss') target.position.z = 20;
    assert.equal(attacker.useSkill(2, target, vfx, cb), true);
    let captured = false;
    for (let frame = 0; frame < 110 && contacts.length < { hit: 3, block: 1, miss: 1 }[opening]; frame++) {
      match.step();
      captured ||= target.state === 'captured';
    }
    assert.equal(captured, opening === 'hit', opening);
    assert.equal(contacts.length, { hit: 3, block: 1, miss: 0 }[opening]);
    if (opening === 'hit') {
      assert.equal(target.state, 'knockdown');
      assert.equal(contacts.reduce((sum, hit) => sum + hit.damage, 0), 176);
      for (let i = 0; i < 22 && !attacker.canAct(); i++) match.step();
      assert.equal(attacker.canAct(), true);
      assert.equal(target.state, 'knockdown');
    }
    assert.equal(attacker.canComboCancel('m1'), false);
  }
});

test('Hebi Dragon Descent fixes its path and explodes once with central or outer damage', () => {
  for (const [offset, damage] of [[0, 174], [-3.6, 174], [3.6, 174], [5.9, 104], [10, 0]]) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, cb, vfx, contacts } = match;
    awakenHebi(match);
    target.position.set(0, 0, 8);
    attacker.useSkill(3, target, vfx, cb);
    run(match, 26);
    assert.equal(vfx.projectiles.length, 0);
    assert.equal(attacker.atmosphericPreparation, 0);
    run(match, 1);
    assert.equal(vfx.projectiles.length, 3);
    assert.ok(vfx.projectiles[0].velocity.x < 0);
    assert.ok(vfx.projectiles[1].velocity.x > 0);
    assert.ok(Math.abs(vfx.projectiles[2].velocity.x) < 1e-8);
    assert.equal(vfx.projectiles[0].radius, 0.96);
    assert.ok(Math.abs(vfx.projectiles[0].velocity.length() - 33) < 1e-8);
    assert.ok(vfx.projectiles[0].velocity.y < 0);
    assert.ok(attacker.atmosphericPreparation > 19.9);
    target.position.x = offset;
    const stepProjectiles = projectileTick(match);
    for (let frame = 0; frame < 70; frame++) { match.step(); stepProjectiles(); }
    assert.equal(contacts[0]?.damage ?? 0, damage, String(offset));
    assert.equal(contacts.length, damage ? 1 : 0);
    assert.equal(vfx.projectiles.length, 0);
  }
});

test('Hebi Dragon Descent explodes at first swept contact before the floor and can hit an assist first', () => {
  for (const assistFirst of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, vfx, cb, contacts } = match;
    target.position.z = assistFirst ? 8 : 3;
    const assist = new Fighter(1, FIGHTER_CONFIGS.gojo, new Scene(), new Vector3());
    assist.startAssistEntry(attacker);
    assist.position.set(0, 0, 3);
    const game = Object.assign(Object.create(BattleGame.prototype), {
      p1: attacker, p2: target, vfx, combatCallbacks: cb,
      assistFighters: [null, assistFirst ? assist : null], assistActiveTimers: [0, Number(assistFirst)],
      _v1: new Vector3(), _v2: new Vector3(), _v3: new Vector3(),
    });
    const explosions = [];
    vfx.onFxSpawn = effect => { if (effect.fx === 'shockwave' && effect.scale === 3.65) explosions.push(effect); };
    vfx.spawnProjectile({
      ownerId: 0, position: new Vector3(0, 2, 0), velocity: new Vector3(0, -40, 360),
      radius: 0.73, damage: 145, knockback: 16, maxAge: 0.5, color: 0xff8833,
      kind: 'hebi_dragon', blast: { innerRadius: 1.7, outerRadius: 3.65, outerDamage: 0.6 },
    });
    vfx.updateProjectiles(0.05);
    game.resolveProjectiles(0.05);
    game.resolveProjectiles(0.05);
    assert.equal(vfx.projectiles.length, 0);
    assert.equal(explosions.length, 1);
    assert.ok(explosions[0].z > 1 && explosions[0].z < 3);
    assert.equal(contacts.length, assistFirst ? 0 : 1);
    if (assistFirst) assert.equal(assist.canInterruptAssist, false);
  }
});

test('Hebi captures preserve control lock while the victim status clocks keep running', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke', 'sasuke');
  awakenHebi(match);
  const { attacker, target, vfx, cb } = match;
  assert.equal(attacker.activateUltimate(target, vfx, cb, 'maximum'), true);
  run(match, 33);
  assert.equal(target.state, 'captured');
  target.awakened = true;
  target.awakeningTimer = 0.2;
  target.insightRemaining = 0.2;
  target.atmosphericPreparation = 0.2;
  target.skillCooldowns[0] = 0.5;
  run(match, 31);
  assert.equal(target.state, 'captured');
  assert.equal(target.awakened, false);
  assert.equal(target.insightRemaining, 0);
  assert.equal(target.atmosphericPreparation, 0);
  assert.equal(target.skillCooldowns[0], 0);
  run(match, 93);
  assert.equal(target.state, 'knockdown');
});

test('Hebi awakened Skill Cancels convert Dark Lightning Dance into Onyx or Predator', () => {
  for (const slot of [0, 2]) {
    const match = makeMatch(undefined, 'neutral', true, 'sasuke');
    const { attacker, target, cb, vfx, contacts } = match;
    awakenHebi(match);
    startGroundM1Stage(match, 3);
    for (let frame = 0; frame < 95 && !attacker.canComboCancel('skill'); frame++) match.step();
    assert.equal(contacts.length, 10);
    assert.equal(attacker.useSkill(slot, target, vfx, cb), true);
    for (let frame = 0; frame < 48 && contacts.length < 11; frame++) {
      match.step();
      assert.equal(target.canAct(), false, `slot ${slot}, frame ${frame}`);
    }
    assert.equal(contacts.length, 11);
    run(match, 68);
    assert.equal(contacts.length, 13);
    assert.equal(target.state, 'knockdown');
  }
});

test('Hebi Cursed Ascension links Wing Dash into Air M1 and airborne Onyx without resetting the wings', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  awakenHebi(match);
  startGroundM1Stage(match, 4, 'up');
  for (let i = 0; i < 45 && !attacker.canComboCancel('dash'); i++) match.step();
  const stormBeforeDash = attacker.stormGauge;
  assert.equal(stormBeforeDash, 0);
  attacker.dash(new Vector3(), target, vfx, cb);
  assert.equal(attacker.stormGauge, stormBeforeDash);
  for (let i = 0; i < 20 && !attacker.canComboCancel('m1'); i++) match.step();
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.comboAerial, true);
  for (let i = 0; i < 30 && !attacker.canComboCancel('skill'); i++) match.step();
  assert.equal(attacker.useSkill(0, target, vfx, cb), true);
  for (let i = 0; i < 47 && contacts.length < 14; i++) {
    assert.equal(attacker.hebi.wingDashSpent, true);
    match.step();
  }
  assert.equal(contacts.length, 14, JSON.stringify({
    state: attacker.state, y: attacker.position.y, targetY: target.position.y, elapsed: attacker.skillElapsed,
    airborneCast: attacker.activeSkillCast?.airborne,
  }));
  assert.equal(target.state, 'knockdown');
});

test('Hebi airborne Dragon Descent stabilizes before firing and does not refund Wing Dash', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb } = match;
  awakenHebi(match);
  attacker.position.y = 6;
  attacker.onGround = false;
  attacker.state = 'jump';
  attacker.hebi.wingDashSpent = true;
  attacker.velocity.y = -9;
  target.position.z = 10;
  assert.equal(attacker.useSkill(3, target, vfx, cb), true);
  run(match, 27);
  assert.equal(vfx.projectiles.length, 3);
  assert.ok(attacker.position.y > 5);
  assert.ok(attacker.velocity.y < 0);
  assert.equal(attacker.hebi.wingDashSpent, true);
  run(match, 55);
  assert.equal(attacker.onGround, true);
  assert.equal(attacker.hebi.wingDashSpent, false);
});

test('Hebi M1 emits Sharingan, heel impact and Raiton effects through the shared FX channel', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, vfx } = match;
  const effects = [];
  vfx.onFxSpawn = effect => effects.push(effect);
  attacker.insightRemaining = 3;
  startGroundM1Stage(match, 3);
  run(match, 30);
  assert.ok(effects.some(effect => effect.fx === 'slash' && effect.color === 0xff5364));
  assert.ok(effects.some(effect => effect.fx === 'shockwave' && effect.scale === 1.8));
  assert.ok(effects.some(effect => effect.fx === 'hebi_lightning' && effect.color === 0x60dafa));
});

test('Hebi Guest snapshots preserve the awakened M1 and wing resource state', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb } = match;
  const guest = makeMatch(undefined, 'neutral', true, 'sasuke').attacker;
  const game = Object.assign(Object.create(BattleGame.prototype), { guestP1TargetPos: new Vector3() });
  awakenHebi(match);
  attacker.position.y = 6;
  attacker.onGround = false;
  attacker.state = 'jump';
  attacker.dash(new Vector3(1, 0, 0), target, vfx, cb, 1);
  const sync = () => game.applySnapshot(guest, JSON.parse(JSON.stringify(game.captureSnapshot(attacker))), true);
  sync();
  assert.equal(guest.wingDashActive, true);
  assert.equal(guest.hebi.wingDashSpent, true);
  assert.equal(guest.invulnTimer, 0);
  run(match, 44);
  attacker.attackM1(target, vfx, cb);
  sync();
  assert.equal(guest.awakened, true);
  assert.equal(guest.m1Awakened, true);
  assert.equal(guest.comboStepData().hits[0].id, 'cursedDraw');
  assert.equal(guest.rig.root.getObjectByName('hebi-wing-left').visible, true);
});

test('all roster skill slots follow the universal categories', () => {
  assert.deepEqual([...SKILL_SLOT_CATEGORY], ['offense', 'utility', 'engage', 'signature']);
  const exceptions = [];
  let count = 0;
  for (const config of Object.values(FIGHTER_CONFIGS)) {
    for (const kit of config.awakenedSkills ? [config.skills, config.awakenedSkills] : [config.skills]) {
      assert.equal(kit.length, 4);
      for (const [slot, skill] of kit.entries()) {
        if (skill.category !== SKILL_SLOT_CATEGORY[slot]) exceptions.push(skill.id);
        assert.ok(SKILL_SLOT_CATEGORY.includes(skill.category), skill.id);
        assert.ok(skill.tags.length > 0, skill.id);
        count++;
      }
    }
  }
  assert.equal(count, 48);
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

test('Sasuke earns no Storm from combat during Awakening and can still cash out with Kirin', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb } = match;
  awakenHebi(match);
  target.receiveHit(attacker, 80, new Vector3(), false, vfx, cb);
  attacker.receiveHit(target, 80, new Vector3(), false, vfx, cb);
  assert.equal(attacker.stormGauge, 0);
  for (let i = 0; i < 60 && !attacker.canAct(); i++) match.step();
  attacker.setBlocking(true);
  assert.equal(attacker.receiveHit(target, 40, new Vector3(), false, vfx, cb), 'parried');
  assert.equal(attacker.stormGauge, 0);
  attacker.setBlocking(false);
  assert.equal(attacker.activateUltimate(target, vfx, cb, 'standard'), false);
  assert.equal(attacker.activateUltimate(target, vfx, cb, 'maximum'), true);
  assert.equal(attacker.awakened, false);
  assert.equal(attacker.stormGauge, 0);
});

test('all Awakenings get the full configured duration after the activation pose', () => {
  for (const fighterId of Object.keys(FIGHTER_CONFIGS)) {
    const match = makeMatch(undefined, 'neutral', true, fighterId);
    const { attacker, vfx, cb } = match;
    const { duration } = attacker.config.awakening;
    attacker.stormGauge = 100;
    assert.ok(attacker.activateAwakening(vfx, cb));
    let activationFrames = 0;
    while (attacker.state === 'awakening' && activationFrames++ < 80) {
      match.step();
      assert.equal(attacker.awakeningTimer, duration, fighterId);
    }
    assert.ok(attacker.canAct());
    run(match, Math.round(duration / tick) - 1);
    assert.equal(attacker.awakened, true, fighterId);
    match.step();
    assert.equal(attacker.awakened, false, fighterId);
    assert.equal(attacker.awakeningTimer, 0);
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
      assert.deepEqual(contacts.map(({ damage }) => damage), [Math.round((slot === 0 ? 105 : 155) * (target.config.damageTakenMult ?? 1))]);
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
  assert.deepEqual(contacts.map(({ damage }) => damage), [Math.round(185 * (match.target.config.damageTakenMult ?? 1))]);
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

test('every fighter grabs held guard once with a distinct pose and respects the arena rim', () => {
  const signatures = new Set();
  for (const id of Object.keys(FIGHTER_CONFIGS)) {
    const match = makeMatch(undefined, 'neutral', true, id);
    const { attacker, target, contacts, vfx } = match;
    const sparks = [];
    vfx.onFxSpawn = event => {
      if (event.fx === 'sparks' && event.pattern !== undefined) sparks.push(event);
    };
    const rim = attacker.arenaRadius - 1.2;
    attacker.position.set(0, 0, rim - 2.5);
    target.position.set(0, 0, rim - 0.2);
    target.setBlocking(true, false);
    assert.equal(attacker.startGrab(target), true, id);
    run(match, 15);
    assert.equal(target.state, 'captured', id);
    assert.equal(target.grabIsSkillCapture, false, id);
    const contactFrame = Math.ceil(attacker.config.grab.presentation.contact.at * 45);
    run(match, contactFrame - 1);
    assert.equal(sparks.length, 0, id);
    run(match, 1);
    assert.equal(sparks.length, 1, id);
    assert.equal(contacts.length, 0, id);
    assert.ok(Math.hypot(attacker.position.x, attacker.position.z) <= rim + 1e-8, id);
    assert.ok(Math.hypot(target.position.x, target.position.z) <= rim + 1e-8, id);
    signatures.add([attacker.rig.body.rotation.x, attacker.rig.body.rotation.y, attacker.rig.rightArm.rotation.x]
      .map(value => value.toFixed(2)).join(','));
    run(match, 45 - contactFrame);
    assert.equal(sparks.length, 2, id);
    assert.deepEqual(contacts.map(contact => contact.damage), [Math.round(108 * (target.config.damageTakenMult ?? 1))], id);
    assert.equal(target.state, 'knockdown', id);
  }
  assert.equal(signatures.size, Object.keys(FIGHTER_CONFIGS).length);
});

test('Guest catches the same grounded grab as Host and distinguishes the Hebi skill capture', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker: sasuke, target, vfx, cb } = match;
  const replica = makeMatch(undefined, 'neutral', true, 'gojo').attacker;
  const game = Object.assign(Object.create(BattleGame.prototype), {
    running: true, matchMode: 'online_host', p1: target, p2: sasuke, combatCallbacks: cb, vfx,
    remoteMoveVec: new Vector3(), roundTransitionTimer: 0, guestP1TargetPos: new Vector3(),
  });
  game.handleNetMessage({ type: 'guest_input', moveX: 0, moveZ: 0, blocking: false, action: { kind: 'grab' } });
  run(match, 18);
  const sync = () => game.applySnapshot(replica, JSON.parse(JSON.stringify(game.captureSnapshot(target))), true);
  sync();
  assert.equal(replica.state, 'captured');
  assert.equal(replica.grabStyle, 'sasuke');
  assert.equal(replica.grabIsSkillCapture, false);
  sasuke.clearGrab();
  assert.equal(target.state, 'idle');
  awakenHebi(match);
  target.position.set(0, 0, 2);
  assert.equal(sasuke.useSkill(2, target, vfx, cb), true);
  for (let frame = 0; frame < 50 && target.state !== 'captured'; frame++) match.step();
  sync();
  assert.equal(replica.state, 'captured');
  assert.equal(replica.grabIsSkillCapture, true);
  sasuke.clearGrab();
  sync();
  assert.equal(replica.grabIsSkillCapture, false);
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

test('Lab records dash travel and real guard/M1 availability in simulation ticks', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb } = match;
  const movement = new LabMovement();
  cb.onLabDash = (fighter, opponent, event) => movement.recordDash(fighter, opponent, event);
  attacker.dash(new Vector3(1, 0, 0), target, vfx, cb, 1);

  for (let frame = 0; frame < 24; frame++) {
    match.step();
    movement.finishTick(attacker, target);
  }

  const lines = movement.dashLines();
  assert.match(lines[0], /Sem ataque · 14f \(233 ms\)/);
  assert.match(lines[1], /Percurso 7\.00 u · pico H 30\.0 u\/s/);
  assert.match(lines[4], /1ª guarda 4f · 1º M1 14f/);
  attacker.move(new Vector3(-1, 0, 0), tick, target, false);
  match.step();
  movement.finishTick(attacker, target);
  assert.deepEqual(movement.dashLines(), lines);
});

test('Lab excludes recoil after a dash hits guard and resets the sample on the next dash', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb } = match;
  const movement = new LabMovement();
  cb.onLabDash = (fighter, opponent, event) => movement.recordDash(fighter, opponent, event);
  target.parryCooldown = 0.65;
  target.setBlocking(true);
  attacker.dash(new Vector3(), target, vfx, cb);

  let xzAtContact;
  for (let frame = 0; frame < 30; frame++) {
    const previousZ = attacker.position.z;
    match.step();
    movement.finishTick(attacker, target);
    if (xzAtContact === undefined && match.contacts.length) xzAtContact = previousZ;
  }

  assert.ok(xzAtContact > 0);
  assert.match(movement.dashLines()[0], /Bloqueado/);
  assert.ok(movement.dashLines()[1].includes(`Percurso ${xzAtContact.toFixed(2)} u`));
  attacker.dashCooldown = 0;
  attacker.dash(new Vector3(-1, 0, 0), target, vfx, cb, -1);
  assert.match(movement.dashLines()[0], /Em curso · 0f/);
  assert.match(movement.dashLines()[1], /Percurso 0\.00 u/);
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

function makeAirApproach(distance = 5.6) {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb } = match;
  attacker.position.set(0, 2.4, 0);
  target.position.set(0, 2.4, distance);
  attacker.onGround = target.onGround = false;
  attacker.state = target.state = 'jump';
  attacker.yaw = 0;
  attacker.dash(new Vector3(0, 0, 1), target, vfx, cb);
  return match;
}

test('air dash M1 gives a neutral target time to defend and preserves confirmed startup', () => {
  for (const confirmed of [false, true]) {
    const match = makeAirApproach(3.6);
    const { attacker, target, vfx, cb, contacts } = match;
    if (confirmed) {
      target.state = 'hitstun';
      target.stateTimer = 0.6;
    }
    attacker.attackM1(target, vfx, cb);
    let ticks = 0;
    while (attacker.state === 'dash' && ticks < 9) {
      match.step();
      ticks++;
    }
    assert.equal(attacker.state, 'attack');
    const authoredStartup = attacker.config.frameData.lightStartup * attacker.config.aerialCombo[0].startupMultiplier;
    if (confirmed) assert.equal(attacker.attackStartup, authoredStartup);
    else {
      assert.ok(attacker.attackStartup >= 10 * tick);
      run(match, 16 - ticks);
      assert.equal(contacts.length, 0);
      target.setBlocking(true, false);
      run(match, 16);
      assert.equal(contacts.length, 1);
      assert.equal(contacts[0].blocked, true);
    }
  }
});

test('a directional dodge ends ordinary air tracking and clears the waiting M1', () => {
  const match = makeAirApproach(6.8);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb);
  run(match, 2);
  assert.equal(attacker.pendingCancelKind, 'm1');
  target.dash(new Vector3(1, 0, 0), attacker, vfx, cb, 1);
  const heading = attacker.yaw;
  match.step();
  assert.equal(attacker.pendingCancelKind, undefined);
  assert.equal(attacker.dashTracksTarget, false);
  run(match, 18);
  assert.equal(attacker.yaw, heading);
  assert.equal(contacts.length, 0);
});

test('M1 antecipado no dash aéreo sai uma vez ao alcançar o alvo e usa seu próprio startup', () => {
  const match = makeAirApproach();
  const { attacker, target, vfx, cb, contacts } = match;
  const startStorm = attacker.stormGauge;
  for (let i = 0; i < 3; i++) attacker.attackM1(target, vfx, cb);

  assert.equal(attacker.pendingCancelKind, 'm1');
  assert.equal(attacker.state, 'dash');
  for (let i = 0; i < 9 && attacker.state === 'dash'; i++) match.step();
  assert.equal(attacker.pendingCancelKind, undefined);
  assert.equal(attacker.state, 'attack');
  assert.equal(attacker.comboStep, 1);
  assert.equal(attacker.attackElapsed, 0);
  assert.equal(attacker.invulnTimer, 0);
  assert.equal(attacker.stormGauge, startStorm);
  assert.equal(contacts.length, 0);

  run(match, 36);
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0].blocked, false);
});

test('the air dash relays one arrival before the M1 resolves and cleans up its presentation', () => {
  const match = makeAirApproach();
  const { attacker, target, vfx, cb, contacts } = match;
  const guest = new VfxManager(new Scene());
  guest.setParticleScale(0.5);
  guest.setReduceMovement(true);
  const received = [];
  vfx.onFxSpawn = packet => {
    if (packet.fx !== 'afterimage' || packet.pattern === undefined) return;
    guest.replayAfterimage(new Vector3(packet.x, packet.y, packet.z), packet);
    received.push(guest.items.at(-1).mesh);
  };
  attacker.attackM1(target, vfx, cb);
  for (let frame = 0; frame < 9 && attacker.state === 'dash'; frame++) match.step();
  assert.equal(attacker.state, 'attack');
  assert.equal(contacts.length, 0);
  const arrivals = received.filter(mesh => mesh.name === 'airArrival');
  assert.equal(arrivals.length, 1);
  assert.equal(arrivals[0].children.length, 1);
  assert.ok(arrivals[0].position.distanceTo(attacker.position) < 1.4);
  target.setBlocking(true, false);
  run(match, 35);
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0].blocked, true);
  assert.equal(received.filter(mesh => mesh.name === 'airArrival').length, 1);
  guest.updateEffects(0.3);
  assert.equal(guest.items.length, 0);
  vfx.dispose();
  guest.dispose();
});

test('reações de contato distinguem lado, projeção aérea, slam e guarda', () => {
  const pose = (x, y, heavy, guard = false) => {
    const { attacker, target, vfx, cb } = makeMatch();
    target.position.y = 1.2;
    target.onGround = false;
    target.yaw = 0;
    if (guard) target.setBlocking(true, false);
    const result = target.receiveHit(attacker, 50, new Vector3(x, y, -1), heavy, vfx, cb);
    return { result, pitch: target.rig.body.rotation.x, roll: target.rig.body.rotation.z, knee: target.rig.leftShin.rotation.x };
  };

  const left = pose(-8, 0, false);
  const right = pose(8, 0, false);
  assert.ok(left.roll > 0 && right.roll < 0);
  const heavy = pose(8, 0, true);
  const launch = pose(3, 22, true);
  const slam = pose(3, -26, true);
  assert.ok(launch.pitch < heavy.pitch && heavy.pitch < right.pitch);
  assert.ok(slam.pitch > 0 && slam.knee > launch.knee);
  const guard = pose(8, 0, false, true);
  assert.equal(guard.result, 'blocked');
  assert.ok(Math.abs(guard.roll) < Math.abs(right.roll));
});

test('o efeito de contato desenha a estrela uma vez nos dois lados e respeita flashes reduzidos', () => {
  const host = new VfxManager(new Scene());
  const guest = new VfxManager(new Scene());
  const quiet = new VfxManager(new Scene());
  quiet.setReduceContactFlashes(true);
  const point = meleeContactPoint({ shape: 'capsule', range: 3, radius: 0.45, offsetY: 0.82 },
    new Vector3(0, 0, 0), 0, 1, new Vector3(0.8, 0, 2), 1);
  assert.equal(point.y, 0.82);
  assert.ok(Math.abs(point.x - 0.22) < 1e-8);
  const stars = [];
  for (const [peer, vfx] of Object.entries({ host, guest, quiet })) {
    vfx.spawnImpactStar = (pos, color, scale, duration) => stars.push({ peer, point: pos.toArray(), color, scale, duration });
  }
  const packets = [];
  host.onFxSpawn = event => {
    packets.push(event);
    for (const remote of [guest, quiet]) {
      remote.spawnHitSparks(new Vector3(event.x, event.y, event.z), event.color, event.scale, event.pattern, event.duration);
    }
  };
  host.spawnContactSparks(point, 0xffffff, 14, 'slash', true, 0.09);
  assert.equal(packets.length, 1);
  assert.equal(stars.length, 2);
  const { peer: _host, ...hostStar } = stars[0];
  const { peer: _guest, ...guestStar } = stars[1];
  assert.deepEqual(guestStar, hostStar);
  assert.deepEqual(stars.map(star => star.peer).sort(), ['guest', 'host']);
  for (const vfx of [host, guest, quiet]) vfx.dispose();
});

test('o defensor pode guardar, dar parry ou desviar após começar o M1 da chegada aérea', () => {
  for (const defense of ['guard', 'parry', 'sidestep']) {
    const match = makeAirApproach();
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.attackM1(target, vfx, cb);
    for (let i = 0; i < 9 && attacker.state === 'dash'; i++) match.step();
    assert.equal(attacker.state, 'attack');
    assert.equal(contacts.length, 0);

    if (defense === 'sidestep') target.dash(new Vector3(1, 0, 0), attacker, vfx, cb, 1);
    else {
      if (defense === 'parry') run(match, Math.ceil(attacker.attackStartup / tick) - 4);
      target.setBlocking(true, defense === 'parry');
    }
    run(match, 35);

    if (defense === 'sidestep') assert.equal(contacts.length, 0);
    else {
      assert.equal(contacts.length, 1);
      assert.equal(contacts[0].blocked, true);
      assert.equal(contacts[0].parried, defense === 'parry');
    }
  }
});

test('o M1 guardado descarta o comando quando o alvo cruza ou o atacante pousa', () => {
  for (const exit of ['cross', 'land']) {
    const match = makeAirApproach(8.6);
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.attackM1(target, vfx, cb);
    assert.equal(attacker.pendingCancelKind, 'm1');
    if (exit === 'cross') {
      target.position.set(-4, 2.4, 0.2);
      match.step();
    } else {
      attacker.position.y = 0.001;
      target.position.y = 0;
      target.onGround = true;
      match.step();
      assert.equal(attacker.onGround, true);
    }
    assert.equal(attacker.pendingCancelKind, undefined);
    target.position.set(attacker.position.x, attacker.position.y, attacker.position.z + 2.8);
    run(match, 40);
    assert.equal(contacts.length, 0);
  }
});

test('repetir M1 na aproximação não renova os 150 ms e a chegada respeita retomada e altura', () => {
  for (const limit of ['time', 'wakeup', 'height']) {
    const match = makeAirApproach(limit === 'time' ? 8.6 : 5.6);
    const { attacker, target, vfx, cb, contacts } = match;
    if (limit === 'wakeup') {
      target.finisherWakeupGrace = 6 / 60;
      target.state = 'hitstun';
      target.stateTimer = 0.5;
    }
    if (limit === 'height') {
      attacker.position.y = 1;
      target.position.y = 10;
      target.onGround = false;
    }
    for (let i = 0; i < 8; i++) {
      attacker.attackM1(target, vfx, cb);
      match.step();
      assert.equal(attacker.state, 'dash');
    }
    assert.equal(attacker.pendingCancelKind, 'm1');
    match.step();
    assert.equal(attacker.pendingCancelKind, undefined);
    run(match, 32);
    assert.equal(contacts.length, 0);
  }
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
    assert.deepEqual(contacts.map(({ damage }) => damage), [50, 23, 27, 18, 10, 18, 54].map(d => Math.round(d * (target.config.damageTakenMult ?? 1))));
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

test('Gojo buffers Shift after the rising kick and links an aerial M1 without passing the target', () => {
  const match = makeMatch(undefined, 'up', true, 'gojo');
  const { attacker, target, vfx, cb, contacts } = match;
  const names = [];
  cb.onMeleeFinisher = (_fighter, name) => names.push(name);
  attacker.stormGauge = 40;
  attacker.attackM1(target, vfx, cb);
  for (let frame = 0; frame < 150 && attacker.comboStep < 4; frame++) {
    match.step();
    if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb, 'up');
  }
  assert.equal(attacker.comboStep, 4);
  attacker.dash(new Vector3(), target, vfx, cb);
  assert.equal(attacker.pendingCancelKind, 'dash');
  attacker.attackM1(target, vfx, cb);
  for (let frame = 0; frame < 40 && attacker.state !== 'dash'; frame++) match.step();
  assert.deepEqual(names, ['Chute Ascendente']);
  assert.equal(attacker.state, 'dash');
  assert.equal(attacker.dashChasesAir, true);
  const toward = target.position.clone().sub(attacker.position).setY(0).normalize();
  attacker.attackM1(target, vfx, cb);
  for (let frame = 0; frame < 25 && contacts.length < 8; frame++) {
    match.step();
    assert.ok(target.position.clone().sub(attacker.position).dot(toward) >= 0);
  }
  assert.equal(contacts.length, 8);
  assert.equal(attacker.onGround, false);
  for (let frame = 0; frame < 45 && names.length < 2; frame++) match.step();
  assert.equal(contacts.length, 9);
  assert.deepEqual(names, ['Chute Ascendente', 'Repulsão Descendente']);
  assert.ok(target.velocity.y < 0 || target.onGround);
});

test('Gojo can chase late and link the second M1 during the first aerial attack recovery', () => {
  for (const delay of [21, 30]) {
    const match = makeMatch(undefined, 'up', true, 'gojo');
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.stormGauge = 40;
    startGroundM1Stage(match, 4, 'up');
    for (let frame = 0; frame < 50 && target.state !== 'knockdown'; frame++) match.step();
    assert.equal(contacts.length, 7);
    run(match, delay);
    assert.equal(attacker.state, delay === 21 ? 'attack' : 'idle');
    const stormBefore = attacker.stormGauge;
    attacker.dash(new Vector3(), target, vfx, cb);
    assert.equal(attacker.state, 'dash');
    assert.equal(stormBefore - attacker.stormGauge, 10);
    attacker.attackM1(target, vfx, cb);
    for (let frame = 0; frame < 40 && contacts.length < 8; frame++) match.step();
    assert.equal(contacts.length, 8);
    assert.equal(attacker.comboAerial, true);
    run(match, 12);
    attacker.attackM1(target, vfx, cb);
    assert.equal(attacker.comboStep, 2);
    run(match, 30);
    assert.equal(contacts.length, 9);
  }
});

test('Itadori can finish the aerial route after recovering from the first M1 if the target is still reeling', () => {
  const match = makeMatch(undefined, 'up', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.stormGauge = 40;
  startGroundM1Stage(match, 4, 'up');
  attacker.dash(new Vector3(), target, vfx, cb);
  attacker.attackM1(target, vfx, cb);
  for (let frame = 0; frame < 90 && (!attacker.comboAerial || !attacker.attackConnected); frame++) match.step();
  assert.equal(attacker.comboAerial, true);
  assert.equal(attacker.comboStep, 1);
  const hitsBefore = contacts.length;
  run(match, 12);
  assert.equal(attacker.state, 'jump');
  assert.equal(target.canAct(), false);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.comboStep, 2);
  run(match, 30);
  assert.equal(contacts.length, hitsBefore + 1);
});

test('a launch chase drops the buffered attack when the defender recovers before arrival', () => {
  const match = makeMatch(undefined, 'up', true, 'simon');
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.stormGauge = 40;
  startGroundM1Stage(match, 4, 'up');
  for (let frame = 0; frame < 50 && target.state !== 'knockdown'; frame++) match.step();
  const launcherHits = contacts.length;
  run(match, 30);
  attacker.dash(new Vector3(), target, vfx, cb);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.pendingCancelKind, 'm1');
  run(match, 28);
  assert.equal(attacker.pendingCancelKind, undefined);
  assert.equal(target.canAct(), true);
  assert.ok(attacker.velocity.y <= 0);
  assert.equal(contacts.length, launcherHits);
});

test('every roster launcher accepts buffered Shift and two airborne M1 inputs', () => {
  for (const config of Object.values(FIGHTER_CONFIGS)) {
    for (const awakened of [false, ...(config.awakenedAttackRoutes ? [true] : [])]) {
      const match = makeMatch(undefined, 'up', true, config.id);
      const { attacker, target, vfx, cb, contacts } = match;
      const names = [];
      cb.onMeleeFinisher = (_fighter, name) => names.push(name);
      attacker.stormGauge = 60;
      attacker.awakened = awakened;
      attacker.attackM1(target, vfx, cb);
      for (let frame = 0; frame < 225 && attacker.comboStep < 4; frame++) {
        match.step();
        if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb, 'up');
      }
      assert.equal(attacker.comboStep, 4, config.id);
      attacker.dash(new Vector3(), target, vfx, cb);
      assert.equal(attacker.pendingCancelKind, 'dash', config.id);
      for (let frame = 0; frame < 65 && attacker.state !== 'dash'; frame++) match.step();
      assert.equal(attacker.state, 'dash', JSON.stringify({ id: config.id, awakened, names, contacts: contacts.length }));
      assert.equal(attacker.dashChasesAir, true, config.id);
      const hitsBefore = contacts.length;
      const stock = attacker.gyro?.stock;
      attacker.attackM1(target, vfx, cb);
      for (let frame = 0; frame < 40 && !attacker.canComboCancel('m1'); frame++) match.step();
      assert.equal(attacker.comboAerial, true, config.id);
      assert.equal(contacts.length, hitsBefore + 1, config.id);
      if (config.id === 'simon') {
        // Simulate an aerial follow-up arriving late, after the shorter window would close.
        while (attacker.attackElapsed < 0.32 && attacker.state === 'attack') match.step();
      }
      assert.equal(attacker.canComboCancel('m1'), true, config.id);
      attacker.attackM1(target, vfx, cb);
      for (let frame = 0; frame < 35 && names.length < 2; frame++) match.step();
      assert.equal(names.length, 2, config.id);
      assert.equal(contacts.length, hitsBefore + 2, config.id);
      assert.equal(attacker.gyro?.stock, stock, config.id);
    }
  }
});

test('each roster route names its finisher and the confirmed name reaches the Guest', () => {
  for (const config of Object.values(FIGHTER_CONFIGS)) {
    for (const routes of [config.attackRoutes, config.awakenedAttackRoutes].filter(Boolean)) {
      assert.ok(Object.values(routes).every(route => route.steps.at(-1).finisherName), config.id);
    }
    for (const combo of [config.aerialCombo, config.awakenedAerialCombo].filter(Boolean)) {
      assert.ok(combo.at(-1).finisherName, config.id);
    }
  }
  const { attacker, target } = makeMatch();
  const display = [];
  const makeGame = (matchMode) => Object.assign(Object.create(BattleGame.prototype), {
    running: true, matchMode, p1: attacker, p2: target,
    showToast: name => display.push([matchMode, name]),
  });
  const host = makeGame('online_host');
  const guest = makeGame('online_guest');
  host.net = { send: message => guest.handleNetMessage(message) };
  attacker.comboStep = 4;
  host.createCombatCallbacks().onMeleeFinisher(attacker, 'Kokusen Descendente');
  assert.deepEqual(display, [['online_host', 'Kokusen Descendente'], ['online_guest', 'Kokusen Descendente']]);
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
      assert.equal(contacts.length, { gojo: 7, simon: 8, whitebeard: 7, itadori: 7, gyro: 7 }[fighterId]);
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
      if (slot === 2) {
        run(match, 12);
        assert.ok(attacker.pendingSkillCast);
        assert.equal(vfx.projectiles.length, 0);
        assert.equal(contacts.length, 0);
        target.setBlocking(true, false);
        run(match, 20);
        assert.ok(contacts[0]?.blocked);
      } else {
        run(match, 3);
        assert.ok(attacker.pendingSkillCast);
        assert.equal(vfx.projectiles.length, 0);
        assert.equal(contacts.length, 0);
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

test('Itadori pilot resolves seven hits from four commands', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb);
  const hitsPerStep = [];
  const contactTicks = [];
  let previousContacts = 0;
  for (let i = 0; i < 120 && contacts.length < 7; i++) {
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
  assert.deepEqual(hitsPerStep, [1, 2, 2, 2]);
  assert.ok(contactTicks[6] - contactTicks[5] >= 16);
  assert.equal(attacker.comboStep, 4);
  assert.ok(target.invulnTimer <= 0);
  assert.equal(contacts.length, 7);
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

test('Itadori Cima has six impacts and launches on its fourth command', () => {
  const match = makeMatch(undefined, 'up', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb, 'up');
  for (let i = 0; i < 110 && contacts.length < 6; i++) {
    match.step();
    if (contacts.length > 0) assert.equal(target.canAct(), false);
    if (attacker.canComboCancel('m1')) {
      assert.equal(attacker.comboRoute, 'neutral');
      attacker.attackM1(target, vfx, cb, attacker.comboStep === 3 ? 'up' : 'down');
    }
  }
  assert.equal(attacker.comboRoute, 'up');
  assert.equal(attacker.comboStep, 4);
  assert.equal(contacts.length, 6);
  assert.ok(target.velocity.y > 18);
  assert.equal(target.onGround, false);
  assert.equal(target.groundBouncePending, false);
});

test('Gojo links two aerial M1s against Gyro through the lock-on controls', () => {
  for (const delay of [-1, 21, 25]) {
    const match = makeMatch(undefined, 'up', true, 'gojo', 'gyro');
    const { attacker, target, vfx, cb, contacts } = match;
    const finishers = [];
    let impactPauses = 0;
    cb.onMeleeFinisher = fighter => finishers.push(fighter.comboRoute);
    cb.onHitstop = () => { impactPauses++; };
    const keybinds = loadKeybinds();
    const game = Object.assign(Object.create(BattleGame.prototype), {
      matchMode: 'training', running: true, lockedOn: true, p1: attacker, p2: target,
      vfx, combatCallbacks: cb, keybinds, keys: new Set(), analogMove: { x: 0, y: 0 },
      _camForward: new Vector3(), _camRight: new Vector3(), _moveDir: new Vector3(),
    });
    attacker.stormGauge = 60;
    startGroundM1Stage(match, 4, 'up');
    if (delay >= 0) {
      for (let frame = 0; frame < 60 && finishers.length === 0; frame++) match.step();
      assert.deepEqual(finishers, ['up'], String(delay));
      run(match, delay);
    }
    game.keys.add(keybinds.moveUp);
    game.dispatchActionDown(keybinds.dash);
    game.keys.clear();
    game.dispatchActionDown(keybinds.attack);
    for (let frame = 0; frame < 55 && attacker.state !== 'dash'; frame++) match.step();
    assert.equal(attacker.state, 'dash', String(delay));
    assert.equal(attacker.dashRequiresAirborneTarget, true, String(delay));
    const startHits = contacts.length;
    const startPauses = impactPauses;
    const toward = target.position.clone().sub(attacker.position).setY(0).normalize();
    game.dispatchActionDown(keybinds.attack);
    for (let frame = 0; frame < 80 && finishers.length < 2; frame++) {
      match.step();
      if (attacker.state === 'dash') {
        assert.ok(target.position.clone().sub(attacker.position).dot(toward) >= 0);
        assert.equal(contacts.length, startHits);
        assert.equal(impactPauses, startPauses);
      }
    }
    assert.deepEqual(finishers, ['up', 'down'], String(delay));
    assert.equal(contacts.length, startHits + 2, String(delay));
    assert.ok(impactPauses > startPauses);
  }
});

test('Itadori can chase the launcher with a two-impact aerial string that ends downward', () => {
  const match = makeMatch(undefined, 'up', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.stormGauge = 15;
  attacker.attackM1(target, vfx, cb);
  for (let i = 0; i < 110; i++) {
    match.step();
    if (attacker.comboStep < 4 && attacker.canComboCancel('m1')) {
      attacker.attackM1(target, vfx, cb, attacker.comboStep === 3 ? 'up' : 'neutral');
    }
    if (attacker.comboStep === 4 && attacker.canComboCancel('dash')) break;
  }
  assert.equal(contacts.length, 6);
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
  for (let i = 0; i < 25 && contacts.length < 8; i++) {
    match.step();
    if (i % 4 === 0) samples.push([i, ...attacker.position.toArray(), ...target.position.toArray(), target.state]);
    if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb, 'up');
  }
  assert.equal(contacts.length, 8, JSON.stringify(samples));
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
  for (let i = 0; i < 110 && contacts.length < 6; i++) {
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
  assert.equal(contacts.length, 6);
  assert.ok(peak > 0.8);
  assert.equal(attacker.position.y, 0);
  assert.equal(target.velocity.y, 0);
  assert.equal(target.onGround, true);
  assert.equal(target.state, 'knockdown');
  assert.equal(target.groundBouncePending, false);
});

test('Itadori cannot restart M1 during the same stun and the defender recovers during pursuit', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.stormGauge = 15;
  attacker.attackM1(target, vfx, cb);
  for (let i = 0; i < 150 && !attacker.canAct(); i++) {
    match.step();
    if (attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb);
  }
  assert.equal(contacts.length, 7);
  assert.ok(attacker.canAct());
  assert.equal(target.canAct(), false);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.comboStep, 4);
  const stormBeforeDash = attacker.stormGauge;
  attacker.dash(new Vector3(), target, vfx, cb);
  assert.equal(attacker.stormGauge, stormBeforeDash - 10);
  run(match, 14);
  assert.equal(target.canAct(), true);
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
    assert.equal(contacts.length, 6);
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
  for (let frame = 0; frame < 95 && contacts.length < 6; frame++) {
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
  assert.equal(contacts.length, 6);
  assert.deepEqual(contacts.slice(0, 5).map(contact => contact.damage), [52, 23, 29, 20, 30]);
  assert.ok(contacts.every(contact => !contact.blocked && !contact.parried));
  assert.equal(target.state, 'knockdown');
});

test('an early M1 crosses every grounded Sasuke stage without queuing the whole string', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb);
  for (let step = 1; step < 4; step++) {
    run(match, 5);
    attacker.attackM1(target, vfx, cb);
    attacker.attackM1(target, vfx, cb, 'up');
    assert.equal(attacker.pendingCancelKind, 'm1');
    for (let frame = 0; frame < 58 && attacker.comboStep === step; frame++) match.step();
    assert.equal(attacker.comboStep, step + 1);
    assert.equal(attacker.pendingCancelKind, undefined);
  }
  run(match, 60);
  assert.equal(attacker.comboRoute, 'neutral');
  assert.equal(contacts.length, 9);
});

test('a late block revokes the early clean confirm for a buffered skill', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb);
  run(match, 15);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.useSkill(2, target, vfx, cb), true);
  for (let frame = 0; frame < 15 && contacts.length < 2; frame++) match.step();
  assert.equal(contacts.length, 2);
  assert.equal(contacts[1].blocked, false);
  target.stateTimer = tick;
  run(match, 1);
  target.setBlocking(true, false);
  run(match, 35);
  assert.equal(contacts.length, 3);
  assert.equal(contacts[2].blocked, true);
  assert.equal(attacker.skillCooldowns[2], 0);
});

test('buffered skill waits for global lock to clear inside the open window', () => {
  const match = makeMatch(undefined, 'neutral', true);
  const { attacker, target, vfx, cb, contacts } = match;
  attacker.attackM1(target, vfx, cb);
  run(match, 15);
  attacker.attackM1(target, vfx, cb);
  assert.equal(attacker.useSkill(2, target, vfx, cb), true);
  for (let frame = 0; frame < 27 && contacts.length < 2; frame++) match.step();
  const opening = attacker.attackCancelOpening('skill');
  attacker.globalSkillLock = opening - attacker.attackElapsed + 3 * tick;
  for (let frame = 0; frame < 30 && attacker.state === 'attack'; frame++) match.step();
  assert.equal(contacts.length, 3);
  assert.equal(attacker.state, 'skill');
  assert.ok(attacker.skillCooldowns[2] > 0);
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
  run(match, 22);
  assert.equal(attacker.state, 'skill');
  assert.equal(attacker.activateUltimate(target, vfx, cb), true);
  assert.equal(attacker.stormGauge, 65);
  for (let frame = 0; frame < 30 && attacker.state === 'skill'; frame++) match.step();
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

test('standard roster Ultimates give a free defender time to raise guard and retain startup on true confirms', () => {
  const fighters = Object.values(FIGHTER_CONFIGS).filter(config =>
    !config.formsPending && !config.ultimatesPending && !config.splitStormUltimates);
  const loadouts = [...fighters.map(({ id }) => ({ id, mounted: false })), { id: 'gyro', mounted: true }];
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
    if (defense === 'range') target.position.z = 8.5;
    if (defense === 'block') {
      target.setBlocking(true);
      run(match, 20);
    }
    assert.equal(attacker.activateUltimate(target, vfx, cb), true);
    run(match, Math.ceil(attacker.skillStartup / tick) + 1);
    if (defense === 'evade') target.position.x = 4;
    run(match, 60);
    if (defense === 'none') assert.deepEqual(contacts.map(({ damage }) => damage), [80, 80, 130]);
    if (defense === 'range') assert.equal(contacts.length, 0);
    if (defense === 'block') assert.deepEqual(contacts.map(({ blocked }) => blocked), [true]);
    if (defense === 'evade') assert.deepEqual(contacts.map(({ damage }) => damage), [80]);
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
    assert.ok(impactFrames.at(-1) >= 75, `${route}: ${impactFrames}`);
    assert.ok(impactFrames.slice(1).every((frame, index) => frame - impactFrames[index] >= 7), route);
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
    assert.equal(attacker.hp, hp - Math.round(42 * (attacker.config.damageTakenMult ?? 1)));
    assert.equal(attacker.state, 'hitstun');
    match.step();
    assert.equal(attacker.isBisentoSpinning(), false);
  }
});

test('Whitebeard’s first Bisento cut gains forward reach while still whiffing farther away', () => {
  const first = FIGHTER_CONFIGS.whitebeard.attackRoutes.neutral.steps[0];
  for (const [distance, useBonus, expected] of [[6.65, false, 0], [6.65, true, 1], [7.25, true, 0]]) {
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

test('Whitebeard CPU uses grounded spacing and avoids wasting the headbutt during hitstun', () => {
  const match = makeMatch(undefined, 'neutral', true, 'whitebeard', 'itadori');
  const { attacker, target, vfx, cb } = match;
  const considersQuake = distance => rankAvailableSkills(attacker, target, distance, []).some(choice => choice.slot === 2);
  assert.equal(considersQuake(5), false);
  assert.equal(considersQuake(9), true);
  target.onGround = false;
  assert.equal(considersQuake(9), false);
  target.onGround = true;
  target.state = 'hitstun';
  target.stateTimer = 1;
  assert.equal(considersQuake(9), false);
  target.state = 'idle';
  target.stateTimer = 0;
  target.position.z = 3.9;
  const ai = new FighterAI('hard', () => 0);
  ai.decisionTimer = 0;
  ai.update(tick, attacker, target, vfx, cb);
  assert.equal(attacker.comboStep, 1);
  for (let i = 0; i < 30 && !match.contacts.length; i++) match.step();
  assert.equal(match.contacts[0]?.damage, Math.round(66 * (target.config.damageTakenMult ?? 1)));
});

test('Whitebeard uses two rear quakes for a real leap and one committed headbutt', () => {
  const match = makeMatch(undefined, 'neutral', true, 'whitebeard');
  const { attacker, target, vfx, cb, contacts } = match;
  const origins = [];
  vfx.onFxSpawn = (event) => { if (event.fx === 'quake') origins.push(event.z); };
  target.position.z = 10.4;
  attacker.useSkill(2, target, vfx, cb);
  run(match, 37);
  assert.equal(contacts.length, 0);
  run(match, 1);
  assert.deepEqual(origins.map((z) => z < 0), [true, true]);
  assert.ok(attacker.position.z > 7.7);
  assert.deepEqual(contacts.map(({ damage }) => damage), [112]);
  assert.equal(attacker.canComboCancel('m1'), false);
});

test('Whitebeard can be interrupted before the quake launch and punished after a missed headbutt', () => {
  const early = makeMatch(undefined, 'neutral', true, 'whitebeard');
  early.attacker.useSkill(2, early.target, early.vfx, early.cb);
  run(early, 8);
  assert.equal(early.attacker.receiveHit(early.target, 40, new Vector3(), false, early.vfx, early.cb), 'hit');
  run(early, 35);
  assert.equal(early.attacker.position.z, 0);

  const whiff = makeMatch(undefined, 'neutral', true, 'whitebeard');
  whiff.target.position.z = 17;
  whiff.attacker.useSkill(2, whiff.target, whiff.vfx, whiff.cb);
  run(whiff, 49);
  assert.equal(whiff.contacts.length, 0);
  assert.equal(whiff.attacker.onGround, true);
  assert.ok(whiff.attacker.stateTimer > 0.15);
  assert.equal(whiff.attacker.canComboCancel('dash'), false);
  assert.equal(whiff.attacker.receiveHit(whiff.target, 40, new Vector3(), false, whiff.vfx, whiff.cb), 'hit');
});

test('Simon rising drill catches a nearby airborne opponent, misses far targets, and launches for followup', () => {
  const match = makeMatch(undefined, 'neutral', true, 'simon');
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.set(0, 2.8, 2.75);
  target.onGround = false;
  attacker.useSkill(1, target, vfx, cb);
  run(match, 19);
  assert.ok(attacker.position.y > 1.2);
  assert.equal(contacts.length, 1);
  assert.ok(target.velocity.y > 10);
  assert.equal(target.state, 'hitstun');

  const far = makeMatch(undefined, 'neutral', true, 'simon');
  far.target.position.set(0, 3.0, 4.65);
  far.target.onGround = false;
  far.attacker.useSkill(1, far.target, far.vfx, far.cb);
  run(far, 22);
  assert.equal(far.contacts.length, 0);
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
  assert.equal(simon.hp, hp - Math.round(36 * (simon.config.damageTakenMult ?? 1)));
  assert.equal(simon.state, 'skill');
  vfx.spawnProjectile({ ownerId: 0, position: new Vector3(0, 1.4, -1),
    velocity: new Vector3(0, 0, 150), radius: 0.25, damage: 44, knockback: 4, maxAge: 1,
    kind: 'orb', color: 0xffffff });
  projectileTick({ attacker: itadori, target: simon, vfx, cb })();
  assert.equal(vfx.projectiles.length, 0);
  assert.equal(simon.hp, hp - Math.round(36 * (simon.config.damageTakenMult ?? 1)));
  itadori.resetForTraining(new Vector3(), simon);
  simon.resetForTraining(new Vector3(0, 0, 2), itadori);
  simon.awakened = true;
  simon.awakeningTimer = 7;
  simon.useSkill(1, itadori, vfx, cb);
  for (let frame = 0; frame < 15; frame++) step();
  itadori.position.z = 4;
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

test('Simon recovers before his opponent on rising drill hit and stays actionable for aerial followup', () => {
  for (const whiff of [false, true]) {
    const match = makeMatch(undefined, 'neutral', true, 'simon');
    const { attacker, target, vfx, cb, contacts } = match;
    target.position.z = whiff ? 15 : 2.6;
    attacker.useSkill(1, target, vfx, cb);
    run(match, 58);
    assert.equal(contacts.length, whiff ? 0 : 1);
    assert.equal(attacker.canAct(), true);
    assert.equal(target.canAct(), whiff);
  }
});

test('offensive dash ignores ordinary M1 interruption while still respecting guard', () => {
  const match = makeMatch(undefined, 'neutral', true, 'itadori', 'gyro');
  const { attacker, target, vfx, cb } = match;
  target.position.z = 5.5;
  target.faceTarget(attacker);
  attacker.dash(new Vector3(0, 0, 1), target, vfx, cb);
  target.attackM1(attacker, vfx, cb);
  const res = attacker.receiveHit(target, 48, new Vector3(0, 0, -4), false, vfx, cb);
  assert.equal(res, 'ignored');
  assert.equal(attacker.state, 'dash');
});

test('Simon CPU guards an incoming Golden Spin and holds Avanço Perfurador', () => {
  const match = makeMatch(undefined, 'neutral', true, 'simon', 'gyro');
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.z = 12;
  target.faceTarget(attacker);
  target.gyro.launchGolden(138, false, attacker);
  assert.equal(vfx.projectiles.length, 0);
  assert.ok(rankAvailableSkills(attacker, target, 12, vfx.projectiles).every(choice => choice.slot !== 0));
  const ai = new FighterAI('hard', () => 0);
  for (let i = 0; i < 35 && contacts.length === 0; i++) {
    ai.update(tick, attacker, target, vfx, cb);
    match.step();
  }
  assert.ok(contacts[0]?.blocked);
  assert.notEqual(attacker.activeSkillId, 'drill_rush');

  target.gyro.applySnapshot({ stock: 1, mounted: false, balls: [{
    id: 20, phase: 'setup', position: [0, 0.33, 8], velocity: [0, 0, 0], warning: false,
  }] });
  assert.equal(target.gyro.hasIncomingShot(attacker, 0.55), false);
});

test('Simon advances after blocking when the next Steel Ball has cleared', () => {
  for (const situation of ['clear', 'followup', 'recovery']) {
    const match = makeMatch(undefined, 'neutral', true, 'simon', 'gyro');
    const { attacker, target, vfx, cb, contacts } = match;
    target.position.z = 15;
    attacker.parryCooldown = 1;
    target.faceTarget(attacker);
    const ai = new FighterAI('hard', () => 0);
    target.gyro.launchGolden(138, false, attacker);
    for (let i = 0; i < 35 && !contacts.length; i++) {
      ai.update(tick, attacker, target, vfx, cb);
      match.step();
    }
    assert.ok(contacts[0]?.blocked);
    assert.equal(contacts[0].parried, false);
    while (attacker.inBlockstun) {
      ai.update(tick, attacker, target, vfx, cb);
      match.step();
    }
    if (situation === 'followup') target.gyro.launchGolden(138, false, attacker);
    if (situation === 'recovery') {
      target.state = 'skill';
      target.skillElapsed = 1;
      target.stateTimer = 0.33;
    }
    ai.update(tick, attacker, target, vfx, cb);
    if (situation === 'followup') assert.equal(attacker.isBlocking, true);
    else if (situation === 'recovery') assert.notEqual(attacker.activeSkillId, 'drill_rush');
    else {
      assert.ok(attacker.state === 'move' || attacker.state === 'dash');
      assert.ok(attacker.velocity.z > 0);
    }
  }
});

test('Simon base drill advances against Gojo and stops on his body', () => {
  const match = makeMatch(undefined, 'neutral', true, 'simon', 'gojo');
  const { attacker, target, vfx, cb } = match;
  target.position.z = 2.6;
  assert.ok(attacker.useSkill(0, target, vfx, cb));
  run(match, 23);
  assert.ok(attacker.position.z > 1);
  const bodyContact = 1.35 * (attacker.combatScale + target.combatScale) / 2;
  assert.ok(target.position.z - attacker.position.z >= bodyContact - 1e-6);

  const skillChoice = makeMatch(undefined, 'neutral', true, 'simon', 'gojo');
  const { attacker: simon, target: gojo, vfx: arena } = skillChoice;
  gojo.position.z = 8;
  gojo.state = 'hitstun';
  gojo.stateTimer = 0.55;
  assert.equal(rankAvailableSkills(simon, gojo, 8, [])[0]?.skill.id, 'drill_rush');
  arena.spawnProjectile({ ownerId: 1, position: new Vector3(0, 1.4, 5), velocity: new Vector3(0, 0, -35),
    radius: 0.35, damage: 80, knockback: 8, maxAge: 1, kind: 'orb', color: 0xffffff });
  assert.ok(rankAvailableSkills(simon, gojo, 8, arena.projectiles).every(choice => choice.slot !== 0));
});

test('Simon CPU intercepts a readable projectile and guards when it arrives too early', () => {
  for (const [difficulty, distance, expectsBarrier] of [
    ['hard', 8, false], ['hard', 18, true], ['expert', 17, true],
  ]) {
    const match = makeMatch(undefined, 'neutral', true, 'simon', 'gojo');
    const { attacker, target, vfx, cb } = match;
    attacker.awakened = true;
    attacker.awakeningTimer = 10;
    attacker.move = () => {};
    target.position.z = distance;
    vfx.spawnProjectile({ ownerId: 1, position: new Vector3(0, 1.4, distance), velocity: new Vector3(0, 0, -35),
      radius: 0.35, damage: 80, knockback: 8, maxAge: 1, kind: 'orb', color: 0xffffff });
    const ai = new FighterAI(difficulty, () => 0);
    const advance = projectileTick(match);
    let barrier = false;
    let guarded = false;
    for (let i = 0; i < 30 && vfx.projectiles.length; i++) {
      ai.update(tick, attacker, target, vfx, cb);
      match.step();
      barrier ||= attacker.activeSkillId === 'spiral_boomerang';
      guarded ||= attacker.isBlocking;
      advance();
    }
    assert.equal(barrier, expectsBarrier, `${difficulty} at ${distance}, guard ${guarded}, HP ${attacker.hp}`);
    if (barrier) assert.equal(attacker.hp, attacker.maxHp);
    else assert.equal(guarded, false, 'the shot arrived before the minimum reaction');
  }
});

test('AI prioritizes Simons situational utility and filters invulnerability and cooldown', async () => {
  const { rankAvailableSkills } = await vite.ssrLoadModule('/src/combat/aiSkillPolicy.ts');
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
  target.state = 'getup';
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
    assert.deepEqual(contacts.map(({ damage }) => damage), expected.map(d => Math.round(d * (target.config.damageTakenMult ?? 1))), id);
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
  for (let i = 0; i < 779; i++) game.rechargeAssists(tick);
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
  const { LabAnalysis } = await vite.ssrLoadModule('/src/lab/labAnalysis.ts');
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
    await vite.ssrLoadModule('/src/combat/hitboxes.ts');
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
  const { LAB_SCENARIOS } = await vite.ssrLoadModule('/src/lab/combatLab.ts');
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

test('Gyro prioritizes mounting against Gojo recovery and avoids mounting into an incoming shot', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro', 'gojo');
  const { attacker, target, vfx, cb } = match;
  target.position.z = 9;
  assert.ok(target.useSkill(0, attacker, vfx, cb));
  assert.ok(rankAvailableSkills(attacker, target, 9, []).every(choice => choice.slot !== 2));
  for (let i = 0; i < 40 && target.actionRecovery <= 0; i++) match.step();
  assert.ok(target.actionRecovery > 0);
  assert.equal(rankAvailableSkills(attacker, target, 9, vfx.projectiles)[0]?.slot === 2, false);
  assert.equal(rankAvailableSkills(attacker, target, 9, [])[0]?.slot, 2);
  assert.ok(attacker.useSkill(2, target, vfx, cb));
  const launchAfter = Math.ceil(attacker.skillStartup / tick);
  run(match, launchAfter);
  assert.equal(attacker.gyro.mounted, true);
  assert.ok(attacker.invulnTimer > 0);
  run(match, 24);
  assert.ok(attacker.position.distanceTo(target.position) <= 4);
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
  assert.equal(attacker.activeUltimate.name, 'Lição 5');
  attacker.stormGauge = 100;
  assert.equal(attacker.activeUltimate.name, 'Lição 5');
  assert.equal(attacker.useSkill(2, target, vfx, cb), true);
  run(match, 27);
  assert.equal(attacker.gyro.mounted, false);
  assert.ok(attacker.skillCooldowns[2] > 10);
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
    assert.equal(attacker.activeUltimate.name, 'Rotação Infinita');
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
  assert.equal(mounted.attacker.activeUltimate.name, 'Lição 5');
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
  assert.equal(foot.attacker.activeUltimate.name, 'Barragem Espiral');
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
  assert.equal(attacker.activeUltimate.name, 'Barragem Áurea');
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

test('locomoção terrestre alcança a meta com arrancada, inversão e freio próprios', () => {
  const velocity = new Vector3();
  const input = new Vector3(1, 0, 0);
  const speed = FIGHTER_CONFIGS.itadori.moveSpeed;

  steerLocomotion(velocity, input, speed, true, tick);
  const accelerated = speed * (1 - Math.exp(-24 * tick));
  assert.ok(Math.abs(velocity.x - accelerated) < 1e-9);

  input.x = -1;
  steerLocomotion(velocity, input, speed, true, tick);
  const reversed = -speed + (accelerated + speed) * Math.exp(-32 * tick);
  assert.ok(velocity.x < 0 && Math.abs(velocity.x - reversed) < 1e-9);

  input.x = 0;
  steerLocomotion(velocity, input, speed, true, tick);
  assert.ok(Math.abs(velocity.x - reversed * Math.exp(-20 * tick)) < 1e-9);
});

test('direção no ar acelera lateralmente e preserva a altura e os 57 ticks do pulo', () => {
  for (const fighterId of ['itadori', 'whitebeard']) {
    const stationary = makeMatch(undefined, 'neutral', true, fighterId);
    const steering = makeMatch(undefined, 'neutral', true, fighterId);
    const input = new Vector3(1, 0, 0);
    stationary.attacker.jump();
    steering.attacker.jump();

    let peak = 0;
    let landed = 0;
    for (let frame = 1; frame <= 60; frame++) {
      steering.attacker.move(input, tick, steering.target, false);
      stationary.step();
      steering.step();
      assert.equal(steering.attacker.position.y, stationary.attacker.position.y);
      peak = Math.max(peak, steering.attacker.position.y);
      if (!landed && steering.attacker.onGround) {
        landed = frame;
        break;
      }
    }
    assert.equal(landed, 57);
    assert.ok(peak > 3.72 && peak < 3.74);
    assert.ok(steering.attacker.position.x > 0);
    assert.equal(stationary.attacker.position.x, 0);
  }

  const velocity = new Vector3(0, 8, 0);
  steerLocomotion(velocity, new Vector3(1, 0, 0), 10, false, tick);
  assert.ok(Math.abs(velocity.x - 10 * 0.32 * (1 - Math.exp(-3 * tick))) < 1e-9);
  assert.equal(velocity.y, 8);
});

test('câmera livre usa a frente do lutador e mantém o eixo enquanto a direção está pressionada', () => {
  const { attacker: p1, target: p2 } = makeMatch();
  p1.yaw = Math.PI / 2;
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1, p2, localFighterSlot: 0, matchMode: 'training', lockedOn: false, camYaw: 0,
    keys: new Set(['KeyW']), keybinds: loadKeybinds(), analogMove: { x: 0, y: 0 },
    _camForward: new Vector3(), _camRight: new Vector3(), _moveDir: new Vector3(),
    freeMoveHeading: new CharacterMoveHeading(),
  });
  assert.ok(game.getMoveVector().distanceTo(new Vector3(1, 0, 0)) < 1e-8);
  p1.yaw = 0;
  game.camYaw = Math.PI / 4;
  assert.ok(game.getMoveVector().distanceTo(new Vector3(1, 0, 0)) < 1e-8);
  game.keys.clear();
  assert.equal(game.getMoveVector().length(), 0);
  game.keys.add('KeyW');
  assert.ok(game.getMoveVector().distanceTo(new Vector3(0, 0, 1)) < 1e-8);
});

test('dash frontal em câmera livre respeita o cone e perde um alvo que cruza tarde', () => {
  for (const angle of [34, 36]) {
    const match = makeMatch();
    const { attacker, target, vfx, cb } = match;
    const rad = angle * Math.PI / 180;
    attacker.yaw = 0;
    target.position.set(6 * Math.sin(rad), 0, 6 * Math.cos(rad));
    attacker.dash(new Vector3(0, 0, 1), target, vfx, cb, 0, false, true);
    assert.equal(attacker.yaw, 0);
    match.step();
    if (angle === 36) {
      assert.equal(attacker.yaw, 0);
      assert.equal(attacker.velocity.x, 0);
    } else {
      assert.ok(Math.abs(attacker.yaw - 4 * Math.PI / 180) < 1e-8);
      run(match, 3);
      const heading = attacker.yaw;
      target.position.set(attacker.position.x - 4, 0, attacker.position.z);
      run(match, 3);
      assert.equal(attacker.yaw, heading);
      assert.ok(attacker.velocity.z > 0);
    }
    assert.equal(match.contacts.length, 0);
  }
});

test('dash frontal guiado em câmera livre freia no alcance e respeita a guarda', () => {
  for (const guarded of [false, true]) {
    const match = makeMatch();
    const { attacker, target, vfx, cb, contacts } = match;
    attacker.yaw = 0;
    target.position.set(1, 0, 3.4);
    if (guarded) target.setBlocking(true, false);
    attacker.dash(new Vector3(), target, vfx, cb, 0, false);
    run(match, 14);
    assert.equal(contacts.length, 1);
    assert.equal(contacts[0].blocked, guarded);
    assert.ok(attacker.position.z < target.position.z);
    if (guarded) assert.equal(attacker.state, 'hitstun');
  }
});

test('queued snapshots cannot hold up dash notices or a defensive input', () => {
  const channels = new Map();
  const client = new FastCombatChannel({
    createDataChannel(label, options) {
      assert.equal(options.ordered, false);
      assert.equal(options.maxRetransmits, 0);
      const channel = { readyState: 'open', bufferedAmount: 0, sent: [], addEventListener() {},
        send(data) { this.sent.push(JSON.parse(data).message.type); } };
      channels.set(label, channel);
      return channel;
    },
  });
  const input = channels.get('pelea-combat-v1');
  const snapshots = channels.get('pelea-snapshots-v2');
  client.remoteReady = true;
  client.remoteSnapshots = true;
  client.send('match', { type: 'state_sync' });
  snapshots.bufferedAmount = 400;
  client.send('match', { type: 'state_sync' });
  client.send('match', { type: 'dash_notice' });
  client.send('match', { type: 'guest_input' });
  assert.deepEqual(snapshots.sent, ['state_sync']);
  assert.deepEqual(input.sent, ['dash_notice', 'guest_input']);
  client.remoteSnapshots = false;
  client.send('match', { type: 'state_sync' });
  assert.deepEqual(input.sent, ['dash_notice', 'guest_input', 'state_sync']);
});

test('fast and reliable dash notices share a single replay and stale notices fade out', () => {
  const { attacker, target, vfx } = makeMatch();
  const mirror = Object.assign(Object.create(BattleGame.prototype), {
    running: true, matchMode: 'online_guest', p1: attacker, p2: target, vfx,
    roundNumber: 1, roundTransitionTimer: 0, lastSyncSeq: 20, dashNoticeSeq: 0, recentDashNotices: new Set(),
  });
  let cues = 0;
  vfx.replayAfterimage = () => { cues++; };
  const effect = { fx: 'afterimage', x: 0, y: 0, z: 0, pattern: 2 };
  mirror.handleNetMessage({ type: 'dash_notice', seq: 1, round: 1, snapshot: 20, effect });
  mirror.handleNetMessage({ type: 'event_fx', ...effect, dashNoticeSeq: 1, dashNoticeRound: 1, dashNoticeSnapshot: 20 });
  mirror.handleNetMessage({ type: 'dash_notice', seq: 2, round: 0, snapshot: 20, effect });
  mirror.handleNetMessage({ type: 'dash_notice', seq: 3, round: 1, snapshot: 12, effect });
  assert.equal(cues, 1);
});

test('unordered remote guard keeps the latest release and a duplicate cannot rearm parry', () => {
  const { attacker, target, vfx, cb } = makeMatch();
  const game = Object.assign(Object.create(BattleGame.prototype), {
    running: true, matchMode: 'online_host', p1: attacker, p2: target, vfx, combatCallbacks: cb,
    roundNumber: 1, roundTransitionTimer: 0, lastRemoteInput: [-1, -1], lastRemoteGuardPress: [0, 0],
    remoteMoveVec: new Vector3(),
  });
  const guard = (inputSeq, blocking, guardPress) => game.handleNetMessage({
    type: 'guest_input', moveX: 0, moveZ: 0, inputRound: 1, inputSeq, blocking, guardPress,
  });
  guard(1, true, 1);
  assert.equal(target.isParryWindowActive(), true);
  assert.equal(target.guard, target.maxGuard - 8);
  guard(2, false, 1);
  guard(1, true, 1);
  assert.equal(target.isBlocking, false);
  target.parryCooldown = 0;
  guard(3, true, 1);
  assert.equal(target.isBlocking, true);
  assert.equal(target.isParryWindowActive(), false);
  assert.equal(target.guard, target.maxGuard - 8);
  guard(4, false, 1);
  guard(5, true, 2);
  assert.equal(target.isParryWindowActive(), true);
  assert.equal(target.guard, target.maxGuard - 16);
});

test('unordered copies of a sidestep execute once and expire with the host snapshot sequence', () => {
  const { attacker, target, vfx, cb } = makeMatch();
  const game = Object.assign(Object.create(BattleGame.prototype), {
    running: true, matchMode: 'online_host', p1: attacker, p2: target, vfx, combatCallbacks: cb,
    roundNumber: 1, netSeq: 16, roundTransitionTimer: 0, lastRemoteInput: [-1, -1],
    lastRemoteDodge: [-1, -1], lastRemoteGuardPress: [0, 0], remoteMoveVec: new Vector3(), _v1: new Vector3(),
  });
  let dodges = 0;
  const dash = target.dash.bind(target);
  target.dash = (...args) => { dodges++; dash(...args); };
  const evade = (inputSeq, dodgeUntil, inputRound = 1) => game.handleNetMessage({
    type: 'guest_input', moveX: 1, moveZ: 0, inputRound, inputSeq, blocking: false, guardPress: 0,
    dodgeUntil, action: { kind: 'dash', dirX: 1, dirZ: 0, lateral: 1 },
  });
  evade(1, 22);
  evade(1, 22);
  evade(2, 15);
  evade(3, 24, 0);
  assert.equal(target.state, 'dash');
  assert.equal(dodges, 1);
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
  for (let frame = 0; frame < 120 && !defender.canAct(); frame++) {
    defender.update(tick, host.vfx, host.combatCallbacks, attacker);
  }
  assert.ok(defender.canAct());
  assert.equal(host.p2ComboCount, 0);
  sync();
  assert.equal(guest.comboCount, 0);
  assert.equal(guest.comboTimer, 0);
  assert.equal(comboClasses.has('hidden'), true);
  defender.receiveHit(attacker, 50, new Vector3(), false, host.vfx, host.combatCallbacks);
  sync();
  assert.equal(guest.comboCount, 1);
  assert.equal(guest.comboDamage, 50);
});

test('HUD keeps grounded combo damage until recovery and starts a clean string afterward', () => {
  const { attacker, target, vfx } = makeMatch();
  const game = Object.assign(Object.create(BattleGame.prototype), {
    p1: attacker, p2: target, hud: {}, comboCount: 0, comboDamage: 0,
  });
  const cb = game.createCombatCallbacks();
  const hit = (damage, heavy) => target.receiveHit(attacker, damage, new Vector3(), heavy, vfx, cb);
  hit(40, false);
  hit(60, true);
  assert.equal(target.state, 'knockdown');
  assert.deepEqual([game.comboCount, game.comboDamage], [2, 100]);
  for (let frame = 0; frame < 90 && !target.canAct(); frame++) target.update(tick, vfx, cb, attacker);
  assert.ok(target.canAct());
  target.setBlocking(true, false);
  assert.equal(hit(50, false), 'blocked');
  assert.deepEqual([game.comboCount, game.comboDamage], [0, 0]);
  target.setBlocking(false);
  assert.equal(hit(30, false), 'hit');
  assert.deepEqual([game.comboCount, game.comboDamage], [1, 30]);
});

test('Hard CPU checks the first Rajada contact before choosing a skill cancel', () => {
  for (const [phaseAge, expected] of [[0.30, 'attack'], [0.18, 'skill']]) {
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
    ai.opponentPhase = 'hitstun';
    ai.opponentHealth = target.hp;
    ai.phaseAge = phaseAge;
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

test('high damage alone does not qualify for the Ultimate floor and expired scaling clears after stun', () => {
  for (const ultimateHit of [false, true]) {
    const match = makeMatch();
    const { attacker, target, vfx, cb, contacts } = match;
    target.state = 'hitstun';
    target.hitsTakenInCombo = 10;
    target.receiveHit(attacker, 300, new Vector3(), false, vfx, cb, false, { ultimateHit, hitstun: 2 });
    assert.equal(contacts[0].damage, ultimateHit ? 195 : 105);
    run(match, 105);
    assert.equal(target.hitsTakenInCombo, 11);
    run(match, 25);
    assert.equal(target.hitsTakenInCombo, 0);
  }
});

test('a new opening gets full damage immediately after recovery and movement', () => {
  for (const heavy of [true, false]) {
    const match = makeMatch();
    const { attacker, target, vfx, cb, contacts } = match;
    target.state = 'hitstun';
    target.hitsTakenInCombo = 10;
    target.receiveHit(attacker, 100, new Vector3(), heavy, vfx, cb, false, { hitstun: 0.3 });
    assert.equal(contacts[0].damage, 35);
    for (let i = 0; i < 60 && !target.canAct(); i++) match.step();
    target.move(new Vector3(1, 0, 0), tick, attacker, false);
    assert.equal(target.state, 'move');
    target.receiveHit(attacker, 100, new Vector3(), false, vfx, cb);
    assert.equal(contacts[1].damage, 100);
  }
});

test('Gyro can contest Gojo from the edge of grounded M1 range', () => {
  const match = makeMatch(undefined, 'neutral', true, 'gyro', 'gojo');
  const { attacker, target, vfx, cb, contacts } = match;
  target.position.z = 5.3;
  attacker.attackM1(target, vfx, cb);
  run(match, 10);
  assert.ok(contacts[0]?.damage > 0);
});

test('combat balance benchmark samples the registry and seeded mirror rounds', (context) => {
  for (const id of Object.keys(FIGHTER_CONFIGS)) {
    const strings = [];
    for (const route of ['neutral', 'up', 'down']) {
      const match = makeMatch(undefined, route, true, id);
      const { attacker, target, vfx, cb, contacts } = match;
      let hitstop = 0;
      let pause = 0;
      cb.onHitstop = seconds => { pause = Math.max(pause, seconds); };
      attacker.attackM1(target, vfx, cb);
      let frames = 0;
      const stages = [0, 0, 0, 0];
      while (frames < 360 && attacker.state === 'attack') {
        frames++;
        const count = contacts.length;
        match.step();
        hitstop += pause;
        pause = 0;
        for (const hit of contacts.slice(count)) stages[attacker.comboStep - 1] += hit.damage;
        if (attacker.comboStep < 4 && attacker.canComboCancel('m1')) attacker.attackM1(target, vfx, cb, route);
      }
      const damage = stages.reduce((total, hit) => total + hit, 0);
      assert.ok(stages[3] > 0 && frames < 360, id + '/' + route);
      strings.push({ route, hits: contacts.length, stages, damage, percent: +(damage / target.maxHp * 100).toFixed(1),
        seconds: +(frames * tick + hitstop).toFixed(2), storm: +attacker.stormGauge.toFixed(1) });
    }
    const match = makeMatch(undefined, 'neutral', true, id, id);
    const { attacker, target, vfx, cb } = match;
    const controllers = [new FighterAI('hard', seededRandom(47)), new FighterAI('hard', seededRandom(219))];
    const advanceProjectiles = projectileTick(match);
    attacker.position.z = -6;
    target.position.z = 6;
    let frames = 0;
    let neutral = 0;
    const locked = [0, 0];
    while (frames < 99 * 60 && attacker.hp > 0 && target.hp > 0) {
      frames++;
      controllers[0].update(tick, attacker, target, vfx, cb);
      controllers[1].update(tick, target, attacker, vfx, cb);
      match.step();
      advanceProjectiles();
      vfx.updateEffects(tick);
      if ([attacker, target].every(fighter => fighter.canAct())) neutral++;
      for (const [slot, fighter] of [attacker, target].entries()) {
        if (['hitstun', 'knockdown', 'getup', 'captured'].includes(fighter.state)) locked[slot]++;
      }
    }
    const config = FIGHTER_CONFIGS[id];
    const skillData = kit => kit.map(({ id, damage, startup, recovery, cooldown, hitstun, range }) =>
      ({ id, damage, startup, recovery, cooldown, hitstun, range }));
    context.diagnostic(JSON.stringify({ id, hp: config.maxHp, movement: config.moveSpeed, meleeRange: config.frameData.meleeRange,
      skills: skillData(config.skills), awakened: skillData(config.awakenedSkills), assist: config.assistConfig?.damage,
      ultimates: [config.ultimate.damage, config.awakenedUltimate.damage], strings,
      mirror: { seconds: +(frames * tick).toFixed(2), ko: Math.min(attacker.hp, target.hp) === 0,
        freeTogether: +(neutral * tick).toFixed(2), locked: locked.map(count => +(count * tick).toFixed(2)),
        damage: [target.maxHp - target.hp, attacker.maxHp - attacker.hp] } }));
  }
});

test('CPU can spend a lone charge on a legal Hebi confirm at low health', () => {
  const match = makeMatch(undefined, 'neutral', true, 'sasuke');
  const { attacker, target, vfx, cb } = match;
  attacker.hp = attacker.maxHp * 0.3;
  const ai = new FighterAI('hard', () => 0);
  attacker.attackM1(target, vfx, cb);
  for (let frame = 0; frame < 100 && !attacker.canComboCancel('assist'); frame++) {
    match.step();
    if (attacker.canComboCancel('m1') && attacker.comboStep === 1) attacker.attackM1(target, vfx, cb);
  }
  assert.ok(attacker.canComboCancel('assist'));
  assert.equal(ai.shouldCallAssist(attacker, target, 0, 2), false);
  assert.equal(ai.shouldCallAssist(attacker, target, 2, 2), false);
  assert.equal(ai.shouldCallAssist(attacker, target, 1, 2), true);
  assert.equal(ai.shouldCallAssist(attacker, target, 1, 2), false);
});

test('CPU saves Breaker after the last contact of a neutral finisher', () => {
  const match = makeMatch();
  const { attacker, target, vfx, cb } = match;
  const ai = new FighterAI('hard', () => 0);
  attacker.state = 'attack';
  attacker.comboStep = attacker.comboLength;
  attacker.attackHitDone = true;
  target.state = 'hitstun';
  target.hitsTakenInCombo = 4;
  let attempts = 0;
  const actions = { avoidance: null, tryBreaker: () => { attempts++; return true; } };
  ai.update(tick, target, attacker, vfx, cb, actions);
  assert.equal(attempts, 0);
  attacker.attackHitDone = false;
  ai.update(tick, target, attacker, vfx, cb, actions);
  assert.equal(attempts, 1);
});

test('Awakened Hebi closes the ground gap and creates an aerial opening only at a safe distance', () => {
  for (const [difficulty, distance, jumps] of [['normal', 4.2, false], ['expert', 4.2, false], ['expert', 6.5, true]]) {
    const { attacker, target, vfx, cb } = makeMatch(undefined, 'neutral', true, 'sasuke');
    attacker.awakened = true;
    attacker.skillCooldowns = [10, 10, 10, 0];
    target.position.z = distance;
    const ai = new FighterAI(difficulty, () => 0.5);
    ai.decisionTimer = 0;
    ai.skillBreathTimer = 0;
    ai.update(tick, attacker, target, vfx, cb);
    if (!jumps) {
      assert.equal(attacker.state, 'move');
      assert.ok(attacker.velocity.z > 0);
    } else {
      assert.equal(attacker.state, 'jump');
      assert.equal(attacker.onGround, false);
    }
  }
});

test('Whitebeard CPU uses bisento reach in base and Haki to capitalize on an awakening opening', () => {
  for (const awakened of [false, true]) {
    const { attacker, target, vfx, cb } = makeMatch(undefined, 'neutral', true, 'whitebeard');
    attacker.awakened = awakened;
    attacker.awakeningTimer = awakened ? 10 : 0;
    target.position.z = awakened ? 5 : 4.25;
    if (awakened) {
      target.state = 'hitstun';
      target.stateTimer = 0.65;
    }
    const ai = new FighterAI('hard', () => 0);
    ai.decisionTimer = 0;
    ai.skillBreathTimer = 0;
    ai.update(tick, attacker, target, vfx, cb);
    assert.equal(attacker.state, awakened ? 'skill' : 'attack');
    if (awakened) assert.equal(attacker.activeSkillId, 'conqueror_haki');
  }
});

test('CPU prioritizes Red into a reachable Blue and saves Gyro recall for the return path', () => {
  const gojo = makeMatch(undefined, 'neutral', true, 'gojo');
  gojo.attacker.awakened = true;
  gojo.target.position.z = 12;
  gojo.vfx.spawnProjectile({
    ownerId: 0, tag: 'gojo_blue', kind: 'orb', position: new Vector3(0, 2.3, 8), velocity: new Vector3(),
    radius: 1.75, damage: 30, knockback: 2, maxAge: 5.5, color: 0x38bdf8,
  });
  assert.equal(rankAvailableSkills(gojo.attacker, gojo.target, 12, gojo.vfx.projectiles)[0]?.skill.id, 'red');
  const gojoAI = new FighterAI('hard', () => 0);
  gojoAI.decisionTimer = 0;
  gojoAI.update(tick, gojo.attacker, gojo.target, gojo.vfx, gojo.cb);
  assert.equal(gojo.attacker.activeSkillId, 'red');

  const { attacker, target, vfx } = makeMatch(undefined, 'neutral', true, 'gyro');
  attacker.gyro.applySnapshot({
    stock: 2, mounted: false,
    balls: [{ id: 1, phase: 'setup', position: [0, 0.33, 8], velocity: [0, 0, 0], warning: false }],
  });
  target.position.set(0, 0, 4);
  assert.equal(rankAvailableSkills(attacker, target, 4, vfx.projectiles)[0]?.skill.id, 'resonant_recall');
  target.position.set(4, 0, 0);
  assert.ok(!rankAvailableSkills(attacker, target, 4, vfx.projectiles).some(({ skill }) => skill.id === 'resonant_recall'));
});

test('advanced Itadori uses Manji against an incoming grounded dash and Easy keeps basic defense', () => {
  for (const difficulty of ['easy', 'expert']) {
    const { attacker, target, vfx, cb } = makeMatch(undefined, 'neutral', true, 'itadori');
    target.position.z = 3.2;
    target.velocity.z = -25;
    target.state = 'dash';
    const ai = new FighterAI(difficulty, () => 0);
    for (let frame = 0; frame < 11; frame++) {
      ai.update(tick, attacker, target, vfx, cb);
      assert.notEqual(attacker.activeSkillId, 'manji_kick');
    }
    ai.update(tick, attacker, target, vfx, cb);
    assert.equal(attacker.activeSkillId === 'manji_kick', difficulty === 'expert');
  }
});

test('Expert calls ranged cover during recovery once and saves close assists for confirms', () => {
  const { attacker, target, vfx, cb } = makeMatch(undefined, 'neutral', true, 'gojo');
  const scene = new Scene();
  const ranged = new Fighter(0, FIGHTER_CONFIGS.sasuke, scene, new Vector3());
  const close = new Fighter(0, FIGHTER_CONFIGS.itadori, scene, new Vector3());
  target.position.z = 7;
  target.state = 'attack';
  target.comboStep = target.comboLength;
  target.attackHitDone = true;
  target.attackElapsed = 1;
  target.stateTimer = 0.9;
  const expert = new FighterAI('expert', () => 0);
  const hard = new FighterAI('hard', () => 0);
  assert.equal(hard.shouldCallAssist(attacker, target, 2, 2, ranged), false);
  assert.equal(expert.shouldCallAssist(attacker, target, 2, 2, ranged), false);
  expert.update(tick, attacker, target, vfx, cb);
  expert.update(0.2, attacker, target, vfx, cb);
  assert.equal(expert.shouldCallAssist(attacker, target, 2, 2, close), false);
  assert.equal(expert.shouldCallAssist(attacker, target, 2, 2, ranged), true);
  assert.equal(expert.shouldCallAssist(attacker, target, 2, 2, ranged), false);
});

test('round pacing benchmark measures mixed matchups with Assist and Breaker', (context) => {
  const roster = Object.keys(FIGHTER_CONFIGS);
  const fullRoster = process.env.PELEA_FULL_MATCHUP_BENCHMARK === '1';
  const pairs = fullRoster ? roster.flatMap((id, index) => roster.slice(index + 1).map(rival => [id, rival]))
    : [['gojo', 'gyro'], ['sasuke', 'itadori']];
  const fighterFilter = process.env.PELEA_MATCHUP_FIGHTER;
  for (const pair of pairs.filter(pair => !fighterFilter || pair.includes(fighterFilter))) {
    const sharedAssists = ['simon', 'gojo', 'whitebeard', 'itadori'].filter(id => !pair.includes(id));
    const scenarios = [47, 119].flatMap(seed =>
      (fullRoster ? sharedAssists.slice(0, 2) : ['simon']).map(assistId => ({ seed, assistId })));
    for (const order of [pair, [...pair].reverse()]) {
      for (const { seed, assistId } of scenarios) {
        const match = makeMatch(undefined, 'neutral', true, ...order);
        const { attacker, target, vfx, cb } = match;
        const fighters = [attacker, target];
        const assistFighters = fighters.map((owner, side) =>
          new Fighter(side, FIGHTER_CONFIGS[assistId], new Scene(), new Vector3(), 'default', undefined, owner));
        const game = Object.assign(Object.create(BattleGame.prototype), {
          p1: attacker, p2: target, vfx, combatCallbacks: cb, showToast: noOp,
          assistFighters, assistCharges: [2, 2], assistRecharge: [0, 0], assistActiveTimers: [0, 0],
          roundTransitionTimer: 0, cinematicTimer: 0, hud: {}, keys: new Set(), keybinds: { block: 'guard' },
          _v1: new Vector3(), _v2: new Vector3(), _v3: new Vector3(),
        });
        const advancingCombos = [0, 0];
        const openings = [[], []];
        const finishOpening = side => {
          if (advancingCombos[side] > 0) openings[side].push(advancingCombos[side]);
          advancingCombos[side] = 0;
        };
        const breakdown = fighters.map(() => ({ assists: 0, breakers: 0, ultimates: 0, awakenings: 0 }));
        const actions = fighters.map(() => ({ m1: { starts: 0, contacts: 0, blocked: 0 }, skills: {} }));
        const lastCast = [null, null];
        const observeCasts = () => {
          for (const [side, fighter] of fighters.entries()) {
            const cast = fighter.activeSkillCast;
            if (fighter.state !== 'skill' || !cast || cast === lastCast[side]) continue;
            lastCast[side] = cast;
            const row = actions[side].skills[cast.definition.id] ??= { starts: 0, interrupted: 0 };
            row.starts++;
          }
        };
        cb.onLabContact = (source, defender, contact) => {
          if (!fighters.includes(source) || !fighters.includes(defender) || contact.step === undefined) return;
          const m1 = actions[source.slotIndex].m1;
          if (contact.result === 'hit') m1.contacts++;
          if (contact.result === 'block') m1.blocked++;
        };
        cb.onComboEnd = defender => finishOpening(1 - defender.slotIndex);
        cb.onHit = (source, defender, damage, _heavy, blocked, parried, environmental) => {
          if (fighters.includes(defender) && !blocked && !parried && !environmental && damage > 0) {
            advancingCombos[source.slotIndex] += damage;
          }
        };
        const callAssist = side => {
          const spentBefore = game.assistCharges[side];
          const called = game.summonAssist(side);
          const spent = spentBefore - game.assistCharges[side];
          if (spent === 1) breakdown[side].assists++;
          if (spent === 2) {
            breakdown[side].breakers++;
            finishOpening(1 - side);
          }
          return called;
        };
        cb.onAssistCancel = owner => callAssist(owner.slotIndex);
        const controllers = [new FighterAI('hard', seededRandom(seed)), new FighterAI('hard', seededRandom(seed + 172))];
        attacker.position.z = -6;
        target.position.z = 6;
        let frames = 0;
        let rescueFrames = 0;
        let neutralTicks = 0;
        const emptyChargeTicks = [0, 0];
        const rechargeSeconds = process.env.PELEA_ASSIST_BENCHMARK_SECONDS === undefined
          ? undefined : Number(process.env.PELEA_ASSIST_BENCHMARK_SECONDS);
        assert.ok(rechargeSeconds === undefined || (Number.isFinite(rechargeSeconds) && rechargeSeconds > 0));
        while (frames < 99 * 60 && fighters.every(fighter => fighter.hp > 0)) {
          if (game.updateAssistRescue(tick)) {
            rescueFrames++;
            vfx.updateEffects(tick);
            continue;
          }
          frames++;
          for (const side of [0, 1]) if (game.assistCharges[side] === 0) emptyChargeTicks[side]++;
          if (fighters.every(fighter => fighter.canAct())) neutralTicks++;
          for (const [side, fighter] of fighters.entries()) {
            const rival = fighters[1 - side];
            const previousState = fighter.state;
            const previousStep = fighter.comboStep;
            controllers[side].update(tick, fighter, rival, vfx, cb, {
              avoidance: null, tryBreaker: () => callAssist(side),
            });
            if (fighter.state === 'attack' && (previousState !== 'attack' || previousStep !== fighter.comboStep)) {
              actions[side].m1.starts++;
            }
            if (fighter.state !== previousState && fighter.state === 'ultimate') breakdown[side].ultimates++;
            if (fighter.state !== previousState && fighter.state === 'awakening') breakdown[side].awakenings++;
            if (game.assistRescue) break;
          }
          observeCasts();
          if (game.assistRescue) continue;
          for (const [side, fighter] of fighters.entries()) {
            fighter.update(tick, vfx, cb, fighters[1 - side],
              game.assistActiveTimers[1 - side] > 0 ? assistFighters[1 - side] : undefined);
          }
          for (const [side, fighter] of fighters.entries()) {
            if (controllers[side].shouldCallAssist(fighter, fighters[1 - side], game.assistCharges[side], 2, assistFighters[side])) {
              callAssist(side);
            }
          }
          game.rechargeAssists(tick, rechargeSeconds);
          game.updateAssists(tick);
          vfx.updateProjectiles(tick);
          game.resolveProjectiles(tick);
          vfx.expireProjectiles();
          vfx.updateEffects(tick);
          observeCasts();
          for (const [side, fighter] of fighters.entries()) {
            const cast = lastCast[side];
            if (!cast || fighter.state === 'skill') continue;
            if (['hitstun', 'knockdown', 'captured'].includes(fighter.state)) {
              actions[side].skills[cast.definition.id].interrupted++;
            }
            lastCast[side] = null;
          }
        }
        fighters.forEach((_, side) => finishOpening(side));
        const hp = fighters.map(fighter => Math.max(0, fighter.hp / fighter.maxHp));
        const winner = order[hp[0] >= hp[1] ? 0 : 1];
        assert.ok(openings.some(samples => samples.length > 0), order.join('/'));
        context.diagnostic(JSON.stringify({ order, seed, assistId, winner, ko: hp.includes(0),
          remainingHpPercent: hp.map(value => +(value * 100).toFixed(1)), seconds: +(frames * tick).toFixed(2),
          rescueSeconds: +(rescueFrames * tick).toFixed(2), bothActionableSeconds: +(neutralTicks * tick).toFixed(2),
          emptyChargeSeconds: emptyChargeTicks.map(ticks => +(ticks * tick).toFixed(2)),
          openings: openings.map((samples, side) => {
            const maxHp = fighters[1 - side].maxHp;
            return { count: samples.length,
              meanPercent: samples.length ? +(samples.reduce((a, b) => a + b, 0) * 100 / samples.length / maxHp).toFixed(1) : null,
              maxPercent: samples.length ? +(Math.max(...samples) * 100 / maxHp).toFixed(1) : null };
          }), breakdown, actions }));
      }
    }
  }
});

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

test('Hebi makes progress on every roster matchup in seeded base and Awakening openings', (context) => {
  for (const rival of ['gojo', 'whitebeard', 'itadori', 'simon', 'gyro']) {
    const results = [];
    for (const startsAwakened of [false, true]) {
      const match = makeMatch(undefined, 'neutral', true, 'sasuke', rival);
      const { attacker, target, vfx, cb } = match;
      if (startsAwakened) awakenHebi(match);
      const sasuke = new FighterAI('hard', seededRandom(47));
      const opponent = new FighterAI('hard', seededRandom(219));
      const updateProjectiles = projectileTick(match);
      attacker.position.set(0, 0, -6);
      target.position.set(0, 0, 6);
      for (let frame = 0; frame < 2700 && attacker.hp > 0 && target.hp > 0; frame++) {
        sasuke.update(tick, attacker, target, vfx, cb);
        opponent.update(tick, target, attacker, vfx, cb);
        match.step();
        updateProjectiles();
        vfx.updateEffects(tick);
      }
      const damage = [target.maxHp - target.hp, attacker.maxHp - attacker.hp];
      assert.ok(damage.every(value => Number.isFinite(value) && value > 0), `${rival}/${startsAwakened} dano ${damage}`);
      results.push(damage.join('/'));
    }
    context.diagnostic(rival + ' dano Sasuke/rival, base e abertura desperta: ' + results.join(' | '));
  }
});

test('CPU guard responds only after the configured delay to a visible attack', () => {
  for (const [difficulty, earliestTick] of [['easy', 30], ['normal', 21], ['hard', 16], ['expert', 11]]) {
    const { attacker, target, vfx, cb } = makeMatch(undefined, 'neutral', true, 'gojo');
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

test('CPU only reacts to executed moves and drops expired perceptions and round state', () => {
  const { attacker, target, vfx, cb } = makeMatch();
  const ai = new FighterAI('expert', () => 0);
  ai.decisionTimer = 10;
  target.activeSkillId = 'black_flash';
  target.bufferedCancel = { intent: { kind: 'skill', slot: 3 }, state: 'idle', remaining: 1 };
  for (let i = 0; i < 20; i++) ai.update(tick, attacker, target, vfx, cb);
  assert.equal(ai.metrics.responses, 0);
  assert.equal(ai.observedAction, '');
  target.state = 'hitstun';
  target.stateTimer = 0.6;
  const freshStagger = observeOpponent(target, 0.15).stagger;
  target.stateTimer = 0.1;
  assert.equal(observeOpponent(target, 0.15).stagger, freshStagger);
  target.state = 'skill';
  ai.update(tick, attacker, target, vfx, cb);
  assert.equal(ai.observedAction, 'skill');
  assert.equal(ai.metrics.responses, 0);
  target.state = 'idle';
  for (let i = 0; i < 20; i++) ai.update(tick, attacker, target, vfx, cb);
  assert.equal(ai.metrics.responses, 0);
  const nextRound = ai.forNextRound();
  assert.equal(nextRound.observedAction, '');
  assert.equal(nextRound.clock, 0);
  assert.equal(nextRound.metrics.responses, 0);
});

test('CPU cannot abandon a committed attack to guard or spend unavailable Storm', () => {
  const { attacker, target, vfx, cb } = makeMatch(undefined, 'neutral', true, 'gojo');
  const ai = new FighterAI('expert', () => 0);
  attacker.stormGauge = 0;
  attacker.attackM1(target, vfx, cb);
  target.state = 'grab';
  for (let frame = 0; frame < 24; frame++) ai.update(tick, attacker, target, vfx, cb);
  assert.equal(attacker.state, 'attack');
  assert.equal(attacker.isBlocking, false);
  assert.equal(attacker.stormGauge, 0);
  assert.equal(ai.shouldCallAssist(attacker, target, 0, 2), false);
});

test('CPU reaction occurs on the same simulation tick at different render rates', () => {
  const responses = [30, 60, 144].map(fps => {
    const { attacker, target, vfx, cb } = makeMatch(undefined, 'neutral', true, 'gojo');
    const ai = new FighterAI('expert', () => 0);
    target.state = 'attack';
    let accumulator = 0;
    let steps = 0;
    for (let frame = 0; frame < fps && !attacker.isBlocking; frame++) {
      accumulator += 1 / fps;
      while (accumulator + 1e-8 >= tick && !attacker.isBlocking) {
        ai.update(tick, attacker, target, vfx, cb);
        accumulator -= tick;
        steps++;
      }
    }
    assert.equal(attacker.isBlocking, true);
    return steps;
  });
  assert.deepEqual(responses, [responses[0], responses[0], responses[0]]);
});

test('matched readable attacks give Easy more missed responses than Expert over seeded trials', () => {
  function responses(difficulty) {
    let missed = 0;
    let reacted = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const { attacker, target, vfx, cb } = makeMatch();
      const ai = new FighterAI(difficulty, () => (seed - 0.5) / 24);
      ai.decisionTimer = 10;
      target.state = 'attack';
      for (let frame = 0; frame < 58; frame++) ai.update(tick, attacker, target, vfx, cb);
      missed += ai.metrics.missedOpportunities;
      reacted += ai.metrics.responses;
      vfx.dispose();
    }
    return { missed, reacted };
  }
  const easy = responses('easy');
  const expert = responses('expert');
  assert.equal(easy.reacted, 24);
  assert.equal(expert.reacted, 24);
  assert.ok(easy.missed > expert.missed, JSON.stringify({ easy, expert }));
});

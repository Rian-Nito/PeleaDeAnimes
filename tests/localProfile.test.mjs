import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null, ws: false } });
after(() => vite.close());
const { loadProgression, recordMatchOutcome, recordTrainingDrill, levelRewardOptions, claimLevelChoice } =
  await vite.ssrLoadModule('/src/engine/progression.ts');
const { localLevel, xpAtLevel, xpForNextLevel, weeklyMissions, readLocalProfile } =
  await vite.ssrLoadModule('/src/engine/localProfile.ts');

const key = 'ab3d_progression_v1';
const series = () => ({ p1Wins: 0, p2Wins: 0, currentStreak: 0, streakHolder: null });
const duel = { winnerSlot: 0, localSlot: 0, p1Fighter: 'gojo', p2Fighter: 'itadori', difficulty: 'normal', mode: 'ai' };

function storage(seed, run) {
  const data = new Map(seed ? [[key, JSON.stringify(seed)]] : []);
  globalThis.localStorage = { getItem: id => data.get(id) ?? null, setItem: (id, value) => data.set(id, value) };
  try { run(); } finally { delete globalThis.localStorage; }
}

test('curva de nível tem limites contínuos e migra marcos e progresso sem pagar duas vezes', () => {
  for (let level = 1; level <= 300; level++) {
    const threshold = xpAtLevel(level);
    assert.equal(localLevel(threshold).level, level);
    assert.equal(localLevel(threshold + xpForNextLevel(level) - 1).level, level);
  }
  storage({
    xp: 3625, totalMatches: 9, totalWins: 6, fighterWins: { gojo: 6 },
    unlockedSkins: ['gojo_glb', 'magalhaes'], redeemedCodes: ['MAGAL'],
    multiverse: { version: 3, boxes: { silver: 4 }, credits: 12 },
  }, () => {
    const data = loadProgression();
    assert.equal(data.profile.legacyXp, 3625);
    const level = localLevel(data.xp);
    assert.equal(level.level, 15);
    assert.equal(level.currentXp, Math.floor(level.nextLevelXp / 2));
    assert.equal(data.totalWins, 6);
    assert.deepEqual(data.unlockedSkins, ['gojo_glb', 'magalhaes']);
    assert.deepEqual(data.redeemedCodes, ['MAGAL']);
    assert.ok(data.unlockedGearIds.includes('mv_palette_crimson'));
    assert.equal(data.multiverse.boxes.silver, 5);
    assert.deepEqual(data.profile.levels, [3, 5, 10, 15]);
    assert.equal(loadProgression().multiverse.boxes.silver, 5);
    const item = levelRewardOptions(data, 10, 'gojo')[0];
    assert.equal(claimLevelChoice(data, 10, 'itadori', item.id), false);
    assert.equal(claimLevelChoice(data, 10, 'gojo', item.id), true);
    const restored = loadProgression();
    assert.equal(restored.profile.choices[10], item.id);
    assert.equal(claimLevelChoice(restored, 10, 'gojo', item.id), false);
  });
});

test('XP de repetição perde rendimento, respeita o teto e exclui Treino e espectador', () => storage(null, () => {
  const save = loadProgression();
  const scoreboard = series();
  const xp = Array.from({ length: 7 }, () => recordMatchOutcome(save, scoreboard, duel).xpGained);
  assert.deepEqual(xp, [65, 65, 65, 32, 32, 32, 0]);
  for (const difficulty of ['easy', 'normal', 'hard', 'expert']) recordMatchOutcome(save, scoreboard, { ...duel, p2Fighter: 'simon', difficulty });
  assert.equal(save.profile.pveXp, 400);
  const before = save.totalMatches;
  for (const mode of ['training', 'online_spectator']) assert.equal(recordMatchOutcome(save, scoreboard, { ...duel, mode }).xpGained, 0);
  assert.equal(save.totalMatches, before);
}));

test('uma trilha concluída mantém seu emblema e paga uma caixa só uma vez', () => storage(null, () => {
  const save = loadProgression();
  recordMatchOutcome(save, series(), { ...duel, observations: { participated: true, grabs: 0, signature: ['gojo'], awakened: ['gojo'] } });
  for (const drill of [0, 1, 2]) assert.equal(recordTrainingDrill(save, 'gojo', drill), true);
  const restored = loadProgression();
  assert.deepEqual(restored.profile.trailRewards, ['gojo']);
  assert.equal(restored.multiverse.boxes.bronze, 1);
  assert.equal(recordTrainingDrill(restored, 'gojo', 2), false);
  assert.equal(loadProgression().multiverse.boxes.bronze, 1);
}));

test('semanais rotacionam na segunda em Brasília e não retrocedem com o relógio', () => {
  const sunday = new Date('2026-12-14T02:59:00Z');
  const monday = new Date('2026-12-14T03:01:00Z');
  const old = readLocalProfile(undefined, sunday);
  old.weeklyWins = 8;
  old.weeklyModes = ['ai', 'expedition'];
  assert.equal(weeklyMissions(old)[0].done, true);
  const current = readLocalProfile(old, monday);
  assert.equal(current.week, '2026-12-14');
  assert.equal(current.weeklyWins, 0);
  assert.equal(readLocalProfile(current, sunday).week, current.week);
});

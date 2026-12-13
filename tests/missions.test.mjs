import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null } });
after(() => vite.close());
const { readMissionProgress, recordMissions, RoundMissionProgress, stageMission } = await vite.ssrLoadModule('/src/engine/missions.ts');
const { loadProgression, recordMatchOutcome } = await vite.ssrLoadModule('/src/engine/progression.ts');
const { FIGHTER_CONFIGS } = await vite.ssrLoadModule('/src/fighters/configs.ts');

const today = new Date('2026-12-12T02:59:00Z');
const tomorrow = new Date('2026-12-12T03:01:00Z');
const expedition = {
  world: 'tower_hebi',
  stage: { stageNumber: 1 },
  mission: stageMission({ stageNumber: 1 }, FIGHTER_CONFIGS.gojo),
  completed: true,
};

test('diárias renovam à meia-noite de Brasília e não pagam outra vez no mesmo dia', () => {
  let progress = readMissionProgress(undefined, today);
  const outcomes = [false, true, true, true].map(won => {
    const result = recordMissions(progress, won, undefined, today);
    progress = result.next;
    return result.dailyRewards.map(entry => entry.reward.xp);
  });
  assert.deepEqual(outcomes, [[], [], [75, 100], []]);
  assert.deepEqual(readMissionProgress(progress, tomorrow).daily, { fights: 0, wins: 0, expedition: 0 });
  const grabDay = recordMissions(progress, false, undefined, tomorrow, { grabs: 3 });
  assert.equal(grabDay.next.variant, 'grabs');
  assert.equal(grabDay.dailyRewards[0].reward.xp, 100);
  assert.equal(recordMissions(grabDay.next, true, undefined, tomorrow, { grabs: 3 }).dailyRewards.length, 0);
});

test('a luta que atravessa meia-noite avança a diária em que começou', () => {
  const previous = readMissionProgress({ day: '2026-12-11', daily: { fights: 2, wins: 1, expedition: 0 } }, today);
  const earned = recordMissions(previous, true, undefined, tomorrow, { startedAt: today.getTime() });
  assert.deepEqual(earned.dailyRewards.map(mission => mission.reward.xp), [75, 100]);
  assert.deepEqual(earned.next.daily, { fights: 0, wins: 0, expedition: 0 });
  assert.equal(recordMissions(earned.next, true, undefined, tomorrow, { startedAt: today.getTime() }).dailyRewards.length, 0);
});

test('bônus de etapa exige um round cumprido e fica registrado após a renovação', () => {
  const empty = readMissionProgress(undefined, today);
  const loss = recordMissions(empty, false, { ...expedition, completed: false }, today);
  assert.equal(loss.stageBonus, undefined);
  const missed = recordMissions(loss.next, true, {
    ...expedition, completed: false,
  }, today);
  assert.equal(missed.stageBonus, undefined);
  assert.equal(missed.dailyRewards[0].reward.box, 'bronze');
  const earned = recordMissions(missed.next, true, expedition, today);
  assert.equal(earned.stageBonus.reward.xp, 65);
  assert.equal(recordMissions(earned.next, true, expedition, tomorrow).stageBonus, undefined);
  const stage = { stageNumber: 3, isFinalBoss: true };
  const boss = { ...expedition, stage, mission: stageMission(stage, FIGHTER_CONFIGS.gojo) };
  assert.equal(recordMissions(earned.next, false, boss, tomorrow).stageBonus.reward.box, 'silver');
});

test('técnica multigolpe conta por uso e a meta só vale no round vencido', () => {
  for (const fighter of Object.values(FIGHTER_CONFIGS)) {
    assert.ok(stageMission({ stageNumber: 2 }, fighter).label.includes('2 acertos'));
  }
  const mission = new RoundMissionProgress(stageMission({ stageNumber: 2 }, FIGHTER_CONFIGS.gojo));
  const cast = { round: 1 };
  mission.recordHit(1, false, cast);
  mission.recordHit(1, false, cast);
  assert.equal(mission.count, 1);
  mission.recordHit(1, false, { round: 1 });
  mission.finishRound(false);
  assert.equal(mission.completed, false);
  mission.recordHit(2, false, cast);
  mission.recordHit(2, true);
  assert.equal(mission.count, 0);
  mission.recordHit(2, false, { round: 2 });
  mission.recordHit(2, false, { round: 2 });
  mission.finishRound(true);
  assert.equal(mission.completed, true);
  mission.finishRound(false);
  assert.equal(mission.completed, true);
});

test('XP, caixas e conclusão sobrevivem ao reload do save e não contam no Treino', () => {
  const data = new Map();
  globalThis.localStorage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  try {
    const progression = loadProgression();
    const series = { p1Wins: 0, p2Wins: 0, currentStreak: 0, streakHolder: null };
    const outcome = {
      winnerSlot: 0, localSlot: 0, p1Fighter: 'gojo', p2Fighter: 'itadori',
      difficulty: 'normal', missionAttempt: { expedition },
    };
    recordMatchOutcome(progression, series, { ...outcome, mode: 'training' });
    assert.equal(loadProgression().missions.daily.fights, 0);
    recordMatchOutcome(progression, series, { ...outcome, mode: 'ai' });
    const restored = loadProgression();
    assert.equal(restored.missions.stageBonuses['tower_hebi:1'], true);
    assert.equal(restored.multiverse.boxes.bronze, 1);
    assert.equal(restored.xp, progression.xp);
    recordMatchOutcome(restored, series, { ...outcome, mode: 'ai' });
    assert.equal(loadProgression().multiverse.boxes.bronze, 1);
  } finally {
    delete globalThis.localStorage;
  }
});

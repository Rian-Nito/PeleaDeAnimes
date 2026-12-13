import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null } });
after(() => vite.close());
const { MatchInputLog, MIRROR_PALETTES } = await vite.ssrLoadModule('/src/engine/tournamentPresentation.ts');
const { ComboPractice, comboChallenges } = await vite.ssrLoadModule('/src/lab/comboChallenges.ts');
const { getGearById } = await vite.ssrLoadModule('/src/engine/progression.ts');

test('registro conserva ordem, lado e tick e compacta controles mantidos', () => {
  const team = { player: 'P1', leader: 'gojo', assist: 'simon', skin: 'default' };
  const log = new MatchInputLog({ format: 'ft3', score: [1, 0], players: ['P1', 'P2'], game: 2 }, [team, { ...team, player: 'P2' }]);
  log.recordMotion(0, 0, 1, false);
  log.advance();
  log.recordMotion(0, 0, 1, false);
  log.recordMotion(0, 0, 1, true);
  log.record(1, 'remote-action', { kind: 'grab' });
  log.record(1, 'round-win', 1);
  const saved = JSON.parse(log.serialize());
  assert.equal(saved.tickRate, 60);
  assert.deepEqual(saved.entries.map(({ tick, side, kind }) => [tick, side, kind]), [
    [0, 0, 'movement'], [1, 0, 'movement'], [1, 1, 'remote-action'], [1, 1, 'round-win'],
  ]);
});

test('todos os seis lutadores usam paletas alternativas ativas do catálogo', () => {
  assert.equal(Object.keys(MIRROR_PALETTES).length, 6);
  for (const id of Object.values(MIRROR_PALETTES)) assert.equal(getGearById(id)?.slot, 'palette', id);
});

test('as três rotas do Treino respeitam a ordem e a quebra do combo', () => {
  const challenges = comboChallenges('Vermelho');
  assert.equal(challenges.length, 3);
  for (const challenge of challenges) {
    const practice = new ComboPractice(challenge, 'red');
    practice.confirm(challenge.steps[1]);
    assert.equal(practice.next, 'opening');
    practice.confirm('opening');
    practice.resetChain();
    assert.equal(practice.next, 'opening');
    for (const step of challenge.steps) practice.confirm(step);
    assert.equal(practice.completed, true);
    practice.resetChain();
    assert.equal(practice.completed, true);
  }
});

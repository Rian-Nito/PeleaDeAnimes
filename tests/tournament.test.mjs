import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addTournamentParticipant,
  assignParticipantSlot,
  createTournamentState,
  formatSeriesHudLabel,
  getParticipantBySlot,
  getSpectators,
  isSideCharacterLocked,
  markTournamentMatchStarted,
  MAX_TOURNAMENT_SPECTATORS,
  recordTournamentGameResult,
  removeTournamentParticipant,
  resetTournamentSeries,
  setTournamentFormat,
} from '../src/engine/tournament.ts';

test('Modo Torneio aceita 2 lutadores + até 3 espectadores e rejeita o 6º participante', () => {
  let state = createTournamentState('HOST', 'ft2', true);
  assert.equal(getParticipantBySlot(state, 'p1')?.id, 'host');
  assert.equal(getParticipantBySlot(state, 'p2'), undefined);

  const p2 = addTournamentParticipant(state, 'peer-2', 'PLAYER 2');
  state = p2.state;
  assert.equal(p2.participant?.slot, 'p2');

  for (let i = 1; i <= MAX_TOURNAMENT_SPECTATORS; i++) {
    const spec = addTournamentParticipant(state, `spec-${i}`, `SPEC ${i}`);
    state = spec.state;
    assert.equal(spec.participant?.slot, 'spectator');
  }
  assert.equal(getSpectators(state).length, 3);

  const rejected = addTournamentParticipant(state, 'spec-overflow', 'EXTRA');
  assert.equal(rejected.participant, null);
  assert.ok(rejected.error);
});

test('Host rotaciona slots P1/P2/Espectador entre séries e não rotaciona durante a luta', () => {
  let state = createTournamentState('HOST', 'ft2', true);
  state = addTournamentParticipant(state, 'peer-2', 'P2').state;
  state = addTournamentParticipant(state, 'spec-1', 'ESPEC 1').state;

  // Promover espectador para P2 move antigo P2 para espectador
  state = assignParticipantSlot(state, 'spec-1', 'p2');
  assert.equal(getParticipantBySlot(state, 'p2')?.id, 'spec-1');
  assert.equal(getSpectators(state).some((p) => p.id === 'peer-2'), true);

  // Durante a luta, rotação é ignorada
  const inMatch = markTournamentMatchStarted(state);
  const blocked = assignParticipantSlot(inMatch, 'peer-2', 'p1');
  assert.equal(getParticipantBySlot(blocked, 'p1')?.id, 'host');
});

test('Regra de Character Lock trava apenas o vencedor na série FT2 e libera ao finalizar ou resetar', () => {
  let state = createTournamentState('HOST', 'ft2', true);
  state = addTournamentParticipant(state, 'peer-2', 'P2').state;
  state = markTournamentMatchStarted(state);

  // P1 vence Luta 1 -> P1 travado, P2 livre
  state = recordTournamentGameResult(state, 0, { fighter: 'gojo', skin: 'default', assistId: 'itadori' });
  assert.equal(state.p1Wins, 1);
  assert.equal(state.p2Wins, 0);
  assert.equal(state.seriesWinnerSlot, null);
  assert.equal(formatSeriesHudLabel(state), 'FT2 • P1 1 — 0 P2');
  assert.equal(isSideCharacterLocked(state, 'p1'), true);
  assert.equal(isSideCharacterLocked(state, 'p2'), false);

  // P2 vence Luta 2 -> P2 travado, P1 livre
  state = markTournamentMatchStarted(state);
  state = recordTournamentGameResult(state, 1, { fighter: 'sasuke', skin: 'default', assistId: 'simon' });
  assert.equal(state.p1Wins, 1);
  assert.equal(state.p2Wins, 1);
  assert.equal(isSideCharacterLocked(state, 'p1'), false);
  assert.equal(isSideCharacterLocked(state, 'p2'), true);

  // P2 vence Luta 3 -> Série encerrada (2 vitórias), todas as travas liberadas
  state = markTournamentMatchStarted(state);
  state = recordTournamentGameResult(state, 1, { fighter: 'sasuke', skin: 'default', assistId: 'simon' });
  assert.equal(state.seriesWinnerSlot, 1);
  assert.equal(state.seriesActive, false);
  assert.equal(isSideCharacterLocked(state, 'p1'), false);
  assert.equal(isSideCharacterLocked(state, 'p2'), false);

  // Resetar série zera placar e mantém participantes na sala
  state = resetTournamentSeries(state);
  assert.equal(state.p1Wins, 0);
  assert.equal(state.p2Wins, 0);
  assert.equal(state.gameNumber, 1);
  assert.equal(state.participants.length, 2);
});

test('Formato FT3 exige 3 vitórias e remover espectador não limpa Character Lock ativo', () => {
  let state = createTournamentState('HOST', 'ft3', true);
  state = setTournamentFormat(state, 'ft3');
  assert.equal(state.targetWins, 3);
  state = addTournamentParticipant(state, 'peer-2', 'P2').state;
  state = addTournamentParticipant(state, 'spec-1', 'ESPEC').state;

  state = markTournamentMatchStarted(state);
  state = recordTournamentGameResult(state, 0, { fighter: 'itadori', skin: 'default', assistId: null });
  state = markTournamentMatchStarted(state);
  state = recordTournamentGameResult(state, 0, { fighter: 'itadori', skin: 'default', assistId: null });
  assert.equal(state.p1Wins, 2);
  assert.equal(state.seriesWinnerSlot, null);
  assert.equal(isSideCharacterLocked(state, 'p1'), true);

  // Espectador sair não limpa o Character Lock da série em andamento
  state = removeTournamentParticipant(state, 'spec-1');
  assert.equal(isSideCharacterLocked(state, 'p1'), true);
});

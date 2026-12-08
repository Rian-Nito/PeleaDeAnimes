import type { FighterId, FighterSkin } from '../types';

export type TournamentFormat = 'ft2' | 'ft3';
export type TournamentSlot = 'p1' | 'p2' | 'spectator';

export const MAX_TOURNAMENT_SPECTATORS = 3;

export interface TournamentParticipant {
  id: string;
  name: string;
  slot: TournamentSlot;
  ready: boolean;
  connected: boolean;
  isHost: boolean;
}

export interface TournamentSelectionLock {
  slot: 0 | 1;
  fighter: FighterId;
  skin: FighterSkin;
  assistId: FighterId | null;
}

export interface TournamentState {
  enabled: boolean;
  format: TournamentFormat;
  targetWins: 2 | 3;
  p1Wins: number;
  p2Wins: number;
  gameNumber: number;
  seriesActive: boolean;
  inMatch: boolean;
  seriesWinnerSlot: 0 | 1 | null;
  characterLock: TournamentSelectionLock | null;
  participants: TournamentParticipant[];
}

export function getTargetWins(format: TournamentFormat): 2 | 3 {
  return format === 'ft3' ? 3 : 2;
}

export function createTournamentState(
  hostName = 'ANFITRIÃO',
  format: TournamentFormat = 'ft2',
  enabled = true
): TournamentState {
  return {
    enabled,
    format,
    targetWins: getTargetWins(format),
    p1Wins: 0,
    p2Wins: 0,
    gameNumber: 1,
    seriesActive: false,
    inMatch: false,
    seriesWinnerSlot: null,
    characterLock: null,
    participants: [
      {
        id: 'host',
        name: hostName,
        slot: 'p1',
        ready: true,
        connected: true,
        isHost: true,
      },
    ],
  };
}

export function getParticipantBySlot(
  state: TournamentState,
  slot: 'p1' | 'p2'
): TournamentParticipant | undefined {
  return state.participants.find((p) => p.slot === slot);
}

export function getSpectators(state: TournamentState): TournamentParticipant[] {
  return state.participants.filter((p) => p.slot === 'spectator');
}

export function canAcceptTournamentPeer(state: TournamentState): { ok: boolean; reason?: string } {
  const hasP1 = Boolean(getParticipantBySlot(state, 'p1'));
  const hasP2 = Boolean(getParticipantBySlot(state, 'p2'));
  const spectatorCount = getSpectators(state).length;
  if (!hasP1 || !hasP2) return { ok: true };
  if (spectatorCount < MAX_TOURNAMENT_SPECTATORS) return { ok: true };
  return { ok: false, reason: 'Sala cheia (2 lutadores + 3 espectadores).' };
}

export function addTournamentParticipant(
  state: TournamentState,
  id: string,
  preferredName?: string
): { state: TournamentState; participant: TournamentParticipant | null; error?: string } {
  const existing = state.participants.find((p) => p.id === id);
  if (existing) {
    const nextParticipants = state.participants.map((p) =>
      p.id === id ? { ...p, connected: true } : p
    );
    return {
      state: { ...state, participants: nextParticipants },
      participant: { ...existing, connected: true },
    };
  }

  const capacity = canAcceptTournamentPeer(state);
  if (!capacity.ok) {
    return { state, participant: null, error: capacity.reason };
  }

  const hasP1 = Boolean(getParticipantBySlot(state, 'p1'));
  const hasP2 = Boolean(getParticipantBySlot(state, 'p2'));
  const assignedSlot: TournamentSlot = !hasP1 ? 'p1' : !hasP2 ? 'p2' : 'spectator';
  const index = state.participants.length + 1;
  const name = preferredName?.trim() || `JOGADOR ${index}`;

  const participant: TournamentParticipant = {
    id,
    name,
    slot: assignedSlot,
    ready: assignedSlot === 'spectator',
    connected: true,
    isHost: false,
  };

  return {
    state: {
      ...state,
      participants: [...state.participants, participant],
    },
    participant,
  };
}

export function removeTournamentParticipant(state: TournamentState, id: string): TournamentState {
  if (id === 'host') return state;
  const removed = state.participants.find((p) => p.id === id);
  if (!removed) return state;
  const participants = state.participants.filter((p) => p.id !== id);
  const wasFighter = removed.slot === 'p1' || removed.slot === 'p2';
  return {
    ...state,
    participants,
    characterLock: wasFighter ? null : state.characterLock,
  };
}

export function assignParticipantSlot(
  state: TournamentState,
  participantId: string,
  targetSlot: TournamentSlot
): TournamentState {
  if (state.inMatch) return state;
  const mover = state.participants.find((p) => p.id === participantId);
  if (!mover || mover.slot === targetSlot) return state;

  const currentOccupant =
    targetSlot === 'spectator'
      ? undefined
      : state.participants.find((p) => p.slot === targetSlot && p.id !== participantId);

  if (targetSlot === 'spectator' && !currentOccupant) {
    const spectatorCount = getSpectators(state).length;
    if (spectatorCount >= MAX_TOURNAMENT_SPECTATORS) return state;
  }

  const participants = state.participants.map((p) => {
    if (p.id === participantId) {
      return {
        ...p,
        slot: targetSlot,
        ready: targetSlot === 'spectator' ? true : p.isHost,
      };
    }
    if (currentOccupant && p.id === currentOccupant.id) {
      return {
        ...p,
        slot: mover.slot,
        ready: mover.slot === 'spectator' ? true : p.isHost,
      };
    }
    return p;
  });

  // Rotating fighters between slots resets active character lock cleanly
  return {
    ...state,
    participants,
    characterLock: null,
  };
}

export function setParticipantReady(
  state: TournamentState,
  participantId: string,
  ready: boolean
): TournamentState {
  return {
    ...state,
    participants: state.participants.map((p) =>
      p.id === participantId ? { ...p, ready: p.slot === 'spectator' ? true : ready } : p
    ),
  };
}

export function setTournamentFormat(
  state: TournamentState,
  format: TournamentFormat
): TournamentState {
  if (state.inMatch) return state;
  const targetWins = getTargetWins(format);
  const seriesWinnerSlot =
    state.p1Wins >= targetWins ? 0 : state.p2Wins >= targetWins ? 1 : null;
  return {
    ...state,
    format,
    targetWins,
    seriesWinnerSlot,
    seriesActive: seriesWinnerSlot === null ? state.seriesActive : false,
    characterLock: seriesWinnerSlot !== null ? null : state.characterLock,
  };
}

export function markTournamentMatchStarted(state: TournamentState): TournamentState {
  const resettingCompleted = state.seriesWinnerSlot !== null;
  return {
    ...state,
    p1Wins: resettingCompleted ? 0 : state.p1Wins,
    p2Wins: resettingCompleted ? 0 : state.p2Wins,
    gameNumber: resettingCompleted ? 1 : state.gameNumber,
    seriesWinnerSlot: null,
    seriesActive: true,
    inMatch: true,
    participants: state.participants.map((p) =>
      p.slot === 'spectator' ? p : { ...p, ready: p.isHost }
    ),
  };
}

export function recordTournamentGameResult(
  state: TournamentState,
  winnerSlot: 0 | 1,
  winnerSelection: { fighter: FighterId; skin: FighterSkin; assistId: FighterId | null }
): TournamentState {
  const p1Wins = state.p1Wins + (winnerSlot === 0 ? 1 : 0);
  const p2Wins = state.p2Wins + (winnerSlot === 1 ? 1 : 0);
  const seriesWinnerSlot: 0 | 1 | null =
    p1Wins >= state.targetWins ? 0 : p2Wins >= state.targetWins ? 1 : null;

  return {
    ...state,
    p1Wins,
    p2Wins,
    gameNumber: seriesWinnerSlot === null ? state.gameNumber + 1 : state.gameNumber,
    seriesActive: seriesWinnerSlot === null,
    inMatch: false,
    seriesWinnerSlot,
    characterLock:
      seriesWinnerSlot === null
        ? {
            slot: winnerSlot,
            fighter: winnerSelection.fighter,
            skin: winnerSelection.skin,
            assistId: winnerSelection.assistId,
          }
        : null,
    participants: state.participants.map((p) =>
      p.slot === 'spectator' ? p : { ...p, ready: p.isHost }
    ),
  };
}

export function resetTournamentSeries(state: TournamentState): TournamentState {
  return {
    ...state,
    p1Wins: 0,
    p2Wins: 0,
    gameNumber: 1,
    seriesActive: false,
    inMatch: false,
    seriesWinnerSlot: null,
    characterLock: null,
    participants: state.participants.map((p) =>
      p.slot === 'spectator' ? p : { ...p, ready: p.isHost }
    ),
  };
}

export function isSideCharacterLocked(state: TournamentState | null, side: 'p1' | 'p2'): boolean {
  if (!state?.enabled || !state.seriesActive || !state.characterLock) return false;
  return state.characterLock.slot === (side === 'p1' ? 0 : 1);
}

export function formatSeriesHudLabel(state: TournamentState): string {
  const tag = state.format.toUpperCase();
  return `${tag} • P1 ${state.p1Wins} — ${state.p2Wins} P2`;
}

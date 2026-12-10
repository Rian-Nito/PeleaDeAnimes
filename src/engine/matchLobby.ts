type Side = 0 | 1;

export type MatchLobbyMessage = { matchId: string } & (
  | { type: 'lobby_return_request' }
  | { type: 'lobby_return_accept' | 'lobby_return_decline'; requestId: number }
  | { type: 'lobby_return_pending'; requestId: number; side: Side }
  | { type: 'lobby_return_result'; requestId: number; outcome: 'declined' | 'expired' }
  | { type: 'lobby_return_cooldown'; remainingMs: number }
  | { type: 'lobby_return_commit' }
  | { type: 'lobby_rematch_request' | 'lobby_select_request' | 'lobby_forfeit' }
  | { type: 'lobby_rematch_state'; ready: [boolean, boolean] }
  | { type: 'lobby_forfeit_notice'; side: Side | null }
);

export type MatchLobbyAction = MatchLobbyMessage extends infer T ? T extends { matchId: string } ? Omit<T, 'matchId'> : never : never;
type Pending = { requestId: number; side: Side; expires: number };

export const RETURN_TIMEOUT_MS = 10_000;
export const RETURN_COOLDOWN_MS = 15_000;

interface MatchLobbyHost {
  publish(message: MatchLobbyAction): void;
  cooldown(side: Side, remainingMs: number): void;
  rematch(): void;
}

/** The host owns expiration, votes and transitions. No client clock decides an outcome. */
export class MatchLobby {
  private pending: Pending | null = null;
  private expiry: ReturnType<typeof setTimeout> | undefined;
  private nextRequest = 0;
  private cooldownUntil: [number, number] = [0, 0];
  private ready: [boolean, boolean] = [false, false];
  private phase: 'fight' | 'result' | 'closed' = 'fight';
  private resultVisible = false;

  constructor(private readonly host: MatchLobbyHost, private readonly now = () => performance.now()) {}

  close() {
    this.clearPending();
    this.phase = 'closed';
  }

  private clearPending() {
    clearTimeout(this.expiry);
    this.expiry = undefined;
    this.pending = null;
  }

  private finishRequest(outcome: 'declined' | 'expired') {
    const pending = this.pending;
    if (!pending) return;
    this.clearPending();
    this.cooldownUntil[pending.side] = this.now() + RETURN_COOLDOWN_MS;
    this.host.publish({ type: 'lobby_return_result', requestId: pending.requestId, outcome });
  }

  endFight() {
    if (this.phase !== 'fight') return;
    this.phase = 'result';
    this.clearPending();
  }

  showResult() {
    this.endFight();
    this.resultVisible = true;
    this.tryRematch();
  }

  receive(side: Side, message: MatchLobbyAction) {
    const type = message.type;
    if (this.phase === 'fight') {
      if (this.pending && this.now() >= this.pending.expires) this.finishRequest('expired');
      if (type === 'lobby_return_request') {
        const remainingMs = this.cooldownUntil[side] - this.now();
        if (remainingMs > 0) {
          this.host.cooldown(side, remainingMs);
        } else if (!this.pending) {
          const requestId = ++this.nextRequest;
          this.pending = { requestId, side, expires: this.now() + RETURN_TIMEOUT_MS };
          this.expiry = setTimeout(() => this.finishRequest('expired'), RETURN_TIMEOUT_MS);
          this.host.publish({ type: 'lobby_return_pending', requestId, side });
        }
      } else if ((type === 'lobby_return_accept' || type === 'lobby_return_decline') &&
        this.pending?.requestId === message.requestId && this.pending.side !== side) {
        if (type === 'lobby_return_accept') this.returnToSelection();
        else this.finishRequest('declined');
      }
    } else if (this.phase === 'result') {
      if (type === 'lobby_select_request') this.returnToSelection();
      else if (type === 'lobby_rematch_request' && !this.ready[side]) {
        this.ready[side] = true;
        this.host.publish({ type: 'lobby_rematch_state', ready: [...this.ready] });
        this.tryRematch();
      }
    }
  }

  private returnToSelection() {
    this.close();
    this.host.publish({ type: 'lobby_return_commit' });
  }

  private tryRematch() {
    if (this.phase !== 'result' || !this.resultVisible || !this.ready.every(Boolean)) return;
    this.close();
    this.host.rematch();
  }
}

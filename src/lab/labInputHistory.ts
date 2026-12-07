type Side = 0 | 1;

interface Entry {
  label: string;
  start: number;
  end?: number;
  rejected?: boolean;
}

export class LabInputHistory {
  private tick = 0;
  private readonly entries: [Entry[], Entry[]] = [[], []];
  private readonly held: [Map<string, Entry>, Map<string, Entry>] = [new Map(), new Map()];

  advance() {
    this.tick++;
  }

  private add(side: Side, label: string) {
    const entry: Entry = { label, start: this.tick };
    const entries = this.entries[side];
    entries.push(entry);
    if (entries.length > 32) entries.shift();
    return entry;
  }

  press(side: Side, key: string, label: string, result?: boolean | void) {
    if (this.held[side].has(key)) return;
    const entry = this.add(side, label);
    entry.rejected = result === false;
    this.held[side].set(key, entry);
  }

  release(side: Side, key: string) {
    const entry = this.held[side].get(key);
    if (!entry) return;
    entry.end = this.tick;
    this.held[side].delete(key);
  }

  releaseAll(side: Side) {
    for (const key of this.held[side].keys()) this.release(side, key);
  }

  clear() {
    for (const side of [0, 1] as const) {
      this.entries[side].length = 0;
      this.held[side].clear();
    }
    this.tick = 0;
  }

  pulse(side: Side, label: string, result?: boolean | void) {
    const entry = this.add(side, label);
    entry.end = this.tick;
    entry.rejected = result === false;
  }

  format(side: Side, showRejected: boolean) {
    return this.entries[side].filter(entry => showRejected || !entry.rejected).slice(-4).reverse()
      .map(entry => {
        const duration = Math.max(1, (entry.end ?? this.tick) - entry.start);
        return `${entry.rejected ? '× ' : ''}${entry.label} · ${duration}t${entry.end === undefined ? ' …' : ''}`;
      });
  }
}

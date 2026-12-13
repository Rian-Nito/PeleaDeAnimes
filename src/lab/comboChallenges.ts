export type ComboStep = 'opening' | 'followup' | 'skill' | 'switch';
export type ComboChallenge = { title: string; steps: readonly ComboStep[] };

export function comboChallenges(technique: string): readonly ComboChallenge[] {
  return [
    { title: 'Dois ataques encadeados', steps: ['opening', 'followup'] },
    { title: `Ataque → ${technique}`, steps: ['opening', 'skill'] },
    { title: 'Ataque → troca de líder', steps: ['opening', 'switch'] },
  ];
}

export class ComboPractice {
  private index = 0;
  constructor(readonly challenge: ComboChallenge, readonly skillId: string) {}

  get next() { return this.challenge.steps[this.index]; }
  get completed() { return this.index === this.challenge.steps.length; }

  confirm(step: ComboStep) {
    if (step === this.next) this.index++;
  }

  resetChain() {
    if (!this.completed) this.index = 0;
  }
}

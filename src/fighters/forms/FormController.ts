import { CharacterFormHooks, CharacterModel } from '../core';

export interface FormState {
  activeFormId: string;
  awakened: boolean;
}

/**
 * Identity-agnostic transformation controller (Awakening, Sukuna, etc.).
 * Delegates visual/form changes to the character's own CharacterFormHooks.
 */
export class FormController {
  private awakened = false;

  constructor(
    private readonly model: CharacterModel,
    private readonly hooks?: CharacterFormHooks
  ) {}

  public isAwakened(): boolean {
    return this.awakened;
  }

  public setAwakened(active: boolean): void {
    if (this.awakened === active) return;
    this.awakened = active;
    this.hooks?.setAwakened?.(this.model, active);
  }
}

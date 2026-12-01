import { CharacterDefinition } from '../core';
import { createGojoModel, setGojoAwakenedState, runGojoVisualUpdate } from './model';

export const gojoDefinition: CharacterDefinition = {
  id: 'gojo',
  name: 'Gojo Satoru',
  defaultScale: 1.0,
  providerKind: 'procedural',
  proceduralBuilder: createGojoModel,
  formHooks: {
    setAwakened: setGojoAwakenedState,
  },
  animationHooks: {
    updateVisuals: runGojoVisualUpdate,
  },
};
import { CharacterDefinition } from '../core';
import { createWhitebeardModel, setWhitebeardAwakenedState, runWhitebeardVisualUpdate } from './model';

export const whitebeardDefinition: CharacterDefinition = {
  id: 'whitebeard',
  name: 'Barba Branca',
  defaultScale: 1.0,
  providerKind: 'procedural',
  proceduralBuilder: createWhitebeardModel,
  formHooks: {
    setAwakened: setWhitebeardAwakenedState,
  },
  animationHooks: {
    updateVisuals: runWhitebeardVisualUpdate,
  },
};
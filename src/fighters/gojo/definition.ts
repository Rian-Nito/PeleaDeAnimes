import { CharacterDefinition } from '../core';
import { createGojoModel, setGojoAwakenedState, runGojoVisualUpdate } from './model';
import { GOJO_GLB_URL } from './importedVisual';

export const gojoDefinition: CharacterDefinition = {
  id: 'gojo',
  name: 'Gojo Satoru',
  defaultScale: 1.0,
  providerKind: 'procedural',
  gltfUrl: GOJO_GLB_URL,
  proceduralBuilder: createGojoModel,
  formHooks: {
    setAwakened: setGojoAwakenedState,
  },
  animationHooks: {
    updateVisuals: runGojoVisualUpdate,
  },
};

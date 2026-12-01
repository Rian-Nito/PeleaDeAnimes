import { CharacterContext, CharacterDefinition, CharacterModel } from '../core';
import { disposeModelResources } from '../core/ResourceTracker';
import { buildFighterRig, FighterRig } from '../models';

interface RigBackedModel extends CharacterModel {
  readonly rig: FighterRig;
}

function createSimonModel(context: CharacterContext): RigBackedModel {
  const rig = buildFighterRig('simon', context.scale, context.skin);
  return {
    kind: 'procedural',
    root: rig.root,
    body: rig.body,
    head: rig.head,
    auraGroup: rig.auraGroup,
    weapon: rig.weapon,
    rig,
    dispose: () => disposeModelResources(rig.root),
  };
}

export const simonDefinition: CharacterDefinition = {
  id: 'simon',
  name: 'Simon',
  defaultScale: 0.96,
  providerKind: 'procedural',
  proceduralBuilder: createSimonModel,
  formHooks: {
    setAwakened: (model, active) => {
      (model as RigBackedModel).rig?.setAwakened(active);
    },
  },
  animationHooks: {
    updateVisuals: (model, dt, elapsed, awakened) => {
      (model as RigBackedModel).rig?.updateVisuals(dt, elapsed, awakened);
    },
  },
};

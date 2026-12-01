import { CharacterContext, CharacterDefinition, CharacterModel } from '../core';
import { disposeModelResources } from '../core/ResourceTracker';
import { buildFighterRig, FighterRig } from '../models';

interface RigBackedModel extends CharacterModel {
  readonly rig: FighterRig;
}

function createItadoriModel(context: CharacterContext): RigBackedModel {
  const rig = buildFighterRig('itadori', context.scale, context.skin);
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

export const itadoriDefinition: CharacterDefinition = {
  id: 'itadori',
  name: 'Itadori Yuji',
  defaultScale: 1.0,
  providerKind: 'procedural',
  proceduralBuilder: createItadoriModel,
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

import type { CharacterDefinition } from '../core';
import { disposeModelResources } from '../core/ResourceTracker';
import { buildFighterRig } from '../models';
import { sasukeConfig } from './config';

export const sasukeDefinition: CharacterDefinition = {
  id: sasukeConfig.id,
  name: sasukeConfig.name,
  defaultScale: sasukeConfig.scale,
  providerKind: 'procedural',
  proceduralBuilder: ({ fighterId, scale, skin }) => {
    const rig = buildFighterRig(fighterId, scale, skin);
    return { kind: 'procedural', root: rig.root, body: rig.body, head: rig.head,
      weapon: rig.weapon, dispose: () => disposeModelResources(rig.root) };
  },
};

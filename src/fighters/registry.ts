import { CharacterFactory, CharacterRegistry } from './core';
import { GltfModelProvider, ProceduralModelProvider } from './providers';
import { gojoDefinition } from './gojo';
import { whitebeardDefinition } from './whitebeard';
import { simonDefinition } from './simon';
import { itadoriDefinition } from './itadori';

export const characterRegistry = new CharacterRegistry();
characterRegistry
  .register(gojoDefinition)
  .register(whitebeardDefinition)
  .register(simonDefinition)
  .register(itadoriDefinition);

export const characterFactory = new CharacterFactory(characterRegistry, [
  new ProceduralModelProvider(),
  new GltfModelProvider(),
]);

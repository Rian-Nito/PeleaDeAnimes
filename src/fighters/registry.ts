import { CharacterFactory, CharacterRegistry } from './core';
import { GltfModelProvider, ProceduralModelProvider } from './providers';
import { gojoDefinition } from './gojo';
import { whitebeardDefinition } from './whitebeard';
import { gyroDefinition } from './gyro/definition';
import { sasukeDefinition } from './sasuke/definition';
import { simonDefinition } from './simon';
import { itadoriDefinition } from './itadori';

export const characterRegistry = new CharacterRegistry();
characterRegistry
  .register(gojoDefinition)
  .register(whitebeardDefinition)
  .register(simonDefinition)
  .register(itadoriDefinition)
  .register(gyroDefinition)
  .register(sasukeDefinition);

export const characterFactory = new CharacterFactory(characterRegistry, [
  new ProceduralModelProvider(),
  new GltfModelProvider(),
]);

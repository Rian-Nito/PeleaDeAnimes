import {
  CharacterContext,
  CharacterDefinition,
  CharacterFactoryError,
  CharacterModel,
  ModelProvider,
} from '../core/contracts';

/**
 * Builds procedural Three.js CharacterModel instances from the character's
 * own `proceduralBuilder` hook without the Core knowing character specifics.
 */
export class ProceduralModelProvider implements ModelProvider {
  public readonly kind = 'procedural' as const;

  public canProvide(definition: CharacterDefinition): boolean {
    return definition.providerKind === 'procedural' && typeof definition.proceduralBuilder === 'function';
  }

  public provide(definition: CharacterDefinition, context: CharacterContext): CharacterModel {
    if (!definition.proceduralBuilder) {
      throw new CharacterFactoryError(
        'MODEL_CREATION_FAILED',
        `Personagem "${definition.id}" não possui proceduralBuilder definido.`
      );
    }
    return definition.proceduralBuilder(context);
  }
}

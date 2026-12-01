import { FighterId } from '../../types';
import { CharacterDefinition, CharacterRegistryError } from './contracts';

export class CharacterRegistry {
    private readonly definitions = new Map<FighterId, CharacterDefinition>();

    public register(definition: CharacterDefinition, overwrite = false): this {
        if (!definition || !definition.id) {
            throw new CharacterRegistryError(
                'INVALID_DEFINITION',
                'Definição de personagem inválida: id é obrigatório.'
            );
        }

        if (!overwrite && this.definitions.has(definition.id)) {
            throw new CharacterRegistryError(
                'DUPLICATE_ID',
                `Personagem "${definition.id}" já está registrado no CharacterRegistry.`
            );
        }

        this.definitions.set(definition.id, definition);
        return this;
    }

    public get(id: FighterId): CharacterDefinition {
        const def = this.definitions.get(id);
        if (!def) {
            throw new CharacterRegistryError(
                'NOT_FOUND',
                `Personagem "${id}" não encontrado no CharacterRegistry.`
            );
        }
        return def;
    }

    public tryGet(id: FighterId): CharacterDefinition | undefined {
        return this.definitions.get(id);
    }

    public has(id: FighterId): boolean {
        return this.definitions.has(id);
    }

    public list(): CharacterDefinition[] {
        return Array.from(this.definitions.values());
    }
}
import { FighterId, FighterLoadout, FighterSkin } from '../../types';
import { CharacterRegistry } from './CharacterRegistry';
import {
    CharacterContext,
    CharacterFactoryError,
    CharacterInstance,
    CharacterModel,
    ModelProvider,
} from './contracts';
import { CharacterRegistryError } from './contracts';

export interface CreateCharacterOptions {
    fighterId: FighterId;
    scale?: number;
    skin?: FighterSkin;
    loadout?: FighterLoadout;
}

export class CharacterFactory {
    private readonly providers: ModelProvider[] = [];

    constructor(
        private readonly registry: CharacterRegistry,
        initialProviders: ModelProvider[] = []
    ) {
        for (const provider of initialProviders) {
            this.registerProvider(provider);
        }
    }

    public registerProvider(provider: ModelProvider): this {
        this.providers.push(provider);
        return this;
    }

    public create(options: CreateCharacterOptions): Promise<CharacterInstance> {
        return this.createInternal(options);
    }

    private async createInternal(options: CreateCharacterOptions): Promise<CharacterInstance> {
        let definition;
        try {
            definition = this.registry.get(options.fighterId);
        } catch (err) {
            if (err instanceof CharacterRegistryError) {
                throw new CharacterFactoryError(
                    'CHARACTER_NOT_REGISTERED',
                    `Falha ao criar personagem "${options.fighterId}": não registrado.`,
                    err
                );
            }
            throw err;
        }

        const context: CharacterContext = {
            fighterId: definition.id,
            scale: options.scale ?? definition.defaultScale,
            skin: options.skin ?? 'default',
            loadout: options.loadout,
        };

        const provider = this.providers.find(
            (p) => p.kind === definition.providerKind && p.canProvide(definition, context)
        );

        if (!provider) {
            throw new CharacterFactoryError(
                'PROVIDER_NOT_FOUND',
                `Nenhum ModelProvider compatível (kind="${definition.providerKind}") encontrado para "${definition.id}".`
            );
        }

        let model: CharacterModel;
        try {
            model = await provider.provide(definition, context);
        } catch (err) {
            if (err instanceof CharacterFactoryError) {
                throw err;
            }
            throw new CharacterFactoryError(
                'MODEL_CREATION_FAILED',
                `Erro ao construir o modelo para "${definition.id}" via provider "${provider.kind}".`,
                err
            );
        }

        if (!model || !model.root || !model.body) {
            throw new CharacterFactoryError(
                'MODEL_CREATION_FAILED',
                `Provider "${provider.kind}" retornou um CharacterModel inválido para "${definition.id}".`
            );
        }

        model.root.scale.setScalar(context.scale);

        let activeLoadout = context.loadout;
        if (activeLoadout && definition.appearanceHooks?.applyLoadout) {
            definition.appearanceHooks.applyLoadout(model, activeLoadout);
        }

        let disposed = false;

        const instance: CharacterInstance = {
            id: definition.id,
            definition,
            context,
            model,
            setAwakened: (active: boolean) => {
                definition.formHooks?.setAwakened?.(model, active);
            },
            applyLoadout: (loadout?: FighterLoadout) => {
                activeLoadout = loadout;
                definition.appearanceHooks?.applyLoadout?.(model, loadout);
            },
            updateVisuals: (dt: number, elapsed: number, awakened: boolean) => {
                definition.animationHooks?.updateVisuals?.(model, dt, elapsed, awakened);
            },
            dispose: () => {
                if (disposed) return;
                disposed = true;
                model.dispose();
            },
        };

        return instance;
    }
}
import * as THREE from 'three';
import { FighterId, FighterLoadout, FighterSkin } from '../../types';

export interface CharacterContext {
  fighterId: FighterId;
  scale: number;
  skin: FighterSkin;
  loadout?: FighterLoadout;
  scene?: THREE.Scene;
}

export interface CharacterModel {
  readonly kind: 'procedural' | 'gltf';
  readonly root: THREE.Group;
  readonly body: THREE.Group;
  readonly head?: THREE.Group;
  readonly auraGroup?: THREE.Group;
  readonly weapon?: THREE.Object3D;
  dispose: () => void;
}

export type MaybePromise<T> = T | Promise<T>;

export interface ModelProvider {
  readonly kind: 'procedural' | 'gltf';
  canProvide: (definition: CharacterDefinition, context: CharacterContext) => boolean;
  provide: (definition: CharacterDefinition, context: CharacterContext) => MaybePromise<CharacterModel>;
}

export interface CharacterFormHooks {
  setAwakened?: (model: CharacterModel, active: boolean) => void;
}

export interface CharacterAppearanceHooks {
  applyLoadout?: (model: CharacterModel, loadout: FighterLoadout | undefined) => void;
}

export interface CharacterAnimationHooks {
  updateVisuals?: (
    model: CharacterModel,
    dt: number,
    elapsed: number,
    awakened: boolean
  ) => void;
}

export interface CharacterDefinition {
  readonly id: FighterId;
  readonly name: string;
  readonly defaultScale: number;
  readonly providerKind: ModelProvider['kind'];
  readonly gltfUrl?: string;
  readonly proceduralBuilder?: (context: CharacterContext) => CharacterModel;
  readonly formHooks?: CharacterFormHooks;
  readonly appearanceHooks?: CharacterAppearanceHooks;
  readonly animationHooks?: CharacterAnimationHooks;
}

export interface CharacterInstance {
  readonly id: FighterId;
  readonly definition: CharacterDefinition;
  readonly context: CharacterContext;
  readonly model: CharacterModel;
  setAwakened: (active: boolean) => void;
  applyLoadout: (loadout?: FighterLoadout) => void;
  updateVisuals: (dt: number, elapsed: number, awakened: boolean) => void;
  dispose: () => void;
}

export class CharacterRegistryError extends Error {
  public readonly code: 'DUPLICATE_ID' | 'NOT_FOUND' | 'INVALID_DEFINITION';

  constructor(code: 'DUPLICATE_ID' | 'NOT_FOUND' | 'INVALID_DEFINITION', message: string) {
    super(message);
    this.name = 'CharacterRegistryError';
    this.code = code;
  }
}

export class CharacterFactoryError extends Error {
  public readonly code:
    | 'CHARACTER_NOT_REGISTERED'
    | 'PROVIDER_NOT_FOUND'
    | 'PROVIDER_REJECTED'
    | 'MODEL_CREATION_FAILED';

  constructor(
    code:
      | 'CHARACTER_NOT_REGISTERED'
      | 'PROVIDER_NOT_FOUND'
      | 'PROVIDER_REJECTED'
      | 'MODEL_CREATION_FAILED',
    message: string,
    public readonly cause?: unknown
  ) {
    super(message);
    this.name = 'CharacterFactoryError';
    this.code = code;
  }
}
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  CharacterContext,
  CharacterDefinition,
  CharacterFactoryError,
  CharacterModel,
  ModelProvider,
} from '../core/contracts';
import { disposeModelResources } from '../core/ResourceTracker';

/**
 * Loads external GLTF/GLB character models and adapts them to the shared
 * CharacterModel contract so the rest of the engine is source-agnostic.
 */
export class GltfModelProvider implements ModelProvider {
  public readonly kind = 'gltf' as const;
  private readonly loader = new GLTFLoader();

  public loadAsset(url: string) {
    return this.loader.loadAsync(url);
  }

  public canProvide(definition: CharacterDefinition): boolean {
    return definition.providerKind === 'gltf' && typeof definition.gltfUrl === 'string' && definition.gltfUrl.length > 0;
  }

  public async provide(definition: CharacterDefinition, _context: CharacterContext): Promise<CharacterModel> {
    if (!definition.gltfUrl) {
      throw new CharacterFactoryError(
        'MODEL_CREATION_FAILED',
        `Personagem "${definition.id}" não possui gltfUrl definido.`
      );
    }

    const gltf = await this.loadAsset(definition.gltfUrl);
    const root = new THREE.Group();
    const body = gltf.scene;
    body.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });
    root.add(body);

    const headObj = body.getObjectByName('Head') ?? body.getObjectByName('head');
    const head = headObj instanceof THREE.Group ? headObj : undefined;
    const weapon = body.getObjectByName('Weapon') ?? body.getObjectByName('weapon');

    return {
      kind: 'gltf',
      root,
      body,
      head,
      weapon,
      dispose: () => disposeModelResources(root),
    };
  }
}

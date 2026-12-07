import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Loads external GLTF/GLB character assets.
 */
export class GltfModelProvider {
  private readonly loader = new GLTFLoader();

  public loadAsset(url: string) {
    return this.loader.loadAsync(url);
  }
}

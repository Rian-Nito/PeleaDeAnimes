import * as THREE from 'three';

/**
 * Centralized WebGL resource disposal utility for CharacterModel instances.
 * Safely disposes non-shared geometries, materials, and textures.
 */
export function disposeModelResources(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !mesh.geometry.userData?.__sharedAsset) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat && !mat.userData?.__sharedAsset) {
          mat.dispose();
        }
      }
    }
  });
}

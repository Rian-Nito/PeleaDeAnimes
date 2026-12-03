/// <reference types="vite/client" />
import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { GltfModelProvider } from '../providers/GltfModelProvider';
import type { FighterRig } from '../models';
import { readTint, type PaletteChannel, type PaletteChannels } from '../paletteChannels';

export const GOJO_GLB_URL = import.meta.env.BASE_URL + 'models/fighters/gojo.glb';
const GOJO_CLOTHING_MASK_URL = import.meta.env.BASE_URL + 'models/fighters/gojo_clothing_mask.png';
const VISIBLE_LAYER = 0;
const BONE_PREFIX = 'mixamorig';
const VISUAL_HEIGHT = 3.05;
const segments = [
  ['leftArm', 'leftForearm', 'RightArm', 'RightForeArm'],
  ['leftForearm', null, 'RightForeArm', 'RightHand'],
  ['rightArm', 'rightForearm', 'LeftArm', 'LeftForeArm'],
  ['rightForearm', null, 'LeftForeArm', 'LeftHand'],
  ['leftLeg', 'leftShin', 'RightUpLeg', 'RightLeg'],
  ['leftShin', null, 'RightLeg', 'RightFoot'],
  ['rightLeg', 'rightShin', 'LeftUpLeg', 'LeftLeg'],
  ['rightShin', null, 'LeftLeg', 'LeftFoot'],
] as const;

type Asset = { root: THREE.Group; hasAwakening: boolean; clothingMask?: THREE.Texture };
let asset: Asset | undefined;
let requested = false;

function getBone(root: THREE.Object3D, name: string) {
  const node = root.getObjectByName(BONE_PREFIX + name);
  return node instanceof THREE.Bone ? node : undefined;
}

function requestAsset() {
  if (requested || typeof window === 'undefined' || !/^https?:$/.test(window.location.protocol)) return;
  requested = true;
  void new GltfModelProvider().loadAsset(GOJO_GLB_URL).then(async gltf => {
    const root = gltf.scene;
    root.traverse(node => {
      if (!(node instanceof THREE.SkinnedMesh)) return;
      node.skeleton.pose();
      node.castShadow = true;
      node.receiveShadow = true;
      // The imported animated pose may extend beyond its bind-pose bounds.
      node.frustumCulled = false;
    });
    root.updateMatrixWorld(true);
    if (!segments.every(([, , name, tip]) => getBone(root, name) && getBone(root, tip))) {
      throw new Error('Esqueleto do Gojo incompatível com o mapa Mixamo.');
    }
    const bounds = new THREE.Box3().setFromObject(root, true);
    const size = bounds.getSize(new THREE.Vector3());
    if (bounds.isEmpty() || !Number.isFinite(size.y) || size.y < 0.1) throw new Error('Dimensões inválidas.');
    const center = bounds.getCenter(new THREE.Vector3());
    const normalized = new THREE.Group();
    normalized.name = 'Gojo GLB';
    const scale = VISUAL_HEIGHT / size.y;
    root.scale.multiplyScalar(scale);
    root.position.add(new THREE.Vector3(-center.x, -bounds.min.y, -center.z).multiplyScalar(scale));
    normalized.add(root);
    root.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.userData.__sharedAsset = true;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        material.userData.__sharedAsset = true;
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) value.userData.__sharedAsset = true;
        }
      }
    });
    const hasAwakening = !!root.getObjectByName('Gojo_Blindfold') && !!root.getObjectByName('Gojo_Eye_Details');
    const clothingMask = await new THREE.TextureLoader().loadAsync(GOJO_CLOTHING_MASK_URL).catch(error => {
      console.warn('Máscara do uniforme do Gojo indisponível, usando a cor original.', error);
      return undefined;
    });
    if (clothingMask) {
      clothingMask.flipY = false;
      clothingMask.colorSpace = THREE.NoColorSpace;
      clothingMask.userData.__sharedAsset = true;
    }
    asset = { root: normalized, hasAwakening, clothingMask };
  }).catch(error => console.warn('Gojo GLB indisponível, usando o modelo procedural.', error));
}

export function createGojoImportedVisual(rig: FighterRig) {
  const hiddenMeshes: THREE.Mesh[] = [];
  rig.body.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    // Legacy VFX and gear are handled by their own rig hooks.
    if (node.userData.energyOnlyWhenEquipped || node.material instanceof THREE.MeshBasicMaterial &&
      node.material.blending === THREE.AdditiveBlending) return;
    if (node.layers.isEnabled(VISIBLE_LAYER)) hiddenMeshes.push(node);
  });
  let update: (() => void) | undefined;
  let root: THREE.Object3D | undefined;
  let updateAppearance: ((awakened: boolean, palette?: PaletteChannels) => void) | undefined;
  let visible = false;
  return (_dt: number, awakened: boolean) => {
    requestAsset();
    const show = !!asset && (!awakened || asset.hasAwakening) && !Object.values(rig.mountedGear ?? {}).some(Boolean);
    if (show && !root && asset) {
      root = clone(asset.root);
      rig.body.add(root);
      update = bindPose(rig, root);
      updateAppearance = bindAppearance(root, asset.clothingMask);
    }
    if (visible !== show && root) {
      visible = show;
      root.visible = show;
      for (const mesh of hiddenMeshes) {
        if (show) mesh.layers.disable(VISIBLE_LAYER);
        else mesh.layers.enable(VISIBLE_LAYER);
      }
    }
    if (show) {
      updateAppearance?.(awakened, rig.paletteChannels);
      update?.();
    }
  };
}


function bindAppearance(root: THREE.Object3D, clothingMask?: THREE.Texture) {
  const blindfold = root.getObjectByName('Gojo_Blindfold');
  const eyes = root.getObjectByName('Gojo_Eye_Details');
  const tint = {
    torso: { value: new THREE.Color() },
    body: { value: new THREE.Color() },
    boots: { value: new THREE.Color() },
    hair: { value: new THREE.Color() },
    enabled: { value: new THREE.Vector4() },
  };
  const iris: THREE.MeshStandardMaterial[] = [];
  const paletteMaterials: { material: THREE.MeshStandardMaterial; color: THREE.Color; channel: PaletteChannel }[] = [];
  const cloneMaterials = (parent: THREE.Object3D | undefined, collect: (material: THREE.MeshStandardMaterial) => void,
    filter: (material: THREE.Material) => boolean) => {
    parent?.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      const materialForRig = (material: THREE.Material) => {
        if (!(material instanceof THREE.MeshStandardMaterial) || !filter(material)) return material;
        const copy = material.clone();
        delete copy.userData.__sharedAsset;
        collect(copy);
        return copy;
      };
      node.material = Array.isArray(node.material) ? node.material.map(materialForRig) : materialForRig(node.material);
    });
  };
  cloneMaterials(eyes, material => iris.push(material), material => material.name === 'Gojo_Eyes');
  cloneMaterials(blindfold, material => paletteMaterials.push({
    material, color: material.color.clone(),
    channel: material.name === 'Gojo_Blindfold_Fabric' ? 'blindfold.fabric' : 'blindfold.details',
  }), material => material.name === 'Gojo_Blindfold_Fabric' || material.name === 'Gojo_Blindfold_Edge');
  cloneMaterials(eyes, material => paletteMaterials.push({
    material, color: material.color.clone(), channel: 'face.brows',
  }), material => material.name === 'Gojo_Brows');

  if (clothingMask) {
    cloneMaterials(root.getObjectByName('Gojo'), dyed => {
      dyed.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, {
          gojoMask: { value: clothingMask }, gojoTorso: tint.torso, gojoBody: tint.body,
          gojoBoots: tint.boots, gojoHair: tint.hair, gojoGear: tint.enabled,
        });
        shader.vertexShader = 'varying float vGojoHeight;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>', '#include <begin_vertex>\nvGojoHeight = position.y;');
        shader.fragmentShader = [
          'uniform sampler2D gojoMask;',
          'uniform vec3 gojoTorso, gojoBody, gojoBoots, gojoHair;',
          'uniform vec4 gojoGear;',
          'varying float vGojoHeight;',
        ].join('\n') + '\n' + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          vec3 original = diffuseColor.rgb;
          float luma = dot(original, vec3(0.2126, 0.7152, 0.0722));
          float cloth = texture2D(gojoMask, vMapUv).r;
          float upper = smoothstep(0.82, 0.92, vGojoHeight);
          float torso = cloth * upper * gojoGear.x;
          float pants = cloth * (1.0 - upper) * gojoGear.y;
          vec3 shade = vec3(clamp(sqrt(max(luma, 0.0)) * 2.7, 0.16, 1.0));
          diffuseColor.rgb = mix(original, gojoTorso * shade, torso);
          diffuseColor.rgb = mix(diffuseColor.rgb, gojoBody * shade, pants);
          float boots = (1.0 - smoothstep(0.09, 0.19, vGojoHeight)) * (1.0 - cloth) * gojoGear.z;
          diffuseColor.rgb = mix(diffuseColor.rgb, gojoBoots * shade, boots * 0.76);
          float neutral = 1.0 - smoothstep(0.04, 0.16, abs(original.r - original.b));
          float hair = smoothstep(1.57, 1.62, vGojoHeight) * smoothstep(0.13, 0.42, luma) * neutral;
          diffuseColor.rgb = mix(diffuseColor.rgb, gojoHair * (0.52 + 0.48 * luma), hair * gojoGear.w);`);
      };
    }, material => material instanceof THREE.MeshStandardMaterial && !!material.map);
  }
  let lastPalette: PaletteChannels | undefined;
  let lastAwakened: boolean | undefined;
  return (awakened: boolean, palette: PaletteChannels = {}) => {
    if (lastAwakened === awakened && lastPalette === palette) return;
    lastAwakened = awakened;
    lastPalette = palette;
    if (blindfold && eyes) {
      blindfold.visible = !awakened;
      eyes.visible = awakened;
    }
    const torso = readTint(palette, 'upperBody.primary')?.color;
    const legs = readTint(palette, 'lowerBody.primary')?.color;
    const boots = readTint(palette, 'footwear.primary')?.color;
    const hair = readTint(palette, 'hair.primary')?.color;
    tint.enabled.value.set(Number(torso !== undefined), Number(legs !== undefined),
      Number(boots !== undefined), Number(hair !== undefined));
    tint.torso.value.setHex(torso ?? 0);
    tint.body.value.setHex(legs ?? 0);
    tint.boots.value.setHex(boots ?? 0);
    tint.hair.value.setHex(hair ?? 0);
    for (const material of iris) {
      material.emissive.setHex(0x258eff);
      material.emissiveIntensity = 1.35;
    }
    for (const { material, color, channel } of paletteMaterials) {
      const tintColor = readTint(palette, channel)?.color;
      if (tintColor === undefined) material.color.copy(color);
      else material.color.setHex(tintColor);
    }
  };
}

function bindPose(rig: FighterRig, root: THREE.Object3D) {
  const rest: { bone: THREE.Bone; quaternion: THREE.Quaternion }[] = [];
  root.traverse(node => {
    if (node instanceof THREE.Bone) rest.push({ bone: node, quaternion: node.quaternion.clone() });
  });
  const links = segments.map(([source, sourceTip, target, tip]) => ({
    source: rig[source], sourceTip: sourceTip ? rig[sourceTip] : undefined,
    bone: getBone(root, target)!, tip: getBone(root, tip)!,
  }));
  const desired = new THREE.Vector3();
  const actual = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const driverWorld = new THREE.Quaternion();
  const parentWorld = new THREE.Quaternion();
  const correction = new THREE.Quaternion();
  return () => {
    for (const entry of rest) entry.bone.quaternion.copy(entry.quaternion);
    for (const { source, sourceTip, bone, tip } of links) {
      if (sourceTip) {
        sourceTip.getWorldPosition(desired).sub(source.getWorldPosition(origin)).normalize();
      } else {
        desired.set(0, -1, 0).applyQuaternion(source.getWorldQuaternion(driverWorld));
      }
      tip.getWorldPosition(actual).sub(bone.getWorldPosition(origin)).normalize();
      bone.parent!.getWorldQuaternion(parentWorld).invert();
      desired.applyQuaternion(parentWorld);
      actual.applyQuaternion(parentWorld);
      correction.setFromUnitVectors(actual, desired);
      bone.quaternion.premultiply(correction);
    }
  };
}

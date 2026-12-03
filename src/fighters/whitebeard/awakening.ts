import * as THREE from 'three';
import { createEnergyShaderMaterial } from '../../vfxShaders';

export interface WhitebeardAwakeningHandle {
  auraGroup: THREE.Group;
  auraRing: THREE.Mesh;
  auraShell: THREE.Mesh;
  quakeFists: THREE.Mesh[];
  setAwakened: (active: boolean) => void;
  updateAwakeningVisuals: (dt: number, elapsed: number, awakened: boolean) => void;
}

export function createWhitebeardAwakening(
  auraColor: number,
  leftForearm: THREE.Group,
  rightForearm: THREE.Group
): WhitebeardAwakeningHandle {
  const auraGroup = new THREE.Group();

  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.8, 36),
    new THREE.MeshBasicMaterial({
      color: auraColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.08;
  auraGroup.add(auraRing);

  const auraShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.38, 3.05, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: auraColor,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  auraShell.name = 'awakening-aura-shell';
  auraShell.position.y = 1.55;
  auraGroup.add(auraShell);
  auraGroup.visible = false;

  const qMat = createEnergyShaderMaterial(0x7dd3fc, 0xffffff, 1.45, THREE.DoubleSide);
  qMat.uniforms.uOpacity.value = 0.78;
  const qGeo = new THREE.SphereGeometry(0.38, 18, 14);

  const qL = new THREE.Mesh(qGeo, qMat);
  qL.position.set(0, -0.48, 0.02);
  qL.visible = false;
  leftForearm.add(qL);

  const qR = new THREE.Mesh(qGeo, qMat);
  qR.position.set(0, -0.48, 0.02);
  qR.visible = false;
  rightForearm.add(qR);

  const quakeFists = [qL, qR];

  return {
    auraGroup,
    auraRing,
    auraShell,
    quakeFists,
    setAwakened(active: boolean) {
      auraGroup.visible = active;
      for (const q of quakeFists) {
        q.visible = active;
      }
    },
    updateAwakeningVisuals(dt: number, elapsed: number, awakened: boolean) {
      if (quakeFists.length > 0) {
        const qShader = quakeFists[0].material as THREE.ShaderMaterial;
        if (qShader.uniforms?.uTime) {
          qShader.uniforms.uTime.value = elapsed * 1.4;
        }
      }

      if (!awakened) return;

      auraRing.rotation.z += dt * 3.5;
      auraShell.rotation.y -= dt * 2.5;
      const pulse = 1 + Math.sin(elapsed * 12) * 0.08;
      auraShell.scale.set(pulse, 1, pulse);

      for (const q of quakeFists) {
        q.rotation.x += dt * 5;
        q.rotation.y += dt * 6;
      }
    },
  };
}

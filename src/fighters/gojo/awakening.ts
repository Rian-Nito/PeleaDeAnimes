import * as THREE from 'three';

export interface GojoAwakeningHandle {
  auraGroup: THREE.Group;
  auraRing: THREE.Mesh;
  auraShell: THREE.Mesh;
  blindfold: THREE.Object3D;
  sixEyes: THREE.Object3D;
  awakeningExtras: THREE.Object3D[];
  setAwakened: (active: boolean, hasCustomHead?: boolean) => void;
  updateAwakeningVisuals: (dt: number, elapsed: number, awakened: boolean) => void;
}

export function createGojoAwakening(
  auraColor: number,
  blindfold: THREE.Object3D,
  sixEyes: THREE.Object3D
): GojoAwakeningHandle {
  const auraGroup = new THREE.Group();
  const awakeningExtras: THREE.Object3D[] = [];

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

  const orbBlue = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 14, 14),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  const orbRed = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 14, 14),
    new THREE.MeshBasicMaterial({ color: 0xf43f5e })
  );
  const infRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.35, 0.045, 8, 28),
    new THREE.MeshBasicMaterial({
      color: 0x818cf8,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
    })
  );
  infRing.position.y = 1.6;
  infRing.rotation.x = Math.PI / 2.4;
  orbBlue.userData.gearSlot = 'weapon';
  orbRed.userData.gearSlot = 'weapon';
  infRing.userData.gearSlot = 'weapon';
  auraGroup.add(orbBlue, orbRed, infRing);
  awakeningExtras.push(orbBlue, orbRed, infRing);

  return {
    auraGroup,
    auraRing,
    auraShell,
    blindfold,
    sixEyes,
    awakeningExtras,
    setAwakened(active: boolean, hasCustomHead = false) {
      auraGroup.visible = active;
      blindfold.visible = !active && !hasCustomHead;
      sixEyes.visible = active;
    },
    updateAwakeningVisuals(dt: number, elapsed: number, awakened: boolean) {
      if (!awakened) return;
      auraRing.rotation.z += dt * 3.5;
      auraShell.rotation.y -= dt * 2.5;
      const pulse = 1 + Math.sin(elapsed * 12) * 0.08;
      auraShell.scale.set(pulse, 1, pulse);

      if (awakeningExtras.length >= 3) {
        awakeningExtras[0].position.set(
          Math.cos(elapsed * 3.5) * 1.3,
          2.15 + Math.sin(elapsed * 5) * 0.2,
          Math.sin(elapsed * 3.5) * 1.3
        );
        awakeningExtras[1].position.set(
          Math.cos(elapsed * 3.5 + Math.PI) * 1.3,
          2.15 + Math.cos(elapsed * 5) * 0.2,
          Math.sin(elapsed * 3.5 + Math.PI) * 1.3
        );
        awakeningExtras[2].rotation.z += dt * 3;
      }
    },
  };
}

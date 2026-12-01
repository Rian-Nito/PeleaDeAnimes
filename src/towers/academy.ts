import * as THREE from 'three';

export const ACADEMY_TOWER_ID = 'tower_magal_iron';
export const ACADEMY_MAX_ASSIST_STACKS = 3;
export const ACADEMY_RANGED_DAMAGE_MULTIPLIER = 0.72;

export function getAcademyCombatModifiers(stacks: number) {
  const count = THREE.MathUtils.clamp(Math.floor(stacks), 0, ACADEMY_MAX_ASSIST_STACKS);
  return {
    meleeDamage: 1 + count * 0.08,
    meleeRange: 1 + count * 0.12,
    movement: 1 - count * 0.05,
    hurtboxScale: 1 + count * 0.08,
    hpBonus: count * 180,
  };
}

export function createAcademyDumbbell(): THREE.Group {
  const dumbbell = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.82,
    roughness: 0.28,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x292524,
    metalness: 0.72,
    roughness: 0.34,
  });
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.8, 12), darkMetal);
  bar.rotation.z = Math.PI / 2;
  dumbbell.add(bar);

  for (const side of [-1, 1]) {
    for (const offset of [0.98, 1.28]) {
      const plate = new THREE.Mesh(
        new THREE.CylinderGeometry(offset === 0.98 ? 0.52 : 0.42, offset === 0.98 ? 0.52 : 0.42, 0.2, 16),
        metal
      );
      plate.rotation.z = Math.PI / 2;
      plate.position.x = side * offset;
      dumbbell.add(plate);
    }
  }

  dumbbell.position.set(0.9, 1.35, 0.8);
  dumbbell.rotation.z = 0.32;
  return dumbbell;
}

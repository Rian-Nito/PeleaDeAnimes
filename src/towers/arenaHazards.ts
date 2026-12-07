import * as THREE from 'three';
import type { Fighter } from '../combat/fighter';
import { sound } from '../engine/audio';
import type { VfxManager } from '../rendering/vfx';

export type VoidOrbKind = 'blue' | 'purple' | 'red';

export interface VoidOrbSnapshot {
  id: number;
  kind: VoidOrbKind;
  x: number;
  y: number;
  z: number;
  age: number;
  pulsed: boolean;
}

interface VoidOrb extends VoidOrbSnapshot {
  group: THREE.Group;
  core: THREE.Mesh;
  halo: THREE.Mesh;
}

const ORB_COLORS: Record<VoidOrbKind, number> = {
  blue: 0x38bdf8,
  purple: 0xa855f7,
  red: 0xef4444,
};

export class TowerArenaHazards {
  private readonly scene: THREE.Scene;
  private orbs: VoidOrb[] = [];
  private nextId = 0;
  private spawnTimer = 1.5;
  private readonly maxActiveOrbs = 2;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  private createOrb(snapshot: VoidOrbSnapshot): VoidOrb {
    const color = ORB_COLORS[snapshot.kind];
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 16, 12),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.94 })
    );
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.075, 8, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.66 })
    );
    halo.rotation.x = Math.PI / 2;
    group.add(core, halo);
    group.position.set(snapshot.x, snapshot.y, snapshot.z);
    this.scene.add(group);
    return { ...snapshot, group, core, halo };
  }

  private removeOrb(orb: VoidOrb) {
    this.scene.remove(orb.group);
    orb.group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
  }

  public clear() {
    this.orbs.forEach((orb) => this.removeOrb(orb));
    this.orbs = [];
    this.nextId = 0;
    this.spawnTimer = 1.5;
  }

  private spawn(arenaRadius: number) {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * Math.max(2, arenaRadius - 5);
    const kind = (['blue', 'purple', 'red'] as VoidOrbKind[])[Math.floor(Math.random() * 3)];
    const snapshot: VoidOrbSnapshot = {
      id: this.nextId++,
      kind,
      x: Math.cos(angle) * radius,
      y: kind === 'red' ? 1.1 : 2.2 + Math.random() * 2.2,
      z: Math.sin(angle) * radius,
      age: 0,
      pulsed: false,
    };
    this.orbs.push(this.createOrb(snapshot));
    sound.select();
  }

  private updateVisual(orb: VoidOrb) {
    const pulse = 1 + Math.sin(orb.age * 5.2) * 0.12;
    const warning = orb.kind === 'red' && orb.age > 0.85;
    orb.group.scale.setScalar(warning ? pulse * 1.22 : pulse);
    orb.halo.rotation.z = orb.age * 0.8;
    orb.core.material instanceof THREE.MeshBasicMaterial &&
      (orb.core.material.opacity = warning ? 0.78 + Math.sin(orb.age * 18) * 0.2 : 0.94);
  }

  public avoidanceDirection(position: THREE.Vector3, arenaRadius: number): THREE.Vector3 | null {
    let nearest: VoidOrb | undefined;
    let nearestDistance = Infinity;
    for (const orb of this.orbs) {
      if (orb.pulsed || orb.kind !== 'red') continue;
      const distance = Math.hypot(position.x - orb.x, position.z - orb.z);
      if (distance < Math.min(nearestDistance, orb.age >= 0.65 ? 4.3 : 2.4)) {
        nearest = orb;
        nearestDistance = distance;
      }
    }
    if (!nearest) return null;
    const away = new THREE.Vector3(position.x - nearest.x, 0, position.z - nearest.z);
    if (away.lengthSq() < 0.01) return new THREE.Vector3(-position.x || 1, 0, -position.z).normalize();
    away.normalize();
    if (Math.hypot(position.x + away.x * 2, position.z + away.z * 2) > arenaRadius - 1.2) {
      away.set(-away.z, 0, away.x);
      if (away.dot(position) > 0) away.negate();
    }
    return away;
  }

  public update(
    dt: number,
    active: boolean,
    arenaRadius: number,
    fighters: [Fighter | null, Fighter | null],
    vfx: VfxManager,
    onRedOrbHit: (target: Fighter, center: THREE.Vector3) => void
  ) {
    if (!active) return;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.orbs.length < this.maxActiveOrbs) {
      this.spawn(arenaRadius);
      this.spawnTimer = 6 + Math.random() * 2;
    }

    for (let index = this.orbs.length - 1; index >= 0; index--) {
      const orb = this.orbs[index];
      orb.age += dt;
      this.updateVisual(orb);

      if (orb.kind === 'blue') {
        for (const fighter of fighters) {
          if (!fighter || fighter.hp <= 0 || fighter.invulnTimer > 0) continue;
          const dx = orb.x - fighter.position.x;
          const dz = orb.z - fighter.position.z;
          const distance = Math.hypot(dx, dz);
          if (distance > 0.1 && distance < 7) {
            const strength = (1 - distance / 7) * 8;
            fighter.velocity.x += (dx / distance) * strength * dt;
            fighter.velocity.z += (dz / distance) * strength * dt;
          }
        }
      } else if (orb.kind === 'purple' && !orb.pulsed && orb.age >= 1.2) {
        orb.pulsed = true;
        const center = new THREE.Vector3(orb.x, 0, orb.z);
        vfx.spawnShockwave(center, ORB_COLORS.purple, 13, 0.7);
        sound.quake();
        for (const fighter of fighters) {
          if (!fighter || fighter.hp <= 0) continue;
          const dx = fighter.position.x - orb.x;
          const dz = fighter.position.z - orb.z;
          const distance = Math.hypot(dx, dz);
          if (distance < 7) {
            const magnitude = (1 - distance / 7) * 24;
            if (distance > 0.1) {
              fighter.velocity.x += (dx / distance) * magnitude;
              fighter.velocity.z += (dz / distance) * magnitude;
            }
            fighter.velocity.y = Math.max(fighter.velocity.y, 4.5);
          }
        }
      } else if (orb.kind === 'red' && !orb.pulsed) {
        const detonated = orb.age >= 1.2;
        for (const fighter of fighters) {
          if (!fighter || fighter.hp <= 0) continue;
          const distance = Math.hypot(fighter.position.x - orb.x, fighter.position.z - orb.z);
          if (distance <= (detonated ? 3.2 : 1.25)) {
            orb.pulsed = true;
            onRedOrbHit(fighter, new THREE.Vector3(orb.x, 1, orb.z));
          }
        }
        if (detonated) orb.pulsed = true;
        if (orb.pulsed) {
          vfx.spawnShockwave(new THREE.Vector3(orb.x, 0, orb.z), ORB_COLORS.red, 8, 0.5);
          sound.quake();
        }
      }

      if (orb.age >= 5 || (orb.kind === 'red' && orb.pulsed)) {
        this.removeOrb(orb);
        this.orbs.splice(index, 1);
      }
    }
  }

  public snapshots(): VoidOrbSnapshot[] {
    return this.orbs.map(({ id, kind, x, y, z, age, pulsed }) => ({
      id,
      kind,
      x,
      y,
      z,
      age,
      pulsed,
    }));
  }

  public syncRemote(snapshots: VoidOrbSnapshot[]) {
    const incomingIds = new Set(snapshots.map((orb) => orb.id));
    for (let index = this.orbs.length - 1; index >= 0; index--) {
      if (!incomingIds.has(this.orbs[index].id)) {
        this.removeOrb(this.orbs[index]);
        this.orbs.splice(index, 1);
      }
    }
    for (const snapshot of snapshots) {
      let orb = this.orbs.find((entry) => entry.id === snapshot.id);
      if (!orb) {
        orb = this.createOrb(snapshot);
        this.orbs.push(orb);
      } else {
        orb.kind = snapshot.kind;
        orb.x = snapshot.x;
        orb.y = snapshot.y;
        orb.z = snapshot.z;
        orb.age = snapshot.age;
        orb.pulsed = snapshot.pulsed;
        orb.group.position.set(snapshot.x, snapshot.y, snapshot.z);
      }
      this.updateVisual(orb);
    }
  }
}

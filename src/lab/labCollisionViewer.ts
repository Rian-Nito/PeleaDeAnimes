import * as THREE from 'three';
import { createHurtbox, type CollisionVolume } from '../combat/hitboxes';
import type { Fighter } from '../combat/fighter';

type Entry = { root: THREE.Group; body: THREE.Mesh; start: THREE.Mesh; end: THREE.Mesh; expires: number };

export class LabCollisionViewer {
  private root = new THREE.Group();
  private sphere = new THREE.SphereGeometry(1, 12, 8);
  private cylinder = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
  private attackMaterial = this.material(0xff846d);
  private hurtMaterial = this.material(0x58eddb);
  private sweepMaterial = this.material(0xf8df72);
  private entries: Entry[] = [];
  private hurt: Entry[] = [];
  private tick = 0;
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    this.root.name = 'Combat Lab collision';
    scene.add(this.root);
  }

  private material(color: number) {
    return new THREE.MeshBasicMaterial({ color, wireframe: true, depthWrite: false, transparent: true, opacity: 0.76 });
  }

  private entry(material: THREE.Material): Entry {
    const root = new THREE.Group();
    const body = new THREE.Mesh(this.cylinder, material);
    const start = new THREE.Mesh(this.sphere, material);
    const end = new THREE.Mesh(this.sphere, material);
    root.add(body, start, end);
    this.root.add(root);
    return { root, body, start, end, expires: 0 };
  }

  private place(entry: Entry, { start, end, radius, lateralScale, side }: CollisionVolume) {
    const axis = end.clone().sub(start);
    const length = axis.length();
    entry.root.position.copy(start);
    entry.root.quaternion.identity();
    if (length > 0.0001) {
      axis.divideScalar(length);
      if (side) {
        const normal = side.clone().cross(axis);
        entry.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, axis, normal));
      } else entry.root.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, axis);
    }
    entry.root.scale.set(lateralScale ?? 1, 1, 1);
    entry.start.scale.setScalar(radius);
    entry.end.scale.setScalar(radius);
    entry.end.position.y = length;
    entry.end.visible = entry.body.visible = length > 0.0001;
    entry.body.position.y = length / 2;
    entry.body.scale.set(radius, length, radius);
    entry.root.visible = true;
  }

  beginTick() { this.tick++; this.cursor = 0; this.root.visible = true; }

  sample(volume: CollisionVolume) {
    if (this.cursor >= 32) return;
    const index = (this.tick * 32 + this.cursor++) % 256;
    const material = volume.swept ? this.sweepMaterial : this.attackMaterial;
    const entry = this.entries[index] ??= this.entry(material);
    entry.start.material = entry.end.material = entry.body.material = material;
    entry.expires = this.tick + 8;
    this.place(entry, volume);
  }

  finishTick(fighters: readonly Fighter[], showHurt: boolean) {
    for (const entry of this.entries) if (entry && entry.expires <= this.tick) entry.root.visible = false;
    for (let index = 0; index < fighters.length; index++) {
      if (!showHurt) break;
      const fighter = fighters[index];
      this.place(this.hurt[index] ??= this.entry(this.hurtMaterial), createHurtbox(fighter.position, fighter.hurtboxScale));
    }
    this.hurt.forEach((entry, index) => { entry.root.visible = showHurt && index < fighters.length; });
  }

  hide() { this.root.visible = false; }

  dispose() {
    this.root.removeFromParent();
    for (const resource of [this.sphere, this.cylinder, this.attackMaterial, this.hurtMaterial, this.sweepMaterial]) resource.dispose();
  }
}

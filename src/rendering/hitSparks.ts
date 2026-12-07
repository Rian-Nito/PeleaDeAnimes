import * as THREE from 'three';

export class HitSparkBurst {
  public readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly sparks: { pose: THREE.Object3D; velocity: THREE.Vector3 }[];
  private readonly tint = new THREE.Color();

  constructor(geometry: THREE.BufferGeometry, public readonly capacity: number) {
    const material = new THREE.MeshBasicMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparks = Array.from({ length: capacity }, () => ({
      pose: new THREE.Object3D(), velocity: new THREE.Vector3(),
    }));
  }

  public reset(position: THREE.Vector3, color: number, count: number) {
    this.mesh.position.copy(position);
    this.mesh.count = count;
    this.mesh.material.opacity = 1;
    for (let i = 0; i < count; i++) {
      const { pose, velocity } = this.sparks[i];
      velocity.set((Math.random() - 0.5) * 2, (Math.random() - 0.15) * 2,
        (Math.random() - 0.5) * 2).normalize();
      pose.position.set(0, 0, 0);
      pose.scale.setScalar(1);
      pose.lookAt(velocity);
      velocity.multiplyScalar(9 + Math.random() * 15);
      pose.updateMatrix();
      this.mesh.setMatrixAt(i, pose.matrix);
      this.mesh.setColorAt(i, this.tint.setHex(i % 3 === 0 ? 0xffffff : color));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public update(dt: number, progress: number) {
    const drag = Math.pow(0.91, dt * 60);
    this.mesh.material.opacity = 1 - progress;
    for (let i = 0; i < this.mesh.count; i++) {
      const { pose, velocity } = this.sparks[i];
      pose.position.addScaledVector(velocity, dt);
      velocity.multiplyScalar(drag);
      pose.scale.set(1 - progress * 0.5, 1 - progress * 0.5, 1 + progress * 0.6);
      pose.updateMatrix();
      this.mesh.setMatrixAt(i, pose.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose() {
    this.mesh.dispose();
    this.mesh.material.dispose();
  }
}

import * as THREE from 'three';

export function createSimonDrillSpiral() {
  const root = new THREE.Group();
  root.name = 'Simon skill spiral';
  root.visible = false;

  const strands = new THREE.Group();
  root.add(strands);
  for (const [offset, color, thickness] of [[0, 0x36f0a2, 0.038], [Math.PI, 0xc8ffed, 0.019]]) {
    const points = Array.from({ length: 65 }, (_, index) => {
      const t = index / 64;
      const angle = offset + t * Math.PI * 6;
      const radius = 0.72 + 0.22 * Math.sin(t * Math.PI);
      return new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, t);
    });
    const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 64, thickness, 5, false);
    const material = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.86, depthWrite: false, toneMapped: false,
      blending: THREE.AdditiveBlending,
    });
    strands.add(new THREE.Mesh(geometry, material));
  }
  const rimMaterial = new THREE.MeshBasicMaterial({
    color: 0x71ffcf, transparent: true, opacity: 0.48, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const rimGeometry = new THREE.TorusGeometry(0.94, 0.034, 5, 24);
  const near = new THREE.Mesh(rimGeometry, rimMaterial);
  const far = new THREE.Mesh(rimGeometry, rimMaterial);
  far.position.z = 1;
  far.scale.setScalar(0.84);
  root.add(near, far);
  return { root, strands };
}

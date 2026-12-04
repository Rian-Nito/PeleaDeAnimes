import * as THREE from 'three';
import type { ComboPose, ComboPoseKey } from '../../types';

const brace: ComboPose = { lift: -0.14, pitch: 0.21, twist: 0.16, lean: 0,
  leftArm: -0.61, rightArm: -0.49, leftElbow: -1.28, rightElbow: -1.14,
  leftLeg: -0.37, rightLeg: 0.23, leftKnee: 0.73, rightKnee: 0.47 };
const key = (at: number, pose: Partial<ComboPose> = {}) => ({ at, pose: { ...brace, ...pose } });
const poses: Partial<Record<string, readonly ComboPoseKey[]>> = {
  hebi_chidori: [key(-1), key(-0.35, { pitch: 0.35, twist: 0.56, rightArm: 0.18, rightElbow: -0.43, leftArm: -0.85 }),
    key(0, { pitch: 0.62, twist: -0.45, rightArm: -1.45, rightElbow: -0.10, leftLeg: -0.68 }), key(0.23)],
  hebi_shuriken: [key(-1), key(-0.52, { twist: 0.74, rightArm: -0.38, rightElbow: -1.9 }),
    key(0, { twist: -0.47, rightArm: -1.68, rightElbow: -0.13 }),
    key(0.07, { twist: 0.32, leftArm: -0.81, leftElbow: -1.72 }),
    key(0.12, { twist: 0.66, leftArm: -1.7, leftElbow: -0.1 }), key(0.28)],
  hebi_serpent_rush: [key(-1), key(-0.32, { lift: -0.46, pitch: 0.6, leftArm: -0.9, leftElbow: -0.1 }),
    key(0.2, { lift: 0.42, pitch: 0.46, leftLeg: -1.15, rightLeg: -1.12, leftKnee: 1.03, rightKnee: 1.05 }), key(1.22)],
  hebi_dragon_barrage: [key(-1), key(-0.30, { pitch: -0.1, rightArm: -0.62, leftArm: -0.7, rightElbow: -2.03, leftElbow: -1.84 }),
    key(0, { pitch: 0.33, rightArm: -1.23, leftArm: -0.92 }),
    key(0.18, { pitch: 0.39, rightArm: -1.31, leftArm: -1.04 }),
    key(0.36, { pitch: 0.46, rightArm: -1.42, leftArm: -1.14 }), key(0.68)],
  hebi_onyx: [key(-1), key(-0.25, { pitch: 0.29, twist: 0.65, rightArm: 0.33 }),
    key(0, { twist: -0.68, rightShoulderRoll: 0.84, leftArm: -1.3 }),
    key(0.19, { lift: 0.15, rightLeg: -1.46, rightKnee: 1.84, twist: 0.34 }),
    key(0.48, { pitch: 0.67, twist: -0.42, rightArm: -1.48, rightElbow: -0.10 }), key(0.85)],
  hebi_rebirth: [key(-1), key(0, { lift: -0.36, pitch: 0.29, rightArm: -0.96, leftArm: -0.96,
    leftElbow: -1.92, rightElbow: -1.92, leftKnee: 1.04, rightKnee: 1.08 }),
    key(1.4, { lift: -0.30, pitch: 0.16, rightArm: -1.12, leftArm: -1.12, leftElbow: -1.82, rightElbow: -1.82,
      leftKnee: 0.92, rightKnee: 0.94 }),
    key(2.84, { lift: -0.36, pitch: 0.25, rightArm: -0.96, leftArm: -0.96, leftElbow: -1.92, rightElbow: -1.92,
      leftKnee: 1.04, rightKnee: 1.08 }), key(3.30)],
  hebi_predator: [key(-1), key(-0.24, { pitch: 0.5, rightShoulderRoll: 0.73, leftShoulderRoll: -0.73 }),
    key(0, { pitch: 0.52, rightArm: -1.4, leftArm: -1.22, leftLeg: -0.85 }),
    key(0.29, { twist: 1.02, pitch: -0.28, lift: 0.29, leftLeg: -0.82, rightKnee: 1.54 }),
    key(0.64, { pitch: 0.74, lift: -0.42, rightArm: -1.93, leftArm: -1.81 }), key(1.18)],
  hebi_descent: [key(-1), key(-0.42, { lift: 0.18, pitch: -0.24, rightArm: -1.27, leftArm: -1.17 }),
    key(0, { pitch: 0.71, rightArm: -0.97, leftArm: -0.92 }),
    key(0.27, { pitch: 0.45, leftLeg: -0.33, rightKnee: 0.92 }), key(0.84)],
  hebi_manda: [key(-1), key(-0.40, { lift: -0.45, pitch: 0.44, rightArm: -1.11, leftArm: -1.3,
    rightElbow: -1.70, leftElbow: -1.73, leftKnee: 1.11 }),
    key(0, { lift: -0.51, pitch: 0.69, rightArm: -1.55, rightElbow: -0.23 }),
    key(0.22, { lift: -0.37, pitch: 0.38, rightArm: -1.06, rightElbow: -0.58, leftKnee: 0.72 }), key(0.69)],
  hebi_kirin: [key(-1), key(-0.43, { pitch: 0.38, twist: 0.47, rightArm: -0.24, rightElbow: -1.37 }),
    key(0, { pitch: 0.48, rightArm: -1.5, rightElbow: -0.07, leftLeg: -0.58 }),
    key(0.31, { pitch: -0.25, leftArm: -0.72, rightArm: -2.01 }),
    key(0.91, { pitch: -0.13, rightArm: -2.64, rightElbow: -0.52 }),
    key(1.54, { rightArm: -2.82, rightElbow: -0.2, pitch: -0.19 }),
    key(1.88, { pitch: 0.47, rightArm: -1.2, rightElbow: -0.26 }), key(2.20)],
};

export function hebiSkillPose(id: string) { return poses[id]; }

export const hebiCapturedPose = [
  key(-1, { pitch: -0.19, leftArm: -1.42, rightArm: -1.38 }),
  key(0.30, { pitch: 0.27, twist: 0.37, leftLeg: -0.86, rightLeg: -0.71, leftKnee: 1.18, rightKnee: 1.19 }),
  key(1, { pitch: 0.54, rightArm: -1.96, leftArm: -1.96, leftLeg: -0.5, rightLeg: -0.5 }),
];

export function attachMandaMarker(root: THREE.Group) {
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0xe6a7ee, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false,
  });
  const disk = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({
    color: 0x9b5cc2, transparent: true, opacity: 0.21, side: THREE.DoubleSide, depthWrite: false,
  }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.944, 1, 48), ringMaterial);
  const marker = new THREE.Group();
  marker.name = 'hebi-manda-marker';
  marker.rotation.x = -Math.PI / 2;
  marker.add(disk, ring);
  marker.visible = false;
  root.add(marker);
  return (center: THREE.Vector3 | undefined, position: THREE.Vector3, yaw: number, radius: number, elapsed: number) => {
    marker.visible = !!center;
    if (!center) return;
    const x = center.x - position.x, z = center.z - position.z;
    const scale = root.scale.x;
    marker.position.set((x * Math.cos(yaw) - z * Math.sin(yaw)) / scale, (center.y - position.y + 0.055) / scale,
      (x * Math.sin(yaw) + z * Math.cos(yaw)) / scale);
    marker.scale.setScalar(radius / scale);
    ringMaterial.opacity = 0.79 + 0.17 * Math.sin(elapsed * 26);
  };
}

export function createHebiProjectile(kind: 'hebi_shuriken' | 'hebi_dragon', radius: number, color: number) {
  const root = new THREE.Group();
  const outer = new THREE.MeshBasicMaterial({ color });
  const detail = new THREE.MeshBasicMaterial({ color: kind === 'hebi_dragon' ? 0xffdc91 : 0x26354b });
  if (kind === 'hebi_shuriken') {
    const shape = new THREE.Shape();
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      const length = radius * (i % 2 === 0 ? 1.8 : 0.63);
      const x = Math.cos(angle) * length, y = Math.sin(angle) * length;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const blades = new THREE.Mesh(new THREE.ExtrudeGeometry(shape,
      { depth: radius * 0.11, bevelEnabled: false }), outer);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.27, radius * 0.13, 6, 12), detail);
    ring.position.z = radius * 0.13;
    root.add(blades, ring);
  } else {
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 0), outer);
    head.scale.set(0.85, 0.75, 1.47);
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(radius, radius * 0.32, radius), detail);
    muzzle.position.set(0, -radius * 0.23, radius * 0.66);
    root.add(head, muzzle);
    const horn = new THREE.ConeGeometry(radius * 0.23, radius, 5);
    for (const side of [-1, 1]) {
      const spike = new THREE.Mesh(horn, detail);
      spike.position.set(side * radius * 0.52, radius * 0.61, -radius * 0.19);
      spike.rotation.x = -0.85;
      root.add(spike);
    }
  }
  return root;
}

export function attachHebiSkillVisuals(root: THREE.Group, hand: THREE.Group) {
  const charge = new THREE.Group();
  charge.position.set(0, -0.39, 0.06);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.20, 0),
    new THREE.MeshBasicMaterial({ color: 0xdafaff }));
  const bolt = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-0.44, 0.03, -0.1), new THREE.Vector3(-0.15, 0.13, 0),
    new THREE.Vector3(-0.15, 0.13, 0), new THREE.Vector3(-0.23, -0.13, 0.1),
    new THREE.Vector3(-0.23, -0.13, 0.1), new THREE.Vector3(0.37, 0.10, -0.1),
  ]), new THREE.LineBasicMaterial({ color: 0x59cfff }));
  charge.add(core, bolt);
  hand.add(charge);
  charge.visible = false;

  const serpent = new THREE.Group();
  const snakeMat = new THREE.MeshPhongMaterial({ color: 0xada18f, flatShading: true });
  const sections = Array.from({ length: 8 }, (_, index) => {
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.57 - index * 0.041, 1), snakeMat);
    mesh.scale.set(1.08, 0.62, 1.3);
    serpent.add(mesh);
    return mesh;
  });
  root.add(serpent);
  serpent.visible = false;
  return (charging: boolean, mounted: boolean, elapsed: number, darkLightning = false) => {
    charge.visible = charging;
    serpent.visible = mounted;
    if (charging) {
      core.material.color.setHex(darkLightning ? 0x2d183d : 0xdafaff);
      bolt.material.color.setHex(darkLightning ? 0xb597ec : 0x59cfff);
      core.scale.setScalar(1 + Math.sin(elapsed * 38) * 0.16);
      bolt.rotation.y = elapsed * 35;
    }
    if (mounted) {
      sections.forEach((section, index) => {
        const phase = elapsed * 18 - index * 0.68;
        section.position.set(Math.sin(phase) * (0.10 + index * 0.056), 0.5 - index * 0.029, 1.13 - index * 0.48);
      });
    }
  };
}

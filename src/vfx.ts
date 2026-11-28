import * as THREE from 'three';

interface VfxItem {
  mesh: THREE.Object3D;
  age: number;
  maxAge: number;
  update: (dt: number, progress: number) => void;
}

export interface Projectile {
  mesh: THREE.Object3D;
  ownerId: number; // 0 = P1, 1 = P2
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  radius: number;
  damage: number;
  knockback: number;
  pullStrength: number;
  age: number;
  maxAge: number;
  color: number;
  piercing: boolean;
  hitOnce: boolean;
  kind: 'orb' | 'beam' | 'drill' | 'slash' | 'quake' | 'laser';
  tag?: string;
  controlTime?: number;
  tickCooldown?: number;
}

export class VfxManager {
  private scene: THREE.Scene;
  private items: VfxItem[] = [];
  public projectiles: Projectile[] = [];
  private domainDome: THREE.Mesh | null = null;
  private domainTimer = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public clear() {
    for (const item of this.items) {
      this.scene.remove(item.mesh);
    }
    this.items = [];
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles = [];
    if (this.domainDome) {
      this.scene.remove(this.domainDome);
      this.domainDome = null;
      this.domainTimer = 0;
    }
  }

  public spawnPurpleErasureTrail(startPos: THREE.Vector3, direction: THREE.Vector3, length = 75, radius = 0.82) {
    const group = new THREE.Group();
    const dir = direction.clone().normalize();
    const midPoint = startPos.clone().addScaledVector(dir, length * 0.5);

    // Cilindro do rastro da massa imaginária
    const cylinderGeo = new THREE.CylinderGeometry(radius, radius, length, 16, 1, true);
    const cylinderMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const cylinder = new THREE.Mesh(cylinderGeo, cylinderMat);
    // Orientar o cilindro ao longo da direção do disparo
    cylinder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    cylinder.position.copy(midPoint);
    group.add(cylinder);

    // Núcleo branco puro de aniquilação/apagamento da matéria
    const coreGeo = new THREE.CylinderGeometry(radius * 0.45, radius * 0.45, length, 12, 1, true);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.quaternion.copy(cylinder.quaternion);
    core.position.copy(midPoint);
    group.add(core);

    // Anéis de vácuo e distorção espacial ao longo do túnel de destruição
    const rings: THREE.Mesh[] = [];
    const ringCount = 9;
    const ringGeo = new THREE.TorusGeometry(radius * 1.5, radius * 0.18, 8, 20);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd8b4fe,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    for (let i = 0; i < ringCount; i++) {
      const ring = new THREE.Mesh(ringGeo, ringMat.clone());
      const ringPos = startPos.clone().addScaledVector(dir, (i / (ringCount - 1)) * length);
      ring.position.copy(ringPos);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      group.add(ring);
      rings.push(ring);
    }

    this.scene.add(group);

    // Efeito de dissipação do rastro no ar (deixa o túnel de destruição visível enquanto o vácuo se fecha)
    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.85,
      update: (dt, t) => {
        const fade = Math.max(0, 1 - t);
        cylinderMat.opacity = fade * 0.95;
        coreMat.opacity = fade * 0.95;

        // O túnel se expande ligeiramente enquanto colapsa o ar
        const expand = 1 + t * 0.55;
        cylinder.scale.set(expand, 1, expand);
        core.scale.set(expand * 0.8, 1, expand * 0.8);

        rings.forEach((r, idx) => {
          r.scale.setScalar(1 + t * 1.4);
          r.rotation.z += dt * (idx % 2 === 0 ? 8 : -8);
          (r.material as THREE.MeshBasicMaterial).opacity = fade * 0.9;
        });
      },
    });

    // Fendas de fratura espacial em múltiplos pontos do trajeto
    for (let j = 0; j < 5; j++) {
      const crackPos = startPos.clone().addScaledVector(dir, 8 + j * 14);
      this.spawnShockwave(crackPos, 0xa855f7, 5 + j * 0.5, 0.4);
      this.spawnHitSparks(crackPos, 0xd8b4fe, 12);
    }
  }

  public spawnBlackFlashRays(pos: THREE.Vector3) {
    const group = new THREE.Group();
    group.position.copy(pos);
    const rayCount = 16;
    const meshes: THREE.Mesh[] = [];

    for (let i = 0; i < rayCount; i++) {
      // Cria segmentos de relâmpago pontiagudos em zigue-zague
      const length = 2.4 + Math.random() * 3.5;
      const thickness = 0.08 + Math.random() * 0.12;
      const geo = new THREE.CylinderGeometry(thickness * 0.2, thickness, length, 5);
      const isBlack = i % 2 === 0;
      const mat = new THREE.MeshBasicMaterial({
        color: isBlack ? 0x05050a : 0xef4444,
        transparent: true,
        opacity: 0.95,
        blending: isBlack ? THREE.NormalBlending : THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(geo, mat);

      // Direção radial estocástica do raio
      const theta = (i / rayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const phi = (Math.random() - 0.5) * Math.PI * 0.8;
      const dir = new THREE.Vector3(
        Math.cos(theta) * Math.cos(phi),
        Math.sin(phi),
        Math.sin(theta) * Math.cos(phi)
      ).normalize();

      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      mesh.position.addScaledVector(dir, length * 0.5);
      group.add(mesh);
      meshes.push(mesh);
    }

    this.scene.add(group);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.45,
      update: (_dt, t) => {
        const s = 1 + t * 1.6;
        group.scale.set(s, s, s);
        meshes.forEach((m) => {
          (m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t * 1.15);
        });
      },
    });
  }

  public spawnShockwave(pos: THREE.Vector3, color: number, maxRadius = 6, duration = 0.45) {
    const geo = new THREE.RingGeometry(0.35, 0.85, 32);
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.position.y = Math.max(0.12, mesh.position.y);
    mesh.rotation.x = -Math.PI / 2;
    this.scene.add(mesh);

    this.items.push({
      mesh,
      age: 0,
      maxAge: duration,
      update: (_dt, t) => {
        const s = 1 + t * maxRadius;
        mesh.scale.setScalar(s);
        mat.opacity = (1 - t) * 0.9;
      },
    });
  }

  public spawnHitSparks(pos: THREE.Vector3, color: number, count = 10) {
    const group = new THREE.Group();
    group.position.copy(pos);
    const vels: THREE.Vector3[] = [];
    const meshes: THREE.Mesh[] = [];
    const geo = new THREE.BoxGeometry(0.14, 0.14, 0.55);

    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
      });
      const m = new THREE.Mesh(geo, mat);
      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.2) * 2,
        (Math.random() - 0.5) * 2
      ).normalize();
      m.lookAt(dir);
      vels.push(dir.multiplyScalar(8 + Math.random() * 14));
      group.add(m);
      meshes.push(m);
    }
    this.scene.add(group);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.35,
      update: (dt, t) => {
        for (let i = 0; i < meshes.length; i++) {
          meshes[i].position.addScaledVector(vels[i], dt);
          vels[i].multiplyScalar(0.92);
          (meshes[i].material as THREE.MeshBasicMaterial).opacity = 1 - t;
        }
      },
    });
  }

  public spawnSlashArc(pos: THREE.Vector3, yaw: number, color: number, scale = 2.4) {
    const geo = new THREE.RingGeometry(1.1, 1.85, 20, 1, -Math.PI * 0.45, Math.PI * 0.9);
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = yaw;
    mesh.rotation.x = Math.PI / 2 + (Math.random() - 0.5) * 0.5;
    mesh.scale.setScalar(scale * 0.6);
    this.scene.add(mesh);

    this.items.push({
      mesh,
      age: 0,
      maxAge: 0.26,
      update: (dt, t) => {
        mesh.scale.setScalar(scale * (0.6 + t * 0.9));
        mesh.rotation.z += dt * 7;
        mat.opacity = 1 - t;
      },
    });
  }

  public spawnQuakeCrack(pos: THREE.Vector3, scale = 3.2) {
    const group = new THREE.Group();
    group.position.copy(pos);

    const sphere = new THREE.Mesh(
      new THREE.IcosahedronGeometry(scale * 0.55, 1),
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        wireframe: true,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      })
    );
    const inner = new THREE.Mesh(
      new THREE.SphereGeometry(scale * 0.38, 12, 12),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
      })
    );
    group.add(sphere, inner);
    this.scene.add(group);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.55,
      update: (dt, t) => {
        const s = 0.7 + t * 1.65;
        group.scale.setScalar(s);
        sphere.rotation.y += dt * 4;
        (sphere.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.95;
        (inner.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.5;
      },
    });
  }

  public spawnAfterimage(pos: THREE.Vector3, yaw: number, color: number) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 1.3, 4, 8), mat);
    mesh.position.copy(pos);
    mesh.position.y += 1.2;
    mesh.rotation.y = yaw;
    this.scene.add(mesh);

    this.items.push({
      mesh,
      age: 0,
      maxAge: 0.28,
      update: (_dt, t) => {
        mat.opacity = (1 - t) * 0.55;
      },
    });
  }

  public spawnGroundDrills(center: THREE.Vector3, color: number, count = 6) {
    const group = new THREE.Group();
    group.position.copy(center);
    const drills: THREE.Mesh[] = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const dist = i === 0 ? 0 : 2.5 + Math.random() * 2.2;
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.65, 4.2, 8),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.9,
          transparent: true,
          opacity: 0.95,
        })
      );
      cone.position.set(Math.cos(angle) * dist, -2.0, Math.sin(angle) * dist);
      cone.rotation.z = (Math.random() - 0.5) * 0.35;
      group.add(cone);
      drills.push(cone);
    }
    this.scene.add(group);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.95,
      update: (dt, t) => {
        drills.forEach((d) => {
          d.rotation.y += dt * 16;
          if (t < 0.25) {
            d.position.y = -2.0 + (t / 0.25) * 3.9;
          } else if (t > 0.7) {
            const fade = (t - 0.7) / 0.3;
            d.position.y = 1.9 - fade * 3.5;
            (d.material as THREE.MeshStandardMaterial).opacity = 1 - fade;
          }
        });
      },
    });
  }

  public spawnGigaDrill(startPos: THREE.Vector3, targetPos: THREE.Vector3) {
    const group = new THREE.Group();
    group.position.copy(startPos);
    const drill = new THREE.Mesh(
      new THREE.ConeGeometry(3.8, 12.0, 12),
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
      })
    );
    const wire = new THREE.Mesh(
      new THREE.ConeGeometry(4.1, 12.4, 12, 6, true),
      new THREE.MeshBasicMaterial({
        color: 0x6ee7b7,
        wireframe: true,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
      })
    );
    // Point cone tip forward (+Z)
    drill.rotation.x = Math.PI / 2;
    wire.rotation.x = Math.PI / 2;
    group.add(drill, wire);
    group.lookAt(targetPos);
    this.scene.add(group);

    const origin = startPos.clone();
    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 1.65,
      update: (dt, t) => {
        drill.rotation.y += dt * 20;
        wire.rotation.y -= dt * 14;
        if (t < 0.45) {
          const s = 0.2 + (t / 0.45) * 1.1;
          group.scale.setScalar(s);
        } else {
          const dive = Math.min(1, (t - 0.45) / 0.4);
          group.position.lerpVectors(origin, targetPos, dive);
          if (t > 0.85) {
            const fade = (t - 0.85) / 0.15;
            (drill.material as THREE.MeshBasicMaterial).opacity = (1 - fade) * 0.92;
            (wire.material as THREE.MeshBasicMaterial).opacity = (1 - fade) * 0.85;
          }
        }
      },
    });
  }

  public spawnUnlimitedVoid(center: THREE.Vector3, duration = 4.2) {
    if (this.domainDome) {
      this.scene.remove(this.domainDome);
    }
    const geo = new THREE.SphereGeometry(42, 32, 24);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x1e1b4b,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.88,
    });
    const dome = new THREE.Mesh(geo, mat);
    dome.position.copy(center);

    // Cosmic glowing rings inside the domain
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(20, 0.35, 12, 64),
      new THREE.MeshBasicMaterial({ color: 0x818cf8, blending: THREE.AdditiveBlending })
    );
    ring1.rotation.x = Math.PI / 2.6;
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(26, 0.25, 12, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, blending: THREE.AdditiveBlending })
    );
    ring2.rotation.y = Math.PI / 3;
    dome.add(ring1, ring2);

    this.scene.add(dome);
    this.domainDome = dome;
    this.domainTimer = duration;
  }

  public spawnCataclysmPillars(center: THREE.Vector3) {
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const dist = 4 + (i % 2) * 5;
      const pos = new THREE.Vector3(
        center.x + Math.cos(angle) * dist,
        0,
        center.z + Math.sin(angle) * dist
      );
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x38bdf8 : 0xe0f2fe,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.4, 24, 14), mat);
      pillar.position.set(pos.x, 12, pos.z);
      this.scene.add(pillar);

      this.items.push({
        mesh: pillar,
        age: 0,
        maxAge: 1.5,
        update: (dt, t) => {
          pillar.rotation.y += dt * 4;
          const s = t < 0.2 ? t / 0.2 : 1 + t * 0.4;
          pillar.scale.set(s, 1, s);
          mat.opacity = (1 - t) * 0.85;
        },
      });
    }
    this.spawnQuakeCrack(center.clone().add(new THREE.Vector3(0, 4, 0)), 8.5);
    this.spawnShockwave(center, 0xbae6fd, 22, 1.1);
  }

  public spawnHollowPurpleExplosion(pos: THREE.Vector3) {
    const group = new THREE.Group();
    group.position.copy(pos);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 24, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      })
    );
    const outer = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 24, 24),
      new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const wire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(3.8, 2),
      new THREE.MeshBasicMaterial({
        color: 0xd8b4fe,
        wireframe: true,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
      })
    );
    group.add(core, outer, wire);
    this.scene.add(group);

    this.spawnShockwave(pos, 0xa855f7, 26, 0.95);
    this.spawnShockwave(pos, 0x38bdf8, 18, 0.7);
    this.spawnShockwave(pos, 0xf43f5e, 14, 0.55);
    this.spawnHitSparks(pos, 0xa855f7, 36);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.95,
      update: (dt, t) => {
        const s = 0.6 + Math.sin(t * Math.PI * 0.7) * 4.4;
        group.scale.setScalar(s);
        wire.rotation.y += dt * 7;
        wire.rotation.x += dt * 4;
        const fade = Math.max(0, 1 - t * 1.05);
        (core.material as THREE.MeshBasicMaterial).opacity = fade;
        (outer.material as THREE.MeshBasicMaterial).opacity = fade * 0.85;
        (wire.material as THREE.MeshBasicMaterial).opacity = fade * 0.7;
      },
    });
  }

  public spawnProjectile(opts: {
    ownerId: number;
    position: THREE.Vector3;
    velocity: THREE.Vector3;
    radius: number;
    damage: number;
    knockback: number;
    pullStrength?: number;
    maxAge: number;
    color: number;
    piercing?: boolean;
    kind: Projectile['kind'];
    tag?: Projectile['tag'];
    controlTime?: number;
  }) {
    let mesh: THREE.Object3D;
    if (opts.kind === 'laser') {
      const g = new THREE.Group();
      // Núcleo branco fino e longo
      const coreGeo = new THREE.CylinderGeometry(opts.radius * 0.45, opts.radius * 0.45, opts.radius * 12, 12);
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.rotation.x = Math.PI / 2;

      // Feixe de energia roxo/halo externo fino
      const outerGeo = new THREE.CylinderGeometry(opts.radius, opts.radius, opts.radius * 12.5, 14);
      const outerMat = new THREE.MeshBasicMaterial({
        color: opts.color,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
      });
      const outer = new THREE.Mesh(outerGeo, outerMat);
      outer.rotation.x = Math.PI / 2;

      // Anel de pulso frontal
      const tipRing = new THREE.Mesh(
        new THREE.TorusGeometry(opts.radius * 1.5, opts.radius * 0.25, 8, 16),
        new THREE.MeshBasicMaterial({ color: opts.color, blending: THREE.AdditiveBlending })
      );
      tipRing.position.z = opts.radius * 5.8;

      g.add(core, outer, tipRing);
      g.lookAt(opts.position.clone().add(opts.velocity));
      mesh = g;
    } else if (opts.kind === 'drill') {
      const g = new THREE.Group();
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(opts.radius * 0.7, opts.radius * 2.4, 8),
        new THREE.MeshBasicMaterial({ color: opts.color })
      );
      cone.rotation.x = Math.PI / 2;
      g.add(cone);
      g.lookAt(opts.position.clone().add(opts.velocity));
      mesh = g;
    } else if (opts.kind === 'slash') {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(opts.radius * 1.1, 0.18, 6, 18, Math.PI * 0.9),
        new THREE.MeshBasicMaterial({
          color: opts.color,
          blending: THREE.AdditiveBlending,
        })
      );
      arc.lookAt(opts.position.clone().add(opts.velocity));
      mesh = arc;
    } else if (opts.kind === 'beam') {
      const g = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(opts.radius, 18, 18),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      const outer = new THREE.Mesh(
        new THREE.SphereGeometry(opts.radius * 1.35, 18, 18),
        new THREE.MeshBasicMaterial({
          color: opts.color,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
        })
      );
      g.add(core, outer);
      mesh = g;
    } else {
      const g = new THREE.Group();
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(opts.radius * 0.75, 16, 16),
        new THREE.MeshBasicMaterial({ color: opts.color })
      );
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(opts.radius * 1.15, 16, 16),
        new THREE.MeshBasicMaterial({
          color: opts.color,
          transparent: true,
          opacity: 0.4,
          blending: THREE.AdditiveBlending,
        })
      );
      g.add(sphere, halo);
      mesh = g;
    }

    mesh.position.copy(opts.position);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      ownerId: opts.ownerId,
      position: opts.position.clone(),
      velocity: opts.velocity.clone(),
      radius: opts.radius,
      damage: opts.damage,
      knockback: opts.knockback,
      pullStrength: opts.pullStrength ?? 0,
      age: 0,
      maxAge: opts.maxAge,
      color: opts.color,
      piercing: opts.piercing ?? false,
      hitOnce: false,
      kind: opts.kind,
      tag: opts.tag,
      controlTime: opts.controlTime,
      tickCooldown: 0,
    });
  }

  public removeProjectilesByTag(ownerId: number, tag: Projectile['tag']) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].ownerId === ownerId && this.projectiles[i].tag === tag) {
        this.removeProjectile(i);
      }
    }
  }

  public removeProjectile(index: number) {
    const p = this.projectiles[index];
    if (!p) return;
    this.scene.remove(p.mesh);
    this.projectiles.splice(index, 1);
  }

  public removeProjectileInstance(proj: Projectile) {
    const index = this.projectiles.indexOf(proj);
    if (index !== -1) {
      this.removeProjectile(index);
    }
  }

  public update(dt: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      item.age += dt;
      const t = Math.min(1, item.age / item.maxAge);
      item.update(dt, t);
      if (item.age >= item.maxAge) {
        this.scene.remove(item.mesh);
        this.items.splice(i, 1);
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      if (p.tickCooldown && p.tickCooldown > 0) {
        p.tickCooldown = Math.max(0, p.tickCooldown - dt);
      }

      // Gojo Blue: pulse animation when active
      if (p.tag === 'gojo_blue') {
        const pulse = 1.05 + Math.sin(p.age * 14) * 0.14;
        p.mesh.scale.setScalar(pulse);
      }
      p.position.addScaledVector(p.velocity, dt);

      p.mesh.position.copy(p.position);
      if (p.kind === 'drill') {
        p.mesh.rotation.z += dt * 18;
      } else if (p.kind !== 'laser') {
        p.mesh.rotation.y += dt * 6;
      }
      if (p.age >= p.maxAge) {
        this.removeProjectile(i);
      }
    }

    if (this.domainDome) {
      this.domainTimer -= dt;
      this.domainDome.rotation.y += dt * 0.45;
      if (this.domainTimer <= 0) {
        this.scene.remove(this.domainDome);
        this.domainDome = null;
      }
    }
  }
}

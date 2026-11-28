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
  kind: 'orb' | 'beam' | 'drill' | 'slash' | 'quake' | 'wave';
  tag?: 'gojo_blue' | 'gojo_red';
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
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.order = 'YXZ';
    group.rotation.y = yaw;
    group.rotation.x = Math.PI / 2 + (Math.random() - 0.5) * 0.45;
    group.scale.setScalar(scale * 0.6);

    const outerMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.95, 24, 1, -Math.PI * 0.48, Math.PI * 0.96), outerMat);
    const core = new THREE.Mesh(new THREE.RingGeometry(1.38, 1.65, 24, 1, -Math.PI * 0.42, Math.PI * 0.84), coreMat);
    group.add(outer, core);
    this.scene.add(group);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.28,
      update: (dt, t) => {
        group.scale.setScalar(scale * (0.6 + t * 0.95));
        group.rotation.z += dt * 7.5;
        outerMat.opacity = (1 - t) * 0.92;
        coreMat.opacity = (1 - t) * 0.95;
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

  public spawnEarthquakeRocks(center: THREE.Vector3) {
    const group = new THREE.Group();
    group.position.copy(center);

    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.9,
      metalness: 0.1,
    });
    const fissureMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });

    // Center fissure crack
    const fissure = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 16), fissureMat);
    fissure.rotation.x = -Math.PI / 2;
    fissure.position.y = 0.08;
    group.add(fissure);

    const rocks: { mesh: THREE.Mesh; side: number; targetY: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const zOff = (Math.floor(i / 2) - 2) * 2.8;
      const size = 1.0 + Math.random() * 1.1;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), rockMat);
      rock.position.set(side * (1.2 + Math.random() * 1.0), -1.8, zOff);
      rock.rotation.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
      group.add(rock);
      rocks.push({ mesh: rock, side, targetY: 1.4 + Math.random() * 1.8 });
    }

    this.scene.add(group);
    this.spawnShockwave(center, 0x7dd3fc, 15, 0.7);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 1.15,
      update: (dt, t) => {
        if (t < 0.35) {
          const rise = t / 0.35;
          rocks.forEach((r) => {
            r.mesh.position.y = THREE.MathUtils.lerp(-1.8, r.targetY, rise);
            r.mesh.position.x += r.side * dt * 4.5;
            r.mesh.rotation.z -= r.side * dt * 2.5;
          });
        } else {
          const fade = Math.max(0, 1 - (t - 0.35) / 0.65);
          rocks.forEach((r) => {
            r.mesh.position.y -= dt * 3.5;
            r.mesh.scale.setScalar(Math.max(0.01, fade));
          });
          fissureMat.opacity = fade * 0.9;
        }
      },
    });
  }

  public spawnTwinTsunamis(center: THREE.Vector3, arenaRadius = 32) {
    const waveMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.85,
      roughness: 0.25,
      metalness: 0.1,
    });
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });

    const makeWave = (side: -1 | 1) => {
      const g = new THREE.Group();
      const wall = new THREE.Mesh(new THREE.BoxGeometry(26, 9.5, 4.2), waveMat.clone());
      wall.position.y = 4.75;
      const crest = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 26, 12), foamMat.clone());
      crest.rotation.z = Math.PI / 2;
      crest.position.set(0, 9.2, side * -1.4);
      g.add(wall, crest);

      // Start from opposite sides of the arena
      g.position.set(center.x, 0, center.z + side * (arenaRadius * 0.85));
      this.scene.add(g);
      return { group: g, wall, crest, startZ: g.position.z };
    };

    const waveA = makeWave(-1);
    const waveB = makeWave(1);
    let crashed = false;

    this.items.push({
      mesh: waveA.group,
      age: 0,
      maxAge: 2.1,
      update: (_dt, t) => {
        if (t < 0.55) {
          // Both tsunamis rush inward toward center
          const rush = t / 0.55;
          const ease = rush * rush;
          waveA.group.position.z = THREE.MathUtils.lerp(waveA.startZ, center.z - 1.5, ease);
          waveB.group.position.z = THREE.MathUtils.lerp(waveB.startZ, center.z + 1.5, ease);
          const hScale = 0.8 + rush * 0.45;
          waveA.group.scale.y = hScale;
          waveB.group.scale.y = hScale;
        } else {
          if (!crashed) {
            crashed = true;
            this.spawnQuakeCrack(center.clone().add(new THREE.Vector3(0, 4.5, 0)), 9.0);
            this.spawnShockwave(center, 0x38bdf8, 24, 1.0);
            this.spawnShockwave(center, 0xe0f2fe, 16, 0.75);
            this.spawnHitSparks(center.clone().add(new THREE.Vector3(0, 4, 0)), 0xbae6fd, 32);
          }
          const fade = Math.max(0, 1 - (t - 0.55) / 0.45);
          (waveA.wall.material as THREE.MeshStandardMaterial).opacity = fade * 0.85;
          (waveB.wall.material as THREE.MeshStandardMaterial).opacity = fade * 0.85;
          (waveA.crest.material as THREE.MeshBasicMaterial).opacity = fade * 0.9;
          (waveB.crest.material as THREE.MeshBasicMaterial).opacity = fade * 0.9;
          waveA.group.scale.y = 1.25 + (1 - fade) * 0.6;
          waveB.group.scale.y = 1.25 + (1 - fade) * 0.6;
        }
      },
    });

    // Ensure waveB is also cleaned up when item expires
    this.items.push({
      mesh: waveB.group,
      age: 0,
      maxAge: 2.1,
      update: () => {},
    });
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

  public spawnConquerorHaki(center: THREE.Vector3, radius = 15) {
    const group = new THREE.Group();
    group.position.copy(center);

    // Expanding crimson/black Conqueror's Haki dome
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0xdc2626,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.5, 20, 14), domeMat);
    dome.position.y = 1.5;
    group.add(dome);

    // Dark inner pressure sphere
    const darkMat = new THREE.MeshBasicMaterial({
      color: 0x1a0408,
      wireframe: true,
      transparent: true,
      opacity: 0.75,
    });
    const darkWire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.8, 2), darkMat);
    darkWire.position.y = 1.5;
    group.add(darkWire);

    // 14 radial black-and-red Haki lightning bolts!
    const bolts: THREE.Mesh[] = [];
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      const boltMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xef4444 : 0x090408,
        transparent: true,
        opacity: 0.95,
      });
      const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 3.8), boltMat);
      bolt.position.set(Math.cos(angle) * 2.2, 1.4 + (i % 3) * 0.9, Math.sin(angle) * 2.2);
      bolt.rotation.y = -angle + Math.PI / 2;
      bolt.rotation.z = (Math.random() - 0.5) * 0.7;
      group.add(bolt);
      bolts.push(bolt);
    }

    this.scene.add(group);
    this.spawnShockwave(center, 0xef4444, radius, 0.65);
    this.spawnShockwave(center, 0xf59e0b, radius * 0.75, 0.5);
    this.spawnHitSparks(center.clone().add(new THREE.Vector3(0, 2, 0)), 0xef4444, 28);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.75,
      update: (dt, t) => {
        const s = 1 + t * (radius * 0.52);
        dome.scale.setScalar(s);
        darkWire.scale.setScalar(s * 0.9);
        darkWire.rotation.y += dt * 5;
        domeMat.opacity = (1 - t) * 0.45;
        darkMat.opacity = (1 - t) * 0.75;
        bolts.forEach((b, idx) => {
          const angle = (idx / 14) * Math.PI * 2;
          b.position.x += Math.cos(angle) * dt * 22;
          b.position.z += Math.sin(angle) * dt * 22;
          b.scale.z = 1 + t * 1.4;
          (b.material as THREE.MeshBasicMaterial).opacity = 1 - t;
        });
      },
    });
  }

  public spawnStunHalo(targetPos: THREE.Vector3, duration = 1.3) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.09, 8, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(targetPos.x, targetPos.y + 3.4, targetPos.z);
    this.scene.add(ring);

    this.items.push({
      mesh: ring,
      age: 0,
      maxAge: duration,
      update: (dt, t) => {
        ring.rotation.z += dt * 9;
        (ring.material as THREE.MeshBasicMaterial).opacity = t > 0.75 ? (1 - t) * 4 : 0.95;
      },
    });
  }

  public spawnBlackFlashRays(pos: THREE.Vector3) {
    const group = new THREE.Group();
    group.position.copy(pos);
    const rays: THREE.Mesh[] = [];
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xef4444 : 0x05050a,
        transparent: true,
        opacity: 0.95,
      });
      const ray = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 5.2), mat);
      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.3) * 2,
        (Math.random() - 0.5) * 2
      ).normalize();
      ray.lookAt(dir);
      ray.position.copy(dir.multiplyScalar(1.6));
      group.add(ray);
      rays.push(ray);
    }
    this.scene.add(group);
    this.spawnShockwave(pos, 0xef4444, 10, 0.42);
    this.spawnHitSparks(pos, 0xef4444, 28);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: 0.45,
      update: (dt, t) => {
        rays.forEach((r) => {
          r.scale.z = 1 + t * 1.5;
          r.rotation.z += dt * 10;
          (r.material as THREE.MeshBasicMaterial).opacity = 1 - t;
        });
      },
    });
  }

  public spawnPurpleErasureTrail(start: THREE.Vector3, dir: THREE.Vector3, length = 55, duration = 0.85) {
    const group = new THREE.Group();
    const mid = start.clone().addScaledVector(dir, length * 0.5);
    group.position.copy(mid);
    group.lookAt(start.clone().addScaledVector(dir, length));

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
    });
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, length, 12), coreMat);
    core.rotation.x = Math.PI / 2;
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, length, 14), outerMat);
    outer.rotation.x = Math.PI / 2;
    group.add(core, outer);
    this.scene.add(group);

    this.items.push({
      mesh: group,
      age: 0,
      maxAge: duration,
      update: (_dt, t) => {
        const s = 1 + t * 0.6;
        outer.scale.set(s, 1, s);
        coreMat.opacity = Math.max(0, 1 - t * 1.15);
        outerMat.opacity = Math.max(0, (1 - t) * 0.72);
      },
    });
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
    if (opts.kind === 'wave') {
      // Real 3D mini-tsunami wall with glowing foam crest!
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(opts.radius * 2.4, opts.radius * 2.1, opts.radius * 0.9),
        new THREE.MeshStandardMaterial({
          color: 0x0284c7,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.55,
          transparent: true,
          opacity: 0.88,
          roughness: 0.2,
        })
      );
      body.position.y = opts.radius * 0.8;
      const crest = new THREE.Mesh(
        new THREE.CylinderGeometry(opts.radius * 0.42, opts.radius * 0.42, opts.radius * 2.5, 10),
        new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
        })
      );
      crest.rotation.z = Math.PI / 2;
      crest.position.set(0, opts.radius * 1.85, opts.radius * 0.32);
      g.add(body, crest);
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
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(opts.radius * 0.48, 16, 16),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(opts.radius * 0.85, 16, 16),
        new THREE.MeshBasicMaterial({
          color: opts.color,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
        })
      );
      const halo = new THREE.Mesh(
        new THREE.IcosahedronGeometry(opts.radius * 1.2, 1),
        new THREE.MeshBasicMaterial({
          color: opts.color,
          wireframe: true,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
        })
      );
      g.add(core, sphere, halo);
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

      // Gojo Blue: locks stationary in mid-air after controlTime (1.5s) for 4s!
      if (p.tag === 'gojo_blue' && p.controlTime !== undefined && p.age >= p.controlTime) {
        p.velocity.set(0, 0, 0);
        const pulse = 1.05 + Math.sin(p.age * 14) * 0.14;
        p.mesh.scale.setScalar(pulse);
      } else {
        p.position.addScaledVector(p.velocity, dt);
      }

      p.mesh.position.copy(p.position);
      if (p.kind === 'drill') {
        p.mesh.rotation.z += dt * 18;
      } else if (p.kind !== 'wave') {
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

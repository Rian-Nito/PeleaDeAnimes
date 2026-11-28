import * as THREE from 'three';
import { MatchConfig } from './types';
import { FIGHTER_CONFIGS } from './fighters/configs';
import { buildArena } from './arena';
import { Fighter, CombatCallbacks, ComboRoute } from './fighter';
import { FighterAI } from './ai';
import { VfxManager } from './vfx';
import { sound } from './audio';

export class BattleGame {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private vfx: VfxManager;

  private p1: Fighter | null = null;
  private p2: Fighter | null = null;
  private ai: FighterAI | null = null;

  private keys = new Set<string>();
  private lockedOn = true;
  private camYaw = 0;

  private running = false;
  private matchEnded = false;
  private matchTime = 99;
  private hitstopTimer = 0;
  private shakeIntensity = 0;

  private cinematicTimer = 0;
  private cinematicFocus: Fighter | null = null;

  private comboCount = 0;
  private comboDamage = 0;
  private comboTimer = 0;

  private p1HpTrail = 100;
  private p2HpTrail = 100;
  private toastTimer = 0;

  private lastTime = performance.now();
  private rafId = 0;

  private onMatchEndCallback: (winnerName: string, subtitle: string) => void;
  private onBackToMenuCallback: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    onMatchEnd: (winnerName: string, subtitle: string) => void,
    onBackToMenu: () => void
  ) {
    this.canvas = canvas;
    this.onMatchEndCallback = onMatchEnd;
    this.onBackToMenuCallback = onBackToMenu;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 260);
    this.camera.position.set(0, 12, 24);

    buildArena(this.scene);
    this.vfx = new VfxManager(this.scene);

    this.bindEvents();
    this.loop();
  }

  private bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      this.keys.add(code);
      if (!this.running || this.matchEnded || !this.p1 || !this.p2) return;

      if (code === 'Tab') {
        e.preventDefault();
        this.lockedOn = !this.lockedOn;
        const el = document.getElementById('lockon-indicator');
        if (el) el.textContent = `LOCK-ON: ${this.lockedOn ? 'ON' : 'OFF'}`;
      } else if (code === 'Escape') {
        this.stopMatch();
        this.onBackToMenuCallback();
      } else if (code === 'Space') {
        e.preventDefault();
        this.p1.jump();
      } else if (code === 'ShiftLeft' || code === 'KeyQ') {
        const lateral =
          (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
          (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
        const forwardHeld = this.keys.has('KeyW') || this.keys.has('ArrowUp');
        this.p1.dash(this.getMoveVector(), this.p2, this.vfx, this.callbacks(), forwardHeld ? 0 : lateral);
      } else if (code === 'KeyJ') {
        this.p1.attackM1(this.p2, this.vfx, this.callbacks(), this.getComboRoute());
      } else if (code === 'KeyF') {
        this.p1.setBlocking(true);
      } else if (code === 'Digit1') {
        this.p1.useSkill(0, this.p2, this.vfx, this.callbacks());
      } else if (code === 'Digit2') {
        this.p1.useSkill(1, this.p2, this.vfx, this.callbacks());
      } else if (code === 'Digit3') {
        this.p1.useSkill(2, this.p2, this.vfx, this.callbacks());
      } else if (code === 'Digit4') {
        this.p1.useSkill(3, this.p2, this.vfx, this.callbacks());
      } else if (code === 'KeyG') {
        this.p1.activateAwakening(this.vfx, this.callbacks());
      } else if (code === 'KeyR') {
        this.p1.activateUltimate(this.p2, this.vfx, this.callbacks());
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyF' && this.p1) {
        this.p1.setBlocking(false);
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.running || this.matchEnded || !this.p1 || !this.p2) return;
      if (e.button === 0) {
        this.p1.attackM1(this.p2, this.vfx, this.callbacks(), this.getComboRoute());
      } else if (e.button === 2) {
        this.p1.setBlocking(true);
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 2 && this.p1) {
        this.p1.setBlocking(false);
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private callbacks(): CombatCallbacks {
    return {
      onHit: (attacker, defender, damage, _isHeavy, blocked, parried) => {
        if (attacker === this.p1 && !parried && damage > 0) {
          this.comboCount++;
          this.comboDamage += damage;
          this.comboTimer = 2.6;
        }
        if (defender.hp <= 0 && !this.matchEnded) {
          this.finishMatch(attacker, defender, blocked ? 'Nocaute na defesa!' : 'Nocaute Devastador!');
        }
      },
      onCinematic: (fighter, mode) => {
        this.triggerCinematic(fighter, mode);
      },
      onShake: (amount) => {
        this.shakeIntensity = Math.max(this.shakeIntensity, amount);
      },
      onHitstop: (duration) => {
        this.hitstopTimer = Math.max(this.hitstopTimer, duration);
      },
      onToast: (text, color = '#38bdf8') => {
        this.showToast(text, color);
      },
    };
  }

  private triggerCinematic(fighter: Fighter, mode: 'awakening' | 'ultimate') {
    this.cinematicTimer = mode === 'ultimate' ? 1.55 : 1.15;
    this.cinematicFocus = fighter;

    const banner = document.getElementById('cinematic-banner');
    const stripe = document.getElementById('cine-stripe');
    const tag = document.getElementById('cine-tag');
    const title = document.getElementById('cine-title');
    const quote = document.getElementById('cine-quote');

    if (banner && stripe && tag && title && quote) {
      banner.classList.remove('hidden');
      stripe.style.borderColor = fighter.config.primaryColor;
      stripe.style.boxShadow = `0 0 40px ${fighter.config.primaryColor}88`;
      tag.style.color = fighter.config.primaryColor;
      tag.textContent = mode === 'ultimate' ? `ULTIMATE • ${fighter.config.name}` : `AWAKENING • ${fighter.config.name}`;
      title.textContent = mode === 'ultimate' ? fighter.config.ultimate.name : fighter.config.awakening.name;
      quote.textContent = mode === 'ultimate' ? fighter.config.ultimate.quote : fighter.config.awakening.quote;
    }
  }

  private showToast(text: string, color: string) {
    const el = document.getElementById('status-toast');
    if (!el) return;
    el.textContent = text;
    el.style.color = color;
    el.classList.remove('hidden');
    this.toastTimer = 1.1;
  }

  public startMatch(config: MatchConfig) {
    this.clearFighters();
    this.vfx.clear();

    const c1 = FIGHTER_CONFIGS[config.p1];
    const c2 = FIGHTER_CONFIGS[config.p2];

    this.p1 = new Fighter(0, c1, this.scene, new THREE.Vector3(-8, 0, 8));
    this.p2 = new Fighter(1, c2, this.scene, new THREE.Vector3(8, 0, -8));
    this.p1.faceTarget(this.p2);
    this.p2.faceTarget(this.p1);

    this.ai = new FighterAI(config.difficulty);
    this.matchTime = 99;
    this.matchEnded = false;
    this.running = true;
    this.lockedOn = true;
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;
    this.p1HpTrail = 100;
    this.p2HpTrail = 100;
    this.cinematicTimer = 0;

    // Populate HUD labels
    this.setupHudStatic(c1, c2);
    const lockEl = document.getElementById('lockon-indicator');
    if (lockEl) lockEl.textContent = 'LOCK-ON: ON';
    document.getElementById('cinematic-banner')?.classList.add('hidden');
    document.getElementById('combo-display')?.classList.add('hidden');
  }

  public stopMatch() {
    this.running = false;
    document.getElementById('cinematic-banner')?.classList.add('hidden');
  }

  private clearFighters() {
    if (this.p1) {
      this.scene.remove(this.p1.rig.root);
      this.p1 = null;
    }
    if (this.p2) {
      this.scene.remove(this.p2.rig.root);
      this.p2 = null;
    }
  }

  private setupHudStatic(c1: (typeof FIGHTER_CONFIGS)['gojo'], c2: (typeof FIGHTER_CONFIGS)['gojo']) {
    const setText = (id: string, txt: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };
    setText('p1-name', c1.name);
    setText('p1-title', c1.title);
    setText('p2-name', c2.name);
    setText('p2-title', c2.title);

    const p1Port = document.getElementById('p1-portrait');
    if (p1Port) {
      p1Port.style.background = `linear-gradient(135deg, ${c1.primaryColor}, ${c1.secondaryColor})`;
      p1Port.textContent = c1.name.slice(0, 2);
    }
    const p2Port = document.getElementById('p2-portrait');
    if (p2Port) {
      p2Port.style.background = `linear-gradient(135deg, ${c2.primaryColor}, ${c2.secondaryColor})`;
      p2Port.textContent = c2.name.slice(0, 2);
    }

    c1.skills.forEach((s, i) => {
      setText(`skill-name-${i}`, s.name);
    });
    setText('ult-slot-name', c1.ultimate.shortName);
  }

  private getComboRoute(): ComboRoute {
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) return 'up';
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) return 'down';
    return 'neutral';
  }

  private getMoveVector(): THREE.Vector3 {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

    const dir = new THREE.Vector3();
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dir.add(forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dir.sub(forward);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dir.add(right);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dir.sub(right);
    return dir;
  }

  private finishMatch(winner: Fighter, _loser: Fighter, subtitle: string) {
    this.matchEnded = true;
    sound.ko();
    this.hitstopTimer = 0.25;
    this.shakeIntensity = 1.0;
    const label = winner === this.p1 ? `${winner.config.name} (VOCÊ) VENCE!` : `${winner.config.name} (IA) VENCE!`;
    setTimeout(() => {
      this.onMatchEndCallback(label, subtitle);
    }, 900);
  }

  private resolveProjectiles(dt: number) {
    if (!this.p1 || !this.p2) return;
    const cb = this.callbacks();

    for (let i = this.vfx.projectiles.length - 1; i >= 0; i--) {
      const p = this.vfx.projectiles[i];
      if (!p) continue;
      const attacker = p.ownerId === 0 ? this.p1 : this.p2;
      const target = p.ownerId === 0 ? this.p2 : this.p1;

      // === GOJO BLUE: Mid-air remote control for first 1.5s, then locks stationary for 4s! ===
      if (p.tag === 'gojo_blue') {
        if (p.controlTime !== undefined && p.age < p.controlTime) {
          const steerSpeed = 19;
          if (p.ownerId === 0) {
            const steer = this.getMoveVector();
            if (steer.lengthSq() > 0.01) {
              steer.normalize().multiplyScalar(steerSpeed);
              p.velocity.lerp(steer, Math.min(1, dt * 8));
            } else {
              // Gentle homing toward target if player isn't steering manually
              const toT = target.position.clone().add(new THREE.Vector3(0, 2.2, 0)).sub(p.position);
              if (toT.length() > 1.5) {
                toT.normalize().multiplyScalar(14);
                p.velocity.lerp(toT, Math.min(1, dt * 4));
              }
            }
          } else {
            // AI smoothly steers Blue toward P1
            const toT = target.position.clone().add(new THREE.Vector3(0, 2.2, 0)).sub(p.position);
            if (toT.length() > 1.5) {
              toT.normalize().multiplyScalar(15);
              p.velocity.lerp(toT, Math.min(1, dt * 5));
            }
          }
          // Keep Blue hovering nicely in mid-air
          p.position.y = THREE.MathUtils.lerp(p.position.y, Math.max(2.3, target.position.y + 1.8), Math.min(1, dt * 5));
        }

        // Gravitational pull + periodic tick damage without destroying Blue!
        const targetCenter = target.position.clone().add(new THREE.Vector3(0, 1.5, 0));
        const dist = p.position.distanceTo(targetCenter);
        if (dist < p.radius + 8.5 && dist > 1.3) {
          const pullDir = p.position.clone().sub(targetCenter).normalize();
          target.position.addScaledVector(pullDir, p.pullStrength * dt);
        }
        if (dist <= p.radius + 1.35 && (!p.tickCooldown || p.tickCooldown <= 0)) {
          p.tickCooldown = 0.55;
          const pullImpulse = p.position.clone().sub(targetCenter).normalize().multiplyScalar(4);
          target.receiveHit(attacker, p.damage, pullImpulse, false, this.vfx, cb);
          this.vfx.spawnShockwave(p.position, 0x38bdf8, 4.2, 0.25);
        }
        continue;
      }

      // === GOJO RED + BLUE FUSION -> UNLIMITED HOLLOW PURPLE NUKE! ===
      if (p.tag === 'gojo_red') {
        const blueIdx = this.vfx.projectiles.findIndex(
          (other) => other.ownerId === p.ownerId && other.tag === 'gojo_blue'
        );
        if (blueIdx !== -1) {
          const blueOrb = this.vfx.projectiles[blueIdx];
          if (p.position.distanceTo(blueOrb.position) <= 3.8) {
            const fusionPos = blueOrb.position.clone().lerp(p.position, 0.5);
            // Remove higher index first so array indices stay valid
            if (blueIdx > i) {
              this.vfx.removeProjectile(blueIdx);
              this.vfx.removeProjectile(i);
            } else {
              this.vfx.removeProjectile(i);
              this.vfx.removeProjectile(blueIdx);
              i--;
            }

            // Detonate Unlimited Hollow Purple!
            this.vfx.spawnHollowPurpleExplosion(fusionPos);
            sound.ultimate();
            sound.quake();
            cb.onShake(1.3);
            cb.onHitstop(0.12);
            cb.onToast('VAZIO ROXO ILIMITADO! (FUSÃO)', '#a855f7');

            const targetCenter = target.position.clone().add(new THREE.Vector3(0, 1.5, 0));
            const blastDist = fusionPos.distanceTo(targetCenter);
            if (blastDist <= 14.5) {
              const dmg = Math.round(215 * attacker.damageMult);
              const blastDir = targetCenter.clone().sub(fusionPos).normalize();
              blastDir.y = 0.55;
              target.receiveHit(attacker, dmg, blastDir.multiplyScalar(34), true, this.vfx, cb);
            }
            continue;
          }
        }
      }

      const targetCenter = target.position.clone().add(new THREE.Vector3(0, 1.5, 0));
      const dist = p.position.distanceTo(targetCenter);

      if (p.pullStrength > 0 && dist < p.radius + 7.5 && dist > 1.2) {
        const pullDir = p.position.clone().sub(targetCenter).normalize();
        target.position.addScaledVector(pullDir, p.pullStrength * dt);
      }

      if (dist <= p.radius + 1.15 && (!p.hitOnce || !p.piercing)) {
        const pushDir = p.velocity.clone().normalize();
        pushDir.y = 0.28;
        target.receiveHit(attacker, p.damage, pushDir.multiplyScalar(p.knockback), p.damage >= 90, this.vfx, cb);
        this.vfx.spawnShockwave(p.position, p.color, p.radius * 3.2, 0.35);

        if (p.piercing) {
          p.hitOnce = true;
        } else {
          this.vfx.removeProjectile(i);
        }
      }
    }
  }

  private updateCamera(dt: number) {
    if (!this.running || !this.p1 || !this.p2) {
      // Orbit showcase camera on menu
      const t = performance.now() * 0.00025;
      this.camera.position.set(Math.cos(t) * 26, 13, Math.sin(t) * 26);
      this.camera.lookAt(0, 2, 0);
      return;
    }

    // Cinematic Storm 4 Zoom Camera during Awakening / Ultimate!
    if (this.cinematicTimer > 0 && this.cinematicFocus) {
      const f = this.cinematicFocus;
      const forward = new THREE.Vector3(Math.sin(f.yaw), 0, Math.cos(f.yaw));
      const side = new THREE.Vector3(forward.z, 0, -forward.x);
      const desiredPos = f.position
        .clone()
        .add(new THREE.Vector3(0, 2.8, 0))
        .addScaledVector(forward, 5.5)
        .addScaledVector(side, 2.2);
      this.camera.position.lerp(desiredPos, Math.min(1, dt * 10));
      this.camera.lookAt(f.position.x, f.position.y + 1.9, f.position.z);
      return;
    }

    // Storm 4 / Battlegrounds Over-the-shoulder Dynamic Lock-on Camera
    let desiredPos: THREE.Vector3;
    let lookTarget: THREE.Vector3;

    if (this.lockedOn) {
      const p1ToP2 = this.p2.position.clone().sub(this.p1.position);
      const dist = Math.max(4, p1ToP2.length());
      const dir = p1ToP2.clone().setY(0).normalize();
      if (dir.lengthSq() < 0.001) dir.set(0, 0, 1);

      const right = new THREE.Vector3(-dir.z, 0, dir.x);
      const camBack = 9.5 + Math.min(5.0, dist * 0.15);
      const avgY = (this.p1.position.y + this.p2.position.y) * 0.5;
      desiredPos = this.p1.position
        .clone()
        .addScaledVector(dir, -camBack)
        .addScaledVector(right, 2.4)
        .add(new THREE.Vector3(0, 5.0 + avgY * 0.45, 0));

      lookTarget = this.p1.position
        .clone()
        .lerp(this.p2.position, 0.62)
        .add(new THREE.Vector3(0, 1.9, 0));
    } else {
      const back = new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
      desiredPos = this.p1.position
        .clone()
        .addScaledVector(back, 11)
        .add(new THREE.Vector3(0, 6, 0));
      lookTarget = this.p1.position.clone().add(new THREE.Vector3(0, 2, 0));
    }

    this.camera.position.lerp(desiredPos, Math.min(1, dt * 8.5));

    // Apply camera shake
    if (this.shakeIntensity > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 3.5);
    }

    this.camera.lookAt(lookTarget);
  }

  private updateHud(dt: number) {
    if (!this.p1 || !this.p2) return;

    const p1Pct = (this.p1.hp / this.p1.maxHp) * 100;
    const p2Pct = (this.p2.hp / this.p2.maxHp) * 100;
    this.p1HpTrail = THREE.MathUtils.lerp(this.p1HpTrail, p1Pct, Math.min(1, dt * 4));
    this.p2HpTrail = THREE.MathUtils.lerp(this.p2HpTrail, p2Pct, Math.min(1, dt * 4));

    const setWidth = (id: string, pct: number) => {
      const el = document.getElementById(id);
      if (el) el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    };
    const setText = (id: string, txt: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    setWidth('p1-hp-fill', p1Pct);
    setWidth('p1-hp-trail', this.p1HpTrail);
    setText('p1-hp-text', `${Math.ceil(this.p1.hp)} / ${this.p1.maxHp}`);
    setWidth('p1-guard-fill', (this.p1.guard / this.p1.maxGuard) * 100);
    setWidth('p1-storm-fill', this.p1.awakened ? (this.p1.awakeningTimer / this.p1.config.awakening.duration) * 100 : this.p1.stormGauge);
    setText(
      'p1-storm-text',
      this.p1.awakened
        ? `AWAKENING ${this.p1.awakeningTimer.toFixed(1)}s`
        : this.p1.stormGauge >= 100
          ? 'PRONTO! [G] / [R]'
          : `STORM ${Math.floor(this.p1.stormGauge)}%`
    );

    setWidth('p2-hp-fill', p2Pct);
    setWidth('p2-hp-trail', this.p2HpTrail);
    setText('p2-hp-text', `${Math.ceil(this.p2.hp)} / ${this.p2.maxHp}`);
    setWidth('p2-guard-fill', (this.p2.guard / this.p2.maxGuard) * 100);
    setWidth('p2-storm-fill', this.p2.awakened ? (this.p2.awakeningTimer / this.p2.config.awakening.duration) * 100 : this.p2.stormGauge);
    setText(
      'p2-storm-text',
      this.p2.awakened ? `AWAKENING ${this.p2.awakeningTimer.toFixed(1)}s` : `STORM ${Math.floor(this.p2.stormGauge)}%`
    );

    document.getElementById('p1-awaken-badge')?.classList.toggle('hidden', !this.p1.awakened);
    document.getElementById('p2-awaken-badge')?.classList.toggle('hidden', !this.p2.awakened);

    setText('match-timer', String(Math.ceil(this.matchTime)));

    // Skill cooldowns
    for (let i = 0; i < 4; i++) {
      const cd = this.p1.skillCooldowns[i];
      const cdEl = document.getElementById(`skill-cd-${i}`);
      if (cdEl) {
        cdEl.textContent = cd > 0 ? cd.toFixed(1) : '';
        cdEl.style.opacity = cd > 0 ? '1' : '0';
      }
    }

    const awakenReady = !this.p1.awakened && this.p1.stormGauge >= 100;
    const ultReady = this.p1.awakened || this.p1.stormGauge >= 100;
    document.getElementById('slot-awaken')?.classList.toggle('ready', awakenReady);
    document.getElementById('slot-ult')?.classList.toggle('ready', ultReady);

    // Combo counter
    const comboEl = document.getElementById('combo-display');
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (comboEl && this.comboCount >= 2) {
        comboEl.classList.remove('hidden');
        setText('combo-num', String(this.comboCount));
        setText('combo-dmg', `${this.comboDamage} DMG`);
      }
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
        this.comboDamage = 0;
        comboEl?.classList.add('hidden');
      }
    }

    // Status toast
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        document.getElementById('status-toast')?.classList.add('hidden');
      }
    }
  }

  private loop = () => {
    this.rafId = requestAnimationFrame(this.loop);
    const now = performance.now();
    let dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.cinematicTimer > 0) {
      this.cinematicTimer -= dt;
      if (this.cinematicTimer <= 0) {
        document.getElementById('cinematic-banner')?.classList.add('hidden');
      }
      // Dramatic Storm 4 slow-motion during cut-in
      dt *= 0.25;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateCamera(dt);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.running && this.p1 && this.p2 && !this.matchEnded) {
      this.matchTime = Math.max(0, this.matchTime - dt);
      if (this.matchTime <= 0) {
        const winner = this.p1.hp >= this.p2.hp ? this.p1 : this.p2;
        const loser = winner === this.p1 ? this.p2 : this.p1;
        this.finishMatch(winner, loser, 'Tempo esgotado!');
      }

      const cb = this.callbacks();
      this.p1.move(this.getMoveVector(), dt, this.p2, this.lockedOn);
      this.ai?.update(dt, this.p2, this.p1, this.vfx, cb);

      this.p1.update(dt, this.vfx, cb);
      this.p2.update(dt, this.vfx, cb);
      this.resolveProjectiles(dt);
      this.updateHud(dt);
    }

    this.vfx.update(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  };

  public dispose() {
    cancelAnimationFrame(this.rafId);
  }
}

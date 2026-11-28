import * as THREE from 'three';
import { Difficulty } from './types';
import { Fighter, CombatCallbacks, ComboRoute } from './fighter';
import { VfxManager } from './vfx';

export class FighterAI {
  private difficulty: Difficulty;
  private decisionTimer = 0;
  private strafeDir = 1;
  private wantBlockTimer = 0;

  constructor(difficulty: Difficulty) {
    this.difficulty = difficulty;
  }

  public update(
    dt: number,
    self: Fighter,
    target: Fighter,
    vfx: VfxManager,
    cb: CombatCallbacks
  ) {
    if (this.difficulty === 'training') {
      // No modo treino o oponente é passivo, não revida nem se mexe
      self.setBlocking(false);
      return;
    }

    if (self.hp <= 0 || target.hp <= 0) return;

    const toTarget = new THREE.Vector3(
      target.position.x - self.position.x,
      0,
      target.position.z - self.position.z
    );
    const dist = toTarget.length();
    const dir = dist > 0.01 ? toTarget.clone().divideScalar(dist) : new THREE.Vector3(0, 0, 1);

    const reaction = this.difficulty === 'easy' ? 0.4 : this.difficulty === 'normal' ? 0.2 : 0.1;
    const aggression = this.difficulty === 'easy' ? 0.45 : this.difficulty === 'normal' ? 0.72 : 0.92;

    // Smart Z-Vanish out of player's combo on Normal/Hard
    if (
      (self.state === 'hitstun' || self.state === 'knockdown') &&
      self.vanishCooldown <= 0 &&
      self.stormGauge >= 22 &&
      Math.random() < (this.difficulty === 'hard' ? 0.06 : this.difficulty === 'normal' ? 0.025 : 0.005)
    ) {
      self.dash(dir, target, vfx, cb);
      return;
    }

    if (this.wantBlockTimer > 0) {
      this.wantBlockTimer -= dt;
      self.setBlocking(true);
      if (this.wantBlockTimer <= 0) self.setBlocking(false);
      return;
    }

    this.decisionTimer -= dt;
    if (this.decisionTimer <= 0) {
      this.decisionTimer = reaction + Math.random() * 0.16;
      if (Math.random() < 0.3) this.strafeDir *= -1;

      if (
        (target.state === 'attack' || target.state === 'skill') &&
        dist < 6.5 &&
        Math.random() < (this.difficulty === 'hard' ? 0.52 : this.difficulty === 'normal' ? 0.28 : 0.1)
      ) {
        this.wantBlockTimer = 0.35 + Math.random() * 0.25;
        self.setBlocking(true);
        return;
      }

      if (self.stormGauge >= 100 && !self.awakened && Math.random() < 0.6) {
        if (Math.random() < 0.55) {
          self.activateAwakening(vfx, cb);
          return;
        } else if (dist < 22) {
          self.activateUltimate(target, vfx, cb);
          return;
        }
      }
      if (self.awakened && self.awakeningTimer < 5 && dist < 20 && Math.random() < 0.45) {
        self.activateUltimate(target, vfx, cb);
        return;
      }

      if (Math.random() < aggression * 0.48) {
        const readySkills = [0, 1, 2, 3].filter(
          (i) => self.skillCooldowns[i] <= 0 && dist <= self.config.skills[i].range
        );
        if (readySkills.length > 0) {
          const pick = readySkills[Math.floor(Math.random() * readySkills.length)];
          self.useSkill(pick, target, vfx, cb);
          return;
        }
      }

      if ((dist > 10 || target.position.y > 2.5) && self.dashCooldown <= 0 && Math.random() < aggression * 0.55) {
        self.dash(dir, target, vfx, cb);
        return;
      }

      if (dist < Math.max(3.4, self.config.attackRange - 0.2) && Math.random() < aggression) {
        const routes: ComboRoute[] = ['neutral', 'up', 'down'];
        const chosenRoute = routes[Math.floor(Math.random() * routes.length)];
        self.attackM1(target, vfx, cb, chosenRoute);
        return;
      }
    }

    const moveVec = new THREE.Vector3();
    if (dist > 3.2) {
      moveVec.add(dir);
    } else if (dist < 2.1) {
      moveVec.addScaledVector(dir, -0.5);
    }
    const strafe = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(this.strafeDir * 0.55);
    moveVec.add(strafe);
    self.move(moveVec, dt, target, true);
  }
}

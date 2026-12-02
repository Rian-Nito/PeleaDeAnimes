import type { Fighter } from './fighter';
import type { SkillDef } from './types';
import type { Projectile } from './vfx';

interface SkillSituation {
  distance: number;
  height: number;
  incomingProjectile: boolean;
  advancing: boolean;
  pressure: boolean;
  punishable: boolean;
  airborne: boolean;
  guarding: boolean;
  combo: boolean;
}

export function hasIncomingProjectile(self: Fighter, projectiles: readonly Projectile[]): boolean {
  return projectiles.some((projectile) => {
    if (projectile.ownerId === self.slotIndex) return false;
    const { velocity, position } = projectile;
    const dx = self.position.x - position.x;
    const dy = self.position.y + 1.25 * self.combatScale - position.y;
    const dz = self.position.z - position.z;
    const speedSq = velocity.lengthSq();
    if (speedSq < 1) return false;
    const t = (dx * velocity.x + dy * velocity.y + dz * velocity.z) / speedSq;
    if (t < 0 || t > 0.55 || t > projectile.maxAge - projectile.age) return false;
    return Math.hypot(dx - velocity.x * t, dy - velocity.y * t, dz - velocity.z * t) <= projectile.radius + 1.2;
  });
}

function scoreSkill(skill: SkillDef, situation: SkillSituation): number {
  const { distance, height, incomingProjectile, advancing, pressure, punishable, airborne, guarding, combo } = situation;
  if (skill.id === 'guided_spin') return distance >= 5 && distance <= skill.range ? 9 : 0;
  if (skill.id === 'resonant_recall') return combo || pressure ? 12 : distance >= 10 ? 6 : 0;
  if (skill.id === 'valkyrie_ride') return distance >= 6 && distance <= skill.range ? 10 : 0;
  if (skill.id === 'golden_spin') return distance <= skill.range && !guarding ? (punishable ? 12 : 6) : 0;
  if (skill.id === 'core_throw') return height >= -1 && (airborne || advancing) ? 11 : 0;
  if (skill.id === 'spiral_boomerang') {
    return incomingProjectile ? 13 : distance <= skill.range && punishable ? 7 : 0;
  }
  if (distance > skill.range || (Math.abs(height) > 2.4 && !skill.tags.includes('projectile') &&
    skill.id !== 'teleport' && skill.id !== 'spiral_upper' && skill.id !== 'tengen_upper')) return 0;
  if (skill.id === 'manji_kick') return pressure || advancing ? 10 : punishable ? 3 : 0;
  if (skill.id === 'seaquake') return combo ? 0 : distance >= 4.5 || punishable ? 9 : 0;
  if (skill.id === 'bisento_spin') return pressure || combo ? 8 : 0;
  if (skill.id === 'blue') return !guarding && distance > 4 ? 7 : 0;
  if (skill.id === 'quake_grab' && guarding) return 0;
  if (skill.category === 'utility') return pressure ? 7 : combo ? 4 : 0;
  if (skill.category === 'engage') return !guarding && distance > 3.5 ? 8 : combo ? 5 : 2;
  if (skill.category === 'signature') return punishable && !guarding ? 10 : guarding ? 0 : 3;
  return (punishable ? 8 : 5) + (skill.tags.includes('projectile') && distance > 8 ? 2 : 0) - (guarding ? 3 : 0);
}

export function rankAvailableSkills(self: Fighter, target: Fighter, distance: number,
  projectiles: readonly Projectile[]) {
  if (target.invulnTimer > 0 || target.hp <= 0 || target.state === 'getup') return [];
  const targetAttack = target.state === 'attack' || target.state === 'skill';
  const situation = {
    distance, height: target.position.y - self.position.y,
    incomingProjectile: hasIncomingProjectile(self, projectiles),
    advancing: target.state === 'dash',
    pressure: targetAttack && target.actionRecovery <= 0 && distance < 6,
    punishable: target.actionRecovery > 0 || (target.state === 'knockdown' && target.onGround),
    airborne: !target.onGround,
    guarding: target.isBlocking,
    combo: target.state === 'hitstun' || target.state === 'knockdown',
  };
  return self.activeSkills.map((skill, slot) => ({
    slot, skill,
    score: (self.gyro && (!self.gyro.canCast(slot) || (slot === 2 && self.gyro.mounted))) || self.skillCooldowns[slot] > 0 || (skill.skillCommitment && !self.onGround) ||
      (skill.id === 'core_throw' && distance > skill.range) ? 0 : scoreSkill(skill, situation),
  })).filter(({ score }) => score > 0).sort((first, second) => second.score - first.score);
}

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
  safe: boolean;
  fighterAirborne: boolean;
  missingHealth: number;
  insight: boolean;
  prepared: boolean;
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
  if (skill.id === 'hebi_rebirth') return situation.safe && situation.missingHealth >= 0.24 && distance >= 12 ? 15 : 0;
  if (distance > skill.range || (Math.abs(height) > 2.4 && !skill.tags.includes('projectile') &&
    skill.id !== 'teleport' && skill.id !== 'spiral_upper' && skill.id !== 'tengen_upper' && skill.id !== 'hebi_predator')) return 0;
  switch (skill.id) {
    case 'hebi_chidori': return guarding ? 0 : combo || punishable || situation.insight ? 12 : distance <= 2.7 ? 5 : 0;
    case 'hebi_shuriken': return combo ? 11 : distance >= 4 ? 8 : 4;
    case 'hebi_serpent_rush': return !guarding && distance >= 4 && (advancing || punishable || situation.safe) ? 11 : 0;
    case 'hebi_dragon_barrage': return distance >= 9 && situation.safe ? (situation.prepared ? 8 : 12) : 0;
    case 'hebi_onyx': return !guarding && (combo || punishable) ? 13 : !guarding && distance <= 3 ? 7 : 0;
    case 'hebi_predator': return !guarding && (combo || punishable) ? 12 : !guarding && distance >= 5 && advancing ? 8 : 0;
    case 'hebi_descent': return situation.fighterAirborne && !airborne && distance >= 3
      ? (situation.prepared ? 10 : 13) : 0;
  }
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
  projectiles: readonly Projectile[], lastSkill?: string) {
  if (target.hp <= 0) return [];
  const targetAttack = target.state === 'attack' || target.state === 'skill';
  const incomingProjectile = hasIncomingProjectile(self, projectiles);
  const situation = {
    distance, height: target.position.y - self.position.y,
    incomingProjectile,
    advancing: target.state === 'dash',
    pressure: targetAttack && target.actionRecovery <= 0 && distance < 6,
    punishable: target.actionRecovery > 0 || (target.state === 'knockdown' && target.onGround),
    airborne: !target.onGround,
    guarding: target.isBlocking,
    combo: target.state === 'hitstun' || target.state === 'knockdown',
    safe: !incomingProjectile && target.state !== 'dash' && (!targetAttack || target.actionRecovery > 0),
    fighterAirborne: !self.onGround,
    missingHealth: (self.maxHp - self.hp) / self.maxHp,
    insight: self.insightRemaining > 0,
    prepared: self.atmosphericPreparation > 0,
  };
  return self.activeSkills.map((skill, slot) => ({
    slot, skill,
    score: !self.canUseSkill(slot) || (self.gyro?.mounted && slot === 2) ||
      (skill.id !== 'hebi_rebirth' && (target.invulnTimer > 0 || target.state === 'getup')) ||
      (skill.id === 'core_throw' && distance > skill.range)
      ? 0 : scoreSkill(skill, situation) - (skill.id === lastSkill ? 1.5 : 0),
  })).filter(({ score }) => score > 0).sort((first, second) => second.score - first.score);
}

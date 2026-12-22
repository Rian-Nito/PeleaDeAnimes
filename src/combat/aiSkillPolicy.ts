import type { Fighter } from './fighter';
import type { SkillDef } from '../types';
import type { Projectile } from '../rendering/vfx';
import { sweptSphereContact } from './hitboxes';
import { observeOpponent } from './aiPerception';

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
  punishTime: number;
  physicalThreat: boolean;
  redFusion: boolean;
  preparingFusion: boolean;
  recallContact: boolean;
  lowStock: boolean;
}

export function shouldHoldSkillCharge(skill: SkillDef, punishTime: number, distance = Infinity): boolean {
  if (!skill.charge) return false;
  if (skill.charge.tapReleaseTime === undefined) return true;
  return punishTime >= skill.charge.perfectFrom + skill.startup ||
    (punishTime <= 0 && distance > skill.range * 0.85);
}

export function hasIncomingProjectile(self: Fighter, projectiles: readonly Projectile[], opponent?: Fighter): boolean {
  return opponent?.gyro?.hasIncomingShot(self, 0.55) === true || projectiles.some((projectile) => {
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

export function canInterceptProjectile(self: Fighter, target: Fighter, skill: SkillDef, projectiles: readonly Projectile[]) {
  const forward = target.position.clone().sub(self.position).setY(0).normalize();
  const guardCenter = self.position.clone().addScaledVector(forward, 1.45 * self.combatScale);
  guardCenter.y += 1.45 * self.combatScale;
  return projectiles.some(projectile => {
    if (projectile.ownerId === self.slotIndex || projectile.velocity.dot(forward) >= 0) return false;
    const endTime = Math.min(0.55, projectile.maxAge - projectile.age);
    if (endTime <= skill.startup) return false;
    const start = projectile.position.clone().addScaledVector(projectile.velocity, skill.startup);
    if (start.clone().sub(self.position).dot(forward) < projectile.radius) return false;
    const end = projectile.position.clone().addScaledVector(projectile.velocity, endTime);
    return sweptSphereContact(start.sub(guardCenter), end.sub(guardCenter),
      projectile.radius + 1.35 * self.combatScale) !== null;
  });
}

function scoreSkill(skill: SkillDef, situation: SkillSituation): number {
  const { distance, height, incomingProjectile, advancing, pressure, punishable, airborne, guarding, combo } = situation;
  if (skill.id === 'guided_spin') return distance >= 5 && distance <= skill.range ? 9 : 0;
  if (skill.id === 'resonant_recall') {
    if (!guarding && situation.recallContact) return combo || pressure ? 16 : 13;
    return situation.safe && situation.lowStock && distance >= 9 ? 7 : 0;
  }
  if (skill.id === 'valkyrie_ride') {
    if (!situation.safe || airborne || distance < 6 || distance > skill.range) return 0;
    if (situation.lowStock && distance < 11 && !punishable) return 5;
    return punishable && distance <= 12 ? 14 : 10;
  }
  if (skill.id === 'golden_spin') return distance <= skill.range && !guarding ? (punishable ? 12 : 6) : 0;
  if (skill.id === 'core_throw') return height >= -1 && (airborne || advancing) ? 11 : 0;
  if (skill.id === 'spiral_boomerang') return distance <= skill.range && punishable ? 7 : 0;
  if (skill.id === 'hebi_rebirth') return situation.safe && situation.missingHealth >= 0.24 && distance >= 12 ? 15 : 0;
  if (distance > skill.range || (Math.abs(height) > 2.4 && !skill.tags.includes('projectile') &&
    skill.id !== 'teleport' && skill.id !== 'spiral_upper' && skill.id !== 'tengen_upper' && skill.id !== 'hebi_predator')) return 0;
  switch (skill.id) {
    case 'red': return situation.redFusion ? 19 : !guarding ? (punishable ? 9 : 6) : 3;
    case 'teleport': return !guarding && (combo || situation.punishTime >= skill.startup) ? 11
      : !guarding && situation.safe && distance >= 8 ? 7 : 0;
    case 'drill_rush': {
      if (guarding || incomingProjectile) return 0;
      const estimatedContact = skill.startup + Math.max(0, distance - 3) / 32;
      if (situation.punishTime >= estimatedContact) return 12;
      return situation.safe && distance >= 4 && distance <= 13 ? 9 : 0;
    }
    case 'hebi_chidori': {
      if (guarding) return 0;
      if (combo || punishable) return situation.punishTime >= (skill.firstContactDelay ?? skill.startup) ? 12 : 0;
      return situation.insight ? 12 : distance <= 2.7 ? 8 : 0;
    }
    case 'hebi_shuriken': return combo ? 11 : distance >= 4 ? 8 : 4;
    case 'hebi_serpent_rush':
      if (guarding || incomingProjectile || distance < 4) return 0;
      if (situation.punishTime >= skill.startup) return 11;
      return distance >= 6.5 && (situation.safe || advancing) ? 10 : 0;
    case 'hebi_dragon_barrage': return distance >= 9 && situation.safe ? (situation.prepared ? 8 : 12) : 0;
    case 'hebi_onyx': {
      if (guarding) return 0;
      if (combo || punishable) return situation.punishTime >= (skill.firstContactDelay ?? skill.startup) ? 13 : 0;
      return distance <= 3 ? (situation.insight ? 12 : 8) : 0;
    }
    case 'hebi_predator': return !guarding && (combo || punishable) ? 12 : !guarding && distance >= 5 && advancing ? 8 : 0;
    case 'hebi_descent': return situation.fighterAirborne && !airborne && !guarding && distance >= 3
      ? (situation.prepared ? 10 : 13) : 0;
  }
  if (skill.id === 'manji_kick') return situation.physicalThreat && !incomingProjectile ? 15 : 0;
  if (skill.id === 'conqueror_haki' || skill.id === 'sukuna_rush') {
    if (airborne || guarding || incomingProjectile) return 0;
    return situation.punishTime >= skill.startup ? 15 : pressure || advancing ? 13 : situation.safe && distance <= 6 ? 9 : 0;
  }
  if (skill.id === 'seaquake') {
    if (airborne || guarding || incomingProjectile || (combo && !punishable)) return 0;
    if (punishable && situation.punishTime >= skill.startup + (skill.firstContactDelay ?? 0)) return 12;
    return situation.safe && distance >= 7.5 ? 8 : 0;
  }
  if (skill.id === 'bisento_spin') {
    return !incomingProjectile && !airborne && (advancing || situation.punishTime >= skill.startup) ? 14
      : combo && !guarding ? 9 : 0;
  }
  if (skill.id === 'blue') return situation.preparingFusion ? 13 : !guarding && distance > 4 ? 7 : 0;
  if (skill.id === 'quake_grab' && guarding) return 0;
  if (skill.category === 'utility') return pressure ? 7 : combo ? 4 : 0;
  if (skill.category === 'engage') return !guarding && distance > 3.5 ? 8 : combo ? 5 : 2;
  if (skill.category === 'signature') return punishable && !guarding ? 10 : guarding ? 0 : 3;
  return (punishable ? 8 : 5) + (skill.tags.includes('projectile') && distance > 8 ? 2 : 0) - (guarding ? 3 : 0);
}

function canFuseWithRed(self: Fighter, target: ReturnType<typeof observeOpponent>, red: SkillDef, blue: Projectile): boolean {
  const forward = target.position.clone().sub(self.position).setY(0).normalize();
  const muzzle = self.position.clone().addScaledVector(forward, Math.min(1.5, self.position.distanceTo(target.position) * 0.5));
  muzzle.y += 1.8 * self.combatScale;
  const blueAtLaunch = blue.position.clone().addScaledVector(blue.velocity, red.startup);
  const toBlue = blueAtLaunch.clone().sub(muzzle);
  const speedTowardBlue = 38 - blue.velocity.dot(toBlue.clone().normalize());
  if (speedTowardBlue <= 0 || toBlue.length() / speedTowardBlue > Math.min(blue.maxAge - blue.age - red.startup, red.range / 38)) return false;
  const targetPoint = target.position.clone();
  targetPoint.y += 1.22 * target.combatScale;
  return toBlue.normalize().dot(targetPoint.sub(muzzle).normalize()) > 0.55 ||
    blueAtLaunch.distanceTo(target.position) < 9.5;
}

export function rankAvailableSkills(self: Fighter, target: Fighter, distance: number,
  projectiles: readonly Projectile[], lastSkill?: string, observed = observeOpponent(target)) {
  if (observed.hp <= 0) return [];
  const targetAttack = observed.swinging || observed.state === 'skill';
  const incomingProjectile = hasIncomingProjectile(self, projectiles, target);
  const redSlot = self.awakened ? self.activeSkills.findIndex(skill => skill.id === 'red') : -1;
  const blue = redSlot >= 0 ? projectiles.find(projectile =>
    projectile.ownerId === self.slotIndex && projectile.tag === 'gojo_blue') : undefined;
  const recall = self.gyro ? self.activeSkills.find(skill => skill.id === 'resonant_recall') : undefined;
  const situation = {
    distance, height: observed.position.y - self.position.y,
    incomingProjectile,
    advancing: observed.state === 'dash',
    pressure: targetAttack && !observed.recovering && distance < 6,
    punishable: observed.recovering || (observed.state === 'knockdown' && observed.onGround),
    airborne: !observed.onGround,
    guarding: observed.isBlocking,
    combo: observed.state === 'hitstun' || observed.state === 'knockdown',
    safe: !incomingProjectile && observed.state !== 'dash' && (!targetAttack || observed.recovering),
    fighterAirborne: !self.onGround,
    missingHealth: (self.maxHp - self.hp) / self.maxHp,
    insight: self.insightRemaining > 0,
    prepared: self.atmosphericPreparation > 0,
    punishTime: Math.max(observed.stagger, observed.recovery),
    physicalThreat: observed.swinging || observed.state === 'dash',
    redFusion: !!blue && canFuseWithRed(self, observed, self.activeSkills[redSlot], blue),
    preparingFusion: redSlot >= 0 && !blue && self.skillCooldowns[redSlot] <= 2 &&
      distance >= 5 && !incomingProjectile && !observed.isBlocking,
    recallContact: !!(recall && self.gyro?.canBotRecallThrough(target, recall.startup)),
    lowStock: !!self.gyro && self.gyro.stock <= 1,
  };
  return self.activeSkills.map((skill, slot) => ({
    slot, skill,
    score: !self.canUseSkill(slot) || (self.gyro?.mounted && slot === 2) ||
      (skill.id !== 'hebi_rebirth' && observed.protectedPose) ||
      (skill.id === 'core_throw' && distance > skill.range)
      ? 0 : (skill.projectileGuardDuration && canInterceptProjectile(self, target, skill, projectiles)
        ? 13 : scoreSkill(skill, situation)) - (skill.id === lastSkill ? 1.5 : 0),
  })).filter(({ score }) => score > 0).sort((first, second) => second.score - first.score);
}

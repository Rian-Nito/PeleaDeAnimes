import { MathUtils, Vector3 } from 'three';
import { AttackTimeline, impactPortion } from '../../combat/attackTimeline';
import { sound } from '../../engine/audio';
import { targetHeading } from '../../combat/combatMovement';
import type { Fighter } from '../../combat/fighter';
import { hitboxIntersectsFighter, sweptHitboxIntersectsFighter } from '../../combat/hitboxes';
import type { ChargeTier } from '../../types';
import type { Projectile, VfxManager } from '../../rendering/vfx';
import type { ItadoriSkillContext } from '../itadori/skills';
import { hebiTuning } from './config';

interface HebiSkillContext extends ItadoriSkillContext {
  tier?: ChargeTier;
  airborne: boolean;
  confirmM1(): void;
  advance(step: (dt: number) => boolean): void;
  move(distance: number, dt: number): boolean;
}

function forwardAt(yaw: number, speed = 1) {
  return new Vector3(Math.sin(yaw) * speed, 0, Math.cos(yaw) * speed);
}

function chidori(context: HebiSkillContext) {
  const { fighter, target, skill, tier, damage, vfx, callbacks } = context;
  if (!tier || !skill.charge) return;
  const strike = skill.charge.strike[tier];
  const origin = fighter.position.clone().addScaledVector(context.forward, 1.05).add(new Vector3(0, 1.38, 0));
  vfx.spawnHitSparks(origin, skill.color, tier === 'full' ? 19 : 11);
  sound.energyBeam();
  callbacks.onToast(`${tier.toUpperCase()} CHIDORI`, '#a5e5ff');
  if (!hitboxIntersectsFighter(skill.hitbox, fighter.position, fighter.yaw, fighter.combatScale,
    target.position, target.hurtboxScale)) {
    context.interruptAssist();
    return;
  }
  const heavy = tier === 'full';
  const result = target.receiveHit(fighter, damage, context.forward.clone().multiplyScalar(strike.knockback)
    .setY(heavy ? 3.8 : 0), heavy, vfx, callbacks, false, {
    guardDamage: hebiTuning.chidori.guardDamage, hitstun: strike.hitstun, hitstop: strike.hitstop,
  });
  if (result === 'hit' && strike.canExtend) context.confirmM1();
}

function shuriken(context: HebiSkillContext) {
  const { fighter, skill, damage, vfx } = context;
  const tuning = hebiTuning.shuriken;
  const burst = { hits: 0, cap: tuning.limit, maxHitstun: tuning.stunLimit, started: undefined };
  const yaw = fighter.yaw;
  context.schedule(new AttackTimeline([
    { id: 'firstWave', at: 0, weight: 1 }, { id: 'secondWave', at: 1, weight: 1 },
  ], 0, tuning.interval), event => {
    const spread = event.definition.id === 'secondWave' ? tuning.secondSpread : 1;
    const origin = fighter.position.clone().addScaledVector(forwardAt(yaw), tuning.muzzle);
    origin.y += tuning.height * fighter.combatScale;
    const impact: Projectile['impact'] = {
      guardDamage: tuning.guardDamage, hitstun: skill.hitstun!, hitstop: tuning.hitstop,
      vertical: 0, burst, onHit: context.confirmM1,
    };
    for (const angle of tuning.angles) {
      vfx.spawnProjectile({ ownerId: fighter.slotIndex, position: origin, velocity: forwardAt(yaw + angle * spread, tuning.speed),
        radius: skill.projectileRadius!, damage, knockback: skill.knockback!, maxAge: skill.range / tuning.speed,
        color: skill.color, kind: 'hebi_shuriken', impact });
    }
    sound.swing(false, true);
    return true;
  });
}

function serpent(context: HebiSkillContext) {
  const { fighter, target, skill, damage, vfx, callbacks } = context;
  const tuning = hebiTuning.serpent;
  let elapsed = 0;
  let nextContact = 0;
  let contacts = 0;
  const contactLimit = target.resistsControl ? tuning.resistantHitLimit : tuning.weights.length;
  let turnBudget = tuning.maxTurn;
  const end = (recovery = skill.recovery - tuning.duration) => {
    if (fighter.state === 'skill') fighter.stateTimer = recovery;
    vfx.spawnHebiSmoke(fighter.position);
    return false;
  };
  vfx.spawnShockwave(fighter.position, skill.color, 3.4, 0.29);
  vfx.spawnHebiSmoke(fighter.position);
  sound.dash();
  context.advance(dt => {
    if (!fighter.onGround || target.hp <= 0) return end();
    const time = Math.min(dt, tuning.duration - elapsed);
    if (time <= 1e-8) return end();
    elapsed += time;
    const turn = targetHeading(fighter.position, target.position, fighter.yaw) - fighter.yaw;
    const cap = Math.min(turnBudget, tuning.turnRate * time);
    const correction = MathUtils.clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -cap, cap);
    fighter.yaw += correction;
    turnBudget -= Math.abs(correction);
    const heading = forwardAt(fighter.yaw);
    const start = fighter.position.clone().addScaledVector(heading, 0.45);
    const wall = context.move(tuning.speed * time, time);
    const reach = skill.hitbox.shape === 'capsule' ? skill.hitbox.range : 0;
    const front = fighter.position.clone().addScaledVector(heading, reach);
    start.y += skill.hitbox.offsetY ?? 1.08;
    front.y = start.y;
    if (contacts < contactLimit && elapsed + 1e-8 >= nextContact) {
      if (sweptHitboxIntersectsFighter(start, front, skill.hitbox.radius, target.position, target.hurtboxScale)) {
        const finisher = contacts === contactLimit - 1;
        const result = target.receiveHit(fighter, Math.round(damage * tuning.weights[contacts]),
          heading.clone().multiplyScalar(tuning.push[contacts]).setY(finisher ? 3.5 : 0),
          finisher, vfx, callbacks, false, { guardDamage: tuning.guardDamage[contacts],
            hitstun: tuning.hitstun[contacts], hitstop: tuning.hitstop[contacts] });
        if (result === 'parried') return false;
        if (result !== 'ignored') {
          contacts++;
          nextContact = elapsed + tuning.interval;
          if (finisher) return end(result === 'hit' ? tuning.hitRecovery : tuning.blockRecovery);
        }
      } else context.interruptAssist();
    }
    return wall || elapsed + 1e-8 >= tuning.duration ? end() : true;
  });
}

export const hebiDragonCount = hebiTuning.dragons.angles.length;

export function fireHebiDragon(fighter: Fighter, vfx: VfxManager, index: number, damage: number, assist: boolean) {
  const tuning = hebiTuning.dragons;
  const skill = fighter.config.skills[3];
  const origin = fighter.position.clone().addScaledVector(forwardAt(fighter.yaw), tuning.muzzle);
  origin.y += tuning.height * fighter.combatScale;
  vfx.spawnProjectile({
    ownerId: fighter.slotIndex, position: origin, velocity: forwardAt(fighter.yaw + tuning.angles[index], tuning.speed),
    radius: skill.projectileRadius! * (assist ? 1 : fighter.towerFighterEffects?.fireRadiusMult ?? 1),
    damage, knockback: tuning.knockback[index], maxAge: skill.range / tuning.speed,
    color: skill.color, kind: 'hebi_dragon',
    impact: { guardDamage: tuning.guardDamage, hitstun: tuning.stun[index],
      hitstop: tuning.hitstop, heavy: index === hebiDragonCount - 1, vertical: index === hebiDragonCount - 1 ? 0.22 : 0 },
    assist: assist ? { fighter, guardDamage: tuning.guardDamage, hitstun: tuning.stun[index] } : undefined,
  });
  if (!assist && index === 0) fighter.atmosphericPreparation = fighter.config.atmosphericPreparationDuration ?? 0;
  vfx.spawnHitSparks(origin, skill.color, 7);
  sound.energyBeam();
}

function dragons(context: HebiSkillContext) {
  const beats = hebiTuning.dragons.angles.map((_, index) => ({ id: String(index), at: index / (hebiDragonCount - 1), weight: 1 }));
  context.schedule(new AttackTimeline(beats, 0, hebiTuning.dragons.interval * (hebiDragonCount - 1)), event => {
    const index = Number(event.definition.id);
    fireHebiDragon(context.fighter, context.vfx, index, context.damage, false);
    if (index === 0) context.callbacks.onToast('ATMOSFERA PREPARADA', '#bfdbfe');
    return true;
  });
}

function onyx(context: HebiSkillContext) {
  const { fighter, target, skill, damage, airborne, callbacks, vfx } = context;
  const tuning = hebiTuning.onyx;
  const beats = airborne ? tuning.air : tuning.ground;
  const active = beats.intervals.at(-1)!;
  fighter.stateTimer = (airborne ? tuning.airDuration : tuning.groundDuration) - fighter.skillStartup;
  const heading = fighter.yaw;
  context.schedule(new AttackTimeline(beats.intervals.map((at, index) => ({
    id: `onyx${index}`, at: at / active, weight: beats.shares[index],
  })), 0, active), event => {
    const volume = airborne ? { ...skill.hitbox, radius: 1.08 } : skill.hitbox;
    if (!hitboxIntersectsFighter(volume, fighter.position, heading, fighter.combatScale, target.position, target.hurtboxScale)) {
      context.interruptAssist();
      fighter.stateTimer = tuning.whiff;
      return false;
    }
    const finisher = event.dominant;
    const direction = forwardAt(heading, finisher ? airborne ? 4.5 : 22 : 1.85).setY(finisher ? airborne ? -29 : 4.2 : 0);
    const result = target.receiveHit(fighter, impactPortion(damage, event), direction, finisher, vfx, callbacks,
      false, { guardDamage: impactPortion(25, event), hitstun: finisher ? 0.72 : active + 0.12 - event.start,
        groundEnder: finisher && airborne, hitstop: finisher ? 0.093 : 0.036,
        impactBudget: { damage, heavy: finisher, share: event.share, chip: impactPortion(Math.round(damage * 0.12), event) } });
    if (result !== 'hit') {
      if (fighter.state === 'skill') fighter.stateTimer = result === 'blocked' ? tuning.blocked : tuning.whiff;
      return false;
    }
    if (target.invulnTimer > 0) return false;
    if (finisher && airborne) {
      target.groundSlamPending = !target.resistsControl;
      target.airSuspendTimer = 0;
      fighter.airSuspendTimer = 0;
      if (!fighter.onGround) fighter.velocity.y = Math.min(fighter.velocity.y, -5.4);
    }
    if (finisher) {
      vfx.spawnBlackFlashRays(target.position.clone().add(new Vector3(0, 1.38, 0)), .65, false);
      vfx.spawnSlashArc(target.position.clone().add(new Vector3(0, 1.45, 0)), heading, 0x473267, 2.5);
    }
    return true;
  });
}

function rebirth(context: HebiSkillContext) {
  const { fighter, skill, vfx, callbacks } = context;
  const regeneration = skill.regeneration;
  if (!regeneration) return;
  vfx.spawnHebiSmoke(fighter.position);
  context.advance(() => {
    if (!fighter.awakened || fighter.hp <= 0) return false;
    if (fighter.skillElapsed - fighter.skillStartup + 1e-8 < regeneration.channel) return true;
    const heal = Math.min((fighter.maxHp - fighter.hp) * regeneration.missingRatio *
      (fighter.towerFighterEffects?.healingMult ?? 1), fighter.maxHp * regeneration.maxRatio);
    fighter.hp = Math.min(fighter.maxHp, fighter.hp + heal);
    vfx.spawnHebiSmoke(fighter.position);
    vfx.spawnShockwave(fighter.position, 0xbbf7d0, 3.6, 0.36);
    callbacks.onToast(`SERPENT REBIRTH +${Math.round(heal)}`, '#bbf7d0');
    return false;
  });
}

function predator(context: HebiSkillContext) {
  const { fighter, target, skill, damage, callbacks, vfx } = context;
  const tuning = hebiTuning.predator;
  let approach = 0;
  let turning = tuning.maxTurn;
  let capture = 0;
  let captured = false;
  let midpoint = false;
  let heading = fighter.yaw;
  let startHeight = 0;
  let gap = tuning.gap;
  const strike = (share: number, knockback: number, lift: number, heavy = false) => target.receiveHit(
    fighter, Math.round(damage * share), forwardAt(fighter.yaw, knockback).setY(lift),
    heavy, vfx, callbacks, false, { guardDamage: heavy ? 13 : 8, hitstun: heavy ? tuning.slamStun : 0.3,
      groundEnder: heavy, hitstop: heavy ? 0.11 : 0.037 });
  context.advance(dt => {
    if (target.hp <= 0) {
      fighter.releaseConfirmedSkillTarget(target);
      return false;
    }
    if (!captured) {
      approach += dt;
      const offset = targetHeading(fighter.position, target.position, fighter.yaw) - fighter.yaw;
      const max = Math.min(turning, tuning.turnRate * dt);
      const correction = MathUtils.clamp(Math.atan2(Math.sin(offset), Math.cos(offset)), -max, max);
      turning -= Math.abs(correction);
      fighter.yaw += correction;
      const wall = context.move(tuning.speed * dt, dt);
      if (!target.onGround) {
        fighter.onGround = false;
        fighter.velocity.y = MathUtils.clamp((target.position.y - fighter.position.y) * 4, -9, 10);
      }
      if (hitboxIntersectsFighter(skill.hitbox, fighter.position, fighter.yaw, fighter.combatScale,
        target.position, target.hurtboxScale)) {
        if (target.resistsControl) {
          const result = strike(1, 9, 0, true);
          if (result === 'blocked') fighter.stateTimer = tuning.block;
          if (result === 'hit') vfx.spawnShockwave(target.position, skill.color, 3.4, 0.28);
          return false;
        }
        const result = strike(tuning.openingShare, 1.5, 0);
        if (result === 'hit' && fighter.pinConfirmedSkillTarget(target)) {
          captured = true;
          startHeight = Math.max(fighter.position.y, target.position.y);
          heading = fighter.yaw;
          gap = Math.hypot(fighter.position.x - target.position.x, fighter.position.z - target.position.z);
          return true;
        }
        if (result === 'blocked') {
          fighter.stateTimer = tuning.block;
          return false;
        }
        if (result === 'parried') return false;
        if (result === 'hit') return false;
      } else context.interruptAssist();
      if (approach + 1e-8 >= tuning.approach || wall) {
        fighter.stateTimer = tuning.whiff;
        return false;
      }
      return true;
    }
    if (!fighter.holdsConfirmedSkillTarget(target)) return false;
    capture = Math.min(tuning.capture, capture + dt);
    const phase = capture / tuning.capture;
    fighter.yaw = heading + Math.PI * 2 * MathUtils.smoothstep(phase, 0, 1);
    fighter.position.y = MathUtils.lerp(startHeight, 0.05, phase) + Math.sin(Math.PI * phase) * 1.03;
    fighter.onGround = false;
    fighter.velocity.set(0, 0, 0);
    target.position.copy(fighter.position).add(forwardAt(fighter.yaw, MathUtils.lerp(gap, tuning.gap, phase)));
    target.clampToArena();
    target.yaw = fighter.yaw + Math.PI;
    target.onGround = false;
    target.grabElapsed = capture;
    if (!midpoint && capture + 1e-8 >= tuning.second) {
      midpoint = true;
      const captureId = target.grabId;
      fighter.releaseConfirmedSkillTarget(target, true);
      if (strike(tuning.middleShare, 0, 0) !== 'hit' || !fighter.pinConfirmedSkillTarget(target, captureId)) return false;
    }
    if (phase < 1) return true;
    fighter.releaseConfirmedSkillTarget(target, true);
    if (strike(1 - tuning.openingShare - tuning.middleShare, 4.3, -30, true) === 'hit') {
      fighter.stateTimer = tuning.hitRecovery;
      target.groundSlamPending = true;
      target.airSuspendTimer = 0;
      vfx.spawnHebiSmoke(target.position);
    }
    return false;
  });
}

function descent(context: HebiSkillContext) {
  const { fighter, target, skill, damage, vfx, callbacks } = context;
  const tuning = hebiTuning.descent;
  const origin = fighter.position.clone().addScaledVector(context.forward, tuning.muzzle);
  origin.y += tuning.height * fighter.combatScale;
  const forwardDistance = Math.max(1, target.position.clone().sub(origin).dot(context.forward));
  const fall = MathUtils.clamp(origin.y / forwardDistance, tuning.minimumFall, tuning.maxFall);
  const radiusMult = fighter.towerFighterEffects?.fireRadiusMult ?? 1;
  const blast = { innerRadius: tuning.centralRadius * radiusMult, outerRadius: tuning.outerRadius * radiusMult,
    outerDamage: tuning.outerDamage, hitTargets: new Set<Fighter>() };
  const right = new Vector3(context.forward.z, 0, -context.forward.x);
  for (const lane of tuning.lanes) {
    const laneOrigin = origin.clone().addScaledVector(right, lane * tuning.laneOffset);
    const velocity = forwardAt(fighter.yaw + lane * tuning.fanAngle).setY(-fall).normalize().multiplyScalar(tuning.speed);
    vfx.spawnProjectile({ ownerId: fighter.slotIndex, position: laneOrigin, velocity, radius: skill.projectileRadius! * radiusMult,
      damage, knockback: 16, maxAge: skill.range / tuning.speed, color: skill.color, kind: 'hebi_dragon', blast,
      impact: { guardDamage: 27, hitstun: 0.66, hitstop: tuning.hitstop, vertical: 0.30, heavy: true },
    });
  }
  fighter.airSuspendTimer = 0;
  fighter.velocity.y = Math.min(fighter.velocity.y, -(skill.hoverStartup?.releaseFallSpeed ?? 2.65));
  fighter.atmosphericPreparation = fighter.config.atmosphericPreparationDuration ?? 0;
  callbacks.onToast('ATMOSFERA PREPARADA', '#bfdbfe');
  sound.energyBeam();
}

const handlers: Partial<Record<string, (context: HebiSkillContext) => void>> = {
  hebi_chidori: chidori, hebi_shuriken: shuriken, hebi_serpent_rush: serpent, hebi_dragon_barrage: dragons,
  hebi_onyx: onyx, hebi_rebirth: rebirth, hebi_predator: predator, hebi_descent: descent,
};

export function executeHebiSkill(context: HebiSkillContext): boolean {
  const handler = handlers[context.skill.id];
  if (!handler) return false;
  handler(context);
  return true;
}

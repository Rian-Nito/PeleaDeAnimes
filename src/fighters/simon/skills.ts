import { Vector3 } from 'three';
import { AttackTimeline, impactPortion, type ScheduledHit } from '../../combat/attackTimeline';
import { sound } from '../../engine/audio';
import type { CombatCallbacks, Fighter } from '../../combat/fighter';
import { hitboxIntersectsFighter } from '../../combat/hitboxes';
import type { ComboHitEvent, SkillDef } from '../../types';
import type { VfxManager } from '../../rendering/vfx';
import { getRigPower } from '../models';

export interface SimonSkillContext {
  fighter: Fighter;
  target: Fighter;
  skill: SkillDef;
  damage: number;
  forward: Vector3;
  toOpponent: Vector3;
  spawnPos: Vector3;
  vfx: VfxManager;
  callbacks: CombatCallbacks;
  interruptAssist: () => void;
  schedule: (timeline: AttackTimeline, resolve: (event: ScheduledHit) => boolean) => void;
}

function drillStrike(
  context: SimonSkillContext,
  damage: number,
  impulse: Vector3,
  heavy: boolean,
  guardDamage: number,
  event?: ScheduledHit,
  customCheck?: () => boolean
) {
  const { fighter, target, skill, vfx, callbacks } = context;
  const hits = customCheck
    ? customCheck()
    : hitboxIntersectsFighter(
        skill.hitbox,
        fighter.position,
        fighter.yaw,
        fighter.combatScale,
        target.position,
        target.hurtboxScale
      );
  if (!hits) {
    context.interruptAssist();
    return 'miss';
  }
  const result = target.receiveHit(fighter, damage, impulse, heavy, vfx, callbacks, false, {
    guardDamage,
    hitstun: skill.hitstun,
    impactBudget: event && {
      damage: context.damage,
      share: event.share,
      heavy,
      chip: impactPortion(Math.round(context.damage * 0.12), event),
    },
    feelScale: event && !event.dominant ? 0.55 : 1,
    impactSparks: heavy ? 12 : 6,
  });
  if (result === 'hit') {
    fighter.addSpiralPower(1, callbacks);
  }
  return result;
}

function executeDrillRush(context: SimonSkillContext, awakened: boolean) {
  const { fighter, target, skill, damage, forward, toOpponent, spawnPos, vfx, callbacks } = context;
  sound.drill();
  const speed = skill.groundLungeSpeed ?? (awakened ? 42 : 46);
  fighter.velocity.x = forward.x * speed;
  fighter.velocity.z = forward.z * speed;
  fighter.invulnTimer = awakened ? 0.10 : 0.12;
  vfx.spawnAfterimage(fighter.position, fighter.yaw, 0x10b981);
  if (awakened) {
    vfx.spawnShockwave(fighter.position, 0x34d399, 8.5, 0.45);
    vfx.spawnCraterDecal(fighter.position, 6.0, 4.0);
    callbacks.onFovKick(10);
  }

  // Multi-hit close-range drill shred (2 hits base, 3 hits at Spiral Lv.2+ or Awakened)
  const extraDrillHit = awakened || fighter.spiralLevel >= 2;
  const projSpeed = awakened ? 36 : 32;
  const projShare = extraDrillHit ? 0.52 : 0.62;
  vfx.spawnProjectile({
    power: getRigPower(fighter.rig),
    ownerId: fighter.slotIndex,
    position: spawnPos,
    velocity: toOpponent.clone().multiplyScalar(projSpeed),
    radius: skill.projectileRadius ?? skill.hitbox.radius,
    damage: Math.round(damage * projShare),
    knockback: skill.knockback ?? (awakened ? 24 : 18),
    maxAge: skill.range / projSpeed,
    color: 0x10b981,
    piercing: false,
    kind: 'drill',
  });

  const contacts: ComboHitEvent[] = extraDrillHit
    ? [
        { id: 'bore1', at: 0.25, weight: 0.30 },
        { id: 'bore2', at: 0.62, weight: 0.30 },
        { id: 'bore3', at: 1, weight: 0.40 },
      ]
    : [
        { id: 'bore1', at: 0.35, weight: 0.45 },
        { id: 'bore2', at: 1, weight: 0.55 },
      ];
  const meleeBudget = Math.round(damage * (1 - projShare));
  context.schedule(new AttackTimeline(contacts, 0, extraDrillHit ? 0.22 : 0.17), (event) => {
    const dist = fighter.position.distanceTo(target.position);
    if (dist > 4.2 * fighter.combatScale) return true;
    const hitDmg = Math.max(8, Math.round(meleeBudget * event.share));
    const impulse = forward.clone().multiplyScalar(event.dominant ? 10 : 3.5).setY(event.dominant ? 2.5 : 0.4);
    const result = drillStrike(context, hitDmg, impulse, event.dominant && awakened, event.dominant ? 14 : 7, event, () => true);
    if (result === 'hit') {
      const center = target.position.clone().add(new Vector3(0, 1.35, 0));
      vfx.spawnHitSparks(center, 0x34d399, event.dominant ? 12 : 6);
      callbacks.onHitstop(event.dominant ? 0.055 : 0.025);
    }
    return result !== 'blocked' && result !== 'parried';
  });
}

function executeSpiralScrew(context: SimonSkillContext, awakened: boolean) {
  const { fighter, target, damage, forward, vfx, callbacks } = context;
  sound.drill();
  fighter.velocity.x = forward.x * (awakened ? 28 : 24);
  fighter.velocity.z = forward.z * (awakened ? 28 : 24);
  vfx.spawnAfterimage(fighter.position, fighter.yaw, awakened ? 0x34d399 : 0xf43f5e);
  vfx.spawnShockwave(fighter.position, awakened ? 0x34d399 : 0x10b981, awakened ? 7.5 : 5.2, 0.38);

  const contacts: readonly ComboHitEvent[] = [
    { id: 'screw1', at: 0.16, weight: 0.28 },
    { id: 'screw2', at: 0.54, weight: 0.32 },
    { id: 'screw3', at: 1, weight: 0.40 },
  ];
  context.schedule(new AttackTimeline(contacts, 0, 0.26), (event) => {
    sound.drill();
    if (event.dominant && awakened) {
      fighter.velocity.y = 18;
      fighter.onGround = false;
      vfx.spawnShockwave(fighter.position, 0x34d399, 9.0, 0.48);
      callbacks.onFovKick(9);
    }
    const hitDmg = impactPortion(damage, event);
    const impulse = event.dominant && awakened
      ? new Vector3(forward.x * 7, 21, forward.z * 7)
      : new Vector3(forward.x * (event.dominant ? 5.5 : 2.5), event.dominant ? 1.5 : 0.3, forward.z * (event.dominant ? 5.5 : 2.5));
    const result = drillStrike(
      context,
      hitDmg,
      impulse,
      event.dominant && awakened,
      event.dominant ? 20 : 12,
      event
    );
    if (result === 'hit') {
      const center = target.position.clone().add(new Vector3(0, 1.35, 0));
      vfx.spawnHitSparks(center, awakened ? 0x6ee7b7 : 0x34d399, event.dominant ? 14 : 7);
      callbacks.onHitstop(event.dominant ? 0.072 : 0.028);
    }
    return result !== 'blocked' && result !== 'parried';
  });
}

function executeDrillBarrage(context: SimonSkillContext, awakened: boolean) {
  const { fighter, target, damage, vfx, callbacks } = context;
  const maxCastRange = awakened ? 24 : 20;
  const toTarget = target.position.clone().sub(fighter.position).setY(0);
  const dist = toTarget.length();
  const zoneCenter = dist <= maxCastRange
    ? target.position.clone().setY(0)
    : fighter.position.clone().addScaledVector(toTarget.normalize(), maxCastRange).setY(0);
  const spiralBonusRadius = fighter.spiralLevel >= 3 ? 1.0 : 0;
  const zoneRadius = (awakened ? 7.6 : 5.8) + spiralBonusRadius;

  // Ground telegraph ring so the opponent can dash/roll out if they react
  sound.drill();
  if (awakened) sound.quake();
  vfx.spawnShockwave(zoneCenter, 0x34d399, zoneRadius, 0.36);

  const contacts: readonly ComboHitEvent[] = [
    { id: 'wave1', at: 0.32, weight: 0.28 },
    { id: 'wave2', at: 0.66, weight: 0.32 },
    { id: 'wave3', at: 1, weight: 0.40 },
  ];
  context.schedule(new AttackTimeline(contacts, 0, 0.44), (event) => {
    sound.drill();
    const drillsPerWave = awakened ? 4 : 3;
    vfx.withPower(getRigPower(fighter.rig), () => vfx.spawnGroundDrills(zoneCenter, 0x10b981, drillsPerWave));
    vfx.spawnShockwave(zoneCenter, 0x34d399, zoneRadius * (event.dominant ? 1.12 : 0.85), 0.35);
    callbacks.onShake(event.dominant ? (awakened ? 0.72 : 0.55) : 0.28);
    if (event.dominant && awakened) callbacks.onFovKick(10);

    const hitDmg = impactPortion(damage, event);
    const lift = event.dominant ? (awakened ? 21 : 18) : 5.5;
    const result = drillStrike(
      context,
      hitDmg,
      new Vector3(0, lift, 0),
      event.dominant,
      event.dominant ? 16 : 9,
      event,
      () => Math.hypot(target.position.x - zoneCenter.x, target.position.z - zoneCenter.z) <= zoneRadius + target.hurtboxScale * 0.65 && target.position.y <= 5.5
    );
    if (result === 'hit') {
      callbacks.onHitstop(event.dominant ? 0.075 : 0.032);
    }
    return true;
  });
}

const handlers: Partial<Record<string, (context: SimonSkillContext) => void>> = {
  drill_rush(context) {
    executeDrillRush(context, false);
  },
  lagann_impact(context) {
    executeDrillRush(context, true);
  },
  spiral_upper(context) {
    executeSpiralScrew(context, false);
  },
  tengen_upper(context) {
    executeSpiralScrew(context, true);
  },
  drill_barrage(context) {
    executeDrillBarrage(context, false);
  },
  arc_gurren_barrage(context) {
    executeDrillBarrage(context, true);
  },
};

export function executeSimonSkill(context: SimonSkillContext): boolean {
  const handler = handlers[context.skill.id];
  if (!handler) return false;
  handler(context);
  return true;
}

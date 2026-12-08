import { Vector3 } from 'three';
import { AttackTimeline, impactPortion, type ScheduledHit } from '../../combat/attackTimeline';
import { sound } from '../../engine/audio';
import type { CombatCallbacks, Fighter } from '../../combat/fighter';
import { hitboxIntersectsFighter } from '../../combat/hitboxes';
import type { ComboHitEvent, SkillDef } from '../../types';
import type { VfxManager } from '../../rendering/vfx';
import { SKILL_BEATS } from './skillChoreography';
import { getRigPower } from '../models';

export interface ItadoriSkillContext {
  fighter: Fighter;
  target: Fighter;
  skill: SkillDef;
  damage: number;
  forward: Vector3;
  vfx: VfxManager;
  callbacks: CombatCallbacks;
  interruptAssist: () => void;
  schedule: (timeline: AttackTimeline, resolve: (event: ScheduledHit) => boolean) => void;
}

function strike(context: ItadoriSkillContext, damage: number, knockback: number, lift: number,
  heavy: boolean, event?: ScheduledHit) {
  const { fighter, target, skill, vfx, callbacks } = context;
  if (!hitboxIntersectsFighter(skill.hitbox, fighter.position, fighter.yaw, fighter.combatScale,
    target.position, target.hurtboxScale)) {
    context.interruptAssist();
    return 'miss';
  }
  const impulse = context.forward.clone().multiplyScalar(knockback).setY(lift);
  return target.receiveHit(fighter, damage, impulse, heavy, vfx, callbacks, false, {
    guardDamage: event ? impactPortion(18, event) : heavy ? 25 : 16,
    hitstun: skill.hitstun,
    impactBudget: event && {
      damage: context.damage, share: event.share, heavy: false,
      chip: impactPortion(Math.round(context.damage * 0.12), event),
    },
    feelScale: event && !event.dominant ? 0.45 : 1,
    impactSparks: heavy ? 10 : 5,
  });
}

function rush(context: ItadoriSkillContext, contacts: readonly ComboHitEvent[], duration: number,
  requiresOpener: boolean) {
  sound.dash();
  context.vfx.spawnAfterimage(context.fighter.position, context.fighter.yaw, context.skill.color);
  context.schedule(new AttackTimeline(contacts, 0, duration), (event) => {
    sound.swing(event.dominant && !requiresOpener);
    if (!requiresOpener) {
      const origin = context.fighter.position.clone().addScaledVector(context.forward, 0.9);
      origin.y += event.dominant ? 1.12 : 1.43;
      context.vfx.spawnSlashArc(origin, context.fighter.yaw, 0xffad72, event.dominant ? 1.05 : 0.46);
    }
    const damage = impactPortion(context.damage, event);
    const knockback = event.dominant ? (requiresOpener ? 9 : 3.2) : 1.5;
    const result = strike(context, damage, knockback, 0.3, false, event);
    if (result === 'hit') {
      const center = context.target.position.clone().add(new Vector3(0, event.dominant ? 1.42 : 1.25, 0));
      if (requiresOpener) {
        context.callbacks.onHitstop(event.dominant ? 0.06 : 0.045);
        if (event.dominant) context.vfx.withPower(getRigPower(context.fighter.rig), () => {
          context.vfx.spawnDivergentEcho(center, context.fighter.yaw);
        });
        context.vfx.spawnHitSparks(center, event.dominant ? 0x9489ff : 0xc7ecff, event.dominant ? 11 : 5);
      } else {
        context.callbacks.onHitstop(event.dominant ? 0.064 : 0.03);
        context.vfx.spawnHitSparks(center, event.dominant ? 0xffd5a8 : 0xff6881, event.dominant ? 10 : 4);
      }
    }
    if (requiresOpener && !event.dominant && result !== 'hit') return false;
    return result !== 'blocked' && result !== 'parried';
  });
}

function launchProjectile(context: ItadoriSkillContext, kind: 'arrow' | 'slash', speed: number, knockback: number) {
  const { fighter, target, skill, damage, forward, vfx } = context;
  const horizontalGap = Math.hypot(target.position.x - fighter.position.x, target.position.z - fighter.position.z);
  const origin = fighter.position.clone().addScaledVector(forward, Math.min(1.5, horizontalGap * 0.5));
  origin.y += 1.8 * fighter.combatScale;
  if (kind === 'slash') vfx.withPower(getRigPower(fighter.rig), () => vfx.spawnCursedCuts(origin, fighter.yaw, 2.6, 0));
  else {
    vfx.spawnHitSparks(origin, 0xffbd56, 16);
    vfx.spawnShockwave(origin, 0xff7330, 2.9, 0.24);
  }
  const aim = target.position.clone().sub(origin);
  aim.y += 1.22 * target.combatScale;
  vfx.spawnProjectile({
    power: getRigPower(fighter.rig),
    ownerId: fighter.slotIndex, position: origin, velocity: aim.normalize().multiplyScalar(speed),
    radius: skill.projectileRadius ?? skill.hitbox.radius, damage, knockback: skill.knockback ?? knockback,
    maxAge: skill.range / speed, color: skill.color, kind: kind === 'slash' ? 'cursed_slash' : kind,
    blast: kind === 'arrow' ? { innerRadius: 3.0, outerRadius: 5.8, outerDamage: 0.65 } : undefined,
  });
  sound.energyBeam();
}

const handlers: Partial<Record<string, (context: ItadoriSkillContext) => void>> = {
  divergent_fist(context) {
    const [fist, echo] = SKILL_BEATS.divergent;
    rush(context, [{ id: 'fist', at: fist / echo, weight: 0.58 }, { id: 'echo', at: 1, weight: 0.42 }], echo, true);
  },
  cursed_rush(context) {
    const [entry, cross, finish] = SKILL_BEATS.rush;
    rush(context, [
      { id: 'entry', at: entry / finish, weight: 0.3 },
      { id: 'cross', at: cross / finish, weight: 0.3 },
      { id: 'finish', at: 1, weight: 0.4 },
    ], finish, false);
  },
  manji_kick(context) {
    const state = context.target.state;
    const counter = state === 'attack' || state === 'skill' || state === 'dash';
    sound.swing(true);
    const sweep = context.fighter.position.clone().addScaledVector(context.forward, 1.04);
    sweep.y += 1.33 * context.fighter.combatScale;
    context.vfx.spawnSlashArc(sweep, context.fighter.yaw, 0xffb59f, 0.78);
    const result = strike(context, counter ? context.damage : Math.round(context.damage * 0.62),
      counter ? 18 : 9, counter ? 8 : 0.6, counter);
    if (result === 'hit') context.callbacks.onHitstop(counter ? 0.075 : 0.045);
    if (result === 'hit' && counter) {
      sound.launch();
      context.callbacks.onToast('CONTRA-ATAQUE MANJI!', '#f43f5e');
    }
  },
  black_flash(context) {
    context.schedule(new AttackTimeline([{ id: 'impact', at: 1, weight: 1 }], 0, SKILL_BEATS.flash), () => {
      if (strike(context, context.damage, context.skill.knockback ?? 24, 6, true) === 'hit') {
        const hitPos = context.target.position.clone().add(new Vector3(0, 1.45, 0));
        context.vfx.spawnBlackFlashRays(hitPos);
        sound.blackFlash();
        context.fighter.enterZone(7.0, context.callbacks);
        context.callbacks.onImpactFrame(0.06);
        context.callbacks.onHitstop(0.095);
        context.callbacks.onShake(0.58);
      }
      return true;
    });
  },
  dismantle(context) {
    launchProjectile(context, 'slash', 43, 14);
  },
  cleave(context) {
    context.schedule(new AttackTimeline([{ id: 'cut', at: 1, weight: 1 }], 0, SKILL_BEATS.cleave), () => {
      sound.swing(true);
      const cut = context.fighter.position.clone().addScaledVector(context.forward, 1.32);
      cut.y += 1.25 * context.fighter.combatScale;
      context.vfx.spawnCursedCuts(cut, context.fighter.yaw, 3.8, 1);
      strike(context, context.damage, 18, 4.2, true);
      return true;
    });
  },
  sukuna_rush(context) {
    sound.swing(true);
    const center = context.fighter.position.clone().add(new Vector3(0, 0.72, 0));
    context.vfx.spawnCursedCuts(center, context.fighter.yaw, context.skill.range * 1.25, 2);
    context.vfx.spawnShockwave(context.fighter.position, context.skill.color, context.skill.range, 0.3);
    strike(context, context.damage, 16, 2.8, true);
  },
  fuga_arrow(context) {
    sound.ultimate();
    launchProjectile(context, 'arrow', 34, 28);
  },
};

export function executeItadoriSkill(context: ItadoriSkillContext): boolean {
  const handler = handlers[context.skill.id];
  if (!handler) return false;
  handler(context);
  return true;
}

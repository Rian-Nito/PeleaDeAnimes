import { Vector3 } from 'three';
import { AttackTimeline, impactPortion } from '../combat/attackTimeline';
import { sound } from '../engine/audio';
import type { ItadoriSkillContext as SkillContext } from './itadori/skills';
import { hitboxIntersectsFighter } from '../combat/hitboxes';
import { pose } from './itadori/comboAuthoring';
import { seaquakeTiming } from './whitebeard/seaquake';

const { launch: quakeLaunch, impact: quakeImpact } = seaquakeTiming;
const risingContact = 0.05;
const screenContact = 0.11;

export const reworkedSkillPoses = {
  seaquake: [
    pose(-1), pose(-0.42, { lift: -0.24, twist: 0.7, pitch: 0.26, rightArm: 1.1, rightElbow: -0.32 }),
    pose(0, { pitch: 0.46, twist: 0.76, rightArm: 1.37, rightElbow: -0.09, leftArm: -0.65 }),
    pose(quakeLaunch, { pitch: 0.63, twist: -0.76, leftArm: 1.38, leftElbow: -0.08, rightArm: 0.48 }),
    pose(quakeImpact, { lift: 0.12, pitch: 0.93, twist: 0, leftArm: 0.77, rightArm: 0.65, leftKnee: 1.2, rightKnee: 0.74 }),
    pose(0.58, { lift: -0.39, pitch: 0.44, leftKnee: 1.0, rightKnee: 0.8 }),
    pose(quakeImpact + seaquakeTiming.landingRecovery),
  ],
  core_throw: [
    pose(-1), pose(0, { lift: -0.36, pitch: 0.36, twist: -0.82, rightArm: 0.24, rightElbow: -1.6, rightKnee: 1.13 }),
    pose(risingContact, { pitch: -0.2, twist: 0.28, rightArm: -2.87, rightElbow: -0.12, leftLeg: -0.79, leftKnee: 1.1 }),
    pose(0.24, { lift: 0.1, pitch: -0.3, twist: Math.PI, rightArm: -2.67, rightElbow: -0.2, rightLeg: 0.66 }),
    pose(0.46, { twist: Math.PI * 2 - 0.24, rightArm: -2.3, leftLeg: -0.36, leftKnee: 0.83 }),
    pose(0.67, { pitch: -0.12, twist: Math.PI * 3, rightArm: -1.46, leftKnee: 0.74 }),
    pose(0.94, { lift: -0.36, pitch: 0.36, rightArm: -0.52, leftKnee: 1.1, rightKnee: 0.81 }), pose(1.24),
  ],
  spiral_boomerang: [
    pose(-1), pose(-0.35, { lift: -0.24, twist: 0.68, rightArm: 0.36, rightElbow: -1.83, leftKnee: 0.85 }),
    pose(0, { lift: -0.22, pitch: 0.44, rightArm: -1.52, rightElbow: -0.24, leftArm: -1.15, leftElbow: -0.7, leftLeg: -0.53 }),
    pose(0.35, { lift: -0.24, pitch: 0.51, lean: -0.1, rightArm: -1.61, leftArm: -1.19, rightElbow: -0.1 }),
    pose(0.72, { lift: -0.29, pitch: 0.53, lean: 0.09, rightArm: -1.64, leftArm: -1.25, rightElbow: -0.12 }),
    pose(0.91, { lift: -0.16, pitch: 0.16, rightArm: -0.9, rightElbow: -0.85 }), pose(1.18),
  ],
};

type ReworkedSkill = keyof typeof reworkedSkillPoses;
export function reworkedPose(id: string) {
  return reworkedSkillPoses[id as ReworkedSkill];
}

export function executeReworkedSkill(context: SkillContext): boolean {
  const { fighter, target, skill, forward, damage, vfx, callbacks } = context;
  const forwardPosition = (distance: number, height: number) => {
    const position = fighter.position.clone().addScaledVector(forward, distance);
    position.y += height * fighter.combatScale;
    return position;
  };
  const strike = (amount: number, push: number, lift: number, heavy: boolean, hitstun: number) => {
    if (!hitboxIntersectsFighter(skill.hitbox, fighter.position, fighter.yaw, fighter.combatScale,
      target.position, target.hurtboxScale)) {
      context.interruptAssist();
      return 'miss';
    }
    return target.receiveHit(fighter, amount, forward.clone().multiplyScalar(push).setY(lift), heavy, vfx, callbacks,
      false, { hitstun, feelScale: heavy ? 1 : 0.5 });
  };

  if (skill.id === 'seaquake') {
    const rearQuake = (side: number) => {
      const origin = forwardPosition(-1.4, 1.7).addScaledVector(new Vector3(forward.z, 0, -forward.x), side);
      sound.quake();
      vfx.spawnQuakeCrack(origin, 2.6);
      vfx.spawnShockwave(origin, 0xc7efff, 3.3, 0.27);
    };
    rearQuake(0.7);
    context.schedule(new AttackTimeline([
      { id: 'rear_quake', at: quakeLaunch / quakeImpact, weight: 1 },
      { id: 'headbutt', at: 1, weight: 1 },
    ], 0, quakeImpact), (event) => {
      if (!event.dominant) {
        rearQuake(-0.7);
        fighter.velocity.copy(forward).multiplyScalar(34).setY(7.9);
        fighter.onGround = false;
        return true;
      }
      vfx.spawnShockwave(forwardPosition(1.05, 1.6), 0xd5f4ff, 3.4, 0.27);
      if (target.state !== 'hitstun' && (target.state !== 'knockdown' || target.onGround)) {
        strike(damage, skill.knockback ?? 17, 0.5, true, skill.hitstun ?? 0.53);
      }
      fighter.velocity.x *= 0.32;
      fighter.velocity.z *= 0.32;
      return true;
    });
    return true;
  }

  if (skill.id === 'core_throw') {
    fighter.velocity.copy(forward).multiplyScalar(1.8).setY(13.5);
    vfx.spawnShockwave(fighter.position, 0x4af3ae, 3.8, 0.3);
    vfx.spawnHitSparks(forwardPosition(0.48, 1.18), 0xa4ffda, 12);
    fighter.onGround = false;
    sound.drill();
    const activeFor = 0.21;
    let swingShown = false;
    const timeline = new AttackTimeline([{ id: 'rising_point', at: 0, weight: 1, activeFor }],
      risingContact, risingContact + activeFor);
    context.schedule(timeline, () => {
      if (!swingShown) {
        vfx.spawnSlashArc(forwardPosition(0.8, 2.2), fighter.yaw, skill.color, 2.0);
        swingShown = true;
      }
      const remaining = Math.max(0, skill.recovery - (fighter.skillElapsed - fighter.skillStartup));
      const result = strike(damage, 4.2, 16.5, false, Math.max(0.68, remaining + 0.2));
      if (result === 'hit') {
        vfx.spawnHitSparks(forwardPosition(1.3, 2.0), 0xb2fff0, 13);
        fighter.addSpiralPower(1, callbacks);
      }
      return result !== 'miss';
    });
    return true;
  }

  if (skill.id === 'spiral_boomerang') {
    sound.drill();
    const contacts = [screenContact, 0.3, 0.49, 0.68, 0.87].map((at, index) => ({
      id: 'grind_' + index, at: at / 0.87, weight: index === 4 ? 2 : 1,
    }));
    context.schedule(new AttackTimeline(contacts, 0, 0.87), (event) => {
      vfx.spawnSlashArc(forwardPosition(1.28, 1.45), fighter.yaw + (event.budgetStart % 0.3) * 1.8, skill.color, 1.12);
      const result = strike(impactPortion(damage, event), event.dominant ? skill.knockback ?? 11 : 1.2,
        0, event.dominant, event.dominant ? skill.hitstun ?? 0.25 : 0.25);
      return result !== 'parried';
    });
    return true;
  }

  return false;
}

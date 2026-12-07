import * as THREE from 'three';
import { ActionState, type ComboPoseKey } from '../../types';
import { FighterRig } from '../models';
import { easeInOutCubic, easeOutBack } from '../../rendering/techArt';
import type { GroundGait } from '../../combat/locomotion';
import { animateComboPose } from '../comboPose';

export interface FighterAnimContext {
  state: ActionState;
  gait?: GroundGait;
  elapsed: number;
  awakened: boolean;
  comboStep: number;
  comboRoute: 'neutral' | 'up' | 'down';
  attackElapsed: number;
  attackStartup: number;
  attackDuration: number;
  attackPoses?: readonly ComboPoseKey[];
  activeSkillId: string;
  skillElapsed: number;
  skillStartup: number;
  bisentoSpinning: boolean;
  bisentoQuakeStage2: boolean;
}

function damp(current: number, target: number, rate: number, dt: number): number {
  const a = 1 - Math.exp(-rate * dt);
  return current + (target - current) * a;
}

function dampRot(obj: THREE.Object3D, tx: number, ty: number, tz: number, rate: number, dt: number) {
  const a = 1 - Math.exp(-rate * dt);
  obj.rotation.x += (tx - obj.rotation.x) * a;
  obj.rotation.y += (ty - obj.rotation.y) * a;
  obj.rotation.z += (tz - obj.rotation.z) * a;
}

/**
 * Senior 3-Axis Procedural Animation Handler for BARBA BRANCA (Edward Newgate).
 * Inspired by One Piece: Burning Blood, Pirate Warriors 4 & Bounty Rush:
 * - Sovereign upright Yonko stance with Murakumogiri planted vertically at his side
 * - Heavy, deliberate giant stride with weapon carried diagonally
 * - Two-handed diagonal Bisento fortress guard
 * - 4 distinct M1 animations:
 *   1) Wide Right-to-Left Horizontal Murakumogiri Cleave
 *   2) Reverse Diagonal Rising Slash
 *   3) Left-Handed Gura-Gura Air-Shatter Quake Punch (with live Quake bubble!)
 *   4) Two-Handed Guillotine Smash / Tectonic Ground Slam / Rising Quake Uppercut
 * - Dedicated Marineford choreography for all 8 skills + Awakening + 2-stage Ultimate!
 */
export function animateWhitebeardRig(rig: FighterRig, ctx: FighterAnimContext, dt: number) {
  const t = ctx.elapsed;
  const {
    body,
    head,
    leftArm,
    leftForearm,
    rightArm,
    rightForearm,
    leftLeg,
    leftShin,
    rightLeg,
    rightShin,
    weapon,
    quakeFists,
  } = rig;

  let showLeftQuake = ctx.awakened;
  let showRightQuake = ctx.awakened;

  // Priority override: Continuous 360° Murakumogiri Hurricane Spin!
  if (ctx.bisentoSpinning) {
    body.position.y = damp(body.position.y, -0.1, 16, dt);
    body.rotation.x = damp(body.rotation.x, 0.14, 16, dt);
    body.rotation.z = damp(body.rotation.z, -0.08, 16, dt);
    // body.rotation.y is spun continuously in Fighter.update / updateGuestVisuals
    dampRot(head, -0.06, 0, 0, 16, dt);
    // Extend right arm horizontally so the Bisento sweeps a massive lethal circle!
    dampRot(rightArm, -1.48, -0.25, 0.72, 20, dt);
    dampRot(rightForearm, -0.16, 0, -0.12, 20, dt);
    if (weapon) dampRot(weapon, 1.56, 0.1, -1.32, 22, dt);
    // Counter-balance with left arm
    dampRot(leftArm, -1.15, 0.2, -0.78, 18, dt);
    dampRot(leftForearm, -0.65, 0, 0.2, 18, dt);
    dampRot(leftLeg, -0.34, 0, -0.16, 16, dt);
    dampRot(leftShin, 0.62, 0, 0, 16, dt);
    dampRot(rightLeg, 0.34, 0, 0.16, 16, dt);
    dampRot(rightShin, 0.52, 0, 0, 16, dt);
    if (quakeFists && quakeFists.length >= 2) {
      quakeFists[0].visible = showLeftQuake;
      quakeFists[1].visible = true; // Golden/ice tremor aura on spinning blade hand
    }
    return;
  }

  if (ctx.gait) {
    const { forwardStride: stride, sideStride, forwardLean, sideLean, bounce } = ctx.gait;

    body.position.y = damp(body.position.y, -0.07 + bounce * 0.09, 16, dt);
    dampRot(body, 0.06 + forwardLean * 0.10, -stride * 0.18, stride * 0.045 - sideLean * 0.10, 16, dt);
    dampRot(head, -0.1, stride * 0.14, 0, 16, dt);

    dampRot(leftLeg, stride * 0.68, 0, -0.08 - sideStride * 0.25, 18, dt);
    dampRot(rightLeg, -stride * 0.68, 0, 0.08 - sideStride * 0.25, 18, dt);
    dampRot(leftShin, Math.max(0.14, -stride * 0.72 + 0.34), 0, 0, 18, dt);
    dampRot(rightShin, Math.max(0.14, stride * 0.72 + 0.34), 0, 0, 18, dt);

    // Left arm swings powerfully; Right arm carries heavy Murakumogiri low & angled behind-side
    dampRot(leftArm, -0.22 - stride * 0.58, 0, -0.22, 16, dt);
    dampRot(leftForearm, -0.88, 0, 0.12, 16, dt);

    dampRot(rightArm, 0.16 + stride * 0.2, 0.1, 0.3, 16, dt);
    dampRot(rightForearm, -0.68, 0, -0.12, 16, dt);
    if (weapon) dampRot(weapon, 1.28, 0.18, -0.34, 16, dt);
  } else if (ctx.state === 'dash') {
    // Unstoppable Yonko Shoulder Charge — chest forward, left quake fist leading, Bisento trailing to cleave!
    body.position.y = damp(body.position.y, -0.14, 20, dt);
    dampRot(body, 0.38, 0.38, -0.08, 20, dt);
    dampRot(head, -0.24, -0.34, 0, 20, dt);

    dampRot(leftArm, -0.92, 0.18, -0.24, 20, dt);
    dampRot(leftForearm, -1.18, 0, 0.35, 20, dt);
    dampRot(rightArm, 0.62, -0.15, 0.36, 20, dt);
    dampRot(rightForearm, -0.42, 0, -0.1, 20, dt);
    if (weapon) dampRot(weapon, 1.52, 0.12, -0.28, 20, dt);

    dampRot(leftLeg, -0.52, 0, -0.12, 20, dt);
    dampRot(leftShin, 0.88, 0, 0, 20, dt);
    dampRot(rightLeg, 0.58, 0, 0.12, 20, dt);
    dampRot(rightShin, 0.52, 0, 0, 20, dt);
  } else if (ctx.state === 'jump') {
    // Airborne Titan Pose — knees tucked powerfully, Bisento poised overhead-side
    body.position.y = damp(body.position.y, 0.0, 14, dt);
    dampRot(body, 0.08, 0.16, 0, 14, dt);
    dampRot(head, 0.06, -0.14, 0, 14, dt);

    dampRot(leftArm, -0.75, 0, -0.38, 14, dt);
    dampRot(leftForearm, -0.95, 0, 0.15, 14, dt);
    dampRot(rightArm, -0.95, 0, 0.34, 14, dt);
    dampRot(rightForearm, -0.55, 0, -0.12, 14, dt);
    if (weapon) dampRot(weapon, 1.05, 0.1, -0.26, 14, dt);

    dampRot(leftLeg, -0.52, 0, -0.12, 14, dt);
    dampRot(leftShin, 0.92, 0, 0, 14, dt);
    dampRot(rightLeg, -0.22, 0, 0.12, 14, dt);
    dampRot(rightShin, 0.68, 0, 0, 14, dt);
  } else if (ctx.state === 'block') {
    // Immovable Two-Handed Diagonal Bisento Guard across torso!
    body.position.y = damp(body.position.y, -0.14, 20, dt);
    dampRot(body, -0.05, 0.14, 0, 20, dt);
    dampRot(head, 0.05, -0.12, 0, 20, dt);

    dampRot(rightArm, -0.92, -0.15, 0.22, 22, dt);
    dampRot(rightForearm, -0.78, 0, -0.18, 22, dt);
    // Positive Z tilts the Bisento shaft INWARD (-X) diagonally across his chest so the left hand grips the upper pole!
    if (weapon) dampRot(weapon, 1.32, -0.15, 0.88, 22, dt);

    // Left hand reaches up & across to brace the upper shaft of Murakumogiri!
    dampRot(leftArm, -1.28, -0.18, 0.34, 22, dt);
    dampRot(leftForearm, -0.82, 0, 0.22, 22, dt);

    dampRot(leftLeg, -0.44, 0, -0.18, 20, dt);
    dampRot(leftShin, 0.8, 0, 0, 20, dt);
    dampRot(rightLeg, 0.36, 0, 0.18, 20, dt);
    dampRot(rightShin, 0.62, 0, 0, 20, dt);
  } else if (ctx.state === 'attack' && ctx.attackPoses?.length) {
    animateComboPose(rig, ctx.attackPoses, ctx.attackElapsed, ctx.attackStartup, ctx.attackDuration, dt, 48);
    dampRot(head, -body.rotation.x * 0.45, -body.rotation.y * 0.64, 0, 24, dt);
    showLeftQuake ||= ctx.comboStep >= 3;
    showRightQuake ||= ctx.comboStep === 4;
  } else if (ctx.state === 'attack') {
    const inStartup = ctx.attackElapsed < ctx.attackStartup;
    const rawW = Math.min(1, ctx.attackElapsed / Math.max(0.05, ctx.attackStartup));
    const w = easeInOutCubic(rawW);
    const rawA = Math.min(
      1,
      Math.max(0, ctx.attackElapsed - ctx.attackStartup) /
      Math.max(0.08, ctx.attackDuration - ctx.attackStartup)
    );
    const a = Math.min(1.14, easeOutBack(rawA));

    if (ctx.comboStep === 1) {
      // === HIT 1: WIDE HORIZONTAL MURAKUMOGIRI CLEAVE (Right -> Left) ===
      if (inStartup) {
        body.position.y = damp(body.position.y, -0.08 - 0.05 * w, 22, dt);
        dampRot(body, -0.14 * w, -1.18 * w, -0.08 * w, 24, dt);
        dampRot(head, 0.08 * w, 0.95 * w, 0, 24, dt);
        dampRot(rightArm, -1.32 * w - 0.28 * (1 - w), -0.45 * w, 0.82 * w + 0.24 * (1 - w), 24, dt);
        dampRot(rightForearm, -0.35, 0, -0.15, 24, dt);
        if (weapon) dampRot(weapon, 1.52, 0.15, -1.12 * w, 24, dt);
        dampRot(leftArm, -0.55, 0, -0.38, 20, dt);
        dampRot(leftForearm, -0.95, 0, 0.15, 20, dt);
        dampRot(leftLeg, -0.42, 0, -0.16, 20, dt);
        dampRot(leftShin, 0.68, 0, 0, 20, dt);
        dampRot(rightLeg, 0.36, 0, 0.18, 20, dt);
        dampRot(rightShin, 0.48, 0, 0, 20, dt);
      } else {
        body.position.y = damp(body.position.y, -0.14, 24, dt);
        dampRot(body, 0.26, 1.12 * a, 0.1, 24, dt);
        dampRot(head, -0.14, -0.88 * a, 0, 24, dt);
        dampRot(rightArm, -1.38, 0.52 * a, -0.52 * a, 26, dt);
        dampRot(rightForearm, -0.18, 0, -0.22, 26, dt);
        if (weapon) dampRot(weapon, 1.62, -0.1, -1.24, 26, dt);
        dampRot(leftArm, -0.45, -0.25, -0.55, 22, dt);
        dampRot(leftForearm, -1.05, 0, 0.15, 22, dt);
        dampRot(leftLeg, -0.52, 0, -0.18, 22, dt);
        dampRot(leftShin, 0.78, 0, 0, 22, dt);
        dampRot(rightLeg, 0.48, 0, 0.18, 22, dt);
        dampRot(rightShin, 0.38, 0, 0, 22, dt);
      }
    } else if (ctx.comboStep === 2) {
      // === HIT 2: REVERSE DIAGONAL RISING SLASH (Low-Left -> High-Right) ===
      if (inStartup) {
        body.position.y = damp(body.position.y, -0.16, 22, dt);
        dampRot(body, 0.24 * w, 1.05 * w, 0.1 * w, 24, dt);
        dampRot(head, -0.14 * w, -0.85 * w, 0, 24, dt);
        dampRot(rightArm, -0.92, 0.48 * w, -0.58 * w, 24, dt);
        dampRot(rightForearm, -0.52, 0, -0.25, 24, dt);
        if (weapon) dampRot(weapon, 1.48, -0.2, -0.95, 24, dt);
        dampRot(leftArm, -0.65, 0, -0.42, 20, dt);
        dampRot(leftForearm, -0.9, 0, 0.2, 20, dt);
        dampRot(leftLeg, -0.48, 0, -0.18, 20, dt);
        dampRot(leftShin, 0.76, 0, 0, 20, dt);
        dampRot(rightLeg, 0.42, 0, 0.16, 20, dt);
        dampRot(rightShin, 0.46, 0, 0, 20, dt);
      } else {
        body.position.y = damp(body.position.y, -0.04, 24, dt);
        dampRot(body, -0.18, -1.08 * a, -0.12, 24, dt);
        dampRot(head, 0.12, 0.85 * a, 0, 24, dt);
        dampRot(rightArm, -2.02, -0.42 * a, 0.74 * a, 26, dt);
        dampRot(rightForearm, -0.16, 0, 0.1, 26, dt);
        if (weapon) dampRot(weapon, 1.32, 0.22, 0.42, 26, dt);
        dampRot(leftArm, -0.52, 0, -0.48, 22, dt);
        dampRot(leftForearm, -1.0, 0, 0.15, 22, dt);
        dampRot(leftLeg, 0.32, 0, -0.16, 22, dt);
        dampRot(leftShin, 0.46, 0, 0, 22, dt);
        dampRot(rightLeg, -0.46, 0, 0.18, 22, dt);
        dampRot(rightShin, 0.72, 0, 0, 22, dt);
      }
    } else if (ctx.comboStep === 3) {
      // === HIT 3: ICONIC LEFT-HANDED GURA-GURA AIR-CRACK PUNCH! ===
      showLeftQuake = true;
      if (inStartup) {
        // Deep left-shoulder coil while holding Bisento swept behind in right hand!
        body.position.y = damp(body.position.y, -0.14, 22, dt);
        dampRot(body, -0.12 * w, 1.18 * w, 0.08 * w, 24, dt);
        dampRot(head, 0.08 * w, -0.96 * w, 0, 24, dt);
        dampRot(leftArm, 0.42 * w, -0.2 * w, -0.58 * w, 24, dt);
        dampRot(leftForearm, -1.62 * w - 0.7 * (1 - w), 0, 0.22, 24, dt);
        dampRot(rightArm, 0.36, 0.15, 0.38, 20, dt);
        dampRot(rightForearm, -0.52, 0, -0.12, 20, dt);
        if (weapon) dampRot(weapon, 1.38, 0.15, -0.25, 20, dt);
        dampRot(leftLeg, 0.38, 0, -0.18, 20, dt);
        dampRot(leftShin, 0.55, 0, 0, 20, dt);
        dampRot(rightLeg, -0.46, 0, 0.18, 20, dt);
        dampRot(rightShin, 0.76, 0, 0, 20, dt);
      } else {
        // Thunderous straight left Quake Fist shattering the air directly ahead!
        body.position.y = damp(body.position.y, -0.16, 26, dt);
        dampRot(body, 0.3, -0.96 * a, -0.1, 26, dt);
        dampRot(head, -0.18, 0.82 * a, 0, 26, dt);
        dampRot(leftArm, -1.6, 0.12, 0.14 * a, 30, dt);
        dampRot(leftForearm, -0.08, 0, 0, 30, dt);
        dampRot(rightArm, 0.55, 0.2, 0.42, 24, dt);
        dampRot(rightForearm, -0.6, 0, -0.15, 24, dt);
        if (weapon) dampRot(weapon, 1.48, 0.18, -0.3, 24, dt);
        dampRot(leftLeg, -0.56, 0, -0.18, 24, dt);
        dampRot(leftShin, 0.82, 0, 0, 24, dt);
        dampRot(rightLeg, 0.48, 0, 0.18, 24, dt);
        dampRot(rightShin, 0.42, 0, 0, 24, dt);
      }
    } else {
      // === HIT 4 (FINISHER): OVERHEAD GUILLOTINE / SKY UPPERCUT / TECTONIC SLAM ===
      showLeftQuake = true;
      showRightQuake = true;
      if (inStartup) {
        // Tower high raising Murakumogiri overhead with BOTH massive arms!
        body.position.y = damp(body.position.y, 0.06 * w, 22, dt);
        dampRot(body, -0.34 * w, -0.42 * w, 0, 22, dt);
        dampRot(head, 0.22 * w, 0.35 * w, 0, 22, dt);
        dampRot(rightArm, -2.88 * w - 0.3 * (1 - w), 0, 0.18, 24, dt);
        dampRot(rightForearm, -0.32, 0, -0.18, 24, dt);
        if (weapon) dampRot(weapon, 0.52, 0, -0.18, 24, dt);
        dampRot(leftArm, -2.62 * w - 0.3 * (1 - w), 0, 0.22 * w, 24, dt);
        dampRot(leftForearm, -0.42, 0, 0.24, 24, dt);
        dampRot(leftLeg, -0.32, 0, -0.16, 20, dt);
        dampRot(leftShin, 0.58, 0, 0, 20, dt);
        dampRot(rightLeg, 0.36, 0, 0.16, 20, dt);
        dampRot(rightShin, 0.52, 0, 0, 20, dt);
      } else if (ctx.comboRoute === 'up') {
        // Rising Sky-Splitter Uppercut!
        body.position.y = damp(body.position.y, 0.08, 26, dt);
        dampRot(body, -0.32, 0.65 * a, -0.1, 26, dt);
        dampRot(head, 0.18, -0.52 * a, 0, 26, dt);
        dampRot(rightArm, -2.55, 0.2, 0.24, 28, dt);
        dampRot(rightForearm, -0.15, 0, 0, 28, dt);
        if (weapon) dampRot(weapon, 0.85, 0, -0.12, 28, dt);
        dampRot(leftArm, -1.95, 0, -0.35, 24, dt);
        dampRot(leftForearm, -0.5, 0, 0, 24, dt);
        dampRot(leftLeg, -0.38, 0, -0.16, 24, dt);
        dampRot(leftShin, 0.62, 0, 0, 24, dt);
        dampRot(rightLeg, 0.42, 0, 0.16, 24, dt);
        dampRot(rightShin, 0.45, 0, 0, 24, dt);
      } else if (ctx.comboRoute === 'down') {
        // Earth-Crushing Vertical Guillotine Slam!
        body.position.y = damp(body.position.y, -0.3, 28, dt);
        dampRot(body, 0.66, 0.32 * a, 0, 28, dt);
        dampRot(head, -0.36, -0.25 * a, 0, 28, dt);
        dampRot(rightArm, -0.68, 0, -0.12, 30, dt);
        dampRot(rightForearm, -0.18, 0, 0, 30, dt);
        if (weapon) dampRot(weapon, 1.82, 0, -0.08, 30, dt);
        dampRot(leftArm, -0.82, 0, 0.18, 28, dt);
        dampRot(leftForearm, -0.25, 0, 0, 28, dt);
        dampRot(leftLeg, -0.68, 0, -0.2, 26, dt);
        dampRot(leftShin, 1.05, 0, 0, 26, dt);
        dampRot(rightLeg, 0.45, 0, 0.2, 26, dt);
        dampRot(rightShin, 0.72, 0, 0, 26, dt);
      } else {
        // Devastating Marineford Heavy Guillotine Cleave!
        body.position.y = damp(body.position.y, -0.2, 26, dt);
        dampRot(body, 0.44, 0.88 * a, 0.08, 26, dt);
        dampRot(head, -0.24, -0.72 * a, 0, 26, dt);
        dampRot(rightArm, -1.12, 0.22, -0.18, 28, dt);
        dampRot(rightForearm, -0.16, 0, -0.1, 28, dt);
        if (weapon) dampRot(weapon, 1.68, 0, -0.15, 28, dt);
        dampRot(leftArm, -1.25, 0, -0.32, 24, dt);
        dampRot(leftForearm, -0.55, 0, 0.15, 24, dt);
        dampRot(leftLeg, -0.58, 0, -0.18, 24, dt);
        dampRot(leftShin, 0.88, 0, 0, 24, dt);
        dampRot(rightLeg, 0.52, 0, 0.18, 24, dt);
        dampRot(rightShin, 0.46, 0, 0, 24, dt);
      }
    }
  } else if (ctx.state === 'skill') {
    const inStart = ctx.skillElapsed < ctx.skillStartup;
    const id = ctx.activeSkillId;

    if (id === 'air_shatter') {
      // === SHIMA YURASHI (ISLAND SHAKER): Grab BOTH sides of the sky wide apart & wrench the horizon on a tilt! ===
      showLeftQuake = true;
      showRightQuake = true;
      if (inStart) {
        body.position.y = damp(body.position.y, 0.04, 18, dt);
        dampRot(body, -0.24, 0, 0.14, 20, dt);
        dampRot(head, 0.14, 0, -0.1, 20, dt);
        dampRot(leftArm, -2.15, 0, -0.82, 22, dt);
        dampRot(leftForearm, -0.35, 0, 0.1, 22, dt);
        dampRot(rightArm, -2.15, 0, 0.82, 22, dt);
        dampRot(rightForearm, -0.35, 0, -0.1, 22, dt);
        if (weapon) dampRot(weapon, 0.55, 0, -0.35, 22, dt);
      } else {
        // Iconic wide two-handed Marineford horizon-tilt pull (arms spread wide, zero face occlusion!)
        body.position.y = damp(body.position.y, -0.2, 26, dt);
        dampRot(body, 0.26, -0.18, -0.28, 26, dt);
        dampRot(head, -0.14, 0.16, 0.22, 26, dt);
        dampRot(leftArm, -1.25, 0.15, -0.92, 28, dt);
        dampRot(leftForearm, -0.45, 0, 0.15, 28, dt);
        dampRot(rightArm, -1.55, -0.15, 0.88, 28, dt);
        dampRot(rightForearm, -0.42, 0, -0.15, 28, dt);
        if (weapon) dampRot(weapon, 0.82, 0.15, -0.42, 26, dt);
      }
      dampRot(leftLeg, -0.48, 0, -0.2, 20, dt);
      dampRot(leftShin, 0.78, 0, 0, 20, dt);
      dampRot(rightLeg, 0.36, 0, 0.2, 20, dt);
      dampRot(rightShin, 0.58, 0, 0, 20, dt);
    } else if (id === 'seaquake') {
      // === SEAQUAKE: Raise Quake Fist sky-high -> Kneel & punch straight into the arena floor! ===
      showLeftQuake = true;
      if (inStart) {
        body.position.y = damp(body.position.y, 0.05, 18, dt);
        dampRot(body, -0.32, 0.45, 0, 20, dt);
        dampRot(head, 0.2, -0.38, 0, 20, dt);
        dampRot(leftArm, -2.92, 0, -0.24, 22, dt);
        dampRot(leftForearm, -0.28, 0, 0, 22, dt);
        dampRot(rightArm, 0.28, 0, 0.35, 18, dt);
        dampRot(rightForearm, -0.5, 0, -0.1, 18, dt);
        if (weapon) dampRot(weapon, 1.15, 0.1, -0.2, 18, dt);
        dampRot(leftLeg, -0.28, 0, -0.16, 18, dt);
        dampRot(leftShin, 0.52, 0, 0, 18, dt);
        dampRot(rightLeg, 0.32, 0, 0.16, 18, dt);
        dampRot(rightShin, 0.48, 0, 0, 18, dt);
      } else {
        // Deep earth-shattering ground punch!
        body.position.y = damp(body.position.y, -0.42, 28, dt);
        dampRot(body, 0.74, -0.42, -0.08, 28, dt);
        dampRot(head, -0.42, 0.34, 0, 28, dt);
        dampRot(leftArm, -0.82, 0, 0.16, 30, dt);
        dampRot(leftForearm, -0.12, 0, 0, 30, dt);
        dampRot(rightArm, 0.48, 0, 0.38, 24, dt);
        dampRot(rightForearm, -0.45, 0, -0.1, 24, dt);
        if (weapon) dampRot(weapon, 1.4, 0.15, -0.25, 24, dt);
        dampRot(leftLeg, -0.86, 0, -0.18, 26, dt);
        dampRot(leftShin, 1.28, 0, 0, 26, dt);
        dampRot(rightLeg, 0.42, 0, 0.18, 26, dt);
        dampRot(rightShin, 0.88, 0, 0, 26, dt);
      }
    } else if (id === 'conqueror_haki') {
      // === CONQUEROR'S HAKI: Crossed-arm pressure -> Sovereign Yonko Roar! ===
      if (inStart) {
        body.position.y = damp(body.position.y, -0.18, 20, dt);
        dampRot(body, 0.24, 0, 0, 20, dt);
        dampRot(head, 0.18, 0, 0, 20, dt);
        dampRot(leftArm, -1.08, 0, 0.52, 22, dt);
        dampRot(leftForearm, -1.25, 0, 0.3, 22, dt);
        dampRot(rightArm, -1.08, 0, -0.52, 22, dt);
        dampRot(rightForearm, -1.25, 0, -0.3, 22, dt);
        if (weapon) dampRot(weapon, 1.2, 0, -0.6, 20, dt);
      } else {
        body.position.y = damp(body.position.y, 0.04, 26, dt);
        dampRot(body, -0.32, 0, 0, 26, dt);
        dampRot(head, -0.22, 0, 0, 26, dt);
        dampRot(leftArm, -1.28, 0, -1.06, 28, dt);
        dampRot(leftForearm, -0.35, 0, -0.15, 28, dt);
        dampRot(rightArm, -1.28, 0, 1.06, 28, dt);
        dampRot(rightForearm, -0.35, 0, 0.15, 28, dt);
        if (weapon) dampRot(weapon, 0.85, 0, 0.25, 26, dt);
      }
      dampRot(leftLeg, -0.32, 0, -0.2, 20, dt);
      dampRot(leftShin, 0.56, 0, 0, 20, dt);
      dampRot(rightLeg, 0.28, 0, 0.2, 20, dt);
      dampRot(rightShin, 0.48, 0, 0, 20, dt);
    } else if (id === 'triple_tsunami') {
      // === TRIPLE TSUNAMI: Dual Lateral Quake Orbs -> Twin Forward Air-Smash! ===
      showLeftQuake = true;
      showRightQuake = true;
      if (inStart) {
        body.position.y = damp(body.position.y, -0.1, 18, dt);
        dampRot(body, -0.18, 0, 0, 20, dt);
        dampRot(head, 0.1, 0, 0, 20, dt);
        dampRot(leftArm, -1.48, 0, -0.95, 22, dt);
        dampRot(leftForearm, -0.55, 0, 0, 22, dt);
        dampRot(rightArm, -1.48, 0, 0.95, 22, dt);
        dampRot(rightForearm, -0.55, 0, 0, 22, dt);
        if (weapon) dampRot(weapon, 0.95, 0, 0.2, 20, dt);
      } else {
        body.position.y = damp(body.position.y, -0.18, 26, dt);
        dampRot(body, 0.34, 0, 0, 26, dt);
        dampRot(head, -0.2, 0, 0, 26, dt);
        dampRot(leftArm, -1.56, 0, 0.26, 28, dt);
        dampRot(leftForearm, -0.18, 0, 0, 28, dt);
        dampRot(rightArm, -1.56, 0, -0.26, 28, dt);
        dampRot(rightForearm, -0.18, 0, 0, 28, dt);
        if (weapon) dampRot(weapon, 1.45, 0, -0.2, 26, dt);
      }
      dampRot(leftLeg, -0.45, 0, -0.18, 20, dt);
      dampRot(leftShin, 0.74, 0, 0, 20, dt);
      dampRot(rightLeg, 0.38, 0, 0.18, 20, dt);
      dampRot(rightShin, 0.52, 0, 0, 20, dt);
    } else if (id === 'quake_grab') {
      // === SEISMIC GRAB (vs Akainu): Reaching throat-clutch -> Point-blank Quake Crush! ===
      showLeftQuake = true;
      body.position.y = damp(body.position.y, -0.14, 22, dt);
      if (inStart) {
        dampRot(body, 0.18, -0.55, 0, 24, dt);
        dampRot(head, -0.1, 0.45, 0, 24, dt);
        dampRot(leftArm, -1.68, 0, 0.12, 26, dt);
        dampRot(leftForearm, -0.25, 0, 0, 26, dt);
      } else {
        dampRot(body, 0.38, -0.82, -0.08, 26, dt);
        dampRot(head, -0.22, 0.68, 0, 26, dt);
        dampRot(leftArm, -1.42, 0, 0.2, 28, dt);
        dampRot(leftForearm, -0.15, 0, 0, 28, dt);
      }
      dampRot(rightArm, 0.38, 0, 0.36, 20, dt);
      dampRot(rightForearm, -0.52, 0, -0.1, 20, dt);
      if (weapon) dampRot(weapon, 1.35, 0.15, -0.25, 20, dt);
      dampRot(leftLeg, -0.52, 0, -0.18, 22, dt);
      dampRot(leftShin, 0.8, 0, 0, 22, dt);
      dampRot(rightLeg, 0.44, 0, 0.18, 22, dt);
      dampRot(rightShin, 0.48, 0, 0, 22, dt);
    } else if (id === 'bisento_quake_combo') {
      // === 2-STAGE BISENTO CLEAVE -> TECTONIC QUAKE FOLLOW-UP ===
      showLeftQuake = true;
      if (inStart) {
        body.position.y = damp(body.position.y, -0.12, 20, dt);
        dampRot(body, -0.16, -1.1, 0, 22, dt);
        dampRot(rightArm, -1.55, -0.4, 0.75, 22, dt);
        dampRot(rightForearm, -0.35, 0, -0.15, 22, dt);
        if (weapon) dampRot(weapon, 1.5, 0.1, -1.05, 22, dt);
        dampRot(leftArm, 0.3, 0, -0.48, 20, dt);
        dampRot(leftForearm, -1.35, 0, 0.2, 20, dt);
      } else if (ctx.bisentoQuakeStage2) {
        // Stage 1 just swung Bisento across; coiling for Stage 2 Quake!
        body.position.y = damp(body.position.y, -0.14, 24, dt);
        dampRot(body, 0.24, 1.05, 0.08, 26, dt);
        dampRot(rightArm, -1.35, 0.45, -0.48, 26, dt);
        dampRot(rightForearm, -0.2, 0, -0.2, 26, dt);
        if (weapon) dampRot(weapon, 1.6, -0.1, -1.2, 26, dt);
        dampRot(leftArm, 0.38, 0, -0.52, 24, dt);
        dampRot(leftForearm, -1.5, 0, 0.2, 24, dt);
      } else {
        // Stage 2 Quake Fist detonation!
        body.position.y = damp(body.position.y, -0.24, 28, dt);
        dampRot(body, 0.46, -0.95, -0.1, 28, dt);
        dampRot(leftArm, -1.45, 0.1, 0.16, 30, dt);
        dampRot(leftForearm, -0.12, 0, 0, 30, dt);
        dampRot(rightArm, 0.45, 0.15, 0.38, 24, dt);
        dampRot(rightForearm, -0.5, 0, -0.1, 24, dt);
        if (weapon) dampRot(weapon, 1.42, 0.15, -0.28, 24, dt);
      }
      dampRot(head, -0.12, 0, 0, 20, dt);
      dampRot(leftLeg, -0.52, 0, -0.18, 22, dt);
      dampRot(leftShin, 0.82, 0, 0, 22, dt);
      dampRot(rightLeg, 0.46, 0, 0.18, 22, dt);
      dampRot(rightShin, 0.48, 0, 0, 22, dt);
    } else {
      // === DEFAULT / GURA ORB: Coiled Quake Fist -> Straight Shockwave Punch! ===
      showLeftQuake = true;
      if (inStart) {
        body.position.y = damp(body.position.y, -0.12, 20, dt);
        dampRot(body, -0.1, 1.08, 0.06, 22, dt);
        dampRot(head, 0.08, -0.9, 0, 22, dt);
        dampRot(leftArm, 0.38, -0.18, -0.54, 22, dt);
        dampRot(leftForearm, -1.55, 0, 0.2, 22, dt);
        dampRot(rightArm, 0.32, 0.1, 0.34, 20, dt);
        dampRot(rightForearm, -0.48, 0, -0.12, 20, dt);
        if (weapon) dampRot(weapon, 1.25, 0.12, -0.22, 20, dt);
      } else {
        body.position.y = damp(body.position.y, -0.16, 26, dt);
        dampRot(body, 0.28, -0.9, -0.08, 26, dt);
        dampRot(head, -0.16, 0.78, 0, 26, dt);
        dampRot(leftArm, -1.58, 0.1, 0.12, 30, dt);
        dampRot(leftForearm, -0.08, 0, 0, 30, dt);
        dampRot(rightArm, 0.5, 0.18, 0.38, 24, dt);
        dampRot(rightForearm, -0.55, 0, -0.12, 24, dt);
        if (weapon) dampRot(weapon, 1.42, 0.15, -0.28, 24, dt);
      }
      dampRot(leftLeg, -0.5, 0, -0.18, 22, dt);
      dampRot(leftShin, 0.78, 0, 0, 22, dt);
      dampRot(rightLeg, 0.44, 0, 0.18, 22, dt);
      dampRot(rightShin, 0.45, 0, 0, 22, dt);
    }
  } else if (ctx.state === 'awakening') {
    // === "THE ONE PIECE... IS REAL!" — Bisento planted vertically, Left Fist raised to the heavens! ===
    showLeftQuake = true;
    showRightQuake = true;
    body.position.y = damp(body.position.y, 0.04, 18, dt);
    dampRot(body, -0.22, 0.14, 0, 18, dt);
    dampRot(head, -0.18, -0.12, 0, 18, dt);

    dampRot(leftArm, -2.85, 0, -0.28, 22, dt);
    dampRot(leftForearm, -0.22, 0, 0, 22, dt);
    dampRot(rightArm, -0.32, 0, 0.28, 20, dt);
    dampRot(rightForearm, -0.42, 0, -0.12, 20, dt);
    if (weapon) dampRot(weapon, 0.74, 0.12, -0.08, 20, dt);

    dampRot(leftLeg, -0.22, 0, -0.16, 18, dt);
    dampRot(leftShin, 0.36, 0, 0, 18, dt);
    dampRot(rightLeg, 0.22, 0, 0.16, 18, dt);
    dampRot(rightShin, 0.34, 0, 0, 18, dt);
  } else if (ctx.state === 'ultimate') {
    // === CATACLYSM: SPLIT SEA — Phase 1: Horizon-Shattering Dual Quake Arms -> Phase 2: Cataclysm Slam! ===
    showLeftQuake = true;
    showRightQuake = true;
    if (ctx.skillElapsed < 1.1) {
      // Phase 1: Summoning the Twin Tsunamis with colossal spread Quake Fists!
      body.position.y = damp(body.position.y, 0.05, 18, dt);
      dampRot(body, -0.26, 0, 0, 18, dt);
      dampRot(head, 0.14, 0, 0, 18, dt);
      dampRot(leftArm, -1.68, 0, -1.1, 20, dt);
      dampRot(leftForearm, -0.32, 0, 0, 20, dt);
      dampRot(rightArm, -1.68, 0, 1.1, 20, dt);
      dampRot(rightForearm, -0.32, 0, 0, 20, dt);
      if (weapon) dampRot(weapon, 0.58, 0, 0.32, 20, dt);
      dampRot(leftLeg, -0.32, 0, -0.22, 18, dt);
      dampRot(leftShin, 0.56, 0, 0, 18, dt);
      dampRot(rightLeg, 0.28, 0, 0.22, 18, dt);
      dampRot(rightShin, 0.48, 0, 0, 18, dt);
    } else {
      // Phase 2: Crushing the arena to erupt Cataclysm Pillars!
      body.position.y = damp(body.position.y, -0.36, 26, dt);
      dampRot(body, 0.64, 0, 0, 26, dt);
      dampRot(head, -0.36, 0, 0, 26, dt);
      dampRot(leftArm, -0.92, 0, 0.24, 28, dt);
      dampRot(leftForearm, -0.2, 0, 0, 28, dt);
      dampRot(rightArm, -0.92, 0, -0.24, 28, dt);
      dampRot(rightForearm, -0.2, 0, 0, 28, dt);
      if (weapon) dampRot(weapon, 1.65, 0, -0.15, 26, dt);
      dampRot(leftLeg, -0.78, 0, -0.2, 24, dt);
      dampRot(leftShin, 1.18, 0, 0, 24, dt);
      dampRot(rightLeg, 0.44, 0, 0.2, 24, dt);
      dampRot(rightShin, 0.78, 0, 0, 24, dt);
    }
  } else if (ctx.state === 'hitstun' || ctx.state === 'knockdown') {
    // Even in hitstun, Whitebeard never falls on his back (Marineford legend — stays braced or drops to one knee!)
    const isKd = ctx.state === 'knockdown';
    body.position.y = damp(body.position.y, isKd ? -0.32 : -0.14, 18, dt);
    dampRot(body, isKd ? 0.38 : -0.28, -0.18, 0, 18, dt);
    dampRot(head, isKd ? -0.2 : 0.18, 0.15, 0, 18, dt);
    dampRot(leftArm, -0.52, 0, -0.34, 18, dt);
    dampRot(leftForearm, -0.65, 0, 0.15, 18, dt);
    dampRot(rightArm, -0.35, 0, 0.32, 18, dt);
    dampRot(rightForearm, -0.45, 0, -0.1, 18, dt);
    if (weapon) dampRot(weapon, 0.85, 0.1, -0.12, 18, dt);
    dampRot(leftLeg, isKd ? -0.78 : -0.35, 0, -0.15, 18, dt);
    dampRot(leftShin, isKd ? 1.22 : 0.58, 0, 0, 18, dt);
    dampRot(rightLeg, 0.34, 0, 0.15, 18, dt);
    dampRot(rightShin, isKd ? 0.85 : 0.5, 0, 0, 18, dt);
  } else {
    // === SOVEREIGN YONKO IDLE STANCE: Tall, chest proud, Murakumogiri planted upright at right side! ===
    const breath = Math.sin(t * 2.6);
    body.position.y = damp(body.position.y, -0.02 + breath * 0.024, 14, dt);
    dampRot(body, -0.04 + breath * 0.015, 0.18, 0, 14, dt);
    dampRot(head, 0.05, -0.16, 0, 14, dt);

    // Wide, planted titan stance
    dampRot(leftLeg, -0.15, 0, -0.11, 14, dt);
    dampRot(leftShin, 0.24, 0, 0, 14, dt);
    dampRot(rightLeg, 0.15, 0, 0.11, 14, dt);
    dampRot(rightShin, 0.22, 0, 0, 14, dt);

    // Left Quake fist poised powerfully at hip/side
    dampRot(leftArm, -0.22 + breath * 0.035, 0, -0.26, 14, dt);
    dampRot(leftForearm, -0.76, 0.18, 0.18, 14, dt);

    // Right hand gripping the tall vertical shaft of Murakumogiri!
    dampRot(rightArm, -0.28 - breath * 0.02, 0, 0.24, 14, dt);
    dampRot(rightForearm, -0.44, 0, -0.14, 14, dt);
    if (weapon) dampRot(weapon, 0.72, 0.14, -0.08, 14, dt);
  }

  // Dynamic Gura-Gura Quake Bubble visibility & rotation on active fists!
  if (quakeFists && quakeFists.length >= 2) {
    quakeFists[0].visible = showLeftQuake;
    quakeFists[1].visible = showRightQuake;
    if (showLeftQuake) {
      quakeFists[0].rotation.x += dt * 6;
      quakeFists[0].rotation.y += dt * 7;
    }
    if (showRightQuake) {
      quakeFists[1].rotation.x -= dt * 6;
      quakeFists[1].rotation.y += dt * 7;
    }
  }
}

import * as THREE from 'three';
import type { Fighter, CombatCallbacks } from '../fighter';
import type { FighterConfig, SkillDef } from '../types';
import type { Projectile, VfxManager } from '../vfx';
import type { FighterRig } from './rig';

export interface SkillContext {
  self: Fighter;
  opponent: Fighter;
  vfx: VfxManager;
  cb: CombatCallbacks;
  skill: SkillDef;
  damage: number;
  forward: THREE.Vector3;
  spawnPos: THREE.Vector3;
  toOpponent: THREE.Vector3;
}

export interface UltimateContext {
  self: Fighter;
  opponent: Fighter;
  vfx: VfxManager;
  cb: CombatCallbacks;
}

export interface ProjectileUpdateContext {
  dt: number;
  attacker: Fighter;
  target: Fighter;
  vfx: VfxManager;
  cb: CombatCallbacks;
  getPlayerSteerVector: () => THREE.Vector3;
}

export interface FighterSfx {
  awaken?: () => void;
  ultimate?: () => void;
}

export interface FighterDefinition {
  config: FighterConfig;
  buildRig: (scale: number) => FighterRig;
  sfx?: FighterSfx;
  useSkill: (ctx: SkillContext) => void;
  onUltimateStart: (ctx: UltimateContext) => void;
  onUltimateDetonate: (ctx: UltimateContext, damage: number) => void;
  /** Hook executado quando um golpe M1 (básico) acerta o oponente. */
  onMeleeHit?: (
    self: Fighter,
    opponent: Fighter,
    isFinisher: boolean,
    vfx: VfxManager,
    cb: CombatCallbacks
  ) => void;
  /** Permite customizar a condição de disponibilidade do Ultimate (ex: requisitos específicos de combo). */
  canUseUltimate?: (self: Fighter) => boolean;
  /** Returns true if this projectile was fully handled (movement/collision/removal). */
  updateProjectile?: (projectile: Projectile, ctx: ProjectileUpdateContext) => boolean;
  /** Optional vertical body offset for idle/combat hover animation. */
  getBodyHoverOffset?: (elapsed: number, awakened: boolean) => number;
}

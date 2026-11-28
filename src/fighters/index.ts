import { FighterConfig, FighterId } from '../types';
import { FighterRig } from './rig';
import { FighterDefinition } from './types';
import { gojoFighter } from './gojo/gojo';
import { whitebeardFighter } from './whitebeard/whitebeard';
import { simonFighter } from './simon/simon';

export const FIGHTERS: Record<FighterId, FighterDefinition> = {
  gojo: gojoFighter,
  whitebeard: whitebeardFighter,
  simon: simonFighter,
};

export const FIGHTER_CONFIGS: Record<FighterId, FighterConfig> = {
  gojo: gojoFighter.config,
  whitebeard: whitebeardFighter.config,
  simon: simonFighter.config,
};

export const FIGHTER_LIST: FighterConfig[] = [
  gojoFighter.config,
  whitebeardFighter.config,
  simonFighter.config,
];

export function getFighterDef(id: FighterId): FighterDefinition {
  return FIGHTERS[id];
}

export function buildFighterRig(id: FighterId, scale?: number): FighterRig {
  const def = FIGHTERS[id];
  return def.buildRig(scale ?? def.config.scale);
}

export type { FighterRig } from './rig';
export type { FighterDefinition } from './types';

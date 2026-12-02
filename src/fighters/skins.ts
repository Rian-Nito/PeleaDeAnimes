import type { FighterId, FighterSkin } from '../types';

export const SKIN_NAMES: Record<FighterSkin, string> = {
  default: 'Padrão',
  magalhaes: 'Magalhães',
  gojo_glb: 'Gojo 3D',
};

export const ALTERNATE_SKINS: Partial<Record<FighterId, Exclude<FighterSkin, 'default'>>> = {
  whitebeard: 'magalhaes',
  gojo: 'gojo_glb',
};

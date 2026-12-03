import type { FighterId, FighterLoadout, FighterSkin } from '../types';

export const SKIN_NAMES: Record<FighterSkin, string> = {
  default: 'Padrão',
  magalhaes: 'Magalhães',
  gojo_glb: 'Gojo 3D',
};

export const ALTERNATE_SKINS: Partial<Record<FighterId, Exclude<FighterSkin, 'default'>>> = {
  whitebeard: 'magalhaes',
  gojo: 'gojo_glb',
};

export const MAGALHAES_LOADOUT: FighterLoadout = {
  head: 'wb_magal_head', torso: 'wb_magal_torso', body: 'wb_magal_body', weapon: 'wb_magal_weapon',
};

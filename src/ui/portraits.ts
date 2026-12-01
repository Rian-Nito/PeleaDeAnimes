import { FighterId } from '../types';

export const FIGHTER_PORTRAIT_URLS: Record<FighterId, string> = {
  gojo: '/portraits/gojo.png',
  whitebeard: '/portraits/whitebeard.png',
  itadori: '/portraits/itadori.png',
  simon: '/portraits/simon.png',
};

export function getPortraitUrl(fighterId: FighterId): string {
  return FIGHTER_PORTRAIT_URLS[fighterId];
}
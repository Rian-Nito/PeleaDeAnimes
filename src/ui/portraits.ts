import { FighterId } from '../types';

export const FIGHTER_PORTRAIT_URLS: Record<FighterId, string> = {
  gojo: new URL('../../portraits/gojo.png', import.meta.url).href,
  whitebeard: new URL('../../portraits/whitebeard.png', import.meta.url).href,
  itadori: new URL('../../portraits/itadori.png', import.meta.url).href,
  simon: new URL('../../portraits/simon.png', import.meta.url).href,
};

export function getPortraitUrl(fighterId: FighterId): string {
  return FIGHTER_PORTRAIT_URLS[fighterId];
}
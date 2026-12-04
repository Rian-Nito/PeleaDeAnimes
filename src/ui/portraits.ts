import { FighterId, FighterSkin } from '../types';

export const FIGHTER_PORTRAIT_URLS: Record<FighterId, string> = {
  gyro: import.meta.env.BASE_URL + 'portraits/gyro.png',
  sasuke: import.meta.env.BASE_URL + 'portraits/sasuke.png',
  gojo: new URL('../../portraits/gojo.png', import.meta.url).href,
  whitebeard: new URL('../../portraits/whitebeard.png', import.meta.url).href,
  itadori: new URL('../../portraits/itadori.png', import.meta.url).href,
  simon: new URL('../../portraits/simon.png', import.meta.url).href,
};

const WHITEBEARD_MAGALHAES_PORTRAIT_URL = new URL('../../portraits/whitebeard-magalhaes.png', import.meta.url).href;

export function getPortraitUrl(fighterId: FighterId, skin: FighterSkin = 'default'): string {
  if (fighterId === 'whitebeard' && skin === 'magalhaes') {
    return WHITEBEARD_MAGALHAES_PORTRAIT_URL;
  }
  return FIGHTER_PORTRAIT_URLS[fighterId];
}

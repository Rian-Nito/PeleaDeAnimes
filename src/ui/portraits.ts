import { FighterId, FighterSkin } from '../types';

const portraitAsset = (file: string) => `${import.meta.env.BASE_URL}portraits/${file}`;

export const FIGHTER_PORTRAIT_URLS: Record<FighterId, string> = {
  gyro: portraitAsset('gyro.webp'),
  sasuke: portraitAsset('sasuke.webp'),
  gojo: portraitAsset('gojo.webp'),
  whitebeard: portraitAsset('whitebeard.webp'),
  itadori: portraitAsset('itadori.webp'),
  simon: portraitAsset('simon.webp'),
};

const WHITEBEARD_MAGALHAES_PORTRAIT_URL = portraitAsset('whitebeard-magalhaes.webp');

export function getPortraitUrl(fighterId: FighterId, skin: FighterSkin = 'default'): string {
  if (fighterId === 'whitebeard' && skin === 'magalhaes') {
    return WHITEBEARD_MAGALHAES_PORTRAIT_URL;
  }
  return FIGHTER_PORTRAIT_URLS[fighterId];
}

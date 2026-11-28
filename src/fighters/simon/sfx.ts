import { sound } from '../../audio';

export const simonSfx = {
  drill() {
    sound.playTone(260, 540, 0.35, 'sawtooth', 0.15);
    sound.playTone(130, 270, 0.35, 'square', 0.1);
  },

  spiralUpper() {
    sound.launch();
  },

  ultimate() {
    sound.ultimate();
  },

  ultimateDetonate() {
    sound.playTone(95, 28, 0.55, 'sawtooth', 0.28);
    sound.playNoise(0.5, 0.25, 520);
  },
};

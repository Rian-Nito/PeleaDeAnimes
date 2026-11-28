import { sound } from '../../audio';

export const whitebeardSfx = {
  quake() {
    sound.playTone(95, 28, 0.55, 'sawtooth', 0.28);
    sound.playNoise(0.5, 0.25, 520);
  },

  bisento() {
    sound.punch(true);
  },

  ultimate() {
    sound.ultimate();
  },

  ultimateDetonate() {
    this.quake();
  },
};

import { sound } from '../../audio';

export const gojoSfx = {
  energyBeam() {
    sound.playTone(180, 620, 0.45, 'sawtooth', 0.14);
    sound.playNoise(0.45, 0.16, 1500);
  },

  teleport() {
    sound.vanish();
  },

  purple() {
    sound.ultimate();
  },

  blackFlash() {
    // Efeito de faísca preta/Kokusen: impacto grave com estalo de alta voltagem espacial
    sound.playTone(80, 20, 0.5, 'sawtooth', 0.35);
    sound.playTone(550, 80, 0.22, 'square', 0.28);
    sound.playNoise(0.35, 0.3, 3400);
  },

  bluePull() {
    // Som suave de sucção/vácuo de atração sem ruído pesado de explosão
    sound.playTone(380, 160, 0.32, 'sine', 0.18);
    sound.playNoise(0.25, 0.12, 1200);
  },

  pointBlankRed() {
    // Som de detonação concentrada do Vermelho à queima-roupa
    sound.playTone(320, 45, 0.45, 'sawtooth', 0.32);
    sound.playTone(680, 110, 0.3, 'sine', 0.25);
    sound.playNoise(0.4, 0.28, 1900);
  },

  purpleLaserWindup() {
    sound.playTone(330, 880, 0.95, 'sawtooth', 0.22);
    sound.playNoise(0.9, 0.16, 2200);
  },

  purpleLaserFire() {
    // Som estrondoso de quebra de vácuo instantâneo e colapso de ar
    sound.playTone(480, 25, 0.75, 'sawtooth', 0.35);
    sound.playTone(90, 20, 0.85, 'sawtooth', 0.3);
    sound.playNoise(0.85, 0.32, 2800);
  },

  fusionCharging() {
    sound.playTone(280, 720, 0.85, 'sawtooth', 0.25);
    sound.playNoise(0.75, 0.2, 2100);
  },

  hollowPurpleFusion() {
    sound.ultimate();
    sound.playTone(95, 28, 0.55, 'sawtooth', 0.28);
    sound.playNoise(0.5, 0.25, 520);
  },

  ultimate() {
    sound.ultimate();
  },

  ultimateDetonate() {
    this.energyBeam();
  },
};

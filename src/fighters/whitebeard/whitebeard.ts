import * as THREE from 'three';
import { FighterConfig } from '../../types';
import { FighterDefinition, SkillContext, UltimateContext } from '../types';
import { buildWhitebeardRig } from './model';
import { whitebeardSfx } from './sfx';

const WHITEBEARD_CONFIG: FighterConfig = {
  id: 'whitebeard',
  name: 'BARBA BRANCA',
  anime: 'One Piece',
  title: 'O Homem Mais Forte do Mundo',
  tagline: 'Poder sísmico da Gura Gura no Mi, alcance colossal e força brutal.',
  primaryColor: '#e2e8f0',
  secondaryColor: '#f59e0b',
  accentHex: 0xbae6fd,
  secondaryHex: 0xf59e0b,
  maxHp: 1220,
  moveSpeed: 11.2,
  scale: 1.28,
  attackDamage: 44,
  attackRange: 4.6,
  skills: [
    {
      id: 'gura_punch',
      name: 'Soco Sísmico',
      cooldown: 5.0,
      damage: 105,
      range: 14,
      description: 'Quebra o ar criando onda de choque devastadora.',
      color: 0xbae6fd,
    },
    {
      id: 'bisento',
      name: 'Corte Murakumogiri',
      cooldown: 6.0,
      damage: 110,
      range: 18,
      description: 'Arco sísmico de energia com sua lâmina gigante.',
      color: 0xfbbf24,
    },
    {
      id: 'seaquake',
      name: 'Terremoto',
      cooldown: 8.0,
      damage: 125,
      range: 16,
      description: 'Esmaga o chão lançando ondas sísmicas em área.',
      color: 0x7dd3fc,
    },
    {
      id: 'air_shatter',
      name: 'Quebra do Ar',
      cooldown: 10.5,
      damage: 160,
      range: 24,
      description: 'Agarra o espaço e detona fratura sísmica no alvo.',
      color: 0xffffff,
    },
  ],
  awakening: {
    name: 'HAKI DO REI + GURA MÁXIMA',
    quote: '"GUARARARA! O ONE PIECE... EXISTE!"',
    duration: 16,
    speedMult: 1.18,
    damageMult: 1.38,
    cooldownMult: 0.72,
    colorHex: 0xf59e0b,
  },
  ultimate: {
    name: 'CATACLISMO: MAR PARTIDO',
    shortName: 'Cataclismo',
    quote: '"Eu vou afundar esta arena inteira! GUARARARA!"',
    damage: 350,
    duration: 3.5,
    colorHex: 0x38bdf8,
  },
};

export const whitebeardFighter: FighterDefinition = {
  config: WHITEBEARD_CONFIG,
  buildRig: buildWhitebeardRig,
  sfx: {
    ultimate: () => whitebeardSfx.ultimate(),
  },

  useSkill({ self, opponent, vfx, cb, skill, damage, spawnPos, toOpponent }: SkillContext) {
    switch (skill.id) {
      case 'gura_punch': {
        whitebeardSfx.quake();
        vfx.spawnQuakeCrack(spawnPos, 3.8);
        vfx.spawnShockwave(self.position, 0xbae6fd, 9, 0.5);
        cb.onShake(0.6);
        if (self.position.distanceTo(opponent.position) <= skill.range) {
          const dir = opponent.position.clone().sub(self.position).normalize();
          dir.y = 0.28;
          opponent.receiveHit(self, damage, dir.multiplyScalar(26), true, vfx, cb);
        }
        break;
      }
      case 'bisento': {
        whitebeardSfx.bisento();
        vfx.spawnSlashArc(spawnPos, self.yaw, 0xfbbf24, 4.6);
        vfx.spawnProjectile({
          ownerId: self.slotIndex,
          position: spawnPos,
          velocity: toOpponent.multiplyScalar(31),
          radius: 2.1,
          damage,
          knockback: 20,
          maxAge: 1.1,
          color: 0xfbbf24,
          kind: 'slash',
        });
        break;
      }
      case 'seaquake': {
        whitebeardSfx.quake();
        vfx.spawnShockwave(self.position, 0x7dd3fc, 15, 0.7);
        vfx.spawnQuakeCrack(self.position.clone().add(new THREE.Vector3(0, 0.8, 0)), 5.5);
        cb.onShake(0.75);
        if (self.position.distanceTo(opponent.position) <= skill.range) {
          const dir = opponent.position.clone().sub(self.position).normalize();
          dir.y = 0.65;
          opponent.receiveHit(self, damage, dir.multiplyScalar(22), true, vfx, cb);
        }
        break;
      }
      case 'air_shatter': {
        whitebeardSfx.quake();
        self.stateTimer = 0.55;
        const targetPos = opponent.position.clone().add(new THREE.Vector3(0, 1.5, 0));
        vfx.spawnQuakeCrack(targetPos, 5.2);
        vfx.spawnShockwave(opponent.position, 0xffffff, 11, 0.6);
        cb.onShake(0.8);
        if (self.position.distanceTo(opponent.position) <= skill.range) {
          const dir = opponent.position.clone().sub(self.position).normalize();
          dir.y = 0.4;
          opponent.receiveHit(self, damage, dir.multiplyScalar(28), true, vfx, cb);
        }
        break;
      }
    }
  },

  onUltimateStart({ self, vfx }: UltimateContext) {
    vfx.spawnQuakeCrack(self.position.clone().add(new THREE.Vector3(0, 3, 0)), 6);
    vfx.spawnShockwave(self.position, 0x38bdf8, 16, 0.9);
  },

  onUltimateDetonate({ opponent, vfx }: UltimateContext) {
    whitebeardSfx.ultimateDetonate();
    vfx.spawnCataclysmPillars(opponent.position);
  },
};

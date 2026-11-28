import * as THREE from 'three';
import { FighterConfig } from '../../types';
import { FighterDefinition, SkillContext, UltimateContext } from '../types';
import { buildSimonRig } from './model';
import { simonSfx } from './sfx';

const SIMON_CONFIG: FighterConfig = {
  id: 'simon',
  name: 'SIMON',
  anime: 'Tengen Toppa Gurren Lagann',
  title: 'Perfurador dos Céus',
  tagline: 'Velocidade explosiva, brocas de Energia Espiral e Giga Drill Break.',
  primaryColor: '#10b981',
  secondaryColor: '#ef4444',
  accentHex: 0x10b981,
  secondaryHex: 0xef4444,
  maxHp: 1050,
  moveSpeed: 14.2,
  scale: 0.96,
  attackDamage: 35,
  attackRange: 3.7,
  skills: [
    {
      id: 'drill_rush',
      name: 'Avanço Perfurador',
      cooldown: 4.8,
      damage: 85,
      range: 18,
      description: 'Investida espiral em alta velocidade com broca gigante.',
      color: 0x10b981,
    },
    {
      id: 'core_throw',
      name: 'Lançamento Espiral',
      cooldown: 5.5,
      damage: 85,
      range: 26,
      description: 'Dispara brocas giratórias de energia espiral.',
      color: 0x34d399,
    },
    {
      id: 'spiral_upper',
      name: 'Gancho Espiral',
      cooldown: 6.5,
      damage: 100,
      range: 12,
      description: 'Uppercut giratório que lança o oponente aos céus.',
      color: 0xf43f5e,
    },
    {
      id: 'drill_barrage',
      name: 'Chuva de Brocas',
      cooldown: 10.0,
      damage: 155,
      range: 24,
      description: 'Invoca múltiplas brocas gigantes emergindo do chão.',
      color: 0x059669,
    },
  ],
  awakening: {
    name: 'ENERGIA ESPIRAL MÁXIMA',
    quote: '"A minha broca é a broca que vai perfurar os céus!"',
    duration: 16,
    speedMult: 1.32,
    damageMult: 1.35,
    cooldownMult: 0.62,
    colorHex: 0x10b981,
  },
  ultimate: {
    name: 'GIGA DRILL BREAK!',
    shortName: 'Giga Drill Break',
    quote: '"QUEM VOCÊ PENSA QUE EU SOU?! GIGA DRILL BREAK!!"',
    damage: 360,
    duration: 3.6,
    colorHex: 0x10b981,
  },
};

export const simonFighter: FighterDefinition = {
  config: SIMON_CONFIG,
  buildRig: buildSimonRig,
  sfx: {
    ultimate: () => simonSfx.ultimate(),
  },

  useSkill({ self, opponent, vfx, cb, skill, damage, forward, spawnPos, toOpponent }: SkillContext) {
    switch (skill.id) {
      case 'drill_rush': {
        simonSfx.drill();
        self.velocity.x = forward.x * 38;
        self.velocity.z = forward.z * 38;
        self.invulnTimer = 0.25;
        vfx.spawnAfterimage(self.position, self.yaw, 0x10b981);
        vfx.spawnProjectile({
          ownerId: self.slotIndex,
          position: spawnPos,
          velocity: toOpponent.multiplyScalar(32),
          radius: 1.4,
          damage,
          knockback: 18,
          maxAge: 0.75,
          color: 0x10b981,
          kind: 'drill',
        });
        break;
      }
      case 'core_throw': {
        simonSfx.drill();
        for (let i = -1; i <= 1; i++) {
          const spreadDir = toOpponent.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.14);
          vfx.spawnProjectile({
            ownerId: self.slotIndex,
            position: spawnPos,
            velocity: spreadDir.multiplyScalar(34),
            radius: 0.9,
            damage: Math.round(damage * 0.52),
            knockback: 10,
            maxAge: 1.2,
            color: 0x34d399,
            kind: 'drill',
          });
        }
        break;
      }
      case 'spiral_upper': {
        simonSfx.spiralUpper();
        self.velocity.y = 18;
        self.velocity.x = forward.x * 14;
        self.velocity.z = forward.z * 14;
        self.onGround = false;
        vfx.spawnShockwave(self.position, 0x10b981, 6, 0.45);
        if (self.position.distanceTo(opponent.position) <= skill.range) {
          opponent.receiveHit(self, damage, new THREE.Vector3(forward.x * 7, 23, forward.z * 7), true, vfx, cb);
        }
        break;
      }
      case 'drill_barrage': {
        simonSfx.drill();
        self.stateTimer = 0.52;
        vfx.spawnGroundDrills(opponent.position, 0x10b981, 7);
        vfx.spawnShockwave(opponent.position, 0x34d399, 9, 0.55);
        cb.onShake(0.6);
        if (self.position.distanceTo(opponent.position) <= skill.range) {
          opponent.receiveHit(self, damage, new THREE.Vector3(0, 19, 0), true, vfx, cb);
        }
        break;
      }
    }
  },

  onUltimateStart({ self, opponent, vfx }: UltimateContext) {
    self.velocity.y = 14;
    self.onGround = false;
    const topPos = self.position.clone().add(new THREE.Vector3(0, 10, 0));
    vfx.spawnGigaDrill(topPos, opponent.position.clone().add(new THREE.Vector3(0, 1.5, 0)));
  },

  onUltimateDetonate({ opponent, vfx }: UltimateContext) {
    simonSfx.ultimateDetonate();
    vfx.spawnShockwave(opponent.position, 0x10b981, 24, 1.1);
    vfx.spawnHitSparks(opponent.position.clone().add(new THREE.Vector3(0, 2, 0)), 0x34d399, 34);
  },
};

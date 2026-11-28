import * as THREE from 'three';
import { FighterConfig } from '../../types';
import { FighterDefinition, ProjectileUpdateContext, SkillContext, UltimateContext } from '../types';
import { Projectile } from '../../vfx';
import { buildGojoRig } from './model';
import { gojoSfx } from './sfx';

// Flags de progresso de ativação do Vazio Ilimitado por Gojo (slot 0 = P1, slot 1 = P2)
// Requisitos: acertar 1 Kokusen (Black Flash no M1 do Awakening) + qualquer Vazio Roxo (Nuke ou Laser)
const gojoUltRequirements: Record<number, { hitPurple: boolean; hitBlackFlash: boolean }> = {
  0: { hitPurple: false, hitBlackFlash: false },
  1: { hitPurple: false, hitBlackFlash: false },
};
const GOJO_CONFIG: FighterConfig = {
  id: 'gojo',
  name: 'GOJO SATORU',
  anime: 'Jujutsu Kaisen',
  title: 'O Feiticeiro Mais Forte',
  tagline: 'Controle espacial, teleporte, Vazio Roxo e Expansão de Domínio.',
  primaryColor: '#38bdf8',
  secondaryColor: '#a855f7',
  accentHex: 0x38bdf8,
  secondaryHex: 0xa855f7,
  maxHp: 1000,
  moveSpeed: 13.5,
  scale: 1.0,
  attackDamage: 32,
  attackRange: 3.7,
  skills: [
    {
      id: 'blue',
      name: 'Azul (Atração)',
      cooldown: 5.0,
      damage: 0,
      range: 22,
      description: 'Puxa o oponente instantaneamente para perto de você (sem causar dano).',
      color: 0x38bdf8,
    },
    {
      id: 'red',
      name: 'Vermelho',
      cooldown: 5.5,
      damage: 95,
      range: 26,
      description: 'Disparo repulsivo. Acertar no Azul detona Vazio Roxo!',
      color: 0xf43f5e,
    },
    {
      id: 'teleport',
      name: 'Infinito / Teleporte',
      cooldown: 4.5,
      damage: 65,
      range: 24,
      description: 'Teleporta atrás do alvo com golpe de Azul para estender combo.',
      color: 0x818cf8,
    },
    {
      id: 'purple',
      name: 'Vazio Roxo',
      cooldown: 10.5,
      damage: 165,
      range: 34,
      description: 'Massa imaginária destrutiva disparada em linha reta.',
      color: 0xa855f7,
    },
  ],
  awakening: {
    name: 'SEIS OLHOS DESPERTOS',
    quote: '"Entre o céu e a terra, eu sou o único honrado."',
    duration: 16,
    speedMult: 1.28,
    damageMult: 1.32,
    cooldownMult: 0.6,
    colorHex: 0x38bdf8,
    skills: [
      {
        id: 'blue',
        name: 'Azul (Controle)',
        cooldown: 6.5,
        damage: 25,
        range: 26,
        description: 'Orbe controlável no ar e armadilha de atração contínua.',
        color: 0x38bdf8,
      },
      {
        id: 'red',
        name: 'Vermelho',
        cooldown: 4.5,
        damage: 110,
        range: 28,
        description: 'Disparo repulsivo. Acertar no Azul detona Vazio Roxo!',
        color: 0xf43f5e,
      },
      {
        id: 'teleport',
        name: 'Infinito / Teleporte',
        cooldown: 3.8,
        damage: 75,
        range: 24,
        description: 'Teleporta nas costas (chão) ou dispara Vermelho aéreo que esmaga no chão!',
        color: 0x818cf8,
      },
      {
        id: 'purple',
        name: 'Vazio Roxo (Laser)',
        cooldown: 9.0,
        damage: 200,
        range: 40,
        description: 'Windup de 1s expelindo massa imaginária instantânea com rastro de aniquilação.',
        color: 0xa855f7,
      },
    ],
  },
  ultimate: {
    name: 'EXPANSÃO DE DOMÍNIO: VAZIO ILIMITADO',
    shortName: 'Vazio Ilimitado',
    quote: '"Expansão de Domínio... Vazio Ilimitado."',
    damage: 0,
    duration: 5.5,
    colorHex: 0x6366f1,
  },
};

function updateBlueOrb(p: Projectile, ctx: ProjectileUpdateContext) {
  const { dt, attacker, target, vfx, cb, getPlayerSteerVector } = ctx;

  const targetCenter = target.position.clone().add(new THREE.Vector3(0, 1.5, 0));

  // Fase 1: Controlável nos primeiros controlTime segundos (ex: 1.5s)
  if (p.controlTime !== undefined && p.age < p.controlTime) {
    const steerSpeed = 19;
    if (p.ownerId === 0) {
      const steer = getPlayerSteerVector();
      if (steer.lengthSq() > 0.01) {
        steer.normalize().multiplyScalar(steerSpeed);
        p.velocity.lerp(steer, Math.min(1, dt * 8));
      } else {
        const toT = targetCenter.clone().add(new THREE.Vector3(0, 0.7, 0)).sub(p.position);
        if (toT.length() > 1.5) {
          toT.normalize().multiplyScalar(14);
          p.velocity.lerp(toT, Math.min(1, dt * 4));
        }
      }
    } else {
      const toT = targetCenter.clone().add(new THREE.Vector3(0, 0.7, 0)).sub(p.position);
      if (toT.length() > 1.5) {
        toT.normalize().multiplyScalar(15);
        p.velocity.lerp(toT, Math.min(1, dt * 5));
      }
    }
    p.position.y = THREE.MathUtils.lerp(p.position.y, Math.max(2.3, target.position.y + 1.8), Math.min(1, dt * 5));
  } else {
    // Fase 2 e 3: Depois do tempo de controle
    // Quando o tempo total estiver acabando (último 1.5s antes de maxAge acabar),
    // o Azul se afasta um pouco do alvo (efeito de repulsão espacial / recoil antes de dissipar)
    const timeRemaining = p.maxAge - p.age;
    if (timeRemaining <= 1.5) {
      const awayDir = p.position.clone().sub(targetCenter);
      awayDir.y = 0.5; // sobe levemente enquanto se afasta
      if (awayDir.lengthSq() < 0.001) {
        awayDir.set(0, 1, 0);
      } else {
        awayDir.normalize();
      }
      const retreatSpeed = 16;
      p.velocity.lerp(awayDir.multiplyScalar(retreatSpeed), Math.min(1, dt * 6));
    } else {
      // Fase intermediária: fica pairando estacionário atraindo o inimigo
      p.velocity.lerp(new THREE.Vector3(0, 0, 0), Math.min(1, dt * 8));
    }
  }

  const dist = p.position.distanceTo(targetCenter);
  if (dist < p.radius + 8.5 && dist > 1.3) {
    const pullDir = p.position.clone().sub(targetCenter).normalize();
    target.position.addScaledVector(pullDir, p.pullStrength * dt);
  }
  if (dist <= p.radius + 1.35 && (!p.tickCooldown || p.tickCooldown <= 0)) {
    p.tickCooldown = 0.55;
    const pullImpulse = p.position.clone().sub(targetCenter).normalize().multiplyScalar(4);
    target.receiveHit(attacker, p.damage, pullImpulse, false, vfx, cb);
    vfx.spawnShockwave(p.position, 0x38bdf8, 4.2, 0.25);
  }
}

export const gojoFighter: FighterDefinition = {
  config: GOJO_CONFIG,
  buildRig: buildGojoRig,
  sfx: {
    ultimate: () => gojoSfx.ultimate(),
  },

  useSkill({ self, opponent, vfx, cb, skill, damage, spawnPos, toOpponent }: SkillContext) {
    switch (skill.id) {
      case 'blue': {
        if (self.awakened) {
          // === NO AWAKENING: AZUL DE CONTROLE ORBITAL / ARMADILHA CONTROLÁVEL ===
          gojoSfx.energyBeam();
          self.stateTimer = 0.26;
          vfx.removeProjectilesByTag(self.slotIndex, 'gojo_blue');
          const blueSpawn = spawnPos.clone();
          blueSpawn.y = Math.max(2.3, blueSpawn.y);
          vfx.spawnProjectile({
            ownerId: self.slotIndex,
            position: blueSpawn,
            velocity: toOpponent.clone().setY(0).normalize().multiplyScalar(17),
            radius: 1.75,
            damage,
            knockback: 2,
            pullStrength: 16,
            maxAge: 5.5,
            color: 0x38bdf8,
            piercing: true,
            kind: 'orb',
            tag: 'gojo_blue',
            controlTime: 1.5,
          });
          vfx.spawnShockwave(self.position, 0x38bdf8, 4.5, 0.35);
          cb.onToast('AZUL: ORBE DE CONTROLE', '#38bdf8');
        } else {
          // === NA FORMA BASE: PUXÃO GRAVITACIONAL IMEDIATO (SEM DANO) ===
          gojoSfx.bluePull();
          self.stateTimer = 0.22;

          // Efeito visual de vórtice/sucção espacial de Azul entre Gojo e o oponente
          const pullDir = self.position.clone().sub(opponent.position);
          const dist = pullDir.length();
          const targetPos = self.position.clone().add(new THREE.Vector3(Math.sin(self.yaw), 0, Math.cos(self.yaw)).multiplyScalar(2.2));

          vfx.spawnShockwave(self.position, 0x38bdf8, 3.8, 0.25);
          vfx.spawnShockwave(opponent.position, 0x38bdf8, 5.2, 0.3);
          vfx.spawnHitSparks(opponent.position.clone().add(new THREE.Vector3(0, 1.5, 0)), 0x38bdf8, 12);

          // Puxa o oponente direto para a frente de Gojo sem causar dano (0 dano), permitindo início de combo imediato
          if (dist <= 22) {
            const pullVel = targetPos.clone().sub(opponent.position);
            pullVel.y = Math.max(0, pullVel.y);
            opponent.velocity.copy(pullVel.multiplyScalar(4.8));
            opponent.state = 'hitstun';
            opponent.stateTimer = 0.32;
            opponent.invulnTimer = 0;
            cb.onToast('AZUL: ATRAÇÃO!', '#38bdf8');
            cb.onHit(self, opponent, 0, false, false, false);
          }
        }
        break;
      }
      case 'red': {
        gojoSfx.energyBeam();
        self.stateTimer = 0.32;
        const activeBlue = vfx.projectiles.find(
          (p) => p.ownerId === self.slotIndex && p.tag === 'gojo_blue'
        );
        let redDir = toOpponent.clone();
        if (activeBlue) {
          const toBlue = activeBlue.position.clone().sub(spawnPos).normalize();
          if (toBlue.dot(toOpponent) > 0.55 || activeBlue.position.distanceTo(opponent.position) < 9.5) {
            redDir = toBlue;
          }
        }
        vfx.spawnProjectile({
          ownerId: self.slotIndex,
          position: spawnPos,
          velocity: redDir.multiplyScalar(38),
          radius: 1.35,
          damage,
          knockback: 28,
          maxAge: 1.4,
          color: 0xf43f5e,
          kind: 'orb',
          tag: 'gojo_red',
        });
        cb.onShake(0.35);
        break;
      }
      case 'teleport': {
        gojoSfx.teleport();
        vfx.spawnAfterimage(self.position, self.yaw, 0x38bdf8);

        // Verifica se o oponente está no ar (combos aéreos / lançamento)
        const isTargetAirborne = !opponent.onGround || opponent.position.y > 1.8;

        if (isTargetAirborne) {
          // === VARIAÇÃO AÉREA: TELEPORTE + VERMELHO À QUEIMA-ROUPA COM WINDUP TELEGRAFADO ===
          self.state = 'skill';
          self.stateTimer = 0.65;
          self.onGround = false;

          // Teleporta ligeiramente acima/à frente do oponente no ar
          const forwardOpp = new THREE.Vector3(Math.sin(opponent.yaw), 0, Math.cos(opponent.yaw));
          const abovePos = opponent.position.clone()
            .add(new THREE.Vector3(0, 1.8, 0))
            .addScaledVector(forwardOpp, -1.2);
          self.position.copy(abovePos);
          self.velocity.set(0, 0, 0);
          self.clampToArena();
          self.faceTarget(opponent);

          // Efeito de concentração do Vermelho na ponta do dedo com som e brilho preliminar (telegrafando para reação)
          const blastPos = opponent.position.clone().add(new THREE.Vector3(0, 1.4, 0));
          vfx.spawnShockwave(blastPos, 0xf43f5e, 3.2, 0.28);
          vfx.spawnHitSparks(blastPos, 0xf43f5e, 10);
          cb.onToast('VERMELHO...!', '#f43f5e');

          // Pausa de 300ms de windup permitindo reação (ex: esquiva/Vanish ou bloqueio com timing)
          setTimeout(() => {
            if (self.hp <= 0) return;
            const currentBlast = opponent.position.clone().add(new THREE.Vector3(0, 1.4, 0));
            gojoSfx.pointBlankRed();
            vfx.spawnShockwave(currentBlast, 0xf43f5e, 8.5, 0.4);
            vfx.spawnShockwave(currentBlast, 0xffffff, 4.8, 0.3);
            vfx.spawnHitSparks(currentBlast, 0xf43f5e, 26);
            cb.onShake(0.75);
            cb.onHitstop(0.08);
            cb.onToast('VERMELHO À QUEIMA-ROUPA! (DOWNSLAM)', '#f43f5e');

            // Dano e impulso para baixo
            const slamDamage = Math.round(damage * 1.35);
            const slamImpulse = new THREE.Vector3(
              (opponent.position.x - self.position.x) * 3,
              -30,
              (opponent.position.z - self.position.z) * 3
            );
            opponent.groundBouncePending = true;
            opponent.receiveHit(self, slamDamage, slamImpulse, true, vfx, cb);
          }, 300);
        } else {
          // Versão terrestre padrão (teleporte nas costas com golpe de Azul para estender combo)
          self.stateTimer = 0.24;
          const behind = new THREE.Vector3(Math.sin(opponent.yaw), 0, Math.cos(opponent.yaw)).multiplyScalar(-2.4);
          self.position.copy(opponent.position).add(behind);
          self.position.y = Math.max(0, opponent.position.y);
          self.clampToArena();
          self.faceTarget(opponent);
          vfx.spawnShockwave(self.position, 0x818cf8, 5, 0.35);
          if (self.position.distanceTo(opponent.position) < 5.0) {
            const dir = opponent.position.clone().sub(self.position).normalize();
            dir.y = 0.42;
            opponent.receiveHit(self, damage, dir.multiplyScalar(11.5), false, vfx, cb);
          }
        }
        break;
      }
      case 'purple': {
        if (self.awakened) {
          // === VAZIO ROXO NO AWAKENING (ESTILO TOJI - DISPARO INSTANTÂNEO QUE DEIXA O RASTRO DE DESTRUIÇÃO) ===
          gojoSfx.purpleLaserWindup();
          self.state = 'skill';
          self.stateTimer = 1.35; // 1s de windup + recovery
          self.velocity.set(0, 0, 0);

          // Efeitos de colisão das forças de Convergência (Azul) e Divergência (Vermelho) gerando a massa imaginária
          vfx.spawnShockwave(self.position, 0xa855f7, 4.5, 0.95);
          vfx.spawnHitSparks(spawnPos, 0x38bdf8, 16);
          vfx.spawnHitSparks(spawnPos, 0xf43f5e, 16);
          cb.onToast('TÉCNICA IMAGINÁRIA: VAZIO ROXO...', '#a855f7');
          cb.onShake(0.35);

          setTimeout(() => {
            if (self.hp <= 0) return;
            gojoSfx.purpleLaserFire();
            cb.onShake(1.2);
            cb.onHitstop(0.1);

            // Recalcula vetor de disparo
            self.faceTarget(opponent);
            const currentForward = new THREE.Vector3(Math.sin(self.yaw), 0, Math.cos(self.yaw));
            const currentSpawn = self.position.clone().add(new THREE.Vector3(0, 1.8 * self.config.scale, 0)).addScaledVector(currentForward, 1.4);
            const targetPos = opponent.position.clone().add(new THREE.Vector3(0, 1.4, 0));
            const shootDir = targetPos.clone().sub(currentSpawn).normalize();

            // 1. O rastro de apagamento e destruição da matéria fica imediatamente marcado no ar (como contra o Toji)
            const beamRange = 85;
            vfx.spawnPurpleErasureTrail(currentSpawn, shootDir, beamRange, 0.82);
            cb.onToast('KYOSHIKI: MURASAKI (ANIQUILAÇÃO)', '#d8b4fe');

            // 2. Checagem instantânea de impacto (hitscan / velocidade da luz do disparo)
            // Se o oponente estiver na linha do raio de destruição, ele é atingido no exato instante do disparo
            const toEnemy = targetPos.clone().sub(currentSpawn);
            const projDist = toEnemy.dot(shootDir);
            if (projDist > 0 && projDist <= beamRange) {
              const closestPoint = currentSpawn.clone().addScaledVector(shootDir, projDist);
              const perpDist = targetPos.distanceTo(closestPoint);
              // Raio de aniquilação do túnel fino
              if (perpDist <= 2.6) {
                const dmg = Math.round(damage * 1.45);
                const knockDir = shootDir.clone();
                knockDir.y = 0.35;
                opponent.receiveHit(self, dmg, knockDir.multiplyScalar(44), true, vfx, cb);
                vfx.spawnShockwave(targetPos, 0xd8b4fe, 8, 0.4);
                vfx.spawnHitSparks(targetPos, 0xa855f7, 26);

                // Marca requisito do Ultimate atingido (Qualquer Vazio Roxo)
                const req = gojoUltRequirements[self.slotIndex] || { hitPurple: false, hitBlackFlash: false };
                req.hitPurple = true;
                gojoUltRequirements[self.slotIndex] = req;
                if (req.hitPurple && req.hitBlackFlash) {
                  cb.onToast('EXPANSÃO DE DOMÍNIO LIBERADA! [R]', '#6366f1');
                } else {
                  cb.onToast('ROXO CONECTADO! FALTA KOKUSEN PARA DOMÍNIO [R]', '#d8b4fe');
                }
              }
            }

            // 3. Projétil contínuo hiper-rápido que perfura o cenário e empurra projéteis restantes
            vfx.spawnProjectile({
              ownerId: self.slotIndex,
              position: currentSpawn,
              velocity: shootDir.multiplyScalar(125),
              radius: 0.85,
              damage: Math.round(damage * 0.4),
              knockback: 35,
              maxAge: 0.7,
              color: 0xa855f7,
              piercing: true,
              kind: 'laser',
            });
          }, 1000);
        } else {
          // Vazio Roxo normal (Projétil clássico esférico grande)
          gojoSfx.purple();
          self.stateTimer = 0.48;
          vfx.spawnShockwave(self.position, 0xa855f7, 7, 0.5);
          vfx.spawnProjectile({
            ownerId: self.slotIndex,
            position: spawnPos,
            velocity: toOpponent.multiplyScalar(31),
            radius: 2.6,
            damage,
            knockback: 32,
            maxAge: 1.8,
            color: 0xa855f7,
            piercing: true,
            kind: 'beam',
          });
          cb.onShake(0.65);
        }
        break;
      }
    }
  },

  canUseUltimate(self: Fighter): boolean {
    const req = gojoUltRequirements[self.slotIndex];
    const requirementsMet = !!(req && req.hitPurple && req.hitBlackFlash);
    const meterMet = self.awakened || self.stormGauge >= 100;
    return requirementsMet && meterMet;
  },

  onMeleeHit(self, opponent, isFinisher, vfx, cb) {
    if (self.awakened && isFinisher) {
      const hitPos = opponent.position.clone().add(new THREE.Vector3(0, 1.5, 0));

      // Verifica se o Quick-Time Event (QTE) foi acertado com sucesso no timing
      if (self.kokusenSuccess) {
        // === KOKUSEN PERFEITO: EXPLOSÃO DE RELÂMPAGOS NEGROS E CARMESIM ===
        gojoSfx.blackFlash();

        // 1. Raios de Kokusen saltando em zigue-zague radial do ponto de impacto
        vfx.spawnBlackFlashRays(hitPos);

        // 2. Ondas de choque duplas e faíscas espaciais negras e rubras
        vfx.spawnShockwave(hitPos, 0xef4444, 11.5, 0.45);
        vfx.spawnShockwave(hitPos, 0x000000, 8.5, 0.38);
        vfx.spawnHitSparks(hitPos, 0xef4444, 38);
        vfx.spawnHitSparks(hitPos, 0x05050a, 30);
        cb.onShake(1.5);
        cb.onHitstop(0.2);

        // Dano bônus crítico pela manifestação do Kokusen
        const bonusDmg = Math.round(self.config.attackDamage * 1.5 * self.damageMult);
        opponent.hp = Math.max(0, opponent.hp - bonusDmg);

        // Somente com o acerto do Kokusen o oponente é lançado para longe com knockback brutal!
        const flatDir = new THREE.Vector3(
          opponent.position.x - self.position.x,
          0,
          opponent.position.z - self.position.z
        ).normalize();
        opponent.velocity.copy(new THREE.Vector3(flatDir.x * 28, 7.5, flatDir.z * 28));
        opponent.state = 'knockdown';
        opponent.stateTimer = 0.9;

        // Marca requisito de acerto do Kokusen para desbloqueio do Domínio
        const req = gojoUltRequirements[self.slotIndex] || { hitPurple: false, hitBlackFlash: false };
        req.hitBlackFlash = true;
        gojoUltRequirements[self.slotIndex] = req;

        if (req.hitPurple && req.hitBlackFlash) {
          cb.onToast('KOKUSEN! EXPANSÃO DE DOMÍNIO LIBERADA! [R]', '#6366f1');
        } else {
          cb.onToast('KOKUSEN (BLACK FLASH)! FALTA ROXO PARA DOMÍNIO [R]', '#ef4444');
        }
      } else {
        // Golpe final padrão caso o QTE tenha falhado / não tenha acertado o timing
        vfx.spawnShockwave(hitPos, 0x38bdf8, 6.0, 0.3);
        vfx.spawnHitSparks(hitPos, 0x38bdf8, 14);
        cb.onToast('GOLPE NORMAL (TIMING DE KOKUSEN NÃO ACERTADO)', '#64748b');
      }
    }
  },

  onUltimateStart({ self, opponent, vfx, cb }: UltimateContext) {
    // Domínio de Gojo: Vazio Ilimitado (5.5s de duração)
    vfx.spawnUnlimitedVoid(self.position, 5.5);

    // O Vazio Ilimitado sobrecarrega o cérebro com informação infinita:
    // Stuna completamente e desacelera o oponente por vários segundos (sem causar dano direto)
    opponent.state = 'hitstun';
    opponent.stateTimer = 4.8;
    opponent.velocity.set(0, 0, 0);
    opponent.isBlocking = false;
    opponent.wantBlock = false;
    opponent.guard = 0; // Desarma qualquer guarda

    cb.onToast('INFORMAÇÃO INFINITA... ALVO IMOBILIZADO!', '#6366f1');
    cb.onShake(0.9);
  },

  onUltimateDetonate({ self, opponent, vfx, cb }: UltimateContext) {
    gojoSfx.ultimateDetonate();
    vfx.spawnShockwave(opponent.position, 0x6366f1, 24, 1.2);
    vfx.spawnHitSparks(opponent.position.clone().add(new THREE.Vector3(0, 2, 0)), 0x818cf8, 32);

    // Mantém o oponente desacelerado/em hitstun sem causar dano, permitindo punição total livre
    opponent.state = 'hitstun';
    opponent.stateTimer = 2.5;
    opponent.velocity.set(0, 0, 0);
    cb.onToast('VAZIO ILIMITADO: DOMÍNIO TOTAL!', '#6366f1');

    // Consome e reseta os requisitos para a próxima vez
    if (gojoUltRequirements[self.slotIndex]) {
      gojoUltRequirements[self.slotIndex].hitPurple = false;
      gojoUltRequirements[self.slotIndex].hitBlackFlash = false;
    }
  },

  updateProjectile(p: Projectile, ctx: ProjectileUpdateContext): boolean {
    if (p.tag === 'gojo_blue') {
      updateBlueOrb(p, ctx);
      return true;
    }

    if (p.tag === 'gojo_red') {
      const { attacker, target, vfx, cb } = ctx;
      const blueOrb = vfx.projectiles.find(
        (other) => other.ownerId === p.ownerId && other.tag === 'gojo_blue'
      );
      if (blueOrb && p.position.distanceTo(blueOrb.position) <= 3.8) {
        const fusionPos = blueOrb.position.clone().lerp(p.position, 0.5);
        vfx.removeProjectileInstance(blueOrb);
        vfx.removeProjectileInstance(p);

        // === WINDUP VISÍVEL DA JUNÇÃO DO AZUL COM O VERMELHO (0.8s) ===
        // Paralisa as forças se fundindo com som de sobrecarga crescente e distorção espacial
        gojoSfx.fusionCharging();
        vfx.spawnShockwave(fusionPos, 0x38bdf8, 5, 0.75);
        vfx.spawnShockwave(fusionPos, 0xf43f5e, 5, 0.75);
        vfx.spawnHitSparks(fusionPos, 0xa855f7, 24);
        cb.onShake(0.5);
        cb.onToast('FUSÃO: VAZIO ROXO CONCENTRANDO...', '#a855f7');

        // Janela de reação de 800ms antes da detonação da Nuke
        setTimeout(() => {
          vfx.spawnHollowPurpleExplosion(fusionPos);
          gojoSfx.hollowPurpleFusion();
          cb.onShake(1.4);
          cb.onHitstop(0.14);
          cb.onToast('VAZIO ROXO ILIMITADO! (NUKE DETONADA)', '#a855f7');

          const targetCenter = target.position.clone().add(new THREE.Vector3(0, 1.5, 0));
          if (fusionPos.distanceTo(targetCenter) <= 15.5) {
            const dmg = Math.round(230 * attacker.damageMult);
            const blastDir = targetCenter.clone().sub(fusionPos).normalize();
            blastDir.y = 0.55;
            target.receiveHit(attacker, dmg, blastDir.multiplyScalar(36), true, vfx, cb);

            // Marca requisito do Ultimate atingido (Qualquer Vazio Roxo - Nuke)
            const req = gojoUltRequirements[attacker.slotIndex] || { hitPurple: false, hitBlackFlash: false };
            req.hitPurple = true;
            gojoUltRequirements[attacker.slotIndex] = req;
            if (req.hitPurple && req.hitBlackFlash) {
              cb.onToast('EXPANSÃO DE DOMÍNIO LIBERADA! [R]', '#6366f1');
            } else {
              cb.onToast('NUKE CONECTOU! FALTA KOKUSEN PARA DOMÍNIO [R]', '#a855f7');
            }
          }
        }, 800);

        return true;
      }
    }

    return false;
  },

  getBodyHoverOffset(elapsed: number, awakened: boolean): number {
    return awakened ? 0.35 + Math.sin(elapsed * 4) * 0.12 : 0;
  },
};

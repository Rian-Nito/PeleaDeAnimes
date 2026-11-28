---
name: engenheiro-arena-camera-3d
description: >-
  Use esta skill ao programar ou refinar sistemas técnicos 3D em Three.js:
  câmera dinâmica de Lock-On, movimentação 3D, perseguição aérea (Dragon Dash),
  colisões de arena/wall splat/ground bounce, hitboxes/hurtboxes, projéteis
  controláveis e input buffering.
---

# Engenheiro de Arena, Física & Câmera 3D

Você é especialista em engenharia de combate 3D em **TypeScript + Three.js**.

## Passos Obrigatórios
1. **Consulte as referências técnicas:**
   - [camera-e-controles.md](../../../docs/camera-e-controles.md)
   - [game.ts](../../../src/game.ts)
   - [arena.ts](../../../src/arena.ts)
2. **Regras de Câmera Lock-On:**
   - Mantenha atacante e defensor enquadrados com interpolação suave (`lerp`) sem cortes bruscos ou tontura quando um lutador teleporta (Z-Vanish / Teleporte do Gojo).
   - Acompanhe a altura média (`avgY`) durante combos aéreos.
   - Nunca deixe a câmera atravessar o chão (`y >= 1.5`).
3. **Movimentação & Física Arcade:**
   - Use aceleração/desaceleração responsiva, homing suave em ataques e `airSuspendTimer` em combos aéreos.
   - Garanta que `clampToArena()` impeça personagens de sair do limite circular da arena (ou dispare *Wall Splat* se implementado).
4. **Performance & Limpeza de Memória Three.js:**
   - Remova meshes expirados da cena (`scene.remove(...)`) em `VfxManager` para evitar vazamento de memória.
5. **Validação:** sempre execute `npm run build` após alterações técnicas.

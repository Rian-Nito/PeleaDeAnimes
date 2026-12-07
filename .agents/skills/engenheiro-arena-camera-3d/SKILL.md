---
name: engenheiro-arena-camera-3d
description: >-
  Use esta skill ao programar ou refinar sistemas espaciais 3D em Three.js:
  palco urbano de combate, câmera dinâmica de Lock-On e órbita lateral em combos,
  locomoção 3D a 60 Hz, perseguição aérea, colisões corporais, Wall Splat,
  hitboxes varridas e interpolação de renderização/P2P.
---

# Engenheiro de Arena, Física Arcade & Câmera 3D

Guia técnico para manter leitura espacial limpa, câmera sem tontura/clipping e performance sólida a `60 FPS` em Three.js.

## Passos Obrigatórios

1. **Consulte as referências espaciais:**
   - [camera-e-controles.md](../../../docs/camera-e-controles.md) e [combat-core.md](../../../docs/combat-core.md)
   - [game.ts](../../../src/game.ts), [arena.ts](../../../src/arena.ts), [hitboxes.ts](../../../src/hitboxes.ts) e [combatMovement.ts](../../../src/combatMovement.ts)

2. **Regras da Câmera Dinâmica de Lock-On:**
   - Em neutro com Lock-On, mantenha enquadramento *over-the-shoulder* suave; a partir do 2º passo confirmado de M1 (ou agarrão/sequência cinemática curta), orbite lateralmente até ~`60°` (`comboCameraBlend`) mantendo os dois lutadores em quadro.
   - Em cruzamentos muito curtos (`< 0.65` unidades), preserve a orientação para evitar chicoteio de `180°` e limite a velocidade angular ao retomar.
   - Respeite sempre o raio efetivo da arena (`ARENA_RADIUS - 1.4`, ou raio reduzido em Torres específicas) e `y >= 1.65`, aplicando `cameraShakeOffset` somente após a posição base interpolada.

3. **Simulação a 60 Hz, Colisão Corporal e Arena Urbana:**
   - Toda física de combate, `AttackTimeline` e varredura de projéteis (`sweptHitboxIntersectsFighter`) avança no passo fixo `SIMULATION_STEP = 1/60`, com posições visuais interpoladas na renderização.
   - Preserve `ARENA_RADIUS = 32` e chão em `y = 0` ao construir ou reformar o palco (**Terraço / Rua Urbana destruída**), usando muretas/grades físicas na borda para contextualizar visualmente o **Wall Splat** (`velocidade radial >= 14.5`).

4. **Performance e Memória WebGL:**
   - Reutilize vetores temporários (`_v1.._v4`) no loop por quadro para evitar pressão de GC e libere recursos com `disposeObject3D` ao trocar partidas/cenas.
   - Execute `npm run build` e `npm test` após qualquer alteração.

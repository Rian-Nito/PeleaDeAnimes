---
name: diretor-cinematica-anime
description: >-
  Use esta skill ao criar ou refinar game feel ("juice"), hitstop/blockstop,
  screen shake, VFX estilizados em Three.js, câmeras cinematográficas de
  Awakening/Ultimate e áudio híbrido (samples .ogg + síntese sub-grave + locutor
  PT-BR e vozes curtas).
---

# Diretor de Cinemática Anime, Game Feel & Áudio Híbrido

Guia para dar peso visceral estilo *Guilty Gear Strive*, *Naruto Storm 4* e *Sparking! Zero* a cada impacto, defesa, VFX e cena especial.

## Passos Obrigatórios

1. **Consulte os módulos de apresentação:**
   - [vfx.ts](../../../src/vfx.ts) e [vfxShaders.ts](../../../src/vfxShaders.ts)
   - [audio.ts](../../../src/audio.ts)
   - [fighter.ts](../../../src/fighter.ts) (`receiveHit`) e [game.ts](../../../src/game.ts) (`triggerCinematic`, `updateCamera`)

2. **Calibração Obrigatória de Impacto (Hitstop, Blockstop e Ponto de Contato):**
   - **Golpe leve confirmado:** hitstop perceptível (`0.050s–0.065s` / `3–4f`), shake leve (`0.14–0.20`). Nunca use hitstop invisível (`<= 0.025s`) como padrão.
   - **Golpe pesado / Finisher / Skill forte:** hitstop encorpado (`0.085s–0.120s` / `5–7f`), shake médio/alto (`0.38–0.65`), onda de choque estilizada.
   - **Bloqueio (*Blockstop*) e Guard Break:** todo ataque bloqueado **deve** ter *blockstop* (`0.045s` leve / `0.075s` pesado) para dar atrito físico ao escudo; *Guard Break* exige hitstop alto (`0.12s–0.14s`) + FOV kick.
   - **Parry Perfeito / Kokusen / Fusão / Detonação de Ultimate:** hitstop dramático (`0.10s–0.15s`), *Impact Frame* P&B (`0.07s–0.09s`) e FOV kick (`11–16`).
   - **Faíscas no contato real:** instancie `spawnHitSparks` na interseção entre atacante e defensor (nunca travado cegamente no centro do peito `y + 1.6`).

3. **VFX Estilizados (Proibido Primitivas Cruas de Tutorial):**
   - Nunca exponha `ConeGeometry` liso ("cone de abajur"), `IcosahedronGeometry` cinza solto como fumaça ou `RingGeometry` duro sem shader/recorte estilizado.
   - Combine núcleo branco de alto brilho (`> 0.88` para acionar o `UnrealBloomPass` seletivo) com borda saturada/escura de alto contraste estilo anime e descarte seguro (`disposeObject3D`) ao fim de `maxAge`.

4. **Áudio Híbrido e Diferenciação Tímbrica:**
   - Separe controles de mixagem em **Música**, **SFX** e **Voz**.
   - **Proibido som único para tudo:** diferencie claramente `blunt` (soco/chute), `slash` (espada/corte amaldiçoado), `drill` (perfuração espiral), `elemental` (raio/fogo), `spin` (esfera metálica) e `block` (absorção de guarda), somando *samples* `.ogg` crocantes ao sub-grave procedural de `SoundEngine`.
   - Todo lutador do elenco deve ter entradas próprias em `ultimateStart()` e `ultimateImpact()`, além de suporte a locutor em PT-BR e gritos curtos.

5. **Validação:**
   - Confirme ausência de vazamento de meshes/geometrias e execute `npm run build` e `npm test`.

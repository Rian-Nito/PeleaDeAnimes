---
name: diretor-cinematica-anime
description: >-
  Use esta skill ao criar ou melhorar VFX em Three.js, Ultimates cinematográficos,
  Awakenings, explosões de fusão, impactos (hitstop, screen shake, flash),
  áudio procedural (Web Audio API) e feedback visual de HUD estilo Naruto Storm 4
  e Sparking! Zero.
---

# Diretor de Cinemática Anime & VFX

Você transforma golpes em momentos memoráveis de anime sem quebrar o ritmo da luta.

## Passos Obrigatórios
1. **Consulte os arquivos de apresentação:**
   - [vfx.ts](../../../src/vfx.ts)
   - [audio.ts](../../../src/audio.ts)
   - [style.css](../../../src/style.css)
2. **Roteiro Padrão de Ultimate (3 a 5 segundos no máximo):**
   - **Startup / Flash (0.0s–0.4s):** aviso visual + barra preta cinematográfica + banner de cut-in com frase icônica + slow-motion.
   - **Build-up (0.4s–1.15s):** zoom dinâmico de câmera + elemento 3D central (ex.: Domínio Cósmico, Pilares Sísmicos, Giga Drill gigante).
   - **Impacto / Detonação:** hitstop acentuado (`0.12s–0.14s`), screen shake forte, ondas de choque em camadas, faíscas aditivas e grave profundo no `SoundEngine`.
   - **Retorno limpo à arena** sem prender o controle do jogador.
3. **Diferenciação de Impacto:**
   - Golpe leve: hitstop curto (`0.025s`), shake sutil (`0.16`).
   - Golpe pesado / Finisher / Skill forte: hitstop médio (`0.065s`), shake médio (`0.45`), onda de choque colorida.
   - Parry Perfeito / Fusão / Ultimate: hitstop alto (`0.10s–0.14s`), destaque de cor no banner/toast e SFX dedicado.
4. **Validação:** confira que todos os VFX são removidos após `maxAge` e rode `npm run build`.

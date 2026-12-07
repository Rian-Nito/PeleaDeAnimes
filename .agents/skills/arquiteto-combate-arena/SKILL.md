---
name: arquiteto-combate-arena
description: >-
  Use esta skill ao projetar, ajustar ou expandir regras universais de combate
  de Pelea De Animes (triângulo de ataque/defesa/agarrão, frame data a 60 Hz,
  janelas de cancelamento, Assistência/Combo Breaker, parry, guard break,
  economia de Storm, awakening e ultimates).
---

# Arquiteto de Combate — Arena Fighter 3D

Guia procedural para alterar ou expandir mecânicas universais de combate mantendo determinismo a `60 Hz`, sincronia P2P e profundidade competitiva estilo *Naruto Storm 4* e *Dragon Ball: Sparking! Zero*.

## Passos Obrigatórios

1. **Consulte a Fonte da Verdade antes de alterar regras:**
   - [combat-core.md](../../../docs/combat-core.md)
   - [types.ts](../../../src/types.ts) e [fighter.ts](../../../src/fighter.ts)

2. **Preserve o Triângulo de Combate 3D:**
   - **Ataque rápido (M1 / Skills velozes):** interrompe startups lentos sem armadura e frustra tentativas de Agarrão (`15f` startup).
   - **Defesa ativa (Guarda + Parry Perfeito de `0.15s` / `9f`):** bloqueia ou pune M1, Skills e aberturas de Ultimates (`R`).
   - **Quebra de defesa (Agarrão `E` + Pressão de Guarda / Guard Break):** Agarrão terrestre vence Guarda e Parry; pressão pesada zera `guard = 100` gerando `1.15s` de stun.

3. **Exija Contramedida e Recurso Explícito em Toda Mecânica:**
   - **Escape de combo:** não existe Z-Vanish gratuito; escapes usam **Combo Breaker (`Q`)** consumindo `2` cargas compartilhadas com a Assistência (após 2 hits em `hitstun`), **Rolagem de recuperação** no chão (trecho final punível) ou o teto anti-infinito (`20 hits` ou `9s` contínuos).
   - **Ultimates (`R`):** toda Ultimate Base (`50` Storm) e Desperta (consome Awakening) exige abertura com hitbox real via `receiveHit()`, respeitando guarda, parry, i-frames e punição de whiff.

4. **Especifique Frame Data e Impacto Completos:**
   - `startup`, `active`, `recovery`, `hitstun`, `knockback`, `guardDamage`, `hitstop` (incluindo *blockstop* quando bloqueado) e janelas `ComboCancelWindow` (`toM1`, `toSkill`, `toDash`, `toAssist`, `toUltimate`).

5. **Sincronize Documentação e Testes no Mesmo Turno:**
   - Atualize [combat-core.md](../../../docs/combat-core.md) para refletir qualquer mudança universal.
   - Execute `npm run build` e `npm test`.

---
name: auditor-balanceamento-qa
description: >-
  Use esta skill após criar lutadores, ajustar frame data, retrabalhar skills ou
  alterar sistemas de combate para caçar loops infinitos, disparidades de recurso
  Storm, abusos de projétil, falhas de bloqueio/parry/agarrão e desequilíbrios de
  matchup entre os personagens.
---

# Auditor de Balanceamento & QA Competitivo

Procedimento de auditoria técnica e competitiva para impedir exploits, *feature creep* e regressões no motor de `60 Hz`.

## Checklist de Auditoria

1. **Inspecione os dados e a resolução real no código:**
   - [combat-core.md](../../../docs/combat-core.md)
   - [configs.ts](../../../src/fighters/configs.ts) e configs individuais (`src/fighters/*/config.ts`)
   - [fighter.ts](../../../src/fighter.ts) e [game.ts](../../../src/game.ts)

2. **Caça a Exploits Mecânicos:**
   - **Anti-infinito e escapes:** confirme que toda rota acumula `hitsTakenInCombo` e `comboLockElapsed` até a ejeção (`20` impactos ou `9s`), permite **Combo Breaker (`Q`)** com 2 cargas em `hitstun` e permite **Rolagem de recuperação** ao tocar o chão em `knockdown`.
   - **Respeito à defesa:** verifique se nenhuma Skill, Assistência ou Ultimate ignora indevidamente Guarda, Parry Perfeito (`9f`) ou `invulnTimer` (apenas Agarrão `E` vence guarda/parry no chão).
   - **Projéteis e armadilhas:** audite cooldown, `burst` cap e interação com escudos/barreiras em `resolveProjectiles` para impedir travamento infinito à distância.
   - **Replicação Online P2P:** garanta que qualquer estado novo de combate entre no snapshot autoritativo do Host em `src/net.ts` e `src/game.ts`.

3. **Paridade de Elenco (Anti-Feature Creep):**
   - Compare os 6 lutadores (`gojo`, `whitebeard`, `simon`, `itadori`, `gyro`, `sasuke`) em HP (`1800–2100`), startup de M1 (`0.09s–0.34s`), alcance, custo de Ultimate Base (`50` Storm), ganho de Storm e janelas de punição no whiff/block.
   - Evite punir duplamente arquétipos pesados (ex.: startup lento demais **e** interrupção fácil sem compensação de alcance/startup viável).

4. **Validação Obrigatória:**
   - Entregue achados classificados em `Crítico`, `Balanceamento` e `Polimento` com valores exatos.
   - Após qualquer ajuste, execute `npm run build` e `npm test`.

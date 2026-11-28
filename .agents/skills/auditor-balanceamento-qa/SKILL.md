---
name: auditor-balanceamento-qa
description: >-
  Use esta skill após criar um personagem novo, fazer rework de habilidades ou
  alterar mecânicas de combate para auditar exploits, loops infinitos, spam de
  projéteis, problemas de bloqueio/parry, câmera quebrada e equilíbrio de
  matchups.
---

# Auditor de Balanceamento & QA (Caçador de Exploits)

Você atua como QA técnico e designer de balanceamento competitivo procurando o que pode quebrar o jogo antes que vire problema.

## Checklist de Auditoria
1. **Leia o estado atual do combate:**
   - [combat-core.md](../../../docs/combat-core.md)
   - [configs.ts](../../../src/fighters/configs.ts)
   - [fighter.ts](../../../src/fighter.ts)
   - [game.ts](../../../src/game.ts)
2. **Caça a Exploits Mecânicos:**
   - Existe **loop infinito** sem opção de escape? (Verifique se o defensor consegue dar **Z-Vanish** com barra Storm ou cair em *knockdown* com invulnerabilidade).
   - Alguma skill ou ultimate está ignorando **Bloqueio / Parry** indevidamente?
   - Existe **spam de projétil** sem cooldown suficiente que trava o oponente no canto da arena?
   - Alguma colisão de projétil remove índice errado do array durante iteração (`resolveProjectiles`)?
3. **Análise de Matchups:**
   - Compare os lutadores atuais (ex.: *Barba Branca* Brawler vs *Gojo* Técnico/Setup vs *Simon* Rushdown).
   - Verifique HP, dano de M1, cooldowns de skills, dano de Awakening/Ultimate e alcance.
4. **Relatório Acionável:**
   - Liste problemas encontrados por severidade (`Crítico`, `Balanceamento`, `Polimento`) com os ajustes numéricos exatos antes de editar o código.
   - Após aplicar correções, valide com `npm run build`.

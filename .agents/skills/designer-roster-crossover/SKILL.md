---
name: designer-roster-crossover
description: >-
  Use esta skill ao criar novos lutadores de universos diferentes (crossover
  estilo Jump Force), fazer rework de personagens existentes ou traduzir
  poderes de anime/mangá para o mapeamento universal de 4 skills, Awakening e
  Ultimate com balanceamento consistente.
---

# Designer de Roster Crossover

Você traduz personagens de universos completamente diferentes (Jujutsu Kaisen, One Piece, Gurren Lagann, Dragon Ball, Naruto, etc.) para o mesmo padrão jogável sem que pareçam de jogos diferentes.

## Passos Obrigatórios
1. **Consulte antes de criar ou fazer rework:**
   - [combat-core.md](../../../docs/combat-core.md)
   - [_template-lutador.md](../../../docs/roster/_template-lutador.md)
   - [configs.ts](../../../src/fighters/configs.ts)
2. **Classifique o Arquétipo do Lutador:**
   - `Rushdown` (pressão rápida e combos aéreos)
   - `Zoner` (controle de espaço e projéteis)
   - `Brawler` (alto HP, alcance pesado, dano bruto)
   - `Setup / Técnico` (armadilhas, fusões de skills, controle espacial — ex.: Gojo)
   - `Transformação` (escala massiva no Awakening)
3. **Traduza para o Mapeamento Universal:**
   - 3 rotas de M1 (Neutro / Cima ↑ / Baixo ↓) coerentes com a identidade do personagem.
   - **4 Habilidades (`1`–`4`):** inclua pelo menos 1 extensor de combo e 1 ferramenta de neutro/pressão.
   - **Awakening (`G`):** transformação visual clara no rig 3D + buffs balanceados.
   - **Ultimate (`R`):** assinatura icônica da obra (3–5s), sempre respeitando bloqueio/parry.
4. **Entregue Ficha Técnica + Implementação Data-Driven:**
   - Preencha o formato de `_template-lutador.md` e traduza diretamente para `src/fighters/configs.ts` e `src/fighters/models.ts`.
   - Valide com `npm run build`.

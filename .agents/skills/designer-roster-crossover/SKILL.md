---
name: designer-roster-crossover
description: >-
  Use esta skill ao projetar novos lutadores crossover (como os futuros lutadores
  #7 e #8), fazer rework de kits existentes ou traduzir poderes de anime/mangá
  para o padrão completo de M1 direcional, 4 skills base, 4 despertas, Agarrão,
  Assistência, Awakening e Ultimates em PT-BR.
---

# Designer de Roster Crossover

Guia para traduzir personagens de universos distintos para **Pelea De Animes** mantendo kits criativos, leitura competitiva justa e **zero aparência de personagem inacabado ou genérico**.

> **Trava de Roadmap:** O elenco permanece congelado nos **6 lutadores atuais** até a conclusão do roadmap de identidade. Novos personagens só devem ser implementados quando autorizados pelo usuário e seguindo 100% desta skill **em conjunto com** [diretor-arte-rig-ui](../diretor-arte-rig-ui/SKILL.md).

## Passos Obrigatórios

1. **Leia as referências obrigatórias:**
   - [_template-lutador.md](../../../docs/roster/_template-lutador.md)
   - [combat-core.md](../../../docs/combat-core.md)
   - [configs.ts](../../../src/fighters/configs.ts) e pastas modelo (`src/fighters/itadori/`, `src/fighters/sasuke/`, `src/fighters/gyro/`)

2. **Defina Identidade Mecânica Real (Proibido "4 Bolas de Fogo Rekinadas"):**
   - Traduza a fantasia da obra em decisões táticas reais dentro do espaço 3D (ex.: posicionamento de objetos em campo, fusão de projéteis, timing de carga `Perfect`, postura/montaria ou contra-ataque contextual).
   - Mantenha todos os nomes e descrições **100% em PT-BR** (preservando apenas nomes próprios canônicos da obra, como *Kokusen*, *Chidori*, *Giga Drill Break*).

3. **Preencha a Grade Completa do Kit (Sem Buracos):**
   - **M1 de 4 comandos com 3 saídas no 4º comando** (`neutral` knockback/Wall Splat, `up` launcher aéreo, `down` downslam) + combo aéreo.
   - **4 Skills Base + 4 Skills Despertas** respeitando estritamente os slots: `1: offense`, `2: utility`, `3: engage`, `4: signature`.
   - **Agarrão terrestre (`GrabDefinition`)** e **Assistência (`AssistConfig`)** dedicados.
   - **Awakening (`G`, `100%` Storm)** + **Ultimate Base (`R`, `50` Storm)** + **Ultimate Desperta (`R`, consome Awakening com cut-in após hit-confirm)**.

4. **Cumpra o Portão de Apresentação Anti-Slop:**
   - Ative [diretor-arte-rig-ui](../diretor-arte-rig-ui/SKILL.md) e [diretor-cinematica-anime](../diretor-cinematica-anime/SKILL.md): nenhum personagem pode usar rosto fallback em `src/textures.ts`, cair em pose de "braços de zumbi", usar *Naruto-run* copiado ou tocar `sound.punch()` em golpes de lâmina/energia.
   - Valide com `npm run build` e `npm test`.

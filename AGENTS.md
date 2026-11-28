# Regras Globais do Projeto — Anime Battlegrounds 3D (Always-On)

Este projeto é um **Arena Fighter 3D Crossover** em **TypeScript + Three.js + Vite**, com feeling de **Dragon Ball: Sparking! Zero** e **Naruto Shippuden: Ultimate Ninja Storm 4** (e elenco crossover estilo *Jump Force*).

Todas as alterações neste repositório devem obedecer rigorosamente às 5 regras abaixo.

---

## Regra 1 — Arquitetura Data-Driven Obrigatória
- Nenhum lutador pode virar um bloco gigante de lógica duplicada.
- Todo personagem deve compartilhar a base `Fighter` (`src/fighter.ts`) e ler seus atributos base, lista de 4 habilidades, custos, cooldowns, Awakening e Ultimate a partir de dados estruturados (`src/fighters/configs.ts` ou futuros JSONs em `data/fighters/`).
- Ao adicionar mecânicas exclusivas de personagem (como a fusão Azul + Vermelho do Gojo), mantenha a definição de parâmetros nos dados do lutador e isole comportamentos especiais em handlers limpos e componíveis.

## Regra 2 — Vertical Slice e Polimento antes de Inflar o Roster
- Priorize sempre a qualidade do **Core Loop de combate** (Movimentação 3D, 3 Rotas de Combo, Cancelamentos, Bloqueio/Parry, Z-Vanish, Câmera Lock-On e VFX) antes de adicionar dezenas de personagens ou sistemas secundários (loja, modo história, menus complexos).
- Novos lutadores só entram depois que o sistema base estiver estável e validado.

## Regra 3 — Game Feel acima de Realismo Físico
- Arena Fighters de anime **não** usam física realista.
- Toda nova habilidade ou ajuste de combate deve especificar e respeitar:
  - **Hitstop** (micro-congelamento no impacto)
  - **Screen Shake** proporcional ao peso do golpe
  - **Homing / Magnetismo** suave nos golpes e na perseguição aérea para evitar que combos errem no espaço 3D
  - **Gravidade suavizada** durante combos aéreos (`airSuspendTimer`)

## Regra 4 — Máquina de Estados Estrita (HFSM)
- Toda ação do lutador (`idle`, `move`, `jump`, `dash`, `attack`, `block`, `hitstun`, `knockdown`, `skill`, `awakening`, `ultimate`) deve ter condições explícitas de entrada, saída e **Cancel Windows** (`canAct()`, `canComboCancel()`).
- Nenhuma ação defensiva pode existir sem contramedida (ex.: Bloqueio tem barra de guarda e Guard Break; Z-Vanish consome barra Storm e tem cooldown).

## Regra 5 — Memória de Fonte da Verdade
- Antes de propor ou implementar qualquer mecânica nova, consulte obrigatoriamente `docs/combat-core.md` e `docs/camera-e-controles.md` para garantir consistência com o sistema universal de combate, defesa, energia e câmera.
- Sempre que uma regra universal mudar no código, atualize `docs/combat-core.md` no mesmo turno.
- Após qualquer edição em código TypeScript, valide com `npm run build` (`tsc --noEmit && vite build`).

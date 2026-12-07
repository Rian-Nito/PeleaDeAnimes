# Regras Globais do Projeto — Pelea De Animes (Always-On)

Este projeto é **Pelea De Animes**, um **Arena Fighter 3D Crossover Shonen-Urbano** em **TypeScript + Three.js + Vite + PeerJS**, combinando **80% de impacto e direção gráfica braba de anime** (*Guilty Gear Strive / JoJo ASBR* no traço e HUD + *Naruto Storm 4 / Dragon Ball: Sparking! Zero* na câmera, barras empilhadas e cut-ins) com **20% de carisma e humor autoral interno** (*Torre da Academia*, *Magalhães*).

Todas as alterações neste repositório devem obedecer rigorosamente às 6 regras abaixo.

---

## Regra 1 — Arquitetura Data-Driven e Zero `if (fighterId)` Espalhado
- Nenhum lutador pode virar um bloco gigante de condicionais espalhadas em `src/fighter.ts`, `src/game.ts`, `src/textures.ts` ou `src/audio.ts`.
- Todo personagem deve compartilhar a base `Fighter` (`src/fighter.ts`) e declarar atributos, 4 skills base, 4 skills despertas, Assistência, Agarrão, postura, rosto, categoria sonora de impacto, Awakening e Ultimates de forma estruturada (`src/fighters/configs.ts` e pasta própria `src/fighters/<id>/`).
- Ao adicionar mecânicas exclusivas (como fusão Azul + Vermelho do Gojo, Steel Balls/Valkyrie do Gyro ou Chidori carregável/Selo do Sasuke), isole a lógica em módulos componíveis na pasta do lutador.

## Regra 2 — Polimento da Base antes de Inflar o Elenco
- O elenco permanece **congelado nos 6 lutadores atuais** (`gojo`, `whitebeard`, `simon`, `itadori`, `gyro`, `sasuke`) até a conclusão integral do roadmap de identidade (arte 3D, rig/animação, game feel, UI/HUD, arena urbana e áudio híbrido).
- Os cosméticos mantidos prioritariamente durante a reforma de rig são os visuais padrão *Stylized Blocky V3*, a skin opcional `gojo.glb` e o conjunto *Magalhães* (sem apagar dados de `localStorage` do jogador).
- Os futuros lutadores #7 e #8 só entram após o fechamento desse polimento e cumprindo 100% do checklist de `docs/roster/_template-lutador.md` e da skill `diretor-arte-rig-ui`.

## Regra 3 — Game Feel Visceral acima de Realismo Físico
- Arena Fighters de anime **não** usam física realista nem impactos sem atrito.
- Toda habilidade, bloqueio ou ajuste de combate deve especificar e respeitar:
  - **Hitstop e Blockstop reais:** congelamento perceptível tanto no acerto limpo quanto no bloqueio e no *Guard Break*.
  - **Screen Shake, FOV Kick e Faíscas no Ponto de Contato:** proporcionais ao peso do golpe, instanciados no contato real (nunca fixos no centro do peito).
  - **Áudio diferenciado por material/arma:** lâmina/corte, impacto contundente, broca/perfuração, fogo/raio e bloqueio nunca podem compartilhar o mesmo som genérico de soco.
  - **Homing suave** nos golpes/perseguições e **gravidade suavizada** em combos aéreos (`airSuspendTimer`).

## Regra 4 — Máquina de Estados Estrita (HFSM) & Contramedidas
- Toda ação do lutador (`idle`, `move`, `jump`, `dash`, `roll`, `attack`, `skill`, `ultimate`, `awakening`, `block`, `hitstun`, `knockdown`, `getup`, `grab`, `captured`) deve ter condições explícitas de entrada, saída e **Cancel Windows** (`canAct()`, `canComboCancel()`).
- Simulação determinística em passo fixo de `60 Hz` (`1/60s`) sincronizada com o protocolo Host-autoritativo P2P.
- Nenhuma ação defensiva ou ofensiva existe sem contramedida: Guarda tem barra própria (`100`), sofre chip/Guard Break e perde para **Agarrão (`E`)**; **Parry Perfeito (`0.15s` / `9f`)** consome guarda e tem cooldown se errar; **Combo Breaker (`Q`)** consome `2` cargas compartilhadas com a Assistência; **Rolagem de wakeup** tem final punível; **Ultimates (`R`)** exigem abertura real bloqueável/parriável.

## Regra 5 — Direção Artística, Anatômica e Idioma Anti-Slop
- **Idioma:** **Pelea De Animes** é a **única** expressão em espanhol do projeto. Todo o restante (menus, HUD, Torres, nomes/descrições de golpes e passivas) deve estar **100% em PT-BR** (preservando termos canônicos consagrados de anime como *Chidori*, *Kirin*, *Kokusen*).
- **Proibições estéticas explícitas:** proibido usar a fonte `Orbitron`, visual "dashboard SaaS/cripto" com cores cruas do Tailwind (`#0f172a` + `#38bdf8` + `#a855f7` + glassmorphism genérico), ícones de skill em caracteres Unicode (`◈ ▣ ➤ ✦`), primitivas cruas de Three.js sem estilização em VFX/cenário, retratos roubados/despadronizados ou poses fallback de "braços de zumbi" / *Naruto-run* compartilhado.
- **Unidade 3D (*Stylized Blocky V3*):** todo lutador procedural deve usar `toonMat` consistente, contorno preto *nanquim* (`addNormalOutline` exceto nos olhos/detalhes minúsculos), cabeça `buildAnimeHead` com rosto próprio em `src/textures.ts`, rig com pelve separada do tronco e retrato 3D estilizado `.webp` (<`50 KB`).

## Regra 6 — Memória de Fonte da Verdade e Validação
- Antes de propor ou implementar qualquer mecânica, arte ou personagem, consulte `docs/combat-core.md`, `docs/camera-e-controles.md` e a skill correspondente em `.agents/skills/`.
- Sempre que uma regra universal mudar no código, atualize `docs/combat-core.md` no mesmo turno.
- Após qualquer edição em código TypeScript, valide obrigatoriamente com `npm run build` e `npm test`.

# Combat Core — Bíblia das Mecânicas Universais

> **Fonte da Verdade** consultada obrigatoriamente antes de qualquer nova mecânica ou lutador (Regra 5 em `AGENTS.md`).

## 1. Filosofia de Combate
Combate 3D arcade veloz inspirado em **Dragon Ball: Sparking! Zero** + **Naruto Storm 4**:
- **Game Feel > Realismo:** hitstop, screen shake, homing nos golpes e suspensão aérea (`airSuspendTimer`) durante combos no ar.
- **Toda mecânica defensiva tem contramedida** e **todo Super/Ultimate respeita defesa e parry**.

---

## 2. Estados da Máquina de Estados (HFSM)
Definidos em `src/types.ts` (`ActionState`) e controlados em `src/fighter.ts`:
- `idle`, `move`, `jump`, `dash`, `attack`, `block`, `hitstun`, `knockdown`, `skill`, `awakening`, `ultimate`.

### Janelas de Cancelamento (`canComboCancel(target)`)
- Em `attack`, M1/Skill/Dash cancelam apenas na janela e step descritos em `attackRoutes`, e somente com hit-confirm quando `requiresHit` estiver ligado. Um input de M1 pode ficar bufferizado por `0.20s` para atravessar a latência de input, mas só é consumido dentro de uma janela válida.
- No fim de `skill` (`stateTimer < 0.28s`), permanecem os cancelamentos existentes para Dash, Skill, Jump, Awakening ou Ultimate.
- **Dash Cancel (atalho configurável; padrão `Shift`):** custa `10%` de barra Storm e reseta `comboStep = 0`.
- **Skill Cancel (`1`–`4`):** tem trava global de `0.9s`; ao cancelar, a sequência M1 é encerrada.
- **Jump Cancel (atalho configurável; padrão `Espaço`):** disponível no fim de Skill, não durante qualquer M1.
- **Awakening / Ultimate Cancel (atalhos configuráveis; padrões `G` / `R`):** disponíveis no fim de Skill, não durante qualquer M1.

Os atalhos de teclado e mouse podem ser reatribuídos pelo botão **ATALHOS** no menu; as escolhas são salvas no `localStorage` e aplicadas imediatamente. Padrões: movimento `WASD`, pulo `Espaço`, dash `Shift`, ataque `LMB`, guarda `RMB`, skills `1`–`4`, Awakening `G`, Ultimate `R` e Lock-On `Tab`.

---

## 3. Sistema de Combos, Frame Data por Arquétipo & Proteção Anti-Infinito
Todo lutador possui `frameData` própria em `src/fighters/configs.ts` (**Startup → Active → Recovery**):

| Lutador | Arquétipo | Startup (Leve / Finisher) | Total (Leve / Finisher) | Dano M1 (L / F) | Dano na Guarda (L / F) | Alcance | Especial |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Simon** | Rushdown | `0.09s / 0.18s` | `0.31s / 0.48s` | `47 / 80` | `10 / 22` | `3.6` | Mais rápido nas trocas de perto (~0.23s/hit); M1 bloqueado concede contra-ataque |
| **Gojo** | Técnico | `0.14s / 0.24s` | `0.36s / 0.56s` | `38 / 65` | `12 / 26` | `3.8` | Equilibrado + setups espaciais (~0.27s/hit) |
| **Barba Branca** | Heavy Brawler | **`0.34s / 0.50s`** | **`0.72s / 1.00s`** | **`66 / 112`** | **`22 / 40`** | **`4.4`** | *Wind-up* visível + **Super Armor** apenas após 55% do startup (interrompível por M1 rápidos no início); controle de média distância |

- **Skills com Frame Data (`startup` + `recovery`):** toda skill em `src/fighters/configs.ts` tem tempo de carga visual antes de disparar (ex.: Barba Branca `0.28s–0.48s`, Gojo `0.10s–0.48s`, Simon `0.14s–0.36s`) e pode ser interrompida durante o startup por golpes pesados/skills.

Combo M1 de 4 hits (`comboResetTimer >= 1.4s`), definido por lutador em `FighterConfig.attackRoutes`:
- **Neutro (atalho de ataque; padrão `Clique Esq.`):** ritmo padrão; steps 1–3 permitem M1 seguinte só em hit-confirm, step 2 também permite Skill/Dash; o finisher causa knockback horizontal (`32`), adiciona `0.20s` de recovery no whiff e tem `0.28s` de recovery se bloqueado.
- **Para Cima (atalho de mover frente + ataque; padrão `W` + `Clique Esq.`):** startup/total mais arriscados (`+8%`); steps 1–3 permitem M1 seguinte após hit-confirm, step 3 também permite Skill/Dash; o finisher lança (`y = +22`) para perseguição aérea e adiciona `0.24s` de recovery no whiff.
- **Para Baixo (atalho de mover trás + ataque; padrão `S` + `Clique Esq.`):** startup mais lento (`+10%`), aumenta dano de guarda (`+45%`, finisher `+65%`) e é mais punível se bloqueado; steps 1–3 permitem M1 seguinte após hit-confirm e step 2 permite Skill; o finisher aplica Downslam (`y = -26`), Ground Bounce e adiciona `0.28s` no whiff.
- A direção fica travada no primeiro golpe da cadeia. Cada hit confirmado abre uma janela de cancel de `0.10s` logo após o startup; o buffer de `0.20s` permite pressionar antes do hit, mas whiff/parry/bloqueio não confirmam nem avançam a sequência. O finisher não tem cancel para M1/Skill/Dash.
- O startup/total/hitstun, knockback, dano de guarda, recovery/pushback ao bloquear e cancel windows por step são dados tipados; o loop de combate não contém tuning específico de cada personagem.
- **IA de combate (`src/ai.ts`):** usa estados de neutro, aproximação, pressão, confirmação, combo, defesa, recovery e finalização. A continuação M1 tem prioridade sobre uma nova decisão aleatória; só é solicitada após hit-confirm, contra alvo ainda vulnerável e dentro do alcance, e apenas quando `canComboCancel('m1')` permite. A IA chama o mesmo `Fighter.attackM1()` do jogador, sem ignorar recovery, bloqueio, parry ou invulnerabilidade. Fácil, Normal e Difícil variam reação, frequência de defesa, uso de recursos, rota e atraso de continuação (`0.035s`, `0.020s`, `0.005s`). Para diagnóstico no navegador, iniciar com `?aiDebug=1` registra mudanças de estado/decisão sem log por frame.
- **Combo Damage Scaling:** após o 4º golpe consecutivo, cada hit adicional sofre redução de `-12%` de dano (até o piso de `35%`).
- **Limite Anti-Infinito (`RECUPERAÇÃO!`):** ao atingir **7 hits consecutivos** (exceto Ultimate), o defensor é lançado para fora da pressão (knockback `34`, vertical `10.5`), fica em knockdown por `0.58s` e recebe `0.9s` de invulnerabilidade total, podendo reposicionar enquanto ainda está protegido após levantar. O efeito aplica hitstop (`0.10s`) e screen shake (`0.65`) para sinalizar claramente a fuga do combo.
- **Wakeup Invulnerability:** ao sair de `knockdown`, o lutador ganha **`0.65s` de invulnerabilidade** para nunca ficar preso no chão.

---

## 4. Defesa, Parry Perfeito & Z-Vanish
- **Segurar Bloqueio (atalho configurável; padrão `Clique Dir.`):**
  - Levanta escudo 3D de energia (`guard = 100`, regenera `18/s` quando solto).
  - **Bloqueia M1, Skills (`1`–`4`) e Ultimates (`R`)!**
  - Dano na guarda: `12` (leve), `28` (pesado/skill), `55` (Ultimate). Chip damage: `10%–12%`.
  - Se `guard <= 0`: **GUARDA QUEBRADA** (`hitstun = 1.15s`).
  - Guarda só entra em `idle`, `move`, `jump` ou `block`; pressionar durante startup/recovery de ataque ou skill não fica armazenado e não interrompe uma sequência M1.
- **Invulnerabilidade de evasiva:** dash tem `0.14s` de i-frames dentro de `0.22s` de ação. Avanço Perfurador de Simon mantém `0.12s` e Lagann Impact `0.10s`; os demais frames de dash/avanço podem ser punidos. Awakening, Ultimate, Parry, wakeup e recuperação anti-infinito mantêm suas janelas específicas.
- **Parry Perfeito:**
  - Bloquear dentro dos primeiros **0.15s** (9 frames) de um impacto (incluindo Skills e Ultimates!).
  - Tentar Parry consome `8` de guarda e entra em cooldown anti-spam de `0.65s` se errar (ainda permite bloqueio normal, mas sem Parry; acertar um Parry reseta o cooldown para permitir chain-parry).
  - Zera o dano, atordoa o atacante (`0.72s`), recupera `+25` de guarda e `+20%` de barra Storm.
- **Sinal visual de Parry no Online P2P:** o Host envia o estado da janela amarela de parry no snapshot; o Guest aplica a mesma cor no escudo remoto em vez de estimá-la pelo relógio local.
- **Contra-ataque após bloquear M1:** ao bloquear um M1, o defensor recebe uma janela de `0.35s`; seu próximo M1 ou Skill tem startup reduzido em `20%`. O atacante é interrompido por `0.18s` e afastado (`8` unidades/s), encerrando a cadeia. A janela não é gerada por Skills/projéteis; o custo de guarda/chip ainda se aplica, e o defensor precisa soltar a guarda para agir. Um M1 que erra não pode ser encadeado, então a recuperação restante pode ser punida.
- **Movimentação Terrestre (Naruto Storm 4 / Demon Slayer):** pulo único (`jumpsRemaining = 1`), sem voo livre e sem Z-Vanish. Perseguição aérea só ativa quando o oponente é lançado ao ar; no **3º hit aéreo**, o combo finaliza automaticamente esmagando o oponente de volta pro chão!
- **Wall Splat (Colisão na Barreira da Arena):** ser arremessado em `hitstun` ou `knockdown` contra a borda (`r >= ARENA_RADIUS - 1.2`) com velocidade radial `>= 14.5` dispara **WALL SPLAT!** (`+28` de dano de impacto não-letal, efeito de fratura na barreira, ricochete curto para 1 extensão de combo e cooldown anti-infinito de `2.8s`).
- **Zoom de Finisher, Impact Frame & FOV Kick:** o 4º golpe do combo M1, Parries e Ultimates ativam FOV Kick dinâmico (`58° → 72° → 58°`), speedlines sutis e micro slow-motion; golpes supremos e críticos (Kokusen, Vazio Roxo Ilimitado, Choque dos Tsunamis e Giga Drill Break) disparam **Impact Frame** (2–3 frames P&B invertido de alto contraste) e crateras temporárias no chão.

---

## 5. Barra de Vida Multi-Camadas (Sparking! Zero), Storm, Awakening & Ultimate
- **Barras de Vida Empilhadas (`600 HP / barra`, timer `99s`):**
  - Camadas de cor de cima para baixo: **Azul Ciano → Verde → Amarelo → Vermelho-Laranja**, mostrando a camada inferior por baixo conforme a barra atual esvazia + marcadores (pips) coloridos embaixo do HP.
  - HP base atual: Gojo `1800`, Barba Branca `2100`, Simon `1920` e Itadori `1980`.
- **Storm Gauge (`0%` a `100%`):** começa em `40%`; enche ao bater (`+5%` leve / `+9%` pesado), ao apanhar (`+9%` / `+14%`, mecânica de comeback) e no Parry (`+20%`).
- **Awakening (atalho configurável; padrão `G`, com `100%` Storm):** dura `15–16s`, muda o visual 3D do personagem, **troca as 4 habilidades para o kit desperto (`awakenedSkills`)**, zera imediatamente todos os cooldowns, dá buffs de velocidade, dano e redução de cooldown, e restaura a guarda.
- **Ultimate (atalho configurável; padrão `R`, com `100%` Storm ou durante Awakening):** cut-in cinematográfica em slow-motion + ataque assinatura de alto impacto (bloqueável e parriável).

## 6. Online P2P — Reconexão e W.O.
- Uma queda ou ausência de heartbeat pausa o combate e inicia uma janela de reconexão de `15s`; ataques, defesa e timer não avançam durante a pausa.
- Ao reconectar, o Host envia snapshot autoritativo dos lutadores, timer, round, placar e projéteis. O Guest aplica o snapshot e confirma antes de ambos retomarem.
- Sem retorno dentro do prazo, o resultado passa pelo fluxo normal de placar e XP. O Host é a autoridade padrão; se o Guest continuar conectado ao serviço de sinalização, mas o Peer do Host estiver indisponível, o Guest registra a vitória local por W.O. A arbitragem não é centralizada: se ambos os Peers ficarem inacessíveis, não há como garantir que o resultado/XP seja persistido no dispositivo desconectado.

## 7. Hitboxes configuráveis
- Os M1 usam hitboxes de cápsula com raio por step em `attackRoutes`; skills e Ultimates definem forma e dimensões em `FighterConfig`. A hurtbox dos lutadores é uma cápsula vertical aproximada, escalada pelo tamanho do modelo, e não depende dos ossos da animação.
- Projéteis usam raio configurado e teste varrido entre a posição anterior e a atual para reduzir atravessamentos em alta velocidade. A mesma geometria é usada no host para acerto; os snapshots online continuam replicando apenas os resultados/estados autoritativos.
- Nos ataques que causam dano, a hitbox apenas determina contato e o caminho existente de `receiveHit()` preserva bloqueio, Parry, invulnerabilidade, hitstun e callbacks. Efeitos de controle sem dano conservam seus tratamentos próprios, sem ganhar alcance fora da geometria configurada; nenhuma hitbox concede cancelamento ou ignora recovery.

## 8. Assistências
- Atalho configurável, padrão `Q`. A seleção oferece `AUTO` (outro personagem existente do roster) ou uma escolha manual diferente do lutador principal; não exige ampliar o elenco nem permite duplicata no mesmo time. O retrato do suporte e o anel de recarga aparecem junto ao retrato principal no HUD.
- Uma assistência executa um M1 neutro pela mesma máquina de estados, frame data, hitbox, `attackM1()` e `receiveHit()` dos lutadores principais; pode errar, ser bloqueada ou sofrer Parry. Não cria dano garantido nem continua combos por fora das regras normais.
- Disponível até `14` unidades do alvo, salvo durante hitstun/knockdown/getup/Ultimate do invocador ou invulnerabilidade do alvo. O suporte entra perto do oponente com startup e recovery herdados de seu M1, atua por até `1.35s` e inicia cooldown de `14s` mesmo se errar ou for defendido.
- No modo AI, o oponente também pode chamar assistência após hit confirmado: probabilidade de `12%` (Fácil), `35%` (Normal) e `65%` (Difícil) por confirmação. No Online P2P, cada lado envia sua própria escolha no lobby; o Host executa a ação e replica estado, presença e cooldown do suporte nos snapshots.

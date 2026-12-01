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

### Janelas de Cancelamento (`canComboCancel()`)
- Durante `attack` (`stateTimer < 0.34s`) ou fim de `skill` (`stateTimer < 0.28s`):
  - **Dash Cancel (atalho configurável; padrão `Shift`):** custa `10%` de barra Storm (gestão de recurso estilo Ki do *Sparking! Zero*), cancela imediatamente em Dragon Dash / Perseguição e reseta `comboStep = 0`.
  - **Skill Cancel (`1`–`4`):** cancela direto em habilidade (com trava global de `0.9s` entre skills para evitar spam caótico; skills resetam `comboStep = 0` para estender combos com M1!).
  - **Jump Cancel (atalho configurável; padrão `Espaço`):** salta para seguir no ar.
  - **Awakening / Ultimate Cancel (atalhos configuráveis; padrões `G` / `R`):** cancela para transformação ou Ultimate.

Os atalhos de teclado e mouse podem ser reatribuídos pelo botão **ATALHOS** no menu; as escolhas são salvas no `localStorage` e aplicadas imediatamente. Padrões: movimento `WASD`, pulo `Espaço`, dash `Shift`, ataque `LMB`, guarda `RMB`, skills `1`–`4`, Awakening `G`, Ultimate `R` e Lock-On `Tab`.

---

## 3. Sistema de Combos, Frame Data por Arquétipo & Proteção Anti-Infinito
Todo lutador possui `frameData` própria em `src/fighters/configs.ts` (**Startup → Active → Recovery**):

| Lutador | Arquétipo | Startup (Leve / Finisher) | Total (Leve / Finisher) | Dano M1 (L / F) | Dano na Guarda (L / F) | Alcance | Especial |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Simon** | Rushdown | `0.09s / 0.18s` | `0.28s / 0.48s` | `34 / 58` | `10 / 22` | `3.6` | Mais rápido nas trocas de perto (~0.20s/hit) |
| **Gojo** | Técnico | `0.14s / 0.24s` | `0.36s / 0.56s` | `38 / 65` | `12 / 26` | `3.8` | Equilibrado + setups espaciais (~0.27s/hit) |
| **Barba Branca** | Heavy Brawler | **`0.34s / 0.50s`** | **`0.72s / 1.00s`** | **`74 / 125`** | **`28 / 48`** | **`5.0`** | **3x mais lento e pesado** (~0.60s/hit), *wind-up* visível + **Super Armor** apenas após 55% do startup (interrompível por M1 rápidos no início) + hitstop/hitstun pesados |

- **Skills com Frame Data (`startup` + `recovery`):** toda skill em `src/fighters/configs.ts` tem tempo de carga visual antes de disparar (ex.: Barba Branca `0.28s–0.48s`, Gojo `0.10s–0.48s`, Simon `0.14s–0.36s`) e pode ser interrompida durante o startup por golpes pesados/skills.

Combo M1 de 4 hits (`comboResetTimer >= 1.4s`):
- **Neutro (atalho de ataque; padrão `Clique Esq.`):** 4º golpe faz **Smash Knockback** horizontal.
- **Para Cima (atalho de mover frente + ataque; padrão `W` + `Clique Esq.`):** 4º golpe faz **Lançamento Aéreo** (`y = +22`), permitindo **Perseguição Aérea** com o atalho de dash (padrão `Shift`) e combo completo no ar com gravidade suavizada (`0.12x` durante `airSuspendTimer`).
- **Para Baixo (atalho de mover trás + ataque; padrão `S` + `Clique Esq.`):** 4º golpe faz **Downslam** (`y = -26`) com **Ground Bounce** (`y = +11.5` ao tocar o chão).
- **Combo Damage Scaling:** após o 4º golpe consecutivo, cada hit adicional sofre redução de `-12%` de dano (até o piso de `35%`).
- **Limite Anti-Infinito (`RECUPERAÇÃO!`):** ao atingir **9 hits consecutivos** (exceto Ultimate), o defensor é arremessado para o neutro com **`0.95s` de invulnerabilidade**.
- **Wakeup Invulnerability:** ao sair de `knockdown`, o lutador ganha **`0.65s` de invulnerabilidade** para nunca ficar preso no chão.

---

## 4. Defesa, Parry Perfeito & Z-Vanish
- **Segurar Bloqueio (atalho configurável; padrão `Clique Dir.`):**
  - Levanta escudo 3D de energia (`guard = 100`, regenera `18/s` quando solto).
  - **Bloqueia M1, Skills (`1`–`4`) e Ultimates (`R`)!**
  - Dano na guarda: `12` (leve), `28` (pesado/skill), `55` (Ultimate). Chip damage: `10%–12%`.
  - Se `guard <= 0`: **GUARDA QUEBRADA** (`hitstun = 1.15s`).
- **Parry Perfeito:**
  - Bloquear dentro dos primeiros **0.15s** (9 frames) de um impacto (incluindo Skills e Ultimates!).
  - Tentar Parry consome `8` de guarda e entra em cooldown anti-spam de `0.65s` se errar (ainda permite bloqueio normal, mas sem Parry; acertar um Parry reseta o cooldown para permitir chain-parry).
  - Zera o dano, atordoa o atacante (`0.72s`), recupera `+25` de guarda e `+20%` de barra Storm.
- **Movimentação Terrestre (Naruto Storm 4 / Demon Slayer):** pulo único (`jumpsRemaining = 1`), sem voo livre e sem Z-Vanish. Perseguição aérea só ativa quando o oponente é lançado ao ar; no **3º hit aéreo**, o combo finaliza automaticamente esmagando o oponente de volta pro chão!
- **Wall Splat (Colisão na Barreira da Arena):** ser arremessado em `hitstun` ou `knockdown` contra a borda (`r >= ARENA_RADIUS - 1.2`) com velocidade radial `>= 14.5` dispara **WALL SPLAT!** (`+28` de dano de impacto não-letal, efeito de fratura na barreira, ricochete curto para 1 extensão de combo e cooldown anti-infinito de `2.8s`).
- **Zoom de Finisher, Impact Frame & FOV Kick:** o 4º golpe do combo M1, Parries e Ultimates ativam FOV Kick dinâmico (`58° → 72° → 58°`), speedlines sutis e micro slow-motion; golpes supremos e críticos (Kokusen, Vazio Roxo Ilimitado, Choque dos Tsunamis e Giga Drill Break) disparam **Impact Frame** (2–3 frames P&B invertido de alto contraste) e crateras temporárias no chão.

---

## 5. Barra de Vida Multi-Camadas (Sparking! Zero), Storm, Awakening & Ultimate
- **Barras de Vida Empilhadas (`800 HP / barra`, timer `180s`):**
  - Camadas de cor de cima para baixo: **Azul Ciano → Verde → Amarelo → Vermelho-Laranja**, mostrando a camada inferior por baixo conforme a barra atual esvazia + marcadores (pips) coloridos embaixo do HP.
  - Referência de barras: Gojo `2400 HP` (3 barras), Simon `2560 HP` (3.2 barras), Barba Branca `3000 HP` (3.75 barras).
- **Storm Gauge (`0%` a `100%`):** começa em `40%`; enche ao bater (`+5%` leve / `+9%` pesado), ao apanhar (`+9%` / `+14%`, mecânica de comeback) e no Parry (`+20%`).
- **Awakening (atalho configurável; padrão `G`, com `100%` Storm):** dura `15–16s`, muda o visual 3D do personagem, **troca as 4 habilidades para o kit desperto (`awakenedSkills`)**, zera imediatamente todos os cooldowns, dá buffs de velocidade, dano e redução de cooldown, e restaura a guarda.
- **Ultimate (atalho configurável; padrão `R`, com `100%` Storm ou durante Awakening):** cut-in cinematográfica em slow-motion + ataque assinatura de alto impacto (bloqueável e parriável).

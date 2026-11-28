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
  - **Dash Cancel (`Shift` / `Q`):** cancela imediatamente em Dragon Dash / Perseguição e reseta `comboStep = 0`.
  - **Skill Cancel (`1`–`4`):** cancela direto em habilidade (e skills também resetam `comboStep = 0` para estender combos com M1!).
  - **Jump Cancel (`Espaço`):** salta para seguir no ar.
  - **Awakening / Ultimate Cancel (`G` / `R`):** cancela para transformação ou Ultimate.

---

## 3. Sistema de Combos (3 Rotas Direcionais)
Combo M1 de 4 hits (`comboResetTimer = 1.15s`):
- **Neutro (`Clique Esq.` / `J`):** 4º golpe faz **Smash Knockback** horizontal.
- **Para Cima (`W` + `Clique Esq.`):** 4º golpe faz **Lançamento Aéreo** (`y = +22`), permitindo **Perseguição Aérea** com `Shift`/`Q` e combo completo no ar com gravidade suavizada (`0.12x` durante `airSuspendTimer`).
- **Para Baixo (`S` + `Clique Esq.`):** 4º golpe faz **Downslam** (`y = -26`) com **Ground Bounce** (`y = +11.5` ao tocar o chão).

---

## 4. Defesa, Parry Perfeito & Z-Vanish
- **Segurar Bloqueio (`F` ou `Clique Dir.`):**
  - Levanta escudo 3D de energia (`guard = 100`, regenera `18/s` quando solto).
  - **Bloqueia M1, Skills (`1`–`4`) e Ultimates (`R`)!**
  - Dano na guarda: `12` (leve), `28` (pesado/skill), `55` (Ultimate). Chip damage: `10%–12%`.
  - Se `guard <= 0`: **GUARDA QUEBRADA** (`hitstun = 1.15s`).
- **Parry Perfeito:**
  - Bloquear dentro dos primeiros **0.28s** de um impacto (incluindo Skills e Ultimates!).
  - Zera o dano, atordoa o atacante (`0.72s`), recupera `+25` de guarda e `+20%` de barra Storm.
- **Z-Vanish (Teleporte de Esquiva):**
  - Pressionar `Shift` / `Q` durante `hitstun` ou `knockdown`.
  - Custo: `22%` de barra Storm • Cooldown: `2.6s` • Invulnerabilidade: `0.42s`.
  - Teleporta instantaneamente atrás do oponente.

---

## 5. Barra Storm, Awakening & Ultimate
- **Storm Gauge (`0%` a `100%`):** começa em `40%`; enche ao bater (`+6%` leve / `+11%` pesado), ao apanhar (`+8%` / `+14%`, mecânica de comeback) e no Parry (`+20%`).
- **Awakening (`G` com `100%` Storm):** dura `16s`, muda o visual 3D do personagem, dá buffs de velocidade, dano e redução de cooldown, e restaura a guarda.
- **Ultimate (`R` com `100%` Storm ou durante Awakening):** cut-in cinematográfico em slow-motion + ataque assinatura de alto impacto (bloqueável e parriável).

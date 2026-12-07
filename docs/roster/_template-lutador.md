# Template Oficial de Lutador — *Pelea De Animes*

Use obrigatoriamente este modelo antes de implementar um novo personagem (ex.: Lutadores #7 e #8) ou fazer rework completo de um lutador existente. Nenhum lutador pode entrar no jogo sem cumprir 100% dos blocos de **Combate** e de **Apresentação Anti-Slop**.

---

## 1. Identidade & Direção Editorial
- **ID:** `slug_lowercase`
- **Nome Oficial:** `NOME EM CAIXA ALTA`
- **Obra / Anime:** Nome da Série
- **Título (HUD):** Subtítulo curto em PT-BR
- **Tagline (Seleção):** 1 frase direta em PT-BR resumindo o estilo de luta
- **Arquétipo:** `Rushdown` | `Zoner / Controle` | `Heavy Brawler` | `Setup / Trap` | `Duelista Técnico` | `Transformação / Install`
- **Idioma:** **100% PT-BR** em nomes/descrições de skills, passivas e frases (permitido manter apenas termos canônicos consagrados da obra, como *Chidori*, *Kokusen*, *Giga Drill Break*).
- **Paleta Autoral (Proibido copiar tokens default do Tailwind):**
  - `primaryColor` / `accentHex`: `#......`
  - `secondaryColor` / `secondaryHex`: `#......`

---

## 2. Atributos Base & Frame Data (`src/fighters/<id>/config.ts`)
- **Max HP:** `1800` a `2100` (`600 HP` por barra empilhada; ágil/zoner `1800–1900`, equilibrado `1900–1980`, colosso `2050–2100`)
- **Move Speed:** `10.2` a `13.6`
- **Scale:** `0.96` a `1.28`
- **M1 Base Damage:** `47` a `66`
- **Frame Data (`lightStartup / lightTotal / heavyStartup / heavyTotal`):**
  - Rápido (`0.09s–0.12s`), Padrão (`0.13s–0.15s`), Pesado (`0.20s–0.25s`)
  - `hitstunLight`: `0.36s–0.50s` • `meleeRange`: `3.5–4.4`
  - `guardDamageLight / guardDamageHeavy`: `10–22` / `22–40`

---

## 3. Kit Completo de Combate

### 3.1. Rotas de M1 (`attackRoutes` + `aerialCombo`)
- **Passos 1 a 3:** coreografia com `ComboPoseKey[]` + curva de avanço `motion` + `ComboHitEvent[]` (com `hitstop` explícito por impacto).
- **4º Comando Direcional:**
  - `Neutro`: knockback horizontal forte (habilita *Wall Splat* na borda).
  - `Frente (up)`: lançamento vertical (`y = +22`) habilitando perseguição aérea.
  - `Trás (down)`: *Downslam* (`y = -26`) derrubando em *knockdown*.
- **Combo Aéreo:** etapas aéreas próprias ou finalizador aéreo definido.

### 3.2. Agarrão Terrestre (`E` — `GrabDefinition`)
- **Nome em PT-BR + Tipo de Impacto:** (`repulsion` | `quake` | `drill` | `spin` | `lightning` | dedicado)
- **Poses de `windup`, `attacker`, `defender`, `recovery` e trajetória `motion`** (`108` DMG universal, `15f` startup, `8f` ativo, `37f` whiff recovery).

### 3.3. Assistência (`Q` — `AssistConfig`)
- **Assinatura curta chamada pelo parceiro:** entrada (`hold` de longe ou `approach` avançando), `startup`, `damage` (`55–80`), `hitstun` e regra de interrupção limpa.

### 3.4. As 4 Habilidades Base (`1`–`4`) e 4 Despertas (`awakenedSkills`)
Respeitar obrigatoriamente a taxonomia de slots: `1: offense`, `2: utility`, `3: engage`, `4: signature`.

|Forma | Slot | Categoria | Nome (PT-BR) | Cooldown | Dano | Startup / Recovery | Contramedida Clara |
| :--- | :---: | :--- | :--- | :---: | :---: | :---: | :--- |
| Base | `1` | `offense` | ... | `7–14s` | ... | `...s / ...s` | Bloqueável / Parry / Esquiva lateral |
| Base | `2` | `utility` | ... | `7.5–18s` | ... | `...s / ...s` | ... |
| Base | `3` | `engage` | ... | `7.5–15s` | ... | `...s / ...s` | ... |
| Base | `4` | `signature` | ... | `12–20s` | ... | `...s / ...s` | ... |
| Desperto | `1–4` | Mesma ordem | Kit evoluído ou transformado | ... | ... | ... | ... |

### 3.5. Awakening (`G` — `100%` Storm) & Ultimates (`R`)
- **Awakening (`15s–18s`):** nome, frase de *cut-in* em PT-BR, transformação visual clara no rig 3D e multiplicadores (`speedMult`, `damageMult`, `cooldownMult`).
- **Ultimate Base (`50` Storm, sem cut-in longo):** abertura confirmável via hitbox (`225–250` DMG total), bloqueável/parriável e punível no whiff (`1.35s` recovery).
- **Ultimate Desperta (consome Awakening, com cut-in cinematográfico após hit-confirm):** abertura bloqueável/parriável → câmera dedicada em slow-motion (`1.55s–1.85s`) → impacto final (`290–350` DMG).

---

## 4. Checklist Obrigatório de Apresentação Anti-Slop (Bloqueante)
Antes de considerar o lutador pronto, marque todos os itens:
- [ ] **Modelo 3D *Stylized Blocky V3*:** usa `toonMat` consistente + contorno preto *nanquim* (`addNormalOutline`, excluindo globos oculares/detalhes minúsculos) + encaixe em `FighterRig` com pelve separada do tronco.
- [ ] **Rosto Dedicado (`src/textures.ts` + `buildAnimeHead`):** possui ramo explícito em `createFaceDecalTexture` (nunca cair no `else` de outro lutador!) com expressões neutra, ataque e dor.
- [ ] **Retrato 3D Padronizado (`public/portraits/<id>.webp`):** gerado pelo pipeline de busto 3D estilizado (`512×512`, <`50 KB`, fundo gráfico diagonal + contorno nanquim) e registrado em `src/ui/portraits.ts` com `import.meta.env.BASE_URL`.
- [ ] **Posturas Próprias (Zero Zumbi / Zero Naruto-Run copiado):** possui *idle*, caminhada, *dash* e poses para **todas** as 8 skills (nenhuma skill caindo no fallback genérico de braços esticados).
- [ ] **Identidade Sonora (`src/audio.ts`):** `finisherTone` próprio, categoria correta de som de impacto (`slash`, `blunt`, `drill`, `fire/lightning`, etc. — nunca `punch()` genérico em lâmina/energia!) e entradas dedicadas em `ultimateStart()` / `ultimateImpact()`.
- [ ] **IA & Testes:** pesos `aiWeights` configurados, políticas de skill em `src/aiSkillPolicy.ts`, `npm run build` e `npm test` passando 100%.

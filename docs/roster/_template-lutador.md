# Template de Ficha de Lutador — Crossover Roster

Use este modelo antes de adicionar um personagem em `src/fighters/configs.ts` e `src/fighters/models.ts`.

---

## Identidade
- **ID:** `slug_lowercase`
- **Nome:** Nome do Lutador
- **Obra / Anime:** Nome da Série
- **Título:** Subtítulo exibido no HUD
- **Arquétipo:** `Rushdown` | `Zoner` | `Brawler` | `Setup / Técnico` | `Transformação`
- **Visual 3D Procedural:** (silhueta, cabelo/chapéu, roupa/capa, arma, cores primária e secundária)

## Atributos Base
- **Max HP:** `1000` (referência: ágil `950–1050`, padrão `1000–1100`, tanque `1150–1250`)
- **Move Speed:** `11.0` a `14.5`
- **Scale:** `0.95` a `1.30`
- **M1 Base Damage:** `30` a `45`

## Kit de 4 Habilidades (`1`–`4`)
| Slot | Nome | Função (Neutro / Extender / Finisher / Setup) | Cooldown | Dano | Alcance | Contramedida |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| `1` | ... | ... | `5.0s` | `80` | `18` | Bloqueável / Sidestep |
| `2` | ... | ... | `6.0s` | `95` | `22` | Bloqueável / Parry |
| `3` | ... | ... | `6.5s` | `90` | `16` | Bloqueável / Vanish |
| `4` | ... | ... | `10.5s` | `160` | `28` | Bloqueável / Dash lateral |

## Awakening (`G`)
- **Nome:** ...
- **Frase Cut-in:** `"..."`
- **Mudança Visual 3D:** (aura, olhos, arma, acessórios orbitando)
- **Buffs:** `speedMult`, `damageMult`, `cooldownMult`, `duration`

## Ultimate (`R`)
- **Nome:** ...
- **Frase Cut-in:** `"..."`
- **Roteiro (3–5s):** Startup/Flash → Build-up 3D → Detonação
- **Dano Base:** `310–360` (sempre bloqueável/parriável conforme `docs/combat-core.md`)

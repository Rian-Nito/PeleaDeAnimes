# Câmera 3D & Mapeamento de Controles

## 1. Mapeamento Universal de Controles
| Input | Ação |
| :--- | :--- |
| `WASD` / Setas | Mover em 3D (e controlar projéteis guiados como o Azul do Gojo) |
| `Espaço` | Pulo / Pulo Duplo / Jump Cancel |
| `Shift` / `Q` | Dash / Sidestep (`A`/`D`) / Perseguição Aérea / Dash Cancel / Z-Vanish |
| `Clique Esq.` / `J` | M1 Neutro (Smash) |
| `W` + `Clique Esq.` | M1 Cima (Lançamento Aéreo) |
| `S` + `Clique Esq.` | M1 Baixo (Downslam + Ground Bounce) |
| `Segurar F` / `Clique Dir.` | Bloqueio 3D (timing `<= 0.28s` = Parry Perfeito) |
| `1`, `2`, `3`, `4` | As 4 Habilidades do Lutador (cancelam e estendem combos) |
| `G` | Awakening |
| `R` | Ultimate |
| `Tab` | Alternar Câmera Lock-On (ligada por padrão) |
| `T` | (Modo Treino) Mostrar / Ocultar painel de configurações e Frame Data |
| `Backspace` | (Modo Treino) Resetar posições, HP, guarda e cooldowns instantaneamente |
| `Esc` | Voltar ao Menu de Seleção |

## 2. Regras da Câmera Dinâmica (`src/game.ts`)
- **Lock-On Over-the-Shoulder:** posiciona-se atrás e levemente deslocada à direita do P1 (`right * 2.4`), ajustando distância conforme a separação dos lutadores (`9.5` a `14.5` unidades) e acompanhando a altura média (`avgY * 0.45`) em lutas aéreas.
- **Câmera Cinematográfica:** durante Awakening (`1.15s`) e Ultimate (`1.55s`), aproxima-se em ângulo heroico do lutador ativo em slow-motion (`dt * 0.25`) junto com as barras pretas e banner de cut-in.
- **Limites da Arena:** plataforma circular de raio `ARENA_RADIUS = 32` (`src/arena.ts`).

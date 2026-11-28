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
- **Lock-On Over-the-Shoulder Suavizado:** posiciona-se atrás e levemente deslocada à direita do jogador (`right * 2.35`), amortecendo suavemente a elevação aérea (`camSmoothedAirY`), afastando o zoom automaticamente quando há grande diferença de altura (`verticalGap`) e suavizando o `camLookTarget` para whip-pans limpos em teleportes.
- **Anti-Clip de Parede e Pilares:** trava o raio horizontal da câmera dentro de `ARENA_RADIUS - 1.4` (`y >= 1.65`), elevando sutilmente a altura e abrindo levemente o FOV quando o jogador encosta na borda para nunca atravessar os pilares externos.
- **Câmera Cinematográfica Dedicada por Lutador:** durante Awakening (`1.15s`) e Ultimate (`1.55s`), executa ângulos coreografados exclusivos em slow-motion (`dt * 0.25`): close-up nos Seis Olhos → abertura pro Buraco Negro (*Gojo*), contra-plongée de Titã → panorâmica dos Tsunamis Gêmeos (*Barba Branca*) e órbita espiral → enquadramento diagonal da Giga Drill (*Simon*).
- **Limites da Arena & Wall Splat:** plataforma circular de raio `ARENA_RADIUS = 32` (`src/arena.ts`) com cortina sutil de contenção energética para leitura espacial de *Wall Splat*.

# Câmera 3D & Mapeamento de Controles

## 1. Mapeamento Universal de Controles
| Input | Ação |
| :--- | :--- |
| `WASD` (padrão, configurável) | Mover em 3D (e controlar projéteis guiados como o Azul do Gojo) |
| `Espaço` (padrão, configurável) | Pulo / Pulo Duplo / Jump Cancel |
| `Shift` (padrão, configurável) | Dash / Sidestep (direções laterais) / Perseguição Aérea / Dash Cancel |
| `Clique Esq.` (padrão, configurável) | M1 Neutro (Smash) |
| Mover Frente + ataque | M1 Cima (Lançamento Aéreo) |
| Mover Trás + ataque | M1 Baixo (Downslam + Ground Bounce) |
| `Clique Dir.` (padrão, configurável) | Bloqueio 3D (timing `<= 0.28s` = Parry Perfeito) |
| `1`, `2`, `3`, `4` (padrão, configuráveis) | As 4 Habilidades do Lutador (cancelam e estendem combos) |
| `Q` (padrão, configurável) | Chamar assistência do roster atual |
| `G` (padrão, configurável) | Awakening |
| `R` (padrão, configurável) | Ultimate |
| `Tab` (padrão, configurável) | Alternar Câmera Lock-On (ligada por padrão) |
| `T` | (Modo Treino) Mostrar / Ocultar painel de configurações e Frame Data |
| `Backspace` | (Modo Treino) Resetar posições, HP, guarda e cooldowns instantaneamente |
| `Esc` | Voltar ao Menu de Seleção |

Use **ATALHOS** no menu para reatribuir as ações a qualquer tecla ou botão do mouse. As configurações são persistidas no `localStorage` e os rótulos da hotbar são atualizados em tempo real. A assistência seleciona automaticamente outro lutador do roster para cada lutador principal, então não depende de personagens adicionais.

## 2. Regras da Câmera Dinâmica (`src/game.ts`)
- **Lock-On Over-the-Shoulder Suavizado:** posiciona-se atrás e levemente deslocada à direita do jogador (`right * 2.35`), amortecendo suavemente a elevação aérea (`camSmoothedAirY`), afastando o zoom automaticamente quando há grande diferença de altura (`verticalGap`) e suavizando o `camLookTarget` para whip-pans limpos em teleportes.
- **Anti-Clip de Parede e Pilares:** trava o raio horizontal da câmera dentro de `ARENA_RADIUS - 1.4` (`y >= 1.65`), elevando sutilmente a altura e abrindo levemente o FOV quando o jogador encosta na borda para nunca atravessar os pilares externos.
- **Câmera Cinematográfica Dedicada por Lutador:** durante Awakening (`1.15s`) e Ultimate (`1.55s`), executa ângulos coreografados exclusivos em slow-motion (`dt * 0.25`): close-up nos Seis Olhos → abertura pro Buraco Negro (*Gojo*), contra-plongée de Titã → panorâmica dos Tsunamis Gêmeos (*Barba Branca*) e órbita espiral → enquadramento diagonal da Giga Drill (*Simon*).
- **Limites da Arena & Wall Splat:** plataforma circular de raio `ARENA_RADIUS = 32` (`src/arena.ts`) com cortina sutil de contenção energética para leitura espacial de *Wall Splat*.

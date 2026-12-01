# Câmera 3D & Mapeamento de Controles

## 1. Mapeamento Universal de Controles
| Input | Ação |
| :--- | :--- |
| `WASD` (padrão, configurável) | Mover em 3D (e controlar projéteis guiados como o Azul do Gojo) |
| `Espaço` (padrão, configurável) | Pulo / Pulo Duplo / Jump Cancel |
| `Shift` (padrão, configurável) | Dash ofensivo no chão sem direção ou para o alvo, Sidestep/Recuo, Perseguição Aérea ou Dash Cancel |
| `Clique Esq.` (padrão, configurável) | M1 Neutro (Smash) |
| Mover Frente + ataque | M1 Cima (Lançamento Aéreo) |
| Mover Trás + ataque | M1 Baixo (Downslam e queda) |
| Lado ou trás + `Shift` quando estiver caído no chão | Rolagem de recuperação gratuita |
| `Clique Dir.` (padrão, configurável) | Bloqueio 3D (timing `<= 0.28s` = Parry Perfeito) |
| `E` (padrão, configurável) | Agarrão com passada do Itadori |
| `1`, `2`, `3`, `4` (padrão, configuráveis) | As 4 Habilidades do Lutador (cancelam e estendem combos) |
| `Q` (padrão, configurável) | Chamar assistência ou ativar Combo Breaker em hitstun após dois impactos |
| `G` (padrão, configurável) | Awakening |
| `R` (padrão, configurável) | Ultimate |
| `F2` | Painel local de diagnóstico de combate, inclusive no online |
| `Tab` (padrão, configurável) | Alternar Câmera Lock-On (ligada por padrão) |
| `T` | (Modo Treino) Mostrar / Ocultar painel de configurações e Frame Data |
| `Backspace` | (Modo Treino) Resetar posições, HP, guarda e cooldowns instantaneamente |
| `Esc` | Voltar ao Menu de Seleção |

Itadori e Gojo escolhem a direção no quarto clique. Itadori usa Punho Divergente no neutro, uppercut com frente e Kokusen descendente com trás. Gojo usa repulsão de palmas, chute ascendente e varrida descendente. Simon e Barba Branca escolhem a direção no primeiro clique.

Use **ATALHOS** no menu para reatribuir as ações a qualquer tecla ou botão do mouse. As configurações são persistidas no `localStorage` e os rótulos da hotbar são atualizados em tempo real. A assistência seleciona automaticamente outro lutador do roster para cada lutador principal, então não depende de personagens adicionais.

## 2. Regras da Câmera Dinâmica (`src/game.ts`)

- **Combo M1:** com Lock-On, o primeiro M1 mantém o enquadramento normal. Ao iniciar a segunda etapa confirmada da sequência, a câmera orbita progressivamente até cerca de 60° e mira entre os lutadores. O enquadramento acompanha a separação e a altura do alvo. Após confirmar o finalizador, a câmera conserva o ângulo lateral por 0,32 s, inclusive no Guest. Perto da borda, prefere o lado voltado para dentro da arena.

- **Base de movimento:** com Lock-On, frente e trás seguem o eixo entre lutadores e esquerda e direita usam a tangente. Em câmera livre, os comandos seguem a orientação base da câmera. O Blue guiado continua usando a direção da câmera renderizada. No P2P, o Guest envia o estado do próprio Lock-On para a simulação do Host.
- **Cruzamentos próximos:** abaixo de `0,65` unidade de separação horizontal, a câmera conserva a última orientação. Quando o alvo reaparece do outro lado, a órbita gira no máximo `5,5 rad/s`. A posição da câmera também respeita o limite da arena após o shake.
- **Suavidade entre ticks:** a câmera acompanha as posições interpoladas de renderização. Colisão, alcance e direção dos controles continuam usando os estados da simulação a 60 Hz. O shake é aplicado à posição final da câmera sem alterar a posição base do próximo quadro.
- **Lock-On Over-the-Shoulder Suavizado:** posiciona-se atrás e levemente deslocada à direita do jogador (`right * 2.35`), amortecendo suavemente a elevação aérea (`camSmoothedAirY`), afastando o zoom automaticamente quando há grande diferença de altura (`verticalGap`) e suavizando o `camLookTarget` para whip-pans limpos em teleportes.
- **Anti-Clip de Parede e Pilares:** trava o raio horizontal da câmera dentro de `ARENA_RADIUS - 1.4` (`y >= 1.65`), elevando sutilmente a altura e abrindo levemente o FOV quando o jogador encosta na borda para nunca atravessar os pilares externos. Em andares da Torre do Grau Especial, o limite efetivo temporário é raio `21` e a câmera acompanha esse limite.
- **Sequência de Kokusen:** após confirmar a abertura da Ultimate base do Itadori, o Lock-On usa a órbita lateral dos combos e mantém os dois lutadores em quadro.
- **Santuário Malevolente:** após a confirmação da abertura, a câmera recua e sobe para incluir o templo atrás do Sukuna e o alvo dos cortes.
- **Câmera Cinematográfica Dedicada por Lutador:** durante Awakening (`1.15s`) e apenas após hit-confirm de Ultimate desperta (duração configurada por lutador, `1.55–1.85s`), executa ângulos coreografados exclusivos em slow-motion (`dt * 0.25`): close-up nos Seis Olhos → abertura pro Buraco Negro (*Gojo*), contra-plongée de Titã → panorâmica dos Tsunamis Gêmeos (*Barba Branca*) e órbita espiral → enquadramento diagonal da Giga Drill (*Simon*). O Host envia a duração efetiva ao Guest junto ao evento cinematográfico.
- **Limites da Arena & Wall Splat:** plataforma circular de raio `ARENA_RADIUS = 32` (`src/arena.ts`) com cortina sutil de contenção energética para leitura espacial de *Wall Splat*.

No menu, **Guia de golpes** mostra os comandos configurados, categorias e descrições das formas base e desperta de cada lutador.

O painel de diagnóstico mostra RTT no online, distância e diferença de altura, estado e tempo restante dos lutadores, HP, Storm, invulnerabilidade, recargas e último contato registrado. Host e Guest podem abrir o painel independentemente.

Na HUD de partida, as skills do jogador local ficam no centro inferior, com ícones de categoria e recarga sobre o ícone. O jogador local aparece no topo esquerdo, inclusive como Guest. O tempo de recarga do assist aparece junto do retrato, e as duas cargas compartilhadas entre ataque do assist e Combo Breaker ficam ao lado do retrato. No treino, clique em Treino ou pressione T para abrir e recolher o painel.

No treino, CD Zero inclui o assist e o breaker. O dummy pode pular, tentar parry ou recuar com backdash. A distância escolhida é usada ao resetar as posições. No online, F2 abre o diagnóstico para os dois. O Host pode ativar Modo teste, CD Zero, Storm 100%, Auto-vida ou Resetar luta. O modo teste pausa o cronômetro e o nocaute não dá ponto.

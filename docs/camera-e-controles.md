# Câmera 3D & Mapeamento de Controles

## 1. Mapeamento Universal de Controles
| Input | Ação |
| :--- | :--- |
| `WASD` (padrão, configurável) | Mover em 3D (e controlar projéteis guiados como o Azul do Gojo) |
| `Espaço` (padrão, configurável) | Pulo único / Jump Cancel pós-skill (segurar no ar plana no Selo Nv. 2 do Sasuke) |
| `Shift` (padrão, configurável) | Dash ofensivo no chão sem direção ou para o alvo, Sidestep/Recuo, Perseguição Aérea ou Dash Cancel |
| `Clique Esq.` (padrão, configurável) | M1 Neutro (Smash) |
| Mover Frente + ataque | M1 Cima (Lançamento Aéreo) |
| Mover Trás + ataque | M1 Baixo (Downslam e queda) |
| Lado ou trás + `Shift` quando estiver caído no chão | Rolagem de recuperação gratuita |
| `Clique Dir.` (padrão, configurável) | Bloqueio 3D (timing `<= 0.15s` / `9f` = Parry Perfeito) |
| `E` (padrão, configurável) | Agarrão terrestre do lutador selecionado |
| `1`, `2`, `3`, `4` (padrão, configuráveis) | As 4 Habilidades do Lutador (cancelam e estendem combos) |
| `Q` (padrão, configurável) | Chamar assistência ou ativar Combo Breaker em hitstun após dois impactos |
| `G` (padrão, configurável) | Awakening |
| `R` (padrão, configurável) | Ultimate |
| `F2` | Diagnóstico de frames no treino local |
| `Tab` (padrão, configurável) | Alternar Câmera Lock-On (ligada por padrão) |
| `T` | (Modo Treino) Mostrar / Ocultar painel de configurações e Frame Data |
| `Backspace` | (Modo Treino) Resetar posições, HP, guarda e cooldowns instantaneamente |
| `Esc` | Voltar ao Menu de Seleção |

No chão, os lutadores escolhem a direção no quarto clique. Frente lança, trás derruba e o comando sem direção usa o finalizador neutro. Itadori usa Punho Divergente, uppercut e Kokusen descendente. Gojo usa repulsão de palmas, chute ascendente e varrida descendente. Barba Branca usa corte sísmico, ruptura ascendente e impacto tectônico.

Use **ATALHOS** no menu para reatribuir as ações a qualquer tecla ou botão do mouse. As configurações são persistidas no `localStorage` e os rótulos da hotbar são atualizados em tempo real. A assistência seleciona automaticamente outro lutador do roster para cada lutador principal, então não depende de personagens adicionais.

## 2. Regras da Câmera Dinâmica (`src/game.ts`)

O HUD exibe impactos e dano a partir do segundo acerto do combo. A contagem encerra quando o defensor volta a agir após a reação ou a levantada. Chip de guarda fica fora da contagem. Em partidas online, o Host envia a contagem ao Guest.

O retrato do Assist mostra os segundos de combate ativo para a próxima carga. Com uma carga disponível, `+1 em Ns` indica quando a segunda chega. Os dois marcadores mostram o saldo usado por Assist e Breaker.

- **Combo M1:** com Lock-On, o primeiro M1 mantém o enquadramento normal. Ao iniciar a segunda etapa confirmada da sequência, a câmera orbita progressivamente até cerca de 60° e mira entre os lutadores. O enquadramento acompanha a separação e a altura do alvo. Após confirmar o finalizador, a câmera conserva o ângulo lateral por 0,32 s, inclusive no Guest. Perto da borda, prefere o lado voltado para dentro da arena.

- **Base de movimento:** com Lock-On, frente e trás seguem o eixo entre lutadores e esquerda e direita usam a tangente. Em câmera livre, os comandos seguem a orientação base da câmera. O dash em câmera livre segue a projeção horizontal da câmera renderizada. Shift sem direção usa a frente da câmera e Shift com movimento usa a direção pressionada. O Dash Cancel confirmado ainda persegue o alvo. O Blue guiado também usa a direção da câmera renderizada. No P2P, o Guest envia o estado do próprio Lock-On para a simulação do Host.
- **Cruzamentos próximos:** abaixo de `0,65` unidade de separação horizontal, a câmera conserva a última orientação. Quando o alvo reaparece do outro lado, a órbita gira no máximo `5,5 rad/s`. A posição da câmera também respeita o limite da arena após o shake.
- **Suavidade entre ticks:** a câmera acompanha as posições interpoladas de renderização. Colisão, alcance e direção dos controles continuam usando os estados da simulação a 60 Hz. O shake é aplicado à posição final da câmera sem alterar a posição base do próximo quadro.
- **Entrada online e indicador de combo:** o Host aplica a mudança de guarda enviada pelo Guest antes de processar o ataque ou cancelamento do mesmo comando. O Guest usa as posições, ações e contagem do Host, inclusive quando a contagem volta a zero. Snapshots antigos são descartados.
- **Lock-On Over-the-Shoulder Suavizado:** posiciona-se atrás e levemente deslocada à direita do jogador (`right * 2.35`), amortecendo suavemente a elevação aérea (`camSmoothedAirY`), afastando o zoom automaticamente quando há grande diferença de altura (`verticalGap`) e suavizando o `camLookTarget` para whip-pans limpos em teleportes.
- **Anti-Clip de Parede e Pilares:** trava o raio horizontal da câmera dentro de `ARENA_RADIUS - 1.4` (`y >= 1.65`), elevando sutilmente a altura e abrindo levemente o FOV quando o jogador encosta na borda para nunca atravessar os pilares externos. Em andares da Torre do Grau Especial, o limite efetivo temporário é raio `21` e a câmera acompanha esse limite.
- **Sequência de Kokusen:** após confirmar a abertura da Ultimate base do Itadori, o Lock-On usa a órbita lateral dos combos e mantém os dois lutadores em quadro.
- **Santuário Malevolente:** após a confirmação da abertura, a câmera recua e sobe para incluir o templo atrás do Sukuna e o alvo dos cortes.
- **Câmera Cinematográfica Dedicada por Lutador:** durante Awakening (`1.15s`) e apenas após hit-confirm de Ultimate desperta (duração configurada por lutador, `1.55–1.85s`), executa ângulos coreografados exclusivos em slow-motion (`dt * 0.25`): close-up nos Seis Olhos → abertura pro Buraco Negro (*Gojo*), contra-plongée de Titã → panorâmica dos Tsunamis Gêmeos (*Barba Branca*) e órbita espiral → enquadramento diagonal da Giga Drill (*Simon*). O Host envia a duração efetiva ao Guest junto ao evento cinematográfico.
- **Limites da Arena & Wall Splat:** plataforma circular de raio `ARENA_RADIUS = 32` (`src/arena.ts`) com cortina sutil de contenção energética para leitura espacial de *Wall Splat*.

No menu, **Guia de golpes** mostra os comandos configurados, categorias e descrições das formas base e desperta de cada lutador.

O painel de F2 mostra os dados de frames no treino local.

Na HUD de partida, as skills do jogador local ficam no centro inferior, com ícones de categoria e recarga sobre o ícone. O jogador local aparece no topo esquerdo, inclusive como Guest. O progresso de recarga da próxima carga aparece junto do retrato, e as duas cargas compartilhadas entre ataque do assist e Combo Breaker ficam ao lado do retrato. No treino, clique em Treino ou pressione T para abrir e recolher o painel.

No Combat Lab local, o estoque de cargas compartilhadas e seu reset ficam em Recursos. CD Zero atua nas habilidades e permanece independente das cargas. O dummy também pode guardar após o primeiro hit, responder ao bloqueio e rolar ao cair. A distância escolhida é usada ao resetar as posições.

No Combat Lab, abra Dados da simulação para acompanhar os contatos ou Volumes de colisão para ligar hitboxes, hurtboxes e varreduras de projétil. A opção Startup e ativo também exibe o estado do P1, etapa de M1, distância, intenção no buffer, cancelamentos disponíveis e hitstop restante. Ao focar o painel, os comandos mantidos são liberados. Clique na arena para retomar o teclado.

O painel do Lab está dividido em Dummy, Recursos, Posição, Dados e Visor. Na aba Dados, ative Mostrar dados na tela e selecione os campos que devem aparecer no canto inferior esquerdo. O overlay continua visível com o painel recolhido. A aba Posição também permite começar perto da parede, trocar os lados e configurar P2 no ar ou caído.

No Combat Lab, escolha um Preset e clique em Aplicar para carregar o cenário e resetar a luta. Na aba Posição, Salvar posição e Restaurar repetem as coordenadas e a condição inicial do P2 na sessão atual. A restauração inicializa uma nova tentativa com os recursos configurados.

Na aba **Dados** do Combat Lab, ative **Mostrar histórico de inputs** e escolha **P1** ou **Dummy**. O painel no canto direito mostra os quatro comandos mais recentes. A duração é medida em ticks da simulação e reticências indicam um comando mantido. Com **F2** e **Mostrar rejeitados com debug** ativos, o símbolo **×** marca recusas confirmadas pela simulação, como uma habilidade em recarga. O histórico local é limpo ao reiniciar o treino.

Na aba **Gravações** do treino local, escolha um dos cinco slots e clique em **Gravar** para controlar o dummy com seus comandos. As direções são relativas ao adversário com lock-on ativo. Pressione **F8** para encerrar a gravação ou parar a reprodução. Cada slot aceita até 30 segundos de simulação. **Reproduzir** pode repetir, sortear slots preenchidos, aguardar até 10 segundos e aplicar o reset de treino configurado antes de cada início. Os slots ficam na memória até fechar ou recarregar o jogo.

Em **Dados**, o treino local permite jogar a 100%, 50% ou 25%, pausar e avançar um quadro com **F7** ou **+1 quadro**. Cada avanço consome um quadro de hitstop, quando houver, ou executa um tick de combate a 60 Hz. O painel **F2** mostra frames de estado e medições do último contato.

## Gyro Zeppeli

Segure a Skill 1 para guiar a Steel Ball pela direção do raio da câmera sob o ponteiro. Ao passar a até 3,2 unidades do centro do adversário, a bola faz uma curva automática de volta enquanto a tecla estiver pressionada. Solte para começar a queda. O indicador Steel Balls abaixo da barra de Storm mostra as duas cargas com esferas preenchidas e vazias. A Skill 3 alterna entre combate a pé e montado. O rótulo da Ultimate acompanha a postura e o Awakening. O Host resolve os contatos das bolas, e o Guest recebe estado e posição das entidades junto dos snapshots dos lutadores.

## Sasuke Hebi

Toque na Skill 1 para Quick Chidori. Segure para caminhar durante a carga e solte ao ver Perfect ou Full na hotbar. Segurar até o máximo executa Full. O Selo nível 2 usa a mesma entrada para Onyx Chidori, que avança ao soltar e continua a sequência após o primeiro acerto. O Host resolve a pressão e a soltura. Os selos Insight e Atmosfera mostram estados confirmados pelo Host.

No Selo nível 2, mantenha o comando de pulo pressionado durante a queda para planar por até 2 s. Use o comando de dash no ar para Wing Dash, inclusive para perseguir Cursed Ascension confirmado. A aterrissagem devolve o uso. O Host resolve a direção, o afastamento e a colisão. As asas são parte da apresentação, e a câmera mantém o Lock-On ou a câmera livre escolhida.

O atalho de Ultimate (`R` por padrão) executa Manda por 50 Storm na forma base e troca para Kirin durante o Selo nível 2. Kirin consome o despertar, ativado com 100 Storm. Manda sinaliza no chão a posição escolhida e mantém a câmera de batalha. Kirin abre a câmera cinematográfica após o acerto de Chidori Eisō.

A hotbar mostra o tempo restante no canal de Serpent Rebirth. Em **Torres**, com Sasuke selecionado, o campo **Modificador da escalada** mostra a descrição do bônus temporário. A condição da arena mostra o bônus em luta. Contra um chefe resistente, Kirin mantém a câmera de combate para o impacto curto após Eisō.

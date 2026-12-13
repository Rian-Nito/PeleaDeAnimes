# Câmera 3D & Mapeamento de Controles

## 1. Mapeamento Universal de Controles

- **Perfil:** as três missões do dia ficam abertas no menu principal. Selecione uma missão em andamento para chegar ao modo correspondente. Em **Perfil → Conquistas**, escolha os prêmios dos níveis 10 e 25 e receba os cosméticos no Armário.
- **Torneio:** o espectador pode ligar **Transmissão** para mostrar os nomes e o placar da série no topo, com a câmera de espectador. **Gravar arena** permite baixar até cinco minutos da câmera 3D sem áudio. Ao terminar a luta, o anfitrião pode baixar um JSON com comandos, deslocamentos e marcas de impactos e rounds em ticks de 60 Hz para localizar lances.
- **Treino:** em **Opções de treino → Desafios de combo**, escolha uma de três rotas curtas adaptadas ao lutador e aos atalhos atuais. O jogo confirma os ataques conectados, a técnica indicada e a troca em combo conforme a rota.
- **Espelhos:** quando os dois lados usam o mesmo lutador, o mesmo modelo e cores iguais ou originais, P2 recebe uma paleta de contraste durante a luta. O efeito é visual e a escolha do Armário continua salva.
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
| `Esc` | Abrir ou fechar o menu da partida. Pausa a luta local, inclusive nas Torres. No online abre o menu com a luta em andamento. |
| `T` | (Modo Treino) Mostrar / Ocultar painel de configurações e Frame Data |
| `Backspace` | (Modo Treino) Resetar posições, HP, guarda e cooldowns instantaneamente |
| `Esc` / `MENU` / Start no controle | Abrir o menu da partida. Esc fecha o menu ou volta da página atual. |

No chão, os lutadores escolhem a direção no quarto clique. Frente lança, trás derruba e o comando sem direção usa o finalizador neutro. Itadori usa Punho Divergente, uppercut e Kokusen descendente. Gojo usa repulsão de palmas, chute ascendente e varrida descendente. Barba Branca usa corte sísmico, ruptura ascendente e impacto tectônico.

Use **ATALHOS** no menu para reatribuir as ações a qualquer tecla ou botão do mouse. As configurações são persistidas no `localStorage` e os rótulos da hotbar são atualizados em tempo real. A assistência seleciona automaticamente outro lutador do roster para cada lutador principal, então não depende de personagens adicionais.

## 2. Regras da Câmera Dinâmica (`src/game.ts`)

O HUD exibe impactos e dano a partir do segundo acerto do combo. A contagem encerra quando o defensor volta a agir após a reação ou a levantada. Chip de guarda fica fora da contagem. Em partidas online, o Host envia a contagem ao Guest.

O retrato do Assist mostra os segundos de combate ativo para a próxima carga. Com uma carga disponível, `+1 em Ns` indica quando a segunda chega. Os dois marcadores mostram o saldo usado por Assist e Breaker.

- **Troca de golpes:** com Lock-On, a câmera mantém mais visão sobre o ombro em neutro próximo. Acerto ou impacto na guarda abre a órbita lateral de forma progressiva. Em lançamento, o ponto de mira sobe com a diferença de altura para conservar os dois lutadores em quadro. O finalizador segura o ângulo por `0,32s` no Host e no Guest. Perto da borda, a câmera prefere o lado voltado para dentro da arena.

- **Agarrões:** só a captura confirmada abre a câmera lateral, inclusive com a mira solta. Distância, altura e abertura do ângulo são próprias de cada lutador. O eixo inicial se mantém durante a rotação, o quadro acompanha o centro da dupla e a câmera volta gradualmente à câmera de combate após a soltura. Movimento reduzido atenua a transição.

- **Base de movimento:** com Lock-On, frente e trás seguem o eixo entre lutadores e esquerda e direita usam a tangente. Em câmera livre, o eixo dos comandos vem da orientação do lutador no início do movimento e permanece estável até soltar a direção. Shift neutro usa a frente do lutador, e Shift com movimento usa a direção comandada. Shift frontal guiado exige um rival a até `35°` do avanço em câmera livre. O Host verifica o cone e resolve o acompanhamento usando o mesmo comando no P2P. A mira do Azul guiado continua seguindo a câmera renderizada.
- **M1 e mira:** com a mira solta, o M1 começa na direção do lutador com até `30°` de correção inicial. A continuação confirmada corrige a trajetória durante a preparação dentro do perfil do golpe. Fora do alcance ou após um desvio completo, a hitbox pode errar.
- **Chegada aérea:** durante o dash frontal guiado no ar, clique esquerdo pode ficar no buffer por até `150 ms`. O M1 começa no alcance. Em neutral, a preparação dura pelo menos `10f` e o primeiro contato pode ocorrer a partir de `17f` do início do avanço. Guarda e esquiva continuam disponíveis durante a preparação. Esquiva direcional invulnerável do alvo, perda de acompanhamento ou pouso descartam a intenção pendente.
- **FOV do dash:** a abertura acompanha a velocidade. A câmera do lutador que avança pode abrir até `4°` no chão ou `6°` no ar. Para o rival, o peso é de `40%`. A câmera fecha suavemente na frenagem ou no fim do dash. **Reduzir Movimento** desativa essa abertura e as linhas radiais do dash, além de simplificar as partículas.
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

Abra **Opções de treino** no menu da partida ou pressione **T**. Em Dados da simulação é possível acompanhar os contatos, e no Visor é possível ligar hitboxes, hurtboxes e varreduras de projétil. A opção Startup e ativo também exibe o estado do P1, etapa de M1, distância, intenção no buffer, cancelamentos disponíveis e hitstop restante. Pressione **Continuar** para voltar à prática ou **Backspace** durante a prática para resetar as posições.

O painel do Lab está dividido em Dummy, Recursos, Posição, Dados e Visor. Na aba Dados, ative Mostrar dados na tela e selecione os campos que devem aparecer no canto inferior esquerdo. O overlay continua visível com o painel recolhido. A aba Posição também permite começar perto da parede, trocar os lados e configurar P2 no ar ou caído.

Para comparar a resposta no Treino, grave o dummy dando dash aéreo frontal seguido de M1. Reproduza a gravação e reaja com guarda ou lado + Shift. No playtest automatizado a `5.6` unidades, o M1 iniciou no sexto tick nos seis lutadores. Sem defesa, o primeiro contato ocorreu entre os ticks 18 e 20. As duas respostas no tick 10 funcionaram em todo o elenco.

Na aba **Dados**, ative **Mostrar dados na tela** e marque **Movimento e controle** ou **Último dash do P1**. O painel mostra velocidade horizontal e vertical, separação entre os lutadores e a disponibilidade imediata de guarda e M1. O dash registra percurso e pico de velocidade horizontais, duração em ticks, resultado, separação no início e na saída, e o primeiro tick disponível para guarda ou M1 desde o início. A altura da separação é a do alvo em relação ao lutador medido. O hitstop aparece em milissegundos e fica fora da contagem de ticks. Reiniciar o Treino limpa a medição.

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

---

## 3. Perfis Gráficos, Acessibilidade e Gamepad (`src/engine/settings.ts`, `src/engine/gamepad.ts`)

O painel **ACESS. & GRÁFICOS** no menu persiste todas as preferências em `localStorage` (`pelea_settings_v1`) e aplica cada mudança em tempo real sem recarregar a partida:

- **Perfis de Desempenho (`auto` / `high` / `medium` / `low`):**
  - Detecção automática inicial baseada em `navigator.hardwareConcurrency`, `window.devicePixelRatio`, resolução da tela e `matchMedia('(pointer: coarse)')`.
  - **Alto (`high`):** `pixelRatio <= 2`, sombras `2048px`, pós-processamento (`postFx`) ativo, partículas em `100%`.
  - **Médio (`medium`):** `pixelRatio <= 1.25`, sombras `1024px`, render direto sem pós-processamento, partículas em `65%`.
  - **Baixo (`low`):** `pixelRatio = 1`, sombras desligadas, render direto sem pós-processamento, partículas em `38%` e afterimages secundárias desativadas.
- **Acessibilidade:**
  - **Reduzir Flashes:** desativa o `#impact-frame` P&B piscante (fotossensibilidade).
  - **Reduzir Movimento:** reduz `shakeIntensity` em `80%`, limita `fovKick` e desativa o drift de câmera no menu (respeita `prefers-reduced-motion` por padrão).
  - **Escala da Interface (`85%` a `125%`):** aplicada via `--ui-scale` no HUD, com suporte a `env(safe-area-inset-*)` e breakpoints compactos em telas baixas (`<= 760px` e `<= 520px`).
  - **Feedback Háptico:** pulsos curtos de `navigator.vibrate` (`12ms` em acerto, `25ms` em Defesa Perfeita / finalizador), com fallback seguro onde não suportado.
- **Controle (Gamepad API):**
  - Analógico esquerdo controla movimentação, rotas direcionais de M1 (`up` / `down` / `neutral`) e dash lateral.
  - `X/Quadrado` = M1, `A/Cross` = Pulo, `B/Círculo` = Avanço/Cancelamento, `Y/Triângulo` = Agarrão, `LB/L1` = Guarda/Defesa Perfeita, `RB/R1` = Assistência/Quebra, `LT/L2` = Despertar, `RT/R2` = Golpe Supremo, `D-Pad` = Técnicas `1`–`4`, `R3` = Travar Mira.

## 4. Controles Touch Multitouch em Paisagem (`src/engine/touchControls.ts`)

Ativado automaticamente em dispositivos touch (`pointer: coarse`) ou manualmente em **ACESS. & GRÁFICOS → Controles Touch (`AUTO` / `LIGADO` / `DESLIGADO`)** para testes no PC:

- **Orientação Paisagem:** exibe aviso não-bloqueante em modo retrato com botão de Tela Cheia (`requestFullscreen` + `screen.orientation.lock('landscape')` com fallback seguro).
- **Multitouch real (`PointerEvent` por `pointerId`):** joystick virtual flutuante na metade esquerda (`deadzone 12%`) integrado a `getMoveVector()`, rotas M1 (`y < -0.55` = `up`, `y > 0.55` = `down`) e dash lateral; arco ergonômico na metade direita com **M1** central, **Guarda/Defesa Perfeita**, **Avanço**, **Pulo**, **Agarrão**, **Técnicas `1`–`4`** com cooldown numérico, e botões contextuais **Assistência**, **Despertar** e **Supremo** com destaque P&B quando prontos.
- **Customização & Segurança:** sliders de tamanho (`80%–130%`) e opacidade (`40%–100%`), **Modo Canhoto** (espelha joystick e arco), ocultação automática da hotbar de teclado em partida, e reset imediato de ponteiros em `pointerup`, `pointercancel`, `blur`, `stopMatch()`, transições de round e pausas de reconexão Online P2P.

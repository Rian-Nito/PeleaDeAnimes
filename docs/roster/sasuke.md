# Sasuke Uchiha (Hebi) — O Duelista Prodígio

## Identidade

- **ID** `sasuke`
- **Obra** Naruto Shippuden
- **Arquétipo** Técnico versátil com punição após parry
- **Visual provisório** Rig procedural com camisa aberta, corda roxa, cabelo angular e Kusanagi articulada. Retrato autoral provisório.

## Atributos base

| Atributo | Valor inicial | Referência |
| --- | ---: | --- |
| Vida | 1.900 | 95% de 2.000 |
| Movimento | 13,65 | 105% de 13,0 |
| Dash | 105% | Sidestep, dash livre e aproximação |
| Dano nominal de M1 | 62 | Ajuste posterior ao playtest |
| Alcance da cápsula do Quick Draw | 2,15 | O raio de 0,53, a hurtbox do alvo e a passada entram no alcance efetivo |
| Escala | 0,98 | Entre Simon e Itadori |

As referências de vida, movimento e dano foram arredondadas a partir dos valores centrais do elenco. Guarda, regeneração e dano recebido seguem os multiplicadores universais.

## M1 e cancelamentos

Os tempos abaixo são nominais, em segundos antes de hitstop. Contatos amostrados a 60 Hz. O primeiro contato inicia o orçamento de hitstun da etapa. Os eventos seguintes repartem dano, guarda e Storm e respeitam bloqueio, parry e scaling.

| Etapa | Contatos | Duração total | Hitstun | Hitstop | Janela após o fim do último evento |
| --- | --- | ---: | ---: | --- | --- |
| Quick Draw | 0,14 | 0,55 | 0,61 | 25 ms | 0,27–0,38 s · M1, Skill |
| Predictive Slash | 0,14 | 0,55 | 0,71 | 25 ms | 0,27–0,38 s · M1, Skill |
| Uchiha Flow | 0,16 / 0,46 / 0,74 | 1,05 | 1,05 | 25 / 25 / 34 ms | 0,13–0,26 s · M1, Skill, Dash, Assist |
| Lightning Blade Dance | 0,18 / 0,56 / 0,89 / 1,14 | 1,45 | 1,41 | 25 / 25 / 25 / 38 ms | 0,10–0,24 s · M1, Skill, Dash, Assist |
| Thunder Execution | 0,26 | 0,95 | 0,76 | 100 ms | — |
| Rising Senbon | 0,26 / 0,50 | 1,05 | 1,04 | 25 / 60 ms | 0,14–0,33 s · Skill, Dash, Assist após a agulha confirmar |
| Serpent Slam | 0,26 / 0,58 | 1,15 | 1,15 | 25 / 120 ms | — |

Cada contato tem janela ativa de 25 ms. O dano nominal de guarda é 12 nas etapas iniciais e 24 nos finalizadores, antes do fator universal de 55% e da divisão por contato. O neutro usa recuo 31, o launcher usa impulso vertical 18, e o slam usa impulso vertical −24. Deslocamento acompanha o alvo em reação com correção angular máxima de 0,30 rad e aproximação extra de até 1,8 unidade/s. Hitstop, shake, colisão e suspensão aérea passam pelo motor.

Na prática, use quatro comandos de M1 e escolha frente, trás ou neutro no quarto. Após Rising Senbon, o Dash Cancel custa 10 Storm e abre dois golpes aéreos se o alvo continuar em reação no ar. O segundo contato de Rising Senbon e Serpent Slam exige um primeiro acerto limpo. Sasuke pode antecipar Skill e Assist nas janelas autorizadas. O próprio Sasuke também está disponível como suporte com Great Dragon Barrage.

## Combat Insight

Parry perfeito contra um ataque concede uma carga por três segundos de simulação. Um novo parry durante a janela mantém o prazo original. Um M1.1 terrestre aceito troca Quick Draw por Predictive Slash, gasta a carga no início e conserva o dano nominal de 62. O golpe amplia o alcance da cápsula de 2,15 para 2,41 unidades e acrescenta um passo diagonal e um corte vermelho. Guarda, parry e erro continuam possíveis. Brilho nos olhos, faíscas, som e o selo Insight no HUD indicam ativação.

Esquiva precisa depende de um sinal universal de esquiva por timing. Chidori consome a carga ao soltar em uma janela válida se Insight ainda estiver ativo. Isso amplia Perfect de 0,75–1,05 s para 0,65–1,15 s.

## Kit de 4 habilidades

| Slot | Habilidade | Classe | Recarga | Status |
| --- | --- | --- | ---: | --- |
| 1 | Chidori: Critical Strike | Ofensiva | 14 s | Validated |
| 2 | Uchiha Shuriken Barrage | Utilidade | 8 s | Validated |
| 3 | Summoning: Serpent Rush | Engajamento | 14 s | Validated |
| 4 | Great Dragon Barrage | Assinatura | 18 s | Validated |

### Frame data e decisões da Fase 2

| Habilidade | Preparação e recuperação | Dano antes de scaling | Contato e contramedida |
| --- | --- | --- | --- |
| Chidori | Toque libera Quick em 0,23 s. A investida avança 2,05 unidades em 0,15 s. Recuperação de 0,30/0,39/0,61 s. | Quick 87, Perfect 112, Full 134 | Cápsula 2,55 × 0,72. Aceita guarda e parry. Quick e Perfect abrem M1 após acerto. |
| Shuriken Barrage | 0,25 s, segunda onda +0,12 s, fim total em 0,68 s | 21 por shuriken, até 63 por execução | Os dois leques usam o mesmo eixo e o segundo é mais fechado. Até três contatos e 0,53 s de hitstun. Shurikens que tocam o alvo após esse limite se desfazem em faíscas. |
| Serpent Rush | 0,65 s e até 1,20 s de investida. A mordida final termina o avanço. Recuperação de 0,52 s no acerto final. | 56/34/22 | Hitbox varrida, direção limitada e contatos separados por pelo menos 0,19 s. Guarda, parry, interrupção e parede. |
| Great Dragon Barrage | 0,90 s, três disparos a cada 0,18 s e recuperação de 0,60 s | 60 por dragão | Projéteis sem rastreamento, hitstop de 45 ms e scaling universal. O assist custa uma carga e usa os três disparos. |

Soltar cedo executa Quick. Segurar até 1,90 s dispara Full automaticamente. Durante a carga, a velocidade horizontal é 33% da locomoção. Antecipar o input durante o M1 pode contar até 0,32 s de carga no buffer. Um erro ou bloqueio no M1 fecha o cancelamento e impede o golpe.

**Rotas validadas.** Parry → Predictive Slash → Uchiha Flow → Quick Chidori → M1. Quick precisa ser antecipado no buffer de Uchiha Flow. Uchiha Flow → Shuriken Barrage confirmada → terceiro M1 → finalizador direcional também funciona. Serpent Rush aproxima e cobra recuperação integral antes de procurar uma nova abertura.

**Preparação atmosférica.** Um disparo efetivo da Signature própria ativa ou renova o selo por 20 s. O assist não ativa o estado. O bônus de Kirin entra na Fase 4.

**Validação da Fase 2.** `npm run build`, `npm test` (186 testes) e `npm run test:browser` passaram. A simulação verificou limites de carga e dano, interrupção, guarda, retomada de M1, colisão da serpente, scaling do Katon e custo e disparos do assist. A simulação online verificou pressão, soltura idempotente e snapshots de carga e recarga. O Chrome verificou o Chidori por tecla e a ativação do selo Atmosfera após Katon.

## Fase 3 — Curse Mark Unleashed

**Nível 1.** Aos 50% de Storm surgem marcas no pescoço. Os limiares 65%, 80%, 90% e 100% adicionam marcas ao rosto, ombros, braços, torso e pernas no mesmo rig. Dano e movimento interpolam entre 0 e +8%/+5%. **Nível 2.** Ativação a 100%, duração de 16 s após a pose de ativação, +10% de dano, +12% de movimento e multiplicador 1,0 nas recargas do kit. Usa reset de cooldowns e guarda do Awakening universal. A preparação atmosférica permanece válida.

**M1 desperto.** Cursed Quick Draw, Predatory Flow e Dark Lightning Dance fazem 2, 3 e 5 contatos. Dark Thunder Execution encerra com 2, Cursed Ascension lança com 1, e Fallen Angel derruba com 2. As durações nominais são 0,65, 1,00, 1,50 e 0,95 s. As janelas das etapas 1–3 seguem o modelo base. A terceira etapa usa cerca de 1,69 s de orçamento de hitstun para suportar as aberturas de Onyx e Predator a partir da janela confirmada.

**Asas e Insight.** Wing Dash usa uma disponibilidade por passagem pelo ar, inclusive na perseguição de Cursed Ascension com 0 Storm. Planeio reduz a velocidade de queda por até 2 s acumulados. Aterrissagem física recarrega ambos. Cursed Insight dura 5 s e tem intervalo mínimo de 6 s, sem renovação ou acúmulo. Parry e punição durante recuperação de M1 errado são fontes de Insight. Cursed Predictive Slash gasta a carga mantendo o dano nominal. Insight reduz o avanço de Onyx após soltar de 0,18 para 0,12 s e a preparação de Predator de 0,45 para 0,30 s.

| Habilidade | Recarga | Preparação, contatos e recuperação | Contramedida |
| --- | --- | --- | --- |
| Onyx Chidori: Rupture | 15 s | Quick por toque. Perfect entre 0,62 e 0,94 s. Full automático em 1,55 s. Ao soltar, avança 1,58 unidade. Três contatos no chão e dois no ar. | Guarda ou parry interrompem a confirmação. Primeiro impacto obrigatório. |
| Serpent Rebirth | 30 s | 0,30 s de preparação, 3 s de canal e uma tentativa por despertar. Reduz dano em 70% durante canal. Cura 20% da vida perdida, limitada a 12% da vida máxima. | Qualquer golpe interrompe a preparação. Golpe pesado, agarrão, KO ou saída da forma interrompem o canal. |
| Cursed Predator | 16 s | 0,45 s e alcance nominal de 7,5. Três contatos com 160 de dano configurado (176 no Selo nível 2 antes do scaling). A queda confirmada deixa Sasuke livre após 0,27 s. Erro tem 0,75 s de recuperação. | Guarda segura o primeiro impacto. Parry e interrupção são possíveis. A queda preserva opções universais de recuperação. |
| Cursed Dragon Descent | 20 s | 0,65 s de startup. Três dragões em leque com raio 0,96 e velocidade 33. Cada explosão tem raio central 2,0 e externo 4,6. A borda causa 60% do dano e cada alvo recebe dano uma vez por rajada. | Guarda, parry, interrupção no startup e deslocamento para fora da área. |

**Rotas validadas.** Dark Lightning Dance → Onyx ou Predator. Cursed Ascension → Wing Dash → M1 aéreo → Onyx aéreo. O Host resolve os contatos das skills, a captura, o planeio e a disponibilidade das asas. O Guest recebe os dados da forma, do M1 e das asas para apresentação.

**Validação da Fase 3.** `npm run build`, `npm test` (198 testes) e `npm run test:browser` passaram. O Chrome confirmou a ativação por teclado, as asas visíveis e o kit desperto. Os testes de simulação cobriram os buffs, o reset, os três finalizadores, mobilidade, Insight, cura, interrupções, captura, zonas de explosão e snapshots Host→Guest.

**Pendências da forma.** O rig com marcas, cabelo e asas é procedural. Purificação de queimadura ou veneno depende de um sistema universal de debuffs. Ainda falta validar a forma em P2P com duas máquinas sob latência.

**Ultimates após o playtest.** Na forma base, `R` usa Manda por 50 Storm. A área fixa de raio 3,7 pode ser marcada a até 15 unidades. A mordida sai aos 0,65 s, causa 228 de dano nominal e lança no acerto. No Selo nível 2, o mesmo `R` executa Kirin e consome o despertar, que já custou 100 Storm. Chidori Eisō tem startup nominal de 0,40 s em conversão e 0,52 s diante de um oponente livre. O acerto limpo abre a cinemática e consome a preparação atmosférica. O dano nominal é 344 ou 378 com preparação. A assistência inimiga na área recebe 45% do dano nominal.

**Ajustes de apresentação e dano.** Uchiha Flow alterna avanço lateral, chute e corte de retorno. Lightning Blade Dance alterna o ângulo dos cortes e dos raios. A forma desperta usa raios violetas e o Predictive Slash destaca o Sharingan em vermelho. Os contatos e as janelas de cancelamento de M1 foram preservados. Onyx Chidori passou de 137 para 155 de dano configurado e Dragon Descent de 145 para 158, antes dos multiplicadores. O mesmo slot da hotbar troca de Manda para Kirin durante o Selo e mostra o nome da Ultimate até a execução terminar.

## Integração e validação

- **Implementado** Dados em `sasuke/config.ts` e `sasuke/combo.ts`, modelo em `sasuke/model.ts`, handlers em `sasuke/skills.ts`, carga em `sasuke/charge.ts` e apresentação em `sasuke/visuals.ts`. Skills, Assist, Awakening e Ultimates participam da simulação autoritativa.
- **Validated** Testes de simulação cobrem 9/10/10 contatos, launcher com perseguição e finalização aérea, cancelamentos contra erro e bloqueio, posse e expiração de Insight, reset, limpeza dos VFX e replicação de Insight e Predictive Slash pelo snapshot Host→Guest.
- **Validated** `npm run build` passou (TypeScript e Vite) e `npm test` passou com 169 testes. Os avisos de caminhos de retratos antigos e tamanho de bundle já apareciam na baseline.
- **Validated** `npm run test:browser` passou no Chrome, incluindo a regressão do Multiverso e a seleção do Sasuke, a Kusanagi no rig e o dano de M1 pelo clique padrão no Treino.
- **Requires Review** Balanceamento competitivo contra os cinco lutadores, P2P entre máquinas sob latência e arte definitiva. O vídeo de referência ficou inacessível.

## Fase 5 — Integração e polimento

| Sistema | Implementação |
| --- | --- |
| Adaptive Predator | `ai.ts`, `aiSkillPolicy.ts` e `sasuke/config.ts` usam a IA universal com pesos por forma. A base prioriza Katon de longe, punições e guarda. O Selo nível 2 pressiona, busca conversões aéreas nos níveis altos e reserva Serpent Rebirth para distância segura com vida perdida. O perfil Especialista acelera decisões com as mesmas restrições dos jogadores. |
| PvE e Multiverso | `towers/catalog.ts` e `TowerManager.ts` integram a Trilha do Hebi e mantêm a escolha de um bônus de Sasuke por escalada. A conclusão concede XP e uma Caixa Prata pela progressão cosmética existente. |
| Chefe resistente | O último andar usa resistência configurada. Rising Senbon, Serpent Slam e Manda preservam seus contatos e deixam o chefe no chão. Serpent Rush tem teto de dois contatos. Cursed Predator usa o golpe de asa sem captura. Kirin preserva a confirmação de Eisō e usa um impacto curto sem captura. Uma barra de postura e sua quebra dependem do motor universal. |
| Multiplayer | `net.ts`, `game.ts`, `fighter.ts` e `vfx.ts` preservam a autoridade do Host sobre captura, dano, cura e recursos. A reconexão usa o snapshot para restaurar o instante de Kirin e reapresentar uma única tempestade. |
| Apresentação | `visuals.ts`, `audio.ts`, `vfx.ts` e o HUD ajustam as poses de invocação e recuperação, os sons de Manda, Eisō e Kirin e o tempo visível de Serpent Rebirth. |

| Modificador temporário | Efeito |
| --- | --- |
| Uchiha Reflexes | +2 s de Insight. |
| Perfect Lightning | +15% de dano no Perfect Chidori. |
| Dragon’s Breath | +20% no raio dos dragões próprios e nas zonas da explosão. |
| Serpent Vitality | +25% na cura de Serpent Rebirth antes do teto normal. |
| Curse Amplification | +20% de Storm obtido por impactos e parry na forma base. |
| Heavenly Wrath | Aumenta para +25% o dano nominal de Kirin preparado. |

**Validação da Fase 5.** `npm test` passou com 218 testes, incluindo escolha e persistência do bônus na escalada, progressão, resistência do chefe, efeitos mecânicos, IA e reconexão em simulação. `npm run build` passou pelo TypeScript e Vite. O teste no Chrome local cobriu o elenco anterior, Sasuke no Treino, a escolha do bônus na Trilha do Hebi e sua remoção ao voltar ao Treino. Ainda falta medir balanceamento competitivo e P2P entre máquinas sob latência. O polimento é procedural. Cosméticos avançados e recompensas completas de maestria continuam fora da entrega inicial.

### Validação de fechamento

- **Corrigido em multiplayer.** Um envio agendado com latência simulada pertence à conexão que o recebeu. Ao trocar o canal, o `NetManager` descarta esses envios e os retornos tardios de abertura, dados e erro. Isso evita que uma Ultimate da conexão anterior seja executada depois da reconexão.
- **Validado em WebRTC local.** O teste Chrome troca dois canais reais com 180 ms de latência simulada. O Host recebe o ACK pela conexão nova e o comando de Kirin da conexão anterior é descartado. A validação entre máquinas e com perda de pacotes continua pendente.
- **Validado em duelos automatizados.** Ambos os lados causaram dano nos dez cenários de IA Difícil, com até 30 s de simulação por duelo e sementes fixas `47` e `219`. Os valores indicam dano de Sasuke/dano do rival. Esta amostra é uma regressão de jogabilidade. O balanceamento competitivo depende de partidas humanas e de mais amostras.

| Rival | Sasuke começa na base | Sasuke começa desperto |
| --- | ---: | ---: |
| Gojo | 629 / 1160 | 442 / 1357 |
| Barba Branca | 986 / 180 | 674 / 721 |
| Itadori | 621 / 1667 | 207 / 1900 |
| Simon | 840 / 658 | 486 / 963 |
| Gyro | 527 / 1233 | 542 / 1223 |

Para reproduzir o cenário de reconexão em duas máquinas, abra o jogo com `?lag=180` nas duas, crie uma sala e conecte o Guest. Interrompa o canal durante a carga de Chidori, a captura de Cursed Predator ou a cinemática de Kirin. Após retomar, confirme que um comando anterior ao corte não reinicia a ação e que vida, Storm e efeitos coincidem com o Host.

### Auditoria técnica e de gameplay da Fase 5

| Área revisada | Resultado |
| --- | --- |
| Hitbox e PvE | Dragon Descent agora centra sua explosão no primeiro contato da varredura, inclusive com assistência exposta, e respeita a ordem entre defesa e superfícies. O teste cobre atravessar o alvo em um único passo, zona de dano e explosão única. Dragon’s Breath aplica o multiplicador de 1,20 ao projétil de Descent e às duas zonas da explosão. |
| Estados, cancelamentos e anti-infinito | A vítima de Predator ou Kirin mantém os temporizadores de recarga, Insight, Atmosfera e Awakening em andamento enquanto permanece imobilizada. As rotas de M1, confirmações, cancels após acerto, limite de contatos de Shuriken, proteção de 20 impactos/9 s e reuso de Wing Dash após pouso continuam cobertos pelas regressões. |
| Sincronização e recursos gráficos | Snapshots identificam cada projétil pelo ID do Host. Ao reutilizar um slot, o Guest posiciona a entidade nova pelo snapshot. A saída ou o fim da partida libera modelos, materiais e estado dos projéteis replicados, preservando a geometria compartilhada até descarte do jogo. |
| Arquitetura e tuning | O cálculo de primeiro contato fica no módulo de hitboxes. O encerramento do pool usa uma rotina única. Os valores de resistência do chefe permanecem em 25% de impulso e 0,45 s máximos de reação e agora têm nomes no código. |
| Integração e regressão | Adaptive Predator, Trilha do Hebi, seis modificadores isolados, segurança do Host sobre vida/recursos e os cinco personagens anteriores seguem cobertos por simulação. A amostra automatizada manteve a maior diferença de dano contra Itadori. Os valores competitivos aguardam partidas humanas. |
| Lacunas do CDD | Arte e animações procedurais e retrato provisório. Maestria e cosméticos temáticos avançados ficam fora da entrega inicial. Quebra de postura, purificação de debuffs e Insight por esquiva precisa dependem de suporte universal. WebRTC local cobre troca de canal com latência simulada. Partidas entre máquinas e sob perda de pacotes continuam pendentes. |

**Verificações disponíveis.** `npm test` passou com 223 testes. `npm run build` passou no type checking por `tsc --noEmit` e no Vite. `npm run test:browser` passou no Chrome, incluindo WebRTC local e regressão do roster. O projeto não define um comando de lint.

## Revisão técnica e de gameplay da Fase 1

| Verificação | Resultado |
| --- | --- |
| Registro e visual | Seleção no roster e início do Treino com Kusanagi. Modelo, retrato e efeitos procedurais permanecem provisórios. O menu desativa a aura de Awakening para a prévia. |
| Atributos e M1 | Multiplicadores iniciais preservados. Quatro comandos e 9/10/10 contatos, com cápsulas por golpe. Serpent Slam validado contra os cinco rivais, em contato próximo e perto da borda. |
| Defesa e recuperação | Bloqueio ou erro fecham os cancelamentos. Rising Senbon e Serpent Slam perdem o segundo contato quando o primeiro é bloqueado. Repetir M1 após Serpent Slam aguarda a recuperação do defensor. Dash Cancels repetidos contra a borda acionam a fuga protegida no 20º impacto, sem conversão em wall splat. |
| Cancelamentos e recursos | Dash Cancel do launcher valida o alvo antes de gastar Storm. Assist pode entrar no buffer das etapas autorizadas e gasta uma carga após a janela abrir. Interrupção descarta o pedido. |
| Insight | Ativação por parry, consumo, expiração, KO por chip e reset cobertos. A lógica usa a definição do lutador e o HUD recebe o estado pelo snapshot. |
| Multiplayer | Simulação Host→Guest cobre Insight e Predictive Slash. O Host processa o input remoto de Assist e cobra a carga uma vez. O som chega por sinal tipado. |
| Recursos gráficos | Geometrias e materiais próprios do rig e dos finalizadores são liberados uma vez nos cenários testados. Recursos compartilhados do motor ficam disponíveis. |

Os limites competitivos de alcance e dano, o comportamento sob latência em uma partida entre máquinas e o polimento audiovisual definitivo seguem para revisão posterior. Esquiva precisa permanece condicionada a suporte universal.

Na revisão, `tsc --noEmit`, `npm run build`, `npm test` (176 testes) e `npm run test:browser` passaram. O Chrome verificou também a exibição e o consumo do selo Insight no HUD e a prévia sem aura de Awakening.

## Equipamentos cosméticos

O Multiverso oferece Discípulo de Orochimaru, Taka — Akatsuki, Dark Hebi e Hebi: Crimson na aba **Modelos**. Cada conjunto tem quatro peças, disponíveis também na aba **Equipamentos**, para cabeça, torso, corpo e Kusanagi. A Trilha do Hebi libera as quatro peças Crimson na última vitória. As peças também integram o catálogo de recompensas das caixas.

A prévia de Awakening conserva a Marca da Maldição e as asas do Hebi. Os equipamentos acrescentam detalhes visuais, com ornamentos carmesim no peito e na Kusanagi do conjunto Crimson. Todas as peças usam os atributos, habilidades e hitboxes do Hebi Original.

# Combat Balance & Pacing V1

## Baseline antes do ajuste

O cenário terrestre usa três rotas por lutador, encadeia na primeira janela de M1 e mede do primeiro comando ao fim da recuperação com hitstop. Itadori recebe as strings do Gojo. Gojo recebe as demais. O espelho usa IA Difícil, seeds 47 e 219 e até 99 s de simulação. Cada espelho é uma amostra, com efeitos e projéteis, sem o controlador de partidas, assistências ou pausas de apresentação.

| Lutador | HP | Dano por etapa neutra | Neutro | Tempo neutro | Espelho até KO |
|---|---:|---|---:|---:|---:|
| Gojo | 1.800 | 50 / 50 / 42 / 54 | 196 (9,9%) | 2,61 s | 51,48 s |
| Barba Branca | 2.100 | 66 / 66 / 58 / 71 | 261 (14,5%) | 3,04 s | 38,32 s |
| Itadori | 1.980 | 52 / 52 / 52 / 72 | 228 (12,7%) | 2,11 s | 32,48 s |
| Simon | 1.920 | 47 / 47 / 33 / 41 | 168 (9,3%) | 3,28 s | 47,68 s |
| Gyro | 1.900 | 48 / 48 / 41 / 52 | 189 (10,5%) | 2,64 s | 41,42 s |
| Sasuke | 1.900 | 54 / 54 / 36 / 36 | 180 (10,0%) | 3,91 s | 80,83 s |

Comando reproduzível: `node --test --test-name-pattern "combat balance benchmark" tests/attackTimeline.test.mjs`. Cada linha JSON inclui danos configurados, startup, recuperação, recarga, alcance, dano das três strings, Storm ganho e métricas do espelho. Dano configurado pode ser por evento, como no Assist do Simon e em projéteis em série.

## Referência observada

Usei uma amostragem a cada segundo do vídeo local entre 1:10 e 1:34 e quadros mais próximos de 1:20 a 1:24. A resolução permite ler parte do contador e o estado da luta. O timestamp pertence ao vídeo, e o cronômetro do HUD aparece em segundos inteiros.

| Trecho no vídeo | Evidência visual |
|---|---|
| 1:11–1:13 | Técnica ascendente, queda junto à borda e afastamento após o impacto |
| 1:14–1:16 | Nova aproximação, contatos físicos iniciais e transição para técnica |
| 1:16–1:22 | Extensão com técnicas e impactos aéreos. O contador chega a 28, seguido de queda |
| 1:22–1:24 | Separação e nova aproximação com o alvo voltando ao chão |
| 1:25–1:29 | Troca de iniciativa com projétil e sequência que chega a cinco impactos |

A amostra sustenta a distinção entre string, extensão e retorno à movimentação. Dano percentual, assistências, gasto de recursos, início e fim de round e duração de Ultimate exigem amostras adicionais. Os comunicados da SEGA documentam ajustes seletivos de scaling, recuperação em erro e bloqueio, além de reações que mudam a viabilidade de extensões. [Ajustes 1.50](https://asia.sega.com/kimetsu_hinokami2/en/news/details/00004.html) · [Ajustes 1.81](https://asia.sega.com/kimetsu_hinokami2/en/news/details/00007.html)

## Auditoria da implementação

- `fighter.ts` controla estados, defesa, reação, dano, Storm, buffers e cancelamentos. `attackTimeline.ts` divide contatos, e os dados do roster definem ritmo, movimento, alcance e poses. Os volumes e varreduras passam pela camada existente de colisão.
- `game.ts` avança a simulação em ticks fixos, administra rounds, Assist e Breaker, aplica mutadores de PvE e publica os estados do Host. O Lab já registra contato, dano após scaling, guarda, gaps, recursos e dados de movimento.
- A profundidade do combo alimentava dano, geração de Storm e limites de escape pelo mesmo contador. Em uma ação de três contatos a redução podia avançar duas vezes antes mesmo do último impacto. Além disso, o piso de 75% e a exceção à recuperação automática eram inferidos pelo dano bruto de 240.

## Primeiro ajuste e comparação

O peso de scaling de contatos anteriores dentro da mesma etapa de M1 passou a 0,5. O contador de escapes e Storm permanece baseado nos impactos reais. O piso de Ultimate passou de 75% para 65% e se aplica apenas a contatos identificados como tal. O scaling que expira durante um hitstun prolongado agora limpa quando o lutador recupera controle. O teste da economia confirma 105 de dano para um contato comum de 300 em combo longo e 195 para um contato explicitamente marcado como Ultimate.

| Lutador | Neutro antes → depois | Cima depois | Baixo depois | Espelho antes → depois |
|---|---:|---:|---:|---:|
| Gojo | 196 → 200 (10,1%) | 200 | 200 | 51,48 → 46,30 s |
| Barba Branca | 261 → 265 (14,7%) | 265 | 265 | 38,32 → 31,90 s |
| Itadori | 228 → 230 (12,8%) | 233 | 233 | 32,48 → 32,48 s |
| Simon | 168 → 172 (9,6%) | 172 | 172 | 47,68 → 55,60 s |
| Gyro | 189 → 192 (10,7%) | 192 | 208 | 41,42 → 41,63 s |
| Sasuke | 180 → 184 (10,2%) | 172 | 177 | 80,83 → 80,52 s |

| Métrica | Antes | Depois | Observação |
|---|---:|---:|---|
| Tempo médio até KO | 48,70 s | 48,07 s | Seis espelhos, 6 KOs em ambas as versões |
| Tempo mediano até KO | 44,55 s | 43,97 s | Mesmas seeds e posições iniciais |
| String neutra média | 2,93 s | 2,93 s | Preserva o ritmo de cada lutador |

O tempo até KO do Sasuke merece mais amostras em partidas mistas. Itadori continua com a string mais curta e Whitebeard com o maior dano terrestre nesta amostra. O leve ganho de dano concentra-se no eco do Itadori e nos multihits de Gojo, Simon, Gyro, Sasuke e Barba Branca. A medição inclui contatos incidentais do setup no slam do Gyro.

Os coeficientes ficam em `src/fighter.ts`. `src/attackTimeline.ts` conta confirmações da etapa. O benchmark e as regressões estão em `tests/attackTimeline.test.mjs`. Poses, deslocamento, startup, recuperação, valores nominais dos kits e modificadores PvE seguem seus dados existentes.

## Playtest humano

1. No Combat Lab, compare M1 neutro a M1 com Skill Cancel em Itadori, Simon e Sasuke. Registre o tempo e o dano no painel, e tente executar guarda no primeiro gap.
2. Compare Ultimate solta e a mesma Ultimate após uma rota longa. Use também Assist ou Breaker em disputas sucessivas para observar frequência e custo na partida completa.
3. Jogue espelhos do Barba Branca e do Sasuke e um Gojo contra Gyro, alternando lados. Anote tempo de cada round, vida após a primeira abertura, tempo de aproximação e recursos gastos.

O ensaio de espelhos não mede partidas completas, Assist/Breaker, taxa de vitória de matchup ou o máximo legítimo do sistema. As rotas de extensão e o transporte Host/Guest têm verificações automatizadas separadas. A sensação visual, o maior combo real e a frequência de recursos em partidas humanas exigem uma amostra própria.

## Segunda rodada

- O scaling agora limpa quando termina a reação. O teste mantém o defensor em combo, verifica o dano reduzido e confirma dano integral depois da recuperação e de um comando de movimento.
- Itadori mantém a abertura rápida. O apoio após o chute passa de 195 para 250 ms antes da janela de M1. O eco neutro ocorre 22 ticks após o soco, antes 16. A string neutra passou de 2,11 para 2,29 s no benchmark. O espelho da seed passou de 32,48 para 37,22 s de simulação.
- Gyro ganhou avanço pré-contato de 0,84 para 1,05 unidade e 0,24 de alcance no primeiro contato do M1. A simulação confirma a abertura de Gyro contra Gojo a 5,3 unidades. Essa medição avalia entrada de M1, sem estimar vantagem geral no confronto.
- Sasuke passou de 54 para 62 de dano nominal por etapa leve. A string neutra medida passou de 184 para 213 de dano, cerca de 11,8% do Gojo. O espelho da seed passou de 80,52 para 55,73 s de simulação.

## Terceira rodada · Ritmo e recursos em matchups

Execute `node --test --test-name-pattern "round pacing benchmark" tests/attackTimeline.test.mjs`. São oito rounds isolados com duas seeds por confronto e troca de lados. As duas IAs usam Difícil e Chuva de Brocas como Assist comum. O ensaio usa as regras do jogo para chamadas, interrupções, custo, recarga, resgate e colisões. O tempo da tabela é de simulação de combate até KO. A duração do resgate sai separadamente no JSON. Hitstop, apresentação cinematográfica e transições entre rounds exigem medição de tempo real. O resultado de Ultimate conta a entrada no estado da ação, incluindo tentativas que não acertam.

| Confronto | Vitórias na amostra | Mediana até KO | Assist | Breaker | Ultimate |
|---|---|---:|---:|---:|---:|
| Gojo × Gyro | 3 × 1 | 38,58 s | 13 | 4 | 1 |
| Sasuke × Itadori | 0 × 4 | 34,48 s | 10 | 5 | 3 |

Todos chegaram a KO antes do limite de 99 s. A maior abertura observada foi do Gojo, com 27,2% do HP de Gyro. Sasuke gastou em um Breaker por round e encerrou cada teste sem chamar Assist ofensivo. Itadori chamou Assist dez vezes e usou uma carga dupla para Breaker em um round. Essa diferença identifica uma hipótese de uso de recurso pela IA que vale isolar antes de mudar o dano do Sasuke novamente. Ela não mede o quanto cada jogador de Sasuke poderia estender seus combos.

O próximo teste de matchup deve alternar a identidade do Assist e a predisposição da IA a gastar as duas cargas defensivamente. Para playtest humano, compare rounds com o mesmo Assist e registre quantas entradas viram string usando M1, Skill ou Assist. No confronto Gojo × Gyro, registre também qual tentativa falhou na aproximação e a distância de abertura. Quatro rounds por confronto orientam esse teste, sem estimar a taxa de vitória competitiva.

## Quarta rodada · Recarga de Assist

Comparei 16, 20 e 24 s por carga nos mesmos oito rounds por cenário, com as mesmas seeds, lados e Assist. Para reproduzir um cenário no PowerShell, defina `$env:PELEA_ASSIST_BENCHMARK_SECONDS = '16'` e execute o benchmark de ritmo. A média sem carga considera os 16 lados em cada cenário e usa tempo de simulação.

| Recarga por carga | Tempo médio com zero cargas por lado | Assist ofensivo | Breaker |
|---|---:|---:|---:|
| 16 s | 18,43 s | 25 | 11 |
| 20 s | 22,48 s | 23 | 9 |
| 24 s | 26,68 s | 22 | 9 |

No cenário de 16 s, Sasuke usou dois Breakers em dois dos quatro rounds e continuou sem chamar Assist ofensivo. Os 20 s permanecem como valor de produção para a próxima medição. A espera pelo Breaker depois de gastar duas cargas é de até 40 s ativos, partindo de progresso zero. O progresso parcial e o saldo são carregados ao round seguinte. O HUD agora informa os segundos para a próxima carga, inclusive quando já existe uma disponível.

## Quinta rodada · Decisões da IA para Assist e Breaker

O benchmark anterior validava a chance de Assist cedo demais para o Sasuke. Podia registrar a decisão antes da abertura da janela legal do personagem. O benchmark agora usa a mesma decisão da partida, depois de avançar os lutadores. A IA verifica a janela antes de sortear, decide uma vez por etapa e pode gastar uma carga mesmo com a vida baixa. Se já tiver duas cargas e vida abaixo de 35%, guarda o Breaker. Também evita gastar as duas cargas após o último contato de um finalizador neutro ou descendente.

Com recarga padrão, o reensaio do Sasuke contra Itadori registrou seis Assists ofensivos e quatro Breakers do Sasuke, com uma vitória em quatro. Gojo venceu os quatro rounds contra Gyro na amostra, e Gyro chamou sete Assists, todos partindo do mesmo lado. A troca de implementação do benchmark e da política ocorreu na mesma rodada. O placar anterior serve como contexto, e os resultados não isolam o efeito de cada regra ou estimam equilíbrio competitivo.

## Sexta rodada · Entrada de Gyro contra Gojo

Valkyrie passa de 220 para 180 ms de preparação e de 150 para 180 ms de proteção no início da arrancada. A preparação segue vulnerável. O teste usa a recuperação de Vermelho a nove unidades para verificar que Gyro entra na faixa de M1 após a passagem do disparo. A IA reconhece essa janela para montar, descarta a montagem diante de um projétil em rota de colisão e evita desviar para recolher bolas durante uma ameaça imediata.

Nas mesmas quatro simulações de Gojo × Gyro, o placar passou de 4 × 0 para 3 × 1. Os rounds desta amostra duraram de 25,52 a 42,97 s de simulação. O teste de entrada verifica distância e exposição. A amostra de IA serve para detectar se Gyro encontra uma entrada jogável e ainda precisa ser confrontada com partidas humanas.

## Sétima rodada · Confirmação de Chidori

A IA segurava a carga em punições fora do cancelamento de M1. Quick Chidori leva cerca de 380 ms até o contato, enquanto Perfect exige cerca de 900 ms para preparar e avançar sem Insight. A IA agora aceita Quick e Onyx somente quando o primeiro contato cabe na janela observada e usa a versão por toque quando Perfect ficaria tarde. A janela de 270 ms rejeita Quick e a de 500 ms confirma 73 de dano contra Itadori a 4,2 unidades no teste automatizado.

Itadori venceu os quatro cenários do reensaio. Sasuke registrou entre 7,0% e 8,4% de dano médio por abertura em cada round, diante de 11,3% a 12,7% do Itadori. O resultado confirma a rota curta em teste controlado. A diferença de conversão no duelo continua aberta e pode ser investigada com contagem de entradas, interrupções e confirmações por skill.

## Oitava rodada · Onde o Sasuke perde a iniciativa

O benchmark agora exporta tentativas observadas de M1, contatos limpos e bloqueados e inícios de skill por ID. Conta como interrupção a saída do estado de skill diretamente para hitstun, knockdown ou captura. Isso inclui golpes sofridos na recuperação. Projéteis tardios não recebem atribuição de confirmação por ação nesta medição.

Nas quatro simulações antes do ajuste, Serpent Rush foi a ação comprometida mais usada pelo Sasuke, com 12 inícios e cinco interrupções. Rajada Marcial do Itadori teve 14 inícios e zero interrupções. Ele pode atacar enquanto a serpente ainda está nos 650 ms de preparação. Um teste inicial de 9 unidades suprimiu todas as tentativas da serpente nessa amostra. O ajuste final usa 6,5 unidades em neutro e, em distância menor, exige uma janela de reação ou recuperação que cubra o startup.

Nos mesmos quatro cenários, Sasuke usou Serpent Rush nove vezes, sem saída por interrupção. Itadori ainda venceu os quatro rounds. A mediana de combate passou de 47,26 s para 37,62 s. O ajuste melhorou a seleção da serpente, e o placar ainda aponta diferença de conversão no restante do confronto.

## Nona rodada · Recompensa da conversão do Sasuke

Quick Chidori passou de 73 para 87 de dano base. O multiplicador do toque passou de 0,65 para 0,78. Shuriken Barrage passou de 17 para 21 por projétil e de 51 para 63 no teto nominal de três contatos. Os aumentos entram no scaling existente.

| Rota controlada | Antes | Depois |
|---|---:|---:|
| Predictive Slash → Uchiha Flow → Quick Chidori → entrada de M1 | 235 | 248 |
| Uchiha Flow → Shuriken Barrage → terceiro M1 → finalizador para cima | 289 | 297 |

As rotas usam o alvo padrão do ensaio. O ganho aparece nessas confirmações, enquanto as quatro simulações contra Itadori repetiram os placares e tempos da rodada anterior. O ensaio de rotas valida o dano recebido depois de encaixar as extensões. A frequência com que elas entram em partidas humanas continua por medir.

## Décima rodada · Matriz do roster

No PowerShell, defina `$env:PELEA_FULL_MATCHUP_BENCHMARK = '1'` e execute `node --test --test-name-pattern "round pacing benchmark" tests/attackTimeline.test.mjs`. O modo completo percorre os 15 confrontos entre personagens diferentes. Cada par cruza dois lados, duas seeds e dois Assists compartilhados. Os dois suportes são os primeiros disponíveis da lista Simon, Gojo, Barba Branca e Itadori após excluir os lutadores principais. O log JSON identifica o suporte, o HP restante, as aberturas e o uso de recursos. A suíte padrão mantém a amostra curta.

| Confronto | Placar por ordem dos nomes | Tempo médio até KO |
|---|---:|---:|
| Gojo × Gyro | 5–3 | 36,45 s |
| Gojo × Itadori | 4–4 | 34,19 s |
| Gojo × Sasuke | 6–2 | 42,00 s |
| Gojo × Simon | 8–0 | 34,02 s |
| Gojo × Barba Branca | 8–0 | 31,77 s |
| Gyro × Itadori | 3–5 | 37,25 s |
| Gyro × Sasuke | 8–0 | 42,50 s |
| Gyro × Simon | 8–0 | 29,46 s |
| Gyro × Barba Branca | 8–0 | 28,38 s |
| Itadori × Sasuke | 8–0 | 34,90 s |
| Itadori × Simon | 8–0 | 30,94 s |
| Itadori × Barba Branca | 8–0 | 26,58 s |
| Sasuke × Simon | 8–0 | 43,34 s |
| Sasuke × Barba Branca | 8–0 | 46,48 s |
| Simon × Barba Branca | 8–0 | 46,34 s |

Os 120 rounds terminaram em KO. A mediana foi 35,58 s de simulação, com faixa de 21,08 a 55,87 s. Houve 428 Assists, 131 Breakers, 77 tentativas de Ultimate e 22 Awakenings. Gojo × Gyro ficou 3–1 para Gojo com Simon e 2–2 com Barba Branca. Sasuke venceu todos contra Simon e Barba Branca e perdeu todos contra Gyro e Itadori. Barba Branca perdeu os 40 rounds, o sinal mais abrangente para investigar na IA e no kit.

Os resultados pertencem às políticas de IA, seeds e composições testadas. O lado que recebe a primeira seed venceu 70 de 120. A troca de lados reduz essa influência na comparação por par. A fase mede rounds isolados e separa a pausa do resgate, sem medir tempo real da apresentação ou séries melhor de três.

## Décima primeira rodada · Entrada do Barba Branca

Rode a matriz completa com `$env:PELEA_MATCHUP_FIGHTER = 'whitebeard'` para repetir apenas os 40 cenários de Barba Branca. Antes, a IA ignorava as 0,38 unidades de alcance adicional do primeiro corte ao decidir atacar e esperava 12 unidades para considerar dash de aproximação. Propulsão Sísmica respondia à distância mesmo quando o alvo já ameaçava. A cabeçada exige 220 ms de preparação mais 480 ms até o contato.

A IA passou a considerar o alcance do primeiro corte, considerar dash a partir de 9,5 unidades e procurar o alcance da bisento. Para Propulsão, espera espaço no neutro ou tempo suficiente de recuperação. Evita a cabeçada se o alvo estiver no ar, em hitstun ou em guarda, ou se houver projétil a caminho.

| Medida nos mesmos 40 rounds | Antes | Depois |
|---|---:|---:|
| Vitórias do Barba Branca | 0 | 2 |
| Propulsões iniciadas / interrompidas | 89 / 57 | 21 / 14 |
| Contatos de M1 contra Itadori | 20 | 65 |
| Contatos de M1 contra Gyro | 7 | 22 |

As duas vitórias foram contra Simon. Contra Gojo e Sasuke, o adversário terminou com mais vida em média. A IA passou menos tempo exposta ao escolher a cabeçada, que ainda foi interrompida na maioria das vezes quando saiu. Os resultados sugerem continuar a validação das entradas, especialmente contra controle de espaço. O balanceamento de dano, alcance real e proteção do lutador continua conforme os dados anteriores.

## Décima segunda rodada · Propulsão Sísmica

A preparação passou de 220 para 180 ms e o segundo quake de 360 para 280 ms após o comando. A cabeçada saiu de 700 para 620 ms. O tempo de voo entre o segundo quake e o impacto continua em 340 ms. A pose, o brilho das mãos e a timeline usam os mesmos dados. A janela de compromisso após o impacto permanece em 400 ms. Os testes verificam contato único a 10,4 unidades, interrupção antes da arrancada e punição no pouso depois de um erro.

Nos 40 cenários anteriores, Propulsão passou de 14 para 11 interrupções em 21 usos. O Barba Branca repetiu as duas vitórias sobre Simon. O oponente terminou em média com menos vida contra Sasuke e com mais vida contra Gyro e Itadori. O teste isolado confirma a entrada mais rápida, enquanto a matriz ainda mostra dificuldade para transformar aproximações em aberturas repetidas.

## Décima terceira rodada · Barreira Perfurante

A preparação da Barreira desperta passou de 380 para 240 ms. Depois dos 900 ms de proteção, a recuperação passou de 320 para 220 ms. A IA para de avançar durante a reação se a trajetória prevê uma interceptação frontal. Quando o projétil chega antes da preparação, guarda comum continua disponível. O teste com disparo a 35 unidades/s confirma defesa com a broca a 15 unidades e guarda a 8 unidades. O teste de agarrão aborda a postura pela retaguarda, fora do alcance dos contatos frontais.

Nos 40 rounds de Simon na matriz, a Barreira não foi ativada. Ele venceu seis rounds contra Barba Branca e perdeu os demais. A melhora foi observada no cenário controlado com Simon desperto. Enfrentar controle de espaço antes do Awakening continua em aberto. Steel Balls usam seu próprio sistema de colisão, enquanto a Barreira trata os projéteis do gerenciador geral.

## Décima quarta rodada · Avanço do Simon na forma base

Avanço Perfurador passou de 38 para 46 unidades/s de impulso inicial e usa a colisão corporal quando Simon investe pelo chão. A IA estima quando a broca chega para aproveitar a janela de acerto e evita a investida quando prevê um projétil a caminho. Em neutro, considera a skill de 4 a 13 unidades.

No ensaio de 40 rounds, Simon venceu sete de oito contra Barba Branca e um de oito contra Gojo. Perdeu os outros três confrontos, incluindo Gyro. A aproximação contra Gojo foi validada a curta distância com o corpo impedindo Simon de atravessar o adversário. Projetar a janela da broca e conter o avanço no contato são melhorias observáveis. Os resultados contra Gyro continuam abertos.

## Décima quinta rodada · Leitura de Steel Balls

A IA passa a consultar bolas ofensivas lançadas pelo Gyro adversário. Projeta trajetória por até 550 ms e testa contra a hurtbox. Bolas assentadas e contatos já consumidos ficam fora dessa previsão. No cenário controlado a 12 unidades, Simon identifica Golden Spin, deixa de escolher Avanço Perfurador e usa guarda. A mecânica das bolas e a lista de projéteis que a Barreira Perfurante intercepta seguem suas regras anteriores.

Nos oito rounds Simon × Gyro, Gyro permaneceu invicto e terminou com 44,7% a 90,1% da vida. Simon somou 127 contatos de M1, o mesmo total da rodada anterior. O teste específico confirma a correção da leitura, e a matriz mostra que ela por si só não resolveu a aproximação contra Gyro.

## Décima sexta rodada · Retomada após guarda

Após bloquear um disparo, a IA do Simon usa a abertura para voltar a andar na direção do oponente. Guarda enquanto houver blockstun ou outro disparo previsto. A retomada usa Avanço Perfurador quando a recuperação adversária comporta o contato ou dash quando há uma janela de aproximação. A versão experimental que avançava com skill ou dash contra o alvo já livre derrubou os contatos de M1 de 127 para 103. A revisão com passada curta registrou 125 contatos nos mesmos oito rounds, todos vencidos por Gyro. Os testes isolados confirmaram passada após defesa, resposta a uma segunda bola e Avanço na recuperação.

## Décima sétima rodada · Duração do Awakening

O cronômetro começava junto da pose de ativação, que ocupava 0,85 s de simulação. Por isso, uma forma configurada com 11 s entregava cerca de 10,15 s após o controle voltar. A contagem agora começa depois da pose.

| Lutador | Configurado antes | Tempo após a pose antes | Tempo após a pose agora |
|---|---:|---:|---:|
| Gojo | 11 s | ~10,15 s | 15 s |
| Itadori | 11,5 s | ~10,65 s | 15 s |
| Barba Branca | 11 s | ~10,15 s | 16 s |
| Simon | 11 s | ~10,15 s | 16 s |
| Sasuke | 12 s | ~11,15 s | 16 s |
| Gyro | 18 s | ~17,15 s | 18 s |

Os tempos são de simulação. Hitstop e o resgate do Breaker suspendem a simulação, e a câmera lenta reduz sua velocidade. A Ultimate desperta ainda consome o Awakening na ativação. A regressão valida que o relógio fica cheio até o lutador sair da pose e expira no tick nominal para os seis lutadores.

## Décima oitava rodada · Storm durante Awakening

Sasuke tinha uma exceção de configuração que permitia voltar a gerar Storm durante o Selo nível 2. Seu HUD exibia essa barra enquanto os outros lutadores viam a duração da forma. A regra de ganho de combate agora é uniforme, incluindo o bônus de contato do Kokusen da Torre Grau Especial. O HUD usa o contador de Awakening para os seis. Manda custa 50 Storm na base, Kirin consome o Selo nível 2 e Wing Dash funciona com zero Storm.

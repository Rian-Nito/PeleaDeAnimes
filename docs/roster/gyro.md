# Gyro Zeppeli

## Identidade

- ID `gyro`, de Steel Ball Run.
- Setup / Técnico a pé e Rushdown montado.
- Assets procedurais provisórios para Gyro, Valkyrie, Steel Balls e Ball Breaker.

## Atributos

1900 HP, velocidade terrestre 12,1, escala 1,0 e M1 base 48. Os M1 leves têm startup de 0,14 s e duração de 0,37 s. O finalizador base tem startup de 0,24 s e duração de 0,57 s, antes dos multiplicadores de rota. O quarto comando seleciona a direção. A bola só é consumida quando o evento de lançamento acontece.

## Habilidades

| Slot | Habilidade | Startup / recuperação | Recarga | Dano inicial |
| --- | --- | --- | --- | --- |
| 1 | Guided Spin | 0,22 / 0,25 s | 8 s ao assentar | 88 em voo |
| 2 | Resonant Recall | 0,28 / 0,35 s | 18 s | 62 por bola |
| 3 | Valkyrie Ride | 0,18 s para montar ou 0,32 s para desmontar / 0,42 s de recuperação | 15 s após desmontar | 0 |
| 4 | Golden Spin | 0,34 / 0,52 s | 20 s | 138 direto, 52 por ricochete |

O estoque tem duas unidades e a arena aceita oito bolas persistentes por Gyro. A bola causa 30 de dano nominal assim que começa a rolar no chão e continua perigosa quando assentada. O vento sinaliza um volume com raio de 1,12 e alcance vertical de cerca de 3 unidades a partir do piso. O contato passivo usa intervalo compartilhado de 0,36 s, ou 0,24 s contra um defensor caído. Os primeiros pulsos preservam a queda. O terceiro pulso consecutivo ejeta o alvo com a proteção normal de recuperação, antecipada se a sequência atingir o limite universal. O defensor pode rolar para sair. Bolas assentadas piscam nos 5 s finais da permanência de 30 s. O retorno automático é inofensivo. Durante o Recall, o vórtice dobra o raio para 2,24 e alcança cerca de 4,6 unidades acima do chão. Golden Spin ativa bolas rolando ou assentadas a até 2,4 unidades da sua trajetória horizontal, com tolerância vertical de 3,6 unidades acima da bola. As bolas passam a perseguir o alvo sem consumir estoque.

O finisher para baixo dá ao Gyro até 0,32 s de recuperação após confirmar. Ele pode usar esse tempo de vantagem para se posicionar para a levantada ou preparar um Recall.

Valkyrie aumenta a velocidade em 35% e a hurtbox em 38%, com resposta direcional mais lenta. Atingir Gyro com lançamento forte, queda ou captura remove a montaria. O cavalo usa o HP do lutador.

Ao montar, Valkyrie arranca por 0,36 s na direção da velocidade horizontal ao apertar a skill. Em neutro, usa a direção em que Gyro está virado. A velocidade cai de 34 para 10 unidades/s. Os primeiros 0,18 s da arrancada protegem Gyro de impactos. A preparação de 0,18 s e o fim da arrancada podem ser punidos. O movimento respeita a colisão corporal e a borda da arena.

## Awakening e Ultimates

Ball Breaker dura 18 s e aumenta dano em 12%, raio das bolas em 25% e velocidade em 18%. Aging reduz a velocidade terrestre do alvo em 15% por 3 s e renova a duração em novo acerto elegível.

| Storm | A pé | Montado |
| --- | --- | --- |
| 50+ sem Awakening | Spin Barrage, seis bolas persistentes lançadas em sequência | Lesson 5, avanço de confirmação com recuperação base |
| Durante Awakening | Golden Barrage, seis Steel Balls douradas persistentes | Infinite Rotation, avanço seguido de cinematografia mediante confirmação |

Golden Barrage lança seis bolas em sequência na direção do adversário. As bolas mantêm o vórtice dourado quando pousam, com 38 de dano nominal por contato passivo e alcance 25% maior que o setup comum.

O Golden Spin do lutador aplica impulso horizontal de 44 na direção de voo e impulso vertical de 4,4. O pequeno levantamento ajuda o alvo a percorrer mais distância antes que o atrito do chão freie o movimento. A reação continua em 0,78 s no acerto direto, diante da recuperação de 0,52 s. Guided Spin encerra o controle no acerto, afasta com impulso 24 e dá 0,70 s de reação para perseguir. Recall puxa em direção ao Gyro no acerto limpo, com impulso 16 e 0,68 s de reação. Cada bola chamada pode acertar uma vez, inclusive quando outro vórtice acabou de pulsar.

Uma Guided Spin que já foi lançada continua com colisão ofensiva se Gyro sofrer um golpe. O impacto tira dele a direção manual e deixa a bola seguir em queda até tocar o chão ou gastar o contato. Bolas assentadas priorizam o teste de contato e só podem ser recolhidas automaticamente quando Gyro pode agir.

Em campo aberto, medindo a partir da posição inicial do alvo até 24 ticks após o primeiro contato, o Golden Spin deslocou 9,84 unidades, o Guided Spin 3,36 e o Resonant Recall 2,97. Os três usam o limite da arena e as regras de parede.

O Assist usa Golden Spin com 66 de dano, impulso 25, reação de 0,56 s, 18 de dano de guarda e raio de colisão de 1,25. Mira o centro da hurtbox no lançamento e corrige a trajetória durante os primeiros 0,24 s enquanto o alvo permanece dentro do cone frontal. Pode manipular setups do lutador principal aliado quando ele também é Gyro.

Os números de execução ficam em `src/fighters/gyro/config.ts`. Os impactos usam `receiveHit`, incluindo guarda, parry, invulnerabilidade, hitstop e proteção contra infinitos.

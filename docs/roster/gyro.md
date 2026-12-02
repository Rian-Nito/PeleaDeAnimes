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
| 1 | Guided Spin | 0,22 / 0,25 s | 8 s ao assentar | 58 durante controle |
| 2 | Resonant Recall | 0,28 / 0,35 s | 18 s | 26 por contato |
| 3 | Valkyrie Ride | 0,32 / 0,42 s | 15 s após desmontar | 0 |
| 4 | Golden Spin | 0,34 / 0,52 s | 20 s | 138 direto, 35 por ricochete |

O estoque tem duas unidades e a arena aceita oito bolas persistentes por Gyro. O contato passivo causa 12 de dano nominal. Cada bola tem intervalo de 2 s e os setups compartilham trava de impacto de 0,36 s por proprietário. Bolas assentadas piscam nos 5 s finais da permanência de 30 s. O retorno automático é inofensivo. Recall dobra o raio, e Golden Spin pode rebater vários setups sem consumir estoque.

Valkyrie aumenta a velocidade em 35% e a hurtbox em 38%, com resposta direcional mais lenta. Atingir Gyro com lançamento forte, queda ou captura remove a montaria. O cavalo usa o HP do lutador.

## Awakening e Ultimates

Ball Breaker dura 18 s e aumenta dano em 12%, raio das bolas em 25% e velocidade em 18%. Aging reduz a velocidade terrestre do alvo em 15% por 3 s e renova a duração em novo acerto elegível.

| Storm | A pé | Montado |
| --- | --- | --- |
| 50 | Spin Barrage, seis bolas persistentes lançadas em sequência | Lesson 5, avanço de confirmação com recuperação base |
| 100 ou Awakening | Golden Barrage, seis bolas de perseguição limitada | Infinite Rotation, avanço seguido de cinematografia mediante confirmação |

Na configuração inicial, Golden Barrage dissipa as bolas ao terminar a perseguição. O Assist usa Golden Spin em versão base com 66 de dano e pode manipular apenas setups do lutador principal aliado, quando ele também é Gyro.

Os números de execução ficam em `src/fighters/gyro/config.ts`. Os impactos usam `receiveHit`, incluindo guarda, parry, invulnerabilidade, hitstop e proteção contra infinitos.

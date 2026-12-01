# Itadori e Sukuna — Coreografia das habilidades

Itadori baixa o centro de gravidade, alterna o apoio entre os golpes e usa o quadril para acelerar punhos e chutes. Sukuna parte de uma guarda mais alta, usa gestos assimétricos para os cortes e finca os pés antes de disparar a Fuga. Cada habilidade tem poses próprias de preparação, execução e retorno à guarda.

## Kit base e desperto

Os tempos são em segundos. Cada contato na coluna **Evento** é medido a partir do fim do startup. Nos projéteis, o evento é o disparo. O contato com o alvo depende da trajetória.

| Forma e slot | Habilidade | Startup / recovery | Evento | Coreografia e deslocamento |
| --- | --- | --- | --- | --- |
| Itadori 1 | Punho Divergente | 0,14 / 0,26 | 0,051 e 0,170 | Passo plantado e direto de direita. O segundo pulso vem de uma nova torção do tronco com o punho ainda estendido. O eco exige acerto inicial e um novo teste de alcance. |
| Itadori 2 | Chute Manji | 0,12 / 0,30 | 0 | Retirada lateral curta, pivô, extensão da perna direita e retorno baixo. Contra ataque, skill ou dash, o chute usa o dano integral e lança. |
| Itadori 3 | Rajada Marcial | 0,15 / 0,28 | 0,0588, 0,1281 e 0,210 | Avanço em diagonal com golpe de esquerda, cruzado de direita e chute de esquerda. Troca de apoio entre os três contatos e flexão dos joelhos na freada. |
| Itadori 4 | Kokusen | 0,28 / 0,36 | 0,085 | Recuo sob a guarda, carga no quadril, passada longa e extensão do punho. O tronco acompanha o impacto antes de recolher. O flash e a pausa especial dependem de acerto confirmado. |
| Sukuna 1 | Desmantelar | 0,14 / 0,24 | 0 | Passo lateral compacto e abertura do braço direito para disparar um corte à distância. |
| Sukuna 2 | Corte em Teia | 0,22 / 0,32 | 0 | Recolhe os braços com o peso baixo, pivota e abre os dois lados do corpo junto da onda circular. |
| Sukuna 3 | Clivar | 0,14 / 0,28 | 0,090 | Investida diagonal baixa e corte de esquerda com rotação ampla do tronco. O arco de contato aparece no acerto. |
| Sukuna 4 | Fuga | 0,55 / 0,42 | 0 | Afasta o pé de apoio, estende o braço que mira, puxa o outro cotovelo e solta a flecha. O personagem recua na arena e amortece o recuo com os joelhos. |

## Alcance e Ultimate

As habilidades físicas do Itadori e o Clivar usam cápsulas que terminam entre 1,85 e 2,10 unidades à frente, com raios de 0,53 a 0,67. O alcance final inclui a passada e a hurtbox do defensor. As cápsulas dos M1 no chão e das quatro habilidades base têm tolerância lateral ampliada por golpe. Divergente, Rajada e Kokusen corrigem alguns graus durante a preparação para acompanhar passos laterais curtos. A correção termina quando começa a fase ativa. Desmantelar, Fuga e Corte em Teia conservam seus papéis de projétil e área.

A Ultimate base é a Sequência de Kokusen. O direto de abertura confirma em curta distância após 0,26 s. Se acertar, o cruzado de esquerda vem 0,24 s depois e o direto final vem 0,54 s depois da abertura. Cada contato tem teste próprio. A guarda, o parry e o erro na abertura impedem a sequência. O último golpe aplica o empurrão mais forte.

## Agarrão

A tentativa no chão tem 15 frames de preparação e 8 ativos. O Itadori dá um passo de até 1,54 unidade durante a preparação. A cápsula frontal mede 1,61 unidade de alcance e 0,46 de raio antes da escala corporal. A IA considera tentativas contra guarda até 4,0 unidades. Pulo, afastamento, invulnerabilidade e interrupção na preparação continuam sendo respostas. Nos últimos 0,14 s de recuperação de um dos três primeiros M1 confirmados no chão, E fica no buffer. A tentativa começa após a recuperação e o defensor pode reagir antes do contato. O erro deixa 37 frames de recuperação e o arremesso confirmado mantém 108 de dano.

## Autoria e integração

- [Configuração do lutador](../../src/fighters/configs.ts) define startup, recovery, dano, custo, cooldown, alcance e hitbox. As habilidades mantêm os slots atuais e a possibilidade de punição durante a recuperação.
- [Coreografia](../../src/fighters/itadori/skillChoreography.ts) define as poses articulares e as curvas horizontais por ID. Cada chave negativa representa uma fração do startup. Por exemplo, uma chave em `-0.5` cai na metade da preparação. A partir de `0`, as chaves usam segundos desde o fim do startup. O encurtamento de startup por contra-ataque comprime a preparação automaticamente.
- Os pontos de movimento são acumulados em unidades da arena nos eixos locais `forward` e `side`. O [Fighter](../../src/fighter.ts) aplica a diferença entre amostras antes de testar contatos. A colisão corporal e o limite da arena podem reduzir esse deslocamento. O canal `lift` só altera a pose. Movimentos verticais reais continuam sob as regras de gravidade e suspensão aérea do combate.
- [Execução das habilidades](../../src/fighters/itadori/skills.ts) usa os mesmos tempos de contato da coreografia via `SKILL_BEATS`. Para mover um contato, ajuste esse tempo e revise as chaves ao redor dele. Os contatos seguem hitbox, hurtbox e regras de defesa. O desenho dos braços e pernas no rig complementa a leitura dessas regras.
- O carregamento visual usa menos partículas nas oito habilidades e dispensa o anel genérico no chão. A câmera de luta permanece disponível durante a execução. No P2P, o Host movimenta e resolve os contatos. O Guest usa posição, ID da skill e tempo replicados para reconstruir a pose.

## Efeitos e câmera

- **Itadori:** Punho Divergente tem um impacto ciano e um eco violeta condicionado ao acerto. A Rajada usa faíscas menores nos dois primeiros contatos e um destaque quente no chute. Manji desenha um arco curto no pé. Os primeiros Black Flashes da Ultimate têm raios menores e o finalizador concentra o clarão.
- **Sukuna:** Desmantelar viaja como uma lâmina clara com borda carmesim. Clivar deixa dois riscos cruzados na trajetória da mão. Corte em Teia espalha lâminas sucessivas na área. Fuga solta uma flecha dourada com clarão de ignição.
- **Santuário Malevolente:** a abertura confirmada ergue atrás do Sukuna um templo 3D procedural com dois telhados, porta dentada e brasas. A câmera abre para enquadrar o templo e os lutadores. Riscos menores anunciam o domínio e uma rajada maior acompanha a detonação. O templo afunda e os efeitos expiram pela atualização do VFX.
- O Host envia os efeitos de cena ao Guest. Desmantelar e Fuga usam nos snapshots o mesmo modelo de projétil da partida local. A geometria dos efeitos acompanha a apresentação. As hitboxes usam os parâmetros do combate.

## Validação

`npm test` verifica os oito orçamentos de dano, a interrupção do Divergente por parry, a preservação da habilidade quando o Awakening expira e as oito preparações distintas com movimento no mundo sem atravessar o adversário.

Para avaliar a leitura em jogo, execute as habilidades no treino com o alvo em neutro, em guarda e fora de alcance. Compare os dois kits de frente e de lado. Observe se a preparação diferencia o movimento antes dos efeitos, se o apoio acompanha os passos e se as recuperações permitem reconhecer quando a pressão acabou.

# Roadmap de evolução do gameplay

## Fases

1. Locomoção e controles.
2. Movimento de combate, lock-on e câmera.
3. Timeline de ataques, contatos independentes e janelas de cancelamento.
4. Piloto de coreografia com Itadori.
5. Migração gradual do roster.
6. Integração com IA e P2P.
7. Balanceamento e Game Feel.
8. Testes de regressão e auditoria final.

Na migração de cada lutador, validar o deslocamento real durante a coreografia, inclusive à queima-roupa. Os passos e pivôs devem aparecer no enquadramento lateral e respeitar o volume corporal e a borda da arena.

## Combat Flow Overhaul

O combo deve dar tempo para pensar no próximo comando enquanto os golpes preservam velocidade e impacto. Alongar a string com antecipação, aceleração, contatos explosivos e continuidade de pose. Cada etapa pode conter vários golpes, passos e mudanças de postura. Usar pausas de impacto seletivas para dar peso sem quebrar a cadência.

### Ordem do trabalho

| Fase | Entrega |
| --- | --- |
| 0 · Auditoria | Medir cadência, alcance e brechas de defesa nas rotas atuais. |
| 1 · Attack Motion | Deslocamento híbrido no Itadori, com curvas por etapa, correção após confirmação e colisão no tick da hitbox. |
| 2 · Combo Timing | Preparar uma intenção antecipada e consumi-la na primeira janela legal. Medir primeiro a rota joelhada → Rajada Marcial contra guarda no primeiro tick livre. |
| 3 · Protótipo Itadori | Coreografar os quatro comandos com variação de velocidade, continuidade corporal e energia amaldiçoada integrada aos golpes. |
| 4 · Reações e Game Feel | Dar aos finalizadores direção, reação corporal, hitstop seletivo, VFX, áudio e câmera breve. |
| 5 · Liberdade de rota | Validar Skill Cancel, Dash Cancel, Assist e rotas aéreas, com hit-confirm, janelas por etapa e interrupções multihit quando legais. |
| 6 · Playtest | Comparar o piloto com a versão anterior e aprovar o padrão antes da migração. |
| 7 · Roster | Adaptar os sistemas às identidades de cada lutador. |
| 8 · IA e multiplayer | Validar as decisões da IA e a reprodução das rotas e impactos em rede. |

**Feedback para o playtest:** os primeiros comandos do Itadori ainda parecem rápidos e com pouco peso. Avaliar direto, gancho e joelhada individualmente antes de aprovar o piloto. Usar as rotas validadas como referência para preservar continuidade e contrajogo durante futuros ajustes de cadência.

**Medição do piloto:** com os quatro comandos neutros antecipados contra um alvo próximo, a sequência passou de cerca de 1,87 s para 2,08 s até o retorno do controle, com hitstop estimado. O intervalo direto → gancho subiu de 9 para 15 ticks e gancho → joelhada de 10 para 14 ticks. A revisão preservou a abertura de oito ticks, seis contatos e os caminhos já testados com Skill, Dash e Assist. O playtest do jogador confirmou melhora no combo do Itadori e a sequência permanece como referência para os demais lutadores.

**Fase 8:** a rota joelhada → Rajada Marcial passou nos testes dos handlers de Host e Guest, incluindo guarda, buffer, deslocamento, hitstop, descarte de snapshots antigos e reconexão com a skill já bufferizada. A IA usa o tempo do primeiro contato para avaliar o cancelamento. Fazer o playtest da nova duração em uma sessão P2P real entre dois clientes.

### Andamento do roster

| Lutador | Entregue | Pendente |
| --- | --- | --- |
| Itadori | M1 piloto, quatro skills base coreografadas e rotas terrestres e aéreas validadas. | Playtest visual das skills e identidade dos M1 no Awakening. |
| Gojo | M1 terrestre com sete contatos, atração de Azul e finalizadores direcionais, quatro skills com preparação própria e ajuste Teleporte → Ultimate. | Playtest competitivo e expressividade dos M1 no Awakening. |
| Barba Branca | M1 terrestre com sete contatos em quatro comandos, transferência de poses e finalizadores escolhidos no quarto input. | Playtest visual da string e revisão de cadência e leitura das skills, especialmente as despertas. |
| Simon | M1 terrestre com oito contatos espaçados em quatro comandos, avanço frontal, perfuração em três impulsos e finalizadores direcionais. A espiral acompanha a broca do braço. Knockback e skills pontuais já revisados. | Playtest da leitura das brocas e das transições para as skills. |
| Gyro | Vantagem no slam, pulsos de Steel Ball, Golden Spin, Recall e arrancada de Valkyrie. | Playtest da nova string de sete contatos a pé, montado e sem estoque. |

A auditoria de Ultimate já cobre todos os cinco lutadores, nas duas formas e nas duas posturas do Gyro. Playtest em P2P real segue pendente para o conjunto.

**Fase 7, primeiro lutador:** a revisão do Gojo separa a preparação das quatro skills por passada e pose, amplia a reação aos finalizadores e dá ao Teleporte terrestre uma janela própria de extensão. A auditoria de pressão também ampliou a recuperação terrestre após M1 bloqueado. Validar o ritmo contra a IA Difícil antes de estender os ajustes de reação dos finalizadores e das skills aos demais lutadores.

### Revisão de knockback das skills

| Lutador | Repulsão e vantagem no acerto | Preparação, extensão e utilidade |
| --- | --- | --- |
| Gojo | Vermelho e Vermelho Máximo empurram mais. O Roxo esférico e o laser ganham repulsão para encerrar a troca. | Azul base e guiado preservam atração e controle. O Teleporte terrestre preserva a reação de extensão já ajustada, e a versão aérea continua derrubando. |
| Barba Branca | Esfera Sísmica, final do Giro Murakumogiri, Propulsão Sísmica, Quebra do Ar e Mini Tsunamis afastam mais. A Quebra e a cabeçada ganham reação no acerto. | As batidas internas do Giro continuam próximas. Haki do Rei prende no lugar e respeita a recuperação anti-infinito. Agarrão Sísmico e Bisento + Quake preservam o primeiro contato para a detonação, que já afasta o alvo. |
| Simon | Avanço Perfurador e Lagann Impact afastam mais. O último contato da Barreira Perfurante ganha separação e reação para o pouso. | Broca Ascendente preserva a vantagem de recuperação medida no acerto. Gancho Espiral, Chuva de Brocas, Gancho Tengen Toppa e Brocas Cósmicas continuam lançando para cima. Os contatos internos da Barreira permanecem próximos. |
| Itadori e Sukuna | Kokusen e Fuga ganham repulsão de finalizador. Kokusen ganha reação de 0,84 s. | Punho Divergente e Rajada Marcial mantêm o alvo próximo até o último contato. Manji preserva o lançamento no contra-ataque. Desmantelar, Corte em Teia e Clivar preservam os papéis de pressão a distância, área e investida. |
| Gyro | Golden Spin afasta na direção da bola e deixa o Gyro recuperar antes do defensor em um acerto próximo. O Assist ganha raio e acompanhamento frontal curto. | Guided Spin, Recall e ricochete dão mais tempo ou espaço nos contatos ativos. Vórtices passivos e Valkyrie preservam suas funções de setup e mobilidade. |

Os valores de impulso são velocidades aplicadas no impacto. A distância final depende de atrito, altura e parede. O playtest contra a IA ainda deve comparar centro e borda, acerto próximo e distante, guarda e erro.

### Contratos do Attack Motion

- A etapa define sua trajetória em segmentos locais, amostrados pelo relógio de combate. As curvas atuais já permitem mudanças de velocidade e offsets frontais e laterais. O salto curto do Kokusen descendente demonstra deslocamento vertical vinculado à etapa. Uma trilha vertical geral pode ser adicionada quando houver uma coreografia que precise dela, mantendo suspensão aérea e pouso sob as regras do Fighter.
- A etapa que começa define se aceita acompanhamento e quais são seus limites. A correção depende de acerto e respeita colisão corporal, borda e recuperação do defensor. O primeiro M1 tem alcance finito no neutral.
- Movimento, poses e contatos usam o relógio da mesma etapa. Aplicar deslocamento antes da hitbox de cada tick. Manter pontos de contato independentes para multihit e deixar efeitos e manifestações de poder serem associados a momentos da etapa ou a resultados de contato. Cancelamento, interrupção e KO encerram o trabalho pendente da ação. Eventos puramente visuais ficam fora da resolução de dano.
- Local e Host resolvem movimento e hitboxes em ticks fixos desde o piloto. O Guest acompanha posições, estados e eventos autoritativos. Validar paridade em rede antes da migração.

### Identidade dos M1 e finalizadores

- Integrar o poder ao gesto e à trajetória. Gojo pode atrair e repelir com manifestações de Azul e Vermelho. Barba Branca pode transferir energia sísmica entre passada, bisento e impacto. Itadori pode ligar energia amaldiçoada à transferência de peso e ao eco do Punho Divergente. Simon pode usar propulsão e perfuração nas passadas. Gyro pode usar rotação e arremessos respeitando estoque, setups e a alternativa sem Steel Balls.
- Preservar condições, custos, defesa e orçamento de dano. Manifestações menores têm função coreográfica própria. Qualquer deslocamento ou contato que afete o adversário segue a resolução de combate e os limites de combo. Preservar as condições do Kokusen e tratar variações de Awakening como propostas de autoria.
- Fazer das variantes neutra, ascendente e descendente o clímax da string. Priorizar coreografia exclusiva, reação coerente com a direção, efeitos com intensidade crescente, som próprio e câmera breve integrada ao combate. Reservar intervenções cinematográficas para situações especiais.

## Identidade dos slots de habilidade

O padrão adotado é `1 Offense`, `2 Utility`, `3 Engage` e `4 Signature`. Os 32 slots base e despertos registram categoria real e tags, e os oito slots do Itadori têm execução na simulação. A ordem atual do roster permanece em uso. Na Fase 6, planejar o uso de categorias em tooltips e IA depois dos filtros de viabilidade. Na Fase 7, revisar exceções com playtest e aprovar trocas de slots por lutador antes de ajustar seus cooldowns.

## Agarrão universal e arremessos cinematográficos

Proposta para depois da Fase 5, com um piloto jogável do Itadori sujeito a aprovação. Integrar IA e P2P junto com a validação da Fase 6. Reservar `E` remapeável para o agarrão. O mapa padrão já usa Shift para dash, Q para assistência e clique direito para guarda.

O agarrão desafia a guarda mantida em curta distância. Só pode começar no chão, de um estado de neutro com controle, e só captura um alvo em solo que esteja livre para reagir. Startup interrompível por M1, Skill ou Dash ofensivo. Recuo, sidestep, pulo e i-frames evitam a captura. A tentativa usa hitbox própria; o parry de golpes não intercepta o agarrão. Criar uma janela breve de blockstun aplicada a quem absorveu um golpe, inclusive em habilidades e assistências, e checá-la nos dois participantes. A janela de contra-ataque de guarda não acelera agarrões. Sem cancelamentos de M1, Dash ou guarda ativa, sem agarrão aéreo e sem Throw Tech no piloto.

| Parâmetro experimental | Valor inicial |
| --- | --- |
| Startup / janela ativa / recuperação no erro | 15 / 6 / 39 ticks a 60 Hz |
| Alcance inicial | Aproximadamente 2,2 unidades, sujeito à hitbox e à escala |
| Execução confirmada | Cerca de 0,75 s de coreografia em dupla |
| Dano | 108 fixos, equivalentes a 6% da vida máxima de referência de 1.800 |
| Resultado | Instância única de dano, knockdown, separação e invulnerabilidade de levantar |

### Direção de animação

O Itadori abre com transferência de peso e alcance da mão, fixa o contato com o braço do defensor, pisa de lado e puxa o alvo para a joelhada. Usa o pé plantado como pivô para girar e arremessar. Os dois rigs têm poses próprias de contato, desequilíbrio, soltura e queda. A curva de execução move ambos pela arena, com cerca de 1,5 a 2 unidades de deslocamento quando houver espaço. Perto da borda, comprimir a componente que avançaria para fora e priorizar movimento tangencial, mantendo a distância da pegada. O impacto final usa áudio, hitstop curto, shake comedido e poeira localizada. A câmera só entra no ângulo lateral quando a captura confirma, segue o ponto médio em plano aberto e devolve o controle suavemente após a soltura.

As próximas coreografias previstas são captura e repulsão espacial para Gojo, imobilização e perfuração curta para Simon e captura pelo tronco com impacto sísmico para Barba Branca. Cada uma usa dados próprios de pose, deslocamento e efeitos, com as mesmas regras iniciais de captura.

### Integração e validação

- Evoluir a máquina de estados de `Fighter` e a timeline fixa de 60 Hz para tentativa, execução em dupla e recovery. Usar uma identidade de captura, poses procedurais amostradas pela fase e um contrato que aceite clips GLTF futuramente. Se duas capturas elegíveis confirmarem no mesmo tick, ambas falham e cumprem recovery.
- O Host resolve geometria, captura, dano e soltura. Snapshots carregam participantes, identidade, fase e poses derivadas do tempo autoritativo. KO, interrupção por terceiro, reset ou troca de round liberam os dois participantes. Desconexão pausa a simulação, e a reconexão restaura a captura válida ou retorna ambos a estados livres.
- A IA usa o mesmo comando contra guarda observada e dentro do alcance, com frequência limitada por dificuldade. Testar M1 e dash no startup, bloqueio e parry, blockstun dos dois lados, equipes com assist, duas tentativas no mesmo tick, paredes, Awakening, whiff, spam, KO e reconexão. Medir também a recuperação no acerto para o arremesso devolver o neutro em vez de garantir outro combo.

## Proteção híbrida contra combos infinitos

O ajuste atual dobra os limites do protótipo para vinte contatos e nove segundos de reação contínua, verificados no próximo impacto comum. Isso permite completar a rota com Rajada e Dash Cancel e continuar após o décimo contato. A referência para ajustar a duração a partir das rotas é o [balanceamento oficial de Hinokami Chronicles 2](https://asia.sega.com/kimetsu_hinokami2/en/news/details/00007.html), que ajusta separadamente os tempos de combo de golpes e skills.

- Registrar separadamente impactos exibidos, etapas, dano, scaling, tempo contínuo sem controle, Storm, dano de guarda e orçamento de extensão.
- Comparar redução progressiva de dano e hitstun, orçamento de extensões e limite de duração. Em rotas aéreas, avaliar também a gravidade e o slam existentes. Testar as saídas atuais, incluindo recuperação anti-infinito e invulnerabilidade ao levantar.
- Comparar um golpe único e uma etapa de vários contatos com o mesmo orçamento. Medir acertos completos e parciais. Revisar o piso de dano por impacto e a contribuição mínima de Storm. Dividir um golpe deve respeitar os orçamentos de dano, guarda, recursos e hitstun da etapa.
- Medir cadeias com assistências, Skill Cancel, Dash Cancel, Wall Splat, Ground Bounce e Awakening. Testar se extensões e pausas preservam a contagem do tempo contínuo sem controle e se uma recuperação legítima encerra essa contagem.

## Armário e recompensas do Multiverso

A V1 usa a progressão e as torres existentes. A última vitória de uma torre concede uma caixa. No Armário, o jogador pode abrir a caixa, inspecionar o resultado no modelo 3D, combinar peças com uma paleta e salvar até três loadouts por lutador. Os filtros de coleção também mostram peças bloqueadas em prévia.

O catálogo piloto reúne 27 variantes geométricas dos cinco lutadores e 20 paletas universais. O Gojo aceita cabelo e acessórios faciais em slots independentes. A Órbita Celestial aparece durante o Awakening. A Steel Ball Armilar do Gyro mantém os indicadores de fase da Rotação e a sela alternativa aparece quando Valkyrie está ativa. Gojo 3D e Magalhães mantêm suas opções de skin completa.

O catálogo fica em `src/fighters/multiverseCatalog.ts` e as cinco tabelas de caixas ficam em `src/multiverseLoot.ts`. Futuras missões podem chamar `grantCosmeticRewards` para conceder caixas, itens específicos ou créditos e salvar a progressão junto com a conclusão da missão. O consumo da caixa e o seu resultado são salvos juntos antes da revelação.

Em desenvolvimento, o painel de caixas pode gerar caixas por tipo, liberar o catálogo piloto e zerar a coleção de teste. `npm test` executa as regressões de combate e coleção. `npm run test:browser` exercita o fluxo do Armário até o Awakening no Treino usando Chrome instalado e um servidor Vite local.


### Rework do Armário e migração das recolorações

A auditoria identificou **33 recolorações** nos 36 itens do catálogo anterior à V1. Cabelo e Óculos do Magalhães, Camiseta Oversized Cinza e Barra Olímpica de Supino já tinham geometria e materiais próprios. As três peças híbridas foram preservadas. Magalhães permanece como aparência completa montada a partir do conjunto. Gojo 3D permanece como modelo GLB alternativo. O catálogo piloto da V1 mantém suas 27 peças geométricas, incluindo a montaria e a aura, e suas 20 paletas universais.

O rework acrescenta 33 modelos geométricos e 33 paletas de personagem. Cada ID antigo identifica a nova geometria, e a paleta correspondente recebe um ID independente com prefixo `mv_legacy_palette_`. A progressão cosmética versão 2 concede ambos os itens na primeira leitura de um save anterior e recompõe as cores dos loadouts ativos e salvos por região. Uma paleta escolhida depois da migração ou a opção **Cores originais** substitui as cores herdadas. Os conjuntos Cyber, Dourado, Grau Especial e Magalhães mantêm suas fontes originais nas torres e no resgate aplicável. Os pares também entram nas caixas como recompensas independentes.

O Armário tem três categorias, **Modelos**, **Equipamentos** e **Paletas**. As geometrias procedurais usam canais por material e componente. Os canais de sobrancelhas e marcas mantêm o desenho original da face. O Gojo 3D usa os canais disponíveis na máscara e nos materiais identificados do GLB. Os Seis Olhos, as marcas da forma Sukuna e os indicadores de Rotação de Gyro têm prioridade sobre a paleta.

| Recoloração antiga | Personagem | Raridade original | Paleta criada | Modelo criado | Diferença geométrica | Status | Awakening |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Bermuda & Tênis de Treino | Barba Branca | Lendária | Bermuda & Tênis de Treino | Bermuda de Academia | Bermuda de corte largo com barras altas e tênis de sola espessa. | Migrado | Mantém a peça |
| Quepe & Bigode Platinado | Barba Branca | Épica | Quepe & Bigode Platinado | Quepe do Almirante | Quepe militar de copa facetada, aba rígida e insígnia frontal. | Migrado | Mantém a peça |
| Sobretudo da Justiça | Barba Branca | Épica | Sobretudo da Justiça | Sobretudo da Justiça | Casaca naval com lapelas dobradas, gola alta e dragonas franjadas. | Migrado | Mantém a peça |
| Calça Naval & Botas | Barba Branca | Rara | Calça Naval & Botas | Botas de Convés | Botas altas com cano prismático e fivelas de convés. | Migrado | Mantém a peça |
| Bisento Dourada Celestial | Barba Branca | Épica | Bisento Dourada Celestial | Bisento da Maré | Lâmina crescente com aleta dorsal e contrapeso em âncora. | Migrado | Mantém o bisento no mesmo pivô |
| Cabelo Rosa & Lentes Carmesim | Gojo | Épica | Cabelo Rosa & Lentes Carmesim | Máscara do Vazio Inverso | Máscara angular de meia-face com placas laterais. | Migrado | Oculta durante os Seis Olhos |
| Uniforme Branco Marfim | Gojo | Épica | Uniforme Branco Marfim | Uniforme Marfim Inverso | Casaco transpassado com gola diagonal e abas assimétricas. | Migrado | Mantém a peça |
| Calça Obsidiana & Aura Rubi | Gojo | Rara | Calça Obsidiana & Aura Rubi | Calça Obsidiana Articulada | Calça com joelheiras triangulares e faixas no quadril. | Migrado | Mantém a peça |
| Energia Solar Carmesim | Gojo | Épica | Energia Solar Carmesim | Braceletes da Coroa Solar | Anéis abertos com facetas solares suspensas nos punhos. | Migrado | Mantém a peça |
| Cabelo Anil & Visor Branco | Simon | Épica | Cabelo Anil & Visor Branco | Máscara Anti-Espiral | Máscara modular de queixo angular e viseira estreita. | Migrado | Mantém a peça |
| Jaqueta Abissal Violeta | Simon | Épica | Jaqueta Abissal Violeta | Jaqueta de Horizonte Nulo | Ombros prismáticos e cauda dividida em duas lâminas. | Migrado | Mantém a peça |
| Traje Sombrio Dimensional | Simon | Rara | Traje Sombrio Dimensional | Botas de Queda Dimensional | Caneleiras abertas em V e aletas traseiras. | Migrado | Mantém a peça |
| Broca do Vazio Roxo | Simon | Épica | Broca do Vazio Roxo | Broca da Singularidade | Broca vazada em três níveis, com costelas retorcidas. | Migrado | Mantém escala e rotação da broca desperta |
| Cabelo Neve & Marcas Ancestrais | Itadori | Épica | Cabelo Neve & Marcas Ancestrais | Adorno da Era Heian | Faixa frontal de pérolas facetadas e pingentes laterais. | Migrado | Oculta durante Sukuna e retorna na forma base |
| Kimono Sombrio Rasgado | Itadori | Épica | Kimono Sombrio Rasgado | Kimono Sombrio Rasgado | Lapelas cruzadas, mangas amplas e bainha de pontas irregulares. | Migrado | Oculta durante Sukuna e retorna na forma base |
| Tatuagens Arcanas & Hakama | Itadori | Rara | Tatuagens Arcanas & Hakama | Hakama de Exorcismo | Hakama aberto em painéis vincados presos a cada coxa. | Migrado | Oculta durante Sukuna e retorna na forma base |
| Kokusen Azul-Elétrico | Itadori | Épica | Kokusen Azul-Elétrico | Manoplas dos Selos | Manoplas com placas hexagonais e lâminas rombas nos nós dos dedos. | Migrado | Oculta durante Sukuna e retorna na forma base |
| Cabelo Prata & Visor Neon | Gojo | Lendária | Cabelo Prata & Visor Neon | Visor Cibernético 2099 | Visor monobloco de trapézio invertido com suportes nas têmporas. | Migrado | Oculta durante os Seis Olhos |
| Sobretudo Carbono Neon | Gojo | Lendária | Sobretudo Carbono Neon | Sobretudo Carbono 2099 | Sobretudo com placas sobrepostas no dorso e gola segmentada. | Migrado | Mantém a peça |
| Traje Grafite & Botas Ciano | Gojo | Épica | Traje Grafite & Botas Ciano | Botas de Propulsão 2099 | Canelas com dutos laterais e reforços chanfrados no peito do pé. | Migrado | Mantém a peça |
| Energia Verde-Ácido & Magenta | Gojo | Lendária | Energia Verde-Ácido & Magenta | Emissores Vetoriais 2099 | Emissores com três guias mecânicas orientadas sobre cada punho. | Migrado | Mantém a peça |
| Bandana Cinzas & Bigode Brasa | Barba Branca | Lendária | Bandana Cinzas & Bigode Brasa | Elmo do Titã Vulcânico | Elmo de placas inclinadas com cristas assimétricas. | Migrado | Mantém a peça |
| Capa Carvão & Ombreiras Magma | Barba Branca | Lendária | Capa Carvão & Ombreiras Magma | Capa das Cinzas | Ombreiras de basalto e capa formada por painéis serrilhados. | Migrado | Mantém a peça |
| Calça Basalto & Botas Lava | Barba Branca | Épica | Calça Basalto & Botas Lava | Caneleiras de Basalto | Blocos hexagonais quebrados encaixados nas canelas. | Migrado | Mantém a peça |
| Bisento de Obsidiana Fundida | Barba Branca | Lendária | Bisento de Obsidiana Fundida | Bisento de Obsidiana Fundida | Lâmina serrilhada de ponta dupla e empunhadura segmentada. | Migrado | Mantém o bisento no mesmo pivô |
| Cabelo Dourado & Óculos Chama | Simon | Lendária | Cabelo Dourado & Óculos Chama | Diadema do Imperador | Coroa frontal de três raios e duas lentes em formato de losango. | Migrado | Mantém a peça |
| Túnica Real Branca & Capa Rubi | Simon | Lendária | Túnica Real Branca & Capa Rubi | Túnica Real do Imperador | Peitoral radial, ombreiras curvadas e meia-capa. | Migrado | Mantém a peça |
| Calça Perolada & Botas Ouro | Simon | Épica | Calça Perolada & Botas Ouro | Botas da Guarda Solar | Botas altas com placas curvas e brasões em baixo relevo. | Migrado | Mantém a peça |
| Broca Solar Super Tengen | Simon | Lendária | Broca Solar Super Tengen | Broca Solar Super Tengen | Broca escalonada com quatro anéis e dentes de coroa. | Migrado | Mantém escala e rotação da broca desperta |
| Cabelo Castanho-Escuro & Faixa | Itadori | Rara | Cabelo Castanho-Escuro & Faixa | Faixa do Grau Especial | Faixa trançada com fivela angular e cauda curta unilateral. | Migrado | Oculta durante Sukuna e retorna na forma base |
| Uniforme Jujutsu Azul-Meia-Noite | Itadori | Épica | Uniforme Jujutsu Azul-Meia-Noite | Uniforme Jujutsu Graduado | Jaqueta de serviço com gola alta, pala e dois bolsos fechados. | Migrado | Oculta durante Sukuna e retorna na forma base |
| Calça Grafite & Tênis Gelo | Itadori | Rara | Calça Grafite & Tênis Gelo | Botas do Grau Especial | Calçado tático com biqueira facetada, tiras e salto elevado. | Migrado | Oculta durante Sukuna e retorna na forma base |
| Kokusen Esmeralda | Itadori | Lendária | Kokusen Esmeralda | Manoplas Esmeralda | Manoplas espessas com aletas dorsais e placas de punho articuladas. | Migrado | Oculta durante Sukuna e retorna na forma base |

### Integração cosmética do Awakening

A aparência desperta usa o estado de Awakening do rig. Cada peça tem uma regra de preservação, aprimoramento, transformação ou reaproveitamento. A forma desperta acompanha o desbloqueio da peça. As paletas reutilizam as cores base e podem definir canais adicionais para detalhes, armas e montaria. Os Seis Olhos, as marcas de Sukuna e os sinais das fases das Steel Balls mantêm os materiais de identificação.

O Armário oferece **Forma base**, **Awakening** e **Animar transformação**, inclusive durante a inspeção de peças bloqueadas. A revelação das caixas permite abrir a prévia diretamente em cada forma. No fim do Awakening ou na derrota, o rig restaura a visibilidade, a escala e as cores base. O reset de posições no Treino mantém a forma correspondente ao temporizador existente. O convidado online resolve as adaptações a partir do estado replicado e dos IDs do loadout.

O catálogo modular tem **63 peças revisadas**, sendo 24 preservadas, 26 aprimoradas, 6 transformadas e 7 reaproveitadas. As novas malhas da tabela são montadas apenas para as peças equipadas. O ciclo do rig verifica duas ativações e reversões, além de troca de loadout durante a forma desperta.

| Lutador | Modelo ou peça | Raridade | Preservados | Aprimorados | Transformados | Reposicionados | Ocultos na forma desperta | Geometria adicional | Paleta | Validação |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Gojo | Padrão | Base | Corpo e cabelo | — | — | Venda na gola | Venda sobre os olhos | 4 malhas | Venda, gola e roupa | Ciclo do rig |
| Gojo | Gojo 3D | Skin completa | Malha e rig GLB | — | — | Venda na gola | Venda sobre os olhos | 4 malhas auxiliares da mesma receita do padrão | Máscara e materiais do GLB | Prévia no Chrome |
| Barba Branca | Padrão | Base | Traje e bisento | Efeitos sísmicos canônicos | — | — | — | — | Canais compatíveis | Regressão de combate |
| Barba Branca | Magalhães | Skin completa | Cabelo, óculos, camiseta, bermuda e barra | Fendas nos ombros e colares nos discos | — | — | — | Adaptações das peças do conjunto | Base e canais da adaptação | Ciclo do rig |
| Simon | Padrão | Base | Óculos, jaqueta e broca | Broca escala e gira no pivô original | — | — | — | — | Canais compatíveis | Regressão de combate |
| Itadori | Padrão | Base | Rosto e base do rig | — | Cabelo, quimono e sandálias de Sukuna | — | Peças da forma base | Geometria canônica existente | Canais compatíveis, marcas protegidas | Regressão de combate |
| Gyro | Padrão | Base | Traje, Steel Balls e Valkyrie | Rotação Áurea e Ball Breaker canônicos | — | — | — | — | Canais compatíveis, sinalização das fases protegida | Regressão de combate |
| Gojo | Cabelo ao Vento | Incomum | Cabelo | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Gojo | Franja Descontraída | Comum | Cabelo | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Gojo | Faixa do Feiticeiro | Comum | Tema e canais de cor | — | — | Vira uma faixa de gola com as cores do acessório facial. | Acessório na posição base | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Gojo | Óculos do Professor | Rara | Tema e canais de cor | — | — | As peças do visor passam às têmporas e deixam os olhos livres. | Acessório na posição base | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Gojo | Casaco de Viajante | Rara | Tronco | A gola e as lapelas recebem fechos facetados. | — | — | — | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Gojo | Jaqueta Vetorial | Épica | Tronco | Os ombros recebem condutos segmentados. | — | — | — | 6 malhas | Base e canais da adaptação | Ciclo do rig |
| Gojo | Caneleiras Vetoriais | Incomum | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Gojo | Braceletes de Trânsito | Incomum | Equipamento | Selos facetados se abrem sobre os punhos. | — | — | — | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Gojo | Órbita Celestial | Lendária | Órbita original | O arco ornamental de estrelas é exibido durante o despertar. | — | — | — | — | Aura decorativa | Ciclo do rig |
| Barba Branca | Diadema do Capitão | Rara | Acessório facial | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Barba Branca | Dragonas Imperiais | Épica | Tronco | Fraturas iluminadas acompanham as dragonas imperiais. | — | — | — | 6 malhas | Base e canais da adaptação | Ciclo do rig |
| Barba Branca | Botas de Comando | Incomum | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Barba Branca | Bisento do Eclipse | Lendária | Equipamento | Dentes de cristal sísmico acompanham a lâmina bifurcada. | — | — | — | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Itadori | Faixa de Treino | Comum | Tema e canais de cor | — | — | A faixa ou o adorno desce para o braço, deixando livres as marcas faciais. | Acessório na posição base | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Itadori | Colete de Campo | Rara | Tronco | O colete de campo recebe bordas rompidas e selos abaixo da gola. | — | — | — | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Itadori | Joelheiras de Impacto | Incomum | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Itadori | Manoplas de Choque | Épica | Núcleo e encaixe | — | A armadura dos punhos se abre em placas de osso em torno das garras. | — | — | 8 malhas | Base e canais da adaptação | Ciclo do rig |
| Simon | Óculos de Oficina | Comum | Acessório facial | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Simon | Arnês de Piloto | Rara | Tronco | O arnês recebe módulos gêmeos junto aos ombros. | — | — | — | 6 malhas | Base e canais da adaptação | Ciclo do rig |
| Simon | Botas de Escavação | Incomum | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Simon | Broca Triangular | Épica | Núcleo e encaixe | — | A broca triangular abre três aletas em hélice. | — | — | 5 malhas | Base e canais da adaptação | Ciclo do rig |
| Gyro | Chapéu do Viajante | Rara | Acessório facial | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Gyro | Sobretudo de Viajante | Épica | Tronco | Broches facetados e ornamentos espirais surgem junto às lapelas. | — | — | — | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Gyro | Coldres de Trilha | Incomum | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Gyro | Bracelete de Rotação | Comum | Equipamento | O disco no antebraço livre se abre em dois arcos de rotação. | — | — | — | 2 malhas | Base e canais da adaptação | Ciclo do rig |
| Gyro | Steel Ball Armilar | Lendária | Equipamento | A Steel Ball Armilar ganha meridianos abertos e vértices em rotação. | — | — | — | 2 malhas | Base e canais da adaptação | Ciclo do rig |
| Gyro | Sela do Desfiladeiro | Rara | Montaria | Arcos dourados passam pelas bolsas sem mudar a montaria. | — | — | — | 2 malhas | Base e canais da adaptação | Ciclo do rig |
| Barba Branca | Cabelo & Óculos do Magalhães | Lendária | Acessório facial | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Barba Branca | Camiseta Oversized Cinza | Lendária | Tronco | A camiseta ganha marcas de tensão sobre os ombros. | — | — | — | 6 malhas | Base e canais da adaptação | Ciclo do rig |
| Barba Branca | Barra Olímpica de Supino | Lendária | Equipamento | Dois colares sísmicos energizam os discos da barra de supino. | — | — | — | 2 malhas | Base e canais da adaptação | Ciclo do rig |
| Barba Branca | Bermuda de Academia | Lendária | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Barba Branca | Quepe do Almirante | Épica | Acessório facial | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Barba Branca | Sobretudo da Justiça | Épica | Tronco | Fendas em zigue-zague cortam o sobretudo naval. | — | — | — | 6 malhas | Base e canais da adaptação | Ciclo do rig |
| Barba Branca | Botas de Convés | Rara | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Barba Branca | Bisento da Maré | Épica | Equipamento | Duas costelas de maré seguem a curva da lâmina e a âncora. | — | — | — | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Gojo | Máscara do Vazio Inverso | Épica | Tema e canais de cor | — | — | Vira uma faixa de gola com as cores do acessório facial. | Acessório na posição base | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Gojo | Uniforme Marfim Inverso | Épica | Tronco | Placas suspensas seguem as lapelas do uniforme. | — | — | — | 6 malhas | Base e canais da adaptação | Ciclo do rig |
| Gojo | Calça Obsidiana Articulada | Rara | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Gojo | Braceletes da Coroa Solar | Épica | Equipamento | Selos facetados se abrem sobre os punhos. | — | — | — | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Simon | Máscara Anti-Espiral | Épica | Acessório facial | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Simon | Jaqueta de Horizonte Nulo | Épica | Tronco | As placas de ombro ganham cristas triangulares. | — | — | — | 6 malhas | Base e canais da adaptação | Ciclo do rig |
| Simon | Botas de Queda Dimensional | Rara | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Simon | Broca da Singularidade | Épica | Núcleo e encaixe | — | O núcleo vazado cresce e recebe aletas de ruptura alternadas. | — | — | 5 malhas | Base e canais da adaptação | Ciclo do rig |
| Itadori | Adorno da Era Heian | Épica | Tema e canais de cor | — | — | A faixa ou o adorno desce para o braço, deixando livres as marcas faciais. | Acessório na posição base | 6 malhas | Base e canais da adaptação | Ciclo do rig |
| Itadori | Kimono Sombrio Rasgado | Épica | Tronco | O quimono conserva as lapelas. As pontas e o cordão de cintura se abrem. | — | — | — | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Itadori | Hakama de Exorcismo | Rara | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Itadori | Manoplas dos Selos | Épica | Núcleo e encaixe | — | As placas dos selos se afastam, expondo garras e marcas. | — | — | 8 malhas | Base e canais da adaptação | Ciclo do rig |
| Gojo | Visor Cibernético 2099 | Lendária | Tema e canais de cor | — | — | As peças do visor passam às têmporas e deixam os olhos livres. | Acessório na posição base | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Gojo | Sobretudo Carbono 2099 | Lendária | Tronco | Os ombros recebem condutos segmentados. | — | — | — | 6 malhas | Base e canais da adaptação | Ciclo do rig |
| Gojo | Botas de Propulsão 2099 | Épica | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Gojo | Emissores Vetoriais 2099 | Lendária | Equipamento | Selos facetados se abrem sobre os punhos. | — | — | — | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Barba Branca | Elmo do Titã Vulcânico | Lendária | Acessório facial | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Barba Branca | Capa das Cinzas | Lendária | Tronco | Lascas de basalto emolduram as ombreiras de magma. | — | — | — | 6 malhas | Base e canais da adaptação | Ciclo do rig |
| Barba Branca | Caneleiras de Basalto | Épica | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Barba Branca | Bisento de Obsidiana Fundida | Lendária | Equipamento | A borda serrilhada ganha cristais irregulares de basalto. | — | — | — | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Simon | Diadema do Imperador | Lendária | Acessório facial | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Simon | Túnica Real do Imperador | Lendária | Tronco | Uma coroa de placas radiais abre acima das ombreiras. | — | — | — | 6 malhas | Base e canais da adaptação | Ciclo do rig |
| Simon | Botas da Guarda Solar | Épica | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Simon | Broca Solar Super Tengen | Lendária | Núcleo e encaixe | — | O núcleo recua dentro de anéis escalonados e dentes de coroa. | — | — | 9 malhas | Base e canais da adaptação | Ciclo do rig |
| Itadori | Faixa do Grau Especial | Rara | Tema e canais de cor | — | — | A faixa ou o adorno desce para o braço, deixando livres as marcas faciais. | Acessório na posição base | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Itadori | Uniforme Jujutsu Graduado | Épica | Tronco | A jaqueta mantém gola e bolsos sob placas cerimoniais fendidas. | — | — | — | 4 malhas | Base e canais da adaptação | Ciclo do rig |
| Itadori | Botas do Grau Especial | Rara | Parte inferior | — | — | — | — | — | Canais compatíveis | Ciclo do rig |
| Itadori | Manoplas Esmeralda | Lendária | Núcleo e encaixe | — | As manoplas se abrem em aletas fendidas junto às garras. | — | — | 8 malhas | Base e canais da adaptação | Ciclo do rig |

### Expansão cosmética de Gyro e Itadori

A auditoria encontrou seis peças para Gyro e doze para Itadori antes da expansão, sem contar paletas. O Armário oferecia armilar, sela e peças avulsas para Gyro, e os conjuntos Era Heian e Grau Especial para Itadori. A expansão reaproveita os pivôs existentes, a prévia de Awakening, os materiais coloridos por canal e as mesas de sorteio.

| Lutador | Peças antes | Peças adicionadas | Peças depois | Trajes temáticos novos |
| --- | ---: | ---: | ---: | ---: |
| Gyro | 6 | 60 | 66 | 11 |
| Itadori | 12 | 56 | 68 | 14 |

#### Modelos e conjuntos

Cada linha reúne três peças colecionáveis combináveis no Armário. O traje pode ser inspecionado bloqueado. Após coletar as três peças, equipar o conjunto salva as três seleções juntas e conserva a paleta, o equipamento das mãos, a Steel Ball e a montaria já escolhidos. Os filtros de coleção cruzam os dois lutadores.

| Lutador | Modelo | Raridade | Coleção | Geometria e forma desperta |
| --- | --- | --- | --- | --- |
| Gyro | Carrasco de Nápoles | Épica | Tradição | Túnica cerimonial de gola alta e ombreiras circulares. No despertar, o capuz abre em duas placas. O conjunto inclui Capuz do Carrasco / Túnica do Carrasco / Botas do Carrasco. |
| Gyro | Expedição Invernal | Rara | Fronteira | Casaco de volume amplo, forro de pelagem facetada e botas com cano pesado. O conjunto inclui Chapéu de Inverno / Parka da Expedição / Botas da Expedição. |
| Gyro | Caçador de Recompensas | Rara | Fronteira | Sobretudo de couro, chapéu de aba quebrada e chaps. O lenço desce no despertar. O conjunto inclui Chapéu e Lenço do Caçador / Sobretudo de Rastreador / Chaps e Esporas. |
| Gyro | Cavaleiro de Nápoles | Épica | Real | Placas renascentistas com capa real curta e coldres articulados. O conjunto inclui Elmo Renascentista / Couraça de Nápoles / Grevas e Coldres Reais. |
| Gyro | Mestre da Rotação Infinita | Lendária | Rotação Áurea | Capa radial e medalhões. No despertar, uma coroa de espirais se destaca das costas. O conjunto inclui Chapéu dos Meridianos / Manto da Rotação Infinita / Coldres dos Meridianos. |
| Gyro | Cirurgião Zeppeli | Incomum | Fronteira | Avental de instrumentos e touca. A máscara se dobra sobre a gola durante a Rotação Áurea. O conjunto inclui Touca e Máscara Médica / Avental Cirúrgico / Calça do Cirurgião. |
| Gyro | Viajante do Deserto | Comum | Fronteira | Poncho largo, aba circular e bolsas de tecido sobre botas de viagem. O conjunto inclui Chapéu das Dunas / Poncho das Dunas / Calça e Botas das Dunas. |
| Gyro | Última Corrida | Rara | Marcas de Batalha | Jaqueta de corrida compacta, caneleiras finas e placas gastas nos ombros. O conjunto inclui Chapéu da Última Corrida / Jaqueta da Última Corrida / Perneiras da Última Corrida. |
| Gyro | Bizarre Fashion | Rara | Urbano | Chapéu de três pontas, casaco diagonal e calças acampanadas. O conjunto inclui Tricórnio Bizarre / Casaco Bizarre / Calça Bizarre. |
| Gyro | Cyber Rider | Épica | Cyber | Casaco mecânico e visor estreito. Os módulos se abrem com a Rotação. O conjunto inclui Visor Cyber Rider / Casaco Cyber Rider / Botas Cyber Rider. |
| Gyro | Cavaleiro Fantasma | Lendária | Abissal | Casaco com bainhas rompidas e máscara mineral. No despertar, lascas acompanham o movimento da capa. O conjunto inclui Máscara do Cavaleiro Fantasma / Sobretudo do Cavaleiro Fantasma / Perneiras do Cavaleiro Fantasma. |
| Itadori | Culling Game | Rara | Marcas de Batalha | Jaqueta esportiva com zíper e jogger. Sukuna abre o fecho sobre a mesma silhueta. O conjunto inclui Curativos do Culling Game / Jaqueta do Culling Game / Jogger do Culling Game. |
| Itadori | Sobrevivente de Shibuya | Épica | Marcas de Batalha | Uniforme com bainha recortada e gola deslocada. As rupturas se abrem na forma Sukuna. O conjunto inclui Cicatrizes de Shibuya / Uniforme de Shibuya / Calça de Shibuya. |
| Itadori | Campeão do Ringue | Rara | Sugisawa | Torso exposto, shorts de luta e tornozeleiras. A transformação evidencia as marcas do tórax. O conjunto inclui Protetor do Campeão / Arnês do Campeão / Shorts do Ringue. |
| Itadori | Herdeiro da Era Heian | Lendária | Real | Hakama plissado, mangas largas e gola cerimonial. Sukuna abre painéis laterais e revela a faixa interior. O conjunto inclui Diadema do Herdeiro / Vestes do Herdeiro / Hakama do Herdeiro. |
| Itadori | Maldição Aprisionada | Lendária | Abissal | Selos e amarras fecham o peito. No despertar, os fechos se rompem e fragmentos se abrem nas costas. O conjunto inclui Mordaça de Contenção / Vestimenta de Contenção / Amarras do Receptáculo. |
| Itadori | Estudante de Sugisawa | Comum | Sugisawa | Moletom casual, jeans e tênis. O volume do capuz cai atrás da gola na transformação. O conjunto inclui Faixa Casual de Sugisawa / Moletom de Sugisawa / Jeans de Sugisawa. |
| Itadori | Atleta de Sugisawa | Comum | Sugisawa | Camiseta esportiva, shorts de pista e munhequeiras. O conjunto inclui Faixa do Atleta / Camiseta do Atleta / Shorts de Pista. |
| Itadori | Lost in Paradise | Incomum | Urbano | Bomber urbana e tênis largos. A gola se abre no despertar. O conjunto inclui Óculos Urbanos / Bomber Lost in Paradise / Calça Lost in Paradise. |
| Itadori | Festival Japonês | Rara | Tradição | Yukata amarrado e sandálias. A faixa abre uma camada cerimonial no despertar. O conjunto inclui Faixa do Festival / Yukata do Festival / Sandálias do Festival. |
| Itadori | Street Fighter | Rara | Urbano | Jaqueta oversized, cargo e correntes curtas. O lado da jaqueta se abre ao despertar. O conjunto inclui Óculos de Rua / Jaqueta de Rua / Cargo de Rua. |
| Itadori | Delinquente | Rara | Urbano | Casaco escolar de gola em pé e caudas retas. A frente se abre em painéis no despertar. O conjunto inclui Penteado Delinquente / Sobretudo Escolar / Calça e Botas Escolares. |
| Itadori | Feiticeiro de Elite | Épica | Marcas de Batalha | Colete tático de placas e bolsas. A camada externa abre pequenos selos no despertar. O conjunto inclui Comunicador de Elite / Colete de Elite / Calça Tática de Elite. |
| Itadori | Cyber Vessel | Épica | Cyber | Jaqueta tecnológica com peito segmentado. O visor se retrai e as placas revelam circuitos corrompidos. O conjunto inclui Visor Cyber Vessel / Jaqueta Cyber Vessel / Botas Cyber Vessel. |
| Itadori | Receptáculo Oni | Épica | Tradição | Máscara facetada e cordas cerimoniais. A máscara se divide junto aos ombros e libera as marcas. O conjunto inclui Máscara do Receptáculo Oni / Peitoral do Receptáculo Oni / Calça do Receptáculo Oni. |

#### Equipamentos exclusivos e acessórios

O slot Steel Balls oferece oito geometrias, incluindo a Armilar legada com seu ID e raridade. Os loadouts antigos que usavam a Armilar no slot Equipamento passam a equipá-la no slot Steel Balls. A geometria usa a escala visual original no projétil, segue o estoque nos coldres e recebe uma camada adicional na Rotação Áurea. Os anéis que identificam as fases mantêm suas cores e escalas.

Valkyrie e manoplas continuam com slots independentes. O Armário aproxima o enquadramento do rosto ou das mãos de Itadori quando o zoom está ativo nesses slots.

| Lutador | Equipamento | Raridade | Categoria | Diferença geométrica |
| --- | --- | --- | --- | --- |
| Gyro | Steel Ball Reforçada | Comum | Steel Ball | Esfera de gomos espessos com aro central. |
| Gyro | Steel Ball Segmentada | Incomum | Steel Ball | Quatro cascas abertas deixam o núcleo à vista. |
| Gyro | Steel Ball Industrial | Rara | Steel Ball | Aros dentados cruzam o núcleo em dois eixos. |
| Gyro | Steel Ball Poliédrica | Rara | Steel Ball | Sólido de faces inclinadas com vértices rebaixados. |
| Gyro | Steel Ball Imperial | Épica | Steel Ball | Pétalas metálicas cercam um núcleo de latão. |
| Gyro | Steel Ball Cyber | Épica | Steel Ball | Painéis blindados contornam um núcleo com guias salientes. |
| Gyro | Núcleo da Rotação Infinita | Lendária | Steel Ball | Arcos com raios proporcionais se abrem no despertar. |
| Gyro | Montaria de Viajante | Comum | Montaria | Alforjes macios e manta de expedição. |
| Gyro | Montaria de Corrida | Incomum | Montaria | Sela baixa com carenagem estreita e protetor leve. |
| Gyro | Montaria de Caçador | Rara | Montaria | Bolsas reforçadas, tiras largas e rolo de viagem. |
| Gyro | Montaria Real | Épica | Montaria | Armadura de peito e fronte com manta cerimonial. |
| Gyro | Montaria Cyber | Épica | Montaria | Painéis mecânicos e estribos facetados. |
| Gyro | Montaria Espectral | Lendária | Montaria | Manta serrilhada e proteção frontal com fragmentos no despertar. |
| Gyro | Valkyrie Áurea | Lendária | Montaria | Proteções concêntricas em matriz radial e sela ornamentada. |
| Itadori | Bandagens de Treino | Comum | Manoplas | Faixas espessas sobrepostas com pontas nos punhos. |
| Itadori | Luvas MMA | Incomum | Manoplas | Dorço acolchoado e dedos expostos. |
| Itadori | Punhos Reforçados | Rara | Manoplas | Placas chanfradas com articulações visíveis. |
| Itadori | Punhos do Exorcista | Rara | Manoplas | Braceletes e fechos ornados sobre faixas. |
| Itadori | Selos Amaldiçoados | Épica | Manoplas | Talismãs rígidos que se abrem nas laterais no despertar. |
| Itadori | Cyber Fists | Épica | Manoplas | Manoplas articuladas com guias segmentadas. |
| Itadori | Punhos da Calamidade | Lendária | Manoplas | Placas dentadas que se afastam das garras de Sukuna. |
| Itadori | Correntes do Receptáculo | Lendária | Manoplas | Elos presos por um selo. O fecho se rompe durante o despertar. |
| Gyro | Cabelo Solto | Comum | Cabelo | Mechas soltas sobre a nuca em duas camadas. |
| Gyro | Rabo de Cavalo Zeppeli | Incomum | Cabelo | Mechas unidas numa cauda central. |
| Gyro | Tranças Zeppeli | Rara | Cabelo | Duas tranças volumosas regularizam a silhueta. |
| Gyro | Cabelo Recuado | Comum | Cabelo | Mechas penteadas em diagonal para trás. |
| Gyro | Meio-Preso Zeppeli | Incomum | Cabelo | O volume lateral termina em uma tira na nuca. |
| Gyro | Chapéu de Xerife | Incomum | Cabeça | Copa alta com estrela em relevo. |
| Gyro | Chapéu de Aba Longa | Comum | Cabeça | Abas laterais inclinadas para baixo e faixa fina. |
| Gyro | Chapéu Rasgado | Rara | Cabeça | Aba assimétrica recortada e bainha aparente. |
| Gyro | Cartola Extravagante | Rara | Cabeça | Copa larga e alta com aro deslocado. |
| Gyro | Chapéu de Cowboy | Comum | Cabeça | Aba arqueada com copa chanfrada. |
| Gyro | Óculos com Fendas | Incomum | Cabeça | Placas estreitas que deixam uma abertura horizontal. |
| Gyro | Óculos de Piloto | Rara | Cabeça | Lentes assimétricas em aro facetado. |
| Gyro | Monóculo Zeppeli | Rara | Cabeça | Lente única sobre uma armação em arco. |
| Itadori | Cabelo Relaxado | Comum | Cabelo | Mechas baixas e franja caída. |
| Itadori | Cabelo Espetado | Incomum | Cabelo | Pontas angulares abertas no alto da cabeça. |
| Itadori | Cabelo Penteado para Trás | Rara | Cabelo | Mechas alinhadas com perfil contínuo. |
| Itadori | Laterais Raspadas | Incomum | Cabelo | Volume estreito na coroa e laterais baixas. |
| Itadori | Cabelo Desgrenhado | Rara | Cabelo | Pontas irregulares e franja assimétrica. |
| Itadori | Cicatriz Alternativa | Incomum | Cabeça | Dois recortes estreitos no rosto. |

#### Implementação e alcance da validação

`expansionCatalog.ts` define os temas e recompensas. `expansionMeshes.ts` gera as superfícies e liga as peças aos rigs. `expansionAwakening.ts` descreve máscaras, selos rompidos, reforços e fragmentos cosméticos. `gyro/steelBallVisual.ts` compartilha o desenho entre a mão, os coldres e os projéteis. O Armário e as caixas usam o catálogo comum de progressão.

Os pontos de integração estão em `src/types.ts`, `src/fighters/paletteChannels.ts`, `src/fighters/skins.ts`, `src/fighters/models.ts`, `src/fighters/gearMeshes.ts`, `src/fighters/multiverseMeshes.ts`, `src/fighters/gyro/model.ts`, `src/fighters/gyro/steelBalls.ts`, `src/fighter.ts`, `src/game.ts`, `src/main.ts`, `src/progression.ts` e `src/ui/multiverseRewards.ts`. As peças usam os encaixes animados e materiais por instância dos rigs existentes. Os canais de paleta compatíveis continuam disponíveis nas duas formas. A prévia e a partida compartilham a pose montada das pernas do Gyro.

As regressões em `tests/multiverse.test.mjs` e `tests/multiverse.browser.mjs` verificam a montagem e a remoção de cada peça, a volta à forma base, silhuetas de tronco distintas, raio visual e cores de fase das oito Steel Balls, e o bloqueio de equipar um conjunto incompleto. `npm test` passou com 159 testes. `npm run build` completou a checagem de tipos e a compilação Vite. `npm run test:browser` passou com inspeção de recompensas bloqueadas, prévias das duas formas, recuperação de abertura de caixa e ciclo de Awakening e restauração no Treino para os cinco lutadores. Calçados, coldres e bolsos fazem parte das peças vestíveis. A revisão visual de cada combinação durante todas as animações e o teste em uma sala P2P ao vivo seguem como etapas de polimento.

### Expansão do roster e cosméticos de poderes

#### Auditoria do catálogo anterior

Os números contam peças com geometria ligada ao rig, incluindo os substitutos reais que a migração anterior gerou. Paletas e skins completas aparecem em colunas próprias. As skins completas incluem a aparência base. C/I/R/E/L correspondem às raridades Comum, Incomum, Raro, Épico e Lendário. Cada lutador tem acesso às mesmas 20 paletas universais, além das paletas específicas na tabela.

| Lutador | Modelos completos | Peças por categoria | C/I/R/E/L | Paletas específicas | Conjuntos na aba Modelos | Peças nas caixas |
| --- | ---: | --- | --- | ---: | ---: | ---: |
| Gojo | 2 | 17: cabelo 2, cabeça 4, tronco 4, parte inferior 3, equipamento 3, aura 1 | 2/3/3/5/4 | 8 | 0 | 17 |
| Barba Branca | 2 | 16: cabeça 4, tronco 4, parte inferior 4, bisento/equipamento 4 | 0/1/2/5/8 | 9 | 0 | 13 |
| Simon | 1 | 12: cabeça 3, tronco 3, parte inferior 3, broca 3 | 1/1/2/5/3 | 8 | 0 | 12 |
| Itadori | 1 | 68: cabelo 5, cabeça 18, tronco 17, parte inferior 17, manoplas 11 | 9/8/23/19/9 | 8 | 14 | 68 |
| Gyro | 1 | 66: cabelo 5, cabeça 20, tronco 12, parte inferior 12, equipamento 1, Steel Balls 8, montaria 8 | 10/10/22/14/10 | 0 | 11 | 66 |

As paletas universais somavam 6/6/4/2/2 por raridade. As específicas somavam 0/0/1/4/3 para Gojo e Simon, 0/0/1/4/4 para Barba Branca, 0/0/3/4/1 para Itadori e zero para Gyro. Três peças do conjunto promocional Magalhães ficavam fora das caixas. Gojo 3D vinha da Torre VALORANT. Ambos permanecem disponíveis pelas respectivas origens.

| Lutador | Variedade geométrica, conjuntos e poderes anteriores | Regras de Awakening por peça |
| --- | --- | --- |
| Gojo | Gojo 3D e modelos procedurais. Ronin, Urbano, Cyber, Celestial, Rei das Maldições (Inverso) e Vazio Cibernético 2099. A Órbita Celestial afetava a aura. Azul, Vermelho, Roxo e Domínio usavam o VFX fixo. | 5 preservações, 4 reposicionamentos, 8 aprimoramentos |
| Barba Branca | Magalhães, peças Imperial e Abissal, conjuntos Almirante da Marinha e Titã Vulcânico. Bisentos distintas, ombreiras e equipamentos. A Gura usava o mesmo efeito nas roupas e armas. | 8 preservações, 8 aprimoramentos |
| Simon | Arcade, Cyber, Anti-Espiral e Imperador Dourado. As brocas físicas tinham lâminas diferentes. As brocas energéticas, o shader de perfuração e os impactos eram fixos. | 6 preservações, 3 aprimoramentos, 3 transformações |
| Itadori | 14 trajes montáveis, além de Era Heian e Feiticeiro Grau Especial como coleções de peças. Várias silhuetas e manoplas. O VFX do Punho Divergente, de Sukuna e do Black Flash era fixo. | 25 preservações, 14 aprimoramentos, 22 transformações, 7 reposicionamentos |
| Gyro | 11 trajes montáveis, coleções Fronteira, Real, Cyber, Rotação Áurea, Abissal, Ronin e Celestial. Steel Balls e Valkyrie já eram personalizáveis. Anéis de fase, Rotação e manifestação do Ball Breaker eram fixos. | 24 preservações, 23 aprimoramentos, 13 transformações, 6 reposicionamentos |

Todas as peças auditadas usam o Armário. O catálogo somava temas montáveis e coleções avulsas, por isso nem todo conjunto aparecia como opção de equipar de uma vez.

#### Conteúdo entregue

| Lutador | Geometrias antes → depois | C/I/R/E/L após a expansão | Trajes novos | Perfis de poder novos |
| --- | ---: | --- | ---: | ---: |
| Gojo | 17 → 35 | 6/6/7/8/8 | 5 | 5 |
| Barba Branca | 16 → 34 | 3/4/6/9/12 | 5 | 6 |
| Simon | 12 → 30 | 4/5/6/8/7 | 5 | 4 |
| Itadori | 68 → 68 | 9/8/23/19/9 | 0 | 5 |
| Gyro | 66 → 66 | 10/10/22/14/10 | 0 | 3 |

Cada um dos três catálogos menores ganhou 18 peças. São cinco trajes com três peças por traje, mais três equipamentos independentes. Os 54 itens geométricos e os 23 perfis entram nas tabelas de caixa. As cinco aparências clássicas permanecem disponíveis por padrão. As raridades e os pesos de sorteio anteriores permanecem.

| Lutador | Trajes do Comum ao Lendário | Equipamentos independentes |
| --- | --- | --- |
| Gojo | Professor de Campo, Peregrino do Ilimitado, Vigia da Nevasca, Guardião Prismático, Regente Astral | Faixas de Contenção (Comum), Braçadeiras Prismáticas (Raro), Selos do Regente (Lendário) |
| Barba Branca | Capitão de Convés, Vigia do Mar do Norte, Corsário da Fronteira, Imperador da Maré, Soberano do Abismo | Bisento de Duas Marés (Raro), Lâmina do Imperador (Épico), Âncora do Abismo (Lendário) |
| Simon | Mineiro de Giha, Mecânico de Hangar, Ás da Brigada, Engenheiro Espiral, Comandante Celeste | Broca de Pistões (Incomum), Broca de Fragmentação (Raro), Broca da Hélice Celeste (Lendário) |

Os trajes alternam cortes curtos ou longos, casacos com forro, placas articuladas, ponchos e mantos com camadas radiais. Viseiras e acessórios faciais recuam quando necessário. Os perfis de Awakening acrescentam ornamentos nas mesmas peças e aproveitam os encaixes e animações dos rigs. Os canais de paleta das armas e roupas permanecem disponíveis na forma desperta.

| Perfil | Raro | Épico | Lendário | Pontos de integração |
| --- | --- | --- | --- | --- |
| Ilimitado | Prismático | Astral, Cristalino, Cibernético | Horizonte de Eventos | Núcleos de Azul, Vermelho e Roxo, distorção do teleporte, Domínio, Seis Olhos e efeitos de Awakening. As cores que identificam as habilidades são mantidas. |
| Gura Gura | Cristalina, Glacial | Infernal, Tempestuosa, Abissal | Ruptura do Mundo | Impactos e fissuras de combos, bolhas sísmicas, onda de impacto, rochas, pilares, efeitos adicionais de tsunami e energia nos punhos e na bisento em Awakening. |
| Energia Amaldiçoada | Punhos Espirituais, Energia Tempestuosa | Energia Infernal, Energia Corrompida | Selos da Calamidade | Eco do Punho Divergente, energia das mãos em Awakening, projéteis, cortes e Santuário. Black Flash preserva seu efeito exclusivo. |
| Energia Espiral | Industrial | Celeste, Cibernética | Infinita | Brocas energéticas, trilha, impacto, brocas de chão, Giga Drill e energia acoplada ao antebraço em Awakening. |
| Rotação | de Aço | Espectral | Proporção Celeste | Steel Balls em arena, trilha visual da Rotação, manifestação de Ball Breaker e Awakening. Anéis de fase, estoque e geometria de equipamento são independentes. |

`powerCatalog.ts` descreve os perfis e seus efeitos compatíveis. `powerVisual.ts` constrói núcleos, anéis, fragmentos e fissuras em escala decorativa. `vfx.ts` aplica o perfil na emissão e reutiliza a limpeza de VFX já existente. `models.ts` aplica os componentes persistentes e resolve `power.decorative` a partir da paleta. `net.ts` e `game.ts` transportam os metadados visuais e restauram o efeito clássico quando faltam dados. A aba Poderes reutiliza a inspeção, raridade, estado de coleção, presets e lootboxes existentes. O botão Reproduzir efeito usa a seleção e a forma em prévia.

Os efeitos clássicos continuam servindo de referência de alcance e estado. Domínios, maremotos, cortes e cinemáticas longas usam camadas visualmente localizadas, e o Black Flash fica fora da sobreposição. Os cosméticos de perfil abrangem cores e geometria, com uma primeira integração de VFX avançado de fissuras, emissão e rastros. Uma revisão exaustiva de clipping em todas as combinações e uma sessão P2P ao vivo ainda ficam pendentes.

#### Validação

`npm test` passou com 164 testes. Os casos novos cobrem restauração do perfil clássico, compatibilidade com skins completas, loot, limpeza de materiais e geometrias, invariantes de raio, cor e trajetória, reutilização de projéteis recebidos e restauração de Awakening. `npm run test:browser` verificou os filtros, a inspeção de um poder bloqueado, o conjunto de Barba Branca equipado junto à bisento e à Ruptura do Mundo, a Esfera Sísmica em partida e o ciclo de Awakening dos cinco lutadores no Treino. As capturas de Gojo, Barba Branca e Simon foram revisadas. `npm run build` passou com os avisos existentes sobre retratos e tamanho do bundle. `git diff --check` passou.

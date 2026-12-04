# Gojo · Stylized Blocky V3

Stylized Blocky V3 (C) é a direção aprovada e o padrão procedural do Gojo na seleção, no Armário e em partida. A e B ficam disponíveis como referências no comparador. Gojo 3D continua disponível como modelo alternativo.

## Comparador

O endereço `?study=gojo-all` abre nove versões com câmera, cenário, pose e Awakening sincronizados. O quadro **Gojo 3D (GLB)** carrega o modelo importado real e indica indisponibilidade se o arquivo falhar.

**Battlegrounds Blocky** é o estudo de volumes mais simples. Usa braços e pernas retangulares, mãos e calçados em bloco, gola quadrada, venda preta e poucas mechas brancas. Seus pivôs seguem o rig do V3. A versão está disponível no comparador.

Com `npm run dev` em execução, acrescente `?study=gojo-v3` ao endereço do jogo. Os três quadros usam o mesmo renderizador, câmera, escala, pose e cenário. Alterne entre estúdio e arena, gire o modelo, inspecione a cabeça ou percorra as poses de cada M1, dos três finalizadores e das quatro habilidades. A reprodução do estudo percorre a fase normalizada em sincronia. O botão de Awakening alterna a forma e o controle de aura permite inspecionar os Seis Olhos com o rosto desobstruído.

Para jogar com C, abra a página inicial e escolha o Gojo com o modelo padrão. O comparador usa amostras de cosméticos em memória.

- [Forma base](gojo-v3-comparacao.png)
- [Seis Olhos](gojo-v3-six-eyes.png)
- [Finalizador de lançamento na arena](gojo-v3-finalizador-arena.png)
- [Cyber com paleta Imperial e Ilimitado Prismático](gojo-v3-equipamentos.png)

## Auditoria

Seleção, Armário e `Fighter` usam `buildFighterRig`. O modelo importado tem um caminho próprio de apresentação. Antes do piloto, o V2 misturava superfícies de revolução no tronco, cabeça e membros, cabelo de mechas sobrepostas, dedos arredondados e botas extrudadas. Gola e jaqueta faziam parte da mesma superfície. Esses recursos têm densidades e tipos de normais diferentes, perceptíveis especialmente nos cotovelos, no contraste entre cabelo e rosto e na transição da calça para a bota.

`root` fornece escala e transform do lutador. O `body` animado contém a montagem visual do Gojo, que carrega cabeça, ombros e quadris. Antebraços e canelas giram nos pivôs filhos. Mãos e botas permanecem nesses segmentos. A arma visual e as esferas do Gojo usam os antebraços. Os Seis Olhos e o cabelo pendem da cabeça, com mola própria no cabelo. Equipamentos são montados por slot e usam pivôs, nomes de objetos e tags de substituição. Paletas clonam materiais por malha quando há tintura. Power Cosmetics e acessórios de Awakening têm apresentação própria.

Os movimentos, as reações e as poses vêm de `Fighter` e dos dados de coreografia. Hitboxes e hurtboxes usam posição simulada, escala e volumes parametrizados. Os maiores riscos visuais são abertura de juntas no extremo de uma pose, interseção de gola com cabeça, acessórios atravessando as superfícies novas e perda de legibilidade no plano de jogo.

## Implementação

- [angularGeometry.ts](../src/fighters/gojo/angularGeometry.ts) contém os cortes do Gojo. [chamferedProfile.ts](../src/fighters/shared/chamferedProfile.ts) constrói seções octogonais com largura, profundidade e chanfro independentes. As arestas laterais têm normais separadas e as mudanças verticais de seção são suavizadas localmente.
- [builders.ts](../src/fighters/shared/builders.ts) mantém os construtores articulados e faciais e aceita geometrias opcionais. [model.ts](../src/fighters/gojo/model.ts) usa os novos volumes sobre os pivôs de V2 e mantém identificadores de malhas e canais semânticos. A gola, o fecho e a sola são partes independentes. Mão e polegar compartilham uma malha por lado através de `mergeParts`.
- [models.ts](../src/fighters/models.ts) permite que o comparador solicite versões específicas. [main.ts](../src/main.ts) abre o comparador pelo parâmetro `study`. [gojoStudyPreview.ts](../src/gojoStudyPreview.ts) e [gojoStudyPreview.css](../src/gojoStudyPreview.css) integram as variantes e os controles ao estudo existente. O catálogo, os loadouts gravados e as regras de montagem dos cosméticos seguem pelo fluxo atual.

## Padrões geométricos e materiais

- Modele em coordenadas locais do rig. Preserve o centro das juntas e a altura da sola entre versões. Sobreponha manga e antebraço, coxa e canela junto ao pivô para que as peças continuem conectadas visualmente nos extremos da animação.
- Varie largura e profundidade em cada seção. Reserve planos largos para peito e face do antebraço. Use chanfros mais estreitos em punhos e biqueiras. O perfil separa as normais entre faces laterais e suaviza as transições ao longo da altura. O cabelo conectado usa planos mais marcados.
- Use tecido fosco com contraste entre jaqueta, calça e detalhes. Separe a bota da sola e mantenha pele, cabelo, venda e gola nos respectivos canais de paleta. Os efeitos emissivos seguem pelos materiais de energia e pelos Power Cosmetics.
- Reutilize geometrias de lados equivalentes dentro do mesmo rig. Preserve por malha as tags, nomes e canais que controlam acessórios, substituições e paletas.

## Comparação artística

| Versão | Leitura | Limitação |
| --- | --- | --- |
| **A · Retro Arcade V2** | Uniforme de gradação mais suave, mão aberta de dedos separados e cabelo com mechas sobrepostas. Preserva a referência atual e a leitura familiar da pose. | Os volumes de revolução deixam ombro, antebraço e coxa mais próximos de tubos. As mechas têm várias pequenas arestas em close. |
| **B · Angular Retro** | Planos no rosto e no uniforme, chanfros largos e volumes próximos das proporções percebidas de A. Conserva as mechas de V2 para medir quanto da diferença vem do corpo. | A silhueta da cabeça ainda combina a face facetada com o cabelo recortado de A. O contraste entre planos é mais discreto à distância. |
| **C · Stylized Blocky V3** | Peito mais amplo em relação à cintura, gola alta independente, fecho geométrico, punhos maiores, biqueira baixa com sola e cabelo conectado em mechas direcionais. Os planos do antebraço se mantêm legíveis na pose de lançamento. | O cabelo e a mandíbula ganham arestas mais marcadas em close. Os recortes de tecido escuro perdem contraste sob a luz azul da arena. |

O cabelo, os punhos e o corte do uniforme de C distinguem melhor o Gojo na pose de ataque. B aproxima o corpo do acabamento desejado com uma transição estética mais discreta.

## Compatibilidade e validação

- **Rig e animação.** Conferi posição, rotação, escala e pontos de encaixe entre A, B e C. A altura mínima da sola na pose neutra coincidiu nas três versões. Exercitei em Chrome o `Fighter` real a 60 Hz em 20 cenários com registros idênticos de estado, vida, guarda, Storm, posição, escala da hurtbox e rotação dos pivôs. A amostra cobriu idle, caminhada, corrida, dash, pulo, guarda, parry, M1, os três finalizadores, quatro skills, Awakening, Ultimate base e desperta, hitstun e knockdown. A inspeção visual cobriu as capturas e a reprodução sincronizada de M1.
- **Equipamento e paletas.** Conferi montagem, visibilidade, retirada e retorno das peças padrão em ciclos repetidos com cabelo, óculos, casaco, caneleiras e braceletes. As amostras visuais incluem Cyber, paletas Contraluz e Imperial e Ilimitado Prismático. Os óculos alternaram para o acessório desperto e os Seis Olhos apareceram. A cobertura do V3 usa amostras representativas do catálogo.
- **Preview e jogo.** As três versões renderizaram no comparador, em estúdio e na arena. A abertura do comparador deixou o armazenamento local vazio na sessão de teste. Após a consolidação, a seleção e o Treino carregaram C pelo endereço padrão do jogo. O comando `G` ativou os Seis Olhos. Verifiquei também a geometria padrão do provider procedural e a disponibilidade do visual importado como alternativa.
- **Build e testes.** `npm run build` passou com TypeScript e Vite. Os 230 testes de `npm test` passaram e `npm run test:browser` concluiu no Chrome. O projeto não expõe um script de lint. O Vite emitiu avisos sobre cinco URLs de retratos resolvidas em runtime e sobre o tamanho do chunk principal.

## Desempenho

| Métrica | A | B | C |
| --- | ---: | ---: | ---: |
| Meshes na árvore, incluindo peças ocultas | 34 | 37 | 38 |
| Geometrias únicas | 34 | 31 | 32 |
| Materiais únicos | 21 | 23 | 24 |
| Vértices únicos por geometria | 13.126 | 7.536 | 5.351 |
| Buffers de atributos e índices | 443.672 B | 249.640 B | 179.560 B |
| Draw calls, estúdio, base, pose neutra | 20 | 23 | 24 |
| Triângulos enviados no mesmo quadro | 4.942 | 2.742 | 2.148 |

Contagem em Chrome/WebGL, corpo inteiro, ângulo ¾ e carga padrão. Os buffers incluem a geometria oculta do rig e excluem texturas, materiais, heap e overhead do driver. B e C compartilham geometrias bilaterais no mesmo rig. O aumento de 3 a 4 draw calls vem de gola, solas e fecho. Geometrias são construídas na montagem. Poses e forma reaproveitam as malhas existentes, e acessórios seguem o cache de montagem por slot. A checagem de descarte contou uma liberação por geometria única. O custo de quadro em GPU física e os tempos de criação, troca e transformação ainda precisam de benchmark.

## Escala da eventual migração

A [migração do roster](roster/stylized-blocky-v3.md) registra o resultado da fase 6. A tabela abaixo conserva a estimativa feita ao fechar o piloto.

| Lutador | Complexidade qualitativa | Área de maior cuidado |
| --- | --- | --- |
| Itadori | Média–alta | Punhos e cotovelos nas poses extremas, uniforme e continuidade com a forma Sukuna. |
| Simon | Média–alta | Óculos, canais de materiais, brocas e peças mecânicas em movimento. |
| Barba Branca | Alta | Distribuição de massa do tronco e das mãos, bigode, manto e encaixe do bisento. |
| Gyro | Alta | Chapéu, equipamento de Spin e duas posturas com Valkyrie. |
| Sasuke | Alta | Espada e bainha, roupa Hebi, cabelo direcional e volumes da forma com asas. |

A migração cosmética tem complexidade média para paletas e peças simples, e alta para modelos completos, encaixes sobre o corpo e acessórios com transformação. Coleções, raridades e desbloqueios são dados existentes. A revisão de encaixe deve ocorrer por família de peças e por forma do lutador.

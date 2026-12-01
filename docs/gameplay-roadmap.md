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

Investigar nas fases de timeline, piloto e balanceamento como acomodar quatro etapas com 1, 4, 6 e 9 impactos. Avaliar um limite emergencial de 30 impactos e aproximadamente 7 segundos contínuos sem controle como hipóteses de teste. Medir a duração real das coreografias e ajustar os valores com base na capacidade do defensor de recuperar o controle. Preservar o limite atual de sete impactos até uma alternativa segura ser validada.

- Registrar separadamente impactos exibidos, etapas, dano, scaling, tempo contínuo sem controle, Storm, dano de guarda e orçamento de extensão.
- Comparar redução progressiva de dano e hitstun, orçamento de extensões e limite de duração. Em rotas aéreas, avaliar também a gravidade e o slam existentes. Testar as saídas atuais, incluindo recuperação anti-infinito e invulnerabilidade ao levantar.
- Comparar um golpe único e uma etapa de vários contatos com o mesmo orçamento. Medir acertos completos e parciais. Revisar o piso de dano por impacto e a contribuição mínima de Storm. Dividir um golpe deve respeitar os orçamentos de dano, guarda, recursos e hitstun da etapa.
- Medir cadeias com assistências, Skill Cancel, Dash Cancel, Wall Splat, Ground Bounce e Awakening. Testar se extensões e pausas preservam a contagem do tempo contínuo sem controle e se uma recuperação legítima encerra essa contagem.

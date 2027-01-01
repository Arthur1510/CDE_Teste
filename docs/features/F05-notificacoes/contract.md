# Contrato de Aceitação — F05: Notificações

- **Status:** aprovado em 2027-01-01

> Tipos: `static`, `unit`, `integration` (PGlite), `concorrencia` (PostgreSQL no CI), `e2e` (modo local) e `manual`. Códigos de erro: os da F00.
> `[x]` só com teste que falharia se qualquer parte do critério fosse quebrada, conferido por avaliador isolado.
> "Equipe" é a da disciplina do documento. A Entrega A vai de C01 a C33; a B, de C34 a C47. C48 vale para as duas.

## 1. Domínio / Core

- [x] **C01** `[unit]`: cada tipo de evento leva aos avisos e destinatários da tabela da spec, e os que não avisam devolvem lista vazia. Um tipo de evento novo sem regra não compila.
- [x] **C02** `[unit]`: quem fez a ação nunca é destinatário dela, mesmo sendo também autor, responsável, da equipe ou coordenador.
- [x] **C03** `[unit]`: cada pessoa recebe no máximo um aviso por evento, na ordem de prioridade da spec. Novo responsável com prazo alterado na mesma edição recebe só "atribuído".
- [x] **C04** `[unit]`: aprovada a `R02`, quem baixou a `R01` e vê a `R02` recebe "substituída"; quem baixou a própria `R02`, ou nada, recebe o aviso comum; quem não pode vê-la não recebe nada.
- [x] **C05** `[unit]`: publicada a `R02`, a obra que baixou a `R00` recebe "substituída" só em fase que recebe; o projetista que já via a `R02` compartilhada recebe "publicada". Abrir a prancha na página não conta como baixar.
- [x] **C06** `[unit]`: uma `WIP` arquivada por um envio não gera aviso.
- [x] **C07** `[unit]`: apontamento avisa autor e responsável em comentário, prazo alterado, resolução, encerramento e reabertura; iniciar e editar título, descrição, local, pavimento, prioridade ou imagem não avisam. Autor ou responsável que deixou de ver o apontamento fica de fora.
- [x] **C08** `[unit]`: entra no grupo o fato de mesma chave, em grupo não lido, com menos de 30 minutos do início. Aos 30 minutos, com grupo lido ou com outro tipo, autor ou disciplina, abre outro. Acesso a pasta nunca agrupa.
- [x] **C09** `[unit]`: os textos dizem o que houve, quem fez e o item, no singular e no plural, e indicam ressalvas quando há.

## 2. Banco e Casos de Uso

- [x] **C10** `[integration]`: a migração aplica sobre um banco com dados da F00 à F04, e quem já tem conta fica com o resumo ligado. Gravar usuário sem citar a coluna nova continua funcionando.
- [x] **C11** `[integration]`: o banco recusa aviso sem o alvo que o tipo exige, com alvo de outro projeto ou de membro de outro projeto, e um segundo resumo da mesma pessoa no mesmo dia.
- [x] **C12** `[integration]`: excluir uma disciplina com liberações já avisadas funciona, e os avisos somem junto.
- [x] **C13** `[integration]`: ação, evento e avisos são gravados na mesma transação. Se a gravação dos avisos falhar, a ação e o evento não ficam.
- [x] **C14** `[integration]`: pedir aprovação, aprovar, devolver, publicar, liberar acesso e cada mudança de apontamento da tabela, pelos casos de uso reais, geram os avisos certos para cada papel.
- [x] **C15** `[integration]`: aprovar com destinos da F04 avisa também o novo responsável do apontamento liberado e o autor do resolvido.
- [x] **C16** `[integration]`: aprovar ou publicar em lote 12 revisões da mesma disciplina gera um só aviso por pessoa, com 12 itens; duas disciplinas geram dois. Um item recusado no lote não gera aviso.
- [x] **C17** `[integration]`: baixar um arquivo ou abrir a prancha não faz nenhuma consulta nem gravação de avisos.
- [x] **C18** `[integration]`: a lista vem do grupo mais novo ao mais antigo, sem repetir nem pular entre páginas, e o contador é igual ao total de "Não lidos".
- [x] **C19** `[integration]`: abrir um aviso marca os itens do grupo que a página mostrava; repetir não muda a data. Nem abrir nem "Marcar todos" alcançam um item criado depois de a página carregar ou que a pessoa não pode ver.

## 3. Segurança e Casos Negativos

- [x] **C20** `[integration]`: sem sessão, a página leva a Entrar e as actions respondem `NAO_AUTENTICADO`; estão na varredura da F00.
- [x] **C21** `[integration]`: usuário de outro projeto, membro removido e administrador geral não membro recebem `NAO_ENCONTRADO` na página e nas actions.
- [x] **C22** `[integration]`: marcar como lido o aviso de outra pessoa responde igual a um inexistente e não altera nada.
- [x] **C23** `[integration]`: em nenhum papel a lista, o contador ou os itens de um grupo trazem algo que `podeVer` ou `podeVerApontamento` nega. Vale para outra equipe, obra em fase que não recebe, leitor e liberação de `WIP` diante de apontamento interno.
- [x] **C24** `[integration]`: o aviso some da lista e do contador quando a revisão é arquivada para aquela pessoa, o apontamento deixa de ser visível, a liberação vence ou é removida, ou a disciplina muda de equipe. Em um grupo, só o item perdido sai, e o texto acompanha a nova contagem.
- [x] **C25** `[integration]`: pedido decidido ou cancelado some dos avisos de todos os coordenadores. Quem vê a revisão por liberação de `WIP` nunca recebe aviso de pedido, aprovação ou devolução.
- [x] **C26** `[integration]`: acesso liberado a uma subpasta sem nada visível não revela o nome dela; com um documento visível, mostra o nome e abre o lugar.
- [x] **C27** `[integration]`: quem sai do projeto e volta começa sem avisos.

## 4. Fluxos de Usuário / UI

### Avisos (Entrega A)
- [x] **C28** `[e2e]`: o projetista pede aprovação; o coordenador vê o sino com 1, abre o aviso e chega ao pedido em Aprovações. Depois de devolver, a equipe vê o aviso com o motivo e chega à revisão.
- [x] **C29** `[e2e]`: a obra baixa a `R00` publicada; publicada a `R01`, vê que a sua foi substituída e chega à `R01`, também em 360 px.
- [x] **C30** `[e2e]`: depois de um lote, a outra equipe vê um só aviso, expande-o pelo teclado e abre um dos documentos; o contador diminui.
- [x] **C31** `[e2e]`: quem comenta em um apontamento avisa o autor e o responsável, e o aviso abre aquele apontamento.
- [x] **C32** `[e2e]`: filtro e página estão na URL. A tela cobre carregando, sem avisos, sem não lidos e erro com "Tentar de novo". "Marcar todos como lidos" zera o contador e continua assim ao recarregar.
- [x] **C33** `[e2e]`: o sino tem nome acessível com a contagem, alcança-se pelo teclado e cabe na barra a partir de 360 px, com a busca. Em Meus projetos e em Meu perfil ele não aparece.

### Convite (Entrega B)
- [ ] **C34** `[integration]`: convidar, gerar novo link e indicar o primeiro coordenador enviam um e-mail ao endereço convidado, com projeto, papel, validade e link. Quem entrou direto, por já ter conta confirmada, recebe o aviso de inclusão, sem token.
- [ ] **C35** `[integration]`: se o envio falha ou passa de 10 segundos, o convite continua válido, a resposta traz o link e diz que o e-mail não foi. Se a gravação do convite falha, nenhum e-mail sai.
- [ ] **C36** `[integration]`: os links dos e-mails usam `APP_URL`, mesmo com `Host` ou `X-Forwarded-Host` forjado. Nome de projeto com HTML chega como texto, e o token não aparece em nenhum log.
- [ ] **C37** `[unit]`: com parte das variáveis de e-mail, a aplicação não inicia e cita só o nome delas; sem nenhuma, funciona sem enviar. Em modo local, as mensagens vão para `.local/emails/`.
- [ ] **C38** `[e2e]`: depois de convidar, a tela diz que o e-mail foi enviado e mantém o link para copiar; abrir o link da mensagem leva à entrada no projeto.

### Resumo diário (Entrega B)
- [ ] **C39** `[integration]`: cada pessoa recebe um só e-mail, com os avisos não lidos e visíveis de todos os seus projetos, agrupados por projeto, até 20 grupos em cada e "e mais N". Quem não tem nenhum não recebe.
- [ ] **C40** `[integration]`: não entram avisos lidos, com mais de 7 dias, já enviados em outro resumo ou que a pessoa deixou de ver depois de criados.
- [ ] **C41** `[integration]`: o e-mail não traz motivo de devolução, ressalvas nem texto de comentário.
- [ ] **C42** `[integration]`: rodar a rotina duas vezes no mesmo dia de Brasília envia um só e-mail por pessoa. Se o envio a uma pessoa falha, as demais recebem, e os avisos dela seguem para o próximo resumo.
- [ ] **C43** `[concorrencia]`: duas execuções simultâneas enviam um só e-mail a cada pessoa.
- [ ] **C44** `[integration]`: no limite de mensagens ou de tempo por execução, a rotina para sem erro, e quem ficou de fora vem primeiro no dia seguinte.
- [ ] **C45** `[integration]`: `/api/rotina-diaria` sem segredo, com segredo errado ou sem `CRON_SECRET` configurado responde `401` e nada envia. Com o certo, responde `200` só com totais, sem nomes nem e-mails.
- [ ] **C46** `[integration]`: com o resumo desligado, a pessoa não recebe o resumo, mas continua recebendo convites e vendo os avisos. Ninguém altera a preferência de outra pessoa.
- [ ] **C47** `[e2e]`: "Avisos por e-mail", no menu da conta, leva à opção em Meu perfil; desligar persiste ao recarregar, e a rotina seguinte não gera mensagem para a pessoa.

## 5. Critérios Não-Funcionais

- [ ] **C48** `[static]`: em cada entrega, `typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e` e `build` terminam sem erros, e a concorrência passa no CI. O lint recusa `nodemailer` fora de `infra/cloud/email-smtp.ts`. O PR lista cada teste existente que mudou e o motivo.
- [ ] **C49** `[manual]`: na nuvem, depois do merge da Entrega B, um convite e um resumo reais chegam à caixa de entrada, e o painel da Vercel mostra a execução do cron com `200`.

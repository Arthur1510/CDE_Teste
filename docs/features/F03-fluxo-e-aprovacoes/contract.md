# Contrato de Aceitação — F03: Fluxo ISO 19650 e aprovações

- **Status:** aprovado em 2026-12-31

> Tipos: `static`, `unit`, `integration` (PGlite), `concorrencia` (PostgreSQL no CI) e `e2e` (modo local). Códigos de erro: os da F00.
> `[x]` só com teste que falharia se qualquer parte do critério fosse quebrada, conferido por avaliador isolado.
> "Equipe" é a da disciplina do documento.

## 1. Domínio / Core

- [x] **C01** `[unit]`: aprovar leva a `WIP` a `COMPARTILHADO`, grava a data e arquiva só a compartilhada anterior. A publicada não muda.
- [x] **C02** `[unit]`: publicar leva a `COMPARTILHADO` a `PUBLICADO`, com o mesmo RXX, e arquiva só a publicada anterior. Publicar uma `WIP`, uma arquivada ou uma já publicada é `CONFLITO`.
- [x] **C03** `[unit]`: só se pede aprovação de revisão em `WIP`, sem pedido pendente e na versão informada. Fora disso, `CONFLITO` com o motivo.
- [x] **C04** `[unit]`: pedido aprovado, devolvido ou cancelado não aceita outra decisão nem cancelamento, e a mensagem diz o que houve e quem foi.
- [x] **C05** `[unit]`: a situação do pedido segue a tabela da spec, também depois de devolver, corrigir, pedir de novo e cancelar.
- [x] **C06** `[unit]`: com pedido pendente, a conferência recusa o mesmo RXX e o seguinte, em qualquer formato, e diz para cancelar o pedido. Para disciplina de outra equipe, a resposta é a mesma com e sem pedido.
- [x] **C07** `[unit]`: depois da devolução, o próximo arquivo do mesmo RXX abre outra versão, mesmo que o formato não estivesse na devolvida, e herda os demais. Depois de um cancelamento, vale a regra da F02B.
- [x] **C08** `[unit]`: motivo e ressalvas em branco são `INVALIDO`. Os três textos aceitam quebra de linha e 1.000 caracteres, e a tabulação vira espaço; 1.001 ou outro caractere de controle é `INVALIDO`.
- [x] **C09** `[unit]`: só o projetista da equipe pede e cancela; só a coordenação aprova, devolve, publica e vê a auditoria. A marca de administrador geral não muda nenhuma dessas respostas.
- [x] **C10** `[unit]`: há conteúdo próprio se quem decide pediu a aprovação ou enviou algum arquivo que vale na versão atual, próprio ou herdado; não há se só enviou um arquivo já substituído.

## 2. Banco e Casos de Uso

- [x] **C11** `[integration]`: a migração mantém documentos, revisões e arquivos, e data as publicadas existentes.
- [x] **C12** `[integration]`: com a migração aplicada, gravar uma revisão e um arquivo sem citar as colunas novas continua funcionando.
- [x] **C13** `[integration]`: o banco recusa segundo pedido pendente na mesma revisão, pedido decidido sem autor ou data, devolvido sem motivo, `PUBLICADO` sem `publicada_em` e ressalva sem publicação.
- [x] **C14** `[integration]`: o banco recusa alterar pedido já decidido, apagar qualquer pedido, mudar no pendente algo além da decisão e mudar data, autor ou ressalvas de uma publicação.
- [x] **C15** `[integration]`: pedir, cancelar, aprovar, devolver e publicar gravam a mudança e o seu evento na mesma transação, e o arquivamento, o dele. Se a gravação falhar, nada muda.
- [x] **C16** `[integration]`: repetir o mesmo pedido, da mesma pessoa e versão, devolve o mesmo resultado, sem outro pedido nem evento.
- [x] **C17** `[integration]`: com pedido pendente, um envio iniciado antes dele é recusado ao confirmar, com o motivo, sem deixar arquivo gravado, e nenhuma revisão do documento é retomada. Mover o documento funciona.
- [x] **C18** `[integration]`: cancelar ou devolver destrava envio e retomada na consulta seguinte.
- [x] **C19** `[integration]`: aprovada a `R01`, as outras equipes passam a vê-la e deixam de ver a compartilhada anterior; obra e leitor seguem com a publicada. Publicada, o leitor a vê, e a obra, só em fase que recebe.
- [x] **C20** `[integration]`: "quem passa a ver" é igual à diferença entre o que cada membro vê antes e depois da decisão, com liberações e fases da obra, e inclui quem tinha liberação só de `WIP` e deixa de ver.
- [x] **C21** `[integration]`: a decisão em lote trata cada item à parte: os válidos passam, e os outros voltam com o motivo, inclusive após falha imprevista em um deles. Lote vazio ou com mais de 50 é `INVALIDO`.
- [x] **C22** `[integration]`: a fila traz só pedidos pendentes do projeto, do mais antigo ao mais novo, sem repetir nem pular entre páginas, e o contador do menu é igual ao total sem filtro.
- [x] **C23** `[integration]`: a decisão sobre conteúdo próprio é aceita, e o evento a registra como tal.
- [x] **C49** `[integration]`: com a `R01` compartilhada e a `R02` em `WIP`, sem pedido, pendente ou devolvida, a consulta para publicar informa a `R02` e a sua situação. Publicar a `R01` funciona e não muda a `R02` nem o pedido dela; aprovada depois, a `R02` é compartilhada, e a `R01` segue publicada.

## 3. Segurança e Casos Negativos

- [x] **C24** `[integration]`: sem sessão, toda action e tela nova responde `NAO_AUTENTICADO` ou leva a Entrar. As actions estão na varredura da F00.
- [x] **C25** `[integration]`: cada ação sem permissão é `NEGADO` para quem vê a revisão e `NAO_ENCONTRADO` para quem não a vê, igual a uma inexistente ou de outro projeto. Nada é gravado.
- [x] **C26** `[integration]`: outra equipe, obra, leitor e quem tem liberação de `WIP` recebem a mesma resposta com pedido pendente, devolvido, cancelado ou sem pedido, em lista, filtro, árvore, contagem, busca, página, histórico e código da página.
- [ ] **C27** `[concorrencia]`: duas decisões simultâneas sobre o mesmo pedido: uma vale, e a outra recebe `CONFLITO` com o nome de quem decidiu. Vale para duas aprovações, aprovar e devolver, e aprovar e cancelar.
- [ ] **C28** `[concorrencia]`: pedir aprovação ao mesmo tempo que um envio do mesmo documento: ou o arquivo entra antes, e o pedido da versão antiga é recusado, ou o pedido vale, e o arquivo é recusado.
- [ ] **C29** `[concorrencia]`: duas publicações simultâneas da mesma revisão terminam com uma só publicação e um só evento.
- [x] **C30** `[integration]`: o texto do pedido só chega às outras equipes, à obra e ao leitor depois da aprovação; a anotação de cada arquivo (F02B), nunca. As ressalvas chegam a todos os que veem a revisão. O motivo da devolução só chega à equipe e à coordenação.
- [x] **C31** `[integration]`: no histórico, pedido, cancelamento, devolução e arquivamento só aparecem à equipe e à coordenação; "compartilhou", a quem alcança `COMPARTILHADO` ali; "publicou", a todos os que veem a revisão. `allowedActions` só oferece o que o servidor aceitaria.

## 4. Fluxos de Usuário / UI

### Projetista
- [x] **C32** `[e2e]`: "Pedir aprovação" vem marcado. PDF e DWG da mesma prancha geram um só pedido, depois dos dois, e as linhas dizem que ele foi feito. Desmarcado, os arquivos ficam em WIP, sem pedido.
- [x] **C33** `[e2e]`: se um dos arquivos falha, o pedido espera e a linha recebida explica; tentar de novo com sucesso ou tirar a linha o faz sair. Se só o pedido falha, "Pedir de novo" resolve sem reenviar.
- [x] **C34** `[e2e]`: com a opção marcada, "O que mudou" avisa quem lerá e é um só por documento; depois da aprovação, a outra equipe o lê.
- [x] **C35** `[e2e]`: pela página, o projetista pede aprovação com texto, vê "esperando decisão", com o envio bloqueado e o motivo, e cancela.
- [x] **C36** `[e2e]`: devolvida, a revisão aparece como "Devolvida" na lista, com o motivo no inspetor e na página; enviar a correção abre outra versão e faz novo pedido.

### Coordenação
- [x] **C37** `[e2e]`: só com o teclado, o coordenador percorre a fila, lê quem passa a ver, aprova um pedido e devolve outro com motivo. A lista e o contador se atualizam e continuam certos ao recarregar.
- [x] **C38** `[e2e]`: na aba Publicar, o coordenador publica com ressalvas, depois de confirmar. Obra e leitor veem "Com ressalvas" na lista e o texto acima do botão de baixar, também em 360 px.
- [x] **C39** `[e2e]`: selecionar vários mostra o resumo do lote, com os de conteúdo próprio; depois de confirmar, a tela diz quantos passaram e o motivo de cada recusa.
- [x] **C40** `[e2e]`: um pedido decidido por outro coordenador com a mesa aberta mostra o que houve e quem foi, sem perder o texto digitado.
- [x] **C41** `[e2e]`: aprovar, devolver e publicar funcionam também pela página do documento, e a mesa avisa quando o conteúdo é da própria pessoa.
- [x] **C42** `[e2e]`: aba, disciplina, item e página estão na URL. A fila cobre carregando, vazia, sem resultado para o filtro e erro, com "Tentar de novo".

- [x] **C50** `[e2e]`: com a `R01` compartilhada, a equipe envia a `R02`, que é devolvida, corrigida e aprovada. A outra equipe vê a `R01` até a aprovação e a `R02` depois dela. Na aba Publicar, a `R01` traz o aviso da `R02` na lista, na mesa e na confirmação.

### Auditoria e Meus projetos (Entrega B)
- [ ] **C43** `[integration]`: a auditoria traz todos os tipos de evento do projeto, com quem, ação e alvo legíveis, também de pessoa que saiu e de equipe, disciplina ou subpasta excluída, e nenhum de outro projeto.
- [ ] **C44** `[integration]`: filtros de pessoa, grupo e período se somam; o dia vira à meia-noite de Brasília; as páginas não repetem nem pulam eventos do mesmo instante.
- [ ] **C45** `[integration]`: projetista, obra, leitor e administrador geral não membro recebem `NAO_ENCONTRADO` em Auditoria e Aprovações, e o menu deles não as mostra.
- [ ] **C46** `[e2e]`: o coordenador filtra a auditoria, encontra a devolução com o motivo e a publicação com as ressalvas, e o endereço reproduz a tela.
- [ ] **C47** `[e2e]`: Meus projetos mostra à coordenação os pedidos para decidir e ao projetista as devolvidas da sua equipe; o link abre a lista filtrada, com o mesmo total. Os demais não veem contagem.

## 5. Critérios Não-Funcionais

- [ ] **C48** `[static]`: em cada entrega, `typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e` e `build` terminam sem erros, e a concorrência passa no CI. O PR lista cada teste existente que mudou e o motivo.

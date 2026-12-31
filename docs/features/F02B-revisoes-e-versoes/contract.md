# Contrato de Aceitação — F02B: Nova versão ou nova revisão

- **Status:** aprovado em 2026-12-30

> Tipos: os mesmos da F02. `[x]` só com teste que falharia se qualquer parte do critério fosse quebrada.
> **Conferência de 2026-12-31** (commit `149304a`): avaliador isolado, APROVADO no segundo ciclo. C13 a C15 provados no PostgreSQL do [CI](https://github.com/Arthur1510/CDE_Teste/actions/runs/52892106339).
> Substitui, na F02: C01 e C02. Os demais critérios dela continuam valendo.

## 1. Domínio / Core
- [x] **C01** `[unit]`: o RXX aceito segue a tabela da spec, nas quatro situações. O maior conta as arquivadas, e cada fase começa em `R00`.
  - Prova: `src/core/domain/documento.test.ts` › "é só o 0 sem documento"; "com revisão em WIP, é o dela ou o maior + 1, em qualquer ordem"; "é só o maior + 1 sem WIP: %s"; "depois de uma retomada, o maior é o da arquivada: um número nunca é reutilizado" · `src/core/domain/envio.test.ts` › "mudar de fase recomeça em R00".
- [x] **C02** `[unit]`: abre versão só se o formato já foi enviado na atual; formato ausente ou apenas herdado entra nela. PDF e DWG alterados formam uma só v2.
  - Prova: `src/core/domain/documento.test.ts` › "formato já enviado na atual abre a próxima, que herda os demais"; "o formato apenas herdado é trocado na versão atual, e o que nunca veio entra nela"; "%s e %s alterados formam uma só v2, com os dois novos" · `tests/integration/revisoes-e-versoes.test.ts` › "PDF e DWG alterados formam uma só v2 (C02)".
- [x] **C03** `[unit]`: criar uma revisão arquiva a `WIP`, não toca na compartilhada nem na publicada e não herda arquivos.
  - Prova: `src/core/domain/documento.test.ts` › "com o próximo, cria a revisão na v1 e arquiva só a que estava em WIP"; "arquivar a WIP só muda o estado" · `tests/integration/revisoes-e-versoes.test.ts` › "completar a revisão em WIP não arquiva nada, e a compartilhada e a publicada seguem valendo".
- [x] **C04** `[unit]`: duas revisões do mesmo documento no lote marcam todas as linhas dele.
  - Prova: `src/core/domain/envio.test.ts` › "o mesmo documento em duas revisões marca todas as linhas dele, e só elas (F02B, C04)"; "a linha cujo RXX já é recusado por outro motivo mantém o dela (F02B, C04)".
- [x] **C05** `[unit]`: com `WIP`, a conferência devolve as duas opções e o efeito de cada uma. RXX fora delas é recusado dizendo quais usar. Para disciplina de outra equipe, nada disso.
  - Prova: `src/core/domain/envio.test.ts` › "com WIP, as duas opções passam, e cada uma diz o seu efeito"; "RXX fora delas é recusado dizendo quais usar"; "para disciplina de outra equipe, nem opções nem recusa do RXX" · `tests/integration/revisoes-e-versoes.test.ts` › "a conferência diz os dois RXX e o efeito de cada um, por formato (C05)".
- [x] **C06** `[unit]`: `ARQUIVADO` só é visível à coordenação e à equipe da disciplina, em todas as fases. Liberação de pasta não o alcança, e trocar a equipe o passa à nova.
  - Prova: `src/core/domain/visibilidade.test.ts` › "só a coordenação e a equipe da disciplina as veem, em todas as fases e subpastas"; "nenhuma liberação as alcança, com qualquer estado e em qualquer nível"; "trocar a equipe da disciplina as passa à nova".
- [x] **C07** `[unit]`: retomar só vale para arquivada maior que todas as já compartilhadas. A retomada e a que estava em `WIP` trocam de estado, sem mudar número, versões nem arquivos.
  - Prova: `src/core/domain/documento.test.ts` › "vale para arquivada maior que todas as já compartilhadas, inclusive as que foram arquivadas depois"; "a retomada e a que estava em WIP trocam de estado, e só isso muda" · `tests/integration/revisoes-e-versoes.test.ts` › "troca as duas de estado, com um evento e o motivo, e vale na consulta seguinte".
- [x] **C08** `[unit]`: só o projetista da equipe da disciplina pode retomar; coordenação, outra equipe, obra e leitor, não.
  - Prova: `src/core/domain/politicas-de-documentos.test.ts` › "%s: na disciplina da própria equipe, de outra e sem equipe".

## 2. Banco e Envio
- [x] **C09** `[integration]`: a migração mantém todos os arquivos e versões já gravados e preenche `compartilhada_em`. Um documento em "R00 v2" aceita a `R00` e a `R01`.
  - Prova: `tests/integration/migracao-da-f02b.test.ts` › "mantém documentos, versões e arquivos, e data o que já circulou (C09)"; "um documento em “R00 v2” aceita a R00, como v3, e a R01, que arquiva a R00 (C09)".
- [x] **C10** `[integration]`: o banco recusa revisão `COMPARTILHADO` ou `PUBLICADO` sem `compartilhada_em`.
  - Prova: `tests/integration/documentos-no-banco.test.ts` › "em Compartilhado e Publicado, a data em que a revisão saiu do WIP é obrigatória (F02B, C10)".
- [x] **C11** `[integration]`: enviar a `R01` cria a revisão em `WIP` e arquiva a `R00`, com um evento, na mesma transação. Se a gravação falhar, nada muda.
  - Prova: `tests/integration/revisoes-e-versoes.test.ts` › "a R01 entra em WIP com o seu arquivo, e a R00 vai para Arquivado como estava, com um evento"; "se a gravação falha, nada muda, e repetir conclui com um só arquivamento".
- [x] **C12** `[integration]`: arquivo idêntico ao da versão atual da `WIP`, próprio ou herdado, é `CONFLITO` e diz onde está. Em uma revisão nova, o formato que não mudou é aceito, em qualquer ordem de chegada.
  - Prova: `tests/integration/revisoes-e-versoes.test.ts` › "é recusado se vale na versão atual da WIP, enviado nela ou herdado, e diz onde está"; "em uma revisão nova, o formato que não mudou é aceito, em qualquer ordem: %s e %s".
- [x] **C13** `[concorrencia]`: PDF e DWG da mesma `R01`, confirmados juntos, formam uma `R01` com dois arquivos, e a `R00` é arquivada uma vez.
  - Prova: `tests/concorrencia/envio.test.ts` › "PDF e DWG da mesma R01: uma revisão com os dois na v1, e a R00 é arquivada uma vez (C13)".
- [x] **C14** `[concorrencia]`: uma `R00` e uma `R01` do mesmo documento, confirmadas juntas, terminam com uma só `WIP`, a `R01`; a `R00` entra como versão antes dela ou é recusada, sem deixar arquivo gravado.
  - Prova: `tests/concorrencia/envio.test.ts` › "R00 antes da R01: entra como a v2, que é arquivada junto (C14)"; "R00 depois da R01: é recusada com o motivo, e nada dela fica gravado (C14)".
- [x] **C15** `[concorrencia]`: retomar ao mesmo tempo que um envio ou outra retomada termina com uma só `WIP` e sem número repetido.
  - Prova: `tests/concorrencia/envio.test.ts` › "retomada antes do envio: a revisão nova arquiva a retomada"; "envio antes da retomada: a revisão nova é a que vai para Arquivado"; "um envio para a revisão que a retomada acabou de tirar do WIP é recusado"; "duas retomadas diferentes: vale a segunda; da mesma, a segunda é recusada".

## 3. Retomar e Segurança
- [x] **C16** `[integration]`: retomar grava a troca e um evento com motivo opcional, e vale na consulta seguinte. A próxima revisão usa o maior RXX + 1.
  - Prova: `tests/integration/revisoes-e-versoes.test.ts` › "troca as duas de estado, com um evento e o motivo, e vale na consulta seguinte"; "a que saiu também volta, e a próxima revisão usa o maior RXX + 1".
- [x] **C17** `[integration]`: retomar sem permissão é `NEGADO` para quem vê a revisão e `NAO_ENCONTRADO` para quem não vê, igual a uma inexistente; nada é gravado. A action está na varredura da F00.
  - Prova: `tests/integration/revisoes-e-versoes.test.ts` › "quem vê e não é da equipe recebe NEGADO; quem não vê, o mesmo de uma inexistente; nada é gravado" · `tests/integration/varredura-de-documentos.test.ts` › "%s: a oculta é inexistente, a que vê sem ser da equipe é negada, e nada é gravado" · `tests/integration/actions.test.ts` › "só a equipe da disciplina retoma; a coordenação vê e recebe NEGADO; aos demais, a revisão não existe"; "cada uma está em exatamente uma das listas deste arquivo".
- [x] **C18** `[integration]`: outra equipe, obra, leitor e quem tem liberação de `WIP` não recebem sinal de arquivada nem de versão em lista, árvore, contagem, busca, página, histórico, download nem no código da página.
  - Prova: `tests/integration/revisoes-e-versoes.test.ts` › "enviar versão, arquivar e retomar não muda nenhuma resposta de outra equipe, obra e leitor"; "quem tem a liberação de WIP vê só a atual: a que foi arquivada some, com os arquivos e os fatos dela"; "uma mudança de pasta entre duas versões não aparece a quem só conhece o último envio"; "o nome do arquivo e as datas não denunciam a escolha da revisão nem um envio anterior"; "baixar ou abrir um arquivo de arquivada que nunca circulou é o mesmo que um inexistente"; "as mesmas revisões em outra fase também não aparecem" · `tests/integration/pagina-do-documento.test.ts` › "a outra equipe e quem tem a liberação de WIP não recebem nada da arquivada, das versões nem do que mudou (F02B, C18, C29)" · `tests/e2e/revisoes-e-versoes.spec.ts` › "a coordenação vê versões e arquivadas; a outra equipe e o leitor não recebem nenhum sinal delas (C18, C26)".
- [x] **C19** `[integration]`: a outra equipe que via a `R01` compartilhada recebe `NAO_ENCONTRADO` por ela depois que é substituída, e abre a atual.
  - Prova: `tests/integration/revisoes-e-versoes.test.ts` › "a compartilhada que foi substituída deixa de existir para a outra equipe, que abre a atual (C19)".
- [x] **C20** `[integration]`: `allowedActions` só traz "Retomar" nas revisões que o servidor aceitaria.
  - Prova: `tests/integration/revisoes-e-versoes.test.ts` › "a action de retomar é oferecida exatamente nas revisões em que o servidor a aceita" · `src/core/domain/politicas-de-documentos.test.ts` › "onde a regra não a aceitaria, a ação não aparece nem para a equipe (F02B, C20)".
- [x] **C29** `[integration]`: "O que mudou" é gravado com o arquivo e no evento do envio, com até 200 caracteres, e só chega à equipe da disciplina e à coordenação, também depois de a revisão ser compartilhada.
  - Prova: `tests/integration/revisoes-e-versoes.test.ts` › "é gravado limpo com o arquivo e no evento, e lido só pela equipe e pela coordenação, também depois de compartilhada"; "vazio é nulo, 200 caracteres cabem, e 201 ou um caractere proibido são recusados sem reservar nada" · `tests/integration/documentos-no-banco.test.ts` › "“O que mudou” é opcional, não fica vazio e tem até 200 caracteres (F02B, C29)".

## 4. Fluxos de Usuário / UI
- [x] **C21** `[e2e]`: com a `R00` em `WIP`, um arquivo `R00` chega marcado como nova versão, e um `R01`, como revisão nova; a tela diz o efeito de cada um, e a lista mostra o resultado depois do envio.
  - Prova: `tests/e2e/revisoes-e-versoes.spec.ts` › "quem envia escolhe entre nova versão e revisão nova, com o efeito à vista, e a escolha vale no envio (C21, C22, C30)".
- [x] **C22** `[e2e]`: trocar a opção de um arquivo troca nos outros do mesmo documento, e a escolha vale no envio.
  - Prova: `tests/e2e/revisoes-e-versoes.spec.ts` › "quem envia escolhe entre nova versão e revisão nova, com o efeito à vista, e a escolha vale no envio (C21, C22, C30)" · `src/app/(sessao)/p/[projetoId]/enviar/lote.test.ts` › "trocar a revisão em um troca nos outros do mesmo documento, e só neles (C22)".
- [x] **C23** `[e2e]`: só com o teclado, o projetista retoma a `R00` pelo painel; a lista mostra `R00`, e a `R01` fica arquivada.
  - Prova: `tests/e2e/revisoes-e-versoes.spec.ts` › "só com o teclado, o projetista escolhe a revisão ao enviar e depois retoma a R00 pelo painel (C22, C23)".
- [x] **C24** `[e2e]`: versões e arquivadas começam recolhidas; cada revisão tem um só botão de baixar, com a escolha do formato, e o arquivo baixado é o da revisão ou versão daquela linha.
  - Prova: `tests/e2e/revisoes-e-versoes.spec.ts` › "versões e arquivadas começam recolhidas, e cada linha baixa os seus arquivos por um só botão (C24, C25, C27)".
- [x] **C25** `[e2e]`: clicar em uma versão anterior a abre na página, com o aviso de que não é a atual.
  - Prova: `tests/e2e/revisoes-e-versoes.spec.ts` › "versões e arquivadas começam recolhidas, e cada linha baixa os seus arquivos por um só botão (C24, C25, C27)".
- [x] **C26** `[e2e]`: a coordenação vê as arquivadas e as versões, sem a ação de retomar; a outra equipe não vê nenhuma delas.
  - Prova: `tests/e2e/revisoes-e-versoes.spec.ts` › "a coordenação vê versões e arquivadas; a outra equipe e o leitor não recebem nenhum sinal delas (C18, C26)"; "a arquivada e as versões do projeto semeado não chegam à outra equipe (C18, C26)".
- [x] **C27** `[e2e]`: se a `R01` só tem PDF, a página indica que o DWG está na `R00` e leva até ela.
  - Prova: `tests/e2e/revisoes-e-versoes.spec.ts` › "versões e arquivadas começam recolhidas, e cada linha baixa os seus arquivos por um só botão (C24, C25, C27)".
- [x] **C30** `[e2e]`: o texto digitado em "O que mudou" vale para os outros arquivos do mesmo documento no lote e aparece na versão, no painel de revisões. Documento novo não oferece o campo.
  - Prova: `tests/e2e/revisoes-e-versoes.spec.ts` › "quem envia escolhe entre nova versão e revisão nova, com o efeito à vista, e a escolha vale no envio (C21, C22, C30)" · `src/app/(sessao)/p/[projetoId]/enviar/lote.test.ts` › "o que mudou vale para os outros do documento que estiverem vazios, e vai na conferência (C30)".

## 5. Critérios Não-Funcionais
- [x] **C28** `[static]`: `typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e` e `build` terminam sem erros. Os únicos testes da F02 com expectativa alterada são os dos critérios substituídos, os da visibilidade de `ARQUIVADO` e os das telas refeitas, listados no PR.
  - Prova: [CI do `149304a`](https://github.com/Arthur1510/CDE_Teste/actions/runs/52892106339), com os seis comandos e a concorrência. A lista dos testes alterados está no PR #14; inclui também o total de migrações e os dados que passaram a exigir `compartilhada_em` (C10).

## Conhecido, sem reprovar (2026-12-31)
- **Nome na página:** se o padrão de nomes mudar entre dois arquivos da mesma revisão, a página mostra a quem não vê versões o nome no padrão novo, e o primeiro arquivo baixa com o antigo. Não revela versão nem arquivada.
- **Selo:** sem nenhuma vigente, uma arquivada que nada substituiu ainda aparece como "Substituída" à equipe e à coordenação.
- **`revisaoEsperada`:** a conferência ainda a calcula, mas só os testes a leem.

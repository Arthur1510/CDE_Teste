# Contrato de Aceitação — F01: Disciplinas, nomenclatura e fases

- **Status:** aprovado em 2026-12-28; em 2026-12-29, C39 a C49 criados, com o campo Descrição e as pendências do PR #6, e C50 a C54, com Empresa e Centro de custo; C04 revisto e C55 a C57 criados, com o Tipo opcional; C58 a C60, com a tela em campos clicáveis

> Todo critério precisa de cobertura correspondente e é verificado pelo Avaliador, em contexto isolado, antes do merge.
> Tipos: `static`, `unit`, `integration` (PGlite), `concorrencia` (PostgreSQL no CI) e `e2e` (modo local). Códigos de erro: os da F00.
>
> **Conferência de 2026-12-30** (commit `6b96c1e`): `[x]` só com teste que falharia se qualquer parte do critério fosse quebrada. Os demais estão em "Sem prova", no fim. C26: provado no PostgreSQL do [CI do `7c961b5`](https://github.com/Arthur1510/CDE_Teste/actions/runs/52660835871).

## 1. Domínio / Core
- [x] **C01** `[unit]`: código de disciplina aceita de 2 a 6 letras maiúsculas sem acento ou números e recusa o resto.
  - Prova: `src/core/domain/disciplina.test.ts` › "código da disciplina (C01) › aceita %s"; "código da disciplina (C01) › recusa %j".
- [x] **C02** `[unit]`: no cadastro em lote, código repetido entre as linhas ou já existente no projeto é recusado, com o campo da linha. Lote vazio ou com mais de 30 linhas é `INVALIDO`.
  - Prova: `src/core/domain/disciplina.test.ts` › "código repetido entre as linhas ou já existente aponta a linha"; "recusa lote vazio ou com mais de 30 linhas".
- [x] **C03** `[unit]`: tirar de uma equipe a sua última disciplina, por troca ou exclusão, é `CONFLITO` com o nome da equipe.
  - Prova: `src/core/domain/disciplina.test.ts` › "não sai por troca, para outra equipe ou para nenhuma"; "não sai por exclusão" · `tests/integration/disciplinas-padrao-e-pastas.test.ts` › "a única de uma equipe não sai, e a tela já recebe o motivo".
- [x] **C04** `[unit]`: o padrão exige obra, disciplina, fase, folha e revisão, uma vez cada, aceita o tipo no máximo uma vez e aceita até 3 extras com lista não vazia. Recusa código com o separador ou caractere inválido, código repetido na mesma lista e separador fora de `-` e `_`.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "exige os cinco campos obrigatórios, uma vez cada, e o tipo no máximo uma"; "aceita até 3 extras, com nome próprio e lista não vazia"; "regras do padrão (C04) › recusa o código %j em qualquer lista"; "recusa código repetido na mesma lista, mas não entre listas"; "recusa separador, tipos, fases e folha fora do previsto".
- [x] **C05** `[unit]`: no padrão inicial, `RIA-ARQ-EX-PL-F001-R00.pdf` é válido e resulta no documento `RIA-ARQ-EX-PL-F001` e na revisão `R00`. O mesmo nome em minúsculas ou sem extensão dá o mesmo resultado.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "leitura de um nome no padrão inicial (C05) › %s resulta no documento e na revisão".
- [x] **C06** `[unit]`: nome com vários campos errados devolve **todos** os erros, cada um no seu campo. Com quantidade errada de campos, informa a esperada e a encontrada.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "devolve todos os erros, cada um no seu campo"; "nomes com problema (C06) › em %j, informa a quantidade esperada e a encontrada".
- [x] **C07** `[unit]`: a leitura respeita ordem, separador, códigos de fase, formato da folha e campos extras alterados.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "respeita ordem, separador, códigos de fase, formato da folha e campos extras".
- [x] **C08** `[unit]`: a chave da mesma prancha entre fases inclui os campos extras: `F001` do Bloco A e do Bloco B são pranchas diferentes.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "é reconhecida por disciplina, tipo, folha e campos extras, sem fase nem revisão".
- [x] **C09** `[unit]`: cada disciplina tem ao menos uma fase, e a obra recebe ao menos uma. Disciplina nova começa com todas, menos Legal; a obra, só com Executivo.
  - Prova: `src/core/domain/estrutura-pastas.test.ts` › "a inicial tem todas as fases, menos Legal, e a obra só recebe o Executivo"; "disciplina que entra recebe as mesmas fases, e a que sai leva as suas; as duas avançam a versão"; "exige ao menos uma fase por disciplina, também das que não vieram"; "exige ao menos uma fase para a obra".
- [x] **C10** `[unit]`: a prévia da árvore segue a ordem escolhida e mostra só as fases marcadas.
  - Prova: `src/core/domain/estrutura-pastas.test.ts` › "segue a ordem escolhida e mostra só as fases marcadas".
- [x] **C11** `[unit]`: matriz de `policies.ts`: só `COORDENADOR` configura disciplinas, padrão e pastas. O administrador geral não membro mantém exatamente as abas Projeto, Equipes e Membros.
  - Prova: `src/core/domain/configuracao.test.ts` › "quem configura disciplinas, padrão e pastas (C11) › %s".

## 2. Banco
- [x] **C12** `[integration]`: `UPDATE`, `DELETE` e `TRUNCATE` em `padrao_nomenclatura` são recusados pelo banco.
  - Prova: `tests/integration/nomenclatura-no-banco.test.ts` › "versões do padrão imutáveis (C12) › recusa %s".
- [x] **C13** `[integration]`: ligar fase a disciplina de outro projeto, fase inexistente ou lista de fases da obra vazia é recusado pelo banco.
  - Prova: `tests/integration/nomenclatura-no-banco.test.ts` › "a fase é uma das cinco, e a disciplina, do mesmo projeto"; "a lista de fases da obra não é vazia e só tem fases válidas".
- [x] **C14** `[integration]`: as tabelas novas têm RLS ligada, sem políticas.
  - Prova: `tests/integration/nomenclatura-no-banco.test.ts` › "têm RLS ligada, sem políticas".
- [x] **C15** `[integration]`: a migração, aplicada sobre um banco da F00 com projetos, preenche padrão, estrutura e fases iguais aos iniciais do domínio, sem alterar disciplinas, equipes nem eventos.
  - Prova: `tests/integration/nomenclatura-no-banco.test.ts` › "preenche padrão, estrutura e fases iguais aos iniciais do domínio, sem alterar o que havia"; "disciplinas além das 7, ou nenhuma, também recebem o que é delas".

## 3. Casos de Uso
- [x] **C16** `[integration]`: projeto novo nasce com as 7 disciplinas, o padrão na versão 1 e a estrutura inicial, com um só evento, `PROJETO_CRIADO`.
  - Prova: `tests/integration/disciplinas-padrao-e-pastas.test.ts` › "nasce com as 7 disciplinas, o padrão na versão 1 e a estrutura inicial, com um só evento".
- [x] **C17** `[integration]`: cadastrar várias disciplinas grava todas, com equipe e fases iniciais, e um evento por disciplina. Se uma linha falha, nenhuma é gravada.
  - Prova: `tests/integration/disciplinas-padrao-e-pastas.test.ts` › "grava todas, com equipe e fases iniciais, e um evento por disciplina"; "se uma linha falha, nenhuma é gravada".
- [x] **C18** `[integration]`: a disciplina cadastrada aparece nas escolhas da aba Equipes, na grade de Pastas e é aceita no teste de nome. A equipe definida em uma aba aparece na outra.
  - Prova: `tests/integration/disciplinas-padrao-e-pastas.test.ts` › "a cadastrada aparece em Equipes e na grade, e é aceita no teste de nome"; "a equipe definida em uma aba aparece na outra".
- [x] **C19** `[integration]`: alterar código, nome ou equipe grava um evento com os valores anterior e novo; salvar sem mudança não grava nenhum.
  - Prova: `tests/integration/disciplinas-padrao-e-pastas.test.ts` › "grava um evento com os valores anterior e novo, e nenhum sem mudança". Obs.: no evento conferido, código, nome e equipe mudam juntos.
- [x] **C20** `[integration]`: excluir remove a disciplina e as suas fases; o evento guarda código e nome.
  - Prova: `tests/integration/disciplinas-padrao-e-pastas.test.ts` › "remove a disciplina e as suas fases, e o evento guarda código e nome".
- [x] **C21** `[integration]`: mudar o padrão cria a versão seguinte e mantém a anterior intacta; salvar sem mudança não cria versão nem evento.
  - Prova: `tests/integration/disciplinas-padrao-e-pastas.test.ts` › "mudar cria a versão seguinte e mantém a anterior; não mudar não cria versão nem evento".
- [x] **C22** `[integration]`: `testarNome` usa a definição em edição, quando enviada, e não grava nada.
  - Prova: `tests/integration/disciplinas-padrao-e-pastas.test.ts` › "usa a definição em edição, quando enviada, e não grava nada (C22)".
- [x] **C23** `[integration]`: `testarNome` avisa quando a fase não está prevista para a disciplina ou quando a disciplina está sem equipe.
  - Prova: `tests/integration/disciplinas-padrao-e-pastas.test.ts` › "avisa quando a fase não está prevista ou a disciplina está sem equipe (C23)".
- [x] **C24** `[integration]`: salvar a estrutura grava ordem, fases por disciplina e fases da obra, com um evento.
  - Prova: `tests/integration/disciplinas-padrao-e-pastas.test.ts` › "grava ordem, fases por disciplina e fases da obra, com um evento (C24)".
- [x] **C25** `[integration]`: salvar padrão ou estrutura a partir de uma versão antiga devolve `CONFLITO`, sem gravar. Cadastrar ou excluir disciplina torna antiga a grade aberta antes disso.
  - Prova: `tests/integration/disciplinas-padrao-e-pastas.test.ts` › "partir de uma versão antiga é CONFLITO, sem gravar (C25)"; "cadastrar ou excluir disciplina torna antiga a grade aberta antes disso (C25)".
- [x] **C26** `[concorrencia]`: dois coordenadores salvam o padrão ao mesmo tempo: um cria a versão, e o outro recebe `CONFLITO`.
  - Prova: `tests/concorrencia/padrao-e-pastas.test.ts` › "o padrão: um cria a versão, e o outro recebe CONFLITO".

## 4. Segurança e Casos Negativos
- [x] **C27** `[integration]`: as actions novas estão na varredura da F00: sem sessão, `NAO_AUTENTICADO`; sobre projeto alheio, `NAO_ENCONTRADO`.
  - Prova: `tests/integration/actions.test.ts` › "cada uma está em exatamente uma das listas deste arquivo"; "sem sessão, ou com uma sessão inválida, as que não são públicas devolvem NAO_AUTENTICADO"; "sobre projeto alheio, as de projeto respondem o mesmo que sobre um inexistente" · `tests/integration/actions-de-configuracao.test.ts` › "são as seis novas do arquivo de Configurações (C27)".
- [x] **C28** `[integration]`: `PROJETISTA`, `OBRA`, `LEITOR` e o administrador geral não membro recebem `NEGADO` em todas as actions novas, e nada é gravado.
  - Prova: `tests/integration/disciplinas-padrao-e-pastas.test.ts` › "quem pode configurar (C28) › %s: só quem coordena; visível é NEGADO, e fora do alcance, NAO_ENCONTRADO" · `tests/integration/actions.test.ts` › "actions de projeto por papel (C40) › %s recebe NEGADO em todas, e nada é gravado" · `tests/integration/actions-de-configuracao.test.ts` › "o administrador geral que não é membro recebe NEGADO em todas, e nada é gravado (C28)".
- [x] **C29** `[integration]`: usar disciplina ou equipe de outro projeto devolve `NAO_ENCONTRADO`.
  - Prova: `tests/integration/disciplinas-padrao-e-pastas.test.ts` › "disciplina ou equipe de outro projeto é NAO_ENCONTRADO, sem gravar".

## 5. Fluxos de Usuário / UI
- [x] **C30** `[e2e]`: o coordenador cadastra três disciplinas de uma vez, uma delas por sugestão e uma já com equipe. Elas aparecem na lista, em Equipes e em Pastas, também após recarregar.
  - Prova: `tests/e2e/disciplinas.spec.ts` › "três disciplinas de uma vez, uma por sugestão e uma com equipe, chegam a Equipes e Pastas (C30)".
- [x] **C31** `[e2e]`: com um código repetido na segunda linha, o erro aparece nela, e tudo o que foi digitado permanece.
  - Prova: `tests/e2e/disciplinas.spec.ts` › "código repetido na segunda linha: o erro aparece nela, e nada do que foi digitado se perde (C31)".
- [x] **C32** `[e2e]`: disciplina sem equipe mostra o aviso; ao receber uma equipe, ele some.
  - Prova: `tests/e2e/disciplinas.spec.ts` › "o aviso de disciplina sem equipe some quando ela recebe uma, e a última da equipe não sai dela (C32)".
- [x] **C33** `[e2e]`: em Nomenclatura, testar um nome mostra o resultado de cada campo. Trocar o separador e testar de novo, sem salvar, já usa o novo.
  - Prova: `tests/e2e/nomenclatura-e-pastas.spec.ts` › "testar um nome mostra cada campo, e trocar o separador vale antes de salvar (C33)".
- [x] **C34** `[e2e]`: acrescentar um campo extra, salvar e recarregar mantém o padrão, e o exemplo da tela o mostra.
  - Prova: `tests/e2e/nomenclatura-e-pastas.spec.ts` › "um campo extra salvo continua no padrão e aparece no exemplo (C34)".
- [x] **C35** `[e2e]`: em Pastas, mudar a ordem ou uma fase atualiza a prévia. Depois de salvar e recarregar, tudo permanece.
  - Prova: `tests/e2e/nomenclatura-e-pastas.spec.ts` › "a ordem e as fases mudam a prévia na hora, e o que foi salvo permanece (C35)".
- [x] **C36** `[e2e]`: marcar Pré-executivo entre as fases que a obra recebe persiste, e a tela avisa que alcança o que já foi publicado. Desmarcar todas mostra o erro.
  - Prova: `tests/e2e/nomenclatura-e-pastas.spec.ts` › "as fases que a obra recebe persistem, com o aviso do alcance e erro se nenhuma ficar marcada (C36)".
- [ ] **C37** `[e2e]`: o coordenador vê as sete abas; os demais papéis e o administrador geral não membro recebem `404` nas três novas. Tudo é operável por teclado, com foco visível.

## 6. Descrição e pendências da F01 (2026-12-29)
- [x] **C39** `[unit]`: o padrão aceita no máximo um campo Descrição, em qualquer posição, sem lista de códigos. O padrão inicial não o tem, e continua sendo possível removê-lo.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "não vem no padrão inicial, entra em qualquer posição e pode sair"; "aparece no máximo uma vez, e nada além do tipo é guardado".
- [ ] **C40** `[unit]`: a descrição pode conter o separador, mantém maiúsculas e acentos como escritos e pode faltar. Acima de 120 caracteres ou com caractere de controle, o problema aparece no campo dela; tabulação e quebra de linha contam como espaço. Vale no fim, no início e no meio do nome.
- [x] **C41** `[unit]`: nomes que só diferem na descrição, ou em tê-la, resultam no mesmo código de documento, na mesma revisão e na mesma chave de prancha.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "a descrição não identifica nada (C41) › na posição %i, mudar ou tirar a descrição mantém documento, revisão e prancha".
- [x] **C42** `[unit]`: renomear um campo extra não muda a chave da prancha. Um campo novo nunca recebe o identificador de outro do mesmo padrão. Removido e recriado com o nome que tinha ao sair, no mesmo salvamento ou em versões seguintes, volta a ter o mesmo, ainda que tenha sido renomeado antes. Com outro nome, recebe um identificador que o projeto nunca usou.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "renomear mantém o id e a chave da prancha, e conta como mudança"; "um campo novo não recebe o id de um renomeado, em qualquer ordem"; "renomeado, removido e recriado com o último nome, volta a ter o mesmo id"; "dois campos removidos e recriados em um só salvamento não trocam de id"; "criado com um nome que o outro já não tinha ao sair, é novo"; "um campo realmente novo recebe um id que nenhuma versão usou".
- [x] **C43** `[integration]`: padrão gravado sem identificadores continua legível, e renomear um campo extra dele mantém a chave das pranchas. Identificador desconhecido enviado pelo navegador é ignorado.
  - Prova: `tests/integration/identidade-da-nomenclatura.test.ts` › "continua legível, e salvar sem mudança não cria versão"; "renomear e reordenar os campos mantém a chave das pranchas, antes e depois de salvar"; "desconhecido ou repetido, é ignorado".
- [x] **C44** `[unit]`: mais de 100 tipos, ou de 100 códigos em um campo extra, é `INVALIDO`, recusado antes de percorrer a lista. Nomes de campos que só diferem por caractere invisível ou forma de acentuação são repetidos.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "aceita 100 tipos e 100 códigos por campo extra, e recusa mais que isso sem percorrer a lista"; "limites e repetições (C44) › nomes que só diferem por %s são repetidos".
- [x] **C45** `[unit]`: só conta como extensão o que vem depois do último ponto e tem apenas letras e números, com ao menos uma letra. `R00.2` e `R00.rev 2` são recusados no campo Revisão.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "extensão do arquivo (C45) › ignora .%s"; "extensão do arquivo (C45) › %s é recusado no campo Revisão"; "só a última sai".
- [x] **C46** `[integration]`: salvar disciplina ou equipe a partir de um painel desatualizado devolve `CONFLITO`, sem gravar nem registrar evento. Vale para mudança feita na mesma aba ou na outra.
  - Prova: `tests/integration/edicao-concorrente.test.ts` › "painel de disciplina desatualizado (C46) › %s não é desfeita por quem salva só o nome"; "painel de equipe desatualizado (C46) › %s não é desfeita por quem salva só o nome".
- [x] **C47** `[e2e]`: no conflito da C46, o aviso aparece no painel, e a mudança da outra pessoa permanece após recarregar. Em Equipes, a disciplina que passou a ser de outra equipe pode ser desmarcada, e o resto do que foi preenchido permanece.
  - Prova: `tests/e2e/disciplinas.spec.ts` › "salvar o nome de uma disciplina não desfaz a troca de equipe de outra pessoa (C47)"; "depois do conflito, reabrir o painel mostra o estado atual e permite salvar (C47)"; "a disciplina que outra equipe recebeu pode ser desmarcada, e a equipe ${alvo} é salva sem ela (C47)".
- [x] **C48** `[e2e]`: em Nomenclatura e Pastas, o que se edita enquanto o salvamento está em andamento continua na tela, e salvar de novo funciona sem conflito. A versão de outra pessoa continua substituindo a tela.
  - Prova: `tests/e2e/descricao.spec.ts` › "o que se edita durante o salvamento continua na tela e é salvo em seguida, sem conflito (C48)"; "a versão que outra pessoa salva depois da minha substitui a tela (C48)" · `tests/e2e/pastas-durante-o-salvamento.spec.ts` › "o que se marca enquanto as pastas são salvas continua na tela, e salvar de novo funciona (C48)"; "a versão que outra pessoa salva logo depois da minha substitui a tela (C48)".
- [x] **C49** `[e2e]`: o coordenador acrescenta a Descrição, salva e recarrega. O teste de dois nomes com descrições diferentes mostra o mesmo documento e a mesma revisão. Removê-la e salvar volta ao padrão anterior.
  - Prova: `tests/e2e/descricao.spec.ts` › "a descrição entra no padrão, muda sem mudar o documento e pode sair (C49)".

## 7. Empresa e centro de custo (2026-12-29)
- [ ] **C50** `[unit]`: os dois são opcionais, entram no máximo uma vez cada, em qualquer posição, e têm um só código: empresa, de 2 a 10 letras maiúsculas ou números; centro de custo, de 1 a 12 dígitos. O padrão inicial não os tem, e os nomes deles são reservados.
- [x] **C51** `[unit]`: o nome do arquivo precisa trazer exatamente os códigos do padrão, com os zeros à esquerda; o erro aparece no campo e diz o código certo. Convivem com a descrição e com os campos extras.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "o nome precisa trazer exatamente os códigos do projeto, com os zeros à esquerda (C51)"; "convivem com a descrição e com campos extras, e o exemplo é um nome válido (C51)".
- [x] **C52** `[unit]`: incluir, corrigir ou tirar qualquer um deles não muda a chave da prancha.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "incluir, corrigir ou tirar os dois mantém a chave da prancha (C52)".
- [x] **C53** `[integration]`: os códigos são gravados com o padrão, corrigir um deles cria a versão seguinte, e código fora do formato é recusado no campo, sem gravar.
  - Prova: `tests/integration/identidade-da-nomenclatura.test.ts` › "os códigos são gravados com o padrão, e corrigir um deles cria outra versão"; "código fora do formato é recusado no campo dele, sem criar versão".
- [x] **C54** `[e2e]`: o coordenador acrescenta os dois, corrige um código recusado sem perder o que digitou, salva e recarrega. O teste de nome aponta código errado. Removê-los volta ao padrão anterior.
  - Prova: `tests/e2e/empresa-e-centro-de-custo.spec.ts` › "empresa e centro de custo entram antes da obra, são conferidos no nome e podem sair (C54)". Obs.: o valor que permanece é conferido no código da empresa.

## 8. Tipo opcional (2026-12-29)
- [x] **C55** `[unit]` `[integration]`: o tipo vem no padrão inicial e pode ser removido. Sem ele, o nome é lido sem esse campo, a lista de tipos salva permanece, mesmo que a enviada tenha erro, e volta a valer se ele voltar. Depois de salvar, a tela mostra a lista guardada, não a descartada.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "vem no padrão inicial; sem ele, o nome é lido e o exemplo é válido (C55)"; "ao sair, a lista salva permanece, ainda que a enviada tenha erro, e volta com o campo (C55)" · `tests/integration/identidade-da-nomenclatura.test.ts` › "sai do padrão com a lista guardada, e volta com ela" · `src/app/(sessao)/p/[projetoId]/configuracoes/nomenclatura/rascunho.test.ts` › "volta à que o servidor guardou, para a tela não mostrar um tipo que não foi salvo". Obs.: a última frase é provada em teste unitário, não na tela.
- [x] **C56** `[unit]`: sem o tipo, a chave da prancha usa disciplina, folha e campos extras. Se ele voltar, a chave volta a ser a de antes.
  - Prova: `src/core/domain/padrao-nomenclatura.test.ts` › "sem ele, disciplina, folha e extras formam a chave, que volta a ser a de antes se ele voltar (C56)".
- [x] **C57** `[e2e]`: o coordenador remove o tipo, e a lista de tipos sai da tela; salva, recarrega, testa um nome sem ele e o traz de volta, depois da fase, com a lista que tinha.
  - Prova: `tests/e2e/tipo-opcional.spec.ts` › "o tipo pode sair da nomenclatura e voltar com a lista que tinha (C57)".

## 9. Tela em campos clicáveis (2026-12-29)
- [ ] **C58** `[e2e]`: o nome aparece em campos, na ordem e com um valor de exemplo. Escolher um mostra só os ajustes dele, também em 360 px, e os obrigatórios não podem sair do nome. Um erro, ao salvar ou ao testar um nome, abre o campo em que está, que fica marcado até ser editado.
- [x] **C59** `[e2e]`: arrastar um campo ou usar os botões de ordem muda a ordem e o exemplo. Pelos botões, funciona só com o teclado. A tela avisa enquanto houver mudança não salva.
  - Prova: `tests/e2e/campos-do-nome.spec.ts` › "cada campo do nome abre só os seus ajustes, e arrastar muda a ordem (C58 e C59)" · `tests/e2e/nomenclatura-e-pastas.spec.ts` › "um campo extra salvo continua no padrão e aparece no exemplo (C34)".
- [x] **C60** `[e2e]`: um só botão adiciona campos. O menu lista apenas os que ainda não estão no nome, explica o limite de campos extras e, ao fechar, leva o foco ao que falta preencher.
  - Prova: `tests/e2e/campos-do-nome.spec.ts` › "o menu de adicionar funciona pelo teclado e explica o limite de campos extras (C60)" · `tests/e2e/empresa-e-centro-de-custo.spec.ts` › "empresa e centro de custo entram antes da obra, são conferidos no nome e podem sair (C54)" · `tests/e2e/tipo-opcional.spec.ts` › "o tipo pode sair da nomenclatura e voltar com a lista que tinha (C57)".

## 10. Critérios Não-Funcionais
- [ ] **C38** `[static]`: `typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e` e `build` terminam sem erros. Dos testes da F00, só muda a lista de abas do coordenador.

## Sem prova (2026-12-30)
- **C37:** provados as abas e o `404`. Do "tudo" pelo teclado, faltam o painel de editar disciplina e os ajustes dos demais campos do nome.
- **C38:** a segunda frase não se confirma ao pé da letra: além da lista de abas, mudaram testes da F00 em `actions.test.ts` (as seis actions novas), `celular.spec.ts` (medidas) e os que passaram a enviar `origem`. Nenhuma asserção foi afrouxada. Além disso, `test:e2e` não terminou limpo no computador (ver o C01 da F00).
- **C40:** falta a quebra de linha contar como espaço na descrição; só a tabulação é testada.
- **C50:** faltam os limites aceitos: empresa com 2 e com 10 caracteres, e centro de custo com 12 dígitos. Os recusados (1, 11 e 13) estão provados.
- **C58:** falta o "só" em 360 px: o teste vê os ajustes do campo tocado, mas não confere que os dos outros somem.

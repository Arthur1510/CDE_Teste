# Contrato de Aceitação — F01: Disciplinas, nomenclatura e fases

- **Status:** aprovado em 2026-12-28; em 2026-12-29, C39 a C49 criados, com o campo Descrição e as pendências do PR #6, e C50 a C54, com Empresa e Centro de custo; C04 revisto e C55 a C57 criados, com o Tipo opcional; C58 a C60, com a tela em campos clicáveis

> Todo critério precisa de cobertura correspondente e é verificado pelo Avaliador, em contexto isolado, antes do merge.
> Tipos: `static`, `unit`, `integration` (PGlite), `concorrencia` (PostgreSQL no CI) e `e2e` (modo local). Códigos de erro: os da F00.

## 1. Domínio / Core
- [ ] **C01** `[unit]`: código de disciplina aceita de 2 a 6 letras maiúsculas sem acento ou números e recusa o resto.
- [ ] **C02** `[unit]`: no cadastro em lote, código repetido entre as linhas ou já existente no projeto é recusado, com o campo da linha. Lote vazio ou com mais de 30 linhas é `INVALIDO`.
- [ ] **C03** `[unit]`: tirar de uma equipe a sua última disciplina, por troca ou exclusão, é `CONFLITO` com o nome da equipe.
- [ ] **C04** `[unit]`: o padrão exige obra, disciplina, fase, folha e revisão, uma vez cada, aceita o tipo no máximo uma vez e aceita até 3 extras com lista não vazia. Recusa código com o separador ou caractere inválido, código repetido na mesma lista e separador fora de `-` e `_`.
- [ ] **C05** `[unit]`: no padrão inicial, `RIA-ARQ-EX-PL-F001-R00.pdf` é válido e resulta no documento `RIA-ARQ-EX-PL-F001` e na revisão `R00`. O mesmo nome em minúsculas ou sem extensão dá o mesmo resultado.
- [ ] **C06** `[unit]`: nome com vários campos errados devolve **todos** os erros, cada um no seu campo. Com quantidade errada de campos, informa a esperada e a encontrada.
- [ ] **C07** `[unit]`: a leitura respeita ordem, separador, códigos de fase, formato da folha e campos extras alterados.
- [ ] **C08** `[unit]`: a chave da mesma prancha entre fases inclui os campos extras: `F001` do Bloco A e do Bloco B são pranchas diferentes.
- [ ] **C09** `[unit]`: cada disciplina tem ao menos uma fase, e a obra recebe ao menos uma. Disciplina nova começa com todas, menos Legal; a obra, só com Executivo.
- [ ] **C10** `[unit]`: a prévia da árvore segue a ordem escolhida e mostra só as fases marcadas.
- [ ] **C11** `[unit]`: matriz de `policies.ts`: só `COORDENADOR` configura disciplinas, padrão e pastas. O administrador geral não membro mantém exatamente as abas Projeto, Equipes e Membros.

## 2. Banco
- [ ] **C12** `[integration]`: `UPDATE`, `DELETE` e `TRUNCATE` em `padrao_nomenclatura` são recusados pelo banco.
- [ ] **C13** `[integration]`: ligar fase a disciplina de outro projeto, fase inexistente ou lista de fases da obra vazia é recusado pelo banco.
- [ ] **C14** `[integration]`: as tabelas novas têm RLS ligada, sem políticas.
- [ ] **C15** `[integration]`: a migração, aplicada sobre um banco da F00 com projetos, preenche padrão, estrutura e fases iguais aos iniciais do domínio, sem alterar disciplinas, equipes nem eventos.

## 3. Casos de Uso
- [ ] **C16** `[integration]`: projeto novo nasce com as 7 disciplinas, o padrão na versão 1 e a estrutura inicial, com um só evento, `PROJETO_CRIADO`.
- [ ] **C17** `[integration]`: cadastrar várias disciplinas grava todas, com equipe e fases iniciais, e um evento por disciplina. Se uma linha falha, nenhuma é gravada.
- [ ] **C18** `[integration]`: a disciplina cadastrada aparece nas escolhas da aba Equipes, na grade de Pastas e é aceita no teste de nome. A equipe definida em uma aba aparece na outra.
- [ ] **C19** `[integration]`: alterar código, nome ou equipe grava um evento com os valores anterior e novo; salvar sem mudança não grava nenhum.
- [ ] **C20** `[integration]`: excluir remove a disciplina e as suas fases; o evento guarda código e nome.
- [ ] **C21** `[integration]`: mudar o padrão cria a versão seguinte e mantém a anterior intacta; salvar sem mudança não cria versão nem evento.
- [ ] **C22** `[integration]`: `testarNome` usa a definição em edição, quando enviada, e não grava nada.
- [ ] **C23** `[integration]`: `testarNome` avisa quando a fase não está prevista para a disciplina ou quando a disciplina está sem equipe.
- [ ] **C24** `[integration]`: salvar a estrutura grava ordem, fases por disciplina e fases da obra, com um evento.
- [ ] **C25** `[integration]`: salvar padrão ou estrutura a partir de uma versão antiga devolve `CONFLITO`, sem gravar. Cadastrar ou excluir disciplina torna antiga a grade aberta antes disso.
- [ ] **C26** `[concorrencia]`: dois coordenadores salvam o padrão ao mesmo tempo: um cria a versão, e o outro recebe `CONFLITO`.

## 4. Segurança e Casos Negativos
- [ ] **C27** `[integration]`: as actions novas estão na varredura da F00: sem sessão, `NAO_AUTENTICADO`; sobre projeto alheio, `NAO_ENCONTRADO`.
- [ ] **C28** `[integration]`: `PROJETISTA`, `OBRA`, `LEITOR` e o administrador geral não membro recebem `NEGADO` em todas as actions novas, e nada é gravado.
- [ ] **C29** `[integration]`: usar disciplina ou equipe de outro projeto devolve `NAO_ENCONTRADO`.

## 5. Fluxos de Usuário / UI
- [ ] **C30** `[e2e]`: o coordenador cadastra três disciplinas de uma vez, uma delas por sugestão e uma já com equipe. Elas aparecem na lista, em Equipes e em Pastas, também após recarregar.
- [ ] **C31** `[e2e]`: com um código repetido na segunda linha, o erro aparece nela, e tudo o que foi digitado permanece.
- [ ] **C32** `[e2e]`: disciplina sem equipe mostra o aviso; ao receber uma equipe, ele some.
- [ ] **C33** `[e2e]`: em Nomenclatura, testar um nome mostra o resultado de cada campo. Trocar o separador e testar de novo, sem salvar, já usa o novo.
- [ ] **C34** `[e2e]`: acrescentar um campo extra, salvar e recarregar mantém o padrão, e o exemplo da tela o mostra.
- [ ] **C35** `[e2e]`: em Pastas, mudar a ordem ou uma fase atualiza a prévia. Depois de salvar e recarregar, tudo permanece.
- [ ] **C36** `[e2e]`: marcar Pré-executivo entre as fases que a obra recebe persiste, e a tela avisa que alcança o que já foi publicado. Desmarcar todas mostra o erro.
- [ ] **C37** `[e2e]`: o coordenador vê as sete abas; os demais papéis e o administrador geral não membro recebem `404` nas três novas. Tudo é operável por teclado, com foco visível.

## 6. Descrição e pendências da F01 (2026-12-29)
- [ ] **C39** `[unit]`: o padrão aceita no máximo um campo Descrição, em qualquer posição, sem lista de códigos. O padrão inicial não o tem, e continua sendo possível removê-lo.
- [ ] **C40** `[unit]`: a descrição pode conter o separador, mantém maiúsculas e acentos como escritos e pode faltar. Acima de 120 caracteres ou com caractere de controle, o problema aparece no campo dela; tabulação e quebra de linha contam como espaço. Vale no fim, no início e no meio do nome.
- [ ] **C41** `[unit]`: nomes que só diferem na descrição, ou em tê-la, resultam no mesmo código de documento, na mesma revisão e na mesma chave de prancha.
- [ ] **C42** `[unit]`: renomear um campo extra não muda a chave da prancha. Um campo novo nunca recebe o identificador de outro do mesmo padrão. Removido e recriado com o nome que tinha ao sair, no mesmo salvamento ou em versões seguintes, volta a ter o mesmo, ainda que tenha sido renomeado antes. Com outro nome, recebe um identificador que o projeto nunca usou.
- [ ] **C43** `[integration]`: padrão gravado sem identificadores continua legível, e renomear um campo extra dele mantém a chave das pranchas. Identificador desconhecido enviado pelo navegador é ignorado.
- [ ] **C44** `[unit]`: mais de 100 tipos, ou de 100 códigos em um campo extra, é `INVALIDO`, recusado antes de percorrer a lista. Nomes de campos que só diferem por caractere invisível ou forma de acentuação são repetidos.
- [ ] **C45** `[unit]`: só conta como extensão o que vem depois do último ponto e tem apenas letras e números, com ao menos uma letra. `R00.2` e `R00.rev 2` são recusados no campo Revisão.
- [ ] **C46** `[integration]`: salvar disciplina ou equipe a partir de um painel desatualizado devolve `CONFLITO`, sem gravar nem registrar evento. Vale para mudança feita na mesma aba ou na outra.
- [ ] **C47** `[e2e]`: no conflito da C46, o aviso aparece no painel, e a mudança da outra pessoa permanece após recarregar. Em Equipes, a disciplina que passou a ser de outra equipe pode ser desmarcada, e o resto do que foi preenchido permanece.
- [ ] **C48** `[e2e]`: em Nomenclatura e Pastas, o que se edita enquanto o salvamento está em andamento continua na tela, e salvar de novo funciona sem conflito. A versão de outra pessoa continua substituindo a tela.
- [ ] **C49** `[e2e]`: o coordenador acrescenta a Descrição, salva e recarrega. O teste de dois nomes com descrições diferentes mostra o mesmo documento e a mesma revisão. Removê-la e salvar volta ao padrão anterior.

## 7. Empresa e centro de custo (2026-12-29)
- [ ] **C50** `[unit]`: os dois são opcionais, entram no máximo uma vez cada, em qualquer posição, e têm um só código: empresa, de 2 a 10 letras maiúsculas ou números; centro de custo, de 1 a 12 dígitos. O padrão inicial não os tem, e os nomes deles são reservados.
- [ ] **C51** `[unit]`: o nome do arquivo precisa trazer exatamente os códigos do padrão, com os zeros à esquerda; o erro aparece no campo e diz o código certo. Convivem com a descrição e com os campos extras.
- [ ] **C52** `[unit]`: incluir, corrigir ou tirar qualquer um deles não muda a chave da prancha.
- [ ] **C53** `[integration]`: os códigos são gravados com o padrão, corrigir um deles cria a versão seguinte, e código fora do formato é recusado no campo, sem gravar.
- [ ] **C54** `[e2e]`: o coordenador acrescenta os dois, corrige um código recusado sem perder o que digitou, salva e recarrega. O teste de nome aponta código errado. Removê-los volta ao padrão anterior.

## 8. Tipo opcional (2026-12-29)
- [ ] **C55** `[unit]` `[integration]`: o tipo vem no padrão inicial e pode ser removido. Sem ele, o nome é lido sem esse campo, a lista de tipos salva permanece, mesmo que a enviada tenha erro, e volta a valer se ele voltar. Depois de salvar, a tela mostra a lista guardada, não a descartada.
- [ ] **C56** `[unit]`: sem o tipo, a chave da prancha usa disciplina, folha e campos extras. Se ele voltar, a chave volta a ser a de antes.
- [ ] **C57** `[e2e]`: o coordenador remove o tipo, e a lista de tipos sai da tela; salva, recarrega, testa um nome sem ele e o traz de volta, depois da fase, com a lista que tinha.

## 9. Tela em campos clicáveis (2026-12-29)
- [ ] **C58** `[e2e]`: o nome aparece em campos, na ordem e com um valor de exemplo. Escolher um mostra só os ajustes dele, também em 360 px, e os obrigatórios não podem sair do nome. Um erro, ao salvar ou ao testar um nome, abre o campo em que está, que fica marcado até ser editado.
- [ ] **C59** `[e2e]`: arrastar um campo ou usar os botões de ordem muda a ordem e o exemplo. Pelos botões, funciona só com o teclado. A tela avisa enquanto houver mudança não salva.
- [ ] **C60** `[e2e]`: um só botão adiciona campos. O menu lista apenas os que ainda não estão no nome, explica o limite de campos extras e, ao fechar, leva o foco ao que falta preencher.

## 10. Critérios Não-Funcionais
- [ ] **C38** `[static]`: `typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e` e `build` terminam sem erros. Dos testes da F00, só muda a lista de abas do coordenador.

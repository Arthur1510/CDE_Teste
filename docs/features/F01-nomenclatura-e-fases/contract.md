# Contrato de Aceitação — F01: Disciplinas, nomenclatura e fases

- **Status:** aprovado em 2026-12-28

> Todo critério precisa de cobertura correspCondente e é verificado pelo Avaliador, em contexto isolado, antes do merge.
> Tipos: `static`, `unit`, `integration` (PGlite), `concorrencia` (PostgreSQL no CI) e `e2e` (modo local). Códigos de erro: os da F00.

## 1. Domínio / Core
- [ ] **C01** `[unit]`: código de disciplina aceita de 2 a 6 letras maiúsculas sem acento ou números e recusa o resto.
- [ ] **C02** `[unit]`: no cadastro em lote, código repetido entre as linhas ou já existente no projeto é recusado, com o campo da linha. Lote vazio ou com mais de 30 linhas é `INVALIDO`.
- [ ] **C03** `[unit]`: tirar de uma equipe a sua última disciplina, por troca ou exclusão, é `CONFLITO` com o nome da equipe.
- [ ] **C04** `[unit]`: o padrão exige os seis campos, uma vez cada, e aceita até 3 extras com lista não vazia. Recusa código com o separador ou caractere inválido, código repetido na mesma lista e separador fora de `-` e `_`.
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

## 6. Critérios Não-Funcionais
- [ ] **C38** `[static]`: `typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e` e `build` terminam sem erros. Dos testes da F00, só muda a lista de abas do coordenador.

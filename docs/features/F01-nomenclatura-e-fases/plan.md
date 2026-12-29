# Plano de Implementação — F01: Disciplinas, nomenclatura e fases

> Um estágio por sessão, na branch `feat/f01-nomenclatura`, criada a partir de `docs/spec-f01`, que traz esta spec. Cada um termina com `typecheck`, `lint` e os testes afetados verdes. Nada aqui depende da nuvem.

## Estágio 1 — Domínio
- [x] Fases, regras de disciplina, padrão de nomes e estrutura de pastas.
- [x] `lerNomeDeArquivo` e prévia da árvore. Escrever os testes da leitura antes do código.
- [x] Política nova, abas e eventos.
- [x] **Checkpoint:** C01 a C11, com testes unitários.

## Estágio 2 — Banco
- [x] Schema, migração, trigger e preenchimento dos projetos existentes.
- [x] Testar a migração sobre um banco da F00 já semeado, não só sobre um vazio.
- [x] Métodos do repositório e tradução do código repetido.
- [x] **Checkpoint:** C12 a C15.

## Estágio 3 — Casos de uso e actions
- [x] Projeto novo nasce com padrão e estrutura.
- [x] Disciplinas, padrão, teste de nome, estrutura e a leitura das três abas.
- [x] Actions finas; conferir que entram sozinhas na varredura de segurança da F00.
- [x] **Checkpoint:** C16 a C29. O teste do C26 está escrito, mas ainda não rodou em um PostgreSQL real; isso fica para o CI.

## Estágio 4 — Aba Disciplinas
- [x] Conferir as telas do Paper, se disponíveis, e registrar divergências antes de codificar. O arquivo tem só a tela 13, Pastas; nada de Disciplinas nem Nomenclatura. O limite diário do Paper impediu abri-la: seguiu-se o protótipo, e a comparação com ela fica pendente (ver `docs/prototipos/paper/README.md`).
- [x] Lista, painel e cadastro de várias, com sugestões e erro na linha.
- [x] Atalho na aba Equipes.
- [x] **Checkpoint:** C30 a C32.

## Estágio 5 — Abas Nomenclatura e Pastas
- [x] Editor do padrão com teste de nome.
- [x] Ordem, grade, fases da obra e `ArvorePastas`.
- [x] **Checkpoint:** C33 a C37 e `npm run build` limpo.

## Estágio 6 — Validação isolada
- [ ] Avaliador em contexto limpo: suíte completa, `contract.md` e `REVIEW.md`.
- [ ] Registrar os itens de Back-Propagation.
- [ ] **Checkpoint:** C38.

## Estágio 7 — Descrição e pendências (branch `fix/pendencias-f01`)
- [x] Campo Descrição, identificador dos campos extras, limites e extensão.
- [x] Conflito em Disciplinas e Equipes; rascunho mantido em Nomenclatura e Pastas.
- [x] **Checkpoint:** C39 a C49, com avaliador isolado.

## Estágio 8 — Empresa e centro de custo (mesma branch)
- [x] Campos de código único no domínio, na tela e no teste de nome.
- [x] **Checkpoint:** C50 a C54, com avaliador isolado.

## Estágio 9 — Tipo opcional (mesma branch)
- [x] Domínio, tela e teste de nome sem o tipo.
- [x] **Checkpoint:** C55 a C57, com avaliador isolado.

## Estágio 10 — Tela em campos clicáveis (mesma branch)
- [x] Campos do nome, ajustes do campo aberto e menu de adicionar.
- [x] **Checkpoint:** C58 a C60, com revisão visual e avaliador isolado.

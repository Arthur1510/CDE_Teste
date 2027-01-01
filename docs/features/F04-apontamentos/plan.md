# Plano de Implementação — F04: Apontamentos por revisão e por disciplina

> Etapas curtas desenhadas para rodar dentro da **Smart Zone**. Cada subetapa termina com `npm run typecheck`, `npm run lint` e os testes afetados verdes. Testes antes ou junto do código; nunca altere testes existentes para forçar passagem sem justificativa explícita no PR.

## Estágio 1 — Documentação, Domínio e Regras Puras
- [ ] **1a.** Atualizar `docs/PRD.md`, `docs/ARCHITECTURE.md` e `docs/design-system.md` conforme as decisões aprovadas na spec (apontamento avulso com vínculo posterior, visibilidade por equipes selecionáveis, visão Kanban e parâmetros de URL).
- [ ] **1b.** Criar `src/core/domain/apontamento.ts` (discriminated union `PROJETO` \| `RFI`, `VisibilidadeDoApontamento` em 3 modos, `PosicaoNaPrancha`, `ComentarioDeApontamento`, `ImagemDeApontamento`, `EnvioDeImagem`, vínculo posterior de prancha, transições de status, `estaEmAberto`/`estaVencido`, lista padrão de pavimentos e chaves de storage de imagens) e `fasesAnteriores` em `fase.ts`.
- [ ] **1c.** Implementar `escopoDeApontamentos`, `podeVerApontamento` e `podeVerPosicaoNaPrancha` em `visibilidade.ts`, mais as políticas (`podeGerirVisibilidade`, etc.) e `allowedActionsDoApontamento` em `policies.ts`.
- [ ] **1d.** Acrescentar destinos de apontamento (`RESOLVER` e `LIBERAR_VISIBILIDADE` com equipes) em `submissao.ts`, os 10 tipos de `EventoDeApontamento` em `eventos.ts`, o grupo `APONTAMENTOS` e descritores exaustivos em `auditoria.ts`, e `"APONTAMENTOS"` em `menu.ts`.
- [ ] **Checkpoint:** C01 a C14 (`npm run test:unit`, `typecheck`, `lint` com fronteira Clean Arch verde).

## Estágio 2 — Banco de Dados, Storage e Repositório
- [ ] **2a.** Criar `src/infra/db/schema/f04-apontamentos.ts` (incluindo `apontamento_equipe_visivel` e `UNIQUE (projeto_id, disciplina_id, id)` em `documento`) e gerar migração SQL com CHECKs da discriminated union, FKs compostas, índices e triggers de imutabilidade.
- [ ] **2b.** Implementar `escopoDeApontamentosEmSql` em `src/infra/db/escopo-em-sql.ts` (com `EXISTS` em `apontamento_equipe_visivel`), a porta `IApontamentoRepository` e sua implementação Drizzle em `src/infra/db/repositorios/apontamento-repository.ts`, conectando no `UnitOfWork`.
- [ ] **2c.** Estender `IStorageGateway` para chaves de imagem, incluir `IMAGEM_TAMANHO_MAXIMO_MB` em `config.ts`, somar imagens/reservas em `espacoEmUso`, resolver nomes de apontamentos na auditoria e atualizar `src/infra/scripts/semear.mts` (com apontamentos avulsos, em prancha, internos, por equipes específicas e para todas).
- [ ] **Checkpoint:** C15 a C17 + teste de equivalência entre `podeVerApontamento` e `escopoDeApontamentosEmSql` (`npm run test:integration`).

## Estágio 3 — Casos de Uso e Integrações com F02 e F03
- [ ] **3a.** Implementar casos de uso de escrita e leitura de apontamentos (`criar`, `atualizar`, `vincularPrancha`, `alterarVisibilidade`, `alterarStatus`, `reabrir`, `comentar`, `listar`, `abrir`, `prepararNovo`, `contarPendentes`).
- [ ] **3b.** Implementar upload em 2 fases e remoção de imagens (`iniciarEnvioImagem`, `confirmarEnvioImagem`, `removerImagemApontamento`), validando formato, limites e cota global.
- [ ] **3c.** Integrar com F02 e F03: propagação de fase em `confirmarEnvio`, destinos (incluindo seleção de equipes) em `pedirAprovacao` e aplicação atômica não bloqueante em `aprovarPedido`, alertas em `prepararDecisao`/`listarFila`, aba em `abrirDocumento`, contadores em `abrirProjeto`/`listarMeusProjetos` e auditoria em `consultarAuditoria`.
- [ ] **3d.** Executar matriz completa de acesso/isolamento por papel (incluindo `INTERNO`, `EQUIPES_SELECIONADAS`, `TODAS_EQUIPES`, liberação de pasta `WIP`, outra equipe, `OBRA`, `LEITOR` e `adminGeral` não membro).
- [ ] **Checkpoint:** C18 a C36 (`npm run test:integration`).

## Estágio 4 — Tela Geral de Apontamentos (`Cards`, `Tabela`, `Kanban`) e Inspetor
- [ ] **4a.** Criar Server Actions finas com validação Zod em `src/app/(sessao)/p/[projetoId]/apontamentos/actions.ts` e loader da tela com sincronização de URL (`endereco.ts`, `tela.ts`).
- [ ] **4b.** Criar componentes de domínio: `ApontamentoStatusBadge`, `SeletorDeEquipesVisiveis`, `ApontamentoCard`, `GaleriaDeImagens` (com lightbox e teclado), `ApontamentoDetalhe` (com linha "Quem vê", gestão de equipes, vínculo posterior de prancha, comentários, edição e `ActionBar`) e `ApontamentoForm` (modo avulso ou com prancha, `Ctrl+V`, upload em 2 fases, pavimentos sugeridos e "Criar e adicionar outro").
- [ ] **4c.** Montar a página `/p/[projetoId]/apontamentos` com alternância `Cards` \| `Tabela` \| `Kanban` (lembrada no navegador e refletida na URL), filtros (status, **disciplina**, prioridade, responsável, visibilidade, vínculo de prancha, busca), os 4 estados (Loading, Empty, Error, Populated) e drag-and-drop/teclado no Kanban respeitando `allowedActions`.
- [ ] **4d.** Conectar contador de Apontamentos no menu lateral, resumo em `Meus projetos` e atualizar tabela de `Permissões`.
- [ ] **Checkpoint:** `npm run build` limpo + testes de componentes e rotas verdes.

## Estágio 5 — Página do Documento (Marcas no PDF) e Integração com Aprovações
- [ ] **5a.** Estender `leitor-de-pdf.ts` e `PranchaViewer.tsx` com a camada de pinos (`PosicaoNaPrancha`), destaque bidirecional pino ↔ apontamento e modo opcional de clicar na prancha para posicionar (na criação ou ao adicionar pino depois).
- [ ] **5b.** Implementar a aba **Apontamentos** no painel da Página do documento (`?rev=&aba=apontamentos&apontamento=`) e no inspetor da tela `Documentos` (ausente para `OBRA` e `LEITOR`).
- [ ] **5c.** Atualizar o painel `Pedir aprovação` com os blocos de destino por apontamento em aberto (incluindo seletor de equipes e responsável ao liberar visibilidade) e a mesa de `Aprovações` (`Pedidos`, `Publicar` e resumo do lote) com o alerta não bloqueante de apontamentos em aberto.
- [ ] **Checkpoint:** `npm run build` limpo + verificação manual em modo local.

## Estágio 6 — Validação Isolada (Evaluator) e Revisão Visual
- [ ] **6a.** Escrever e executar testes E2E (Playwright) cobrindo todos os fluxos de `contract.md` (C37 a C50), incluindo apontamento avulso, vínculo posterior de prancha + pino, gestão de equipes visíveis, Cards/Tabela/Kanban, filtro por disciplina, upload `Ctrl+V`, destinos no pedido/aprovação e visibilidade por papel.
- [ ] **6b.** Rodar `/revisar-frontend` nas telas afetadas (`apontamentos`, `documentos/[id]`, `aprovacoes`) em múltiplas larguras e executar revisão isolada contra `contract.md` e `REVIEW.md`.
- [ ] **6c.** Confirmar aprovação do Arthur antes de aplicar migração na nuvem ou realizar merge na `main`.
- [ ] **Checkpoint:** C51 verde (`typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e`, `build`).

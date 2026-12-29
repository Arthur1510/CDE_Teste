---
name: implement-evaluate
description: Orquestra a implementação e avaliação isolada de uma feature (ex.: /implement-evaluate F01) usando subagentes separados para evitar viés e preservar a Smart Zone.
---

# Implement & Evaluate (Subagentes Isolados + Back-Propagation)

## Objetivo
Executar uma feature já especificada em `docs/features/<ID>-<slug>/` garantindo separação rígida entre **quem codifica** e **quem avalia/testa**.

## Pré-requisitos Obrigatórios
1. Verificar que existem `spec.md`, `plan.md` e `contract.md` da feature. Se não existirem, pare e peça `/spec-writer <ID>`.
2. Verificar a branch/worktree atual (`git branch --show-current`). **Nunca implemente diretamente na `main`** — alerte ou crie uma branch/worktree dedicada.

## Fluxo de Execução

### Fase 1 — Subagente Implementador (Coder)
Lance um subagente (ou execute em contexto limpo focado) com acesso APENAS a:
- `CLAUDE.md`
- `docs/features/<ID>-<slug>/{spec.md, plan.md, contract.md}`
- Arquivos de código estritamente listados em `spec.md`.

Instruções para o Implementador:
1. Siga rigorosamente os estágios do `plan.md`.
2. Respeite as fronteiras de Clean Architecture (`src/core/` 100% puro).
3. Escreva testes unitários para regras puras de `src/core/` (Pirâmide Invertida).
4. Rode `typecheck`, `lint` e `test:unit` ao fim de cada estágio.
5. **Não altere `contract.md`** e **não enfraqueça testes existentes** para forçar passagem.

### Fase 2 — Subagente Avaliador (Evaluator — Contexto Limpo!)
Assim que o Implementador concluir, lance um **novo subagente com contexto totalmente separado** (sem histórico de conversa do Implementador).

Entregue ao Avaliador apenas:
- `docs/features/<ID>-<slug>/contract.md`
- `REVIEW.md`
- O `git diff` da branch atual contra a `main`.

Instruções para o Avaliador (papel estritamente crítico — **não edita código de produção**):
1. Verifique se todos os critérios `C01..CN` do `contract.md` foram atendidos.
2. Escreva ou valide testes automatizados de integração e **Playwright E2E** cobrindo os fluxos críticos e os casos negativos de segurança (ex.: `403`, limites de tamanho, transições proibidas).
3. Rode a suíte completa de verificação: `typecheck`, `lint`, `test:unit`, `test:e2e` e `build`.
4. Audite o `git diff` contra cada item de `REVIEW.md` (vazamento de infra no `core`, lógica de RBAC na UI, código morto, secrets).
5. Se a feature muda telas, confira se elas estão em `tests/revisao-visual/capturar.spec.ts` e siga `/revisar-frontend`. Achado Alto reprova.
6. Produza um relatório objetivo: **APROVADO** ou **REPROVADO** (listando exatamente qual `Cxx` ou regra do `REVIEW.md` falhou e o stack trace).

### Fase 3 — Loop de Correção (máx. 2 ciclos)
- Se **REPROVADO**: envie apenas o relatório do Avaliador de volta ao Implementador para corrigir a causa raiz e rode o Avaliador novamente.
- Se falhar após 2 ciclos: **pare e escale para o humano** (sinal de spec ambígua ou erro arquitetural — não entre em loop infinito de prompts).

### Fase 4 — Checklist de Back-Propagation (Obrigatório no encerramento)
Ao final, apresente ao usuário:
1. Resumo da entrega + classificação de **Blast Radius** (destacando se exige revisão humana obrigatória).
2. **Sugestões de Back-Propagation:** qualquer erro recorrente ou pegadinha encontrada durante a sessão que deva virar:
   - nova regra de ESLint / TypeScript;
   - novo teste de regressão;
   - ajuste no hook `.claude/settings.json`;
   - ou remoção de regra redundante em `.md`.

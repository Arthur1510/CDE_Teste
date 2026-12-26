# Plano de Implementação — [FXX: Nome da Feature]

> Etapas curtas desenhadas para rodar dentro da **Smart Zone**. Não cole código aqui; foque na sequência lógica e nos checkpoints de verificação.

## Estágio 1 — Core e Regras Puras
- [ ] Criar/atualizar entidades, VOs e políticas em `src/core/domain/`.
- [ ] Definir/atualizar portas em `src/core/ports/`.
- [ ] Implementar casos de uso em `src/core/use-cases/`.
- [ ] **Checkpoint:** testes unitários do core passando + `typecheck` + `lint` (fronteira Clean Arch verde).

## Estágio 2 — Infraestrutura e Persistência
- [ ] Atualizar schema/migração do banco (se aplicável).
- [ ] Implementar adapters em `src/infra/` e conectar no `container.ts`.
- [ ] **Checkpoint:** migração aplicada no ambiente local + testes de integração do adapter passando.

## Estágio 3 — Camada de Entrega (`src/app/`)
- [ ] Criar Server Actions / Route Handlers finos com validação Zod e resolução de sessão.
- [ ] Retornar `allowedActions` calculados pelo `core/`.
- [ ] **Checkpoint:** testes de contrato de API/Actions (incluindo casos `401`/`403`/`400`) passando.

## Estágio 4 — Interface (`src/components/` e páginas)
- [ ] Implementar componentes de domínio seguindo `docs/design-system.md`.
- [ ] Cobrir os 4 estados (Loading, Empty, Error, Populated) e sincronização de URL.
- [ ] **Checkpoint:** `npm run build` limpo.

## Estágio 5 — Validação Isolada (Evaluator)
- [ ] Executar testes E2E (Playwright) cobrindo os fluxos críticos de `contract.md`.
- [ ] Rodar revisão contra `REVIEW.md` e registrar itens de Back-Propagation.

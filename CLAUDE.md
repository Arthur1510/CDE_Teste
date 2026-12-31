# Guia do Projeto (CLAUDE.md)

> **Princípio de Registro Único:** este arquivo contém apenas fatos permanentes e ponteiros. Nunca duplique aqui regras que já existem no TypeScript, ESLint, `docs/ARCHITECTURE.md` ou `docs/design-system.md`.

## 1. Stack e Comandos Oficiais
<!-- Preencha com os comandos reais do projeto -->
- **Stack:** TypeScript, Next.js (App Router), Tailwind CSS + shadcn/ui, PostgreSQL no Supabase (Drizzle), Supabase Auth, Storage Cloudflare R2. Modo local sem nuvem nem Docker: `APP_RUNTIME=local` (ADR-003).
- **Dev:** `npm run dev`
- **Typecheck:** `npm run typecheck`
- **Lint:** `npm run lint`
- **Testes Core (rápidos):** `npm run test:unit`
- **Testes de Integração (PGlite):** `npm run test:integration`
- **Testes E2E (Playwright):** `npm run test:e2e`
- **Build:** `npm run build`

## 2. Fontes de Verdade (Ler sob demanda, não carregar tudo de uma vez)
- **Escopo e Ondas:** `docs/PRD.md`
- **Arquitetura, Portas, Infra e Blast Radius:** `docs/ARCHITECTURE.md`
- **Padrões Visuais e Componentes:** `docs/design-system.md`
- **Feature atual:** `docs/features/FXX-*/{spec,plan,contract}.md`
- **Checklist de PR:** `REVIEW.md`

## 3. Regras Inegociáveis de Engenharia
1. **Clean Architecture Pragmática:** `src/core/` é 100% TypeScript puro (zero imports de `next/*`, `@supabase/*`, ORM, `src/infra/*` ou `src/app/*`). Respeite o sensor do ESLint.
2. **Restrições de Infra (Serverless):** nunca envie arquivos binários por Route Handlers ou Server Actions (limite de payload da Vercel). Todo upload usa fluxo em 2 fases com URL assinada via `IStorageGateway`.
3. **Autorização no Servidor:** a UI nunca decide permissão por papel (`role === ...`); componentes React apenas consomem `allowedActions` calculado no servidor via `src/core/domain/policies.ts`.
4. **Sem Prolixidade de Comentários:** prefira tipos fortes e nomes descritivos de funções. Só comente o *porquê* de decisões não óbvias, nunca o *o quê*.
5. **Pirâmide de Testes Invertida:**
   - Unitários: obrigatórios para regras puras em `src/core/domain/` e casos de uso críticos.
   - Integração/E2E (Playwright): prioritários para fluxos de ponta a ponta definidos no `contract.md`.
   - Proibido alterar testes existentes para "forçar" uma implementação quebrada a passar.

## 4. Workflow Obrigatório
- Nunca implemente uma feature sem `spec.md`, `plan.md` e `contract.md` aprovados.
- Trabalhe em sessões curtas focadas em uma etapa do `plan.md`.
- **Produção só com autorização do Arthur:** migração na nuvem, merge na `main` (que publica o site) e publicação. `npm run db:migrar` com o `.env.local` atua no banco de produção; agentes usam só o banco local ou de teste e repassam esta regra aos subagentes.
- Ao encerrar qualquer alteração, garanta que `typecheck`, `lint` e os testes afetados estejam verdes.

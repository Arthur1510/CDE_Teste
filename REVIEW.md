# Checklist de Revisão de PR (REVIEW.md)

> Lido pelo `/code-review` (Claude Code) e por revisores *cross-model* (ex.: GitHub Copilot / OpenAI) no Pull Request.

## 1. Conformidade com o Contrato (SDD)
- [ ] Todos os critérios (`C01..CN`) de `docs/features/FXX-*/contract.md` foram implementados sem omissões silenciosas.
- [ ] Existe pelo menos um teste automatizado (Core, API ou Playwright E2E) cobrindo cada critério crítico do contrato.
- [ ] Nenhum teste anterior foi enfraquecido, comentado ou alterado apenas para passar.

## 2. Fronteiras de Clean Architecture
- [ ] Nenhum arquivo em `src/core/` importa Next.js (`next/*`), SDKs de nuvem (`@supabase/*`), ORM (`@prisma/*`, `drizzle-orm`) ou arquivos de `src/infra/` e `src/app/`.
- [ ] Route Handlers e Server Actions em `src/app/` são finos (validam sessão + schema Zod, chamam 1 Use Case e retornam resposta), sem lógica de negócio embutida.
- [ ] A UI em `src/components/` não contém lógica de RBAC/regras de negócio; consome apenas `allowedActions` vindos do servidor.

## 3. Segurança e Restrições de Infra (Vercel + Supabase / S3)
- [ ] Toda rota e Server Action valida autenticação e permissão no escopo correto (ex.: `projectId` / tenant).
- [ ] Nenhum upload de arquivo trafega pelo servidor Next.js (evitando erro `413` > 4.5 MB na Vercel); uploads usam Signed URL direta + confirmação.
- [ ] Chaves privilegiadas (`SUPABASE_SERVICE_ROLE_KEY`, tokens S3) nunca aparecem com prefixo `NEXT_PUBLIC_` ou em arquivos `"use client"`.
- [ ] Buckets permanecem privados e downloads usam URLs assinadas com expiração curta.
- [ ] Sem SQL concatenado, sem dados sensíveis em logs e sem código morto/imports não utilizados.

## 4. Risco e Deriva Arquitetural (Blast Radius)
- [ ] **Blast Radius classificado no PR:** Baixo (1), Médio (3) ou Alto (5).
- [ ] Se **Alto (5)** (RBAC, máquina de estados, imutabilidade, schema de banco, auth): **revisão humana obrigatória** nas decisões arquiteturais antes do merge.
- [ ] O PR resolve a causa raiz (não cria endpoints/atalhos ad-hoc que quebram o padrão do projeto — *Architectural Drift*).
- [ ] **Visual Drift:** novos componentes de UI seguem os tokens e padrões de `docs/design-system.md` (sem cores hardcoded de status).
- [ ] **Telas conferidas:** se o PR muda telas, `/revisar-frontend` foi executado e não restou achado Alto.

## 5. Back-Propagation
- [ ] Algum bug encontrado nesta revisão pode virar uma regra de ESLint, teste de regressão ou ajuste em `.claude/settings.json`? Se sim, registrar no PR.

# Arquitetura de Desenvolvimento — [Nome do Produto]

> Documento vivo de decisões estruturais. Mantém o núcleo de negócio agnóstico de infraestrutura sem gerar overengineering.

---

## 1. Visão de Camadas (Clean Architecture Pragmática)

```text
src/
├── core/                 # 100% TypeScript puro (ZERO imports de Next, ORM ou Cloud SDK)
│   ├── domain/           # Entidades, Value Objects, Políticas Puras (RBAC/Estados), Erros
│   ├── ports/            # Interfaces (Repositories e Gateways)
│   └── use-cases/        # Orquestração das regras de negócio
├── infra/                # Implementações concretas (DB, Storage, Auth, Composition Root)
├── components/
│   ├── ui/               # Primitivas genéricas (ex.: shadcn/ui)
│   └── domain/           # Componentes de domínio (consomem apenas tipos puros + ui/)
└── app/                  # Camada Next.js (App Router, Server Components, Server Actions finas)
```

### Regra de Dependência (Garantida por ESLint)
- `app/` → pode importar `components/`, `infra/container`, `core/`
- `components/` → pode importar `ui/` e **apenas tipos** de `core/domain/` (proibido importar `infra/`)
- `infra/` → implementa interfaces de `core/ports/`
- `core/` → **não importa nenhuma outra camada nem bibliotecas externas de infra**

---

## 2. Entidades, Value Objects e Políticas (`src/core/domain/`)

| Elemento | Tipo | Responsabilidade / Invariantes |
| :--- | :--- | :--- |
| `EntityA` | Entidade | ... |
| `ValueObjectA` | Value Object | ... |
| `policies.ts` | Política Pura | Matriz RBAC, máquina de estados e cálculo de `allowedActions` |

---

## 3. Portas e Adapters (`src/core/ports/` ↔ `src/infra/`)

| Porta (`src/core/ports/`) | Métodos Principais | Adapter MVP (`src/infra/`) | Futuro Adapter (pós-MVP) |
| :--- | :--- | :--- | :--- |
| `IStorageGateway` | `createUploadTicket`, `verifyObjectExists`, `createDownloadUrl` | `SupabaseStorageAdapter` | `R2StorageAdapter` / `S3Adapter` |
| `IAuthProvider` | `getCurrentUser` (usado na borda `app/`) | `SupabaseAuthAdapter` | `ClerkAdapter` / `NextAuth` |
| `I[Entity]Repository` | Métodos orientados a domínio (incluindo operações atômicas) | `Prisma[Entity]Repo` | Qualquer banco SQL |

---

## 4. Restrições de Infraestrutura e Contornos Arquiteturais

| Restrição | Origem | Solução Arquitetural (Agnóstica) |
| :--- | :--- | :--- |
| Payload máx. 4,5 MB | Vercel Serverless Functions | Upload em 2 fases via `UploadTicket` (PUT direto do browser ao Storage) |
| Limite 50 MB/arquivo e 1 GB total | Supabase Storage Free | `StoragePolicy` injetada por `.env`; validação no client + servidor + confirmação |
| Conexões concorrentes Serverless | Vercel + Postgres Nano | `DATABASE_URL` no Transaction Pooler + `DIRECT_URL` exclusivo para migrações |
| Ambientes paralelos (`worktree`) | 2 projetos max no Supabase Free | Desenvolvimento e E2E rodam em Docker/Supabase CLI local com portas configuráveis |

---

## 5. Matriz de Blast Radius e Governança de IA

| Blast Radius | Módulos / Mudanças | Modelo Sugerido | Revisão Humana |
| :--- | :--- | :--- | :--- |
| **Alto (5)** | RBAC, máquina de estados, imutabilidade, auth, migrações de banco, storage security | Opus (spec) + Sonnet (código) | **Obrigatória** na `spec.md` e no PR |
| **Médio (3)** | Novos endpoints, filtros complexos, logs, hooks de integração | Sonnet | Amostragem no `contract.md` + CI verde |
| **Baixo (1)** | Ajustes visuais, badges, textos, componentes de apresentação simples | Haiku / Sonnet | Merge direto com CI + Cross-Model Review |

---

## 6. ADRs (Registro Curto de Decisões Arquiteturais)

### ADR-001: [Título da Decisão]
- **Contexto:** ...
- **Decisão:** ...
- **Alternativas descartadas:** ...
- **Trade-off aceito:** ...

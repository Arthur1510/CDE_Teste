# PRD — [Nome do Produto / MVP]

- **Versão:** 0.1 (MVP)
- **Status:** Em rascunho | Aprovado
- **Data:** AAAA-MM-DD

---

## 1. Visão Geral e Problema
> Em 3–5 linhas: qual problema real este produto resolve, para quem e qual o critério de sucesso do MVP?

- **Problema:** ...
- **Público-alvo:** ...
- **Objetivo do MVP:** ...

---

## 2. Recorte do MVP (Controle de Escopo)

| Entra no MVP (v1) | Fica FORA do MVP (v2+) |
| :--- | :--- |
| - Ex.: Gestão de projetos, pastas e revisões `R00/R01` | - Ex.: Visualizador 3D IFC / Clash Detection |
| - Ex.: Fluxo de estados ISO 19650 (`WIP -> SHARED -> PUBLISHED`) | - Ex.: Integrações com ERP externo |
| - Ex.: RBAC por projeto + trilha de auditoria | - Ex.: App mobile nativo |

---

## 3. Atores e Matriz de Papéis

| Papel | Descrição | Pode visualizar | Pode executar |
| :--- | :--- | :--- | :--- |
| `ADMIN` | Gestor do projeto/tenant | Tudo | Configurar projeto, gerenciar membros, todas as transições |
| `DESIGNER` | Autor / Projetista | WIP, Shared, Published | Criar pastas, subir revisões, submeter p/ revisão |
| `REVIEWER` | Coordenador / Revisor | WIP, Shared, Published | Aprovar/publicar, devolver p/ WIP, ver auditoria |
| `VIEWER` | Cliente / Obra | **Apenas `PUBLISHED`** | Visualizar e baixar revisões publicadas |

---

## 4. Invariantes de Domínio (Regras que JAMAIS podem ser violadas)
1. **Isolamento:** todo recurso pertence a um `projectId`; nenhum usuário acessa dados fora dos projetos em que é membro.
2. **Imutabilidade:** registros publicados/arquivados nunca são sobrescritos; mudanças geram nova revisão sequencial.
3. **Auditoria:** ações críticas geram registros *append-only* (sem edição ou exclusão).
4. **Restrições de Ambiente:** [ex.: tamanho máximo de 50 MB por arquivo no plano gratuito; uploads diretos ao storage].

---

## 5. Histórias de Usuário e Funcionalidades

### F00 — Fundação (Auth, Projeto Base, Infra e Layout)
- **História:** Como usuário, quero me autenticar e criar/selecionar um projeto para começar a trabalhar em ambiente isolado.
- **Escopo resumido:** ...

### F01 — [Nome da Feature]
- **História:** Como `[Papel]`, quero `[ação]` para `[benefício]`.
- **Regras chave:** ...

### F02 — [Nome da Feature]
- **História:** Como `[Papel]`, quero `[ação]` para `[benefício]`.
- **Regras chave:** ...

<!-- Repita para F03, F04, F05... -->

---

## 6. Mapa de Dependências e Ondas de Execução (`git worktree`)

| Onda | Feature | Depende de | Execução | Blast Radius (1/3/5) |
| :--- | :--- | :--- | :--- | :--- |
| **Onda 0** | `F00` Fundação | — | Sequencial (`main`) | Alto (5) |
| **Onda 1** | `F01` ... | `F00` | **Paralela** (worktree A) | Alto (5) |
| **Onda 1** | `F02` ... | `F00` | **Paralela** (worktree B) | Alto (5) |
| **Onda 2** | `F03` ... | `F01`, `F02` | **Paralela** (worktree C) | Alto (5) |
| **Onda 2** | `F04` ... | `F01` | **Paralela** (worktree D) | Médio (3) |
| **Onda 3** | `F05` ... | `F03`, `F04` | Sequencial | Baixo (1) |

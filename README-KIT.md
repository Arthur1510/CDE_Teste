# AI-Native SDD Starter Kit (Claude Code + AGY)

Este kit reúne os **Guias**, **Templates**, **Skills** e **Sensores** para planejar, especificar, arquitetar e entregar projetos com IA sem cair no *Vibe Coding*.

Baseado em 5 pilares práticos:
1. **Code is Context & Single Record Principle:** mantenha `.md` enxutos; regras repetitivas vão para linter, tipos e hooks determinísticos.
2. **Harness Engineering (Guias + Sensores):** oriente antes com `CLAUDE.md`/`docs/` e valide depois com LSP, ESLint de fronteiras e Hooks.
3. **SDD Enxuto:** `PRD.md` (ondas) → `ARCHITECTURE.md` + `design-system.md` → `spec.md` + `plan.md` + `contract.md` por feature.
4. **Smart Zone & Isolamento:** sessões curtas (< 40% da janela), subagentes isolados (quem implementa não revisa) e `git worktree` para paralelizar ondas.
5. **Blast Radius & Back-Propagation:** revisão humana concentrada em mudanças de impacto Alto (5) e todo bug recorrente convertido em regra de linter ou teste.

---

## Como instalar no seu repositório

1. Extraia o conteúdo deste `.zip` na **raiz do seu projeto Git**.
2. Edite o `CLAUDE.md` com os comandos reais do seu projeto (`dev`, `build`, `lint`, `typecheck`, `test`).
3. Incorpore o trecho de `eslint.boundaries.snippet.mjs` no seu `eslint.config.mjs` para travar as fronteiras de Clean Architecture.
4. Verifique se as skills aparecem no Claude Code rodando `/skills`.
   - **Para usar no AGY:** o arquivo `AGENTS.md` na raiz aponta para as mesmas fontes de verdade (`CLAUDE.md` e `docs/`), evitando duplicação.

---

## Ordem de execução (Do zero ao Merge)

| Fase | Comando / Ação | Artefato Gerado | Modelo Sugerido |
| :--- | :--- | :--- | :--- |
| **1. Requisitos & Ondas** | `/prd-writer` (entrevista guiada) | `docs/PRD.md` | Opus (esforço médio) |
| **2. Arquitetura & UI** | `/arch-designer` | `docs/ARCHITECTURE.md` + `docs/design-system.md` | Opus (esforço médio) |
| **3. Spec por Feature** | `/spec-writer F01` | `docs/features/F01-.../{spec,plan,contract}.md` | Opus / Sonnet |
| **4. Revisão Humana do Contrato** | Você lê e ajusta o `contract.md` (5–10 min) | Contrato aprovado | Humano |
| **5. Execução Paralela** | Crie `git worktree` por onda e rode `/implement-evaluate F01` | Código + Testes + Relatório | Sonnet (código) / Opus (testes críticos) |
| **6. PR + Cross-Model Review** | Abra PR (Copilot/OpenAI ou `/code-review` lendo `REVIEW.md`) | PR validado | Cross-Model + Humano (se Blast Radius 5) |
| **7. Back-Propagation** | Todo erro achado no PR vira teste, regra ESLint ou ajuste no hook | Sistema mais blindado | Humano + Sonnet |

---

## Regras de Economia de Tokens e Cache (Anthropic / Claude Code)

- **Smart Zone:** evite ultrapassar ~40% da janela de contexto em uma única sessão. Terminou uma fase? Gere o artefato em `docs/` e abra sessão nova.
- **Cache de 1 hora:** se pausar por mais de 1h (almoço, fim do expediente), **não continue** a sessão antiga pagando contexto cheio novamente — rode `/compact` antes de sair ou inicie uma sessão nova apontando para o arquivo `docs/features/FXX/plan.md`.
- **Não troque de modelo no meio da sessão:** trocar Opus ↔ Sonnet na mesma sessão invalida o cache e reenvia tudo. Use uma sessão limpa para o novo modelo.

# AGENTS.md

Este repositório mantém suas instruções centralizadas em [`CLAUDE.md`](./CLAUDE.md) para respeitar o *Single Record Principle* (evitando regras duplicadas ou contraditórias entre agentes como Claude Code e AGY).

## Protocolo para Agentes (AGY / Outros)
1. Leia `CLAUDE.md` antes de planejar ou editar qualquer arquivo.
2. Antes de iniciar uma nova feature, consulte o mapa de ondas em `docs/PRD.md` e as fronteiras em `docs/ARCHITECTURE.md`.
3. Siga os fluxos padronizados nas skills em `.claude/skills/`:
   - `prd-writer/SKILL.md` — criação/atualização do PRD e ondas.
   - `arch-designer/SKILL.md` — definição de arquitetura, portas, infra e design system.
   - `spec-writer/SKILL.md` — geração de `spec.md`, `plan.md` e `contract.md`.
   - `implement-evaluate/SKILL.md` — execução isolada e auditoria contra o contrato.
   - `revisar-frontend/SKILL.md` — revisão visual das telas renderizadas.
4. Antes de abrir PR, valide o checklist completo de `REVIEW.md`.

---
name: arch-designer
description: Projeta a arquitetura técnica agnóstica de infraestrutura (docs/ARCHITECTURE.md) e o guia visual (docs/design-system.md) a partir do docs/PRD.md.
---

# Architecture & Design System Designer

## Objetivo
Traduzir o `docs/PRD.md` em dois documentos enxutos que eliminam *Architectural Drift* e *Visual Drift*:
1. `docs/ARCHITECTURE.md` (Clean Architecture pragmática, portas/adapters, limites de infra e matriz de Blast Radius).
2. `docs/design-system.md` (App Shell, tokens semânticos, componentes de domínio e regras de densidade).

## Pré-requisito
Leia `docs/PRD.md` e os templates em `docs/_templates/ARCHITECTURE.template.md` e `docs/_templates/design-system.template.md`. Se `docs/PRD.md` não existir, pare e oriente rodar `/prd-writer` primeiro.

## Fluxo Obrigatório

### Fase 1 — Decisões Estruturais (Entrevista curta)
Confirme com o usuário (apenas o que não estiver definido no PRD):
1. **Stack e Hospedagem:** runtime, banco de dados, storage de arquivos, provedor de auth e limites conhecidos (ex.: Vercel 4.5 MB, Supabase Free 50 MB / 500 MB DB).
2. **Estratégia de Isolamento:** onde terminam as fronteiras de `src/core/`, `src/infra/`, `src/components/` e `src/app/`?
3. **Referência Visual / UI Kit:** biblioteca base (ex.: shadcn/ui), referência estética/densidade (ex.: Trimble Modus, Linear) e telas principais.

### Fase 2 — Modelagem do Core (Domain First)
Defina sem acoplar a frameworks:
- **Entidades e Value Objects** com seus invariantes.
- **Políticas Puras** (RBAC, máquinas de estado, regras de visibilidade).
- **Portas (`src/core/ports/`)**: liste o conjunto mínimo de interfaces necessárias (evite criar 20 interfaces desnecessárias).
- **Use Cases** mapeados 1-para-1 com as features (`F00..FN`) do PRD.
- **ADRs curtas:** registre trade-offs reais das escolhas críticas (ex.: upload em 2 fases via Signed URL vs proxy no servidor).

### Fase 3 — Design System Enxuto (Anti-Visual Drift)
Estruture `docs/design-system.md` contendo:
- Estrutura do App Shell e mapa de telas principais.
- Tokens semânticos (CSS variables para estados de domínio — nunca cores hardcoded).
- Tipografia técnica (ex.: `font-mono` para códigos, `tabular-nums` para datas/tamanhos).
- Contrato de permissões na UI (`allowedActions` sempre calculado no servidor).
- Os 4 estados obrigatórios de cada tela (Loading, Empty, Error, Populated).

### Fase 4 — Entrega e Sensores
1. Escreva `docs/ARCHITECTURE.md` e `docs/design-system.md`.
2. Verifique se `CLAUDE.md` precisa de algum ponteiro atualizado (mantendo `CLAUDE.md` abaixo de 120 linhas).
3. Liste as regras de fronteira ESLint recomendadas para travar a arquitetura.
4. Recomende abrir uma **nova sessão limpa** para rodar `/spec-writer F00` (ou a próxima feature da onda).

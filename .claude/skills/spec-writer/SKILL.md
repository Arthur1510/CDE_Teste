---
name: spec-writer
description: Gera a trinca enxuta de SDD (spec.md, plan.md e contract.md) para uma feature específica (ex.: /spec-writer F01) a partir de docs/PRD.md e docs/ARCHITECTURE.md.
---

# Spec Writer (SDD Enxuto por Feature)

## Objetivo
Gerar artefatos cirúrgicos em `docs/features/<ID>-<slug>/` para que a implementação rode dentro da **Smart Zone** e seja validada objetivamente sem ambiguidade:
- `spec.md`: desenho técnico, arquivos afetados, fluxo e trade-offs.
- `plan.md`: etapas curtas e ordenadas (sem código colado).
- `contract.md`: critérios de aceitação numerados (`C01..CN`) que viram testes automatizados.

## Regras de Ouro
- **Leia apenas o necessário:** `docs/PRD.md` (seção da feature), `docs/ARCHITECTURE.md`, `docs/design-system.md` (se houver UI) e o código já existente estritamente relacionado.
- **Classifique o Blast Radius (1, 3 ou 5):** destaque explicitamente decisões que exigem revisão humana.
- **Sem código pronto dentro da spec:** descreva contratos, assinaturas de interfaces e fluxos (diagramas ASCII/Mermaid curtos), nunca cole implementação inteira.
- Siga os schemas em `docs/_templates/{spec,plan,contract}.template.md`.

## Fluxo Obrigatório

### Passo 1 — Identificar Feature e Dependências
1. Receba o ID da feature (ex.: `F01`). Se não foi informado, pergunte qual feature do `docs/PRD.md` será especificada.
2. Confirme se todas as dependências dessa feature já foram especificadas/implementadas. Se faltar dependência crítica, alerte o usuário antes de continuar.

### Passo 2 — Esclarecer Pontas Soltas (máx. 3–5 perguntas objetivas)
Se houver qualquer ambiguidade de regra de negócio, edge case ou contrato de API/UI, pergunte antes de gerar os arquivos. Se estiver tudo claro no PRD + Arquitetura, avance direto.

### Passo 3 — Gerar a Trinca de Artefatos
Crie `docs/features/<ID>-<slug>/`:
1. **`spec.md`**:
   - Resumo técnico e classificação de **Blast Radius (1/3/5)**.
   - Mapeamento exato de arquivos a criar/editar separados por camada (`src/core`, `src/infra`, `src/components`, `src/app`).
   - Diagrama de fluxo principal (ex.: request → use case → port → adapter).
   - Decisões técnicas e trade-offs (alternativas descartadas e motivo).
2. **`plan.md`**:
   - 3 a 6 estágios sequenciais curtos (ex.: Estágio 1: Core/Domain + Testes Unitários; Estágio 2: Schema/Infra Adapter; Estágio 3: Server Actions/API; Estágio 4: UI; Estágio 5: E2E/Verificação).
   - Cada estágio deve caber confortavelmente na Smart Zone.
3. **`contract.md`**:
   - Critérios numerados e testáveis (`C01`, `C02`...) separados por: **Domínio/Core**, **API/Server Actions**, **UI/E2E** e **Casos Negativos/Segurança** (ex.: `403 Forbidden`, limite de tamanho, estado inválido).
   - Para cada critério, indicar o tipo de teste alvo (`unit`, `integration`, `e2e`).

### Passo 4 — Portão Humano
Pare após gerar os 3 arquivos e peça explicitamente ao usuário para **revisar o `contract.md` e o Blast Radius** antes de iniciar a implementação em uma nova sessão ou `git worktree`.

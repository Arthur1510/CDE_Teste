---
name: prd-writer
description: Conduz entrevista estruturada para criar ou atualizar docs/PRD.md com recorte de MVP, invariantes de domínio, histórias de usuário e ondas paralelizáveis de features (F00..FN).
---

# PRD Writer (Escopo Enxuto + Ondas de Execução)

## Objetivo
Transformar uma ideia de produto ou proposta em um `docs/PRD.md` claro, objetivo e quebrado em **ondas de dependência** que permitam execução paralela com `git worktree`.

## Regras de Ouro
- **Combata overengineering:** ajude o usuário a cortar tudo que não é essencial para a v1 (colocando explicitamente em "Fora do Escopo do MVP").
- **Não escreva detalhes de implementação** (tabelas SQL, bibliotecas, rotas) no PRD — isso pertence ao `docs/ARCHITECTURE.md` e aos `spec.md`.
- Use `docs/_templates/PRD.template.md` como estrutura base.

## Fluxo Obrigatório

### Fase 1 — Contexto Rápido
1. Verifique se já existe `docs/PRD.md`. Se existir, pergunte se o usuário quer revisá-lo ou adicionar uma nova feature.
2. Leia brevemente `CLAUDE.md` (se existir) para entender restrições macro.

### Fase 2 — Entrevista Guiada (máximo 2 rodadas curtas)
Faça perguntas diretas e agrupadas (evite questionários gigantes) cobrindo apenas o que estiver em aberto:
1. **Problema e Público:** quem usa o produto e qual dor concreta o MVP precisa resolver?
2. **Atores e Papéis:** quais perfis existem e o que cada um pode/não pode ver ou fazer?
3. **Invariantes do Domínio:** quais regras de negócio *jamais* podem ser violadas? (Ex.: imutabilidade de revisões publicadas, isolamento por projeto/tenant).
4. **Recorte do MVP:** quais 4 a 6 funcionalidades fecham o fluxo ponta a ponta? O que fica explicitamente para a v2?
5. **Restrições de Ambiente/Custo:** há limites de plano gratuito, tamanho de arquivo, compliance ou prazo?

### Fase 3 — Mapeamento em Ondas (Paralelismo)
Antes de gravar o arquivo, proponha a quebra das features (`F00`, `F01`, `F02`...) classificando:
- **Dependências explícitas** (ex.: `F02` depende apenas de `F00`).
- **Ondas de execução:** agrupe features sem dependência mútua na mesma onda para rodar em `git worktree` paralelos.
- **Blast Radius preliminar** de cada feature (`1 = Baixo`, `3 = Médio`, `5 = Alto`).

### Fase 4 — Geração do Artefato
1. Após confirmação do usuário, escreva `docs/PRD.md` seguindo `docs/_templates/PRD.template.md`.
2. Mantenha o arquivo conciso e escaneável (tabelas e bullets diretos).
3. Ao final, recomende abrir uma **nova sessão limpa** e rodar `/arch-designer`.

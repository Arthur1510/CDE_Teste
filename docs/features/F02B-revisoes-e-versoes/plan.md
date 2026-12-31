# Plano de Implementação — F02B: Nova versão ou nova revisão

> Um PR. Cada item termina com `typecheck`, `lint` e os testes afetados verdes. Testes antes do código.
> Os testes da F02 que descrevem a regra antiga mudam **junto com a regra**, e o PR lista cada um.

## Estágio 1 — Domínio
- [x] **1a.** RXX aceito, abertura de versão, arquivamento da `WIP` e opções da conferência, na linha e no lote.
- [x] **1b.** Visibilidade de `ARQUIVADO`, `podeRetomarRevisao`, regra da retomada e eventos.
- [x] **Checkpoint:** C01 a C08.

## Estágio 2 — Banco e casos de uso
- [x] **2a.** Migração de `compartilhada_em` e `o_que_mudou`, testada sobre um banco já com documentos; repositório e `db:semear`.
- [x] **2b.** Confirmar envio, retomar, abrir uma versão e histórico, com casos de concorrência.
- [x] **2c.** Varredura por papel com arquivadas que nunca foram compartilhadas. Revisor de acesso isolado sobre o diff.
- [x] **Checkpoint:** C09 a C20 e C29. C13 a C15 só rodam no CI.

## Estágio 3 — Telas
- [x] **3a.** Enviar: seletor entre nova versão e nova revisão, com o efeito, e o campo "O que mudou".
- [x] **3b.** Painel de revisões, menu de baixar, "Retomar" e versão na lista, conforme o protótipo.
- [x] `/revisar-frontend` e avaliador isolado.
- [x] **Checkpoint:** C21 a C27 e C30.

## Estágio 4 — Publicação
- [x] Aplicar a migração na nuvem **antes** do merge, com autorização. Aplicada em 2026-12-31. A versão publicada continua funcionando com as colunas novas.
- [ ] Não voltar o site a uma versão anterior à F02B depois do primeiro uso: a regra antiga mostraria a todas as equipes as arquivadas que nunca saíram do WIP. Corrigir para a frente.
- [x] Na F02, trocar os critérios substituídos por um ponteiro para este contract.

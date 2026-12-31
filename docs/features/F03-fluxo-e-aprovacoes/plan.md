# Plano de Implementação — F03: Fluxo ISO 19650 e aprovações

> Duas entregas, com um PR cada. Cada item (1a, 1b...) é uma sessão curta e termina com `typecheck`, `lint` e os testes afetados verdes. Testes antes do código.
> Testes existentes só mudam quando a regra ou o esquema mudou, e o PR lista cada um. Ex.: dados `PUBLICADO` passam a exigir `publicada_em`.

## Entrega A — Do pedido à publicação

### Estágio 1 — Domínio
- [x] **1a.** Ajustar PRD, arquitetura e design system ao que a spec decidiu (lista na seção 8).
- [x] **1b.** `submissao.ts`: pedir, cancelar, aprovar, devolver, situação do pedido e conteúdo próprio; leitura dos textos.
- [x] **1c.** Compartilhar e publicar em `documento.ts`; versão encerrada pela devolução; congelamento na conferência.
- [x] **1d.** Políticas, `allowedActions` com o motivo do bloqueio e eventos.
- [x] **Checkpoint:** C01 a C10.

### Estágio 2 — Banco e casos de uso
- [x] **2a.** Migração com triggers, testada sobre um banco já com documentos; repositório e `db:semear`.
- [x] **2b.** Pedir, cancelar, aprovar e devolver; congelamento em confirmar envio e retomar.
- [x] **2c.** Publicar, decisões em lote e fila.
- [x] **2d.** Consultas: ações, textos, situação, histórico e "quem passa a ver". Varredura por papel com pedidos nas quatro situações.
- [x] **2e.** Casos de concorrência. Revisor de acesso isolado sobre o diff.
- [x] **Checkpoint:** C11 a C31 e C49. C27 a C29 só rodam no CI.

### Estágio 3 — Telas do projetista
- [x] **3a.** Enviar: a opção, o pedido por documento, as falhas e o aviso ao sair.
- [x] **3b.** Página, inspetor e lista: pedir, cancelar, situação do pedido, motivo da devolução e ressalvas.
- [x] **Checkpoint:** C32 a C36.

### Estágio 4 — Telas da coordenação
- [x] **4a.** Seleção no `DataTable`, `AlertDialog` e contador do menu.
- [x] **4b.** Aprovações: abas, mesa e decisão individual; as mesmas ações na página do documento.
- [x] **4c.** Decisão em lote.
- [x] `/revisar-frontend` e avaliador isolado sobre a Entrega A.
- [x] **Checkpoint:** C37 a C42, C45 em Aprovações, C48 e C50.

### Publicação da Entrega A
- [x] Aplicar a migração na nuvem **antes** do merge, com autorização. Aplicada em 2026-12-31. A versão no ar precisa continuar funcionando com as colunas novas (C12).
- [ ] Depois do merge, não voltar o site a uma versão anterior à F03. Corrigir para a frente.

## Entrega B — Auditoria e o que espera por você

### Estágio 5 — Auditoria e Meus projetos
- [ ] **5a.** `consultarAuditoria`, com filtros, páginas e a descrição de todos os tipos de evento.
- [ ] **5b.** Tela Auditoria e o que espera por você em Meus projetos.
- [ ] `/revisar-frontend` e avaliador isolado sobre a Entrega B.
- [ ] **Checkpoint:** C43 a C48.

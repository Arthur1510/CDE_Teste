# Plano de Implementação — F05: Notificações

> Duas entregas, com um PR cada: a A põe os avisos no sistema; a B, os e-mails. Cada item (1a, 1b...) é uma sessão curta e termina com `typecheck`, `lint` e os testes afetados verdes. Testes antes do código.
> Testes existentes só mudam quando a regra ou o esquema mudou, e o PR lista cada um.

## Entrega A — Avisos no sistema

### Estágio 1 — Domínio
- [x] **1a.** Ajustar PRD, arquitetura, ADR-006 e design system (lista na seção 3 da spec).
- [x] **1b.** `aviso.ts`: tipos, destinatários por evento, prioridade e revisão substituída. Exaustivo sobre `EventoAuditavel`.
- [x] **1c.** `aviso.ts`: chave e janela do grupo; textos no singular e no plural.
- [x] **Checkpoint:** C01 a C09.

### Estágio 2 — Banco e casos de uso
- [x] **2a.** Migração das duas tabelas e da preferência, testada sobre um banco com dados da F00 à F04.
- [x] **2b.** `INotificacaoRepository` e consulta da última revisão baixada.
- [x] **2c.** `notificar` dentro de `registrarEventos`; conferir `db:semear` e `db:semear:demo`.
- [x] **2d.** Listar, contar e marcar como lido, com o escopo na consulta.
- [x] **2e.** Varredura por papel com avisos de todos os tipos. Revisor de acesso isolado sobre o diff.
- [x] **Checkpoint:** C10 a C27.

### Estágio 3 — Telas
- [x] **3a.** Sino na barra superior e contador em `abrirProjeto`.
- [x] **3b.** Página Avisos: filtro, grupos, destinos, leitura e os quatro estados.
- [x] **3c.** E2E, `/revisar-frontend` (1280 e 360 px) e avaliador isolado sobre a Entrega A.
- [x] **Checkpoint:** C28 a C33 e a parte do C48 desta entrega (CI do PR #21). O C48 só se marca no contrato com a Entrega B.

### Publicação da Entrega A
- [x] Conferir se a migração `0010` (F04) está na nuvem. Aplicada, confirmado pelo Arthur em 2027-01-01.
- [x] Com autorização do Arthur, aplicar a `0011` **antes** do merge. Aplicada em 2027-01-01.

## Entrega B — E-mails

### Estágio 4 — Envio e convite
- [ ] **4a.** `IEmailGateway`, adapters SMTP e local, configuração e fronteira do `nodemailer` no ESLint.
- [ ] **4b.** Convite por e-mail nos três casos, com a falha tratada na tela.
- [ ] **Checkpoint:** C34 a C38.

### Estágio 5 — Resumo diário
- [ ] **5a.** `enviarResumoDiario`: reserva, seleção, envio, marcação e limite por execução.
- [ ] **5b.** `/api/rotina-diaria`, com o segredo, e o cron em `vercel.json`.
- [ ] **5c.** Preferência em Meu perfil e item no menu da conta.
- [ ] **5d.** E2E, concorrência, `/revisar-frontend` no perfil e nos convites, e avaliador isolado sobre a Entrega B.
- [ ] **Checkpoint:** C39 a C48.

### Publicação da Entrega B
- [ ] Atualizar `docs/nuvem.md`. O Arthur cadastra na Vercel `EMAIL_SMTP_USUARIO`, `EMAIL_SMTP_SENHA`, `APP_URL` e `CRON_SECRET`, antes do merge.
- [ ] Com autorização do Arthur, fazer o merge e provar C49.

# Arquitetura de Desenvolvimento — CDE (Ambiente Comum de Dados)

> Decisões estruturais do MVP. Regras de negócio ficam em `docs/PRD.md`; aqui está **como** o sistema as garante.
> Status: em aprovação · 2026-12-26

---

## 1. Stack e Camadas

| Peça | Escolha do MVP |
| :--- | :--- |
| Aplicação | Next.js (App Router), TypeScript, Tailwind CSS + shadcn/ui, hospedada na Vercel |
| Banco | PostgreSQL do Supabase, acessado com Drizzle (driver `postgres.js`) |
| Login | Supabase Auth |
| Arquivos | Cloudflare R2 (API S3), bucket privado |
| E-mail | Supabase Auth no início; Resend a partir da F05 (ADR-006) |
| Desenvolvimento e testes | Modo local, sem nuvem e sem Docker (ADR-003) |

```text
src/
├── core/                 # TypeScript puro
│   ├── domain/           # Entidades, value objects, policies.ts, erros, eventos
│   ├── ports/            # Interfaces
│   └── use-cases/        # Um arquivo por caso de uso
├── infra/
│   ├── cloud/            # Supabase Auth, R2, Resend
│   ├── local/            # Login simulado, arquivos em disco, e-mail em arquivo
│   ├── db/               # Schema, migrações e repositórios Drizzle (usados nos dois modos)
│   └── container.ts      # Único ponto que escolhe os adapters
├── components/
│   ├── ui/               # Primitivas shadcn/ui
│   └── domain/           # Componentes do CDE
└── app/                  # Rotas, Server Components e Server Actions finas
```

### Regra de dependência
- `app/` importa `components/`, `core/` e, da infra, **somente** `infra/container`.
- `components/` importa `ui/` e **apenas tipos** de `core/domain/`.
- `infra/` implementa `core/ports/` e não importa `app/` nem `components/`.
- `core/` não importa nenhuma outra camada.

### Idioma do código
Termos do domínio em português sem acento, como no PRD (`Revisao`, `COMPARTILHADO`, `aprovarSubmissao`). Vocabulário técnico em inglês (`Repository`, `Gateway`, `allowedActions`).

---

## 2. Domínio (`src/core/domain/`)

| Elemento | Tipo | Responsabilidade / Invariantes |
| :--- | :--- | :--- |
| `Projeto` | Entidade | Raiz do isolamento; guarda formatos aceitos |
| `Equipe` | Entidade | Tem uma ou mais disciplinas, que definem o que ela pode enviar |
| `Membro` | Entidade | Liga pessoa e projeto, com um papel. `PROJETISTA` tem equipe; `COORDENADOR` e `LEITOR` não têm. O último `COORDENADOR` não pode sair nem mudar de papel |
| `Convite` | Entidade | E-mail e papel fixos, uso único, com validade; guarda só o hash do token |
| `PadraoNomenclatura` | Entidade versionada | Campos, separador e códigos. Cada documento registra a versão usada, por isso mudanças não o invalidam |
| `EstruturaPastas` | Value object do projeto | Ordem dos níveis (disciplina e fase) e fases previstas por disciplina |
| `Pasta` | Entidade | Subpasta de um par disciplina + fase, com pasta-mãe opcional do mesmo par. Os níveis gerais não são gravados: derivam do código |
| `CodigoDocumento`, `CodigoRevisao` | Value objects | Leitura e montagem do nome; ordem e próximo `RXX` |
| `Documento` | Raiz de agregado | Código sem revisão, equipe autora e subpasta opcional. Calcula o `RXX` esperado |
| `Revisao` | Entidade do agregado | Estado, versão interna atual e arquivos |
| `Arquivo` | Entidade imutável | Formato, tamanho, SHA-256, chave no storage e versão interna |
| `Envio` | Entidade | Reserva de upload: `AGUARDANDO`, `CONFIRMADO`, `RECUSADO` ou `EXPIRADO` |
| `Submissao` | Entidade | Pedido de `COMPARTILHAMENTO` ou `PUBLICACAO`: `PENDENTE`, `APROVADA`, `DEVOLVIDA` ou `CANCELADA`. Guarda quem decidiu e, só em publicação aprovada, as ressalvas |
| `Apontamento` | Entidade | Revisão de origem, responsável, prazo, prioridade, pavimento, local, status, comentários e imagens. As imagens usam o upload em 2 fases e só são vistas por quem vê o apontamento |
| `EventoDeDominio` | Union type | Fatos que alimentam auditoria e notificações (ADR-005) |
| `policies.ts` | Políticas puras | Permissões, transições, visibilidade e `allowedActions` |

### Regras que o PRD deixa implícitas
1. **Congelamento:** a revisão submetida continua em `WIP`, com uma `Submissao` pendente. Enquanto ela existir, novos envios para a revisão são recusados.
2. **Versão interna:** pertence à revisão. Um formato ainda ausente entra na versão atual; reenviar um formato já presente nela abre a próxima, que herda os demais. Toda devolução encerra a versão atual.
3. **Pedido superado:** se a `R01` for compartilhada com a publicação da `R00` pendente, a `R00` é arquivada e o pedido passa a `CANCELADA`.
4. **Vigente para quem olha:** é a revisão de maior `RXX` entre as `COMPARTILHADO` e `PUBLICADO` que a pessoa pode ver. WIP nunca é "vigente": se só houver WIP, a linha aparece para quem pode vê-lo, sem selo.
5. **Apontamento criado em WIP** fica restrito à equipe autora e à coordenação para sempre, mesmo após o compartilhamento. `LEITOR` não vê apontamentos.
6. **Fora do alcance = inexistente:** o que a pessoa não pode ver responde `404`, nunca `403`. `403` só vale para ação negada sobre algo visível.
7. **Subpasta vazia** aparece só para quem pode organizá-la: a equipe da disciplina e a coordenação.
8. **Vários coordenadores:** a fila é comum e vale a primeira decisão. Quem chega depois recebe "já decidida por" e o nome.
9. **Ressalva** é atributo da decisão, não estado nem apontamento: o `LEITOR` precisa vê-la, e ele não vê apontamentos. Regras de transição e vigência a ignoram.

### Onde cada invariante do PRD é garantida

| Invariante | Core | Banco |
| :--- | :--- | :--- |
| 1. Isolamento por projeto | Todo caso de uso resolve o `Membro` antes de agir | `projeto_id` em todas as tabelas, com FKs compostas |
| 2. Isolamento do WIP | `escopoDeVisibilidade` (ADR-004) | Filtro aplicado na própria consulta |
| 3. Imutabilidade | Não há caso de uso de edição ou exclusão | Trigger contra `UPDATE`/`DELETE` em `arquivo`; chave definitiva sem URL de escrita (ADR-001) |
| 4. Segregação | `podeDecidir` exige `COORDENADOR` | `CHECK`: tem equipe se, e somente se, for `PROJETISTA`; único por (`projeto`, `usuario`). A regra do último coordenador trava a linha do `Projeto` |
| 5. Nomenclatura | Validada ao iniciar **e** ao confirmar o envio | Único por (`projeto`, `codigo`) |
| 6. Vigência única | Máquina de estados | Índice único parcial (`documento`, `estado`) exceto `ARQUIVADO`; único (`documento`, `rxx`) |
| 7. Auditoria | Evento gravado na mesma transação da ação | Trigger contra `UPDATE`, `DELETE` e `TRUNCATE` |

Transições e confirmações de envio travam a linha do `Documento` (`SELECT ... FOR UPDATE`) antes de ler o estado.

---

## 3. Portas e Adapters

| Porta | Métodos principais | Nuvem | Local |
| :--- | :--- | :--- | :--- |
| `IUnitOfWork` | `run(fn)`: entrega os repositórios dentro de uma transação | Drizzle + `postgres.js` | Drizzle + PGlite |
| `IProjetoRepository` | Projetos, equipes, membros, convites, padrão de nomes e estrutura de pastas | Drizzle | O mesmo |
| `IDocumentoRepository` | `bloquear`, `salvar`, `listar(escopo, filtros)`, `arvorePastas(escopo)`, subpastas, envios e submissões | Drizzle | O mesmo |
| `IApontamentoRepository` (F04) | `salvar`, `listar(escopo, filtros)`, `contarAbertos` | Drizzle | O mesmo |
| `IEventoRepository` | `registrar(eventos)`, `consultarAuditoria`, `downloadsDaRevisao` | Drizzle | O mesmo |
| `INotificacaoRepository` (F05) | `criar`, `listar`, `marcarLida`, `pendentesDeResumo` | Drizzle | O mesmo |
| `IPainelRepository` (F07) | `consultar(projetoId, filtros)`: somente leitura (ADR-008) | Drizzle | O mesmo |
| `IStorageGateway` | `createUploadTicket`, `getObjectMetadata`, `promoteObject`, `createDownloadUrl` | R2 | Servidor de arquivos local |
| `IAuthProvider` | `getCurrentUser`, `enviarConvite`, `criarConta` | Supabase Auth | Seleção de usuário de teste |
| `IEmailGateway` (F05) | `enviar` | Resend | Grava em `.local/emails/` |

Não crie outras portas sem ADR. Data atual entra como argumento (`agora`), sem porta própria.

---

## 4. Casos de Uso por Feature

| Feature | Casos de uso |
| :--- | :--- |
| **F00** | `criarProjeto`, `listarMeusProjetos`, `gerenciarEquipes`, `convidarMembro`, `aceitarConvite`, `alterarMembro`, `registrarEventos` (interno) |
| **F01** | `definirPadrao`, `testarNome`, `definirEstruturaPastas` |
| **F02** | `conferirLote`, `iniciarEnvio`, `confirmarEnvio`, `listarDocumentos`, `obterHistorico`, `emitirDownload`, `organizarSubpastas`, `moverDocumento` |
| **F03** | `submeter`, `aprovar`, `devolver`, `listarFila`, `consultarAuditoria` |
| **F04** | `criarApontamento`, `atualizarApontamento`, `anexarImagem`, `comentar`, `listarApontamentos` |
| **F05** | `notificar` (consome eventos), `listarNotificacoes`, `enviarResumoDiario` |
| **F06** | `resolverLinkPermanente`, `verificarArquivo` |
| **F07** | `consultarPainel` |

Decisão em lote executa **uma transação por item** e devolve o resultado de cada um.

### Envio (F02)

```text
Browser                         Server Action                   R2
  │ hash SHA-256 e MD5 (Worker)      │                            │
  │── iniciarEnvio(nomes, hashes) ──▶│ valida; cria Envio         │
  │◀──────── URL assinada ───────────│                            │
  │── PUT direto ────────────────────────────────────────────────▶│ pendentes/{envioId}
  │── confirmarEnvio(envioId) ──────▶│ confere tamanho e hash ───▶│
  │                                  │ promoteObject ────────────▶│ projetos/{projetoId}/{envioId}
  │◀── resultado da linha ───────────│ transação: trava, revalida, grava, audita
```

`confirmarEnvio` é idempotente. O nome do arquivo nunca compõe a chave no storage.

---

## 5. Restrições de Infraestrutura

Conferido na documentação oficial em 2026-12-26. Os limites usados pelo sistema são configuração, nunca constantes no código.

| Restrição | Origem | Tratamento |
| :--- | :--- | :--- |
| Corpo de requisição e resposta de 4,5 MB | [Vercel Functions](https://vercel.com/docs/functions/limitations) | Envio e download diretos entre browser e R2 |
| Uso só pessoal ou não comercial no plano Hobby | [Termos da Vercel](https://vercel.com/legal/terms), seção 4 | **Pendência 1** (seção 9) |
| Cron no máximo diário, em qualquer minuto da hora marcada | [Vercel Cron](https://vercel.com/docs/cron-jobs/usage-and-pricing) | Uma única rotina diária e idempotente: resumo, envios vencidos e uso do espaço |
| 10 GB grátis; envio simples de até 5 GiB; download sem custo de tráfego | [R2 preços](https://developers.cloudflare.com/r2/pricing/) e [limites](https://developers.cloudflare.com/r2/platform/limits/) | Tetos iniciais: 500 MB por arquivo e 10 GB no total, com alerta em 80%. O R2 **cobra** o excedente, então o sistema recusa envios ao atingir o teto |
| Browser só acessa URL assinada com CORS configurado | [R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/) | Política por origem, versionada no repositório |
| 500 MB de banco, 2 projetos ativos, pausa após 1 semana sem uso, sem backup | [Supabase](https://supabase.com/pricing) | Desenvolvimento em modo local; **Pendência 3** |
| Pooler em modo transação não aceita *prepared statements* | [Supabase Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres) | `DATABASE_URL` no pooler com `prepare: false`; `DIRECT_URL` só para migrações |
| E-mail embutido: 2 por hora e só para membros da conta Supabase | [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp) | ADR-006 |
| 100 e-mails por dia e 3.000 por mês | [Resend](https://resend.com/pricing) | No máximo um resumo por pessoa por dia; o excedente fica para o dia seguinte |

---

## 6. ADRs

### ADR-001: Arquivos no R2, com envio em duas fases e cópia definitiva
- **Contexto:** o Supabase gratuito recusa arquivos acima de 50 MB, comuns em IFC e RVT. Além disso, uma URL de escrita ainda válida permitiria sobrescrever um arquivo já confirmado.
- **Decisão:** usar o R2. O browser grava em `pendentes/`; ao confirmar, o servidor confere e copia para a chave definitiva, que nunca recebe URL de escrita. A cópia exige o mesmo ETag conferido (`x-amz-copy-source-if-match`). Uma regra do bucket apaga `pendentes/` após 2 dias.
- **Descartado:** Supabase Storage; passar o arquivo pelo Next.js.
- **Trade-off aceito:** mais um provedor e uma cópia por envio. Envio simples não retoma de onde parou: se cair, a linha recomeça.
- **Consequência:** não é preciso compactar IFC antes do envio.

### ADR-002: Drizzle, com autorização no servidor
- **Contexto:** o domínio depende de índices parciais, triggers e travas. O Supabase também pode expor tabelas do schema `public` por sua API de dados.
- **Decisão:** Drizzle, com triggers em migrações SQL. As tabelas ficam no schema `cde`, não exposto na API, com RLS ligada e sem políticas. O browser nunca consulta o banco.
- **Descartado:** Prisma; regras de acesso escritas em RLS, que duplicariam `policies.ts`.
- **Trade-off aceito:** a conexão do servidor ignora a RLS, então um filtro esquecido vazaria dados. Por isso os métodos de listagem exigem `escopo` no tipo e há testes de isolamento por papel.

### ADR-003: Modo local sem Docker
- **Contexto:** é preciso testar o aplicativo durante todo o desenvolvimento, sem custo, e a máquina atual não tem Docker nem WSL.
- **Decisão:** `APP_RUNTIME=local` troca os adapters. O banco é o PGlite, um PostgreSQL real que roda dentro do Node, com **as mesmas migrações e repositórios** da nuvem. Os arquivos vão para um pequeno servidor em outra porta, que imita as URLs assinadas. O login vira uma escolha entre usuários de teste, um por papel e equipe.
- **Descartado:** repositórios falsos em memória, que não exercitam as constraints; Supabase CLI, que exige Docker.
- **Trade-off aceito:** o PGlite não simula conexões concorrentes. Testes de concorrência rodam no CI contra um PostgreSQL comum, na versão usada pelo Supabase.
- **Trava de segurança:** a aplicação se recusa a iniciar em modo local quando estiver na Vercel.
- **Verificado:** índice único parcial, triggers de imutabilidade, `FOR UPDATE` em transação e geração de migração (PGlite 0.6.4, Drizzle 0.45.4). A integração com o Next.js será validada na F00.

### ADR-004: Visibilidade como dado, não como `if`
- **Contexto:** o isolamento do WIP vale para listas, buscas, contagens, links e notificações. Filtrar depois da consulta quebra a paginação e vaza totais.
- **Decisão:** `escopoDeVisibilidade(membro)` devolve um objeto puro, que o repositório traduz para SQL. `podeVer(membro, revisao)` usa o mesmo objeto para itens isolados.
- **Trade-off aceito:** existem duas interpretações do escopo. Um teste compara as duas sobre a mesma massa de dados.

### ADR-005: Um evento alimenta auditoria e notificações
- **Contexto:** a F05 depende da F03 e da F04, e não deve reabrir os casos de uso delas.
- **Decisão:** todo caso de uso que altera dados chama `registrarEventos` na mesma transação. A F00 grava a auditoria; a F05 acrescenta ali a criação das notificações. E-mails saem depois, na rotina diária.
- **Trade-off aceito:** sem fila de mensagens; o resumo por e-mail sai uma vez ao dia. A visibilidade é conferida de novo ao exibir e ao enviar.

### ADR-006: Convite por link, com e-mail evoluindo por etapas
- **Contexto:** o custo deve ser zero, mas o e-mail embutido do Supabase só alcança membros da conta e só envia mensagens de autenticação. Ele não serve para o resumo da F05.
- **Decisão:** o convite sempre gera um link que o coordenador pode copiar. O sistema também tenta enviá-lo por e-mail, e a falha não invalida o convite. Até a F04 usa-se o e-mail do Supabase; na F05 entra o Resend, tanto para o resumo (`IEmailGateway`) quanto como SMTP do Supabase Auth.
- **Contas:** não há cadastro aberto. A primeira conta é criada por script; as demais, por convite. Quem já tem conta precisa entrar com ela para aceitar.
- **Trade-off aceito:** até o Resend entrar, quem não é da conta Supabase não recebe e-mail de recuperação de senha, e a redefinição é feita pelo painel.

### ADR-007: Pastas não participam do controle de estado
- **Contexto:** as equipes precisam organizar documentos como em um diretório, mas pastas por estado (WIP, Compartilhado, Publicado) ou permissões por pasta criariam uma segunda fonte de verdade.
- **Decisão:** disciplina e fase são níveis calculados a partir do código; só as subpastas são gravadas. `policies.ts` nunca consulta a pasta para decidir transição, visibilidade ou vigência. O banco garante, por FK composta, que documento e subpasta tenham a mesma disciplina e fase.
- **Descartado:** árvore totalmente livre, que permitiria um arquivo `EX` dentro de "Legal"; permissão herdada da pasta.
- **Trade-off aceito:** não há pasta que reúna várias disciplinas. Se o piloto sentir falta, entram as listas na v2: um documento poderá estar em várias, sem sair da pasta.

### ADR-008: Painel calculado na hora, por uma porta de leitura
- **Contexto:** o painel agrega documentos, submissões e apontamentos. Somar no Next.js exigiria carregar listas inteiras; espalhar as agregações pelos repositórios de escrita misturaria responsabilidades.
- **Decisão:** `IPainelRepository` faz as agregações em SQL sobre os dados atuais. `consultarPainel` exige `COORDENADOR` antes de consultar. As definições (em aberto, vencido, estado mais avançado) ficam em `core/domain/`, e o SQL as segue. Os gráficos usam o componente `chart` do shadcn/ui.
- **Descartado:** tabela de totais ou *materialized view*, que poderia divergir das listas e não se justifica no volume do piloto.
- **Trade-off aceito:** cada abertura refaz as contas. Não há fotografia de dias passados: só têm evolução no tempo os dados com data própria, como criação e encerramento.
- **Teste:** cada total do painel é comparado com a contagem da lista para a qual ele aponta.

---

## 7. Blast Radius e Trabalho Paralelo

| Nível | Mudanças | Modelo sugerido | Revisão humana |
| :--- | :--- | :--- | :--- |
| **Alto (5)** | `policies.ts`, estados, `escopoDeVisibilidade`, migrações, triggers, `infra/cloud/`, `container.ts`, `registrarEventos` | Opus (spec) + Sonnet (código) | **Obrigatória** na `spec.md` e no PR |
| **Médio (3)** | Novos casos de uso, filtros, rotina diária, `infra/local/` | Sonnet | Amostragem no `contract.md` + CI verde |
| **Baixo (1)** | Textos, badges, ajustes visuais | Haiku ou Sonnet | CI + revisão por outro modelo |

**Worktrees**
- Cada um usa porta e pasta `.local/` próprias. Só um processo abre o banco local por vez; os testes E2E usam uma pasta separada.
- O schema tem um arquivo por feature. Quem integra depois refaz sua migração sobre a `main`.
- **Onda 3:** o alerta de apontamentos abertos na aprovação cruza F03 e F04. A F03 entrega a tela sem ele; a F04 o acrescenta como última etapa, já sobre a F03 integrada.

---

## 8. Sensores

### Fronteiras ESLint
Partir de `eslint.boundaries.snippet.mjs` e acrescentar na F00:

| Escopo | Regra adicional |
| :--- | :--- |
| `src/core/**` | Proibir `postgres`, `@electric-sql/*`, `@aws-sdk/*`, `resend`, `node:*` e `process.env` |
| `src/components/**` | Proibir `@/core/use-cases/*` e `@/core/ports/*`; de `@/core/domain/*`, só `import type` (`@typescript-eslint/no-restricted-imports` com `allowTypeImports`) |
| `src/app/**` | Proibir `@/infra/*`, exceto `@/infra/container` |
| `src/infra/**` | Proibir `@/app/*` e `@/components/*` |
| `src/components/**`, `src/app/**` | Proibir comparação com `papel` ou `role` e classes de cor da paleta padrão do Tailwind (`no-restricted-syntax`) |

### Testes permanentes
- **Matriz de acesso:** todos os papéis, em todos os estados, incluindo outra equipe e outro projeto.
- **Equivalência** entre `podeVer` e o filtro SQL.
- **Constraints e triggers** exercitados diretamente no banco.
- **Concorrência (CI):** duas aprovações simultâneas, dois envios do mesmo `RXX` e a saída simultânea dos dois últimos coordenadores.

---

## 9. Pendências

| # | Pendência | Resolver até |
| :--- | :--- | :--- |
| 1 | O piloto com cliente e obra se enquadra em "não comercial"? Se não, a Vercel exige o plano Pro (US$ 20/mês) ou outra hospedagem | Antes do piloto |
| 2 | Domínio próprio, para enviar e-mails a pessoas de fora da conta | Antes da F05 |
| 3 | Rotina de cópia do banco e dos arquivos, com teste de restauração | Antes do piloto |
| 4 | Nome do arquivo no download (F06): a documentação do R2 não menciona `response-content-disposition`. Testar; se falhar, o browser baixa o conteúdo e define o nome | Início da F02 |
| 5 | Para o projetista, uma `R00` publicada com `R01` compartilhada aparece como "Substituída", embora siga vigente para a obra. Confirmar o texto do selo | Spec da F06 |
| 6 | Coordenador que antes era projetista pode decidir sobre o que ele mesmo submeteu? | Spec da F03 |

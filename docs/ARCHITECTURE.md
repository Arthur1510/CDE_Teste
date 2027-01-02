# Arquitetura de Desenvolvimento — CDE (Ambiente Comum de Dados)

> Decisões estruturais do MVP. Regras de negócio ficam em `docs/PRD.md`; aqui está **como** o sistema as garante.
> Status: aprovado · 2026-12-28

---

## 1. Stack e Camadas

| Peça | Escolha do MVP |
| :--- | :--- |
| Aplicação | Next.js (App Router), TypeScript, Tailwind CSS + shadcn/ui, hospedada na Vercel |
| Banco | PostgreSQL do Supabase, acessado com Drizzle (driver `postgres.js`) |
| Login | Supabase Auth |
| Arquivos | Cloudflare R2 (API S3), bucket privado |
| E-mail | SMTP de um Gmail do sistema: pelo Supabase Auth, as mensagens de login; pelo CDE, a partir da F05, o convite e o resumo diário (ADR-006) |
| Desenvolvimento e testes | Modo local, sem nuvem e sem Docker (ADR-003) |

```text
src/
├── core/                 # TypeScript puro
│   ├── domain/           # Entidades, value objects, policies.ts, erros, eventos
│   ├── ports/            # Interfaces
│   └── use-cases/        # Um arquivo por caso de uso
├── infra/
│   ├── cloud/            # Supabase Auth, R2, e-mail por SMTP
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
| `Usuario` | Entidade | Conta no CDE, com e-mail, data de confirmação do e-mail e a marca `adminGeral`. Não conhece o provedor de login: guarda só o identificador externo |
| `Projeto` | Entidade | Raiz do isolamento; guarda formatos aceitos |
| `Disciplina` | Entidade | Código e nome no projeto, com no máximo uma equipe. Nasce de uma lista padrão, que a coordenação edita. Fora do padrão versionado: o código trava quando há documentos |
| `Equipe` | Entidade | Tem uma ou mais disciplinas, que definem o que ela pode enviar |
| `Membro` | Entidade | Liga pessoa e projeto, com um papel. `PROJETISTA` tem equipe; `COORDENADOR`, `OBRA` e `LEITOR` não têm. O último `COORDENADOR` não pode sair nem mudar de papel |
| `Convite` | Entidade | E-mail, papel e equipe fixos, uso único, com validade; guarda só o hash do token. Um pendente por e-mail em cada projeto (ADR-006) |
| `PadraoNomenclatura` | Entidade versionada | Campos, separador e códigos. Empresa e centro de custo, opcionais, têm um só código por projeto; a descrição, também opcional, é só metadado; os campos extras têm identificador fixo, e o nome deles é um rótulo. Cada revisão registra a versão usada, por isso mudanças não a invalidam; com documentos, trava o que identifica a prancha |
| `EstruturaPastas` | Value object do projeto | Ordem dos níveis (disciplina e fase), fases previstas por disciplina e fases que a obra recebe |
| `Pasta` | Entidade | Subpasta de um par disciplina + fase, com pasta-mãe opcional do mesmo par. Os níveis gerais não são gravados: estado deriva da revisão; disciplina e fase, do código |
| `LiberacaoPasta` | Entidade | Disciplina, fase e subpasta (as duas últimas opcionais), equipe **ou** membro, estados a mais (`WIP`, `COMPARTILHADO`), validade opcional e quem liberou. Remover encerra a liberação, sem apagar o registro (ADR-009) |
| `CodigoDocumento`, `CodigoRevisao` | Value objects | Leitura e montagem do nome; ordem e próximo `RXX` |
| `Documento` | Raiz de agregado | Reconhecido por projeto, fase e chave da prancha, nunca pelo texto do código. A equipe é a da disciplina, sem cópia; subpasta opcional. Calcula os `RXX` aceitos e a chave, a mesma em todas as fases (disciplina, tipo, se houver, folha e campos extras), nunca com a descrição, a empresa ou o centro de custo |
| `Revisao` | Entidade do agregado | Código escrito, versão do padrão, estado, versão atual, quando foi compartilhada, título e arquivos. Se publicada, também quando, por quem e as ressalvas, que não mudam depois |
| `Arquivo` | Entidade imutável | Formato, tamanho, SHA-256, chave no storage, versão e a anotação opcional do que mudou, só para a equipe autora e a coordenação |
| `Envio` | Entidade | Reserva de upload: `AGUARDANDO`, `CONFIRMADO`, `RECUSADO` ou `EXPIRADO` |
| `Submissao` | Entidade | Pedido de aprovação de uma versão, para compartilhar: `PENDENTE`, `APROVADA`, `DEVOLVIDA` ou `CANCELADA`. Guarda o texto opcional do que mudou, quem pediu, quem decidiu e, só na devolvida, o motivo. Decidida, não muda |
| `Apontamento` | Entidade, union por `tipo`: `PROJETO` ou `RFI` (ADR-010) | Comum: `disciplinaId` próprio obrigatório, responsável, prazo, prioridade, pavimento, local, posição opcional em um arquivo (ADR-012), status, comentários e imagens. `PROJETO`: `documentoId`/`revisaoId` opcionais (avulso com vínculo posterior; quando vinculados, FK composta garante mesma disciplina), visibilidade em 3 modos (`INTERNO`, `EQUIPES_SELECIONADAS` com tabela `apontamento_equipe_visivel` e `TODAS_EQUIPES`), um documento relacionado opcional, propagação entre fases (`apontamento_fase_seguinte`) e revisão em que foi resolvido. `RFI`: documento e revisão obrigatórios, número no projeto e serviço parado. As imagens usam o upload em 2 fases e só são vistas por quem vê o apontamento |
| `EventoDeDominio` | Union type | Fatos que alimentam auditoria e notificações (ADR-005) |
| `policies.ts` | Políticas puras | Permissões, transições, visibilidade e `allowedActions` |

### Regras que o PRD deixa implícitas
1. **Congelamento:** a revisão com pedido continua em `WIP`, com uma `Submissao` pendente. Enquanto ela existir, o documento não recebe arquivo, nem da mesma revisão nem da seguinte, e nenhuma revisão dele é retomada. A equipe pode cancelar o pedido. Mover de pasta continua livre.
2. **Revisão ou versão (ADR-013):** com uma revisão em `WIP`, o RXX do arquivo decide. O mesmo entra nela, na versão atual se aquele formato ainda não foi enviado nessa versão, ou abrindo a próxima, que herda os demais. O seguinte cria a revisão e arquiva a anterior em `WIP`; entre revisões, nada é herdado. Toda devolução encerra a versão atual: o próximo arquivo com o mesmo RXX abre outra, qualquer que seja o formato.
3. **Publicação sem pedido:** só o compartilhamento passa por `Submissao`; a coordenação publica direto uma `COMPARTILHADO`. Compartilhar a `R01` não mexe na `R00` publicada, e publicar a `R01` não muda uma `R02` a caminho nem o pedido dela.
4. **Vigente para quem olha:** é a revisão de maior `RXX` entre as `COMPARTILHADO` e `PUBLICADO` que a pessoa pode ver. WIP nunca é "vigente": se só houver WIP, a linha aparece para quem pode vê-lo, sem selo.
5. **Visibilidade do apontamento** é gravada nele (`INTERNO`, `EQUIPES_SELECIONADAS` com `apontamento_equipe_visivel`, ou `TODAS_EQUIPES`), não deduzida do estado da revisão. Ligado a uma revisão em `WIP`, permanece `INTERNO` até o compartilhamento; não se vincula revisão `WIP` a apontamento já visível a outras equipes. Fora de `WIP` (avulso ou em revisão compartilhada/publicada), equipe da disciplina e coordenação podem adicionar e remover equipes mantendo o responsável atual visível. Ao pedir aprovação, os destinos ("Resolvido nesta revisão" e "Liberar para equipes") ficam na `Submissao` (`submissao_destino_apontamento`) e só são aplicados na aprovação. `LEITOR` não vê apontamentos; `OBRA` só vê os do tipo `RFI`.
6. **Fora do alcance = inexistente:** o que a pessoa não pode ver responde `404`, nunca `403`. `403` só vale para ação negada sobre algo visível.
7. **Subpasta vazia** aparece, em qualquer pasta de estado, só para quem pode organizá-la: a equipe da disciplina e a coordenação.
8. **Vários coordenadores:** a fila é comum e vale a primeira decisão. Quem chega depois recebe "já decidida por" e o nome.
9. **Ressalva** é atributo da publicação, gravado na `Revisao`, e não estado nem apontamento: o `LEITOR` precisa vê-la, e ele não vê apontamentos. Regras de transição e vigência a ignoram.
10. **Mudança de fase:** ao confirmar o primeiro envio de um documento novo, o sistema procura a mesma prancha na fase anterior mais próxima e grava o documento novo como `fase seguinte` nos apontamentos `PROJETO` não encerrados. A revisão de origem não muda.
11. **Documento relacionado** recebe só a referência: quem não pode vê-lo não recebe nem o código.

### Onde cada invariante do PRD é garantida

| Invariante | Core | Banco |
| :--- | :--- | :--- |
| 1. Isolamento por projeto | Todo caso de uso resolve o `Membro` antes de agir; a gestão de pessoas aceita também `adminGeral` (ADR-011) | `projeto_id` em todas as tabelas, com FKs compostas |
| 2. Isolamento do WIP | `escopoDeVisibilidade` (ADR-004) | Filtro aplicado na própria consulta |
| 3. Imutabilidade | Não há caso de uso de edição ou exclusão | Trigger contra `UPDATE`/`DELETE` em `arquivo`; chave definitiva sem URL de escrita (ADR-001) |
| 4. Segregação | `podeDecidir` e `podePublicar` exigem `COORDENADOR` | `CHECK`: tem equipe se, e somente se, for `PROJETISTA`; único por (`projeto`, `usuario`) entre os membros ativos. A regra do último coordenador trava a linha do `Projeto` |
| 5. Nomenclatura | Validada ao iniciar **e** ao confirmar o envio | Único por (`projeto`, `fase`, `chave_prancha`) |
| 6. Vigência única | Máquina de estados | Índice único parcial (`documento`, `estado`) exceto `ARQUIVADO`; único (`documento`, `rxx`) |
| 7. Auditoria | Evento gravado na mesma transação da ação | Trigger contra `UPDATE`, `DELETE` e `TRUNCATE` |
| 8. Obra só com o que pode executar | `escopoDeVisibilidade` recebe as fases da obra | Filtro aplicado na própria consulta |

Quem muda o estado de uma revisão trava antes de lê-lo: a linha do `Projeto` em modo exclusivo (retomar, pedir aprovação, cancelar, decidir e publicar), ou a do `Projeto` em modo compartilhado e depois a do `Documento` (`SELECT ... FOR UPDATE`; confirmar envio). Travar só o `Documento` não basta: uma retomada poderia correr junto.

---

## 3. Portas e Adapters

| Porta | Métodos principais | Nuvem | Local |
| :--- | :--- | :--- | :--- |
| `IUnitOfWork` | `run(fn)`: entrega os repositórios dentro de uma transação | Drizzle + `postgres.js` | Drizzle + PGlite |
| `IUsuarioRepository` | `porIdentidade`, `porEmail`, `salvar` | Drizzle | O mesmo |
| `IProjetoRepository` | Projetos, disciplinas, equipes, membros, convites, padrão de nomes, estrutura de pastas e liberações | Drizzle | O mesmo |
| `IDocumentoRepository` | `bloquear`, `salvar`, `listar(escopo, filtros)`, `arvorePastas(escopo)`, subpastas, envios e submissões | Drizzle | O mesmo |
| `IApontamentoRepository` (F04) | `salvar`, `listar(escopo, filtros)`, `contarAbertos`, `seguirParaFase`; `proximoNumeroRfi` (F08) | Drizzle | O mesmo |
| `IEventoRepository` | `registrar(eventos)`, `consultarAuditoria`, `ultimasRevisoesBaixadas(documentoId)`, uma por pessoa (F05) | Drizzle | O mesmo |
| `INotificacaoRepository` (F05) | `gruposRecentes`, `criar`, `temNaoLidos`, `contarNaoLidos(escopo)`, `listar(escopo, filtro)`, `marcarGrupoLido` e `marcarTodosLidos` (os dois só até o último aviso da página carregada); para o resumo por e-mail, `pessoasAResumir`, `projetosAResumir`, `listarParaResumo(escopo)`, `reservarResumo`, `concluirResumo` e `marcarResumidos` | Drizzle | O mesmo |
| `IPainelRepository` (F07) | `consultar(projetoId, filtros)`: somente leitura (ADR-008) | Drizzle | O mesmo |
| `IStorageGateway` | `createUploadTicket`, `getObjectMetadata`, `promoteObject`, `createDownloadUrl`, `discardObject` | R2 | Servidor de arquivos local |
| `IAuthProvider` | `getCurrentUser`, `cadastrar`, `criarConta`, `entrar`, `sair`, `criarSenhaPorCodigo`, `pedirRecuperacao`, `alterarSenha` | Supabase Auth | Contas em arquivo e atalho para os usuários de teste |
| `IEmailGateway` (F05) | `enviar` | SMTP do Gmail (`nodemailer`) | Grava em `.local/emails/` |

Não crie outras portas sem ADR. Data atual entra como argumento (`agora`), sem porta própria.

---

## 4. Casos de Uso por Feature

| Feature | Casos de uso |
| :--- | :--- |
| **F00** | `sincronizarConta`, `alterarPerfil`, `criarProjeto`, `alterarProjeto`, `listarMeusProjetos`, `abrirProjeto`, `gerenciarEquipes`, `convidarMembro`, `aceitarConvite`, `alterarMembro`, `registrarEventos` (interno) |
| **F01** | `cadastrarDisciplinas`, `alterarDisciplina`, `excluirDisciplina`, `definirPadrao`, `testarNome`, `definirEstruturaPastas` |
| **F02** | `conferirLote`, `iniciarEnvio`, `confirmarEnvio`, `listarDocumentos`, `obterHistorico`, `emitirDownload`, `organizarSubpastas`, `moverDocumento`, `abrirDocumento`, `liberarAcessoPasta`, `removerAcessoPasta` |
| **F03** | `pedirAprovacao`, `cancelarPedido`, `aprovar`, `devolver`, `publicar`, `listarFila`, `consultarAuditoria` |
| **F04** | `criarApontamento`, `atualizarApontamento`, `vincularPranchaApontamento`, `alterarVisibilidadeApontamento`, `alterarStatusApontamento`, `comentarApontamento`, `iniciarEnvioImagem`, `confirmarEnvioImagem`, `removerImagemApontamento`, `listarApontamentos`, `abrirApontamento`, `prepararNovoApontamento`, `contarApontamentos`; estende `pedirAprovacao`, `aprovar`, `prepararDecisao` e `listarFila` (F03), `confirmarEnvio` e `abrirDocumento` (F02) |
| **F05** | `notificar` (interno, chamado só por `registrarEventos`), `listarAvisos`, `contarAvisos`, `marcarAvisosLidos`, `enviarResumoDiario`, `enviarConvite`; estende `abrirProjeto`, `alterarPerfil` e `consultarPerfil` (F00) |
| **F06** | `resolverLinkPermanente`, `verificarArquivo` |
| **F07** | `consultarPainel` |
| **F08** | `abrirRfi`, `encaminharRfi`, `responderRfi`, `devolverRfi`, `encerrarRfi` |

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
| Cron no máximo diário, em qualquer minuto da hora marcada | [Vercel Cron](https://vercel.com/docs/cron-jobs/usage-and-pricing) | Uma única rotina diária e idempotente, só com o resumo por e-mail. O uso do espaço aparece na tela, e a reserva de envio vencida deixa de contar sozinha |
| 10 GB grátis; envio simples de até 5 GiB; download sem custo de tráfego | [R2 preços](https://developers.cloudflare.com/r2/pricing/) e [limites](https://developers.cloudflare.com/r2/platform/limits/) | Tetos iniciais: 500 MB por arquivo e 10 GB no total, com alerta em 80%. O R2 **cobra** o excedente, então o sistema recusa envios ao atingir o teto |
| Browser só acessa URL assinada com CORS configurado | [R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/) | Política por origem, versionada no repositório |
| 500 MB de banco, 2 projetos ativos, pausa após 1 semana sem uso, sem backup | [Supabase](https://supabase.com/pricing) | Desenvolvimento em modo local; **Pendência 3** |
| Pooler em modo transação não aceita *prepared statements* | [Supabase Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres) | `DATABASE_URL` no pooler com `prepare: false`; `DIRECT_URL` só para migrações |
| E-mail embutido: 2 por hora e só para membros da conta Supabase | [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp) | ADR-006 |
| Cerca de 500 mensagens por dia, somadas às de login | [Gmail](https://support.google.com/mail/answer/22839) | No máximo um resumo por pessoa por dia e 200 por execução, valor configurável; quem ficou de fora vem primeiro no dia seguinte |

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
- **Decisão:** `APP_RUNTIME=local` troca os adapters. O banco é o PGlite, um PostgreSQL real que roda dentro do Node, com **as mesmas migrações e repositórios** da nuvem. Os arquivos vão para um pequeno servidor em outra porta, que imita as URLs assinadas. O login usa as mesmas telas, com contas em arquivo, e acrescenta um atalho para entrar como usuário de teste, um por papel e equipe. As mensagens de confirmação e recuperação vão para `.local/emails/`.
- **Descartado:** repositórios falsos em memória, que não exercitam as constraints; Supabase CLI, que exige Docker.
- **Trade-off aceito:** o PGlite não simula conexões concorrentes. Testes de concorrência rodam no CI contra um PostgreSQL comum, na versão usada pelo Supabase.
- **Trava de segurança:** a aplicação se recusa a iniciar em modo local quando estiver na Vercel.
- **Verificado:** índice único parcial, triggers de imutabilidade, `FOR UPDATE` em transação e geração de migração (PGlite 0.6.4, Drizzle 0.45.4). A integração com o Next.js será validada na F00.

### ADR-004: Visibilidade como dado, não como `if`
- **Contexto:** o isolamento do WIP vale para listas, buscas, contagens, links e notificações. Filtrar depois da consulta quebra a paginação e vaza totais.
- **Decisão:** `escopoDeVisibilidade(membro, disciplinasDaEquipe, liberacoes, fasesDaObra, agora)` devolve um objeto puro, que o repositório traduz para SQL. `podeVer(escopo, revisao)` usa o mesmo objeto para itens isolados. O escopo reúne o que o papel permite e, somadas, as liberações de pasta ainda válidas. Apontamentos têm escopo próprio, que ignora as liberações.
- **Trade-off aceito:** existem duas interpretações do escopo. Um teste compara as duas sobre a mesma massa de dados.

### ADR-005: Um evento alimenta auditoria e notificações
- **Contexto:** a F05 depende da F03 e da F04, e não deve reabrir os casos de uso delas.
- **Decisão:** todo caso de uso que altera dados chama `registrarEventos` na mesma transação. A F00 grava a auditoria; a F05 acrescenta ali a criação dos avisos, por uma tabela pura e exaustiva de evento para destinatários (`aviso.ts`). O resumo por e-mail sai depois, na rotina diária.
- **Trade-off aceito:** sem fila de mensagens; o resumo por e-mail sai uma vez ao dia, e um defeito ao criar avisos desfaz a ação de origem. A visibilidade é conferida de novo ao exibir e ao enviar.

### ADR-006: Cadastro aberto e convite por link
- **Revisão de 2026-12-27:** a versão anterior não tinha cadastro aberto e enviava o convite pelo e-mail do Supabase.
- **Revisão de 2027-01-01:** a F05 usa o SMTP do Gmail, e não o Resend, para o convite e o resumo.
- **Contexto:** o custo deve ser zero, mas o e-mail embutido do Supabase só alcança membros da conta e só envia mensagens de autenticação. Ele não serve para o resumo da F05.
- **Decisão:** qualquer pessoa cria conta. Há dois caminhos para entrar em um projeto:
  1. **E-mail confirmado:** os convites pendentes para aquele e-mail são aceitos sozinhos, ao confirmar, ao entrar ou no momento do convite, se a conta já existir.
  2. **Link do convite:** vai por e-mail a partir da F05 e também fica na tela, para o coordenador copiar e enviar. Quem o abre cria a conta ali mesmo ou entra com a que tem, desde que o e-mail seja o do convite. Vale só para aquele convite.
- **Por que dois:** sem confirmar o e-mail, qualquer um se cadastraria com o endereço de outra pessoa e entraria nos projetos dela. Conta criada por link **não** conta como e-mail confirmado; do contrário, um coordenador poderia criar a conta de um terceiro e entrar com ela em outro projeto.
- **Senha:** no cadastro aberto, só é criada depois de abrir o link do e-mail. Assim, quem usa o endereço de outra pessoa nunca fica com a senha da conta que ela confirmar.
- **E-mail:** até a F04, o Supabase envia só confirmação e recuperação, pelo SMTP de um Gmail criado para o sistema, e o convite não vai por e-mail. O SMTP próprio é necessário já na F00: o embutido não alcança pessoas de fora da conta e, em projeto novo gratuito, não deixa editar os modelos. Na F05, o mesmo Gmail passa a enviar também o convite e o resumo diário, agora pelo CDE (`IEmailGateway`). Resend e domínio próprio ficam para depois: trocar de provedor altera um adapter e a configuração do Supabase.
- **Descartado:** `inviteUserByEmail` do Supabase, que cria a conta antes de a pessoa se cadastrar e conflita com o cadastro aberto; Outlook como remetente, porque a Microsoft está encerrando o SMTP com senha.
- **Trade-off aceito:** sem domínio próprio, as mensagens saem de um endereço `@gmail.com`, com mais risco de cair em spam, e o limite diário do Gmail é dividido entre login, convites e resumos.

### ADR-007: Pastas de estado são calculadas, não gravadas
- **Revisão de 2026-12-27:** a versão anterior descartava pastas por estado e permissão por pasta. As pastas por estado são familiares a quem usa outros CDEs, e a coordenação precisa liberar acessos pontuais.
- **Contexto:** gravar arquivos em pastas de estado criaria uma segunda fonte de verdade, e arrastar um arquivo contornaria a aprovação.
- **Decisão:** a árvore tem os quatro estados no primeiro nível, mas eles são uma consulta sobre o estado das revisões. Disciplina e fase também são calculadas, a partir do código; só as subpastas são gravadas, uma vez, e valem para todos os estados. `policies.ts` nunca consulta a pasta para decidir transição ou vigência. Para visibilidade, a pasta só entra pelas liberações (ADR-009). O banco garante, por FK composta, que documento e subpasta tenham a mesma disciplina e fase.
- **Descartado:** mover arquivos entre estados; árvore totalmente livre, que permitiria um arquivo `EX` dentro de "Legal".
- **Trade-off aceito:** não há pasta que reúna várias disciplinas. Se o piloto sentir falta, entram as listas na v2: um documento poderá estar em várias, sem sair da pasta.

### ADR-008: Painel calculado na hora, por uma porta de leitura
- **Contexto:** o painel agrega documentos, submissões e apontamentos. Somar no Next.js exigiria carregar listas inteiras; espalhar as agregações pelos repositórios de escrita misturaria responsabilidades.
- **Decisão:** `IPainelRepository` faz as agregações em SQL sobre os dados atuais. `consultarPainel` exige `COORDENADOR` antes de consultar. As definições (em aberto, vencido, estado mais avançado) ficam em `core/domain/`, e o SQL as segue. Os gráficos usam o componente `chart` do shadcn/ui.
- **Descartado:** tabela de totais ou *materialized view*, que poderia divergir das listas e não se justifica no volume do piloto.
- **Trade-off aceito:** cada abertura refaz as contas. Não há fotografia de dias passados: só têm evolução no tempo os dados com data própria, como criação e encerramento.
- **Teste:** cada total do painel é comparado com a contagem da lista para a qual ele aponta.

### ADR-009: Liberação de pasta só acrescenta acesso
- **Contexto:** a coordenação precisa abrir uma pasta a alguém antes da hora, como mostrar o WIP das plantas à Estrutura por um prazo.
- **Decisão:** `LiberacaoPasta` soma estados visíveis ao que o papel já permite, para ver e baixar. Aponta para disciplina, fase ou subpasta e alcança as subpastas. A validade é conferida na consulta, com `agora`; não há rotina que remova acessos vencidos.
- **Descartado:** bloqueios que escondam o que o papel mostra. Com regras de sinais opostos, fica difícil explicar por que alguém vê ou não um arquivo.
- **Trade-off aceito:** mover um documento, ou uma subpasta, pode mudar quem o vê. O caso de uso devolve quem ganha e quem perde acesso, e a tela informa.
- **Segurança:** URL de download já emitida continua válida até expirar, mesmo depois de removida a liberação. Por isso a expiração é curta.

### ADR-010: RFI e apontamento no mesmo agregado
- **Contexto:** os dois têm responsável, prazo, localização, imagens e status, e dividem lista e detalhe. Diferem em quem abre, quem vê e no que afetam.
- **Decisão:** uma tabela com `tipo` e, no domínio, uma *discriminated union*, para que o compilador não aceite visibilidade interna em RFI nem número em apontamento de projeto. `CHECK` no banco repete a separação. O status é o mesmo; "Respondido" é só o texto exibido para `RESOLVIDO` em RFI.
- **Numeração:** contador por projeto, incrementado com a linha do `Projeto` travada; único por (`projeto`, `numero`).
- **Descartado:** entidade separada, que repetiria imagens, filtros e consultas do painel.
- **Trade-off aceito:** toda consulta precisa respeitar `tipo`. O escopo de apontamentos o trata, e a matriz de acesso o testa.

### ADR-011: Administrador geral fora dos papéis do projeto
- **Contexto:** alguém precisa criar projetos e indicar coordenadores, mas um papel com acesso a tudo furaria o isolamento do WIP e a segregação.
- **Decisão:** `adminGeral` é uma marca do `Usuario`, não um valor de `papel`. Ela só entra nas políticas de criar projeto e de gerir nome, equipes, membros e convites. `escopoDeVisibilidade` não a recebe como argumento, então ela não pode ampliar o que se vê. A marca é concedida por script, com registro na auditoria.
- **Descartado:** quinto papel `ADMIN`, que obrigaria todas as regras de documento a tratá-lo; administrador como coordenador automático de todos os projetos.
- **Trade-off aceito:** o administrador pode se tornar coordenador de qualquer projeto e, assim, ver o conteúdo. O sistema não impede, mas registra.

### ADR-012: Posição do apontamento em formato próprio, para PDF e 3D
- **Contexto:** o apontamento precisa indicar o ponto exato na prancha (F04) e, na v2, no modelo 3D. Gravar o que a biblioteca de visualização produz prenderia os dados a ela.
- **Decisão:** a posição é opcional, um value object de `core/domain/`, em *discriminated union* por `tipo`:
  - `PRANCHA` (F04): arquivo, página e `x`, `y` como fração de 0 a 1 da página visível, já na rotação em que ela é exibida, a partir do canto superior esquerdo. Não depende de zoom, de tela nem de biblioteca.
  - `MODELO` (v2, só previsto): arquivo IFC, `GlobalId` dos elementos, ponto e câmera, com os conceitos do BCF, o formato aberto da buildingSMART para trocar apontamentos BIM. Os detalhes ficam para a spec do visualizador.
- **Ligada ao arquivo, não ao documento:** o arquivo é imutável, então a marca nunca sai do lugar. Ele precisa ser da revisão de origem do apontamento.
- **Visibilidade:** quem não pode ver o arquivo não recebe a posição, nem a indicação de que ela existe. É o caso da marca feita em uma versão ou revisão que ela não abre, em um apontamento depois levado para as equipes.
- **Bibliotecas de visualização:** cada uma é importada por um só módulo de `src/components/`, que converte entre as coordenadas dela e as nossas. Não há porta: desenhar é apresentação, e nenhum caso de uso depende disso.
- **Descartado:** gravar a marca dentro do PDF, que alteraria um arquivo imutável; coordenadas em pixels ou no formato da biblioteca; criar já as colunas do 3D, sem um visualizador que as teste.
- **Trade-off aceito:** a marca não acompanha a nova revisão. No 3D isso poderá mudar, se o `GlobalId` se mantiver entre as exportações.

### ADR-013: Quem envia escolhe entre nova versão e nova revisão
- **Contexto:** a F02 só aceitava o RXX seguinte depois de a revisão sair do WIP. No primeiro uso real, o arquivo `R01` foi recusado; reenviado como `R00`, virou uma versão que a lista não mostrava. Na prática existem os dois casos: o ajuste pequeno, que mantém o selo, e a alteração que muda o selo, também em WIP.
- **Decisão:** o RXX do nome decide, e a tela Enviar permite trocar. A revisão em `WIP` superada passa a `ARQUIVADO`, que só a coordenação e a equipe da disciplina veem. A equipe pode retomar uma arquivada mais nova que todas as já compartilhadas, com o número original, para não divergir do selo.
- **Descartado:** uma revisão nova para todo arquivo, que obrigaria a mudar o selo a cada ajuste; só versões em WIP, que recusava o número escrito no selo; um quinto estado para o WIP superado; retomar com número novo.
- **Trade-off aceito:** quem está fora da equipe vê saltos de número e deixa de abrir uma revisão compartilhada quando ela é substituída.
- **Segurança:** `ARQUIVADO` passa a conter o que nunca saiu do WIP. Nenhuma regra pode tratá-lo como público entre projetistas.

---

## 7. Blast Radius e Trabalho Paralelo

| Nível | Mudanças | Modelo sugerido | Revisão humana |
| :--- | :--- | :--- | :--- |
| **Alto (5)** | `policies.ts`, estados, `escopoDeVisibilidade`, liberações de pasta, migrações, triggers, contas e convites, `infra/cloud/`, `container.ts`, `registrarEventos` | Opus (spec) + Sonnet (código) | **Obrigatória** na `spec.md` e no PR |
| **Médio (3)** | Novos casos de uso, filtros, rotina diária, `infra/local/` | Sonnet | Amostragem no `contract.md` + CI verde |
| **Baixo (1)** | Textos, badges, ajustes visuais | Haiku ou Sonnet | CI + revisão por outro modelo |

**Worktrees**
- Cada um usa porta e pasta `.local/` próprias. Só um processo abre o banco local por vez; os testes E2E usam uma pasta separada.
- O schema tem um arquivo por feature. Quem integra depois refaz sua migração sobre a `main`.
- **Onda 3:** o alerta de apontamentos na aprovação e os destinos ao pedir aprovação cruzam F03 e F04. A F03 entrega pedido e aprovação sem eles; a F04 os acrescenta como última etapa, já sobre a F03 integrada.
- **F02:** `escopoDeVisibilidade` já nasce com liberações e fases da obra. Acrescentá-las depois obrigaria a rever todas as consultas.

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
| Todo `src/` (F02, F05) | Proibir `pdfjs-dist` fora de `components/lib/leitor-de-pdf.ts`, `hash-wasm` fora de `enviar/worker-de-hash.ts` e `nodemailer` fora de `infra/cloud/email-smtp.ts` |
| `src/components/**`, `src/app/**` | Proibir comparação com `papel` ou `role` e classes de cor da paleta padrão do Tailwind (`no-restricted-syntax`) |

### Testes permanentes
- **Matriz de acesso:** todos os papéis, em todos os estados e fases, incluindo outra equipe, outro projeto e liberações válidas, vencidas e removidas; e, para apontamentos, `INTERNO`, `EQUIPES_SELECIONADAS`, `TODAS_EQUIPES` e `RFI`.
- **Equivalência** entre `podeVer` e o filtro SQL.
- **Constraints e triggers** exercitados diretamente no banco.
- **Concorrência (CI):** duas aprovações simultâneas, dois envios do mesmo `RXX`, dois RFIs abertos ao mesmo tempo e a saída simultânea dos dois últimos coordenadores.

---

## 9. Pendências

| # | Pendência | Resolver até |
| :--- | :--- | :--- |
| 1 | O piloto com cliente e obra se enquadra em "não comercial"? Se não, a Vercel exige o plano Pro (US$ 20/mês) ou outra hospedagem | Antes do piloto |
| 2 | Domínio próprio e provedor de e-mail dedicado, para sair do limite e do endereço do Gmail | Quando o Gmail não bastar |
| 3 | Rotina de cópia do banco e dos arquivos, com teste de restauração | Antes do piloto |
| 4 | Nome do arquivo no download (F06): a documentação do R2 não menciona `response-content-disposition`. A F02 não depende disso, porque grava o nome na cópia definitiva; a F06, que põe o estado no nome, sim. Testar; se falhar, o browser baixa o conteúdo e define o nome | Estágio 6 da F02 |
| 5 | Para o projetista, uma `R00` publicada com `R01` compartilhada aparece como "Substituída", embora siga vigente para a obra. Confirmar o texto do selo | Spec da F06 |
| 6 | Coordenador que antes era projetista pode decidir sobre o que ele mesmo enviou ou pediu? | Resolvida: pode, com aviso na tela e registro na auditoria |
| 7 | Componente para mostrar o PDF na página do documento: escolher e testar com pranchas grandes, no computador e no celular | Escolhido o PDF.js (spec da F02, decisão 6), aprovado no computador. O teste em aparelhos Android e iPhone foi adiado em 2026-12-29 e não impede a F02 |
| 8 | Abrir a prancha na página também entrega o arquivo ao browser. Definir se conta como download na auditoria e no aviso de revisão substituída | Resolvida: evento próprio, `PRANCHA_ABERTA`; só o download gera o aviso |
| 9 | Uma revisão pode ser vigente no pré-executivo quando o executivo já foi publicado. Definir se "Verificar arquivo" e o selo avisam que há fase mais nova, sem revelar o que a pessoa não pode ver | Spec da F06 |
| 10 | Trocar a equipe de uma disciplina que já tem documentos: a nova equipe assume o WIP e os apontamentos internos, ou eles ficam com a equipe autora? | Resolvida: a nova equipe assume tudo, e a antiga deixa de ver |

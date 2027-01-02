# Spec — F05: Notificações

- **Status:** aprovada em 2027-01-01
- **Feature PRD:** `F05`
- **Blast Radius:** Alto (5): migração, `registrarEventos` (roda em toda ação que grava), `container.ts`, `infra/cloud/` e a primeira rota sem sessão. O PRD estimava Médio (3).
- **Revisão Humana Obrigatória:** Sim (pontos na seção 7)
- **Dependências:** `F03` e `F04`, já na `main`

---

## 1. Resumo Técnico

Cada pessoa passa a ter, em cada projeto, uma lista de **avisos** sobre o que a afeta, com um sino e um contador na barra superior. Os avisos nascem dos eventos que os casos de uso já registram (ADR-005), na mesma transação, sem reabrir F03 e F04. Uma rotina diária envia por e-mail um resumo do que ainda não foi lido. O convite também passa a ir por e-mail, e o link para copiar continua.

Na tela e no código, o termo é **aviso**. "Notificação" fica só no nome da feature, da porta e da tabela já previstas na arquitetura.

**Decisões confirmadas em 2027-01-01**

| Assunto | Decisão |
| :--- | :--- |
| Envio de e-mail | SMTP do Gmail do sistema, o mesmo da confirmação de conta. Resend e domínio próprio ficam para depois |
| Nova revisão compartilhada ou publicada | Avisa todos os que a veem; as do mesmo lote viram um só aviso |
| Apontamento atualizado | Comentário, resolução, encerramento, reabertura e prazo avisam o autor e o responsável |
| Convite | Vai por e-mail e mantém o link na tela |

**Fora desta feature**

| Item | Onde entra |
| :--- | :--- |
| Avisos de RFI | F08, que acrescenta os tipos à mesma tabela de regras |
| Alerta de espaço em 80% por e-mail e limpeza de envios vencidos | Não entram. O uso já aparece na tela, e a reserva vencida deixa de contar sozinha (F02, decisão 11) |
| Avisos instantâneos no navegador ou no celular, e escolha por tipo de aviso | v2 |

---

## 2. Regras

### Quem é avisado

Quem fez a ação nunca é avisado dela. Só entra quem é membro ativo e pode ver o item **depois** da ação. "Equipe" é a da disciplina do documento.

| Evento registrado | Aviso | Para quem |
| :--- | :--- | :--- |
| `APROVACAO_PEDIDA` | Pedido de aprovação | Coordenadores |
| `REVISAO_COMPARTILHADA` | Revisão substituída | Quem baixou uma anterior (regra abaixo) |
| `REVISAO_COMPARTILHADA` | Pedido aprovado | Equipe |
| `REVISAO_COMPARTILHADA` | Nova revisão compartilhada | Os demais que a veem |
| `PEDIDO_DEVOLVIDO` | Pedido devolvido, com o motivo | Equipe |
| `REVISAO_PUBLICADA` | Revisão substituída | Quem baixou uma anterior (regra abaixo) |
| `REVISAO_PUBLICADA` | Nova revisão publicada, com a indicação de ressalvas | Os demais que a veem, também a equipe |
| `ACESSO_LIBERADO` | Acesso a uma pasta | O membro, ou todos da equipe que recebeu |
| `APONTAMENTO_CRIADO`, `_ATUALIZADO` e `_VISIBILIDADE_ALTERADA` | Apontamento atribuído | O novo responsável, só se mudou |
| `APONTAMENTO_ATUALIZADO` | Prazo alterado | Autor e responsável, só se o prazo mudou |
| `APONTAMENTO_COMENTADO`, `_REABERTO` e `_STATUS_ALTERADO` para `RESOLVIDO` ou `ENCERRADO` | Comentário, reabertura, resolução ou encerramento | Autor e responsável |

- **Um aviso por pessoa para cada evento.** Se mais de uma linha servir, vale a primeira na ordem da tabela: o novo responsável recebe "atribuído", e não também "prazo alterado".
- Os demais eventos não avisam ninguém, inclusive iniciar um apontamento, editar texto, anexar imagem e mover documento.
- Os apontamentos resolvidos ou liberados pela aprovação (destinos da F04) seguem as mesmas linhas, porque geram os mesmos eventos.

### Revisão substituída

Recebe este aviso, no lugar de "nova revisão", quem cumpre as três condições:
1. a última revisão do documento que baixou é anterior à nova. Vale `ARQUIVO_BAIXADO`, também de antes da F05; `PRANCHA_ABERTA` não conta;
2. pode ver a nova;
3. a nova ainda não valia para essa pessoa. Quem já via a `R02` compartilhada foi avisado naquele momento; na publicação, recebe o aviso comum.

A obra, que só vê publicadas, é avisada na publicação. Para a equipe, "substituída" vale mais que "pedido aprovado", por dizer que o arquivo baixado ficou velho; o texto informa as duas coisas. Uma `WIP` superada por um envio **não** gera aviso: ela nunca foi vigente.

### Agrupamento

- Cada fato é uma linha por pessoa. Linhas do mesmo **grupo** aparecem como um aviso só: "12 revisões de Arquitetura compartilhadas por Ana".
- Uma linha entra em um grupo existente se o grupo ainda não foi lido, começou há menos de 30 minutos e tem a mesma chave. Senão, abre outro.
- Chave: tipo, autor e disciplina, para documentos e atribuições; tipo e apontamento, para os demais avisos de apontamento. Liberação de pasta não agrupa.
- O contador conta grupos. O grupo com mais de um item se expande na tela, com um link por item.

### O que continua à vista

A visibilidade é conferida de novo ao listar, contar e enviar (ADR-005), na própria consulta:
- Revisão, apontamento ou pasta que a pessoa deixou de ver: o aviso some da lista e do contador. Nada indica que existiu.
- Pedido de aprovação: só aparece enquanto espera decisão e para quem coordena. Decidido por outro, some.
- Aprovação e devolução: só para quem `podeVerVersoesInternas` naquela disciplina. Trocar a equipe da disciplina esconde os antigos.
- Liberação encerrada ou vencida: some. Se a subpasta não tem nada que a pessoa veja, o aviso cita só "documentos de Arquitetura", sem o nome dela (Invariante 2).
- O aviso pertence ao **vínculo** (`membro`), não à conta: quem sai e volta não recupera os antigos. Administrador geral que não é membro não tem sino.

### Leitura

A leitura só vem de um ato da pessoa: abrir um aviso ou "Marcar todos como lidos". Abrir um aviso marca os itens do grupo que estavam na página carregada, e não só o item aberto. "Marcar todos" alcança só os que existiam quando a página carregou. Item que chegou depois, ou que a pessoa não pode ver, continua não lido (decisão do Arthur em 2027-01-01). Lido não volta a não lido.

### Resumo diário

- Sai uma vez por dia, entre 7h e 8h de Brasília, com no máximo um e-mail por pessoa, somando todos os projetos dela.
- Entram os avisos não lidos, ainda visíveis, dos últimos 7 dias e que não foram em resumo anterior. Sem nenhum, não há e-mail.
- Traz até 20 grupos por projeto e "e mais N", com links. Mostra código, título, apontamento e quem agiu. **Não** traz motivo de devolução, ressalvas nem texto de comentário: isso se lê no CDE.
- A pessoa liga e desliga em Meu perfil. Nasce ligado. O convite não depende dessa escolha.
- Também vai para conta criada pelo link do convite, sem e-mail confirmado: o endereço é o que a coordenação convidou.

### Convite por e-mail

- Enviado depois de o convite estar gravado, em três casos: convidar membro, gerar novo link e indicar o primeiro coordenador ao criar o projeto.
- Se a pessoa já tem conta confirmada e entrou direto, o e-mail diz que ela foi incluída, sem token.
- Falha ou demora acima de 10 segundos não desfaz nada: a tela mostra o link e diz que o e-mail não foi enviado.

---

## 3. Arquivos e Camadas Afetadas

| Camada | Arquivo (criar/editar) | Responsabilidade |
| :--- | :--- | :--- |
| `src/core/domain/` | `aviso.ts` (criar) | Tipos de aviso, regra evento → destinatários, prioridade, chave e janela do grupo, textos da tela e do resumo |
| | `usuario.ts` (editar) | Preferência `resumoPorEmail` |
| `src/core/ports/` | `notificacao-repository.ts`, `email-gateway.ts` (criar) | `INotificacaoRepository`; `IEmailGateway.enviar({ para, assunto, texto, html })` |
| | `evento-repository.ts` (editar) | Última revisão baixada por pessoa em um documento; substitui o `downloadsDaRevisao` previsto |
| | `unit-of-work.ts`, `projeto-repository.ts`, `usuario-repository.ts` (editar) | Novo repositório na transação; leitura da liberação e da preferência |
| `src/core/use-cases/` | `notificar.ts` (criar) | Chamado só por `registrarEventos`; grava os avisos |
| | `registrar-eventos.ts` (editar) | Auditoria e, em seguida, `notificar` |
| | `listar-avisos.ts`, `marcar-avisos-lidos.ts`, `contar-avisos.ts` (criar) | Lista paginada, leitura e contador |
| | `enviar-resumo-diario.ts`, `enviar-convite.ts` (criar) | E-mails, sempre fora da transação |
| | `abrir-projeto.ts`, `alterar-perfil.ts`, `consultar-perfil.ts` (editar) | Contador na moldura; preferência |
| `src/infra/` | `db/schema/f05-notificacoes.ts`, migração `0011` (criar) | Seção 4 |
| | `db/repositorios/notificacao-repository.ts` (criar), `db/unit-of-work.ts` e os três repositórios das portas acima (editar) | Consultas filtradas por `escopoEmSql` e `escopoDeApontamentosEmSql` |
| | `cloud/email-smtp.ts` (criar), `local/email-local.ts` (criar) | `nodemailer`, dependência nova; gravação em `.local/emails/` |
| | `config.ts`, `container.ts` (editar) | `email: IEmailGateway \| null`, endereço do site e segredo da rotina |
| `src/components/` | `domain/SinoDeAvisos.tsx`, `domain/ListaDeAvisos.tsx` (criar) | Sino com contador; lista com grupos |
| | `domain/AppShell.tsx`, `domain/UserMenu.tsx`, `domain/LinkDoConvite.tsx` (editar) | Lugar do sino; item "Avisos por e-mail"; resultado do envio |
| `src/app/` | `(sessao)/p/[projetoId]/avisos/` (criar) | Página, action, endereços e carregando |
| | `(sessao)/perfil/`, `(sessao)/projetos/actions.ts`, `configuracoes/actions.ts`, `(sessao)/layout.tsx`, `(sessao)/moldura.tsx` (editar) | Preferência, convite e moldura. A região dos *toasts*, hoje rotulada "Avisos", passa a "Confirmações" |
| | `api/rotina-diaria/route.ts` (criar) | Confere o segredo e chama `enviarResumoDiario` |
| Raiz | `vercel.json`, `.env.example`, `eslint.config.mjs`, `playwright.config.ts` (editar) | Cron; variáveis; `nodemailer` só em `cloud/email-smtp.ts`; `notificar` na lista de casos de uso sem escopo |

Nenhum caso de uso da F03 ou da F04 muda.

**Consequências na documentação (Estágio 1)**
- `PRD.md`: decisões da seção 1, resumo desligável, convite por e-mail e blast radius da F05.
- `ARCHITECTURE.md`: ADR-006 (Gmail no lugar do Resend, com a troca futura), tabela da stack, portas, casos de uso, limites de e-mail, rotina diária só com o resumo e pendência 2 sem o prazo "antes da F05".
- `design-system.md`: tela Avisos, sino, celular e componentes novos.
- `nuvem.md`: variáveis, senha de aplicativo e conferência do cron.

---

## 4. Dados

**`notificacao`**: uma linha por fato e pessoa.

| Coluna | Observação |
| :--- | :--- |
| `id`, `projeto_id`, `membro_id` | FK composta com `membro` |
| `tipo`, `grupo`, `ator_usuario_id`, `ocorrido_em` | `grupo` é um `uuid` comum às linhas agrupadas |
| `disciplina_id`, `documento_id`, `revisao_id`, `submissao_id`, `apontamento_id`, `liberacao_id`, `revisao_baixada_id` | Alvos, com FK composta por projeto. Um `CHECK` diz quais cada tipo exige |
| `lida_em`, `resumida_em` | Nulas até a leitura e até entrar em um resumo enviado |

- Guarda só referências. Código, título e motivo são lidos na hora, para nada ficar copiado fora do alcance do escopo.
- Excluir uma disciplina apaga em cascata as liberações dela; os avisos vão junto (`ON DELETE CASCADE`). Sem isso, a exclusão passaria a falhar.
- Índice parcial dos não lidos por `membro_id`, para o contador, que roda em toda página.

**`resumo_enviado`**: `usuario_id`, `dia` (de Brasília), `situacao` (`ENVIANDO`, `ENVIADO`, `FALHOU`) e horários. Único por (`usuario_id`, `dia`).

**`usuario.resumo_por_email`**: `boolean not null default true`.

A migração só acrescenta. A versão do site que está no ar continua funcionando depois dela.

---

## 5. Fluxo Principal

```text
Ação (ex.: aprovarPedido)                     Vercel Cron, 10:00 UTC
  │ transação                                   │ GET /api/rotina-diaria
  ▼                                             │ Authorization: Bearer CRON_SECRET
registrarEventos ─▶ evento (auditoria)          ▼
  │                                           enviarResumoDiario, pessoa por pessoa
  └▶ notificar                                  │ 1. transação: reserva (pessoa, dia) e lê
       │ 1. o tipo avisa alguém? não: sai       │    os avisos com o escopo de agora
       │ 2. lê membros, disciplinas,            │ 2. fora dela: IEmailGateway.enviar
       │    liberações e downloads              │ 3. transação: marca ENVIADO e
       │ 3. destinatariosDoEvento (puro)        │    resumida_em, ou FALHOU
       └▶ notificacao                           ▼
            │                                 SMTP do Gmail (nuvem) ou .local/emails (local)
            ▼
  sino e /p/[projetoId]/avisos (filtro por escopo na consulta)
```

### Telas

- **Sino:** na barra superior, à esquerda da conta, só dentro de um projeto. É um link para a página, com o contador de não lidos daquele projeto (acima de 99, "99+") e o nome "Avisos, 3 não lidos". Atualiza a cada navegação, sem consulta periódica.
- **Página Avisos** (`/p/[projetoId]/avisos?filtro=&pagina=`): "Não lidos" e "Todos", do mais novo ao mais antigo, 20 grupos por página, separados por dia. Cada aviso diz o que houve, quem fez e há quanto tempo; o não lido se distingue também sem depender da cor. Funciona a partir de 360 px, porque obra e cliente a usam.
- **Destinos:** pedido → Aprovações, com o item aberto; revisão → página do documento naquela revisão; apontamento → o apontamento aberto; pasta → Documentos naquele lugar.
- **Meu perfil:** cartão "Avisos por e-mail", com uma opção. O item do menu da conta, já previsto no design system, leva a ele.

---

## 6. Decisões Técnicas e Trade-offs

1. **Avisos gravados, e não calculados da auditoria.** É preciso guardar quem leu e quem foi avisado na hora do fato. *Custo:* uma linha por pessoa; no piloto, um lote de 50 pranchas grava cerca de 1.250. É texto curto, e nada é apagado no MVP.
2. **Na mesma transação.** Nenhuma ação fica sem aviso, e nenhum aviso fica sem ação. *Custo:* um defeito em `notificar` derrubaria a ação de origem. Por isso a regra é pura e testada para todos os tipos de evento, com verificação de exaustividade pelo compilador.
3. **Grupo decidido ao gravar.** Calculá-lo ao ler mudaria os grupos depois de lidos. A janela de 30 minutos, e não só o lote exato, existe porque a tela Enviar faz um pedido de aprovação por documento.
4. **Por projeto, e não uma caixa única.** Cada consulta usa o escopo de um só projeto, como o resto do CDE. *Custo:* quem está em três projetos vê três sinos; o e-mail junta tudo.
5. **Gmail por SMTP.** Sem custo nem domínio, e a [Vercel mantém abertas as portas 465 e 587](https://vercel.com/kb/guide/sending-emails-from-an-application-on-vercel). *Custo:* o limite de cerca de [500 mensagens por dia](https://support.google.com/mail/answer/22839) é dividido com os e-mails de login, e o risco de cair em spam é maior. O resumo para em 200 por execução, valor configurável, ou aos 240 segundos, porque a [Vercel encerra a função aos 300](https://vercel.com/docs/functions/limitations) no plano gratuito; quem ficou de fora vem primeiro no dia seguinte. Trocar de provedor altera um adapter.
6. **Reserva por pessoa e dia antes de enviar.** O [cron da Vercel](https://vercel.com/docs/cron-jobs/manage-cron-jobs) não repete uma execução que falhou e pode disparar a mesma duas vezes. A reserva única impede o segundo e-mail no dia. Se o processo cair entre enviar e marcar, os avisos se repetem no dia seguinte: repetir é melhor que perder.
7. **E-mail fora da transação**, como a URL do R2. SMTP lento não pode segurar a trava do projeto.
8. **Endereço do site em variável.** Os links dos e-mails usam `APP_URL`, nunca o cabeçalho da requisição, que poderia ser forjado para levar o token do convite a outro site.
9. **Configuração opcional na nuvem**, como o R2: `EMAIL_SMTP_USUARIO`, `EMAIL_SMTP_SENHA` e `APP_URL`, todas ou nenhuma. Sem elas, o CDE funciona só com o sino e o link do convite. Sem `CRON_SECRET`, a rotina recusa tudo.

---

## 7. Riscos e Pontos para Revisão Humana

**Confirmados em 2027-01-01**

| # | Ponto | Adotado |
| :--- | :--- | :--- |
| 1 | Aprovação e devolução avisam só quem pediu ou toda a equipe? | Toda a equipe, como já ocorre em Meus projetos |
| 2 | Decisões separadas, mas próximas, também se agrupam | Sim, em até 30 minutos, com o mesmo autor e a mesma disciplina |
| 3 | `WIP` superada por um envio avisa quem a baixou? | Não. O PRD diz "substituída", e WIP nunca é vigente |
| 4 | Resumo para conta sem e-mail confirmado | Sim. O endereço foi indicado pela coordenação |
| 5 | Conteúdo no e-mail | Código, título e nome de quem agiu. Motivos, ressalvas e comentários, não |
| 6 | Iniciar um apontamento (`EM_ANDAMENTO`) | Não avisa |

**Riscos**
- **Vazamento:** aviso é um caminho novo até o WIP. A varredura por papel da F03 e da F04 passa a incluir lista, contador e e-mail.
- **Desempenho:** `notificar` roda dentro da trava do projeto, e um lote de 50 a repete 50 vezes. Eventos sem aviso, como download e abertura de prancha, saem antes de qualquer consulta. O contador só monta o escopo se houver algo não lido.
- **Gravações simultâneas (aceito pelo Arthur em 2027-01-01):** as ações em apontamentos travam o projeto em modo compartilhado. Dois comentários quase simultâneos podem abrir dois grupos, e "Marcar todos" pode, em uma janela de milissegundos, alcançar um aviso que ainda não estava gravado quando a página carregou. Evitar isso exigiria uma trava exclusiva a cada comentário.
- **Item que volta a ser visível (aceito pelo Arthur em 2027-01-01):** se um item oculto ao carregar a página volta a ser visível antes do clique, abrir o grupo ou "Marcar todos" também o marca, sem que a pessoa o tenha visto. O corte é pela ordem de gravação.
- **Rota sem sessão:** é a primeira. Só aceita o segredo, comparado em tempo constante, e a resposta traz apenas totais.
- **Senha do Gmail:** trocar a senha da conta Google [revoga as senhas de aplicativo](https://support.google.com/accounts/answer/185833), e o login por e-mail pararia junto. Registrar em `nuvem.md`.
- **Base da F04:** a migração `0010` já está na nuvem (confirmado pelo Arthur em 2027-01-01), mas o contrato da F04 segue com quase todos os critérios desmarcados. Um defeito dela pode aparecer como defeito dos avisos.
- **Em paralelo com F06 e F07:** se outra delas criar migração, quem integrar depois refaz a sua sobre a `main`. As três mexem na moldura do projeto.

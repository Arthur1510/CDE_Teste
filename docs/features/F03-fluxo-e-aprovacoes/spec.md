# Spec — F03: Fluxo ISO 19650 e aprovações

- **Status:** aprovada em 2026-12-31
- **Feature PRD:** `F03`
- **Blast Radius:** Alto (5): máquina de estados, `policies.ts`, o que cada papel vê, migração com triggers e confirmação do envio
- **Revisão Humana Obrigatória:** Sim (pontos na seção 7)
- **Dependências:** `F02` e `F02B`, integradas na `main`

---

## 1. Resumo Técnico

O projetista pede aprovação ao enviar, ou depois, pela página do documento. A coordenação decide em uma fila comum: **aprovar** compartilha a revisão com todas as equipes, e **devolver** diz o que corrigir. Depois, a própria coordenação **publica** as compartilhadas, com ou sem ressalvas. É a primeira vez que uma revisão sai de `WIP` pela interface. A feature entrega também a consulta à auditoria.

**Decisões tomadas para esta spec (2026-12-31)**

| Assunto | Decisão |
| :--- | :--- |
| Entrada na fila | A tela Enviar traz "Pedir aprovação" já marcado. Quem desmarca guarda em WIP e pede depois |
| Da entrega direto para Publicado | Não. Toda revisão passa antes por Compartilhado |
| Quem inicia a publicação | A coordenação publica direto, sem pedido. **Muda o PRD**, em que o projetista submetia |
| Coordenador que enviou o arquivo quando era projetista | Pode decidir, com aviso na tela e registro na auditoria (pendência 6 da arquitetura) |

**Consequências**
- Só existe pedido de **compartilhamento**. "Devolver um pedido de publicação" deixa de existir: a compartilhada que não serve para publicar segue como está até chegar uma revisão nova.
- Sem pedido de publicação, a regra do "pedido superado" da arquitetura (seção 2, item 3) também sai.

**Fora desta feature**

| Item | Onde entra |
| :--- | :--- |
| Alerta de apontamentos ao decidir e ao publicar, e destinos ao pedir aprovação | F04 |
| Registrar o que precisa ser revisto em uma compartilhada | F04, com o apontamento. Até lá, o recado é dado fora do CDE |
| Avisar as pessoas de pedido, aprovação, devolução e publicação | F05. Até lá, a devolução aparece em Meus projetos, na lista e na página |
| Ressalvas e estado no nome do arquivo baixado | F06 |
| Tempo até a decisão e percentual de devolvidos | F07, com os dados gravados aqui |
| Pedir aprovação de várias revisões de uma vez, fora da tela Enviar | Sem feature |
| Desfazer um compartilhamento ou uma publicação | Sem feature: corrige-se com uma revisão nova |
| Exportar a auditoria | v2 |

---

## 2. Regras

### Transições

| Ação | Quem | De → para | O que muda junto |
| :--- | :--- | :--- | :--- |
| Pedir aprovação | Projetista da equipe da disciplina | Segue em `WIP` | Cria a `Submissao` `PENDENTE` |
| Cancelar o pedido | Projetista da equipe da disciplina | Segue em `WIP` | Pedido `CANCELADA`; o documento destrava |
| Aprovar | Coordenação | `WIP` → `COMPARTILHADO` | Pedido `APROVADA`; a compartilhada anterior, se há, vai para `ARQUIVADO` |
| Devolver, com motivo | Coordenação | Segue em `WIP` | Pedido `DEVOLVIDA`; o documento destrava, e a versão atual se encerra |
| Publicar, com ou sem ressalvas | Coordenação | `COMPARTILHADO` → `PUBLICADO` | A publicada anterior, se há, vai para `ARQUIVADO` |

- Compartilhar não mexe na publicada: a obra segue com a `R00` enquanto as equipes já veem a `R01`.
- **Novo ciclo antes de publicar:** a compartilhada não recebe arquivos. A correção chega como RXX novo, em `WIP`, e a compartilhada segue valendo até a nova ser aprovada. O ciclo se repete quantas vezes for preciso; devolver a nova não muda nada para as outras equipes.
- **Publicar com uma revisão mais nova a caminho** é permitido, mas a tela avisa: "R02 em WIP", "R02 esperando decisão" ou "R02 devolvida". O pedido da mais nova não muda e, se for aprovada depois, ela é compartilhada enquanto a `R01` segue publicada.
- Aprovar e publicar só valem sobre o que a pessoa tinha à vista. Se outro já decidiu, a resposta diz o que houve e quem foi: "Já aprovada por Rafael Nogueira".

### Pedido

- Vale para a revisão em `WIP`, com qualquer formato. Um só pendente por revisão.
- O pedido diz a versão que a pessoa via. Se ela mudou, é recusado, e a tela mostra a atual.
- **Congelamento:** com pedido pendente, o documento não recebe arquivo, nem da mesma revisão nem da seguinte, e nenhuma revisão dele é retomada. A mensagem diz a saída: "A R01 espera a decisão da coordenação. Cancele o pedido para enviar outro arquivo". Mover de pasta continua livre.
- **Depois de uma devolução**, a versão devolvida não recebe mais nada: o próximo arquivo com o mesmo RXX abre outra versão, qualquer que seja o formato. Assim, o que a coordenação avaliou continua registrado. Também se pode enviar o RXX seguinte ou pedir de novo sem mudar nada; quem decide vê a devolução anterior.
- **Situação do pedido**, só para a revisão em `WIP`:

| Situação | Quando |
| :--- | :--- |
| `PENDENTE` | Há pedido sem decisão |
| `DEVOLVIDO` | O último pedido foi devolvido, e a versão ainda é a mesma |
| `SEM_PEDIDO` | Nos demais casos |

- Trocar a equipe da disciplina passa o pedido à nova. A saída de quem pediu não o afeta.

### "Pedir aprovação" na tela Enviar

- Uma só opção para o lote, ao lado do botão de enviar, sempre marcada ao abrir. Não muda durante o envio.
- **Um pedido por documento**, quando todos os seus arquivos no lote tiverem chegado. Pedir no primeiro congelaria a revisão antes de o DWG chegar.
- Se um dos arquivos falha ou está com problema, o pedido espera, e as linhas recebidas dizem: "Recebido. O pedido sai quando os outros arquivos desta prancha chegarem". Corrigir, tentar de novo ou tirar a linha do lote resolve.
- Se só o pedido falha, os arquivos ficam em WIP, e a linha oferece "Pedir de novo".
- **O que mudou:** com a opção marcada, o texto do documento também acompanha o pedido, e o campo avisa: "Quem puder ver a revisão lerá este texto". Nesse caso há um só texto por documento. Desmarcada, ele continua sendo a anotação interna da F02B.

### Textos

| Texto | Obrigatório | Limite | Quem lê |
| :--- | :--- | :--- | :--- |
| O que mudou, do pedido | Não | 1.000 (200 na tela Enviar) | Antes da aprovação, a equipe e a coordenação; depois, todos os que veem a revisão |
| Motivo da devolução | Sim | 1.000 | A equipe da disciplina e a coordenação |
| Ressalvas | Só em "Publicar com ressalvas" | 1.000 | Todos os que veem a revisão, inclusive obra e cliente |

- Aceitam quebra de linha; a tabulação vira espaço. Nenhum pode ser alterado depois.
- A anotação de cada arquivo (F02B) continua só da equipe e da coordenação.

### Quem vê o quê

- `escopoDeVisibilidade` **não muda**: a revisão troca de estado, e as regras existentes fazem o resto.
- Pedido, situação, motivo, quem pediu e as linhas de pedido, cancelamento e devolução no histórico seguem `podeVerVersoesInternas`: equipe da disciplina e coordenação. Quem vê o WIP por liberação não recebe nenhum sinal deles.
- No histórico, "compartilhou" aparece a quem alcança `COMPARTILHADO` naquele lugar; "publicou", a todos os que veem a revisão. O leitor não fica sabendo quando uma publicada foi compartilhada.
- **Antes de decidir**, a tela diz quem passa a ver a revisão, qual vai para Arquivado e quem deixa de vê-la. O último caso é raro: quem tinha liberação só de `WIP` e, pelo papel, não vê compartilhadas.

### Fila e decisão em lote

- A fila é uma só para todos os coordenadores, do pedido mais antigo ao mais novo, com filtro de disciplina e 50 por página.
- Em lote, até 50 itens da mesma ação: aprovar, devolver (um motivo para todos) ou publicar sem ressalvas. Cada item tem a sua transação, e o resultado diz o que passou e o que não passou, com o motivo.
- **Conteúdo próprio:** se quem decide pediu a aprovação ou enviou algum dos arquivos da versão atual, a tela avisa, e o evento registra. No lote, o resumo diz quantos são.

### Auditoria

- Só a coordenação do projeto. Para os demais, inclusive o administrador geral que não é membro, a tela não existe.
- Colunas: quando, quem, ação e alvo, do mais novo ao mais antigo, 50 por página. Motivo e ressalvas aparecem abaixo do alvo.
- Filtros: pessoa (também quem já saiu), grupo de ações (documentos, aprovações, downloads e aberturas, pastas e acessos, pessoas, configuração) e período (7, 30 ou 90 dias, ou tudo; começa em 30), com os dias no horário de Brasília.
- Mostra todos os eventos do projeto desde a F00. O alvo usa o nome gravado no evento ou, se só há o `id`, o nome atual, também de equipe ou subpasta excluída.

---

## 3. Arquivos e Camadas Afetadas

### `src/core/`

| Arquivo | Mudança |
| :--- | :--- |
| `domain/submissao.ts` (criar) | `Submissao`, situação do pedido, pedir, cancelar, aprovar, devolver e conteúdo próprio |
| `domain/documento.ts` (editar) | Compartilhar e publicar, com a revisão que vai para Arquivado; versão encerrada pela devolução; motivo do congelamento |
| `domain/envio.ts` (editar) | Problema da linha quando há pedido pendente, só para a própria equipe |
| `domain/nome.ts` (editar) | Leitura de texto com quebras de linha |
| `domain/policies.ts` (editar) | `podePedirAprovacao` (a regra de `podeEnviar`), `podeDecidir`, `podePublicar`, `podeVerAuditoria`; `allowedActions` da revisão e do documento, com o motivo do bloqueio |
| `domain/eventos.ts` (editar) | União `EventoDeFluxo`: `APROVACAO_PEDIDA`, `PEDIDO_CANCELADO`, `PEDIDO_DEVOLVIDO`, `REVISAO_COMPARTILHADA`, `REVISAO_PUBLICADA`. O arquivamento reaproveita `REVISAO_ARQUIVADA` |
| `domain/menu.ts` (editar) | Entram Aprovações e Auditoria; o item ganha a contagem do que espera pela pessoa |
| `ports/documento-repository.ts` (editar) | Submissões, fila e contagens; `ressalvas` e o texto **aprovado** na revisão visível; filtro por situação do pedido |
| `ports/evento-repository.ts` (editar) | `consultarAuditoria` |
| `use-cases/pedir-aprovacao.ts`, `decidir-pedido.ts`, `publicar-revisao.ts` (criar) | O segundo reúne aprovar e devolver. Cada um com a versão em lote, onde há |
| `use-cases/listar-fila.ts`, `consultar-auditoria.ts` (criar) | Consultas da coordenação |
| `use-cases/` `conferir-lote`, `confirmar-envio`, `retomar-revisao`, `abrir-documento`, `obter-historico`, `listar-documentos`, `abrir-projeto`, `listar-meus-projetos` (editar) | Congelamento, ações, textos, contagens |

### `src/infra/`

| Arquivo | Mudança |
| :--- | :--- |
| `db/schema/f03-fluxo.ts`, `db/migrations/` (criar) | Seção 4 |
| `db/schema/f02-documentos.ts`, `f00-fundacao.ts` (editar) | Colunas da publicação; índice da auditoria |
| `db/repositorios/` `documento-repository`, `evento-repository` (editar) | O que as portas pedem |
| `scripts/semear.mts` (editar) | Pedidos nas quatro situações e uma publicada com ressalvas |

### `src/components/domain/` e `src/app/(sessao)/`

| Arquivo | Mudança |
| :--- | :--- |
| `RessalvaAviso` (criar), `RevisionStatusBadge` (editar) | Ressalva em destaque; ícone `Clock` e "esperando decisão" no selo |
| `DataTable` (editar) | Seleção de linhas, opcional |
| `components/ui/alert-dialog.tsx` (criar, pelo shadcn) | Confirmar publicação e decisões em lote |
| `RailMenu`, `HistoricoRevisoes` (editar) | Contador; ressalva na linha da revisão |
| `p/[projetoId]/aprovacoes/`, `p/[projetoId]/auditoria/` (criar) | As duas telas |
| `p/[projetoId]/enviar/` (editar) | A opção, o pedido por documento no reducer do lote e os avisos |
| `p/[projetoId]/documentos/` (editar) | Ações, painéis de pedir, devolver e publicar, situação do pedido e ressalvas, na lista, no inspetor e na página |
| `p/[projetoId]/configuracoes/permissoes/tabela.tsx`, `projetos/` (editar) | Linha "Publicar"; o que espera por você |

---

## 4. Modelo de Dados (schema `cde`, com RLS e sem políticas)

**`submissao`** (nova): projeto, revisão, versão, situação, o que mudou, quem pediu e quando, quem decidiu e quando, motivo.

| Garantia | Como |
| :--- | :--- |
| Um pendente por revisão; no máximo um aprovado | Dois índices únicos parciais |
| Só o pendente está sem decisão; motivo só no devolvido, e obrigatório nele | `CHECK` |
| Pedido decidido não muda; do pendente, só a decisão | Trigger em `UPDATE`; `DELETE` e `TRUNCATE` recusados |
| Mesmo projeto da revisão | FK composta |

**`revisao`**: colunas `publicada_em`, `publicada_por` e `ressalvas`.
- `CHECK`: `PUBLICADO` exige `publicada_em`; ressalva exige `publicada_em` e não fica vazia.
- Trigger: depois de preenchidas, as três não mudam.
- A migração preenche `publicada_em` das publicadas que existirem com a data do compartilhamento; `publicada_por` fica nula nelas. Na nuvem não há nenhuma, porque a interface nunca tirou uma revisão do WIP.

**`evento`**: índice por projeto e data, para a auditoria.

"Pendente só em `WIP`" não tem constraint: quem garante é o caso de uso, com o projeto travado.

---

## 5. Fluxos Principais

### Pedir e decidir

```text
[Enviar] confirma todos os arquivos do documento ─┐
[Página] "Pedir aprovação" ───────────────────────┴▶ pedirAprovacao(documento, RXX, versão, texto)
                                                        │ trava o projeto · membro · escopo · política
                                                        ▼
                                       Submissao PENDENTE + APROVACAO_PEDIDA
                                                        │
[Aprovações] ou [Página] ─▶ aprovar | devolver (submissaoId)
     trava o projeto ▶ vê a revisão? ▶ podeDecidir? ▶ ainda PENDENTE?
        ├─ aprovar:  arquiva a COMPARTILHADO anterior ▶ revisão COMPARTILHADO ▶ pedido APROVADA
        └─ devolver: pedido DEVOLVIDA, com motivo
     tudo com os eventos, na mesma transação
```

- **A anterior é arquivada antes:** o banco só aceita uma revisão por estado.
- **Trava:** a do projeto em modo exclusivo, por `mudarDocumentos`, como na retomada. Ela já serializa com `confirmarEnvio`, que usa o modo compartilhado, e entrega os dados para dizer quem passa a ver.
- **Repetir** o mesmo pedido, da mesma pessoa e versão, devolve o mesmo resultado, sem outro evento.

### Telas

Protótipo: `docs/prototipos/aprovacoes.html`, com a imagem ao lado. Onde divergir deste texto, vale o texto.

- **Aprovações** (`/aprovacoes?aba=&disciplina=&item=&pagina=`): lista e mesa de decisão, como em `docs/prototipos/estilo-a/Aprovacoes.webp`, com duas abas no lugar dos dois grupos:
  - **Pedidos:** a fila. Ações: Aprovar e Devolver. O contador do menu conta só estes.
  - **Publicar:** as compartilhadas do projeto. Ações: Publicar e Publicar com ressalvas. O aviso de revisão mais nova a caminho aparece na lista, na mesa, na confirmação e, no lote, como a quantidade de casos.
- **Mesa:** prancha, revisão, arquivos, quem pediu e quando, a revisão que está valendo, com link, o que mudou, a devolução anterior, se houve, quem passa a ver e o aviso de conteúdo próprio. Com vários selecionados, vira o resumo do lote. Depois de decidir, abre o próximo item.
- **Página do documento e inspetor:** as mesmas ações, conforme `allowedActions`. Pedir, devolver e publicar com ressalvas abrem no próprio painel.
- **Confirmação:** publicar e decidir em lote pedem confirmação em `AlertDialog`; aprovar um pedido, não.
- **Lista de documentos:** o selo mostra o pedido pendente; a devolvida leva a etiqueta "Devolvida", com as cores de validação, e a publicada, "Com ressalvas". Filtro `?pedido=pendente|devolvido|sem`, só para quem pode ver pedidos.
- **Meus projetos:** "3 pedidos para decidir", para a coordenação, e "2 devolvidas para corrigir", para o projetista, com link para a lista já filtrada.

---

## 6. Decisões Técnicas e Trade-offs

1. **Congelar em vez de trocar o conteúdo do pedido.** Mantém a regra do PRD e garante que se aprova o que se viu. *Descartado:* deixar a correção substituir o pedido, que mudaria o conteúdo durante a análise. *Trade-off:* quem esqueceu um arquivo precisa cancelar; por isso existe "Cancelar pedido", que o PRD não previa.
2. **O navegador pede a aprovação depois do último arquivo**, pela mesma action da página. *Descartado:* o servidor criar o pedido ao confirmar, porque ele não sabe quantos arquivos ainda virão. *Trade-off:* fechar a aba no meio deixa a revisão em WIP, sem pedido; a tela avisa antes de sair, e a lista tem o filtro.
3. **`Submissao` sem `tipo`.** Só há pedido de compartilhamento. Se um dia o projetista puder pedir publicação, a coluna entra por migração.
4. **Dados da publicação na `revisao`**, protegidos por trigger. *Descartado:* tabela própria, que acrescentaria uma junção a toda listagem para mostrar "Com ressalvas".
5. **Texto público lido só do pedido aprovado, na própria consulta.** Um WIP visto por liberação nunca o recebe, mesmo que a tela erre.
6. **"Quem passa a ver" usa `mudancaDeAcesso`**, que já compara o que cada membro vê antes e depois. Um texto fixo por papel erraria com liberações e com as fases que a obra recebe.
7. **Aba Publicar em Aprovações**, em vez de seleção em Documentos: reaproveita a mesa e o lote, e mantém Documentos só para consulta e envio.
8. **Descrição dos eventos exaustiva pelo tipo.** Evento novo sem texto na auditoria não compila.

---

## 7. Pontos para Revisão Humana

| # | Decisão | Por que olhar |
| :--- | :--- | :--- |
| 1 | Publicar não depende da equipe | A coordenação pode publicar algo que a equipe ainda considera só referência. A equipe não tem como sinalizar isso até os apontamentos (F04) |
| 2 | Pedido pendente trava também a revisão seguinte, e a equipe pode cancelá-lo | Sem cancelar, um DWG esquecido só entraria depois da decisão |
| 3 | Com "Pedir aprovação" marcado, "O que mudou" deixa de ser interno | O mesmo campo passa a ser lido por todos, inclusive obra e cliente depois da publicação. A tela avisa |
| 4 | Aprovar e publicar não têm volta | Um engano só se corrige com uma revisão nova |
| 5 | Pode-se pedir de novo sem corrigir nada | Útil quando a devolução foi um engano; a mesa mostra a devolução anterior |
| 6 | Até a F05, ninguém é avisado | O projetista só descobre a devolução ao entrar no CDE |
| 7 | Migração antes do merge, e sem volta do site | Uma versão anterior à F03 aceitaria arquivos em revisão congelada e esconderia as ressalvas |

---

## 8. Riscos e Pontos de Atenção

- **Vazamento pelo pedido.** Situação, contagem e filtro revelariam WIP alheio. A varredura por papel da F02 passa a incluir pedidos nas quatro situações.
- **Contador do menu** roda em toda página da coordenação: uma contagem só, com índice.
- **Prancha pesada na mesa:** percorrer a fila abriria muitos PDFs. Trocar de item fecha o anterior e só carrega o próximo quando a seleção para. Cada abertura gera `PRANCHA_ABERTA`, no máximo uma por dia, como hoje.
- **Linha do lote com nome ilegível:** o sistema não sabe de que documento ela é, então o pedido dos outros arquivos sai sem esperá-la.
- **Documentos já em WIP na nuvem** começam sem pedido. A equipe os pede um a um, pela página.
- **F04 em paralelo:** ela acrescenta os destinos ao pedido feito pela página. No que sai da tela Enviar, valem os destinos padrão do PRD.
- **Documentos a ajustar no Estágio 1**, depois da aprovação:
  - *PRD:* papéis, transições, devolução, texto da F03, "pedidos" na F07 e seção 8.
  - *Arquitetura:* `Submissao`, regras 1 a 3 e 9 da seção 2, casos de uso e pendência 6.
  - *Design system:* Aprovações, Compartilhar uma revisão, Enviar e URL como estado.

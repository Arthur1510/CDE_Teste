# Spec — F04: Apontamentos por revisão e por disciplina

- **Status:** aprovada em 2027-01-01
- **Feature PRD:** `F04`
- **Blast Radius:** Alto (5) — cria `escopoDeApontamentos` (ADR-004/010) com visibilidade por equipes, altera `policies.ts`, `eventos.ts`, `auditoria.ts`, `IStorageGateway`, migração com constraints e triggers, e estende `confirmarEnvio` (F02), `pedirAprovacao`, `aprovarPedido` e a mesa de `Aprovações` (F03). *(O mapa de ondas do PRD estimava Médio (3) antes de incorporar a integração com a F03 na mesma entrega.)*
- **Revisão Humana Obrigatória:** Sim (pontos na seção 7)
- **Dependências:** `F02`, `F02B` e `F03` — todas já integradas na `main`

---

## 1. Resumo Técnico

Coordenação e projetistas passam a registrar, acompanhar e encerrar **apontamentos** de duas formas: **avulsos por disciplina** (sem prancha, podendo vincular uma prancha depois na edição) ou **direto em uma prancha/revisão** (com ponto opcional marcado sobre o PDF, ADR-012). A visibilidade é gerida marcando as equipes que podem ver o apontamento — **Interno** (equipe da disciplina + coordenação), **Equipes escolhidas** ou **Todas as equipes** — respeitando estritamente a Invariante 2 (apontamentos em revisão `WIP` permanecem `INTERNO` até o compartilhamento). Inclui imagens via upload em 2 fases (ADR-001), comentários, um documento relacionado opcional e a tela geral `/p/[projetoId]/apontamentos` com alternância entre **Cards** (padrão), **Tabela** e **Kanban**, compartilhando os mesmos filtros (incluindo disciplina). Fecha também as integrações da F02 e F03: propagação de fase, destinos no pedido de aprovação e alertas não bloqueantes em `Aprovações`.

**Decisões confirmadas para esta spec**

| Assunto | Decisão |
| :--- | :--- |
| Criação com ou sem prancha | Suporta criar **separado da prancha** (avulso, com disciplina obrigatória), **vincular a prancha principal depois** na edição (1 prancha principal com pino opcional + 1 documento relacionado opcional) ou **criar direto na prancha com pino** |
| Gestão de visibilidade por equipes | 3 modos: `INTERNO`, `EQUIPES_SELECIONADAS` e `TODAS_EQUIPES`. Equipe da disciplina e coordenação podem **adicionar e remover** equipes (sempre mantendo coordenação, equipe da disciplina e equipe do responsável atual) |
| Isolamento do WIP na visibilidade | A seleção de outras equipes só vale para apontamentos **sem prancha** ou ligados a revisão **`COMPARTILHADO`/`PUBLICADO`**. Em revisão **`WIP`**, o apontamento fica `INTERNO` até a aprovação (quando pode escolher quais equipes passam a vê-lo). Não se vincula revisão `WIP` a apontamento que já tenha outras equipes vendo |
| Destino "Resolvido nesta revisão" ao pedir aprovação | Gravado na `Submissao` e aplicado **somente quando o coordenador aprovar** (mesma regra de liberar para equipes). Se o pedido for devolvido ou cancelado, nada muda |
| Edição, pino e imagens após criação | Autor, responsável, equipe da disciplina ou coordenação podem editar campos, vincular prancha, ajustar/remover pino e anexar ou **remover** imagens enquanto não `ENCERRADO` |
| Visualizações da tela Apontamentos | **Cards** (padrão), **Tabela** e **Kanban** (por status), com os mesmos filtros — incluindo filtro por **disciplina** |
| Revisão arquivada e contador no menu | Criação/vínculo bloqueado em revisão `ARQUIVADO`; contador do menu e `Meus projetos` soma `ABERTO`/`EM_ANDAMENTO` sob responsabilidade da pessoa + `RESOLVIDO` criados por ela *(padrão adotado; confirmar na seção 7)* |

**Consequências na documentação (atualizar no Estágio 1 após aprovação)**
- `docs/PRD.md`: tornar documento/revisão opcionais na criação do apontamento (com disciplina obrigatória quando avulso e vínculo posterior) e ampliar a visibilidade de binária (`INTERNO`/`EQUIPES`) para seleção granular de equipes.
- `docs/ARCHITECTURE.md`: atualizar a descrição de `Apontamento` e a regra 5 da seção 2 com `disciplinaId` próprio, `documentoId`/`revisaoId` opcionais e tabela `apontamento_equipe_visivel`.
- `docs/design-system.md`: incluir visão **Kanban** na seção Apontamentos, seletor de equipes visíveis e parâmetros de URL.

**Fora desta feature**

| Item | Onde entra |
| :--- | :--- |
| RFIs da obra (`tipo = "RFI"`, numeração sequencial, tela `/rfis`, serviço parado) | F08 *(a tabela e a discriminated union já nascem preparadas pela ADR-010)* |
| Notificações no sistema e resumo diário por e-mail de apontamentos atribuídos/atualizados | F05 *(eventos já gravados via `registrarEventos`, ADR-005)* |
| Gráficos e indicadores consolidados de apontamentos no Painel | F07 *(usa os dados e definições de aberto/vencido gravados aqui)* |
| Posição `MODELO` (3D/IFC/BCF) e desenho livre sobre PDF | v2 |

---

## 2. Regras de Negócio e Invariantes

### Modos de Vínculo com Prancha
1. **Avulso (sem prancha):** `documentoId = null`, `revisaoId = null`, `posicao = null`; `disciplinaId` é obrigatório (qualquer disciplina do projeto).
2. **Ligado a uma prancha (na criação ou vinculado depois na edição):** `documentoId` e `revisaoId` ambos preenchidos; a revisão deve pertencer ao documento, estar visível ao ator e **não** estar em `ARQUIVADO`. `disciplinaId` é obrigatoriamente igual a `documento.disciplinaId` (garantido no domínio e por FK composta no banco).
   - **Vínculo posterior (edição de avulso):** só permite vincular documento da mesma `disciplinaId` do apontamento. Se a revisão escolhida estiver em `WIP`, exige que o apontamento esteja em `INTERNO` **e** que o ator seja da equipe da disciplina ou coordenação (caso contrário, `CONFLITO` / `NEGADO`, preservando a Invariante 2).
   - Uma vez vinculada a prancha principal, o vínculo de origem não é removido (mantém rastreabilidade da revisão de origem); o pino na prancha e o documento relacionado continuam editáveis/removíveis enquanto não `ENCERRADO`.

### Visibilidade por Equipes e Escopo (`escopoDeApontamentos`)
- **Três modos (`VisibilidadeDoApontamento`)** em apontamentos `PROJETO`:
  - `INTERNO`: apenas `COORDENADOR` e a equipe que responde hoje pela `disciplinaId` do apontamento.
  - `EQUIPES_SELECIONADAS`: `COORDENADOR`, a equipe da `disciplinaId` e as equipes marcadas em `equipesVisiveisIds` (ao menos 1 equipe diferente da equipe da disciplina; remover todas volta automaticamente para `INTERNO`).
  - `TODAS_EQUIPES`: `COORDENADOR` e todos os `PROJETISTA`s ativos do projeto (inclusive equipes criadas no futuro).
- **Independente de liberações de pasta (ADR-004):** `escopoDeApontamentos(membro, disciplinasDoProjeto)` nunca recebe liberações de pasta nem `adminGeral`.
  - `COORDENADOR`: vê todos os apontamentos `PROJETO` do projeto.
  - `PROJETISTA`: vê um apontamento `PROJETO` se:
    1. `visibilidade === "TODAS_EQUIPES"`, **ou**
    2. `disciplinaId` pertence à sua equipe (`equipeId === membro.equipeId`), **ou**
    3. `visibilidade === "EQUIPES_SELECIONADAS"` e sua `equipeId` está em `equipesVisiveisIds`.
  - `OBRA`, `LEITOR` e `adminGeral` não membro: não veem nenhum apontamento `PROJETO`. Para eles, `/p/[projetoId]/apontamentos` e qualquer leitura/ação sobre apontamento respondem `NAO_ENCONTRADO` (nunca `NEGADO`).
- **Regras de criação por estado da revisão:**
  - **Revisão em `WIP`:** só equipe da disciplina ou `COORDENADOR` cria (quem vê o `WIP` apenas por liberação de pasta recebe `NEGADO`); visibilidade é obrigatoriamente `INTERNO`.
  - **Revisão `COMPARTILHADO`/`PUBLICADO` ou sem prancha:** `COORDENADOR` ou qualquer `PROJETISTA` ativo cria. Padrão inicial: `TODAS_EQUIPES` (ou o criador escolhe `EQUIPES_SELECIONADAS` ou `INTERNO`). Um projetista de **outra** equipe (que não responde pela `disciplinaId`) não pode criar `INTERNO` nem excluir a própria equipe de `EQUIPES_SELECIONADAS` (garantindo que ele veja o que criou).
- **Alterar visualização depois de criado (`gerirVisibilidade`):**
  - **Quem pode:** equipe da disciplina do apontamento ou `COORDENADOR`, enquanto `status !== "ENCERRADO"`.
  - **Bloqueio em WIP:** se o apontamento estiver ligado a revisão ainda em `WIP`, só aceita `INTERNO` (para liberar a outras equipes, usa-se o pedido de aprovação).
  - **Proteção do responsável:** não permite escolher uma visibilidade que deixe o `responsavelId` atual sem ver o apontamento — quem remove a equipe do responsável precisa informar o novo responsável na mesma operação (ou o sistema recusa com `CONFLITO`).
  - **Troca de equipe da disciplina:** como a equipe da disciplina é resolvida dinamicamente pela `disciplinaId`, a nova equipe assume imediatamente o acesso e a gestão dos apontamentos `INTERNO` e das demais visibilidades daquela disciplina.

### Responsável, Localização, Prazo e Documento Relacionado
- **Obrigatórios:** `disciplinaId` (ou `documentoId` + `revisaoId`, que determinam `disciplinaId`), `titulo` (até 120 chars), `pavimento` (até 120 chars), `responsavelId` e `prazo` (`AAAA-MM-DD`, dia no calendário de Brasília).
- **Opcionais:** `descricao` (até 1.000 chars via `lerTextoLongo`), `local` (até 120 chars), `prioridade` (`BAIXA` | `MEDIA` [padrão] | `ALTA`), `posicao` na prancha (só com prancha vinculada), imagens e `documentoRelacionadoId` (no máximo 1).
- **Responsável válido:** membro ativo do projeto (`COORDENADOR` ou `PROJETISTA`) que enxergue o apontamento na visibilidade resultante (segundo `podeVerApontamento`). `OBRA` e `LEITOR` nunca podem ser responsáveis. Se o responsável sair do projeto ou mudar de papel depois, seu nome histórico é preservado até reatribuição.
- **Pavimento:** lista padrão (`Subsolo`, `Térreo`, `1º Pavimento`, `2º Pavimento`, `Pavimento tipo`, `Cobertura`, `Barrilete`, `Geral`) somada aos pavimentos distintos já usados nos apontamentos visíveis do projeto, com digitação livre.
- **Documento relacionado:** no máximo 1, do mesmo projeto, diferente do `documentoId` principal (quando houver), com ao menos uma revisão `COMPARTILHADO` ou `PUBLICADO` visível ao ator no momento do vínculo. O apontamento aparece na aba Apontamentos do documento relacionado também. Na leitura, se quem consulta não puder ver nenhuma revisão do documento relacionado, o campo retorna `null` sem revelar o código (Arquitetura, regra 11).
- **Em aberto e Vencido (alinhado com F07):**
  - *Em aberto:* `status !== "ENCERRADO"` (`ABERTO`, `EM_ANDAMENTO`, `RESOLVIDO`).
  - *Vencido:* `diaDoBrasil(agora) > prazo` e `status` em `["ABERTO", "EM_ANDAMENTO"]`.

### Ciclo de Vida e Permissões

| Ação | Quem pode | Pré-condição | Efeito |
| :--- | :--- | :--- | :--- |
| Criar | `COORDENADOR` ou `PROJETISTA` (em `WIP`, só equipe da disciplina ou coordenação) | Revisão não `ARQUIVADO` (se houver); visibilidade coerente | Cria em `ABERTO` |
| Editar campos / vincular prancha / pino / anexar ou remover imagem | Autor, responsável, equipe da disciplina ou coordenação | `status !== "ENCERRADO"` | Atualiza e grava evento |
| Alterar visualização (equipes) | Equipe da disciplina ou coordenação | `status !== "ENCERRADO"`; se ligado a revisão `WIP`, só `INTERNO`; responsável segue vendo | Atualiza `visibilidade` + `apontamento_equipe_visivel` e grava `APONTAMENTO_VISIBILIDADE_ALTERADA` |
| Iniciar (`ABERTO` → `EM_ANDAMENTO`) | Responsável, equipe da disciplina ou coordenação | `status === "ABERTO"` | Muda para `EM_ANDAMENTO` |
| Resolver (`ABERTO`/`EM_ANDAMENTO` → `RESOLVIDO`) | Responsável, equipe da disciplina ou coordenação | `status` em `ABERTO` ou `EM_ANDAMENTO` | Muda para `RESOLVIDO`; opcionalmente registra `resolvidoNaRevisaoId` (do mesmo documento) |
| Encerrar (`ABERTO`/`EM_ANDAMENTO`/`RESOLVIDO` → `ENCERRADO`) | Autor ou coordenação | `status !== "ENCERRADO"` | Muda para `ENCERRADO` |
| Reabrir (`RESOLVIDO`/`ENCERRADO` → `EM_ANDAMENTO`) | Autor, responsável, equipe da disciplina ou coordenação | `status` em `RESOLVIDO` ou `ENCERRADO` | Volta para `EM_ANDAMENTO`, limpa `resolvidoNaRevisaoId` e grava `APONTAMENTO_REABERTO` |
| Comentar | Qualquer pessoa que vê o apontamento | `status !== "ENCERRADO"` | Acrescenta comentário imutável (até 1.000 chars) |

### Ponto na Prancha (ADR-012)
- Value Object `PosicaoNaPrancha = { tipo: "PRANCHA", arquivoId: string, pagina: number, x: number, y: number }`:
  - Só existe quando o apontamento tem prancha vinculada (`revisaoId !== null`).
  - `pagina` inteiro ≥ 1; `x` e `y` em `[0, 1]` na página visível (na rotação exibida), a partir do canto superior esquerdo.
  - `arquivoId` pertence à `revisaoId` de origem e tem `formato === "PDF"`.
- **Visibilidade da marca:** na leitura, `posicao` só é retornada se quem consulta puder ver a revisão de origem (`podeVer`) **e** puder ver aquele arquivo (se de versão interna anterior à `versaoAtual`, exige `podeVerVersoesInternas`). Caso contrário, `posicao` volta `null` sem indicar que existe. A marca não migra para novas revisões.

### Imagens (Upload em 2 Fases — ADR-001)
- Formatos: `PNG`, `JPEG`, `WEBP`.
- Limites configuráveis em `src/infra/config.ts`: tamanho máximo por imagem (`IMAGEM_TAMANHO_MAXIMO_MB`, padrão `10 MB`) e máximo de `10` imagens ativas por apontamento; somam no teto global `espacoEmUso` (10 GB).
- Chaves no storage: `pendentes/imagens/{envioId}` → `projetos/{projetoId}/imagens/{envioId}` via `promoteObject` (`CopySourceIfMatch`).
- Na criação com imagens coladas (`Ctrl+V`) ou selecionadas, o cliente grava o apontamento primeiro e faz o upload em 2 fases de cada imagem em seguida (evitando reservas órfãs; falhas oferecem "Tentar de novo" por imagem).
- Remoção de imagem (por quem pode editar, enquanto não `ENCERRADO`): remove o registro na transação, grava `APONTAMENTO_IMAGEM_REMOVIDA` e executa `discardObject` após o commit para liberar cota no storage.
- URLs assinadas de leitura só são emitidas após conferir `escopoDeApontamentos`.

### Integração com Revisões, Mudança de Fase e Aprovações (F02 / F03)
1. **Nova revisão do mesmo documento:** apontamentos não encerrados vinculados ao documento seguem visíveis nele com a `revisaoId` de origem. Quem não vê mais a revisão arquivada continua lendo o apontamento, sem a marca na prancha.
2. **Mudança de fase (`confirmarEnvio`):** ao confirmar o primeiro envio de um documento novo, busca a mesma `chavePrancha` na **fase anterior mais próxima** (ordem de `FASES`) que possua documento no projeto. Todos os apontamentos `PROJETO` não `ENCERRADO` vinculados àquele documento (de origem ou já propagados) recebem vínculo em `apontamento_fase_seguinte` para o documento novo e gravam `APONTAMENTO_SEGUIU_FASE`. Apontamentos avulsos (sem prancha) não entram em propagação de fase.
3. **Destinos ao pedir aprovação (`pedirAprovacao`):**
   - Pela página do documento, para cada apontamento em aberto daquele documento:
     - Se `INTERNO`: `"Continua interno"` (padrão), `"Resolvido nesta revisão"` (`RESOLVER`) ou `"Liberar para equipes"` (`LIBERAR_VISIBILIDADE`, escolhendo `TODAS_EQUIPES` ou `EQUIPES_SELECIONADAS` + lista de equipes, e opcionalmente `novoResponsavelId` elegível na visibilidade escolhida).
     - Se já visível a outras equipes: `"Continua em aberto"` (padrão) ou `"Resolvido nesta revisão"` (`RESOLVER`).
   - Pela tela `Enviar` (pedido automático), `destinos` vai vazio (valem os padrões).
   - Os destinos são salvos em `submissao_destino_apontamento` (imutáveis após a decisão da submissão).
4. **Aplicação na aprovação (`aprovarPedido`):**
   - Na mesma transação em que a revisão passa a `COMPARTILHADO`, os destinos agendados são aplicados:
     - `RESOLVER`: se ainda `ABERTO` ou `EM_ANDAMENTO`, passa a `RESOLVIDO` com `resolvidoNaRevisaoId = revisao.id`.
     - `LIBERAR_VISIBILIDADE`: atualiza `visibilidade` + `apontamento_equipe_visivel` (ignorando equipes eventualmente excluídas; se todas as selecionadas foram excluídas, cai para `INTERNO`) e aplica `novoResponsavelId` se continuar ativo e elegível.
   - **Nunca bloqueia aprovação:** destinos desatualizados (ex.: apontamento já encerrado) degradam sem lançar erro.
   - Em `devolverPedido` e `cancelarPedido`, nada é aplicado.
5. **Alertas na aprovação (`prepararDecisao`, `listarFila` e página do documento):**
   - Exibem os apontamentos em aberto do documento (e, em `Pedidos`, o destino agendado pela equipe, incluindo quais equipes passarão a ver), informando explicitamente que não impedem aprovar nem publicar.

---

## 3. Arquivos e Camadas Afetadas

### `src/core/`

| Camada | Arquivo (criar/editar) | Responsabilidade |
| :--- | :--- | :--- |
| `src/core/domain/` | `apontamento.ts` (criar) | Discriminated union `Apontamento` (`PROJETO` \| `RFI` previsto), `VisibilidadeDoApontamento` (`INTERNO` \| `EQUIPES_SELECIONADAS` \| `TODAS_EQUIPES`), `PosicaoNaPrancha`, `ComentarioDeApontamento`, `ImagemDeApontamento`, `EnvioDeImagem`, validações puras, vínculo de prancha, transições de status, `estaVencido`, `estaEmAberto`, lista padrão de pavimentos, chaves de storage de imagem |
| `src/core/domain/` | `visibilidade.ts` (editar) | `EscopoDeApontamentos`, `escopoDeApontamentos`, `podeVerApontamento`, `podeVerPosicaoNaPrancha` |
| `src/core/domain/` | `policies.ts` (editar) | `podeVerApontamentos`, `exigirVerApontamentos`, `podeCriarApontamento`, `podeEditarApontamento`, `podeGerirVisibilidade`, `podeTratarApontamento`, `podeEncerrarApontamento`, `podeReabrirApontamento`, `podeComentarApontamento`, `allowedActionsDosApontamentos`, `allowedActionsDoApontamento` |
| `src/core/domain/` | `eventos.ts` (editar) | União `EventoDeApontamento` (10 tipos: criado, atualizado, prancha vinculada, visibilidade alterada, status alterado, reaberto, comentado, imagem anexada, imagem removida, seguiu fase) acrescentada a `EventoAuditavel` |
| `src/core/domain/` | `auditoria.ts` (editar) | Grupo `APONTAMENTOS`, descritores exaustivos em `DESCRICOES_DE_EVENTO` e extração de IDs em `idsParaAuditoria` |
| `src/core/domain/` | `menu.ts` (editar) | Incluir `"APONTAMENTOS"` em `TELAS_ENTREGUES` |
| `src/core/domain/` | `fase.ts` (editar) | Helper puro `fasesAnteriores(fase)` na ordem de amadurecimento |
| `src/core/domain/` | `submissao.ts` (editar) | Tipos `DestinoDeApontamentoNoPedido` (`RESOLVER` \| `LIBERAR_VISIBILIDADE` com modo/equipes/responsável) e validação |
| `src/core/ports/` | `apontamento-repository.ts` (criar) | `IApontamentoRepository`: `listar(escopo, filtros, pagina)`, `abrir`, `doDocumento`, `emAbertoDoDocumento`, `salvar` (inclui sincronização de `apontamento_equipe_visivel`), `acrescentarComentario`, `salvarEnvioImagem`, `bloquearEnvioImagem`, `acrescentarImagem`, `removerImagem`, `seguirParaFase`, `pavimentosUsados`, `contarPendentes`, `contarPendentesPorProjeto`, `salvarDestinosDoPedido`, `destinosDoPedido`, `espacoDeImagensEmUso` |
| `src/core/ports/` | `unit-of-work.ts` (editar) | Expor `apontamentos: IApontamentoRepository` em `Repositorios` |
| `src/core/ports/` | `storage-gateway.ts` (editar) | Estender tipos `ChaveDoPendente` e `ChaveDefinitiva` para chaves de imagens de apontamentos |
| `src/core/use-cases/` | `criar-apontamento.ts`, `atualizar-apontamento.ts`, `vincular-prancha-apontamento.ts`, `alterar-visibilidade-apontamento.ts`, `alterar-status-apontamento.ts`, `comentar-apontamento.ts` (criar) | Escrita do agregado com trava, validação de políticas, proteção de WIP e eventos |
| `src/core/use-cases/` | `enviar-imagem-apontamento.ts`, `remover-imagem-apontamento.ts` (criar) | Upload em 2 fases (iniciar + confirmar com `promoteObject` + checagem de espaço global) e remoção com `discardObject` |
| `src/core/use-cases/` | `listar-apontamentos.ts`, `abrir-apontamento.ts`, `preparar-novo-apontamento.ts`, `contar-apontamentos.ts` (criar) | Consultas com `escopoDeApontamentos`, URLs assinadas de imagem, filtragem de `posicao` e `documentoRelacionado`, pavimentos sugeridos, equipes e responsáveis elegíveis |
| `src/core/use-cases/` | `confirmar-envio.ts`, `pedir-aprovacao.ts`, `decidir-pedido.ts`, `preparar-decisao.ts`, `listar-fila.ts`, `mostrar-decisao.ts`, `abrir-documento.ts`, `abrir-projeto.ts`, `listar-meus-projetos.ts`, `contar-pedidos.ts`, `consultar-auditoria.ts` (editar) | Propagação de fase, destinos no pedido/aprovação, alertas na aprovação, aba de apontamentos, contadores de menu/Meus projetos e resolução de nomes na auditoria |

### `src/infra/`

| Camada | Arquivo (criar/editar) | Responsabilidade |
| :--- | :--- | :--- |
| `src/infra/db/schema/` | `f04-apontamentos.ts` (criar) | Tabelas `apontamento`, `apontamento_equipe_visivel`, `apontamento_fase_seguinte`, `apontamento_comentario`, `apontamento_imagem`, `envio_imagem_apontamento`, `submissao_destino_apontamento` (schema `cde`, RLS ativa sem políticas) |
| `src/infra/db/migrations/` | `0010_f04_apontamentos.sql` (criar) | DDL + CHECKs + FKs compostas + índices + triggers de imutabilidade (apontamento não é apagado, comentário imutável, destinos imutáveis após decisão da submissão) |
| `src/infra/db/` | `escopo-em-sql.ts` (editar) | `escopoDeApontamentosEmSql` — tradução única de `EscopoDeApontamentos` para SQL (inclui `EXISTS` em `apontamento_equipe_visivel`) |
| `src/infra/db/repositorios/` | `apontamento-repository.ts` (criar), `documento-repository.ts` (editar), `evento-repository.ts` (editar) | Implementação Drizzle de `IApontamentoRepository`; incluir imagens na soma de `espacoEmUso`; busca de documento na fase anterior mais próxima; nomes de apontamentos na auditoria |
| `src/infra/` | `db/unit-of-work.ts`, `config.ts`, `container.ts`, `scripts/semear.mts` (editar) | Conectar repositório no UoW, adicionar `IMAGEM_TAMANHO_MAXIMO_MB` na config, semear apontamentos (avulsos e em prancha, `INTERNO`, `EQUIPES_SELECIONADAS` e `TODAS_EQUIPES`, nos 4 status, vencido, com pino no PDF, imagens, comentários e documento relacionado) |

### `src/components/` e `src/app/`

| Camada | Arquivo (criar/editar) | Responsabilidade |
| :--- | :--- | :--- |
| `src/components/domain/` | `ApontamentoStatusBadge.tsx`, `ApontamentoCard.tsx`, `ApontamentoDetalhe.tsx`, `ApontamentoForm.tsx`, `SeletorDeEquipesVisiveis.tsx`, `GaleriaDeImagens.tsx`, `KanbanApontamentos.tsx` (criar) | Componentes de domínio seguindo `docs/design-system.md` (status só com contorno, prioridade sem cor, controle de equipes visíveis com linha "Quem vê", lightbox com teclado, upload `Ctrl+V`, Kanban acessível) |
| `src/components/domain/` | `PranchaViewer.tsx`, `../lib/leitor-de-pdf.ts` (editar) | Camada de marcas (`PosicaoNaPrancha`) sincronizadas ao zoom/rotação das páginas PDF, destaque bidirecional pino ↔ apontamento e modo de clicar para marcar ponto |
| `src/app/(sessao)/p/[projetoId]/apontamentos/` | `page.tsx`, `actions.ts`, `apontamentos.tsx`, `filtros.tsx`, `endereco.ts`, `tela.ts` (criar) | Tela geral com `Cards` \| `Tabela` \| `Kanban`, filtros (incluindo disciplina, visibilidade e "Com ou sem prancha"), URL sincronizada, inspetor (com vínculo posterior de prancha e edição de equipes) e formulário de criação |
| `src/app/(sessao)/p/[projetoId]/documentos/` | `[documentoId]/documento.tsx`, `[documentoId]/page.tsx`, `inspetor.tsx`, `painel-do-pedido.tsx`, `actions.ts` (editar) | Aba Apontamentos no inspetor e na página do documento, vínculo com pinos no `PranchaViewer`, destinos (com seletor de equipes) no painel "Pedir aprovação" e aviso na publicação |
| `src/app/(sessao)/p/[projetoId]/aprovacoes/` | `mesa.tsx`, `aprovacoes.tsx`, `page.tsx` (editar) | Bloco de apontamentos em aberto e destinos agendados na mesa de decisão (Pedidos e Publicar) e resumo no lote |
| `src/app/(sessao)/` | `p/[projetoId]/layout.tsx`, `projetos/page.tsx`, `p/[projetoId]/configuracoes/permissoes/tabela.tsx` (editar) | Contador de Apontamentos no menu, resumo em Meus projetos e atualização da tabela de permissões |

---

## 4. Modelo de Dados (schema `cde`, com RLS e sem políticas)

| Tabela | Colunas-chave | Garantias no banco |
| :--- | :--- | :--- |
| `apontamento` | `id`, `projeto_id`, `tipo` (`PROJETO`\|`RFI`), `disciplina_id` (`NOT NULL`), `documento_id` (nullable), `revisao_id` (nullable), `visibilidade` (`INTERNO`\|`EQUIPES_SELECIONADAS`\|`TODAS_EQUIPES`, nulo só se `RFI`), `numero` (só `RFI`), `servico_parado` (só `RFI`), `titulo`, `descricao`, `pavimento`, `local`, `prioridade`, `status`, `responsavel_id`, `prazo` (`date`), `posicao_tipo`, `posicao_arquivo_id`, `posicao_pagina`, `posicao_x`, `posicao_y`, `documento_relacionado_id`, `resolvido_na_revisao_id`, `autor_id`, `criado_em`, `atualizado_em` | `CHECK` da discriminated union (ADR-010): `PROJETO` exige `visibilidade` não nula e `numero`/`servico_parado` nulos; `RFI` exige `visibilidade` nula, `documento_id`/`revisao_id` não nulos e `numero` positivo. `CHECK` par prancha: `(documento_id is null) = (revisao_id is null)`. `CHECK` `posicao`: exige `revisao_id is not null` e todos os 5 campos preenchidos (`pagina >= 1`, `x, y between 0 and 1`), ou todos nulos. `CHECK` `documento_relacionado_id is null or documento_id is null or documento_relacionado_id <> documento_id`. FK composta `(projeto_id, disciplina_id)` → `disciplina`; FK composta `(projeto_id, disciplina_id, documento_id)` → `documento` (garante consistência disciplina ↔ documento!); FKs compostas para `revisao`, `arquivo` e `documento_relacionado`. Trigger impede `DELETE`/`TRUNCATE`. Índices: `(projeto_id, tipo, status, prazo)`, `(projeto_id, disciplina_id)`, `(projeto_id, documento_id)`, `(projeto_id, documento_relacionado_id)`, `(projeto_id, responsavel_id)` |
| `apontamento_equipe_visivel` | `projeto_id`, `apontamento_id`, `equipe_id` | PK `(apontamento_id, equipe_id)`, FK composta `(projeto_id, apontamento_id)` → `apontamento`, FK composta `(projeto_id, equipe_id)` → `equipe` (`ON DELETE CASCADE`), índice em `(projeto_id, equipe_id, apontamento_id)` para acelerar `escopoDeApontamentosEmSql` |
| `apontamento_fase_seguinte` | `projeto_id`, `apontamento_id`, `documento_id`, `criado_em` | PK `(apontamento_id, documento_id)`, FKs compostas com `projeto_id`, índice em `(projeto_id, documento_id)` |
| `apontamento_comentario` | `id`, `projeto_id`, `apontamento_id`, `autor_id`, `texto`, `criado_em` | `CHECK` `char_length(texto) between 1 and 1000`; FK composta `(projeto_id, apontamento_id)`; trigger recusa `UPDATE`/`DELETE`/`TRUNCATE` |
| `apontamento_imagem` | `id`, `projeto_id`, `apontamento_id`, `formato` (`PNG`\|`JPEG`\|`WEBP`), `tamanho`, `sha256`, `nome_original`, `chave_storage`, `autor_id`, `criado_em` | `UNIQUE(chave_storage)`, `CHECK(tamanho > 0)`, `CHECK(sha256 ~ '^[0-9a-f]{64}$')`, FK composta `(projeto_id, apontamento_id)` |
| `envio_imagem_apontamento` | `id`, `projeto_id`, `apontamento_id`, `autor_id`, `formato`, `tamanho`, `sha256`, `md5`, `nome_original`, `situacao` (`AGUARDANDO`\|`CONFIRMADO`\|`RECUSADO`), `motivo_da_recusa`, `imagem_id`, `valido_ate`, `criado_em` | Mesmas invariantes de `envio` (F02), FK composta `(projeto_id, apontamento_id)` |
| `submissao_destino_apontamento` | `projeto_id`, `submissao_id`, `apontamento_id`, `destino` (`RESOLVER`\|`LIBERAR_VISIBILIDADE`), `nova_visibilidade` (`EQUIPES_SELECIONADAS`\|`TODAS_EQUIPES`\|null), `novas_equipes_ids` (`uuid[]`), `novo_responsavel_id` | PK `(submissao_id, apontamento_id)`, `CHECK` consistência entre `destino`, `nova_visibilidade`, `novas_equipes_ids` e `novo_responsavel_id`; FKs compostas com `projeto_id`; trigger impede alterar ou inserir após a submissão sair de `PENDENTE` |

*(Na tabela `documento`, adicionar `UNIQUE (projeto_id, disciplina_id, id)` na migração para sustentar a FK composta `apontamento → documento` que garante disciplina idêntica.)*

---

## 5. Fluxos Principais

### 5.1 Criar apontamento (avulso ou na prancha com pino) + upload de imagens

```text
[UI: ApontamentoForm (tela Apontamentos ou Página do documento + PranchaViewer)]
   │  (1) Action criarApontamento (Zod + sessão; sem binário)
   │      - Avulso: disciplinaId + visibilidade (INTERNO | EQUIPES_SELECIONADAS | TODAS_EQUIPES)
   │      - Na prancha: documentoId + revisaoId + posicao? (em WIP, força INTERNO)
   ▼
[core/use-cases/criar-apontamento.ts]
   │  trava projeto (compartilhado) ▶ escopoDocumentos + escopoApontamentos ▶ policies
   │  valida revisão ≠ ARQUIVADO, visibilidade, responsável elegível, relacionado visível, pino no PDF
   ▼
[IApontamentoRepository.salvar (apontamento + equipes visíveis)] + [APONTAMENTO_CRIADO]
   │
   │  (2) Para cada imagem colada/selecionada (SHA-256 + MD5 no browser):
   ├── iniciarEnvioImagem   ──▶ trava espaço ▶ reserva EnvioDeImagem ▶ URL assinada PUT (R2/Local)
   ├── PUT direto do browser ────────────────────────────────────────▶ pendentes/imagens/{id}
   └── confirmarEnvioImagem ──▶ confere ETag/tamanho ▶ promoteObject ▶ projetos/{p}/imagens/{id}
                                ▶ grava ApontamentoImagem + APONTAMENTO_IMAGEM_ANEXADA
```

### 5.2 Vincular prancha depois e gerir equipes visíveis

```text
[ApontamentoDetalhe (avulso)]
   ├─ "Vincular prancha" ──▶ vincularPranchaApontamento(apontamentoId, documentoId, revisaoId, posicao?)
   │     confere mesma disciplinaId, revisão ≠ ARQUIVADO e (se WIP, visibilidade === INTERNO + equipe/coord.)
   │     grava documentoId/revisaoId/posicao? + APONTAMENTO_PRANCHA_VINCULADA
   │
   └─ "Quem vê" (Editar equipes) ──▶ alterarVisibilidadeApontamento(apontamentoId, modo, equipesIds, novoResp?)
         exige equipe da disciplina ou coordenação; bloqueia fora de INTERNO se revisão ainda em WIP;
         garante que responsável (atual ou novo) segue vendo; grava modo + equipes + APONTAMENTO_VISIBILIDADE_ALTERADA
```

### 5.3 Pedir aprovação com destinos e aprovar na mesa de Aprovações

```text
[Página do documento: Pedir aprovação]
   │  para cada apontamento em aberto: Continua | RESOLVER | LIBERAR_VISIBILIDADE (todas ou equipes + resp.)
   ▼
[pedirAprovacao] ──▶ trava projeto ▶ valida destinos ▶ grava Submissao + submissao_destino_apontamento
   │
[Aprovações: Mesa de decisão]
   │  prepararDecisao carrega apontamentos em aberto + destinos agendados (alerta não bloqueante)
   ▼
[aprovarPedido] ──▶ trava projeto ▶ aprova revisão (WIP → COMPARTILHADO)
                ──▶ aplica destinos atomicamente na mesma transação:
                    ├─ RESOLVER             → status = RESOLVIDO, resolvidoNaRevisaoId = revisao.id
                    └─ LIBERAR_VISIBILIDADE → visibilidade + equipes visíveis (+ novoResponsavelId se elegível)
                ──▶ grava eventos de fluxo e de apontamentos na mesma transação
```

---

## 6. Decisões Técnicas e Trade-offs

1. **`disciplina_id` próprio em `apontamento` com FK composta `(projeto_id, disciplina_id, documento_id)` → `documento`.**
   - *Motivo:* permite apontamentos avulsos (sem prancha) mantendo filtro por disciplina, equipe responsável, Kanban por disciplina e troca de equipe da disciplina funcionando de forma idêntica, enquanto o PostgreSQL impede divergência entre a disciplina do apontamento e a da prancha vinculada.
2. **Tabela `apontamento_equipe_visivel` somada ao enum `visibilidade` (`INTERNO` \| `EQUIPES_SELECIONADAS` \| `TODAS_EQUIPES`).**
   - *Motivo:* separa claramente "todas as equipes (inclusive futuras)" de "só estas equipes marcadas agora" e de "interno". Mantém `escopoDeApontamentosEmSql` traduzível em um único `OR` com `EXISTS` indexado.
   - *Alternativa descartada:* gravar todas as equipes atuais como linhas na tabela ao escolher "Todas" (faria equipes criadas depois não verem apontamentos marcados para todas).
3. **Regra estrita de WIP na visibilidade (Invariante 2).**
   - *Motivo:* impedir ampliar visibilidade enquanto a revisão vinculada está em `WIP` (e impedir vincular revisão `WIP` a apontamento já visto por outras equipes) elimina qualquer risco de vazar a existência ou conteúdo de uma revisão em elaboração. Quando a equipe quiser compartilhar a pendência com outras disciplinas, agenda as equipes no pedido de aprovação.
4. **Tabela de junção `apontamento_fase_seguinte` para propagação entre fases.**
   - *Motivo:* suporta pranchas atravessando 3 ou mais fases mantendo imutável o documento/revisão de origem.
5. **Criação seguida de upload em 2 fases das imagens + remoção com `discardObject`.**
   - *Motivo:* evita reservas órfãs de imagem ao cancelar o formulário e preserva a cota gratuita de 10 GB do R2 quando prints errados são removidos (registrando `APONTAMENTO_IMAGEM_REMOVIDA` na auditoria).
6. **Kanban na mesma tela de Apontamentos (`Cards` \| `Tabela` \| `Kanban`) usando as mesmas ações do servidor.**
   - *Motivo:* visão de fluxo por status compartilhando todos os filtros (incluindo disciplina), sem duplicar rotas nem desviar de `allowedActions` (o card só muda de coluna após resposta do servidor).
7. **Marcas na prancha como camada HTML ancorada em cada `.page` do PDF.js.**
   - *Motivo:* coordenadas `(x, y)` em `[0, 1]` viram percentuais CSS acompanhando zoom/rotação sem vazar `pdfjs-dist` fora de `leitor-de-pdf.ts`.

---

## 7. Pontos para Revisão Humana

| # | Decisão | Por que revisar |
| :--- | :--- | :--- |
| 1 | **Blast Radius Alto (5)** | Introduz `escopoDeApontamentos` com visibilidade granular por equipe, altera `policies.ts`, adiciona triggers e estende `confirmarEnvio` e `aprovarPedido` |
| 2 | **Evolução do PRD e Arquitetura (Estágio 1a)** | Apontamentos avulsos + vínculo posterior + seleção granular de equipes (com adicionar/remover) evoluem a versão 0.6 do PRD; serão refletidos em `docs/PRD.md`, `docs/ARCHITECTURE.md` e `docs/design-system.md` no Estágio 1a |
| 3 | **Vínculo da prancha principal definitivo após definido** | Depois de vincular uma prancha a um apontamento avulso, ela não é desvinculada (preserva rastreabilidade da revisão de origem); pino e documento relacionado continuam editáveis/removíveis |
| 4 | **Contador do menu `Apontamentos` e `Meus projetos`** | Adotamos: `ABERTO`/`EM_ANDAMENTO` sob responsabilidade da pessoa + `RESOLVIDO` criados por ela aguardando encerramento. Confirmar se deve incluir os `RESOLVIDO` do autor |
| 5 | **Remoção de imagem no storage e limites** | Apagar o objeto no R2 libera cota gratuita (com evento na auditoria); limites iniciais configuráveis de **10 imagens / 10 MB** por imagem |
| 6 | **Migração na nuvem** | Adiciona `UNIQUE (projeto_id, disciplina_id, id)` em `documento` e cria tabelas novas (retrocompatível com a F03 em produção); exige autorização do Arthur antes de aplicar |

---

## 8. Riscos e Pontos de Atenção

- **Vazamento de `WIP` via apontamento:** dupla barreira (domínio + caso de uso) garante que apontamento em revisão `WIP` nunca tenha visibilidade diferente de `INTERNO`, e apontamento já visível a outras equipes não possa ser vinculado a revisão `WIP`. Liberações de pasta `WIP` continuam sem efeito em `escopoDeApontamentos`.
- **Responsável ficando sem acesso ao remover equipe:** `alterarVisibilidadeApontamento` exige que o responsável (atual ou novo informado junto) continue satisfazendo `podeVerApontamento` na nova visibilidade.
- **Vazamento de marca na prancha ou documento relacionado:** quem vê o apontamento mas não vê o arquivo/revisão de origem (ex.: arquivada ou versão interna anterior) recebe `posicao: null`; quem não vê nenhuma revisão do documento relacionado recebe `documentoRelacionado: null`.
- **Apontamento nunca bloqueia aprovação/publicação:** destinos agendados desatualizados (apontamento encerrado, equipe excluída ou responsável removido antes da aprovação) degradam com segurança dentro de `aprovarPedido`.
- **Sincronização do Kanban com filtro de status:** no filtro padrão `"Em aberto"`, exibem-se as colunas `Aberto`, `Em andamento` e `Resolvido`; `Encerrado` aparece quando o filtro inclui encerrados (`"Todos"` ou `"Encerrado"`), mantendo a ação de encerrar acessível pelo card/inspetor.

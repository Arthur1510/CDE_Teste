# Spec — F02: Envio em lote e revisões

- **Feature PRD:** `F02`
- **Blast Radius:** Alto (5): `escopoDeVisibilidade`, liberações de pasta, migração com triggers, `policies.ts`, `container.ts` e `infra/cloud/`
- **Revisão Humana Obrigatória:** Sim (pontos na seção 7), aprovada em 2026-12-29
- **Dependências:** `F00` e `F01`, integradas na `main`. Só o Estágio 6 depende da nuvem (conta no Cloudflare R2); o resto roda em `APP_RUNTIME=local`

> **Revista pela [F02B](../F02B-revisoes-e-versoes/spec.md):** quando ela for implementada, muda a seção "Revisão esperada e versão interna" e quem vê `ARQUIVADO`.

---

## 1. Resumo Técnico

O projetista solta vários arquivos, corrige os nomes na própria tela e os envia direto do navegador ao armazenamento. Cada arquivo confirmado cria ou continua um **documento**, sempre em `WIP`. Os demais membros passam a navegar por pastas de estado, abrir a prancha, consultar revisões e baixar, cada um só com o que pode ver. A regra de visibilidade nasce completa, com fases da obra e liberações de pasta, porque todas as features seguintes a reutilizam.

**Decisões tomadas para esta spec (2026-12-29)**

| Assunto | Decisão |
| :--- | :--- |
| Título | É a descrição lida do nome. Se o padrão não a tem ou ela falta, a tela Enviar oferece um campo opcional. Sem nenhuma, mantém o da revisão anterior; se não há, exibe tipo e folha ("Planta F001"). Gravado em cada revisão |
| Troca da equipe de uma disciplina com documentos (pendência 10) | A nova equipe assume tudo, inclusive o WIP. A antiga deixa de vê-lo |
| Padrão de nomes com documentos enviados | Trava só o que identifica a prancha. Novas revisões seguem o padrão **atual** |
| Abrir a prancha na página (pendência 8) | Evento próprio na auditoria, separado do download. Só o download gera o aviso de revisão substituída (F05) |

**Fora desta feature**

| Item | Onde entra |
| :--- | :--- |
| Submeter, aprovar, devolver, ressalvas, "O que mudou" e congelamento por pedido pendente | F03 |
| Aba e contagem de apontamentos; marcas sobre a prancha (ADR-012); levar os abertos para a nova fase | F04 |
| Aviso de revisão substituída; rotina diária | F05 |
| Link permanente, "Verificar arquivo" e nome do download com estado e ressalvas | F06 |
| Botão "Baixar lista", que aparece em uma tela aprovada | Sem feature: o PRD deixa relatórios para a v2 |

Até a F03, nada sai de `WIP` pela interface. Os outros estados são criados pelos testes e por `npm run db:semear`, por meio do repositório.

---

## 2. Arquivos e Camadas Afetadas

### `src/core/domain/`

| Arquivo | Responsabilidade |
| :--- | :--- |
| `documento.ts` (criar) | `Documento`, `Revisao`, `Arquivo`; revisão esperada, versão interna, revisão exibida e vigência; título exibido |
| `envio.ts` (criar) | `Envio` e suas situações; conferência de uma linha e do lote |
| `formato.ts` (criar) | Catálogo de formatos (extensão, nome e tipo de conteúdo), formatos iniciais e leitura da extensão |
| `visibilidade.ts` (criar) | `escopoDeVisibilidade` e `podeVer` (ADR-004) |
| `pasta.ts` (criar) | Subpastas: criar, renomear, mover, excluir; árvore com contagens |
| `liberacao-pasta.ts` (criar) | `LiberacaoPasta`, validade e quem ganha ou perde acesso em uma mudança |
| `padrao-nomenclatura.ts` (editar) | `montarNome` a partir dos campos corrigidos; travas do padrão em uso |
| `disciplina.ts`, `estrutura-pastas.ts` (editar) | Travas de código, exclusão e fase com documentos |
| `projeto.ts` (editar) | Formatos aceitos |
| `policies.ts` (editar) | `podeEnviar`, `podeOrganizarPasta`, `podeLiberarAcesso`, `podeVerVersoesInternas`; `allowedActions` de documento, pasta e liberação |
| `eventos.ts` (editar) | União `EventoDeDocumento`, separada como a da F01 |

### `src/core/ports/` e `src/core/use-cases/`

| Arquivo | Responsabilidade |
| :--- | :--- |
| `ports/documento-repository.ts` (criar) | `IDocumentoRepository`: documentos, revisões, envios, subpastas, árvore e listagem. **Toda leitura para exibição exige `escopo` no tipo** |
| `ports/storage-gateway.ts` (criar) | `IStorageGateway` (seção 5) |
| `ports/projeto-repository.ts`, `evento-repository.ts`, `unit-of-work.ts` (editar) | Trava compartilhada do projeto e liberações; leitura dos eventos de um documento; novo repositório |
| `use-cases/conferir-lote.ts`, `iniciar-envio.ts`, `confirmar-envio.ts` (criar) | Envio |
| `use-cases/listar-documentos.ts`, `abrir-documento.ts`, `obter-historico.ts`, `emitir-download.ts` (criar) | Consulta |
| `use-cases/organizar-subpastas.ts`, `mover-documento.ts`, `acesso-a-pasta.ts` (criar) | Pastas; o último reúne consultar, liberar e remover |
| `use-cases/definir-formatos.ts`, `consultar-armazenamento.ts` (criar) | Aba Projeto |
| `use-cases/gerenciar-disciplinas.ts`, `definir-padrao.ts`, `definir-estrutura-pastas.ts`, `consultar-configuracoes.ts` (editar) | Travas, com o motivo na tela, e contagens |

### `src/infra/`

| Arquivo | Responsabilidade |
| :--- | :--- |
| `db/schema/f02-documentos.ts`, `db/migrations/` (criar) | Tabelas e triggers da seção 4 |
| `db/schema/f00-fundacao.ts` (editar) | `projeto.formatos_aceitos` e os tipos de alvo novos em `evento` |
| `db/repositorios/documento-repository.ts`, `db/escopo-em-sql.ts` (criar) | O segundo é o único lugar que traduz o escopo para SQL |
| `local/storage-local.ts`, `local/servidor-de-arquivos.ts` (criar) | URLs assinadas e servidor em outra porta; arquivos em `.local/arquivos/` |
| `cloud/storage-r2.ts`, `cloud/r2/` (criar) | Adapter S3; CORS e regra de expiração versionados |
| `config.ts`, `container.ts`, `.env.example`, `instrumentation.ts` (editar) | Credenciais do R2, limites, porta local e início do servidor de arquivos |
| `scripts/semear.mts` (editar) | Documentos em todos os estados, em três fases, com PDF real |

### `src/components/domain/` e `src/app/(sessao)/p/[projetoId]/`

| Arquivo | Responsabilidade |
| :--- | :--- |
| `RevisionStatusBadge`, `VigenciaBadge`, `CodigoDocumento`, `FileDropzone`, `HistoricoRevisoes`, `PranchaViewer`, `FasesDaPrancha`, `AcessoPastaPanel` (criar) | Os do design system, seção 4 |
| `src/components/lib/leitor-de-pdf.ts` (criar) | Único que importa `pdfjs-dist` (decisão 13): abrir, zoom, progresso, erro e fechar, com tipos próprios |
| `ArvorePastas` (editar) | Navegação, contagens e ícones de estado. A prévia de Configurações continua igual |
| `DataTable` (editar) | Ordem e página controladas pelo servidor, opcionais |
| `AppShell` (editar) | Busca na barra superior, que leva a Documentos |
| `documentos/` (editar) | Lista, árvore, inspetor, subpastas e acesso à pasta |
| `documentos/[documentoId]/`, `documentos/[documentoId]/fases/`, `enviar/` (criar) | As outras três telas |
| `enviar/worker-de-hash.ts` (criar) | SHA-256 e MD5 em blocos, fora da tela principal. Único que importa `hash-wasm` |
| `enviar/lote.ts` (criar) | Reducer puro com o estado de cada linha do lote |
| `configuracoes/` (editar) | "Espaço usado", também para o administrador geral, e "Envio de arquivos", só para a coordenação, em Projeto; travas e avisos em Disciplinas, Equipes, Nomenclatura e Pastas |
| `eslint.config.mjs`, `tests/estatico/fronteiras.test.ts` (editar, na raiz) | Proibir `pdfjs-dist` e `hash-wasm` fora dos seus módulos |

---

## 3. Regras

### Identidade do documento
- Um documento é reconhecido por **projeto + fase + chave da prancha** (`chaveDaPrancha`, F01), nunca pelo texto do código. Corrigir empresa ou centro de custo não cria outro documento.
- O código escrito, a descrição e a versão do padrão pertencem à **revisão**. A tela mostra os da revisão exibida; assim, uma mudança feita em um WIP não aparece para quem não o vê.
- A equipe do documento é **sempre a da disciplina**, sem cópia. Trocá-la muda na hora quem vê o WIP e quem envia. Disciplina sem equipe: ninguém envia, e só a coordenação e as liberações alcançam o WIP.
- Envio iniciado pela equipe antiga e ainda não confirmado é recusado na confirmação.

### Revisão esperada e versão interna

| Situação do documento | RXX esperado | Efeito |
| :--- | :--- | :--- |
| Não existe | `R00` | Cria documento, revisão e versão 1 |
| Tem revisão em `WIP`, formato ainda ausente na versão atual | O mesmo | Entra na versão atual |
| Tem revisão em `WIP`, formato já presente | O mesmo | Abre a versão seguinte, que herda os outros formatos |
| Sem `WIP` | O maior + 1 | Cria a revisão, na versão 1 |

- Arquivo idêntico (mesmo SHA-256) ao do mesmo formato na versão atual é recusado: "Este arquivo é igual ao que já está na R01 v2".
- Versões internas só aparecem para a equipe da disciplina e a coordenação. Quem vê o WIP por liberação vê a revisão atual, sem o número da versão nem as anteriores.

### Conferência do lote
- Até 200 arquivos por lote. O servidor lê os nomes; a tela só mostra o resultado e reenvia as correções.
- Cada campo inválido vira seletor (listas) ou campo de texto (folha e revisão). Se a quantidade de campos não bater, todos ficam em branco para preencher. O nome final é sempre montado e conferido no servidor.
- **Problemas**, que impedem o envio da linha: campo inválido, disciplina de outra equipe, fase não prevista, RXX diferente do esperado, formato não aceito, tamanho zero ou acima do limite, nome com mais de 255 caracteres e mesmo código + RXX + formato repetido no lote (aponta todas as linhas).
- O RXX esperado só é informado para disciplina da própria equipe: dizê-lo para outra revelaria WIP alheio.
- Alerta, sem impedir: linhas do mesmo documento com títulos diferentes. Vale o do último arquivo confirmado. As linhas sem título ficam com o das outras.

### Formatos, tamanho e espaço
- **Formatos por projeto:** a coordenação marca em um catálogo fechado; no mínimo um. Começa com PDF, DWG, DXF, IFC, RVT, Word (DOCX, DOC) e Excel (XLSX, XLS). Tirar um formato só afeta novos envios.
- **Word e Excel** só são enviados e baixados, por decisão de 2026-12-29: a página do documento mostra os dados do arquivo e o botão de baixar. DOCM e XLSM ficam fora por levarem macros. Os projetos que ainda tinham a lista inicial passaram a aceitá-los; onde a coordenação já tinha escolhido, nada mudou.
- **Limites:** 500 MB por arquivo e 10 GB no total, em variáveis de ambiente.
- O espaço soma os arquivos gravados e as reservas ainda válidas, de todos os projetos. Alerta em 80%; no teto, `iniciarEnvio` recusa. O total e o alerta aparecem para a coordenação e para o administrador geral, sem dizer quanto é de cada projeto. A conta é serializada, para que dois envios não ocupem a mesma sobra.

### Visibilidade

| Quem | Vê |
| :--- | :--- |
| `COORDENADOR` | Todos os estados, com versões internas |
| `PROJETISTA` | `COMPARTILHADO` e `PUBLICADO` de todas as disciplinas; `WIP` e `ARQUIVADO` das disciplinas da sua equipe (F02B) |
| `OBRA` | `PUBLICADO` das fases que a obra recebe |
| `LEITOR` | `PUBLICADO` de qualquer fase |
| Liberação válida | Soma `WIP` e/ou `COMPARTILHADO` na pasta indicada e nas subpastas |

- Desde a [F02B](../F02B-revisoes-e-versoes/spec.md), uma revisão pode ser arquivada sem nunca ter sido compartilhada. Por isso, só a coordenação e a equipe da disciplina veem `ARQUIVADO`.
- **Revisão exibida** em "Todos": a vigente para a pessoa; sem ela, a `WIP`. Dentro de uma pasta de estado, a daquele estado; em Arquivado, a de maior RXX. Se houver WIP mais novo visível, a linha mostra "R02 em WIP".
- Busca, contagens, páginas e "outras fases" passam pelo escopo **na consulta**. A busca olha só código e título da revisão exibida.
- Pasta sem documento visível só aparece para quem pode organizá-la. Vale também para os níveis de disciplina e fase.

### Subpastas e movimentação
- Quem organiza: a equipe da disciplina e a coordenação. Até 5 níveis; nome único entre irmãs, sem diferenciar maiúsculas; não entra em si mesma nem muda de disciplina ou fase.
- Só se exclui subpasta sem documentos e sem subpastas. A exclusão é lógica e encerra as liberações dela.
- Mover documento ou subpasta devolve quem **ganha** e quem **perde** acesso, e a tela informa.
- Envio: documento novo entra na subpasta aberta, se ela for da mesma disciplina e fase e ainda existir; senão, fica solto na fase. Nova revisão não muda de lugar.

### Travas de configuração com documentos

| O que muda | Com documentos |
| :--- | :--- |
| Código ou exclusão da disciplina | Impedido |
| Desmarcar uma fase da disciplina | Impedido, se houver documentos naquela fase |
| Incluir ou tirar o Tipo ou um campo extra; mudar o formato da folha | Impedido |
| Tirar da lista um tipo ou código de campo extra em uso | Impedido |
| Dar a uma fase o código que já foi de outra fase | Impedido: um arquivo antigo iria para a fase errada, sem erro |
| Ordem, separador, demais códigos de fase, empresa, centro de custo, descrição e códigos novos | Livre |
| Equipe da disciplina | Livre, com aviso antes de salvar |

As travas são conferidas pelo servidor ao salvar, e o motivo aparece junto do controle desabilitado. O aviso da troca de equipe é genérico, sem contagens: na aba Equipes, ele também é lido pelo administrador geral, que não vê documentos.

### Download e abertura
- `emitirDownload` confere a visibilidade, registra o evento e só então devolve a URL, válida por 5 minutos. Tudo o que a pessoa não pode ver responde `NAO_ENCONTRADO`.
- `ARQUIVO_BAIXADO`: um por clique. `PRANCHA_ABERTA`: no máximo um por pessoa, arquivo e dia, para que recarregar a página não encha a auditoria.
- A URL é pedida por uma action, quando o visualizador aparece. Pedida na renderização da página, a pré-carga de links registraria aberturas que não aconteceram.
- **Histórico** do documento: envios e movimentações, limitados às revisões e versões que a pessoa pode ver. Downloads e aberturas só aparecem para a coordenação.

---

## 4. Modelo de Dados (schema `cde`, com RLS e sem políticas)

| Tabela | Pontos que o banco garante |
| :--- | :--- |
| `documento` | Único por (`projeto`, `fase`, `chave_prancha`). FK para `disciplina_fase`, **sem cascata**: impede retirar fase ou disciplina com documentos. FK composta com `pasta`: mesma disciplina e fase |
| `revisao` | Único (`documento`, `numero`); índice único parcial (`documento`, `estado`) exceto `ARQUIVADO`; FK para a versão do padrão; código, descrição e versão interna atual |
| `arquivo` | Único (`revisao`, `versao_interna`, `formato`) e `chave_storage`; formato, tamanho, SHA-256, nome original, autor e data. Trigger recusa `UPDATE`, `DELETE` e `TRUNCATE` |
| `envio` | Autor, dados conferidos, hashes, `valido_ate`, situação e arquivo resultante. `EXPIRADO` é calculado com `agora`, como o convite vencido |
| `pasta` | FK para `disciplina_fase` e pasta-mãe do mesmo par, com cascata; nome comparável único entre irmãs não excluídas |
| `liberacao_pasta` | Equipe **ou** membro, nunca ambos; estados só entre `WIP` e `COMPARTILHADO`, ao menos um; validade opcional; encerrada, nunca apagada pelo fluxo normal |
| `projeto` | `formatos_aceitos`, não vazio; os projetos existentes recebem os iniciais |

A herança de formatos entre versões não duplica linhas: o arquivo atual de cada formato é o da maior versão interna. Excluir disciplina ou desmarcar fase **sem documentos** leva junto as subpastas vazias e suas liberações; os eventos permanecem.

---

## 5. Fluxos Principais

### Enviar um arquivo

```text
[Enviar]  nomes + correções ─▶ conferirLote (não grava)
   │ por arquivo pronto, até 3 ao mesmo tempo
   ├─ Worker: SHA-256 e MD5
   ├─ iniciarEnvio ─▶ revalida, reserva espaço, cria Envio ─▶ URL de escrita (15 min)
   ├─ PUT direto ──────────────────────────────▶ pendentes/{envioId}
   └─ confirmarEnvio(envioId)
        1. o Envio é da pessoa e não foi concluído
        2. getObjectMetadata: tamanho e ETag iguais aos declarados
        3. promoteObject ─▶ projetos/{projetoId}/{envioId}
        4. transação: projeto (FOR SHARE) ▶ envio ▶ documento (FOR UPDATE)
             revalida papel, equipe, fase, formato, padrão e RXX
             grava revisão e arquivo + registrarEventos
        5. apaga o pendente; se falhar, a regra do bucket apaga depois
```

- **Trava compartilhada do projeto:** confirmações correm em paralelo, mas esperam mudanças de padrão, disciplina, estrutura ou membro, que usam `FOR UPDATE`. A ordem projeto → envio → documento vale também para a F03.
- **Documento novo:** inserção que ignora conflito e, depois, trava. PDF e DWG da mesma folha, confirmados juntos, formam uma só `R00`.
- **Repetir** `confirmarEnvio` devolve o mesmo resultado, sem novo arquivo nem evento.
- **Recusa no passo 4:** o Envio fica `RECUSADO` com o motivo, a transação é concluída, e as cópias são descartadas.

### Consultar

```text
[Página] ─▶ caso de uso ─▶ membro ativo? ── não ─▶ 404
                │
                ├─ escopoDeVisibilidade(membro, disciplinas da equipe,
                │                       liberações, fases da obra, agora)
                ▼
      IDocumentoRepository.listar(escopo, filtros) ─▶ SQL já filtrado
```

### Contratos novos

| Contrato | Forma |
| :--- | :--- |
| `EscopoDeVisibilidade` | União de regras `{ estados, disciplinas, fases, pastas }`, em que cada recorte é "todas" ou uma lista de ids. Nenhuma regra = nada visível. As subpastas alcançadas por uma liberação já vêm expandidas |
| `IStorageGateway.createUploadTicket` | Chave, tipo de conteúdo, tamanho, MD5 e validade → URL e cabeçalhos do PUT |
| `.getObjectMetadata` | Chave → tamanho e ETag, ou nulo |
| `.promoteObject` | Origem, destino, ETag exigido, nome para download e tipo. Repetir com o mesmo conteúdo não falha |
| `.createDownloadUrl` | Chave e validade → URL |
| `.discardObject` | Chave; ausência não é erro. Só alcança pendentes e cópias de envio recusado |

---

## 6. Decisões Técnicas e Trade-offs

1. **Novas revisões seguem o padrão atual.** Revê o compromisso da F01 de conferir pela versão em que o documento nasceu. Com a chave travada, a versão antiga só mudaria a aparência do nome, e o sistema teria de adivinhar qual padrão usar antes de saber de que documento se trata. *Trade-off:* o arquivo com nome antigo precisa ser corrigido na tela.
2. **Equipe derivada da disciplina.** Revê a arquitetura, que previa equipe autora no `Documento`. *Descartado:* guardar a equipe, que criaria dois times enviando na mesma disciplina. A auditoria preserva quem enviou.
3. **Identidade única por chave e fase, não por código.** Revê o "único por (`projeto`, `codigo`)" da arquitetura.
4. **MD5 para o transporte, SHA-256 para a identidade.** A [documentação do R2](https://developers.cloudflare.com/r2/api/s3/api/) não confirma verificação de SHA-256 no envio. O servidor compara tamanho e ETag (MD5) e guarda o SHA-256 calculado no navegador. *Trade-off:* quem adulterasse o próprio navegador gravaria um SHA-256 falso do seu próprio arquivo, e o "Verificar arquivo" (F06) erraria só para ele.
5. **`hash-wasm` no Worker.** O Web Crypto não calcula em blocos nem oferece MD5; um RVT de 500 MB teria de caber na memória.
6. **PDF.js (`pdfjs-dist`), com o seu `PDFViewer`.** Resolve a pendência 7. O PDF embutido do navegador não serve: [segundo o caniuse](https://caniuse.com/pdf-viewer), o Chrome para Android não o mostra e o Safari do iPhone exibe só a primeira página. O `PDFViewer` [redesenha só a parte visível](https://raw.githubusercontent.com/mozilla/pdf.js/master/web/pdf_viewer.js) em zoom alto, o que importa em A0. *Descartado:* `react-pdf`, cuja documentação não menciona esse recurso. *Trade-off:* mais código próprio. Usa o *build* legado, por causa do Safari, com scripts do PDF desligados.
7. **A prancha é baixada inteira, com progresso, em vez de por partes.** Leitura por partes falharia quando a URL de 5 minutos vencesse.
8. **Nome do download gravado na cópia definitiva** (`Content-Disposition`), como `CODIGO-RXX.ext`. O R2 [não documenta](https://developers.cloudflare.com/r2/api/s3/api/) a troca do nome pela URL (pendência 4). Assim a F02 não depende dela; a F06, que põe o estado no nome, sim.
9. **Tipo de conteúdo definido pelo servidor**, pelo formato. O conteúdo em si não é inspecionado: um arquivo renomeado para `.pdf` entra, e o visualizador mostra o erro com o botão de baixar.
10. **Um envio por arquivo, com action própria.** O Next.js executa as actions de uma aba uma por vez; os PUTs seguem em paralelo, e só as confirmações fazem fila.
11. **Sem rotina diária.** Reserva vencida deixa de contar sozinha, e a regra do bucket apaga os pendentes. O cron começa na F05.
12. **Mover, renomear e liberar usam painel e seletor, não arrastar.** Funciona com teclado; arrastar entre pastas pode vir depois.
13. **PDF.js e `hash-wasm` isolados, cada um em um só módulo.** O `PranchaViewer` recebe e devolve só tipos nossos, e o leitor é carregado sob demanda, com `import()`. O ESLint proíbe importar as duas bibliotecas em qualquer outro lugar, inclusive `src/core/`. Trocar de biblioteca fica restrito ao módulo dela. *Descartado:* porta em `core/ports`, porque nenhum caso de uso desenha PDF.
14. **O leitor precisa aceitar marcas depois.** A F02 não as desenha nem grava nada para elas, mas a F04 porá pontos sobre a página, em fração da página (ADR-012). Por isso, a prova do Estágio 1 também confere essa conversão. Biblioteca que não a permita não serve.

---

## 7. Pontos para Revisão Humana

| # | Decisão | Por que olhar |
| :--- | :--- | :--- |
| 1 | Tabela de visibilidade da seção 3 | É a barreira do WIP em todo o sistema (C10 a C15, C52 a C57) |
| 2 | Trocar a equipe entrega o WIP à nova. O administrador geral também pode fazer isso na aba Equipes | Quem não vê documentos pode mudar quem os vê. É registrado, não impedido |
| 3 | Travas do padrão com documentos | O Tipo e os campos extras precisam estar certos **antes** do primeiro envio. A tela avisará |
| 4 | Projeto em andamento também começa em `R00` | O PRD é claro, mas no piloto uma prancha que já está na `R05` recomeçaria a contagem |
| 5 | Arquivo enviado com o código errado não pode ser apagado | Consequência da imutabilidade: fica um documento `R00` em WIP. Não há saída no PRD |
| 6 | `PRANCHA_ABERTA` no máximo uma vez por dia; downloads visíveis à coordenação no histórico | Define o quanto se acompanha cada pessoa |
| 7 | Migração com FK sem cascata e trigger em `arquivo` | Base de F03 a F08 |
| 8 | Três dependências novas no navegador e no servidor: `pdfjs-dist`, `hash-wasm` e o cliente S3 | Tamanho das páginas e manutenção |

---

## 8. Riscos e Pontos de Atenção

- **É a maior feature do MVP.** O plano a divide em duas entregas, com um PR cada.
- **PDF.js ainda não foi testado no celular.** Por decisão de 2026-12-29, o teste em aparelhos Android e iPhone foi adiado, sem data, e não impede a etapa 4c nem a entrega. O botão de baixar fica sempre à mão. Se um teste futuro falhar, rever a decisão 6.
- **Prova no computador, aprovada em 2026-12-29:** PDF.js 6.5.438, *build* legado, no Chromium sem interface, com duas revisões de uma prancha A0 real (1,3 MB e mais de 700 mil operações de desenho cada).
  - Abre em 1,5 a 3 s. Depois do zoom, fica nítida em 1 a 2,5 s, e a página segue respondendo.
  - A marca em fração da página fica no lugar de 100% a 800%, nos quatro giros e em PDF que já vem girado. Ela precisa ser posicionada em porcentagem do elemento da página, cujo tamanho o PDF.js arredonda, e recolocada a cada redesenho, que a remove.
  - **Memória:** os processos do navegador somados cresceram cerca de 1,1 GB. É o maior risco no celular, sobretudo no iPhone. Se não couber, o celular pode mostrar só os dados do arquivo e o botão de baixar.
- **A confirmar no R2 real (Estágio 6):** ETag igual ao MD5, cópia condicionada, `Content-Disposition` na cópia, cópia de 500 MB dentro do tempo da função na Vercel e CORS. O cliente S3 da AWS acrescenta *checksums* por conta própria, que precisam ser desligados nas URLs assinadas.
- **Filtro esquecido vaza dados.** Por isso, `escopo` obrigatório no tipo, um só tradutor para SQL e o teste de equivalência (C13).
- **URL já emitida** continua válida por até 5 minutos depois de perdido o acesso (ADR-009).
- **Servidor de arquivos local:** porta própria por worktree e pela suíte E2E; precisa resistir à recarga do `next dev`, como o PGlite.
- **Texto que inverte a direção** (como U+202E) no título ou no nome original disfarçaria o arquivo: neutralizar ao exibir.
- **Documentos a ajustar no Estágio 1**, depois da aprovação: PRD (título, travas e troca de equipe), arquitetura (`Documento`, invariante 5, assinatura do escopo, `discardObject`, pendências 4, 7, 8 e 10) e design system (a coluna Equipe vem da disciplina). A seção 8 da arquitetura recebe a regra nova do ESLint (decisão 13).

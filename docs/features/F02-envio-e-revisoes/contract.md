# Contrato de Aceitação — F02: Envio em lote e revisões

- **Status:** aprovado em 2026-12-29

> Todo critério precisa de cobertura correspondente e é verificado pelo Avaliador, em contexto isolado, antes do merge.
> Tipos: `static`, `unit`, `integration` (PGlite e servidor de arquivos local), `concorrencia` (PostgreSQL no CI), `e2e` (modo local) e `manual` (nuvem). Códigos de erro: os da F00.
>
> **Conferência de 2026-12-30** (commit `6b96c1e`): `[x]` só com teste que falharia se qualquer parte do critério fosse quebrada. Os demais estão em "Sem prova", no fim. C38 a C41: provados no PostgreSQL do [CI do `7c961b5`](https://github.com/Arthur1510/CDE_Teste/actions/runs/52660835871).
>
> **Entrega B, 2026-12-30:** C52, C53, C55, C57 a C60 e C71 a C73 conferidos pelo avaliador isolado sobre o commit `944cbf5`, mais os dois testes que ele acrescentou (C55 e C73).

## 1. Domínio / Core

### Documento e conferência
- [x] **C01** `[unit]`: o RXX esperado é `R00` sem documento, o mesmo com revisão em `WIP` e o maior + 1 sem `WIP`. Mudar de fase recomeça em `R00`.
  - Prova: `src/core/domain/documento.test.ts` › "é 0 sem documento"; "é o mesmo enquanto houver revisão em WIP, em qualquer ordem"; "RXX esperado (C01) › é o maior + 1 sem WIP: %s" · `src/core/domain/envio.test.ts` › "mudar de fase recomeça em R00".
- [x] **C02** `[unit]`: formato ausente entra na versão atual; formato já presente abre a próxima, que herda os demais.
  - Prova: `src/core/domain/documento.test.ts` › "a primeira versão recebe todos os formatos ainda ausentes"; "formato já presente abre a próxima, que herda os demais"; "o formato herdado conta como presente, e o que nunca veio entra na versão atual".
- [x] **C03** `[unit]`: empresa, centro de custo, descrição, ordem e separador diferentes não mudam o documento reconhecido.
  - Prova: `src/core/domain/envio.test.ts` › "documento reconhecido pela prancha, não pelo texto do código (C03) › %s diferente continua o mesmo documento".
- [x] **C04** `[unit]`: o título é a descrição do nome; sem ela, a digitada; sem nenhuma, o da revisão anterior; sem ele, tipo e folha, ou só a folha se o padrão não tiver tipo.
  - Prova: `src/core/domain/documento.test.ts` › "é a descrição do nome; sem ela, a digitada"; "sem descrição nem título digitado, fica o anterior"; "sem nenhuma, é tipo e folha, ou só a folha se o padrão não tiver tipo"; "o anterior é o da revisão mais nova que tem um, em qualquer ordem".
- [x] **C05** `[unit]`: `montarNome` seguido da leitura devolve os mesmos campos, em qualquer padrão válido.
  - Prova: `src/core/domain/montar-nome.test.ts` › "devolve os mesmos campos, com qualquer combinação, ordem, separador e descrição"; "todos os padrões testados são válidos".
- [x] **C06** `[unit]`: a conferência devolve **todos** os problemas da linha, cada um no seu campo: campo inválido, disciplina de outra equipe, fase não prevista, RXX inesperado, formato, tamanho zero ou acima do limite.
  - Prova: `src/core/domain/envio.test.ts` › "campos inválidos, formato e tamanho aparecem juntos"; "fase não prevista e RXX inesperado não escondem um ao outro"; "disciplina de outra equipe e fase não prevista aparecem juntas".
- [x] **C07** `[unit]`: mesmo código, RXX e formato em duas linhas marca as duas. PDF e DWG da mesma folha são válidos. Lote vazio ou com mais de 200 arquivos é `INVALIDO`.
  - Prova: `src/core/domain/envio.test.ts` › "mesmo código, RXX e formato marca todas as linhas, depois da correção e sem diferenciar maiúsculas"; "PDF e DWG da mesma folha são válidos, e a mesma folha em outra fase também"; "vazio ou com mais de 200 arquivos é INVALIDO".
- [x] **C08** `[unit]`: disciplina de outra equipe nunca informa o RXX esperado nem se o documento existe.
  - Prova: `src/core/domain/envio.test.ts` › "a resposta é a mesma com e sem o documento, qualquer que seja o RXX".
- [x] **C09** `[unit]`: a extensão é lida sem diferenciar maiúsculas; formato fora do catálogo é recusado, e o projeto aceita ao menos um.
  - Prova: `src/core/domain/formato.test.ts` › "extensão e catálogo de formatos (C09) › %j é %s"; "extensão e catálogo de formatos (C09) › %j está fora do catálogo"; "formatos aceitos pelo projeto (C09) › recusa %j" · `src/core/domain/envio.test.ts` › "só passam os aceitos pelo projeto, sem diferenciar maiúsculas".

### Visibilidade
- [x] **C10** `[unit]`: matriz de papéis × estados × fases × equipe própria ou alheia, conforme a tabela da spec. Marca de administrador geral não altera nenhum resultado.
  - Prova: `src/core/domain/visibilidade.test.ts` › "matriz de visibilidade (C10) › $quem, $onde, $fase, administrador: $admin → $esperado".
- [x] **C11** `[unit]`: liberação soma só os estados indicados, na pasta e nas subpastas. Vencida, encerrada, de outra equipe ou de outra pessoa não soma nada.
  - Prova: `src/core/domain/visibilidade.test.ts` › "liberação de pasta (C11) › %j soma só esses estados ao que o papel já mostra"; "liberação de pasta (C11) › em %s, alcança o que está dentro, e nada ao lado"; "liberação de pasta (C11) › %s"; "de outra equipe, de outra pessoa ou de outro projeto não soma nada". Obs.: regra de domínio; liberar pela aplicação é da etapa 5.
- [x] **C12** `[unit]`: a vigente é a de maior RXX entre as compartilhadas e publicadas visíveis; `WIP` nunca é vigente. Para `R00` publicada e `R01` compartilhada, a obra vê a `R00`, e o projetista, a `R01`.
  - Prova: `src/core/domain/documento.test.ts` › "é a de maior RXX, ainda que a publicada seja a mais nova"; "WIP e arquivada nunca são vigentes" · `src/core/domain/visibilidade.test.ts` › "a obra tem como vigente a R00 publicada, e o projetista, a R01 compartilhada (C12)".
- [x] **C13** `[integration]`: `podeVer` e o filtro SQL dão o mesmo resultado sobre a mesma massa, com todos os papéis, estados, fases e liberações.
  - Prova: `tests/integration/visibilidade-no-banco.test.ts` › "para cada papel, com e sem liberações"; "para escopos montados à mão, com listas vazias e regras somadas".
- [x] **C14** `[unit]`: trocar a equipe da disciplina passa o WIP à nova equipe e o tira da antiga. Sem equipe, só a coordenação e as liberações o alcançam.
  - Prova: `src/core/domain/visibilidade.test.ts` › "a nova equipe assume o WIP, e a antiga deixa de vê-lo"; "sem equipe, só a coordenação e as liberações alcançam o WIP, e ninguém envia".
- [x] **C15** `[unit]`: versões internas só são devolvidas à equipe da disciplina e à coordenação, não a quem vê o WIP por liberação.
  - Prova: `src/core/domain/visibilidade.test.ts` › "versões internas (C15) › %s: própria, alheia e sem equipe, com ou sem a marca de administrador"; "quem vê o WIP por liberação não as vê, nem passa a enviar" · `tests/integration/varredura-de-documentos.test.ts` › "cada papel, em cada consulta (C53 a C57) › %s: abrir, versões internas e outras fases".

### Travas e políticas
- [x] **C16** `[unit]`: com documentos, incluir ou tirar tipo ou campo extra, mudar a folha, tirar código em uso ou reaproveitar o código de outra fase é `CONFLITO` com o motivo. As demais mudanças são aceitas. Sem documentos, tudo continua como na F01.
  - Prova: `src/core/domain/travas.test.ts` › "travas do padrão com documentos (C16) › %s é CONFLITO, com o motivo no campo"; "incluir o tipo também é CONFLITO"; "travas do padrão com documentos (C16) › com documentos, mudar %s é aceito"; "travas do padrão com documentos (C16) › sem documentos, %s continua livre"; "é recusado mesmo que não esteja na versão atual".
- [x] **C17** `[unit]`: código e exclusão de disciplina com documentos, e fase com documentos, são impedidos com o motivo.
  - Prova: `src/core/domain/travas.test.ts` › "o código não muda, com o motivo; nome e equipe, sim"; "a exclusão é impedida, com o motivo"; "não pode ser desmarcada, e o motivo diz qual é".
- [x] **C18** `[unit]`: só o projetista da equipe da disciplina envia; só ela e a coordenação organizam subpastas; só a coordenação libera acesso. Coordenador não envia.
  - Prova: `src/core/domain/politicas-de-documentos.test.ts` › "as exigências e as perguntas concordam com a tabela". Obs.: regra de domínio; organizar e liberar pela aplicação são da etapa 5.
- [x] **C19** `[unit]`: subpasta aceita até 5 níveis, recusa nome repetido entre irmãs e entrar em si mesma, e só é excluída sem documentos e sem subpastas.
  - Prova: `src/core/domain/pasta.test.ts` › "aceita até o quinto nível e recusa o sexto"; "ao mover, conta também os níveis que vão junto"; "nome repetido entre irmãs (C19) › %j é o mesmo nome que ramo"; "a subpasta não entra em si mesma (C19) › n1 não vai para %s"; "só sem documentos e sem subpastas, e é lógica"; "exclusão de subpasta (C19) › %j impede, com o motivo". Obs.: regra de domínio; subpastas na aplicação são da etapa 5.

## 2. Banco
- [x] **C20** `[integration]`: `UPDATE`, `DELETE` e `TRUNCATE` em `arquivo` são recusados pelo banco.
  - Prova: `tests/integration/documentos-no-banco.test.ts` › "arquivo imutável (C20) › recusa %s".
- [x] **C21** `[integration]`: o banco recusa segunda revisão do mesmo documento em `WIP`, `COMPARTILHADO` ou `PUBLICADO`, RXX repetido e segundo documento com a mesma chave e fase.
  - Prova: `tests/integration/documentos-no-banco.test.ts` › "unicidade de documentos, revisões e arquivos (C21) › uma só revisão em %s por documento"; "o RXX não se repete no documento, nem entre arquivadas"; "uma prancha por fase: a mesma chave cabe em outra fase e em outro projeto".
- [x] **C22** `[integration]`: o banco recusa documento em fase não prevista, subpasta de outra disciplina, fase ou projeto, e a retirada de fase ou disciplina com documentos.
  - Prova: `tests/integration/documentos-no-banco.test.ts` › "recusa documento em fase não prevista, ou de disciplina de outro projeto"; "o documento só entra em subpasta da mesma disciplina, fase e projeto"; "não retira fase nem disciplina com documentos, soltos ou em subpasta, e nada se perde".
- [x] **C23** `[integration]`: liberação com equipe e membro juntos, sem nenhum dos dois, sem estado ou com `PUBLICADO` é recusada pelo banco.
  - Prova: `tests/integration/documentos-no-banco.test.ts` › "é para uma equipe ou para um membro, nunca para os dois nem para nenhum"; "libera ao menos um estado, só entre os liberáveis".
- [x] **C24** `[integration]`: as tabelas novas têm RLS ligada, sem políticas.
  - Prova: `tests/integration/documentos-no-banco.test.ts` › "têm RLS ligada, sem políticas".
- [x] **C25** `[integration]`: a migração, aplicada sobre um banco da F01 com projetos, dá a eles os formatos iniciais, sem alterar o resto.
  - Prova: `tests/integration/migracao-da-f02.test.ts` › "dá os formatos iniciais a cada projeto e não altera mais nada".
- [x] **C26** `[integration]`: salvar a estrutura de pastas sem desmarcar fases não apaga subpastas nem liberações.
  - Prova: `tests/integration/documentos-no-banco.test.ts` › "mudar ordem, fases da obra, marcar outra fase e mexer em disciplinas mantém tudo". Obs.: subpasta e liberação gravadas direto no banco.
- [x] **C27** `[integration]`: total, páginas, busca e contagens da árvore consideram só o que a pessoa vê, e a soma confere com a lista.
  - Prova: `tests/integration/visibilidade-no-banco.test.ts` › "a revisão que o SQL escolhe é a de `revisaoExibida`, em cada pasta de estado"; "a soma das contagens da árvore confere com a lista, também lugar por lugar"; "as páginas juntas são a lista inteira, sem repetir nem pular, em qualquer ordem"; "a busca conta e pagina só o que a pessoa vê, pela revisão exibida".

## 3. Envio
- [x] **C28** `[integration]`: `conferirLote` não grava nada e aceita campos corrigidos, conferidos de novo no servidor.
  - Prova: `tests/integration/envio.test.ts` › "lê os nomes, mostra os problemas e o RXX esperado, e não grava nada"; "aceita os campos corrigidos, conferidos de novo no servidor".
- [x] **C29** `[integration]`: envio completo cria documento, `R00` em `WIP`, versão 1 e arquivo, com um evento, na mesma transação. Se a gravação falhar, nada fica, nem o evento.
  - Prova: `tests/integration/envio.test.ts` › "cria documento, R00 em WIP, versão 1 e arquivo, com um evento (C29)"; "se a gravação falha, nada fica no banco, nem o evento, e repetir conclui (C29, C32)".
- [x] **C30** `[integration]`: `iniciarEnvio` revalida tudo sem confiar na conferência anterior.
  - Prova: `tests/integration/envio.test.ts` › "revalida tudo, sem confiar na conferência anterior (C30)"; "a mudança feita depois da conferência já vale"; "só o projetista da equipe da disciplina; os demais papéis recebem NEGADO, e quem é de fora, NAO_ENCONTRADO".
- [x] **C31** `[integration]`: `confirmarEnvio` recusa objeto ausente ou com tamanho ou hash diferente do declarado, sem criar revisão.
  - Prova: `tests/integration/envio.test.ts` › "recusa objeto ausente, sem criar revisão; se ele chegar depois, confirma (C31)"; "recusa objeto com %s diferente do declarado, sem criar revisão (C31)".
- [x] **C32** `[integration]`: repetir `confirmarEnvio` devolve o mesmo resultado, sem outro arquivo nem evento, também se a primeira tentativa parou depois da cópia.
  - Prova: `tests/integration/envio.test.ts` › "repetir devolve o mesmo resultado, sem outro arquivo nem evento (C32)"; "se a gravação falha, nada fica no banco, nem o evento, e repetir conclui (C29, C32)".
- [x] **C33** `[integration]`: entre iniciar e confirmar, mudar a equipe, remover o membro, desmarcar a fase ou alterar o padrão de modo incompatível faz a confirmação ser recusada, com o motivo.
  - Prova: `tests/integration/envio.test.ts` › "o que muda entre iniciar e confirmar (C33) › %s: recusa com o motivo, e a cópia é descartada".
- [x] **C34** `[integration]`: arquivo idêntico ao do mesmo formato na versão atual é `CONFLITO`.
  - Prova: `tests/integration/envio.test.ts` › "arquivo idêntico ao do mesmo formato na versão atual é CONFLITO, também se herdado (C34)".
- [x] **C35** `[integration]`: depois de confirmado, regravar pela URL de envio não altera o arquivo definitivo.
  - Prova: `tests/integration/envio.test.ts` › "depois de confirmado, regravar pela URL de envio não altera o arquivo definitivo (C35)" · `tests/integration/apoio/bateria-de-storage.ts` › "regravar ou apagar o pendente não altera a cópia (C35)". Obs.: a bateria é executada por `tests/integration/storage-gateway.test.ts`.
- [x] **C36** `[integration]`: envio acima do espaço total é recusado antes de gerar a URL. Reserva vencida deixa de contar.
  - Prova: `tests/integration/envio.test.ts` › "soma arquivos e reservas válidas de todos os projetos, e recusa o que passar, sem gerar URL"; "reserva vencida ou recusada deixa de contar; a confirmada conta uma vez só".
- [x] **C37** `[integration]`: documento novo entra na subpasta aberta, se for do mesmo par; senão, fica solto. Nova revisão permanece onde o documento está.
  - Prova: `tests/integration/envio.test.ts` › "documento novo entra nela, e uma revisão nova não o tira de onde está"; "de outra disciplina, de outra fase ou inexistente: o documento fica solto". Obs.: subpasta gravada pelo repositório.
- [x] **C38** `[concorrencia]`: PDF e DWG da mesma folha nova, confirmados juntos, formam um documento, uma `R00` e uma versão, com dois arquivos.
  - Prova: `tests/concorrencia/envio.test.ts` › "PDF e DWG da mesma folha nova: um documento, uma R00, na mesma versão, com dois arquivos (C38)".
- [x] **C39** `[concorrencia]`: dois PDFs da mesma `R01`, confirmados juntos, viram versões distintas, sem perda.
  - Prova: `tests/concorrencia/envio.test.ts` › "dois PDFs da mesma revisão: v1 e v2, sem violar a unicidade (C39)".
- [x] **C40** `[concorrencia]`: dois envios que disputam o último espaço: só um é aceito.
  - Prova: `tests/concorrencia/envio.test.ts` › "dois envios que não cabem juntos (C40) › %s: só um é aceito, e a soma não passa do teto".
- [x] **C41** `[concorrencia]`: mudança de padrão e confirmação simultâneas terminam em ordem, sem *deadlock* nem documento fora do padrão.
  - Prova: `tests/concorrencia/envio.test.ts` › "salvo antes: a confirmação espera e recusa com o motivo"; "salvo depois: a confirmação conclui com o padrão que estava em vigor"; "muitos envios, retomadas e mudanças de padrão juntos terminam sem deadlock".
- [x] **C42** `[integration]`: a bateria de contrato de `IStorageGateway` passa no adapter local: assinatura inválida, vencida ou de outra chave é recusada, e `promoteObject` pode ser repetido.
  - Prova: `tests/integration/apoio/bateria-de-storage.ts` › "recusa assinatura inválida, de outra chave ou de outro método"; "recusa URL vencida, de escrita e de leitura"; "copia para o destino, com o tipo e o nome de download, e pode ser repetido". Obs.: a bateria é executada por `tests/integration/storage-gateway.test.ts`.
- [x] **C43** `[integration]`: formatos são alterados só pela coordenação, com evento, e valem para novos envios. O uso do espaço avisa a partir de 80%, e o administrador geral vê o mesmo total, sem os formatos.
  - Prova: `tests/integration/formatos-e-espaco.test.ts` › "a coordenação altera, com evento só quando muda"; "quem não coordena recebe NEGADO, e quem é de fora, NAO_ENCONTRADO; nada é gravado"; "vale para os novos envios, e o que já foi enviado continua"; "avisa a partir de 80%, e não antes"; "o administrador geral vê o mesmo total e o mesmo alerta, sem os formatos; os demais papéis, nada".
- [x] **C44** `[integration]`: a nova revisão segue o padrão atual, e as anteriores mantêm código, descrição e versão do padrão com que foram enviadas.
  - Prova: `tests/integration/envio.test.ts` › "a nova revisão segue o padrão atual, e a anterior fica como foi enviada (C44)".

## 4. Consulta
- [x] **C45** `[integration]`: a lista traz uma linha por documento, com a revisão exibida segundo a spec; "R02 em WIP" só para quem vê esse WIP.
  - Prova: `tests/integration/consulta-de-documentos.test.ts` › "traz a revisão exibida e tudo o que a tela mostra; R02 em WIP só para quem vê esse WIP (C45)"; "só com WIP, a linha aparece sem vigência para quem o vê; sem equipe, a coluna fica nula" · `tests/integration/documento-repository.test.ts` › "uma linha por documento, com a revisão exibida; o WIP mais novo só para quem o vê (C45)".
- [x] **C46** `[integration]`: em uma pasta de estado, a linha traz a revisão daquele estado e os outros estados visíveis.
  - Prova: `tests/integration/consulta-de-documentos.test.ts` › "em uma pasta de estado, traz a revisão daquele estado e os outros estados visíveis (C46)" · `tests/integration/documento-repository.test.ts` › "em uma pasta de estado, a revisão daquele estado e os outros estados visíveis (C46)".
- [x] **C47** `[integration]`: código e título exibidos são os da revisão visível; os de um WIP oculto não aparecem nem são encontrados pela busca. `%` e `_` são tratados como texto.
  - Prova: `tests/integration/documento-repository.test.ts` › "código e título são os da revisão visível, e os de um WIP oculto não são achados (C47)"; "na busca, %, _ e \ são texto (C47)" · `tests/integration/consulta-de-documentos.test.ts` › "código e título de um WIP oculto não aparecem nem são encontrados; % e _ são texto (C47)".
- [x] **C48** `[integration]`: `emitirDownload` registra quem, qual arquivo e quando antes de devolver a URL. Se o registro falhar, não há URL.
  - Prova: `tests/integration/entrega-de-arquivos.test.ts` › "registra quem, qual arquivo e quando antes de criar a URL, que vale por cinco minutos (C48)"; "se o registro falhar, não há URL (C48)".
- [x] **C49** `[integration]`: abrir a prancha grava `PRANCHA_ABERTA`, uma vez por pessoa, arquivo e dia, nunca `ARQUIVO_BAIXADO`.
  - Prova: `tests/integration/entrega-de-arquivos.test.ts` › "entrega o mesmo arquivo e grava só PRANCHA_ABERTA, uma vez por pessoa, arquivo e dia"; "o dia vira à meia-noite de Brasília, e não na do servidor" · `tests/concorrencia/entrega.test.ts` › "a mesma prancha aberta em duas abas ao mesmo tempo: as duas recebem a URL, com um só registro (C49)".
- [x] **C50** `[integration]`: o arquivo baixado se chama `CODIGO-RXX.ext`.
  - Prova: `tests/integration/entrega-de-arquivos.test.ts` › "o arquivo chega inteiro, com o nome CODIGO-RXX.ext (C50)".
- [x] **C51** `[integration]`: a página traz as outras fases da mesma prancha só com as revisões visíveis. Fase com documento oculto é igual a fase sem documento.
  - Prova: `tests/integration/consulta-de-documentos.test.ts` › "as cinco fases vêm em ordem, com o previsto, o que a obra recebe e só as revisões visíveis (C51)" · `tests/integration/varredura-de-documentos.test.ts` › "uma fase com documento oculto é igual a uma sem documento"; "cada papel, em cada consulta (C53 a C57) › %s: abrir, versões internas e outras fases".

## 5. Segurança e Casos Negativos
- [x] **C52** `[integration]`: as actions novas estão na varredura da F00: sem sessão, `NAO_AUTENTICADO`; sobre projeto alheio, `NAO_ENCONTRADO`.
  - Prova: `tests/integration/actions.test.ts` › "cada uma está em exatamente uma das listas deste arquivo"; "sem sessão, ou com uma sessão inválida, as que não são públicas devolvem NAO_AUTENTICADO"; "sobre projeto alheio, as de projeto respondem o mesmo que sobre um inexistente".
- [x] **C53** `[integration]`: documento, revisão, arquivo ou pasta fora do alcance responde `NAO_ENCONTRADO`, com a mesma mensagem de um inexistente, em abrir, histórico, baixar e mover.
  - Prova: `tests/integration/varredura-de-documentos.test.ts` › "cada papel, em cada consulta (C53 a C57) › %s: abrir, versões internas e outras fases"; "cada papel, em cada consulta (C53 a C57) › %s: histórico só com o que vê, e acessos só para a coordenação"; "cada papel, em cada consulta (C53 a C57) › %s: baixa e abre só os arquivos que vê; os demais não existem e nada é registrado"; "mover e organizar, por papel (C53) › %s: o documento oculto é inexistente; o que vê e não organiza é negado; nada é gravado"; "mover e organizar, por papel (C53) › %s: subpasta oculta ou vazia é inexistente, e a que vê é negada; nada é gravado"; "mover e organizar, por papel (C53) › %s: criar em um lugar que não vê é inexistente, e onde vê sem organizar é negado"; "id inexistente, malformado ou de outro projeto responde o mesmo que o oculto, até para a coordenação" · `tests/integration/subpastas-e-movimentacao.test.ts` › "o destino que a pessoa não vê é inexistente, e o que ela vê em outra disciplina é recusado com o motivo".
- [x] **C54** `[integration]`: a obra não obtém revisão publicada de fase que não recebe; o leitor não obtém nada além de `PUBLICADO`. Vale para lista, árvore, busca, página, histórico e download.
  - Prova: `tests/integration/varredura-de-documentos.test.ts` › "cada papel, em cada consulta (C53 a C57) › %s: lista e árvore só trazem o que vê, em todas as pastas de estado"; "cada papel, em cada consulta (C53 a C57) › %s: a busca só encontra pela revisão exibida"; "cada papel, em cada consulta (C53 a C57) › %s: abrir, versões internas e outras fases"; "cada papel, em cada consulta (C53 a C57) › %s: histórico só com o que vê, e acessos só para a coordenação"; "cada papel, em cada consulta (C53 a C57) › %s: baixa e abre só os arquivos que vê; os demais não existem e nada é registrado" · `tests/integration/pagina-do-documento-negativos.test.ts` › "a obra não encontra a publicada de uma fase que não recebe, nem a vê ao lado da que recebe".
- [x] **C55** `[integration]`: o administrador geral não membro recebe `NAO_ENCONTRADO` em todas as telas e actions de documentos.
  - Prova: `tests/integration/varredura-de-documentos.test.ts` › "%s: tudo é igual a um projeto que não existe, e nada é gravado" · `tests/integration/actions.test.ts` › "cada papel recebe só a URL do que vê; o WIP oculto e o projeto de fora são inexistentes"; "quem vê e não organiza recebe NEGADO; quem não vê, nem o administrador geral, encontra algo; nada muda"; "quem não coordena recebe o mesmo NEGADO, exista ou não o alvo; o administrador geral não encontra nada" · `tests/integration/pagina-do-documento-negativos.test.ts` › "o administrador geral que não é membro não encontra o documento publicado (C55)"; "nem encontra Documentos ou Enviar, também com uma subpasta e um painel no endereço (C55)".
- [x] **C56** `[integration]`: `COORDENADOR`, `OBRA` e `LEITOR` recebem `NEGADO` ao enviar, e projetista de outra equipe não envia. Confirmar envio de outra pessoa é `NAO_ENCONTRADO`.
  - Prova: `tests/integration/envio.test.ts` › "só o projetista da equipe da disciplina; os demais papéis recebem NEGADO, e quem é de fora, NAO_ENCONTRADO"; "confirmar o envio de outra pessoa é NAO_ENCONTRADO, igual a um que não existe" · `tests/integration/actions.test.ts` › "fora do projetista da equipe, conferir e iniciar são NEGADO, e o envio alheio não existe".
- [x] **C57** `[integration]`: o histórico não mostra a outras equipes envios em `WIP` nem versões internas; downloads e aberturas só aparecem para a coordenação.
  - Prova: `tests/integration/varredura-de-documentos.test.ts` › "cada papel, em cada consulta (C53 a C57) › %s: histórico só com o que vê, e acessos só para a coordenação"; "a coordenação vê os acessos gravados; para os demais, nenhuma resposta muda por causa deles" · `tests/integration/pagina-do-documento-negativos.test.ts` › "o projetista de outra equipe não recebe o WIP, as versões internas nem quem baixou".

## 6. Subpastas e Acesso
- [x] **C58** `[integration]`: criar, renomear, mover e excluir subpasta grava um evento cada. Excluir encerra as liberações dela.
  - Prova: `tests/integration/subpastas-e-movimentacao.test.ts` › "cada mudança em uma subpasta grava um evento (C58) › criar, na fase e dentro de outra, e responder só o `id`"; "cada mudança em uma subpasta grava um evento (C58) › renomear"; "cada mudança em uma subpasta grava um evento (C58) › mover"; "cada mudança em uma subpasta grava um evento (C58) › excluir encerra as liberações dela, vencidas inclusive, e nenhuma outra, em um só evento".
- [x] **C59** `[integration]`: mover documento ou subpasta leva todas as revisões, não muda código, RXX nem estado, e devolve exatamente quem ganha e quem perde acesso.
  - Prova: `tests/integration/subpastas-e-movimentacao.test.ts` › "leva o documento com todas as revisões: só o lugar muda, com um evento"; "leva a subpasta com o que está dentro: documentos e revisões ficam como estavam"; "documento: diz exatamente quem ganhou e quem perdeu, ida e volta, só com nome, equipe e estados"; "subpasta: conta todos os documentos levados, inclusive os das de dentro, e a liberação que vai junto"; "dentro do alcance da mesma liberação, ou sem documentos, ninguém ganha nem perde"; "quem saiu do projeto não aparece, mesmo com a liberação em aberto".
- [x] **C60** `[integration]`: liberar e remover acesso valem na consulta seguinte e geram eventos. Liberação de membro removido não volta com ele. Não dá direito a enviar nem a organizar.
  - Prova: `tests/integration/acesso-a-pasta.test.ts` › "cada um grava a mudança e um evento, e remover não apaga"; "valem na consulta seguinte, por todos os caminhos, para uma equipe e para uma pessoa"; "removido e convidado de novo, não recupera a liberação, e ela não reaparece para a coordenação"; "não dá direito a enviar, organizar, mover, liberar nem ver versões internas" · `tests/integration/actions.test.ts` › "a liberação dá a URL do WIP, e enviar, organizar, mover e liberar continuam NEGADO".

## 7. Fluxos de Usuário / UI

### Enviar e configurar
- [x] **C61** `[e2e]`: o projetista solta arquivos válidos e inválidos, corrige disciplina e fase na tabela e envia. Os prontos seguem sem esperar os demais e aparecem em Documentos, também após recarregar.
  - Prova: `tests/e2e/envio.spec.ts` › "solta válidos e inválidos, corrige na tabela, e os prontos seguem sem esperar os demais (C61)"; "um lote grande passa de três em três, e uma correção no meio dele não espera o fim (C61)".
- [x] **C62** `[e2e]`: um envio que cai mostra o erro na linha e conclui com "Tentar de novo", sem afetar as outras linhas. Sair da tela com envios em andamento pede confirmação.
  - Prova: `tests/e2e/envio.spec.ts` › "um envio que cai mostra o erro na linha e conclui ao tentar de novo, sem afetar os outros (C62)"; "sair com envios em andamento pede confirmação, ao fechar, seguir um link, voltar ou encerrar a sessão (C62)".
- [x] **C63** `[e2e]`: sem descrição no nome, dá para digitar o título na tela Enviar, e ele aparece na lista.
  - Prova: `tests/e2e/envio.spec.ts` › "sem descrição no nome, o título é digitado; com ela, vem do nome (C63)".
- [x] **C78** `[unit]`: no estado do lote, cada linha está em uma só etapa, e uma transição que não cabe na etapa atual não a altera. Resposta de uma correção ou tentativa anterior é ignorada. Mudar uma linha não muda as outras, e o resumo do topo sempre confere com as linhas.
  - Prova: `src/app/(sessao)/p/[projetoId]/enviar/lote.test.ts` › "cada linha está em uma só etapa (C78) › %s: o caminho até ela é o esperado, e o resumo a conta uma vez"; "transição que não cabe na etapa atual não altera nada (C78) › %s em %s muda o lote: %s"; "a conferência anterior à última correção é ignorada, e outra é pedida"; "o que chega de uma tentativa anterior não mexe na atual"; "sequências aleatórias mantêm os invariantes (C78) › semente %i" · `tests/e2e/envio.spec.ts` › "solta válidos e inválidos, corrige na tabela, e os prontos seguem sem esperar os demais (C61)"; "um envio que cai mostra o erro na linha e conclui ao tentar de novo, sem afetar os outros (C62)".
- [x] **C64** `[e2e]`: com documentos, Disciplinas, Nomenclatura e Pastas mostram o que está travado e por quê. Trocar a equipe da disciplina avisa antes que o WIP muda de mãos.
  - Prova: `tests/e2e/travas.spec.ts` › "com documentos, a disciplina mostra por que o código e a exclusão estão travados (C64)"; "com documentos, a nomenclatura trava só o que identifica as pranchas, e o resto salva (C64)"; "com documentos, a fase não pode ser desmarcada em Pastas, e as outras seguem livres (C64)"; "trocar a equipe da disciplina avisa, em Disciplinas e em Equipes, que o WIP muda de mãos (C64)".

### Consultar
- [x] **C65** `[e2e]`: navegar pelas pastas, buscar, ordenar e mudar de página atualiza o endereço; recarregar reproduz a tela.
  - Prova: `tests/e2e/documentos.spec.ts` › "pasta, busca e ordem ficam no endereço; recarregar, voltar e avançar reproduzem a tela (C65)"; "com mais de uma página, o endereço guarda qual é, e mudar a ordem ou a busca volta à primeira (C65)".
- [x] **C66** `[e2e]`: um clique abre o inspetor, e "Abrir" leva à página, com a prancha desenhada, zoom, revisões e histórico. IFC mostra os dados do arquivo e o botão de baixar.
  - Prova: `tests/e2e/documentos.spec.ts` › "um clique na linha abre o inspetor, que fica no endereço e devolve o foco ao fechar (C66)" · `tests/e2e/pagina-do-documento.spec.ts` › "Abrir leva à página, com a prancha desenhada, zoom, revisões e histórico (C66)"; "IFC mostra os dados do arquivo e o botão de baixar, sem registrar abertura (C66)".
- [x] **C67** `[e2e]`: PDF corrompido mostra o erro e o botão de baixar, sem derrubar a página.
  - Prova: `tests/e2e/pagina-do-documento.spec.ts` › "PDF corrompido mostra o erro e o botão de baixar, sem derrubar a página (C67)".
- [x] **C79** `[e2e]`: Documentos, Enviar e a página de um documento sem PDF não baixam o PDF.js; a página de um documento com PDF baixa.
  - Prova: `tests/e2e/pagina-do-documento.spec.ts` › "só a página de um documento com PDF baixa o PDF.js (C79)".
- [x] **C68** `[e2e]`: obra e leitor veem só o publicado que lhes cabe, sem nível de estado, botão Enviar nem menção ao que está oculto. Endereço de documento oculto mostra "Não encontrado".
  - Prova: `tests/e2e/documentos.spec.ts` › "obra e leitor veem só o que lhes cabe, sem sinal do que está oculto, nem nos dados da página (C68)" · `tests/e2e/pagina-do-documento.spec.ts` › "obra e leitor não recebem sinal do que está oculto, na página, nas fases e nos endereços (C68)".
- [x] **C69** `[e2e]`: em 360 px, a obra encontra, abre e baixa uma prancha.
  - Prova: `tests/e2e/pagina-do-documento.spec.ts` › "em 360 px, a obra encontra, abre e baixa uma prancha, com folga de toque (C69)" · `tests/e2e/documentos.spec.ts` › "em 360 px, a obra encontra a prancha pela busca ou pelas pastas e a baixa, com folga de toque (C69)".
- [x] **C70** `[e2e]`: Fases e estados mostra, para a mesma prancha, as revisões visíveis em cada fase e o que "Publicado" quer dizer. Título com caractere que inverte a direção não disfarça o nome.
  - Prova: `tests/e2e/pagina-do-documento.spec.ts` › "Fases e estados mostra as revisões visíveis de cada fase e o que Publicado quer dizer (C70)"; "título com caractere que inverte a direção não se disfarça na página nem nas fases (C70)" · `tests/e2e/documentos.spec.ts` › "título e nome original com caractere que inverte a direção não se disfarçam (C70)".

### Pastas e acesso
- [x] **C71** `[e2e]`: o projetista cria uma subpasta, envia com ela aberta e move um documento. Quem não organiza não vê essas ações nem subpastas vazias.
  - Prova: `tests/e2e/subpastas-e-acesso.spec.ts` › "só com o teclado, o projetista cria uma subpasta, envia com ela aberta e move o documento (C71)"; "só com o teclado, a subpasta é renomeada, movida e excluída; a ocupada diz por que não pode ser excluída (C71)" · `tests/integration/tela-de-documentos.test.ts` › "quem não organiza não recebe as ações de subpasta, nem sinal da vazia, também ao pedi-las na URL (C71)".
- [x] **C72** `[e2e]`: a coordenação libera o WIP de uma pasta a outra equipe, que passa a vê-lo; ao remover, deixa de vê-lo.
  - Prova: `tests/e2e/subpastas-e-acesso.spec.ts` › "só com o teclado, a coordenação libera o WIP a outra equipe e o tira; quem move sabe quem passou a ver (C72, C73)".
- [x] **C73** `[e2e]`: ao mover para uma pasta com acesso liberado, a tela diz quem passou a ver. Tudo é operável por teclado, com foco visível.
  - Prova: `tests/e2e/subpastas-e-acesso.spec.ts` › "só com o teclado, a coordenação libera o WIP a outra equipe e o tira; quem move sabe quem passou a ver (C72, C73)"; "a liberada em um nível acima diz de onde vem, e o aviso de quem mudou espera ser dispensado (C72, C73)"; "quem fecha o painel antes da resposta também fica sabendo quem passou a ver (C73)" · `tests/e2e/celular.spec.ts` › "o painel Acesso à pasta prende o foco e o devolve ao fechar, só com o teclado (C73)".

## 8. Nuvem e Critérios Não-Funcionais
- [ ] **C74** `[manual]`: a bateria do C42 passa no R2, com bucket privado, CORS só para as origens do sistema e `pendentes/` com expiração.
- [ ] **C75** `[manual]`: na Vercel, um arquivo de 500 MB é enviado e confirmado sem passar pelo servidor nem exceder o tempo da função.
- [ ] **C76** `[manual]`: uma prancha A0 real abre e permite zoom nítido no computador. Android e iPhone foram adiados em 2026-12-29.
- [x] **C80** `[static]`: o ESLint recusa `pdfjs-dist` fora de `leitor-de-pdf.ts` e `hash-wasm` fora de `worker-de-hash.ts`, em todas as camadas, também por `import()` e em importação de tipo. Os dois módulos continuam sujeitos às outras restrições da sua camada.
  - Prova: `tests/estatico/fronteiras.test.ts` › "bibliotecas isoladas (C80 da F02) › fora do seu módulo, recusa %s"; "bibliotecas isoladas (C80 da F02) › o módulo segue as outras restrições da camada: recusa %s".
- [x] **C77** `[static]`: `typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e` e `build` terminam sem erros. Nenhum teste de F00 ou F01 é enfraquecido, e chaves do R2 não chegam ao navegador.
  - Prova: os seis comandos terminaram sem erros no [CI do `8dd4127`](https://github.com/Arthur1510/CDE_Teste/actions/runs/52865243812) · `tests/e2e/seguranca.spec.ts` › "nenhuma chave do R2 chega ao navegador, no código, nas telas ou nas respostas das actions (C77)" · `tests/integration/storage-r2.test.ts` › "a URL de download não traz o segredo, e só vale pelo tempo pedido". Obs.: que nenhum teste de F00 ou F01 foi enfraquecido vem da leitura do diff desde `e98f990`, pelo avaliador.

## Sem prova (2026-12-30)
- **C74:** manual, sem registro. A bateria existe em `tests/integration/storage-r2.test.ts`, mas é pulada sem as variáveis `TEST_R2_*`.
- **C75:** manual, sem registro do envio de 500 MB.
- **C76:** a seção 8 da spec registra a prova com o PDF.js avulso, antes de existir a página do documento. Falta repeti-la no sistema.

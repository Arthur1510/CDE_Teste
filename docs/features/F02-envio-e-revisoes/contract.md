# Contrato de Aceitação — F02: Envio em lote e revisões

- **Status:** aprovado em 2026-12-29

> Todo critério precisa de cobertura correspondente e é verificado pelo Avaliador, em contexto isolado, antes do merge.
> Tipos: `static`, `unit`, `integration` (PGlite e servidor de arquivos local), `concorrencia` (PostgreSQL no CI), `e2e` (modo local) e `manual` (nuvem). Códigos de erro: os da F00.

## 1. Domínio / Core

### Documento e conferência
- [ ] **C01** `[unit]`: o RXX esperado é `R00` sem documento, o mesmo com revisão em `WIP` e o maior + 1 sem `WIP`. Mudar de fase recomeça em `R00`.
- [ ] **C02** `[unit]`: formato ausente entra na versão atual; formato já presente abre a próxima, que herda os demais.
- [ ] **C03** `[unit]`: empresa, centro de custo, descrição, ordem e separador diferentes não mudam o documento reconhecido.
- [ ] **C04** `[unit]`: o título é a descrição do nome; sem ela, a digitada; sem nenhuma, o da revisão anterior; sem ele, tipo e folha, ou só a folha se o padrão não tiver tipo.
- [ ] **C05** `[unit]`: `montarNome` seguido da leitura devolve os mesmos campos, em qualquer padrão válido.
- [ ] **C06** `[unit]`: a conferência devolve **todos** os problemas da linha, cada um no seu campo: campo inválido, disciplina de outra equipe, fase não prevista, RXX inesperado, formato, tamanho zero ou acima do limite.
- [ ] **C07** `[unit]`: mesmo código, RXX e formato em duas linhas marca as duas. PDF e DWG da mesma folha são válidos. Lote vazio ou com mais de 200 arquivos é `INVALIDO`.
- [ ] **C08** `[unit]`: disciplina de outra equipe nunca informa o RXX esperado nem se o documento existe.
- [ ] **C09** `[unit]`: a extensão é lida sem diferenciar maiúsculas; formato fora do catálogo é recusado, e o projeto aceita ao menos um.

### Visibilidade
- [ ] **C10** `[unit]`: matriz de papéis × estados × fases × equipe própria ou alheia, conforme a tabela da spec. Marca de administrador geral não altera nenhum resultado.
- [ ] **C11** `[unit]`: liberação soma só os estados indicados, na pasta e nas subpastas. Vencida, encerrada, de outra equipe ou de outra pessoa não soma nada.
- [ ] **C12** `[unit]`: a vigente é a de maior RXX entre as compartilhadas e publicadas visíveis; `WIP` nunca é vigente. Para `R00` publicada e `R01` compartilhada, a obra vê a `R00`, e o projetista, a `R01`.
- [ ] **C13** `[integration]`: `podeVer` e o filtro SQL dão o mesmo resultado sobre a mesma massa, com todos os papéis, estados, fases e liberações.
- [ ] **C14** `[unit]`: trocar a equipe da disciplina passa o WIP à nova equipe e o tira da antiga. Sem equipe, só a coordenação e as liberações o alcançam.
- [ ] **C15** `[unit]`: versões internas só são devolvidas à equipe da disciplina e à coordenação, não a quem vê o WIP por liberação.

### Travas e políticas
- [ ] **C16** `[unit]`: com documentos, incluir ou tirar tipo ou campo extra, mudar a folha, tirar código em uso ou reaproveitar o código de outra fase é `CONFLITO` com o motivo. As demais mudanças são aceitas. Sem documentos, tudo continua como na F01.
- [ ] **C17** `[unit]`: código e exclusão de disciplina com documentos, e fase com documentos, são impedidos com o motivo.
- [ ] **C18** `[unit]`: só o projetista da equipe da disciplina envia; só ela e a coordenação organizam subpastas; só a coordenação libera acesso. Coordenador não envia.
- [ ] **C19** `[unit]`: subpasta aceita até 5 níveis, recusa nome repetido entre irmãs e entrar em si mesma, e só é excluída sem documentos e sem subpastas.

## 2. Banco
- [ ] **C20** `[integration]`: `UPDATE`, `DELETE` e `TRUNCATE` em `arquivo` são recusados pelo banco.
- [ ] **C21** `[integration]`: o banco recusa segunda revisão do mesmo documento em `WIP`, `COMPARTILHADO` ou `PUBLICADO`, RXX repetido e segundo documento com a mesma chave e fase.
- [ ] **C22** `[integration]`: o banco recusa documento em fase não prevista, subpasta de outra disciplina, fase ou projeto, e a retirada de fase ou disciplina com documentos.
- [ ] **C23** `[integration]`: liberação com equipe e membro juntos, sem nenhum dos dois, sem estado ou com `PUBLICADO` é recusada pelo banco.
- [ ] **C24** `[integration]`: as tabelas novas têm RLS ligada, sem políticas.
- [ ] **C25** `[integration]`: a migração, aplicada sobre um banco da F01 com projetos, dá a eles os formatos iniciais, sem alterar o resto.
- [ ] **C26** `[integration]`: salvar a estrutura de pastas sem desmarcar fases não apaga subpastas nem liberações.
- [ ] **C27** `[integration]`: total, páginas, busca e contagens da árvore consideram só o que a pessoa vê, e a soma confere com a lista.

## 3. Envio
- [ ] **C28** `[integration]`: `conferirLote` não grava nada e aceita campos corrigidos, conferidos de novo no servidor.
- [ ] **C29** `[integration]`: envio completo cria documento, `R00` em `WIP`, versão 1 e arquivo, com um evento, na mesma transação. Se a gravação falhar, nada fica, nem o evento.
- [ ] **C30** `[integration]`: `iniciarEnvio` revalida tudo sem confiar na conferência anterior.
- [ ] **C31** `[integration]`: `confirmarEnvio` recusa objeto ausente ou com tamanho ou hash diferente do declarado, sem criar revisão.
- [ ] **C32** `[integration]`: repetir `confirmarEnvio` devolve o mesmo resultado, sem outro arquivo nem evento, também se a primeira tentativa parou depois da cópia.
- [ ] **C33** `[integration]`: entre iniciar e confirmar, mudar a equipe, remover o membro, desmarcar a fase ou alterar o padrão de modo incompatível faz a confirmação ser recusada, com o motivo.
- [ ] **C34** `[integration]`: arquivo idêntico ao do mesmo formato na versão atual é `CONFLITO`.
- [ ] **C35** `[integration]`: depois de confirmado, regravar pela URL de envio não altera o arquivo definitivo.
- [ ] **C36** `[integration]`: envio acima do espaço total é recusado antes de gerar a URL. Reserva vencida deixa de contar.
- [ ] **C37** `[integration]`: documento novo entra na subpasta aberta, se for do mesmo par; senão, fica solto. Nova revisão permanece onde o documento está.
- [ ] **C38** `[concorrencia]`: PDF e DWG da mesma folha nova, confirmados juntos, formam um documento, uma `R00` e uma versão, com dois arquivos.
- [ ] **C39** `[concorrencia]`: dois PDFs da mesma `R01`, confirmados juntos, viram versões distintas, sem perda.
- [ ] **C40** `[concorrencia]`: dois envios que disputam o último espaço: só um é aceito.
- [ ] **C41** `[concorrencia]`: mudança de padrão e confirmação simultâneas terminam em ordem, sem *deadlock* nem documento fora do padrão.
- [ ] **C42** `[integration]`: a bateria de contrato de `IStorageGateway` passa no adapter local: assinatura inválida, vencida ou de outra chave é recusada, e `promoteObject` pode ser repetido.
- [ ] **C43** `[integration]`: formatos são alterados só pela coordenação, com evento, e valem para novos envios. O uso do espaço avisa a partir de 80%, e o administrador geral vê o mesmo total, sem os formatos.
- [ ] **C44** `[integration]`: a nova revisão segue o padrão atual, e as anteriores mantêm código, descrição e versão do padrão com que foram enviadas.

## 4. Consulta
- [ ] **C45** `[integration]`: a lista traz uma linha por documento, com a revisão exibida segundo a spec; "R02 em WIP" só para quem vê esse WIP.
- [ ] **C46** `[integration]`: em uma pasta de estado, a linha traz a revisão daquele estado e os outros estados visíveis.
- [ ] **C47** `[integration]`: código e título exibidos são os da revisão visível; os de um WIP oculto não aparecem nem são encontrados pela busca. `%` e `_` são tratados como texto.
- [ ] **C48** `[integration]`: `emitirDownload` registra quem, qual arquivo e quando antes de devolver a URL. Se o registro falhar, não há URL.
- [ ] **C49** `[integration]`: abrir a prancha grava `PRANCHA_ABERTA`, uma vez por pessoa, arquivo e dia, nunca `ARQUIVO_BAIXADO`.
- [ ] **C50** `[integration]`: o arquivo baixado se chama `CODIGO-RXX.ext`.
- [ ] **C51** `[integration]`: a página traz as outras fases da mesma prancha só com as revisões visíveis. Fase com documento oculto é igual a fase sem documento.

## 5. Segurança e Casos Negativos
- [ ] **C52** `[integration]`: as actions novas estão na varredura da F00: sem sessão, `NAO_AUTENTICADO`; sobre projeto alheio, `NAO_ENCONTRADO`.
- [ ] **C53** `[integration]`: documento, revisão, arquivo ou pasta fora do alcance responde `NAO_ENCONTRADO`, com a mesma mensagem de um inexistente, em abrir, histórico, baixar e mover.
- [ ] **C54** `[integration]`: a obra não obtém revisão publicada de fase que não recebe; o leitor não obtém nada além de `PUBLICADO`. Vale para lista, árvore, busca, página, histórico e download.
- [ ] **C55** `[integration]`: o administrador geral não membro recebe `NAO_ENCONTRADO` em todas as telas e actions de documentos.
- [ ] **C56** `[integration]`: `COORDENADOR`, `OBRA` e `LEITOR` recebem `NEGADO` ao enviar, e projetista de outra equipe não envia. Confirmar envio de outra pessoa é `NAO_ENCONTRADO`.
- [ ] **C57** `[integration]`: o histórico não mostra a outras equipes envios em `WIP` nem versões internas; downloads e aberturas só aparecem para a coordenação.

## 6. Subpastas e Acesso
- [ ] **C58** `[integration]`: criar, renomear, mover e excluir subpasta grava um evento cada. Excluir encerra as liberações dela.
- [ ] **C59** `[integration]`: mover documento ou subpasta leva todas as revisões, não muda código, RXX nem estado, e devolve exatamente quem ganha e quem perde acesso.
- [ ] **C60** `[integration]`: liberar e remover acesso valem na consulta seguinte e geram eventos. Liberação de membro removido não volta com ele. Não dá direito a enviar nem a organizar.

## 7. Fluxos de Usuário / UI

### Enviar e configurar
- [ ] **C61** `[e2e]`: o projetista solta arquivos válidos e inválidos, corrige disciplina e fase na tabela e envia. Os prontos seguem sem esperar os demais e aparecem em Documentos, também após recarregar.
- [ ] **C62** `[e2e]`: um envio que cai mostra o erro na linha e conclui com "Tentar de novo", sem afetar as outras linhas. Sair da tela com envios em andamento pede confirmação.
- [ ] **C63** `[e2e]`: sem descrição no nome, dá para digitar o título na tela Enviar, e ele aparece na lista.
- [ ] **C78** `[unit]`: no estado do lote, cada linha está em uma só etapa, e uma transição que não cabe na etapa atual não a altera. Resposta de uma correção ou tentativa anterior é ignorada. Mudar uma linha não muda as outras, e o resumo do topo sempre confere com as linhas.
- [ ] **C64** `[e2e]`: com documentos, Disciplinas, Nomenclatura e Pastas mostram o que está travado e por quê. Trocar a equipe da disciplina avisa antes que o WIP muda de mãos.

### Consultar
- [ ] **C65** `[e2e]`: navegar pelas pastas, buscar, ordenar e mudar de página atualiza o endereço; recarregar reproduz a tela.
- [ ] **C66** `[e2e]`: um clique abre o inspetor, e "Abrir" leva à página, com a prancha desenhada, zoom, revisões e histórico. IFC mostra os dados do arquivo e o botão de baixar.
- [ ] **C67** `[e2e]`: PDF corrompido mostra o erro e o botão de baixar, sem derrubar a página.
- [ ] **C79** `[e2e]`: Documentos, Enviar e a página de um documento sem PDF não baixam o PDF.js; a página de um documento com PDF baixa.
- [ ] **C68** `[e2e]`: obra e leitor veem só o publicado que lhes cabe, sem nível de estado, botão Enviar nem menção ao que está oculto. Endereço de documento oculto mostra "Não encontrado".
- [ ] **C69** `[e2e]`: em 360 px, a obra encontra, abre e baixa uma prancha.
- [ ] **C70** `[e2e]`: Fases e estados mostra, para a mesma prancha, as revisões visíveis em cada fase e o que "Publicado" quer dizer. Título com caractere que inverte a direção não disfarça o nome.

### Pastas e acesso
- [ ] **C71** `[e2e]`: o projetista cria uma subpasta, envia com ela aberta e move um documento. Quem não organiza não vê essas ações nem subpastas vazias.
- [ ] **C72** `[e2e]`: a coordenação libera o WIP de uma pasta a outra equipe, que passa a vê-lo; ao remover, deixa de vê-lo.
- [ ] **C73** `[e2e]`: ao mover para uma pasta com acesso liberado, a tela diz quem passou a ver. Tudo é operável por teclado, com foco visível.

## 8. Nuvem e Critérios Não-Funcionais
- [ ] **C74** `[manual]`: a bateria do C42 passa no R2, com bucket privado, CORS só para as origens do sistema e `pendentes/` com expiração.
- [ ] **C75** `[manual]`: na Vercel, um arquivo de 500 MB é enviado e confirmado sem passar pelo servidor nem exceder o tempo da função.
- [ ] **C76** `[manual]`: uma prancha A0 real abre e permite zoom nítido no computador. Android e iPhone foram adiados em 2026-12-29.
- [ ] **C80** `[static]`: o ESLint recusa `pdfjs-dist` fora de `leitor-de-pdf.ts` e `hash-wasm` fora de `worker-de-hash.ts`, em todas as camadas, também por `import()` e em importação de tipo. Os dois módulos continuam sujeitos às outras restrições da sua camada.
- [ ] **C77** `[static]`: `typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e` e `build` terminam sem erros. Nenhum teste de F00 ou F01 é enfraquecido, e chaves do R2 não chegam ao navegador.

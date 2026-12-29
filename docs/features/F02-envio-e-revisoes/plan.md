# Plano de Implementação — F02: Envio em lote e revisões

> Duas entregas, um PR para cada. **Entrega A** (Estágios 1 a 4, `feat/f02-envio`): enviar, consultar e baixar. **Entrega B** (Estágio 5, `feat/f02-pastas`): subpastas e acesso. O Estágio 6 valida as duas.
> Cada item com letra (1a, 1b...) é uma sessão, que termina com `typecheck`, `lint` e os testes afetados verdes.

## Estágio 1 — Prova do PDF e domínio
- [x] **1a. Prova no computador:** abrir pranchas A0/A1 reais com PDF.js: tempo, nitidez no zoom e memória. Pôr um ponto sobre a página, em fração dela, e conferir que ele fica no lugar com zoom e em página girada (decisão 14). Resultado na seção 8 da spec.
- [x] **1a.** Ajustar PRD, arquitetura e design system, conforme a seção 8 da spec.
- [ ] **1b.** ESLint: `pdfjs-dist` e `hash-wasm` só nos seus módulos, com casos em `fronteiras.test.ts`. A exceção precisa manter as outras restrições da camada, porque no flat config um bloco substitui o outro.
- [ ] **1b.** Documento, revisão esperada, versão interna, revisão exibida, título, formatos e `montarNome`.
- [ ] **1b.** Conferência de uma linha e do lote. Escrever os testes antes do código.
- [ ] **1c.** `escopoDeVisibilidade` e `podeVer`, com a matriz de acesso completa, já com liberações.
- [ ] **1c.** Travas do padrão, da disciplina e da fase; políticas e eventos.
- [ ] **Checkpoint:** C01 a C19, menos o C13, que precisa do banco, e C80.

## Estágio 2 — Banco
- [ ] **2a.** Schema, migração, triggers e preenchimento dos formatos nos projetos existentes. Testar sobre um banco da F01 já semeado.
- [ ] **2a.** Testes diretos das constraints, antes do repositório.
- [ ] **2b.** `IDocumentoRepository` e a tradução do escopo para SQL, com listagem, busca, contagens e páginas.
- [ ] **2b.** Teste de equivalência entre `podeVer` e o SQL; `db:semear` com documentos em todos os estados.
- [ ] **Checkpoint:** C13 e C20 a C27.

## Estágio 3 — Envio
- [ ] **3a.** `IStorageGateway` e servidor de arquivos local, com uma bateria de contrato que depois rodará no R2.
- [ ] **3a.** `conferirLote`, `iniciarEnvio` e `confirmarEnvio`, com os testes de concorrência.
- [ ] **3b.** Estado do lote em um reducer puro (`enviar/lote.ts`), com testes unitários antes da tela. Cada linha está em uma só etapa: conferindo, com problema, pronta, calculando hash, enviando, confirmando, concluída ou com falha. Resposta atrasada, de uma correção ou tentativa anterior, é ignorada. O resumo do topo é calculado das linhas, não guardado; Worker e PUT ficam fora do reducer.
- [ ] **3b.** Tela Enviar: área de soltar, correção, Worker de hash, progresso e "Tentar de novo".
- [ ] **3c.** Formatos e espaço usado em Projeto; travas e avisos em Disciplinas, Equipes, Nomenclatura e Pastas.
- [ ] **Checkpoint:** C28 a C44, C61 a C64 e C78.

## Estágio 4 — Consulta
- [ ] **4a.** Listar, abrir, histórico e `emitirDownload`. Varredura de segurança por papel antes das telas.
- [ ] **4b.** Documentos: árvore por estado, lista, busca, páginas e inspetor, também no celular.
- [ ] **Antes da 4c. Prova no celular:** repetir a da 1a no Android e no iPhone, com atenção à memória. Se falhar, **parar** e rever a decisão 6 da spec.
- [ ] **4c.** Página do documento com `PranchaViewer`, revisões, histórico e outras fases; tela Fases e estados.
- [ ] **4c.** `leitor-de-pdf.ts`, único módulo que importa o PDF.js. O `PranchaViewer` o carrega sob demanda, com `import()`, e só quando a revisão tem PDF. Conferir na aba de rede, sobre o `build`: Documentos, Enviar e a página de um IFC não baixam o PDF.js.
- [ ] `/revisar-frontend` e avaliador isolado. **PR da Entrega A.**
- [ ] **Checkpoint:** C45 a C57, C65 a C70, C79 e `npm run build` limpo.

## Estágio 5 — Subpastas e acesso à pasta
- [ ] **5a.** Subpastas, mover documento e subpasta, e o cálculo de quem ganha e quem perde acesso.
- [ ] **5b.** Consultar, liberar e remover acesso.
- [ ] **5c.** Telas: subpastas na árvore e na lista, mover e `AcessoPastaPanel`.
- [ ] `/revisar-frontend` e avaliador isolado. **PR da Entrega B.**
- [ ] **Checkpoint:** C58 a C60, C71 a C73, e de novo C52 a C57, agora com as actions de pastas.

## Estágio 6 — Nuvem e validação isolada
- [ ] Você cria o bucket privado no Cloudflare R2 e preenche as chaves. Elas não passam pelo repositório nem pela conversa.
- [ ] Adapter do R2, CORS por origem e regra que apaga `pendentes/` após 2 dias.
- [ ] Rodar no R2 a bateria de contrato e o roteiro manual, com um arquivo de 500 MB.
- [ ] Testar a troca do nome pela URL e registrar o resultado na pendência 4, para a F06.
- [ ] Avaliador em contexto limpo: suíte completa, `contract.md` e `REVIEW.md`. Registrar os itens de Back-Propagation.
- [ ] **Checkpoint:** C74 a C77.

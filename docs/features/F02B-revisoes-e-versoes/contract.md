# Contrato de Aceitação — F02B: Nova versão ou nova revisão

- **Status:** aprovado em 2026-12-30

> Tipos: os mesmos da F02. `[x]` só com teste que falharia se qualquer parte do critério fosse quebrada.
> Substitui, na F02: C01 e C02. Os demais critérios dela continuam valendo.

## 1. Domínio / Core
- [ ] **C01** `[unit]`: o RXX aceito segue a tabela da spec, nas quatro situações. O maior conta as arquivadas, e cada fase começa em `R00`.
- [ ] **C02** `[unit]`: abre versão só se o formato já foi enviado na atual; formato ausente ou apenas herdado entra nela. PDF e DWG alterados formam uma só v2.
- [ ] **C03** `[unit]`: criar uma revisão arquiva a `WIP`, não toca na compartilhada nem na publicada e não herda arquivos.
- [ ] **C04** `[unit]`: duas revisões do mesmo documento no lote marcam todas as linhas dele.
- [ ] **C05** `[unit]`: com `WIP`, a conferência devolve as duas opções e o efeito de cada uma. RXX fora delas é recusado dizendo quais usar. Para disciplina de outra equipe, nada disso.
- [ ] **C06** `[unit]`: `ARQUIVADO` só é visível à coordenação e à equipe da disciplina, em todas as fases. Liberação de pasta não o alcança, e trocar a equipe o passa à nova.
- [ ] **C07** `[unit]`: retomar só vale para arquivada maior que todas as já compartilhadas. A retomada e a que estava em `WIP` trocam de estado, sem mudar número, versões nem arquivos.
- [ ] **C08** `[unit]`: só o projetista da equipe da disciplina pode retomar; coordenação, outra equipe, obra e leitor, não.

## 2. Banco e Envio
- [ ] **C09** `[integration]`: a migração mantém todos os arquivos e versões já gravados e preenche `compartilhada_em`. Um documento em "R00 v2" aceita a `R00` e a `R01`.
- [ ] **C10** `[integration]`: o banco recusa revisão `COMPARTILHADO` ou `PUBLICADO` sem `compartilhada_em`.
- [ ] **C11** `[integration]`: enviar a `R01` cria a revisão em `WIP` e arquiva a `R00`, com um evento, na mesma transação. Se a gravação falhar, nada muda.
- [ ] **C12** `[integration]`: arquivo idêntico ao da versão atual da `WIP`, próprio ou herdado, é `CONFLITO` e diz onde está. Em uma revisão nova, o formato que não mudou é aceito, em qualquer ordem de chegada.
- [ ] **C13** `[concorrencia]`: PDF e DWG da mesma `R01`, confirmados juntos, formam uma `R01` com dois arquivos, e a `R00` é arquivada uma vez.
- [ ] **C14** `[concorrencia]`: uma `R00` e uma `R01` do mesmo documento, confirmadas juntas, terminam com uma só `WIP`, a `R01`; a `R00` entra como versão antes dela ou é recusada, sem deixar arquivo gravado.
- [ ] **C15** `[concorrencia]`: retomar ao mesmo tempo que um envio ou outra retomada termina com uma só `WIP` e sem número repetido.

## 3. Retomar e Segurança
- [ ] **C16** `[integration]`: retomar grava a troca e um evento com motivo opcional, e vale na consulta seguinte. A próxima revisão usa o maior RXX + 1.
- [ ] **C17** `[integration]`: retomar sem permissão é `NEGADO` para quem vê a revisão e `NAO_ENCONTRADO` para quem não vê, igual a uma inexistente; nada é gravado. A action está na varredura da F00.
- [ ] **C18** `[integration]`: outra equipe, obra, leitor e quem tem liberação de `WIP` não recebem sinal de arquivada nem de versão em lista, árvore, contagem, busca, página, histórico, download nem no código da página.
- [ ] **C19** `[integration]`: a outra equipe que via a `R01` compartilhada recebe `NAO_ENCONTRADO` por ela depois que é substituída, e abre a atual.
- [ ] **C20** `[integration]`: `allowedActions` só traz "Retomar" nas revisões que o servidor aceitaria.
- [ ] **C29** `[integration]`: "O que mudou" é gravado com o arquivo e no evento do envio, com até 200 caracteres, e só chega à equipe da disciplina e à coordenação, também depois de a revisão ser compartilhada.

## 4. Fluxos de Usuário / UI
- [ ] **C21** `[e2e]`: com a `R00` em `WIP`, um arquivo `R00` chega marcado como nova versão, e um `R01`, como revisão nova; a tela diz o efeito de cada um, e a lista mostra o resultado depois do envio.
- [ ] **C22** `[e2e]`: trocar a opção de um arquivo troca nos outros do mesmo documento, e a escolha vale no envio.
- [ ] **C23** `[e2e]`: só com o teclado, o projetista retoma a `R00` pelo painel; a lista mostra `R00`, e a `R01` fica arquivada.
- [ ] **C24** `[e2e]`: versões e arquivadas começam recolhidas; cada revisão tem um só botão de baixar, com a escolha do formato, e o arquivo baixado é o da revisão ou versão daquela linha.
- [ ] **C25** `[e2e]`: clicar em uma versão anterior a abre na página, com o aviso de que não é a atual.
- [ ] **C26** `[e2e]`: a coordenação vê as arquivadas e as versões, sem a ação de retomar; a outra equipe não vê nenhuma delas.
- [ ] **C27** `[e2e]`: se a `R01` só tem PDF, a página indica que o DWG está na `R00` e leva até ela.
- [ ] **C30** `[e2e]`: o texto digitado em "O que mudou" vale para os outros arquivos do mesmo documento no lote e aparece na versão, no painel de revisões. Documento novo não oferece o campo.

## 5. Critérios Não-Funcionais
- [ ] **C28** `[static]`: `typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e` e `build` terminam sem erros. Os únicos testes da F02 com expectativa alterada são os dos critérios substituídos, os da visibilidade de `ARQUIVADO` e os das telas refeitas, listados no PR.

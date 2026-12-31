# Contrato de Aceitação — F00: Fundação

- **Status:** aprovado em 2026-12-27; no mesmo dia, C34, C36, C38 e C43 revistos e C56 criado, para que a senha só exista depois do link do e-mail

> Todo critério precisa de cobertura correspondente e é verificado pelo Avaliador, em contexto isolado, antes do merge.
> Tipos: `static`, `unit`, `integration` (PGlite, com as migrações reais), `concorrencia` (PostgreSQL no CI), `e2e` (modo local) e `manual` (nuvem).
> Códigos de erro das actions: `NAO_AUTENTICADO`, `NEGADO`, `NAO_ENCONTRADO`, `INVALIDO`, `CONFLITO`. "Gestor" é o coordenador do projeto ou o administrador geral.
>
> **Conferência de 2026-12-30** (commit `6b96c1e`): `[x]` só com teste que falharia se qualquer parte do critério fosse quebrada. Os demais estão em "Sem prova", no fim. C32 e C33: provados no PostgreSQL do [CI do `7c961b5`](https://github.com/Arthur1510/CDE_Teste/actions/runs/52660835871).

## 1. Base e Sensores
- [ ] **C01** `[static]`: `typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e` e `build` terminam sem erros, localmente e no CI.
- [x] **C02** `[static]`: para cada fronteira da seção 8 da arquitetura, um arquivo de exemplo que a viola faz o `lint` falhar.
  - Prova: `tests/estatico/fronteiras.test.ts` › "fronteiras do ESLint (C02) › recusa %s"; "bibliotecas isoladas (C80 da F02) › fora do seu módulo, recusa %s".
- [x] **C03** `[unit]`: a configuração recusa iniciar com `APP_RUNTIME` ausente ou desconhecido, e com `local` quando estiver na Vercel. A mensagem cita a variável, nunca o valor.
  - Prova: `src/infra/config.test.ts` › "lerConfig (C03) › recusa APP_RUNTIME %s"; "lerConfig (C03) › recusa APP_RUNTIME desconhecido sem citar o valor: %s"; "lerConfig (C03) › recusa o modo local na Vercel, identificada por %s" · `tests/integration/inicializacao.test.ts` › "início do servidor (C03) › encerra o processo %s".
- [x] **C04** `[integration]`: no modo local, dados gravados continuam após reiniciar a aplicação, e o banco abre uma única vez por processo.
  - Prova: `tests/integration/banco-local.test.ts` › "mantém os dados depois que a aplicação reinicia"; "abre uma única vez por processo, mesmo em chamadas simultâneas e com o módulo recarregado".
- [x] **C05** `[static]`: `.env*` (exceto `.env.example`) e `.local/` são ignorados pelo Git, e nenhuma variável secreta usa o prefixo `NEXT_PUBLIC_`.
  - Prova: `tests/estatico/repositorio.test.ts` › "segredos fora do repositório e do browser (C05) › o Git ignora %s"; "o Git versiona só .env.example"; "toda variável NEXT_PUBLIC_ em uso está declarada como pública".

## 2. Domínio / Core
- [x] **C06** `[unit]`: e-mails são comparados sem diferenciar maiúsculas nem espaços nas pontas; senha com menos de 10 caracteres é inválida.
  - Prova: `src/core/domain/usuario.test.ts` › "e-mail (C06) › %j é o mesmo endereço"; "senha (C06) › com menos de 10 caracteres é inválida: %j"; "senha (C06) › com 10 ou mais é válida: %j".
- [x] **C07** `[unit]`: código de projeto aceita de 2 a 6 letras maiúsculas ou números e recusa o resto.
  - Prova: `src/core/domain/projeto.test.ts` › "código do projeto (C07) › aceita %s"; "código do projeto (C07) › recusa %j".
- [x] **C08** `[unit]`: `PROJETISTA` sem equipe é inválido; `COORDENADOR`, `OBRA` e `LEITOR` com equipe também.
  - Prova: `src/core/domain/membro.test.ts` › "papel e equipe (C08) › PROJETISTA sem equipe é inválido: %j"; "papel e equipe (C08) › %s com equipe é inválido".
- [x] **C09** `[unit]`: o único coordenador não pode sair nem mudar de papel; com dois, um deles pode.
  - Prova: `src/core/domain/membro.test.ts` › "o único não pode sair nem mudar de papel"; "com dois, um deles pode; depois, o que ficou não".
- [x] **C10** `[unit]`: convite pendente vence exatamente ao atingir a validade, com `agora` informado; aceito, cancelado ou vencido não pode ser aceito.
  - Prova: `src/core/domain/convite.test.ts` › "vence exatamente ao atingir a validade"; "aceito, cancelado ou vencido não pode ser aceito, e os três respondem igual".
- [x] **C11** `[unit]`: o token tem ao menos 256 bits aleatórios, e o convite só guarda o hash.
  - Prova: `src/core/domain/convite.test.ts` › "tem ao menos 256 bits, vindos do gerador criptográfico"; "o convite guarda só o hash, em SHA-256".
- [ ] **C12** `[unit]`: matriz completa de `policies.ts` para os quatro papéis, não membro, administrador não membro e administrador membro. Ser administrador só acrescenta criar projeto e gerir nome, equipes, membros e convites.
- [x] **C13** `[unit]`: o menu completo de cada papel é igual ao da seção 3 do PRD, na mesma ordem; o menu exibido contém só telas entregues.
  - Prova: `src/core/domain/menu.test.ts` › "menu completo de cada papel, na ordem do PRD (C13) › COORDENADOR"; "menu completo de cada papel, na ordem do PRD (C13) › PROJETISTA"; "menu completo de cada papel, na ordem do PRD (C13) › OBRA"; "menu completo de cada papel, na ordem do PRD (C13) › LEITOR"; "menu exibido, só com telas entregues (C13) › %s".

## 3. Banco
- [x] **C14** `[integration]`: `UPDATE`, `DELETE` e `TRUNCATE` em `evento` são recusados pelo banco.
  - Prova: `tests/integration/constraints.test.ts` › "auditoria imutável (C14) › recusa %s".
- [x] **C15** `[integration]`: gravação direta que viole o `CHECK` de papel e equipe, em `membro` ou `convite`, é recusada.
  - Prova: `tests/integration/constraints.test.ts` › "papel e equipe coerentes (C15) › em %s, só o projetista tem equipe".
- [x] **C16** `[integration]`: ligar equipe, disciplina, membro ou convite de projetos diferentes é recusado por FK.
  - Prova: `tests/integration/constraints.test.ts` › "em disciplina, membro e convite, a equipe é do mesmo projeto"; "equipe com vínculos não muda de projeto".
- [x] **C17** `[integration]`: um usuário não tem dois vínculos ativos no mesmo projeto, mas pode ter um encerrado e um ativo.
  - Prova: `tests/integration/constraints.test.ts` › "aceita um encerrado e um ativo, e recusa dois ativos".
- [x] **C18** `[integration]`: todas as tabelas do schema `cde` têm RLS ligada. O teste consulta o catálogo, para alcançar tabelas futuras.
  - Prova: `tests/integration/constraints.test.ts` › "todas as do schema têm RLS ligada, sem políticas".

## 4. Casos de Uso
- [x] **C19** `[integration]`: o administrador cria um projeto indicando a si mesmo e se torna `COORDENADOR`; indicando outro e-mail, há um convite de `COORDENADOR`, e ele não vira membro. O projeto nasce com as 7 disciplinas padrão.
  - Prova: `tests/integration/projetos-e-equipes.test.ts` › "indicando a si mesmo, o administrador se torna coordenador, com as 7 disciplinas padrão (C19)"; "indicando outro e-mail, %s, há um convite, e o administrador não vira membro (C19)".
- [x] **C20** `[integration]`: código de projeto repetido devolve `CONFLITO`.
  - Prova: `tests/integration/projetos-e-equipes.test.ts` › "recusa código repetido, sem gravar nada (C20)".
- [x] **C21** `[integration]`: `listarMeusProjetos` devolve só os projetos com vínculo ativo; para o administrador, todos, com o papel vazio onde não é membro.
  - Prova: `tests/integration/projetos-e-equipes.test.ts` › "devolve só os projetos com vínculo ativo, com papel e equipe"; "para o administrador, devolve todos, com o papel vazio onde não é membro".
- [x] **C22** `[integration]`: criar equipe exige ao menos uma disciplina. Disciplina de outra equipe devolve `CONFLITO` com o nome dela.
  - Prova: `tests/integration/projetos-e-equipes.test.ts` › "criar exige disciplina, e a de outra equipe devolve CONFLITO com o nome dela (C22)".
- [x] **C23** `[integration]`: excluir equipe com membro ativo ou convite pendente devolve `CONFLITO`; vazia, é excluída, e suas disciplinas ficam livres.
  - Prova: `tests/integration/projetos-e-equipes.test.ts` › "não exclui com membro ativo ou convite pendente, mesmo vencido (C23)".
- [x] **C24** `[integration]`: convidar quem não tem conta cria o convite pendente e devolve o link uma única vez.
  - Prova: `tests/integration/convites-e-membros.test.ts` › "quem não tem conta recebe um convite pendente, com o link uma única vez (C24)".
- [x] **C25** `[integration]`: convidar quem tem conta com e-mail confirmado cria o membro na hora, com o papel e a equipe do convite.
  - Prova: `tests/integration/convites-e-membros.test.ts` › "quem tem e-mail confirmado vira membro na hora, com o papel e a equipe do convite (C25)".
- [x] **C26** `[integration]`: ao confirmar o e-mail, a pessoa entra em **todos** os projetos com convite válido para ele e em nenhum com convite vencido ou cancelado.
  - Prova: `tests/integration/convites-e-membros.test.ts` › "ao confirmar o e-mail, aceita todos os convites válidos e nenhum vencido ou cancelado (C26)".
- [x] **C27** `[integration]`: gerar novo link invalida o anterior; convidar um membro ativo ou repetir um convite pendente devolve `CONFLITO`.
  - Prova: `tests/integration/convites-e-membros.test.ts` › "gerar um novo invalida o anterior (C27)"; "recusa membro ativo e convite pendente repetido, mesmo vencido (C27)".
- [x] **C28** `[integration]`: aceitar pelo link vincula a pessoa só ao projeto daquele convite, uma única vez. Usar o link de novo não altera nada.
  - Prova: `tests/integration/convites-e-membros.test.ts` › "vincula só ao projeto do convite, e usá-lo de novo não altera nada (C28)".
- [x] **C29** `[integration]`: mudar papel, equipe ou remover vale já na requisição seguinte da pessoa afetada.
  - Prova: `tests/integration/convites-e-membros.test.ts` › "papel, equipe e remoção valem já na requisição seguinte da pessoa" · `tests/e2e/acesso.spec.ts` › "mudar o papel ou remover vale já na requisição seguinte da pessoa (C29)".
- [x] **C30** `[integration]`: cada ação da lista abaixo grava exatamente um evento com ator, alvo e valores anterior e novo, sem token nem senha: projeto criado e renomeado; equipe criada, alterada e excluída; convite criado, renovado, cancelado e aceito; membro alterado e removido; administrador concedido.
  - Prova: `tests/integration/acesso-e-auditoria.test.ts` › "cada ação grava exatamente um evento (C30) › %s"; "nenhum evento guarda token, hash ou senha".
- [x] **C31** `[integration]`: se gravar o evento falhar, a alteração que o originou também é desfeita.
  - Prova: `tests/integration/acesso-e-auditoria.test.ts` › "sem evento, sem alteração (C31) › %s é desfeito se o banco recusar o evento".
- [x] **C32** `[concorrencia]`: os dois últimos coordenadores saem ao mesmo tempo, e só uma saída é aceita.
  - Prova: `tests/concorrencia/projetos.test.ts` › "só uma saída é aceita".
- [x] **C33** `[concorrencia]`: dois aceites simultâneos do mesmo convite criam um só membro.
  - Prova: `tests/concorrencia/projetos.test.ts` › "criam um só membro".

## 5. Contas e Segurança
- [x] **C34** `[integration]`: a mesma bateria de testes de contrato de `IAuthProvider` cobre cadastrar, criar a senha pelo link do e-mail, entrar, sair, recuperar e trocar a senha. Passa no adapter local; na nuvem, ver C52.
  - Prova: `tests/integration/auth-provider.test.ts` › "cadastro: a conta nasce sem senha, e o link do e-mail a cria e abre a sessão"; "sair encerra só esta sessão, e os cookies copiados antes também deixam de valer"; "criar a senha pelo link troca a anterior e encerra as demais sessões (C38)"; "alterar a senha exige sessão e a senha atual, e encerra as outras sessões".
- [x] **C35** `[integration]`: conta criada por link **não** aceita convites de outros projetos para o mesmo e-mail, até que o e-mail seja confirmado.
  - Prova: `tests/integration/convites-e-membros.test.ts` › "conta criada por link não aceita convites de outros projetos até confirmar o e-mail (C35)" · `tests/integration/uso-do-email-alheio.test.ts` › "(b) pelo link de convite de outro projeto, a senha e as sessões da outra pessoa deixam de valer".
- [x] **C36** `[integration]`: o cadastro aberto não pede nem aceita senha. Até a senha ser criada pelo link do e-mail, ninguém consegue entrar na conta, mesmo havendo convite para aquele e-mail.
  - Prova: `tests/integration/actions.test.ts` › "o cadastro aberto ignora uma senha enviada por fora do formulário (C36)" · `tests/integration/uso-do-email-alheio.test.ts` › "(a) pelo cadastro aberto, a outra pessoa nunca entra, e a Ana recebe a conta e o projeto" · `tests/e2e/contas.spec.ts` › "cadastro: a senha nasce no link do e-mail, e abri-lo não o gasta (C36, C38)".
- [x] **C37** `[integration]`: aceitar um link estando na conta de outro e-mail devolve `NEGADO` e não altera nada.
  - Prova: `tests/integration/convites-e-membros.test.ts` › "aberto na conta de outro e-mail, é negado e não altera nada (C37)".
- [ ] **C56** `[integration]`: **uso do e-mail alheio.** Há um convite pendente para a Ana, e outra pessoa ocupa o e-mail dela antes: (a) pelo cadastro aberto; (b) pelo link de convite de outro projeto; (c) direto no Supabase, com senha própria, caso conferido na nuvem junto com o C52. Depois que a Ana cria a senha pelo link do e-mail, só ela entra na conta e no projeto; a senha e as sessões da outra pessoa deixam de valer.
- [ ] **C38** `[integration]`: criar a senha pelo link do e-mail, no cadastro ou na recuperação, confirma o e-mail, invalida a senha anterior e encerra as demais sessões. O link vale uma vez, e abri-lo sem criar a senha não muda nada.
- [x] **C39** `[integration]`: toda action, sem sessão, devolve `NAO_AUTENTICADO`. Sobre projeto alheio, devolve `NAO_ENCONTRADO`, igual ao de um projeto inexistente. O teste percorre a lista de actions.
  - Prova: `tests/integration/actions.test.ts` › "cada uma está em exatamente uma das listas deste arquivo"; "sem sessão, ou com uma sessão inválida, as que não são públicas devolvem NAO_AUTENTICADO"; "sobre projeto alheio, as de projeto respondem o mesmo que sobre um inexistente". Obs.: as sete actions públicas, como entrar e cadastrar, ficam fora por natureza.
- [x] **C40** `[integration]`: `PROJETISTA`, `OBRA` e `LEITOR` recebem `NEGADO` ao alterar projeto, equipes, membros ou convites; quem não é administrador recebe `NEGADO` ao criar projeto. Nada é gravado.
  - Prova: `tests/integration/actions.test.ts` › "actions de projeto por papel (C40) › %s recebe NEGADO em todas, e nada é gravado" · `tests/integration/acesso-e-auditoria.test.ts` › "quem pode agir (C39 e C40) › %s: visível é NEGADO, fora do alcance é NAO_ENCONTRADO, e nada é gravado"; "só o administrador cria projeto" · `src/core/domain/policies.test.ts` › "abre, gere, cria e vê documentos só no que lhe cabe". Obs.: criar projeto é negado ao coordenador na integração; aos demais papéis, na matriz unitária.
- [x] **C41** `[e2e]`: cadastro e recuperação mostram a mesma mensagem, exista ou não a conta. Depois do login, `?voltar=` só leva a endereços do próprio site. Convite vencido, usado, cancelado ou inexistente mostra a mesma tela.
  - Prova: `tests/e2e/contas.spec.ts` › "cadastro e recuperação mostram a mesma mensagem, exista ou não a conta (C41)"; "depois do login, ?voltar= só leva a endereços do próprio site (C41)"; "convite vencido, usado, cancelado e inexistente mostram a mesma tela, com o mesmo status (C41)".

## 6. Fluxos de Usuário / UI
- [x] **C42** `[e2e]`: o administrador entra, cria um projeto e convida o coordenador; o coordenador abre o link, cria a conta e chega ao projeto.
  - Prova: `tests/e2e/projetos.spec.ts` › "o administrador cria o projeto e convida; o coordenador cria a conta pelo link e chega ao projeto (C42)".
- [x] **C43** `[e2e]`: o coordenador cria a equipe Estrutura com `EST` e `FUN` e convida um projetista. A pessoa se cadastra em `/cadastro`, abre o link gravado em `.local/emails/`, cria a senha e encontra o projeto em Meus projetos, com papel e equipe corretos.
  - Prova: `tests/e2e/projetos.spec.ts` › "equipe, convite e cadastro: a pessoa encontra o projeto com papel e equipe corretos (C43)".
- [x] **C44** `[e2e]`: cada papel vê só os seus itens. Na F00: `COORDENADOR`, Documentos e Configurações; os demais, Documentos. Não há itens com cadeado nem links para telas inexistentes.
  - Prova: `tests/e2e/acesso.spec.ts` › "${papel} vê só os seus itens de menu, e todos levam a telas que existem (C44)".
- [x] **C45** `[e2e]`: `PROJETISTA`, `OBRA` e `LEITOR` que digitam o endereço de Configurações, e qualquer não membro que digita o de um projeto, recebem a mesma página "Não encontrado", com status `404`.
  - Prova: `tests/e2e/acesso.spec.ts` › "${papel} que digita o endereço de Configurações recebe 404 (C45)"; "quem não é membro recebe 404 em qualquer tela do projeto (C45)".
- [x] **C46** `[e2e]`: o administrador não membro abre Projeto, Equipes e Membros de qualquer projeto e recebe `404` em Documentos.
  - Prova: `tests/e2e/acesso.spec.ts` › "o administrador que não é membro usa Projeto, Equipes e Membros e não tem Documentos (C46)".
- [x] **C47** `[e2e]`: o seletor de papel do único coordenador aparece desabilitado, com o motivo.
  - Prova: `tests/e2e/configuracoes.spec.ts` › "o papel do único coordenador aparece desabilitado, com o motivo (C47)".
- [x] **C48** `[e2e]`: a mesma pessoa, coordenadora em um projeto e projetista em outro, vê o menu correto ao alternar entre eles.
  - Prova: `tests/e2e/projetos.spec.ts` › "a mesma pessoa vê o menu de cada projeto ao alternar entre eles (C48)".
- [x] **C49** `[e2e]`: conta sem projetos vê a orientação de pedir um convite; "Novo projeto" só aparece para o administrador.
  - Prova: `tests/e2e/projetos.spec.ts` › "conta sem projetos é orientada a pedir um convite, e só o administrador vê Novo projeto (C49)" · `src/core/domain/policies.test.ts` › "as perguntas `pode*` concordam com as exigências". Obs.: obra e leitor, só na matriz unitária.
- [ ] **C50** `[e2e]`: em 360 px, entrar, criar conta, aceitar convite, Meus projetos e Documentos funcionam sem rolagem horizontal, e o menu vira barra inferior. Tudo é operável por teclado, com foco visível.
- [ ] **C51** `[e2e]`: se uma action falha, o erro aparece junto do campo ou do formulário, e o que foi digitado permanece.

## 7. Nuvem
- [ ] **C52** `[manual]`: a bateria de C34 passa contra um projeto Supabase real, sem mudança em `core/`, `app/` ou `components/`.
- [ ] **C53** `[manual]`: na Vercel, com um e-mail de fora da conta Supabase, cadastro, criação da senha pelo link, login, recuperação e convite por link funcionam.
- [ ] **C54** `[manual]`: a API de dados do Supabase, com a chave pública, não devolve nada do schema `cde`.
- [ ] **C55** `[manual]`: o script de administrador concede a marca na nuvem e registra o evento. As telas não mostram usuários de teste.

## Sem prova (2026-12-30)
- **C01:** em 2026-12-30, `typecheck`, `lint`, `test:unit`, `test:integration` e `build` terminaram sem erros no computador, mas `test:e2e` não: 5 falhas por falta de memória e, repetido, 1 por tempo esgotado (C37 da F01), que passou ao rodar só o arquivo. O CI do commit atual ainda estava na fila; o último concluído, do `7c961b5`, passou inteiro.
- **C12:** a matriz cobre todas as funções da F00, mas não `podeVerAcessosAosArquivos`, criada na F02. Nenhum teste falharia se um administrador que é membro, mas não coordena, passasse a ver os acessos.
- **C38:** provado que o link troca a senha, encerra as outras sessões e vale uma vez. Faltam: a recuperação confirmar o e-mail (só o link do cadastro é testado até o fim) e abrir o link não mudar nada (só se prova que ele não é gasto).
- **C50:** provadas a largura e a barra inferior. Faltam, em 360 px, enviar `/cadastro` e entrar com e-mail e senha; e o "tudo" do teclado: Novo projeto, convidar e equipes não são percorridos.
- **C51:** provado em cadastro, entrar, convite, criar e trocar senha, novo projeto e equipes. Faltam convidar e alterar membro, renomear projeto, recuperar senha e nome do perfil.
- **C52:** manual, sem registro. A bateria existe em `tests/integration/auth-provider.test.ts`, mas é pulada sem as variáveis `TEST_SUPABASE_*`.
- **C53:** manual, sem registro. `docs/nuvem.md` traz o roteiro, não o resultado.
- **C54:** manual, sem registro. O C18 prova a RLS no PGlite, não a resposta da API real.
- **C55:** manual, sem registro. O script só é testado no modo local.
- **C56:** (a) e (b) provados em `tests/integration/uso-do-email-alheio.test.ts`. O caso (c) só foi testado contra um Supabase imitado, e a bateria do C52 não o inclui.

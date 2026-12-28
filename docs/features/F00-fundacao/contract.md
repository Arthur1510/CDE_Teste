# Contrato de Aceitação — F00: Fundação

- **Status:** aprovado em 2026-12-27; no mesmo dia, C34, C36, C38 e C43 revistos e C56 criado, para que a senha só exista depois do link do e-mail

> Todo critério precisa de cobertura correspondente e é verificado pelo Avaliador, em contexto isolado, antes do merge.
> Tipos: `static`, `unit`, `integration` (PGlite, com as migrações reais), `concorrencia` (PostgreSQL no CI), `e2e` (modo local) e `manual` (nuvem).
> Códigos de erro das actions: `NAO_AUTENTICADO`, `NEGADO`, `NAO_ENCONTRADO`, `INVALIDO`, `CONFLITO`. "Gestor" é o coordenador do projeto ou o administrador geral.

## 1. Base e Sensores
- [ ] **C01** `[static]`: `typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e` e `build` terminam sem erros, localmente e no CI.
- [ ] **C02** `[static]`: para cada fronteira da seção 8 da arquitetura, um arquivo de exemplo que a viola faz o `lint` falhar.
- [ ] **C03** `[unit]`: a configuração recusa iniciar com `APP_RUNTIME` ausente ou desconhecido, e com `local` quando estiver na Vercel. A mensagem cita a variável, nunca o valor.
- [ ] **C04** `[integration]`: no modo local, dados gravados continuam após reiniciar a aplicação, e o banco abre uma única vez por processo.
- [ ] **C05** `[static]`: `.env*` (exceto `.env.example`) e `.local/` são ignorados pelo Git, e nenhuma variável secreta usa o prefixo `NEXT_PUBLIC_`.

## 2. Domínio / Core
- [ ] **C06** `[unit]`: e-mails são comparados sem diferenciar maiúsculas nem espaços nas pontas; senha com menos de 10 caracteres é inválida.
- [ ] **C07** `[unit]`: código de projeto aceita de 2 a 6 letras maiúsculas ou números e recusa o resto.
- [ ] **C08** `[unit]`: `PROJETISTA` sem equipe é inválido; `COORDENADOR`, `OBRA` e `LEITOR` com equipe também.
- [ ] **C09** `[unit]`: o único coordenador não pode sair nem mudar de papel; com dois, um deles pode.
- [ ] **C10** `[unit]`: convite pendente vence exatamente ao atingir a validade, com `agora` informado; aceito, cancelado ou vencido não pode ser aceito.
- [ ] **C11** `[unit]`: o token tem ao menos 256 bits aleatórios, e o convite só guarda o hash.
- [ ] **C12** `[unit]`: matriz completa de `policies.ts` para os quatro papéis, não membro, administrador não membro e administrador membro. Ser administrador só acrescenta criar projeto e gerir nome, equipes, membros e convites.
- [ ] **C13** `[unit]`: o menu completo de cada papel é igual ao da seção 3 do PRD, na mesma ordem; o menu exibido contém só telas entregues.

## 3. Banco
- [ ] **C14** `[integration]`: `UPDATE`, `DELETE` e `TRUNCATE` em `evento` são recusados pelo banco.
- [ ] **C15** `[integration]`: gravação direta que viole o `CHECK` de papel e equipe, em `membro` ou `convite`, é recusada.
- [ ] **C16** `[integration]`: ligar equipe, disciplina, membro ou convite de projetos diferentes é recusado por FK.
- [ ] **C17** `[integration]`: um usuário não tem dois vínculos ativos no mesmo projeto, mas pode ter um encerrado e um ativo.
- [ ] **C18** `[integration]`: todas as tabelas do schema `cde` têm RLS ligada. O teste consulta o catálogo, para alcançar tabelas futuras.

## 4. Casos de Uso
- [ ] **C19** `[integration]`: o administrador cria um projeto indicando a si mesmo e se torna `COORDENADOR`; indicando outro e-mail, há um convite de `COORDENADOR`, e ele não vira membro. O projeto nasce com as 7 disciplinas padrão.
- [ ] **C20** `[integration]`: código de projeto repetido devolve `CONFLITO`.
- [ ] **C21** `[integration]`: `listarMeusProjetos` devolve só os projetos com vínculo ativo; para o administrador, todos, com o papel vazio onde não é membro.
- [ ] **C22** `[integration]`: criar equipe exige ao menos uma disciplina. Disciplina de outra equipe devolve `CONFLITO` com o nome dela.
- [ ] **C23** `[integration]`: excluir equipe com membro ativo ou convite pendente devolve `CONFLITO`; vazia, é excluída, e suas disciplinas ficam livres.
- [ ] **C24** `[integration]`: convidar quem não tem conta cria o convite pendente e devolve o link uma única vez.
- [ ] **C25** `[integration]`: convidar quem tem conta com e-mail confirmado cria o membro na hora, com o papel e a equipe do convite.
- [ ] **C26** `[integration]`: ao confirmar o e-mail, a pessoa entra em **todos** os projetos com convite válido para ele e em nenhum com convite vencido ou cancelado.
- [ ] **C27** `[integration]`: gerar novo link invalida o anterior; convidar um membro ativo ou repetir um convite pendente devolve `CONFLITO`.
- [ ] **C28** `[integration]`: aceitar pelo link vincula a pessoa só ao projeto daquele convite, uma única vez. Usar o link de novo não altera nada.
- [ ] **C29** `[integration]`: mudar papel, equipe ou remover vale já na requisição seguinte da pessoa afetada.
- [ ] **C30** `[integration]`: cada ação da lista abaixo grava exatamente um evento com ator, alvo e valores anterior e novo, sem token nem senha: projeto criado e renomeado; equipe criada, alterada e excluída; convite criado, renovado, cancelado e aceito; membro alterado e removido; administrador concedido.
- [ ] **C31** `[integration]`: se gravar o evento falhar, a alteração que o originou também é desfeita.
- [ ] **C32** `[concorrencia]`: os dois últimos coordenadores saem ao mesmo tempo, e só uma saída é aceita.
- [ ] **C33** `[concorrencia]`: dois aceites simultâneos do mesmo convite criam um só membro.

## 5. Contas e Segurança
- [ ] **C34** `[integration]`: a mesma bateria de testes de contrato de `IAuthProvider` cobre cadastrar, criar a senha pelo link do e-mail, entrar, sair, recuperar e trocar a senha. Passa no adapter local; na nuvem, ver C52.
- [ ] **C35** `[integration]`: conta criada por link **não** aceita convites de outros projetos para o mesmo e-mail, até que o e-mail seja confirmado.
- [ ] **C36** `[integration]`: o cadastro aberto não pede nem aceita senha. Até a senha ser criada pelo link do e-mail, ninguém consegue entrar na conta, mesmo havendo convite para aquele e-mail.
- [ ] **C37** `[integration]`: aceitar um link estando na conta de outro e-mail devolve `NEGADO` e não altera nada.
- [ ] **C56** `[integration]`: **uso do e-mail alheio.** Há um convite pendente para a Ana, e outra pessoa ocupa o e-mail dela antes: (a) pelo cadastro aberto; (b) pelo link de convite de outro projeto; (c) direto no Supabase, com senha própria, caso conferido na nuvem junto com o C52. Depois que a Ana cria a senha pelo link do e-mail, só ela entra na conta e no projeto; a senha e as sessões da outra pessoa deixam de valer.
- [ ] **C38** `[integration]`: criar a senha pelo link do e-mail, no cadastro ou na recuperação, confirma o e-mail, invalida a senha anterior e encerra as demais sessões. O link vale uma vez, e abri-lo sem criar a senha não muda nada.
- [ ] **C39** `[integration]`: toda action, sem sessão, devolve `NAO_AUTENTICADO`. Sobre projeto alheio, devolve `NAO_ENCONTRADO`, igual ao de um projeto inexistente. O teste percorre a lista de actions.
- [ ] **C40** `[integration]`: `PROJETISTA`, `OBRA` e `LEITOR` recebem `NEGADO` ao alterar projeto, equipes, membros ou convites; quem não é administrador recebe `NEGADO` ao criar projeto. Nada é gravado.
- [ ] **C41** `[e2e]`: cadastro e recuperação mostram a mesma mensagem, exista ou não a conta. Depois do login, `?voltar=` só leva a endereços do próprio site. Convite vencido, usado, cancelado ou inexistente mostra a mesma tela.

## 6. Fluxos de Usuário / UI
- [ ] **C42** `[e2e]`: o administrador entra, cria um projeto e convida o coordenador; o coordenador abre o link, cria a conta e chega ao projeto.
- [ ] **C43** `[e2e]`: o coordenador cria a equipe Estrutura com `EST` e `FUN` e convida um projetista. A pessoa se cadastra em `/cadastro`, abre o link gravado em `.local/emails/`, cria a senha e encontra o projeto em Meus projetos, com papel e equipe corretos.
- [ ] **C44** `[e2e]`: cada papel vê só os seus itens. Na F00: `COORDENADOR`, Documentos e Configurações; os demais, Documentos. Não há itens com cadeado nem links para telas inexistentes.
- [ ] **C45** `[e2e]`: `PROJETISTA`, `OBRA` e `LEITOR` que digitam o endereço de Configurações, e qualquer não membro que digita o de um projeto, recebem a mesma página "Não encontrado", com status `404`.
- [ ] **C46** `[e2e]`: o administrador não membro abre Projeto, Equipes e Membros de qualquer projeto e recebe `404` em Documentos.
- [ ] **C47** `[e2e]`: o seletor de papel do único coordenador aparece desabilitado, com o motivo.
- [ ] **C48** `[e2e]`: a mesma pessoa, coordenadora em um projeto e projetista em outro, vê o menu correto ao alternar entre eles.
- [ ] **C49** `[e2e]`: conta sem projetos vê a orientação de pedir um convite; "Novo projeto" só aparece para o administrador.
- [ ] **C50** `[e2e]`: em 360 px, entrar, criar conta, aceitar convite, Meus projetos e Documentos funcionam sem rolagem horizontal, e o menu vira barra inferior. Tudo é operável por teclado, com foco visível.
- [ ] **C51** `[e2e]`: se uma action falha, o erro aparece junto do campo ou do formulário, e o que foi digitado permanece.

## 7. Nuvem
- [ ] **C52** `[manual]`: a bateria de C34 passa contra um projeto Supabase real, sem mudança em `core/`, `app/` ou `components/`.
- [ ] **C53** `[manual]`: na Vercel, com um e-mail de fora da conta Supabase, cadastro, criação da senha pelo link, login, recuperação e convite por link funcionam.
- [ ] **C54** `[manual]`: a API de dados do Supabase, com a chave pública, não devolve nada do schema `cde`.
- [ ] **C55** `[manual]`: o script de administrador concede a marca na nuvem e registra o evento. As telas não mostram usuários de teste.

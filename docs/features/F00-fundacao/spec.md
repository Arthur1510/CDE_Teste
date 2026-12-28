# Spec — F00: Fundação

- **Feature PRD:** `F00`
- **Blast Radius:** Alto (5)
- **Revisão Humana Obrigatória:** Sim (pontos na seção 6), aprovada em 2026-12-27
- **Dependências:** nenhuma no código. A validação na nuvem depende de contas suas (seção 7)

---

## 1. Resumo Técnico

Cria a aplicação e o que as demais features pressupõem: projeto Next.js com os sensores de arquitetura, banco com migrações nos dois modos (local e nuvem), contas, administrador geral, projetos, equipes, convites, membros, auditoria gravada na mesma transação e o shell com o menu de cada papel. Ao final, o administrador cria um projeto, o coordenador monta as equipes, e cada convidado entra e vê só os seus projetos.

**Fora desta feature**

| Item | Onde entra |
| :--- | :--- |
| Editar a lista de disciplinas; abas Nomenclatura e Pastas | F01 |
| Lista de documentos, formatos aceitos, uso do espaço, busca, `IStorageGateway` e servidor de arquivos local | F02 |
| Tela de Auditoria e coluna "Esperando por você" | F03 |
| Convite por e-mail, alertas e preferências de aviso | F05 |

A F00 **grava** a auditoria, mas ainda não a exibe. Documentos existe só como tela vazia, para o shell ter destino.

---

## 2. Arquivos e Camadas Afetadas

### Base do projeto (criar)

| Arquivo | Responsabilidade |
| :--- | :--- |
| `.gitignore` | Ainda não existe. Primeiro arquivo da feature: `node_modules`, `.next`, `.env*` (exceto `.env.example`) e `.local/` |
| `package.json`, `tsconfig.json`, `next.config.ts`, `components.json`, `vitest.config.ts`, `playwright.config.ts`, `drizzle.config.ts` | Configuração. Scripts do `CLAUDE.md`, mais `test:integration`, `test:concorrencia`, `db:migrar`, `db:semear` e `admin:conceder` |
| `eslint.config.mjs` | Incorpora `eslint.boundaries.snippet.mjs` e as regras da seção 8 da arquitetura. O snippet é removido depois |
| `.env.example` | Nomes e descrição das variáveis, sem valores |
| `.github/workflows/ci.yml` | Jobs paralelos: estático e unitário, integração, concorrência (PostgreSQL), E2E e build |
| `CLAUDE.md` | Acrescentar o comando `test:integration` |

### `src/core/domain/`

| Arquivo | Responsabilidade |
| :--- | :--- |
| `usuario.ts` | `Usuario`; normalização do e-mail; regra da senha (mínimo de 10 caracteres) |
| `projeto.ts` | `Projeto`; código com 2 a 6 letras maiúsculas ou números |
| `disciplina.ts` | `Disciplina` e a lista padrão: ARQ, EST, FUN, HID, INC, ELE, PAI |
| `equipe.ts`, `membro.ts` | Papel e equipe coerentes; último coordenador |
| `convite.ts` | Situação (`PENDENTE`, `ACEITO`, `CANCELADO`; vencido é calculado com `agora`), geração e hash do token com Web Crypto |
| `policies.ts` | `podeCriarProjeto`, `podeGerirPessoas`, `podeAbrirProjeto`, `allowedActions` de projeto, equipe, membro e convite |
| `menu.ts` | Menu completo de cada papel (PRD, seção 3) e a lista de telas já entregues |
| `eventos.ts`, `erros.ts` | `EventoDeDominio`; erros com código estável |

### `src/core/ports/`

`unit-of-work.ts`, `usuario-repository.ts`, `projeto-repository.ts`, `evento-repository.ts`, `auth-provider.ts`.

### `src/core/use-cases/`

| Caso de uso | Efeito |
| :--- | :--- |
| `sincronizarConta` | Cria ou localiza o `Usuario` da identidade autenticada. Com e-mail confirmado, aceita os convites pendentes |
| `alterarPerfil` | Nome |
| `criarProjeto` | Só `adminGeral`. Cria projeto, disciplinas padrão e o primeiro coordenador (membro ou convite) |
| `alterarProjeto` | Nome. O código não muda, porque comporá o nome dos arquivos |
| `listarMeusProjetos` | Projetos em que é membro; para `adminGeral`, todos |
| `abrirProjeto` | Resolve membro, menu e `allowedActions`; é a porta de entrada de toda rota `/p/[projetoId]` |
| `gerenciarEquipes` | Criar, renomear, trocar disciplinas e excluir equipe vazia |
| `convidarMembro` | Criar, renovar o link e cancelar |
| `aceitarConvite` | Pelo link |
| `alterarMembro` | Mudar papel ou equipe e remover |
| `registrarEventos` | Interno, chamado na transação dos demais |

### `src/infra/`

| Arquivo | Responsabilidade |
| :--- | :--- |
| `container.ts` | Único lugar que lê `APP_RUNTIME` e escolhe adapters. Recebe da borda o acesso a cookies, para os adapters não importarem `next/*` |
| `config.ts` | Valida variáveis com Zod. Recusa valor ausente e modo local na Vercel |
| `db/schema/f00-fundacao.ts`, `db/migrations/` | Tabelas e triggers |
| `db/repositorios/*.ts`, `db/unit-of-work.ts` | Drizzle, os mesmos nos dois modos |
| `db/conexao-local.ts`, `db/conexao-nuvem.ts` | PGlite em `.local/`; `postgres.js` no pooler com `prepare: false` |
| `local/auth-local.ts` | Contas em arquivo com senha em `scrypt`, sessão em cookie assinado, mensagens em `.local/emails/` |
| `cloud/auth-supabase.ts` | Supabase Auth, usado só no servidor |
| `scripts/` | Migrar, semear e conceder administrador |

### `src/components/` e `src/app/`

| Arquivo | Responsabilidade |
| :--- | :--- |
| `components/ui/*` | Primitivas instaladas pelo CLI do shadcn/ui |
| `components/domain/` | `AppShell`, `RailMenu`, `UserMenu`, `DataTable`, `InspectorPanel`, `ActionBar`, `ConvitePanel` |
| `app/globals.css` | Todos os tokens do design system, inclusive os de estado, para as próximas features |
| `app/(conta)/` | `/entrar`, `/cadastro`, `/confirmar`, `/recuperar`, `/convite/[token]` |
| `app/(sessao)/` | `/projetos`, `/perfil`, `/p/[projetoId]/documentos` (vazia) e `/p/[projetoId]/configuracoes/{projeto,equipes,membros,permissoes}` |
| `src/proxy.ts` | Só renova a sessão, pelo container. **Não** é a barreira de acesso: cada página e cada action verifica por si |

---

## 3. Modelo de Dados (schema `cde`)

| Tabela | Pontos que o banco garante |
| :--- | :--- |
| `usuario` | `identidade_externa` única; `email` único, em minúsculas; `email_confirmado_em` opcional; `admin_geral` |
| `projeto` | `codigo` único |
| `disciplina` | Única por (`projeto`, `codigo`). `equipe_id` opcional na própria linha: **uma disciplina não tem como pertencer a duas equipes** |
| `equipe` | Nome único por projeto |
| `membro` | `CHECK`: tem equipe se, e somente se, for `PROJETISTA`. Índice único parcial (`projeto`, `usuario`) onde `encerrado_em` é nulo |
| `convite` | O mesmo `CHECK`; `token_hash` único; índice único parcial (`projeto`, `email`) para os pendentes |
| `evento` | Ator, tipo, alvo, dados em JSON e data. Trigger recusa `UPDATE`, `DELETE` e `TRUNCATE`. `projeto_id` só pode ser nulo em eventos de conta |

- FKs compostas com `projeto_id` impedem ligar equipe, disciplina, membro ou convite de projetos diferentes.
- RLS ligada em todas as tabelas, sem políticas (ADR-002).
- Remover um membro **encerra** a linha; voltar ao projeto cria outra. Assim, liberações de pasta antigas (F02) não renascem com ele.

---

## 4. Fluxos Principais

### Action comum

```text
[Formulário]
   │ Server Action: Zod + sessão
   ▼
[container.auth.getCurrentUser] ── sem sessão ──▶ /entrar
   ▼
[caso de uso] ──▶ [policies.ts] ── fora do alcance ──▶ NAO_ENCONTRADO
   │                            └─ visível, mas negado ─▶ NEGADO
   ▼
[IUnitOfWork.run]  altera + registrarEventos, na mesma transação
```

Actions devolvem `{ ok: true, dados }` ou `{ ok: false, erro: { codigo, mensagem, campo? } }`, com os códigos `NAO_AUTENTICADO`, `NEGADO`, `NAO_ENCONTRADO`, `INVALIDO` e `CONFLITO`. Server Action não controla bem o status HTTP; em **páginas**, fora do alcance responde `404`.

### Entrar em um projeto

```text
Coordenador convida ana@x ──▶ já existe conta com e-mail confirmado? ── sim ──▶ Membro criado
                                     │ não
                                     ▼
                              Convite pendente + link (mostrado uma vez)
             ┌───────────────────────┴───────────────────────┐
   Ana se cadastra em /cadastro                    Ana abre /convite/[token]
   abre o link do e-mail e cria a senha            cria a conta ali ou entra
             ▼                                               ▼
   aceita TODOS os convites                        aceita SÓ este convite
   pendentes de ana@x                              (e-mail segue não confirmado)
```

`/cadastro` pede só nome e e-mail. O link abre `/confirmar`, onde a pessoa cria a senha; só o envio desse formulário consome o código, porque leitores de e-mail que visitam links sozinhos o gastariam. `/recuperar` usa o mesmo caminho.

### Contratos das portas novas

| Porta | Contrato |
| :--- | :--- |
| `IAuthProvider.getCurrentUser()` | `{ identidade, email } \| null`. Nunca devolve papel, projeto nem tipo do provedor |
| `IAuthProvider.cadastrar` / `criarConta` | A primeira recebe nome e e-mail, **sem senha**, e envia o link; se a conta já existir, envia do mesmo jeito. A segunda recebe a senha, é usada só com um convite válido e já permite entrar |
| `IAuthProvider.criarSenhaPorCodigo(codigo, senha)` | Confere o código, troca a senha e encerra as outras sessões, nessa ordem. Só o sucesso das três partes preenche `email_confirmado_em`. Serve ao cadastro e à recuperação |
| `IUnitOfWork.run(fn)` | Entrega os repositórios; erro desfaz tudo, inclusive os eventos |

---

## 5. Decisões Técnicas e Trade-offs

1. **Administrador geral é uma marca da conta** (ADR-011). *Descartado:* quinto papel. *Trade-off:* a tela de configurações atende a dois tipos de pessoa, resolvidos por `allowedActions`.
2. **`email_confirmado_em` é nosso, não do Supabase.** Ele também marca como confirmada a conta criada pelo servidor, o que abriria a brecha descrita na ADR-006. Conta criada direto na API do Supabase entra como não confirmada, que é o lado seguro.
3. **A senha nasce depois do link do e-mail.** Se fosse escolhida no cadastro, alguém poderia usar o e-mail de outra pessoa e esperar que ela, aguardando um convite, clicasse em confirmar: a conta ficaria confirmada com a senha do invasor. *Trade-off:* um passo a mais fora do CDE, no e-mail. No Supabase, a conta é criada sem senha utilizável.
4. **Projeto pode nascer sem coordenador**, com o convite pendente. A trava do último coordenador vale depois do primeiro aceite. *Descartado:* tornar o administrador coordenador de tudo, o que lhe daria acesso ao WIP.
5. **Link do convite mostrado uma vez.** Só o hash é gravado; "Gerar novo link" invalida o anterior. Validade inicial de 7 dias, em configuração.
6. **Menu mostra só telas entregues.** O menu completo de cada papel fica no domínio e é testado; cada feature acrescenta a sua tela à lista. *Descartado:* itens que levam a "em breve".
7. **Casos de uso testados sobre o PGlite**, não com repositórios falsos (ADR-003). Unitários ficam para as regras puras.
8. **As mesmas telas de login nos dois modos.** O atalho de usuários de teste é um bloco a mais, que o servidor só envia no modo local. Assim o E2E percorre o fluxo real.
9. **Versões:** usar as que o `create-next-app` instalar juntas e fixá-las no lockfile. Não subir TypeScript ou ESLint isoladamente: `typescript-eslint` costuma demorar a aceitar versões principais novas.

---

## 6. Pontos para Revisão Humana

| # | Decisão | Por que olhar |
| :--- | :--- | :--- |
| 1 | O administrador geral não vê documentos, mas pode se nomear coordenador e passar a ver | É registrado, não impedido |
| 2 | Convites aceitos sozinhos apenas com e-mail confirmado, e senha criada só pelo link do e-mail | Principais barreiras contra entrar no lugar de outra pessoa (C35, C36 e C56) |
| 3 | O convite deixa de ser enviado por e-mail até a F05 | Muda a ADR-006; o coordenador copia o link |
| 4 | Migração inicial: triggers, `CHECK`, índices parciais e RLS | Base de todas as features |
| 5 | Administradores nomeados só por script | Não há tela para isso no MVP |

---

## 7. Riscos e Pontos de Atenção

- **PGlite dentro do Next.js** ainda não foi validado (ADR-003). É a primeira verificação do plano. Riscos: recarga em desenvolvimento abrir o banco duas vezes e o empacotador quebrar o WASM. Se falhar, **parar e rever a ADR**, sem contornar.
- **E-mail do Supabase:** o embutido alcança só membros da conta, envia 2 mensagens por hora e, em projeto novo no plano gratuito, não deixa editar os modelos. Como a nuvem será criada do zero, a F00 precisa de [SMTP próprio](https://supabase.com/docs/guides/auth/auth-smtp), aceito no plano gratuito (30 mensagens por hora, ajustável). **Provedor escolhido:** um Gmail criado só para o sistema, com senha de aplicativo, até o Resend entrar na F05.
- **Modelos de e-mail:** a confirmação no servidor exige trocar o link do modelo para levar o `token_hash`. A edição [depende do SMTP próprio](https://supabase.com/docs/guides/auth/auth-email-templates).
- **Limite por IP:** o login passa pelo servidor, e o Supabase veria todos com o IP da Vercel. É preciso ativar o [encaminhamento de IP](https://supabase.com/docs/guides/auth/rate-limits/ip-forwarding), que exige uma chave secreta do modelo novo.
- **Conta criada e transação falha:** provedor e banco não compartilham transação. O convite continua pendente, e `sincronizarConta` completa o cadastro na próxima entrada.
- **Tomada de conta:** criar a senha pelo link troca a anterior e encerra as outras sessões. Sem isso, quem ocupou o e-mail alheio continuaria dentro. Se o código for aceito e a troca da senha falhar, o e-mail **não** pode ser marcado como confirmado.
- **Mensagens que revelam contas:** cadastro e recuperação respondem o mesmo, exista ou não a conta. O coordenador, porém, percebe que alguém já tinha conta quando o convite vira membro na hora; aceito.
- **Último coordenador:** duas saídas simultâneas só são evitadas travando a linha do `Projeto`. O teste roda no CI, com PostgreSQL.
- **Telas no Paper:** o aplicativo estava fechado quando esta spec foi escrita, e elas **não foram conferidas**. A referência usada foi o design system e `docs/prototipos/cde-navegavel.html`, que mostra login, cadastro e convite em `#/contas`. Conferir antes do Estágio 5.

**Necessário para a nuvem (Estágio 6):** projetos novos no Supabase (região São Paulo, que não pode ser mudada depois) e na Vercel, o Gmail do sistema com verificação em duas etapas e as chaves secretas preenchidas por você. As chaves não passam pelo repositório nem pela conversa.

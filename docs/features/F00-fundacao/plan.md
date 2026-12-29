# Plano de Implementação — F00: Fundação

> Um estágio por sessão, em uma branch própria (`feat/f00-fundacao`). Cada um termina com `typecheck`, `lint` e os testes já existentes verdes.

## Estágio 1 — Projeto, sensores e prova do modo local
- [ ] Criar `.gitignore` antes de qualquer instalação.
- [ ] Gerar o Next.js em uma pasta temporária e trazer os arquivos, porque o repositório não está vazio. Não sobrescrever `CLAUDE.md`, `AGENTS.md` nem `docs/`.
- [ ] Configurar Vitest, Playwright, Drizzle, shadcn/ui, fontes e os tokens do design system.
- [ ] Montar o `eslint.config.mjs` com todas as fronteiras e provar cada uma com um arquivo que a viola.
- [ ] Criar `config.ts` e a trava do modo local na Vercel.
- [ ] **Prova:** uma página lê e grava no PGlite em `next dev`, resiste à recarga automática e funciona após `next build` e `next start`.
- [ ] CI com os jobs estático, unitário e build.
- [ ] **Checkpoint:** C01 a C05. Se a prova falhar, parar e rever a ADR-003.

## Estágio 2 — Domínio
- [ ] Entidades, erros, eventos, convite e token.
- [ ] `policies.ts` e `menu.ts`.
- [ ] Interfaces das cinco portas.
- [ ] **Checkpoint:** C06 a C13, com testes unitários.

## Estágio 3 — Banco e casos de uso
- [ ] Schema, migração, triggers, `CHECK`, índices parciais e RLS.
- [ ] Repositórios, `IUnitOfWork` e as duas conexões.
- [ ] Testes diretos das constraints, antes dos casos de uso.
- [ ] Casos de uso, com `registrarEventos` na mesma transação.
- [ ] Jobs de integração e de concorrência no CI.
- [ ] **Checkpoint:** C14 a C33.

## Estágio 4 — Contas e sessão
- [ ] `auth-local.ts` e, com o mesmo contrato, `auth-supabase.ts`.
- [ ] Uma só bateria de testes de contrato para `IAuthProvider`; roda no local sempre e na nuvem no Estágio 6.
- [ ] `container.ts`, `proxy.ts` e os scripts de migrar, semear e conceder administrador.
- [ ] Criação da senha pelo link do e-mail, em um só passo para cadastro e recuperação. Escrever o teste do C56 antes das telas.
- [ ] Telas `/entrar`, `/cadastro`, `/confirmar`, `/recuperar` e `/convite/[token]`.
- [ ] **Checkpoint:** C34 a C41 e C56.

## Estágio 5 — Shell, projetos e configurações
- [ ] Conferir as telas do Paper, se disponíveis, e registrar divergências antes de codificar. Pendente; a ordem de leitura está em `docs/prototipos/paper/README.md`.
- [ ] `AppShell`, menu por papel, `UserMenu`, `DataTable` com os quatro estados e `InspectorPanel`.
- [ ] Meus projetos, Novo projeto, Meu perfil e Documentos vazia.
- [ ] Configurações: Projeto, Equipes, Membros com convites e Permissões.
- [ ] **Checkpoint:** C42 a C51.

## Estágio 6 — Nuvem e validação isolada
- [ ] Criar os projetos no Supabase (São Paulo) e na Vercel, com a função na região mais próxima do banco que o plano permitir. Você preenche as chaves secretas.
- [ ] Configurar o SMTP do Gmail do sistema no Supabase, antes dos modelos de e-mail.
- [ ] Aplicar a migração por `DIRECT_URL`, ajustar os modelos de e-mail e ativar o encaminhamento de IP.
- [ ] Rodar os testes de contrato do login e o roteiro manual: C52 a C55.
- [ ] Avaliador em contexto limpo: suíte completa, `contract.md` e `REVIEW.md`.
- [ ] Registrar os itens de Back-Propagation.

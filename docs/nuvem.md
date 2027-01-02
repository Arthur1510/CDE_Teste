# Ligar o CDE à nuvem

> Passo a passo do Estágio 6 da F00 e da F02 e da Entrega B da F05. O porquê de cada escolha está em `docs/ARCHITECTURE.md`; o significado de cada variável, em `.env.example`.
> Conferido na documentação oficial em 2026-12-30; a seção 4, em 2027-01-01.

**Chaves secretas** ficam só em dois lugares: `.env.local`, que o Git ignora, e as variáveis da Vercel. Nunca no repositório nem em uma conversa.

A ordem importa: a Vercel precisa do banco pronto, e o CORS do R2 precisa do endereço da Vercel. Sem o R2, a aplicação já funciona, mas não envia nem baixa arquivos. Sem a seção 4, funciona sem e-mails de convite e de resumo.

## 1. Supabase

1. Crie o projeto em **South America (São Paulo)**. A região não pode ser mudada depois. Guarde a senha do banco: ela não é mostrada de novo.
2. Em **Connect**, copie as duas conexões e troque `[YOUR-DATABASE-PASSWORD]` pela senha. Caracteres como `&`, `#`, `?` e `@` precisam ser codificados (`@` vira `%40`); uma senha só com letras e números evita isso.

   | Variável | Qual copiar | Porta |
   | :--- | :--- | :--- |
   | `DATABASE_URL` | Transaction pooler | 6543 |
   | `DIRECT_URL` | **Session pooler**, não "Direct connection", que no plano gratuito só atende por IPv6 | 5432 |

3. Em **Settings > API Keys**, crie uma *secret key*, que começa com `sb_secret_`: é a `SUPABASE_SECRET_KEY`. A antiga `service_role` é recusada. A `SUPABASE_URL` é `https://<ref-do-projeto>.supabase.co`.
4. Copie `.env.example` para `.env.local`, preencha as quatro e ponha `APP_RUNTIME=cloud`. O `npm run dev` continua no modo local.
5. Crie as tabelas: `npm run db:migrar`.
6. Em **Integrations > Data API**, desligue **Enable Data API**. O CDE não a usa.
7. Em **Authentication > Rate Limits**, ligue **Enable IP address forwarding**. Sem isso, todos dividem o mesmo limite de tentativas de login.

### E-mails
1. No Gmail do sistema, ative a verificação em duas etapas e crie uma **senha de aplicativo**.
2. Em **Authentication > SMTP**, ative o SMTP próprio: servidor `smtp.gmail.com`, porta `465`, usuário e remetente com o endereço do Gmail, e a senha de aplicativo.
3. Em **Authentication > Email Templates**, no modelo **Reset password**, troque o link por este. É o único modelo que o CDE usa, também no cadastro:

   ```html
   <h2>Crie a sua senha no CDE</h2>
   <p><a href="{{ .SiteURL }}/confirmar?codigo={{ .TokenHash }}">Criar a senha</a></p>
   <p>Se você não pediu este e-mail, ignore-o.</p>
   ```

4. Em **Authentication > URL Configuration**, o **Site URL** é o endereço da Vercel, sem barra no final. Os links dos e-mails saem dele.

## 2. Vercel

`vercel.json` já define a região (São Paulo, `gru1`) e publica só a `main`. As outras branches não geram prévia: usariam o banco de produção ou ficariam sem credenciais.

1. Crie o projeto vazio. Não importe o repositório pelo painel ainda: com o GitHub ligado, cada merge na `main` é publicado, e ela precisa já ter o código de nuvem e o `vercel.json`.

   ```bash
   vercel project create <nome>
   ```

2. Em **Settings > Environment Variables**, cadastre só em **Production**: `APP_RUNTIME` (`cloud`) e `SUPABASE_URL` como Config; `SUPABASE_SECRET_KEY` e `DATABASE_URL` como Secret. **Não** cadastre `DIRECT_URL` nem importe o `.env.local` inteiro: a aplicação não migra o banco.
3. Faça a primeira publicação a partir do computador. **Não rode `vercel link` nem `vercel env pull` na pasta do projeto:** os dois gravam no `.env.local`. Ligue uma pasta vazia e copie só o arquivo da ligação:

   ```bash
   mkdir ../ligacao
   vercel link --cwd ../ligacao --yes --project <nome>
   mkdir .vercel
   cp ../ligacao/.vercel/project.json .vercel/
   ```

   Depois, apague a pasta `ligacao`. Na simulação, confira que nenhum `.env` com valores nem a pasta `.local` está entre os arquivos enviados; quem os exclui é o `.vercelignore`, porque a Vercel não segue o `.gitignore`:

   ```bash
   vercel deploy --dry
   vercel deploy --prod
   ```

4. Volte ao Supabase e ponha o endereço publicado no **Site URL**.
5. Com o código de nuvem já na `main`, ligue o repositório em **Settings > Git** ou com `vercel git connect`. O **Root Directory** é a raiz (`./`). Daí em diante, cada merge na `main` publica sozinho.

Mudou uma variável? Publique de novo, porque a versão no ar mantém os valores antigos.

## 3. Cloudflare R2

1. Ative o R2 no painel. O Cloudflare exige contratá-lo mesmo para usar a faixa gratuita.
2. Crie o bucket, que nasce privado. Não ligue o acesso público nem um domínio próprio. Não há opção de América do Sul; `enam` é a mais próxima:

   ```bash
   npx wrangler login
   npx wrangler r2 bucket create cde-arquivos --location enam
   npx wrangler r2 bucket lifecycle add cde-arquivos apagar-pendentes pendentes/ --expire-days 2
   ```

3. Em `src/infra/cloud/r2/cors.json`, ponha o endereço da Vercel, sem barra no final, e aplique:

   ```bash
   npx wrangler r2 bucket cors set cde-arquivos --file src/infra/cloud/r2/cors.json
   ```

4. Na página do R2, em **Account Details > API Tokens > Manage**, crie um token **Object Read & Write** limitado a esse bucket. A *Secret Access Key* só aparece uma vez.
5. Cadastre na Vercel, em Production, `R2_ACCOUNT_ID` e `R2_BUCKET` (config), `R2_ACCESS_KEY_ID` e `R2_SECRET_ACCESS_KEY` (secret). Publique de novo.

## 4. E-mails de convite e resumo diário

Saem do mesmo Gmail dos e-mails de login, mas enviados pelo CDE.

1. Em [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords), com a conta do Gmail do sistema, crie **outra** senha de aplicativo, só para o CDE. Assim, apagar uma não para a outra. Copie-a sem os espaços: ela não é mostrada de novo.
2. Gere o segredo da rotina diária:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

3. Cadastre na Vercel, só em Production:

   | Variável | Valor | Tipo |
   | :--- | :--- | :--- |
   | `EMAIL_SMTP_USUARIO` | O endereço do Gmail do sistema | Config |
   | `EMAIL_SMTP_SENHA` | A senha de aplicativo do passo 1 | Secret |
   | `APP_URL` | O mesmo endereço do **Site URL**, com `https://` | Config |
   | `CRON_SECRET` | O segredo do passo 2 | Secret |

   As três primeiras vão juntas: com só parte delas, a aplicação não inicia. `RESUMO_MAXIMO_POR_EXECUCAO` é opcional.
4. Publique de novo.
5. Confira o agendamento na Vercel, no projeto, em **Observability > Schedules > Cron Jobs**: `/api/rotina-diaria` deve estar na lista, uma vez por dia, às 10:00 UTC. No plano gratuito, ela roda em qualquer minuto entre 7h e 8h de Brasília. Depois da primeira execução, abra **View Logs**: o esperado é a resposta `200`.

**Não troque a senha da conta Google sem planejar.** A troca [revoga todas as senhas de aplicativo](https://support.google.com/accounts/answer/185833): param o convite, o resumo e também o **login por e-mail** (cadastro e recuperação de senha). Se precisar trocar, crie em seguida duas senhas de aplicativo novas: uma no SMTP do Supabase (seção 1) e outra em `EMAIL_SMTP_SENHA`, e publique de novo.

O Gmail aceita cerca de 500 mensagens por dia, somando login, convites e resumos.

## 5. Conferir

1. **Conta:** cadastre-se em `/cadastro` com um e-mail de fora da conta Supabase e crie a senha pelo link.
2. **Administrador:** `npm run admin:conceder -- voce@exemplo.com`, depois de confirmar o e-mail. O script usa o banco do `.env.local`.
3. **Arquivos:** crie um projeto, envie um PDF, abra a prancha e baixe-a.
4. **E-mails:** convide um endereço seu de fora do projeto. A tela diz que o e-mail foi enviado, e o link da mensagem abre o site. Veja também a caixa de spam.
5. **Baterias contra os serviços reais** (C52 e C74), com um projeto Supabase e um bucket **de teste**. Defina as variáveis `TEST_SUPABASE_*` e `TEST_R2_*` no terminal e rode:

   ```bash
   npm run test:integration -- auth-provider storage-r2
   ```

| Sintoma | Causa provável |
| :--- | :--- |
| `Variável ausente ou com valor não reconhecido` nos logs | A variável citada falta ou está no formato errado. Com o R2, preencha as quatro ou nenhuma; com os e-mails, as três ou nenhuma. `APP_URL` exige `https://` e não aceita caminho; `CRON_SECRET` exige ao menos 16 caracteres, sem espaços nem acentos |
| `ENOTFOUND` ou `ENETUNREACH` ao migrar | `DIRECT_URL` com a conexão direta; use o Session pooler |
| `password authentication failed` | Senha sem codificar, ou usuário sem o sufixo `.<ref-do-projeto>` |
| O link do e-mail abre `localhost` | Falta o **Site URL** |
| "Este link não vale mais" logo no primeiro uso | O modelo do e-mail não foi trocado |
| "O envio foi interrompido" em todo arquivo | CORS sem o endereço exato da aplicação |
| "O armazenamento recusou o arquivo" | Token sem permissão de escrita ou de outro bucket |
| "O e-mail do convite não foi enviado" ou "Falha no resumo diário" nos logs, com `EAUTH` e `535` | Senha de aplicativo errada ou revogada, ou `EMAIL_SMTP_USUARIO` de outra conta. Se o login por e-mail também parou, a senha da conta Google foi trocada |
| O mesmo, com `ETIMEDOUT`, `ESOCKET`, `EABORT` ou "prazo esgotado" | O Gmail não respondeu em 10 segundos ou a conexão caiu. O link do convite continua na tela |
| O mesmo, com `550` ou `EENVELOPE` | Destinatário recusado ou limite diário do Gmail atingido |
| O link do convite ou do resumo abre o site errado | `APP_URL` diferente do endereço publicado |
| A rotina diária responde `401` em **View Logs** | Falta `CRON_SECRET` em Production, ou ele foi cadastrado sem publicar de novo |
| A rotina diária responde `200`, mas ninguém recebe o resumo | Faltam as variáveis de e-mail, ninguém tem aviso não lido, ou a pessoa desligou o resumo em Meu perfil |
| A rotina diária não aparece em **Cron Jobs** | A versão no ar é anterior à Entrega B da F05 |

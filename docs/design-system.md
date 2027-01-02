# Design System & Guia de UI — CDE

> Contrato visual para evitar *Visual Drift* entre sessões e agentes de IA.
> Status: aprovado · 2026-12-28
> Aparência de cada tela: `docs/prototipos/estilo-a/`, as 37 telas aprovadas. Comportamento: `docs/prototipos/cde-navegavel.html`. Onde divergirem deste guia, vale o guia.

---

## 1. Direção Visual e Densidade

- **Kit base:** `shadcn/ui`. Instalar primitivas sempre com `npx shadcn@latest add <comp>`.
- **Referências:** Trimble Modus 2.0 para cores, tipografia e densidade; ConstruCode para a organização das telas de documentos (árvore de pastas, lista e fila de aprovação).
- **Limite da referência:** os valores marcados com **M** vêm do pacote público `@trimble-oss/moduswebcomponents` (1.26.0, licença MIT). Não instalar o pacote nem usar logotipos, nomes ou ícones de marca da Trimble ou da ConstruCode.
- **Composição:** página cinza-clara, conteúdo em cartões brancos com sombra leve, barra superior e menu brancos. O azul marca onde se está e a ação principal; o amarelo, só o que espera pela pessoa.
- **Tema:** somente claro no MVP. Todas as cores passam por variáveis, para permitir o escuro depois.

| Elemento | Valor |
| :--- | :--- |
| Fonte da interface | Open Sans (M), via `next/font` |
| Fonte de códigos | JetBrains Mono, via `next/font` |
| Texto padrão | 14 px (M); secundário 13 px. Título de página 24 px, de painel 18 px e de cartão 16 px, todos em negrito; nas telas de conta, 20 px; na barra compacta da Página do documento, 16 px no desktop e 18 px abaixo de 768 px. Rótulos em semibold |
| Linha de tabela | No mínimo 48 px, e mais quando o texto ocupa duas linhas; 44 px em grades de marcar. Cabeçalho branco de 44 px, fixo no topo |
| Controles | 40 px de altura; 44 px abaixo de 768 px. Na barra compacta e nos controles flutuantes da Página do documento, 32 a 36 px a partir de 768 px (44 px abaixo de 768 px), e 24 px nos micro-controles da linha do código (copiar código e atalho de fases) no desktop. Sugestões em lista, 32 px |
| Botões | Principal em azul cheio, que escurece com o mouse; secundário com contorno e texto azuis; destrutivo com contorno e texto vermelhos |
| Raio | 16 px em cartões; 8 px em controles, avisos, menus e itens do menu lateral; 4 px em badges. Sem badges em pílula; só contadores e as iniciais da conta são redondos |
| Espaçamento | Escala de 4 px; 16 px entre cartões e nas laterais das células; 20 px dentro dos cartões (16 px abaixo de 768 px). O cartão das telas de conta tem 32 px (24 px no celular) |
| Sombra | `shadow-cartao` nos cartões e `shadow-barra` nas barras; mais forte só em elementos flutuantes. Cartão não tem borda |

**Tipografia técnica**
- `font-mono`: códigos de documento, `RXX`, versão e hash.
- `tabular-nums`: datas, tamanhos e contadores.
- Código de documento nunca quebra linha. Se faltar espaço, corta no **início**, porque o final o distingue. Em Enviar, o nome do arquivo sem espaços também não quebra a partir de 768 px, até 320 px de largura: a coluna cede a ele o espaço de que precisa.
- Datas em `dd/mm/aaaa hh:mm`, no horário de Brasília; o tempo relativo só complementa.

---

## 2. Tokens Semânticos (`src/app/globals.css`)

> **Proibido** usar cores da paleta do Tailwind (`bg-green-500`) ou hexadecimais em componentes.

### Base

| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--background` | `#f1f1f6` | Fundo da página; campo somente leitura |
| `--card` | `#ffffff` (M) | Cartões, barra superior, menu, campos |
| `--surface` | `#f5f5f8` (M) | Linha ou botão sob o mouse |
| `--border` | `#cbcdd6` (M) | Linha das abas e do cabeçalho de tabela |
| `--divider` | `#e9eaf0` (M) | Divisória entre linhas; carregamento |
| `--input` | `#6a6e79` (M) | Contorno de campos |
| `--foreground` | `#171c1e` (M) | Texto |
| `--muted-foreground` | `#585c65` (M) | Texto secundário |
| `--primary` | `#0063a3` (M) | Ação principal, item atual do menu, links, foco |
| `--primary-strong` | `#0e416c` (M) | Botão principal sob o mouse, iniciais da conta, número do RFI |
| `--selected` | `#dcedf9` (M) | Avisos informativos e linha selecionada, esta com barra de 3 px em `--primary` à esquerda. Dentro da linha, os badges ganham contorno de 1 px na cor do texto, porque o de `COMPARTILHADO` tem o mesmo fundo |
| `--highlight` | `#fbad26` (M) | Só contadores e etiquetas do que espera pela pessoa, com texto em `--highlight-foreground` `#171c1e` |
| `--destructive` | `#ab1f26` (M) | Devolver, erros |

### Estados de domínio

| Estado | Fundo | Texto | Contraste | Ícone (`lucide`) | Componente |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `WIP` | `--status-wip-bg` `#fff5e4` | `--status-wip-fg` `#7a4b00` | 6,9:1 | `PencilRuler` | `<RevisionStatusBadge />` |
| `COMPARTILHADO` | `--status-compartilhado-bg` `#dcedf9` | `--status-compartilhado-fg` `#0e416c` | 8,8:1 | `Users` | `<RevisionStatusBadge />` |
| `PUBLICADO` | `--status-publicado-bg` `#e0eccf` | `--status-publicado-fg` `#006638` | 5,8:1 | `CircleCheck` | `<RevisionStatusBadge />` |
| `ARQUIVADO` | `--status-arquivado-bg` `#e9eaf0` | `--status-arquivado-fg` `#464b52` | 7,3:1 | `Archive` | `<RevisionStatusBadge />` |

- **Pendente de aprovação** não é estado: mantém o badge atual, com contorno `--primary`, e ao lado dele vem "esperando decisão", com o ícone `Clock` e sem fundo. Em coluna estreita, o relógio e o texto passam juntos para a linha de baixo, e o badge continua com uma só.
- **Vigência** usa `<VigenciaBadge />`, só texto, sem fundo nem ícone, para não competir com o estado: "Vigente" em `--status-publicado-fg`; "Substituída" em `--muted-foreground`, com link para a atual no inspetor e na página do documento.
- **Com ressalvas** não é estado: o badge continua "Publicado", e `<RessalvaAviso />` mostra "Com ressalvas" com o ícone `TriangleAlert` em `--status-wip-fg`, ao lado do título.
- **Devolvida** não é estado: o badge continua "WIP", e a etiqueta "Devolvida", com o ícone `Undo2`, vem ao lado do título ou do badge, com o par de erro da validação.
- **Status de apontamento** usa `<ApontamentoStatusBadge />`, só com contorno, para não se confundir com o estado da revisão. Em RFI, `RESOLVIDO` aparece como "Respondido".
- **Interno** é uma etiqueta com o par do `WIP`; **número do RFI** é uma etiqueta em `--primary-strong` com texto branco.
- **Validação** (envio e nomenclatura) usa `--validation-error-bg` `#fbe3e5` com `--validation-error-fg` `#9f1520`, e o par do `WIP` para avisos. O que foi recusado tem sempre o fundo de erro, para chamar mais atenção que os avisos.
- Cor nunca é o único sinal: todo badge tem texto.

### Gráficos

Os fundos dos badges são claros demais para barras e linhas. Os gráficos usam estes tokens, sempre com o mesmo significado:

| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--chart-publicado` | `#197a50` | Documentos publicados |
| `--chart-compartilhado` | `#0063a3` | Documentos compartilhados |
| `--chart-wip` | `#e8950c` | Documentos só em WIP |
| `--chart-criado` | `#0063a3` | Apontamentos criados |
| `--chart-encerrado` | `#e07b00` | Apontamentos encerrados |
| `--chart-vencido` | `#c8102e` | Apontamentos vencidos |
| `--chart-no-prazo` | `#3d8fd1` | Apontamentos no prazo |
| `--chart-neutro` | `#0063a3` | Série única sem estado associado |

- As combinações usadas juntas (publicado, compartilhado e WIP; criado e encerrado; vencido e no prazo) foram validadas para daltonismo. `--chart-wip` e `--chart-encerrado` ficam abaixo de 3:1 no branco: por isso, os valores aparecem escritos. Nova combinação exige nova validação.
- Um só eixo de valores por gráfico; sem pizza, rosca ou 3D. Barras de até 24 px, com 2 px entre segmentos.
- Todo gráfico com duas ou mais séries tem legenda; todos têm valor ao passar o mouse ou focar pelo teclado e a opção "Ver em tabela".

---

## 3. App Shell e Telas

```text
┌──────────────────────────────────────────────────────────────┐
│ ☰ CDE Projeto ▾  Buscar código ou título      Avisos   Conta │ 56 px
├────┬─────────────────────────────────────────────────────────┤
│Menu│ Título da página                          Ação principal│
│64px│ ╭──────────╮ ╭──────────────────────────╮ ╭────────────╮│
│    │ │ Pastas   │ │ Tabela (rola por dentro) │ │ Inspetor   ││
│    │ │ 240 px   │ │                          │ │ 360 a 420  ││
│    │ │ recolhe  │ │ Rodapé: total e páginas  │ │ abre ao    ││
│    │ ╰──────────╯ ╰──────────────────────────╯ │ selecionar ││
│    │                                           ╰────────────╯│
└────┴─────────────────────────────────────────────────────────┘
```

- **Menu lateral:** os itens de cada papel estão no PRD, seção 3, e o servidor envia só os permitidos. Aprovações, Apontamentos e RFIs mostram quantos itens esperam pela pessoa. Os contadores usam `--highlight`, em um círculo sobre o ícone, ou ao fim da linha com o menu aberto; acima de 99, "99+"; sem nada a esperar, não aparecem. O item atual tem fundo `--primary` e texto branco; na barra inferior do celular, fundo `--selected`, texto azul e barra de 3 px em cima.
- **Abrir e fechar o menu:** o botão sanduíche é o primeiro item da barra superior. Fechado, o menu tem 64 px e só ícones, com o nome no *tooltip*; aberto, 240 px, com ícone e nome. O ícone não muda de lugar.

  | Largura da tela | Menu |
  | :--- | :--- |
  | 1200 px ou mais | Aberto, empurra o conteúdo. A escolha da pessoa é lembrada; na primeira vez, vem fechado |
  | 768 a 1199 px | Sempre começa fechado. Aberto, cobre o conteúdo e fecha com Esc, clique fora ou escolha de um item |
  | Abaixo de 768 px | Barra inferior com ícone e texto, sem sanduíche; a largura se distribui proporcionalmente aos rótulos para caber a partir de 360 px sem cortar texto nem gerar rolagem horizontal |

- **Largura do conteúdo:** nada de conteúdo estreito encostado à esquerda com o resto da tela vazio.
  - *Tabelas e listas:* largura toda, dentro de um cartão.
  - *Painel lateral:* outro cartão, ao lado da lista, com 360 px; 420 px a partir de 1200 px.
  - *Formulários:* coluna de até 640 px, no centro da área de trabalho.
  - *Meus projetos em cartões:* até 1200 px, no centro, com três colunas.
  - *Edição com lateral* (Nomenclatura, Pastas): até 1200 px, no centro. A lateral fica sempre à vista e, se não couber na tela, rola sozinha.
  - *Margem lateral:* 24 px; abaixo de 768 px, 16 px. Título, linha das abas e cartões começam na mesma linha vertical; só as colunas centrais fogem disso. A ação principal da lista fica à direita, acima do cartão.
- **Painel de edição:** abre no que a pessoa veio ver ou mudar. Excluir, remover e cancelar vêm depois do formulário, separados por uma divisória, e a confirmação aparece ali mesmo (`Confirmacao`), sem diálogo. O que só muda um rascunho ainda não salvo não pede confirmação.
- **Cartões:** cada grupo de campos de uma tela de edição tem o seu, com título. Cartão não contém outro cartão nem caixa com borda; dentro dele, separa-se com espaço ou divisória. Vale também para a confirmação e os formulários curtos que abrem no painel: título, texto, campos e, em uma linha só, o botão da ação e "Voltar".
- **Botão de enviar formulário:** tem a largura do texto e fica à esquerda. Nas telas de conta e abaixo de 768 px, ocupa a largura toda. Em Nomenclatura e Pastas, que são longas, continua visível durante a rolagem, a partir de 768 px. O que só testa ou confere é secundário.
- **Abas:** quando não cabem, rolam, e a atual sempre aparece.
- **Pastas:** "Todos os documentos" no topo; depois, uma pasta por estado que a pessoa vê, com o ícone e a cor do estado. Dentro, ícone cheio nos níveis gerais e contornado nas subpastas. Para o projetista, a pasta de WIP se chama "WIP da minha equipe", salvo se ele tiver recebido acesso ao de outra. Quem só vê um estado não vê esse nível.
- **Avisos:** sino à esquerda da conta, só dentro de um projeto. É um link para a página Avisos, com o contador de não lidos daquele projeto, no mesmo desenho dos contadores do menu, e o nome "Avisos, 3 não lidos". Cabe na barra a partir de 360 px. Atualiza a cada navegação.
- **Conta:** iniciais, nome e papel no projeto, sempre com seta. No celular, só as iniciais e a seta. O menu traz Meus projetos, Meu perfil e senha, Avisos por e-mail e Sair.
- **URL como estado:** `?estado=&disciplina=&fase=&pasta=&q=&pedido=&doc=` em Documentos, `?rev=&aba=&apontamento=` na página do documento, `?aba=&disciplina=&item=&pagina=` em Aprovações, `?filtro=&pagina=` em Avisos e `?visao=&status=&disciplina=&prioridade=&responsavel=&visibilidade=&vinculo=&q=&apontamento=&pagina=` em Apontamentos. Recarregar ou compartilhar o endereço reproduz a tela.

| Tela | Rota | Layout | Feature |
| :--- | :--- | :--- | :--- |
| Entrar, criar conta, criar a senha pelo link do e-mail, recuperar senha e aceitar convite | `/entrar`, `/cadastro`, `/confirmar`, `/recuperar`, `/convite/[token]` | Cartão central de até 420 px, com "CDE" acima, sem shell | F00 |
| Meus projetos | `/projetos` | Um cartão por projeto: desenho decorativo, nome, código, seu papel e, a partir da F03, o que espera por você. O administrador geral vê todos em tabela, com "Novo projeto" | F00 |
| Meu perfil | `/perfil` | Cartões "Seus dados", "Senha" e, a partir da F05, "Avisos por e-mail" | F00, F05 |
| **Painel** | `/p/[projetoId]/painel` | Indicadores + gráficos em cartões; tela inicial da coordenação | F07 |
| **Documentos** | `/p/[projetoId]/documentos` | Pastas + tabela + inspetor | F02 |
| **Página do documento** | `/p/[projetoId]/documentos/[documentoId]` | Prancha + painel com abas | F02 |
| Fases e estados | `/p/[projetoId]/documentos/[documentoId]/fases` | Tabela fase × estado, com explicação | F02 |
| **Enviar** | `/p/[projetoId]/enviar` | Página inteira: área de soltar + tabela de conferência | F02 |
| **Aprovações** | `/p/[projetoId]/aprovacoes` | Lista (45%) + mesa de decisão (55%) | F03 |
| Apontamentos | `/p/[projetoId]/apontamentos` | Cards, tabela ou Kanban + inspetor | F04 |
| Avisos | `/p/[projetoId]/avisos` | Lista em cartão, separada por dia | F05 |
| RFIs (obra) | `/p/[projetoId]/rfis` | A mesma tela, só com RFIs | F08 |
| Auditoria | `/p/[projetoId]/auditoria` | Tabela com filtros | F03 |
| Configurações | `/p/[projetoId]/configuracoes/*` | Abas: Projeto, Disciplinas, Equipes, Membros, Permissões, Nomenclatura, Pastas | F00, F01 |
| Verificar arquivo | `/p/[projetoId]/verificar` | Área de soltar + resultado | F06 |
| Link permanente | `/d/[documentoId]` | Redireciona para o documento | F06 |

### Telas principais

**Documentos.** Uma linha por documento: código, título, revisão, estado, vigência, formatos, equipe (a da disciplina), data. Se houver WIP mais novo visível, a linha mostra o aviso `R02 em WIP` ao lado do título. Dentro de uma pasta de estado, a linha mostra a revisão daquele estado, e a coluna Estado dá lugar a "Em outros estados" (ex.: "R03 Compartilhado"). Se faltar largura, saem nesta ordem: equipe, formatos, vigência e revisão; as duas últimas passam para a coluna Estado, e o inspetor mostra tudo. Com o inspetor aberto, ocultam-se formatos, equipe e data. O inspetor tem as abas Detalhes, Revisões e Apontamentos (RFIs, para a obra), com as ações fixas no topo; abaixo de 1024 px, elas rolam com o conteúdo, para não tomarem a tela. A principal é "Abrir". Se a revisão tem ressalvas, o texto aparece acima do botão de baixar, também no celular.

Ao abrir uma pasta, as subpastas vêm primeiro, com a contagem de documentos por estado, e depois os documentos soltos.

**Acesso à pasta.** Painel lateral aberto pela coordenação em uma disciplina, fase ou subpasta. Mostra, nesta ordem: o que cada papel já vê, quem recebeu liberação (o que vê a mais e até quando) e o formulário de nova liberação. Ao mover um documento, o retorno diz quem ganha e quem perde acesso.

**Página do documento.** Cabeçalho em faixa única compacta no desktop (`56 px`), com voltar para a pasta, código e atalho em menu das outras fases da mesma prancha (abaixo de 768 px, as fases continuam em cartão abaixo da prancha), título compacto, seletor de revisão, estado, vigência, botão único de baixar (que abre o menu de formatos quando houver mais de um), ações de fluxo/overflow e botão para recolher o painel lateral. Quando há ressalvas, uma faixa compacta de destaque aparece no topo do cabeçalho, **acima do botão de baixar**, tanto no desktop quanto no celular (com opção de expandir textos longos). A prancha ocupa a esquerda com controles flutuantes de zoom, ajustar e tela cheia sobre a área do desenho; o painel de 420 px à direita (recolhível no desktop; reabre automaticamente ao iniciar um formulário) tem as abas Apontamentos (RFIs, para a obra; ausente para o leitor), Revisões e Histórico. O alerta de apontamentos em aberto (para quem decide) e o que mudou na revisão ficam acima das abas. Formulários abrem no próprio painel, sem cobrir a prancha. Na F04, os apontamentos com ponto marcado aparecem sobre ela; marca e item da aba Apontamentos se destacam juntos. Marcar é opcional: pavimento e local em texto bastam, também para quem usa só o teclado.

**Pedir aprovação.** Formulário no painel: o que mudou (opcional), com o aviso de quem lerá o texto. Na F04, também um bloco por apontamento em aberto, com título, quem vê e o destino. Ao escolher "Liberar para equipes", abre o seletor de equipes (todas ou equipes escolhidas) e "Quem deve resolver". O texto diz que nada ali impede o pedido e que os destinos escolhidos só são aplicados quando a coordenação aprovar. Com o pedido pendente, o envio aparece bloqueado, com o motivo, e há "Cancelar pedido".

**Fases e estados.** Uma linha por fase e uma coluna por estado, com a revisão que a pessoa pode ver em cada cruzamento, o que "Publicado" quer dizer naquela fase e se a obra a recebe. Fase não prevista para a disciplina aparece em cinza, e cruzamento vazio, com travessão cinza.

**Enviar.** Uma linha por arquivo, com uma coluna por campo do nome. Célula inválida vira seletor com os códigos do projeto; a mensagem aparece abaixo do valor. O topo resume ("18 prontos, 3 com problema") e o botão envia só os prontos; sem nenhum, ele não aparece. A Situação, sempre à vista, diz quais colunas corrigir; só enquanto houver coluna escondida atrás dela, a borda esquerda ganha uma sombra, dentro da própria coluna e nunca sobre o que está à vista. Cada linha tem progresso e "Tentar de novo" próprios. Ao lado do botão, "Pedir aprovação" vale para o lote inteiro e vem sempre marcado. Sai um só pedido por documento, depois do último arquivo dele; enquanto falta algum, as linhas recebidas dizem o que esperam. Se só o pedido falha, a linha oferece "Pedir de novo". Com a opção marcada, "O que mudou" é um só por documento e avisa quem o lerá.

**Aprovações.** Duas abas: Pedidos, a fila, e Publicar, as compartilhadas do projeto. As duas são as mesmas para todos os coordenadores, e o contador do menu conta só os pedidos. A mesa mostra revisão, arquivos, quem pediu e quando, link para a revisão que está valendo, o que mudou, a devolução anterior, quem passará a ver a revisão, o aviso de conteúdo da própria pessoa e, na F04, os apontamentos em aberto, dizendo que eles não impedem a decisão. Em Pedidos, "Aprovar" é primário, e "Devolver" abre o campo de motivo no próprio painel. Em Publicar, "Publicar" é primário, e "Publicar com ressalvas" abre um campo obrigatório e avisa que o texto aparece junto da prancha; se há revisão mais nova a caminho, a lista, a mesa e a confirmação avisam. Na seleção múltipla, a mesa vira resumo do lote. Depois de decidir, abre o próximo item. Protótipo: `docs/prototipos/aprovacoes.html`.

A mesa segue esta ordem: avisos, prancha, "Se aprovar" ou "Se publicar" com quem passa a ver, devolução anterior, o que mudou e, por último, os dados de lugar e os arquivos. "Aprovar" decide sem confirmação; por isso, a partir de 1280 x 800 e com textos curtos, tudo até o que mudou aparece sem rolar. A prancha tem 26% da altura da tela, de 176 a 320 px, com controles flutuantes de zoom e tela cheia sobre o desenho; quem quiser vê-la com o histórico completo abre a página do documento. Se há conteúdo abaixo do que se vê, "Mais abaixo" aparece sobre o fim da área e some ao chegar lá. Sem o sinal, o último item fica a pelo menos 12 px da divisória do rodapé.

Na mesa, as ações ficam no rodapé, sempre à vista, e os formulários tomam o lugar delas, para a prancha continuar acima. A prancha só começa a carregar meio segundo depois de a pessoa parar em um item, e fecha quando ela passa a outro. "Publicar" e as decisões em lote confirmam em `AlertDialog`, que abre com o foco em "Voltar". A lista tem uma caixa de seleção por linha; com alguma marcada, uma barra acima dela diz quantas são, com o nome do que se marca ("3 pedidos selecionados", "4 revisões selecionadas", como no resumo do lote), e oferece "Ver resumo" e "Limpar seleção". Abrir um item não perde a seleção. Depois do lote, o resultado fica na mesa até a pessoa o dispensar: quantos passaram e o motivo de cada recusa. Abaixo de 1024 px, a mesa toma o lugar da lista, em vez de um `Sheet`, porque a confirmação já é um diálogo.

**Apontamentos.** Um controle no topo alterna entre **cards** (padrão), **tabela** e **Kanban** (colunas por status); a escolha é lembrada no navegador e refletida na URL (`?visao=`), compartilhando os mesmos filtros (status, **disciplina**, prioridade, responsável, visibilidade, com ou sem prancha e busca) e a mesma ordenação. O card mostra a primeira imagem, a quantidade de imagens, disciplina, título, documento (ou indicação de avulso), pavimento, responsável, prioridade, prazo e status; sem imagem, o espaço diz "Sem imagem". A tabela troca a miniatura pela contagem e, quando falta largura abaixo de 1280 px, oculta anexos, prioridade e pavimento nesta ordem (o inspetor continua mostrando tudo). No Kanban, arrastar ou mover por teclado/menu respeita `allowedActions` e só muda o card de coluna após resposta do servidor (no filtro padrão "Em aberto", exibe Aberto, Em andamento e Resolvido; Encerrado aparece quando o filtro inclui encerrados). Em qualquer visualização, o clique abre o inspetor com a imagem grande, as miniaturas (com opção de anexar ou remover imagem enquanto não encerrado), a descrição, o vínculo de prancha (com opção de vincular prancha posterior em apontamentos avulsos) e as ações; clicar na imagem a amplia em lightbox navegável pelas setas do teclado. Prioridade é texto, sem cor própria, para não competir com o prazo vencido.

O detalhe sempre tem a linha "Quem vê" e, para a equipe da disciplina e a coordenação (fora de `WIP` e enquanto não encerrado), o seletor de equipes visíveis (`SeletorDeEquipesVisiveis`, permitindo alternar entre Interno, Equipes escolhidas e Todas as equipes). O formulário suporta modo avulso (disciplina obrigatória) ou ligado a prancha (documento e revisão, com visibilidade travada em Interno quando em `WIP`), seguindo esta ordem: disciplina / documento e revisão, quem vê, imagens, título, descrição, pavimento e local, responsável, prazo e prioridade, documento relacionado. O botão secundário é "Criar e adicionar outro". Itens resolvidos ou encerrados têm o botão "Reabrir".

**Avisos.** Filtro "Não lidos" e "Todos", do mais novo ao mais antigo, com um título por dia e 20 avisos por página. Cada um diz o que houve, quem fez e há quanto tempo, e leva ao item. O não lido tem texto em negrito e um ponto em `--primary`, para não depender só da cor. Com mais de um item, o aviso se expande e mostra um link por item; os de mesmo horário seguem a ordem do código. Abaixo de 768 px, o rodapé rola com a lista, para ela não parecer acabar antes do fim; sem avisos, não há rodapé. "Marcar todos como lidos" é ação secundária. "Ainda não há avisos" e "nenhum não lido" são textos diferentes. O texto diz "aviso", nunca "notificação" nem "alerta".

**RFIs.** Usam os mesmos cards, com o número na imagem e "Serviço parado" em destaque. O detalhe mostra a conversa: pergunta, resposta com barra lateral em `--primary` e novas dúvidas, e uma frase com o próximo passo. O campo de resposta avisa que a obra verá o texto e o nome. O formulário da obra é curto: fotos, pergunta, detalhes, pavimento e local, prazo da resposta e "O serviço está parado?".

**Painel.** Filtros de período e disciplina no topo; quatro indicadores; apontamentos por semana e em aberto por disciplina; documentos por estado, pedidos devolvidos e os pedidos mais antigos. Cada cartão diz se mostra "Hoje" ou o período. Referência: `docs/prototipos/painel-coordenacao.html`. Até a F07 existir, a coordenação entra em Documentos.

**Configurações.** Disciplinas, Equipes e Membros usam lista + painel lateral. Disciplinas permite cadastrar várias de uma vez, com sugestões, e avisa quais estão sem equipe. O convite resume em frases o que a pessoa poderá fazer. Depois de criado, o painel diz se o e-mail foi enviado, com o fundo de aviso quando não foi, e o link aparece uma única vez, com o botão de copiar; para vê-lo de novo, gera-se outro. Permissões é só consulta, porque os papéis são fixos. O administrador geral que não é membro só vê, no projeto, as abas Projeto, Equipes e Membros. Nomenclatura mostra o nome em campos clicáveis, que se arrastam para mudar a ordem; abaixo, só os ajustes do campo aberto; ao lado, um exemplo e o teste de nome. Um só botão, com menu, acrescenta campos. Pastas tem a ordem dos níveis, a grade disciplina × fase, as fases que a obra recebe e a prévia da árvore.

### Telas estreitas
Obra e cliente consultam pelo celular. **Entrar, criar conta e aceitar convite, Meus projetos, Documentos, Página do documento, Avisos, RFIs, Verificar arquivo e Link permanente** funcionam a partir de 360 px: tabela vira lista, pastas, filtros e inspetor abrem em `Sheet`. Na página do documento, a prancha tem a altura da folha, até 60% da tela; depois dela vêm as fases, com título, e o painel. Ela some enquanto se preenche um formulário. No RFI, "Tirar foto" abre a câmera. As demais são projetadas para 1280 px ou mais.

---

## 4. Componentes de Domínio (`src/components/domain/`)

| Componente | Responsabilidade |
| :--- | :--- |
| `RevisionStatusBadge`, `VigenciaBadge`, `RessalvaAviso`, `ApontamentoStatusBadge` | Únicos lugares que ligam estado a cor |
| `CodigoDocumento` | Código em `font-mono`, com corte no início e botão de copiar |
| `DataTable` | Base única de todas as tabelas: cabeçalho fixo, seleção, ordenação e os 4 estados |
| `ArvorePastas` | Árvore com contagens calculadas no servidor; usada em Documentos e na prévia de Configurações |
| `AppShell`, `RailMenu` | Barra superior, sanduíche e menu lateral |
| `Cartao`, `TituloDoCartao`, `TituloDaPagina` | Superfície branca e títulos; nenhuma tela refaz essas classes |
| `ColunaCentral` | Área com rolagem que centraliza formulários e telas de edição |
| `ListaComPainel` | Título e ação, a lista no seu cartão e o painel ao lado |
| `Abas` | Abas de uma tela, com a atual sempre à vista |
| `UserMenu` | Menu da conta na barra superior |
| `SinoDeAvisos` | Link da barra superior com o contador de não lidos |
| `ListaDeAvisos` | Avisos por dia, com grupos que se expandem e a marca de não lido |
| `InspectorPanel` | Cartão ao lado da lista; vira `Sheet` em telas estreitas |
| `Confirmacao` | Confirma, no próprio painel, o que não tem volta |
| `ConfirmacaoEmDialogo` | A mesma confirmação em `AlertDialog`, só para publicar e decidir em lote |
| `ActionBar` | Desenha os botões a partir de `allowedActions`, com a falha da ação junto deles |
| `FileDropzone` | Área de soltar, usada em Enviar e Verificar arquivo |
| `IndicadorCard`, `GraficoCard` | Cartões do Painel; o segundo traz título, período, legenda e "Ver em tabela" |
| `HistoricoRevisoes` | Uma linha por revisão, com um só botão de baixar, que abre a escolha do formato. Versões e arquivadas ficam recolhidas; "Retomar" fica no menu da revisão. Protótipo: `docs/prototipos/revisoes-e-versoes.html` |
| `PranchaViewer` | Visualizador de prancha com controles flutuantes (zoom, ajustar e tela cheia), aviso se passar 15 segundos sem avançar (com "Tentar de novo" e baixar) e base para seletor de formato (PDF / DWG 2D) e marcas da F04; sem formato visualizável, mostra os dados do arquivo e o botão de baixar |
| `FasesDaPrancha` | Atalhos para a mesma prancha em outras fases visíveis (em menu compacto no cabeçalho do desktop e em cartão no celular) |
| `ApontamentoCard`, `ApontamentoDetalhe`, `ApontamentoForm`, `SeletorDeEquipesVisiveis`, `GaleriaDeImagens`, `KanbanApontamentos` | Servem a apontamentos (cards, tabela, Kanban, detalhe, galeria com lightbox e gestão de equipes visíveis) e RFIs; o tipo define os campos |
| `AcessoPastaPanel` | Quem vê a pasta e novas liberações |

Antes de criar um componente, verificar se um destes atende.

---

## 5. Contratos Obrigatórios de Comportamento

1. **Zero permissão no JSX:** cada item vem do servidor com `allowedActions` (ex.: `{ pedirAprovacao: true, baixar: true }`). Ação não permitida **não aparece**. Ação permitida, mas bloqueada no momento, aparece desabilitada com o motivo. Com mais de um motivo à vista, cada um começa pelo nome da ação ("Mover: ..."). Na página do documento, o motivo fica abaixo do próprio botão bloqueado, e nunca sob um que está ativo.
2. **Quatro estados por tela de dados:**
   - *Loading:* `Skeleton` com a altura das linhas reais, o alinhamento das colunas e o lugar das abas e das caixas de seleção: nada se move quando a lista chega.
   - *Empty:* diferencia "ainda não há nada" (com a próxima ação) de "nenhum resultado para o filtro" (com "Limpar filtros").
   - *Error:* diz o que houve e oferece "Tentar de novo"; preserva o que foi digitado e o título da página.
   - *Populated.*
3. **Nada de insinuar o oculto:** contagens, vazios e erros nunca revelam WIP de outra equipe. Item fora do alcance usa a mesma tela "Não encontrado" de um inexistente. Sem itens de menu com cadeado e sem avisos como "2 arquivos ocultos".
4. **Sem modais empilhados:** detalhes no inspetor; `AlertDialog` só para confirmar publicação e decisões em lote.
5. **Retorno das ações:** sucesso em *toast*, que nunca tira o foco do campo em uso; erro junto do elemento que falhou. Estados de revisão só mudam na tela após a resposta do servidor.
6. **Acessibilidade:** contraste mínimo de 4,5:1 no texto e 3:1 em contornos de campos; foco visível; tabelas e fila de aprovação navegáveis por teclado; botões só com ícone têm `aria-label`. O Esc fecha painéis, mas não descarta texto digitado: enquanto houver, só "Voltar" e "Fechar" o fazem.

---

## 6. Textos da Interface

- Português do Brasil, frases curtas, botões com verbo: "Enviar 18 arquivos", "Aprovar", "Devolver". O que só abre um formulário pode ser "Novo projeto" ou "Nova equipe"; o botão que grava tem sempre o verbo.
- Na tela: "Em elaboração (WIP)" na primeira menção e "WIP" nos badges; "Compartilhado", "Publicado", "Arquivado".
- Um termo por conceito: **enviar** (arquivo ao CDE), **pedir aprovação**, **devolver** (nunca "rejeitar"), **publicar** (a coordenação, sem pedido), **apontamento** (nunca "issue"), **RFI** (só a pergunta da obra), **interno** e **levar para as equipes** (visibilidade do apontamento), **liberar acesso** (nunca "dar permissão").
- Erro de nome aponta o campo e a saída: "Disciplina `ARQT` não existe neste projeto. Escolha um código da lista."

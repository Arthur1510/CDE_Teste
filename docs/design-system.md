# Design System & Guia de UI — CDE

> Contrato visual para evitar *Visual Drift* entre sessões e agentes de IA.
> Status: aprovado · 2026-12-28
> Referência navegável das telas: `docs/prototipos/cde-navegavel.html`. Onde ela divergir deste guia, vale o guia.

---

## 1. Direção Visual e Densidade

- **Kit base:** `shadcn/ui`. Instalar primitivas sempre com `npx shadcn@latest add <comp>`.
- **Referências:** Trimble Modus 2.0 para cores, tipografia e densidade; ConstruCode para a organização das telas de documentos (árvore de pastas, lista e fila de aprovação).
- **Limite da referência:** os valores marcados com **M** vêm do pacote público `@trimble-oss/moduswebcomponents` (1.26.0, licença MIT). Não instalar o pacote nem usar logotipos, nomes ou ícones de marca da Trimble ou da ConstruCode.
- **Desvios conscientes do Modus:** a barra superior e o menu fechado têm 48 px (lá, 56 e 64 px), para sobrar tela às tabelas e pranchas.
- **Tema:** somente claro no MVP. Todas as cores passam por variáveis, para permitir o escuro depois.

| Elemento | Valor |
| :--- | :--- |
| Fonte da interface | Open Sans (M), via `next/font` |
| Fonte de códigos | JetBrains Mono, via `next/font` |
| Texto padrão | 14 px (M); secundário 12 px (M); título de página 18 px semibold |
| Linha de tabela | 36 px; cabeçalho de 32 px, fixo no topo |
| Controles | 32 px de altura; 28 px dentro de tabelas |
| Raio | 6 px em controles; 4 px em badges; 10 px em cartões, avisos, menus e diálogos. Tabelas, barra superior e painéis encostados na borda são retos. Sem badges em pílula |
| Espaçamento | Escala de 4 px; 12 px de respiro lateral nas células |
| Sombra | Só em elementos flutuantes; painéis fixos usam borda de 1 px |

**Tipografia técnica**
- `font-mono`: códigos de documento, `RXX`, versão interna e hash.
- `tabular-nums`: datas, tamanhos e contadores.
- Código de documento nunca quebra linha. Se faltar espaço, corta no **início**, porque o final o distingue.
- Datas em `dd/mm/aaaa hh:mm`, no horário de Brasília; o tempo relativo só complementa.

---

## 2. Tokens Semânticos (`src/app/globals.css`)

> **Proibido** usar cores da paleta do Tailwind (`bg-green-500`) ou hexadecimais em componentes.

### Base

| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--background` | `#ffffff` (M) | Área de trabalho |
| `--surface` | `#f5f5f8` (M) | Cabeçalho de tabela, painel de filtros |
| `--border` | `#cbcdd6` (M) | Divisórias |
| `--input` | `#7d808d` (M) | Contorno de campos |
| `--foreground` | `#171c1e` (M) | Texto |
| `--muted-foreground` | `#585c65` (M) | Texto secundário |
| `--primary` | `#0063a3` (M) | Ação principal, links, foco |
| `--selected` | `#eff6fb` | Linha selecionada, sempre com barra de 3 px em `--primary` à esquerda. Mais claro que o fundo de `COMPARTILHADO`, para o badge continuar visível |
| `--shell` | `#252a2e` (M) | Barra superior |
| `--destructive` | `#ab1f26` (M) | Devolver, erros |

### Estados de domínio

| Estado | Fundo | Texto | Contraste | Ícone (`lucide`) | Componente |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `WIP` | `--status-wip-bg` `#fff5e4` | `--status-wip-fg` `#7a4b00` | 6,9:1 | `PencilRuler` | `<RevisionStatusBadge />` |
| `COMPARTILHADO` | `--status-compartilhado-bg` `#dcedf9` | `--status-compartilhado-fg` `#0e416c` | 8,8:1 | `Users` | `<RevisionStatusBadge />` |
| `PUBLICADO` | `--status-publicado-bg` `#e0eccf` | `--status-publicado-fg` `#006638` | 5,8:1 | `CircleCheck` | `<RevisionStatusBadge />` |
| `ARQUIVADO` | `--status-arquivado-bg` `#e9eaf0` | `--status-arquivado-fg` `#464b52` | 7,3:1 | `Archive` | `<RevisionStatusBadge />` |

- **Pendente de aprovação** não é estado: mantém o badge atual e ganha o ícone `Clock`, com contorno `--primary`.
- **Vigência** usa `<VigenciaBadge />`, só texto e sem fundo, para não competir com o estado: "Vigente" em `--status-publicado-fg`; "Substituída" em `--muted-foreground`, com link para a atual.
- **Com ressalvas** não é estado: o badge continua "Publicado", e `<RessalvaAviso />` mostra "Com ressalvas" com o ícone `TriangleAlert` em `--status-wip-fg`, ao lado do título.
- **Status de apontamento** usa `<ApontamentoStatusBadge />`, só com contorno, para não se confundir com o estado da revisão. Em RFI, `RESOLVIDO` aparece como "Respondido".
- **Interno** é uma etiqueta com o par do `WIP`; **número do RFI** é uma etiqueta em `--shell` com texto branco.
- **Validação** (envio e nomenclatura) usa `--validation-error-bg` `#fbd4d7` com `--validation-error-fg` `#8f1820`, e o par do `WIP` para avisos.
- Cor nunca é o único sinal: todo badge tem texto.

### Gráficos

Os fundos dos badges são claros demais para barras e linhas. Os gráficos usam estes tokens, sempre com o mesmo significado:

| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--chart-wip` | `#b87400` | Documentos em WIP |
| `--chart-compartilhado` | `#2f7fc4` | Documentos compartilhados |
| `--chart-publicado` | `#2e8b4f` | Documentos publicados |
| `--chart-apontamento` | `#7a4fb5` | Apontamentos criados ou no prazo |
| `--chart-encerrado` | `#00897a` | Apontamentos encerrados |
| `--chart-vencido` | `#c22f37` | Apontamentos vencidos |
| `--chart-neutro` | `#6b7280` | Série única sem estado associado |

- As combinações usadas juntas foram validadas para daltonismo e contraste de 3:1. Nova combinação exige nova validação.
- Um só eixo de valores por gráfico; sem pizza, rosca ou 3D. Barras de até 24 px, com 2 px entre segmentos.
- Todo gráfico com duas ou mais séries tem legenda; todos têm valor ao passar o mouse ou focar pelo teclado e a opção "Ver em tabela".

---

## 3. App Shell e Telas

```text
┌──────────────────────────────────────────────────────────────┐
│ ☰ Projeto ▾   Buscar código ou título        Alertas   Conta │ 48 px
├────┬──────────┬───────────────────────────────┬──────────────┤
│Menu│ Pastas   │ Barra de ações                │ Inspetor     │
│48px│ 240 px   │ Tabela (rola por dentro)      │ 440 px       │
│    │ recolhe  │                               │ abre ao      │
│    │          │ Rodapé: total e paginação     │ selecionar   │
└────┴──────────┴───────────────────────────────┴──────────────┘
```

- **Menu lateral:** os itens de cada papel estão no PRD, seção 3, e o servidor envia só os permitidos. Aprovações, Apontamentos e RFIs mostram quantos itens esperam pela pessoa. O item atual tem fundo `--selected` e barra de 3 px em `--primary`.
- **Abrir e fechar o menu:** o botão sanduíche é o primeiro item da barra superior. Fechado, o menu tem 48 px e só ícones, com o nome no *tooltip*; aberto, 224 px, com ícone e nome. O ícone não muda de lugar.

  | Largura da tela | Menu |
  | :--- | :--- |
  | 1200 px ou mais | Aberto, empurra o conteúdo. A escolha da pessoa é lembrada; na primeira vez, vem fechado |
  | 768 a 1199 px | Sempre começa fechado. Aberto, cobre o conteúdo e fecha com Esc, clique fora ou escolha de um item |
  | Abaixo de 768 px | Barra inferior com ícone e texto, sem sanduíche |

- **Largura do conteúdo:** nada de conteúdo estreito encostado à esquerda com o resto da tela vazio.
  - *Tabelas e listas:* largura toda.
  - *Formulários:* coluna de até 640 px, no centro da área de trabalho.
  - *Edição com lateral* (Nomenclatura, Pastas): até 1200 px, no centro.
  - *Margem lateral:* 24 px; abaixo de 768 px, 16 px. Títulos, abas, barras de ações e a primeira coluna das tabelas começam na mesma linha vertical.
- **Pastas:** "Todos os documentos" no topo; depois, uma pasta por estado que a pessoa vê, com o ícone e a cor do estado. Dentro, ícone cheio nos níveis gerais e contornado nas subpastas. Para o projetista, a pasta de WIP se chama "WIP da minha equipe", salvo se ele tiver recebido acesso ao de outra. Quem só vê um estado não vê esse nível.
- **Conta:** nome e papel no projeto, sempre com seta. O menu traz Meus projetos, Meu perfil e senha, Avisos por e-mail e Sair.
- **URL como estado:** `?estado=&disciplina=&fase=&pasta=&q=&doc=` em Documentos e `?rev=&aba=&apontamento=` na página do documento. Recarregar ou compartilhar o endereço reproduz a tela.

| Tela | Rota | Layout | Feature |
| :--- | :--- | :--- | :--- |
| Entrar, criar conta, criar a senha pelo link do e-mail, recuperar senha e aceitar convite | `/entrar`, `/cadastro`, `/confirmar`, `/recuperar`, `/convite/[token]` | Cartão central, sem shell | F00 |
| Meus projetos | `/projetos` | Tabela: projeto, seu papel e, a partir da F03, o que espera por você. O administrador geral vê todos os projetos e "Novo projeto" | F00 |
| Meu perfil | `/perfil` | Formulário simples | F00 |
| **Painel** | `/p/[projetoId]/painel` | Indicadores + gráficos em cartões; tela inicial da coordenação | F07 |
| **Documentos** | `/p/[projetoId]/documentos` | Pastas + tabela + inspetor | F02 |
| **Página do documento** | `/p/[projetoId]/documentos/[documentoId]` | Prancha + painel com abas | F02 |
| Fases e estados | `/p/[projetoId]/documentos/[documentoId]/fases` | Tabela fase × estado, com explicação | F02 |
| **Enviar** | `/p/[projetoId]/enviar` | Página inteira: área de soltar + tabela de conferência | F02 |
| **Aprovações** | `/p/[projetoId]/aprovacoes` | Lista (45%) + mesa de decisão (55%) | F03 |
| Apontamentos | `/p/[projetoId]/apontamentos` | Cards ou tabela + inspetor | F04 |
| RFIs (obra) | `/p/[projetoId]/rfis` | A mesma tela, só com RFIs | F08 |
| Auditoria | `/p/[projetoId]/auditoria` | Tabela com filtros | F03 |
| Configurações | `/p/[projetoId]/configuracoes/*` | Abas: Projeto, Disciplinas, Equipes, Membros, Permissões, Nomenclatura, Pastas | F00, F01 |
| Verificar arquivo | `/p/[projetoId]/verificar` | Área de soltar + resultado | F06 |
| Link permanente | `/d/[documentoId]` | Redireciona para o documento | F06 |

### Telas principais

**Documentos.** Uma linha por documento: código, título, revisão, estado, vigência, formatos, equipe, data. Se houver WIP mais novo visível, a linha mostra o aviso `R02 em WIP` ao lado do título. Dentro de uma pasta de estado, a linha mostra a revisão daquele estado, e a coluna Estado dá lugar a "Em outros estados" (ex.: "R03 Compartilhado"). Com o inspetor aberto, ocultam-se formatos, equipe e data. O inspetor tem as abas Detalhes, Revisões e Apontamentos (RFIs, para a obra), com as ações fixas no topo; a principal é "Abrir". Se a revisão tem ressalvas, o texto aparece acima do botão de baixar, também no celular.

Ao abrir uma pasta, as subpastas vêm primeiro, com a contagem de documentos por estado, e depois os documentos soltos.

**Acesso à pasta.** Painel lateral aberto pela coordenação em uma disciplina, fase ou subpasta. Mostra, nesta ordem: o que cada papel já vê, quem recebeu liberação (o que vê a mais e até quando) e o formulário de nova liberação. Ao mover um documento, o retorno diz quem ganha e quem perde acesso.

**Página do documento.** Cabeçalho com voltar para a pasta, código, título, seletor de revisão, estado, vigência e ações; abaixo dele, as outras fases da mesma prancha. A prancha ocupa a esquerda, com zoom; o painel de 440 px à direita tem as abas Apontamentos (RFIs, para a obra; ausente para o leitor), Revisões e Histórico. Ressalvas, o alerta de apontamentos em aberto (para quem decide) e o que mudou na revisão ficam acima das abas. Formulários abrem no próprio painel, sem cobrir a prancha.

**Compartilhar uma revisão.** Formulário no painel: o que mudou (opcional) e um bloco por apontamento em aberto, com título, quem vê e o destino. Ao escolher "Levar para as equipes", aparece "Quem deve resolver". O texto diz que nada ali impede compartilhar e que levar para as equipes não tem volta.

**Fases e estados.** Uma linha por fase e uma coluna por estado, com a revisão que a pessoa pode ver em cada cruzamento, o que "Publicado" quer dizer naquela fase e se a obra a recebe. Fase não prevista para a disciplina aparece em cinza.

**Enviar.** Uma linha por arquivo, com uma coluna por campo do nome. Célula inválida vira seletor com os códigos do projeto; a mensagem aparece abaixo do valor. O topo resume ("18 prontos, 3 com problema") e o botão envia só os prontos. Cada linha tem progresso e "Tentar de novo" próprios.

**Aprovações.** A mesa mostra revisão, arquivos, autor, comparação com a revisão anterior, o que mudou, quem passará a ver a revisão e apontamentos em aberto. O alerta de apontamentos em aberto diz que eles não impedem a aprovação. "Aprovar" é primário; "Devolver" abre o campo de motivo no próprio painel. Em pedidos de publicação há também "Aprovar com ressalvas", que abre um campo obrigatório e avisa que o texto aparece junto da prancha. A fila é a mesma para todos os coordenadores. Na seleção múltipla, a mesa vira resumo do lote.

**Apontamentos.** Um controle no topo alterna entre cards (padrão) e tabela; a escolha é lembrada, e filtros e ordem não mudam. O card mostra a primeira imagem, a quantidade de imagens, título, documento, pavimento, responsável, prioridade, prazo e status; sem imagem, o espaço diz "Sem imagem". A tabela troca a miniatura pela contagem. Nas duas, o clique abre o inspetor com a imagem grande, as miniaturas, a descrição e as ações; clicar na imagem a amplia, e as setas do teclado passam para as outras. Prioridade é texto, sem cor própria, para não competir com o prazo vencido.

O detalhe sempre tem a linha "Quem vê". O formulário segue esta ordem: documento e revisão, com o aviso de quem verá; imagens; título; descrição; pavimento e local; responsável; prazo e prioridade; documento relacionado. O botão secundário é "Criar e adicionar outro". Itens resolvidos ou encerrados têm o botão "Reabrir".

**RFIs.** Usam os mesmos cards, com o número na imagem e "Serviço parado" em destaque. O detalhe mostra a conversa: pergunta, resposta com barra lateral em `--primary` e novas dúvidas, e uma frase com o próximo passo. O campo de resposta avisa que a obra verá o texto e o nome. O formulário da obra é curto: fotos, pergunta, detalhes, pavimento e local, prazo da resposta e "O serviço está parado?".

**Painel.** Filtros de período e disciplina no topo; quatro indicadores; apontamentos por semana e em aberto por disciplina; documentos por estado, pedidos devolvidos e os pedidos mais antigos. Cada cartão diz se mostra "Hoje" ou o período. Referência: `docs/prototipos/painel-coordenacao.html`. Até a F07 existir, a coordenação entra em Documentos.

**Configurações.** Disciplinas, Equipes e Membros usam lista + painel lateral. Disciplinas permite cadastrar várias de uma vez, com sugestões, e avisa quais estão sem equipe. O convite resume em frases o que a pessoa poderá fazer. Depois de criado, o link aparece uma única vez, com o botão de copiar; para vê-lo de novo, gera-se outro. Permissões é só consulta, porque os papéis são fixos. O administrador geral que não é membro só vê, no projeto, as abas Projeto, Equipes e Membros. Nomenclatura tem os campos em ordem, as listas de códigos, um exemplo e o teste de nome. Pastas tem a ordem dos níveis, a grade disciplina × fase, as fases que a obra recebe e a prévia da árvore.

### Telas estreitas
Obra e cliente consultam pelo celular. **Entrar, criar conta e aceitar convite, Meus projetos, Documentos, Página do documento, RFIs, Verificar arquivo e Link permanente** funcionam a partir de 360 px: tabela vira lista, pastas, filtros e inspetor abrem em `Sheet`. Na página do documento, a prancha fica acima do painel e some enquanto se preenche um formulário. No RFI, "Tirar foto" abre a câmera. As demais são projetadas para 1280 px ou mais.

---

## 4. Componentes de Domínio (`src/components/domain/`)

| Componente | Responsabilidade |
| :--- | :--- |
| `RevisionStatusBadge`, `VigenciaBadge`, `RessalvaAviso`, `ApontamentoStatusBadge` | Únicos lugares que ligam estado a cor |
| `CodigoDocumento` | Código em `font-mono`, com corte no início e botão de copiar |
| `DataTable` | Base única de todas as tabelas: cabeçalho fixo, seleção, ordenação e os 4 estados |
| `ArvorePastas` | Árvore com contagens calculadas no servidor; usada em Documentos e na prévia de Configurações |
| `AppShell`, `RailMenu` | Barra superior, sanduíche e menu lateral |
| `ColunaCentral` | Área com rolagem que centraliza formulários e telas de edição |
| `UserMenu` | Menu da conta na barra superior |
| `InspectorPanel` | Painel lateral; vira `Sheet` em telas estreitas |
| `ActionBar` | Desenha os botões a partir de `allowedActions` |
| `FileDropzone` | Área de soltar, usada em Enviar e Verificar arquivo |
| `IndicadorCard`, `GraficoCard` | Cartões do Painel; o segundo traz título, período, legenda e "Ver em tabela" |
| `HistoricoRevisoes` | Linha do tempo de revisões e versões internas |
| `PranchaViewer` | PDF com zoom; sem PDF, mostra os dados do arquivo e o botão de baixar |
| `FasesDaPrancha` | Atalhos para a mesma prancha em outras fases visíveis |
| `ApontamentoCard`, `ApontamentoDetalhe`, `ApontamentoForm` | Servem a apontamentos e RFIs; o tipo define os campos |
| `AcessoPastaPanel` | Quem vê a pasta e novas liberações |

Antes de criar um componente, verificar se um destes atende.

---

## 5. Contratos Obrigatórios de Comportamento

1. **Zero permissão no JSX:** cada item vem do servidor com `allowedActions` (ex.: `{ submeter: true, baixar: true }`). Ação não permitida **não aparece**. Ação permitida, mas bloqueada no momento, aparece desabilitada com o motivo.
2. **Quatro estados por tela de dados:**
   - *Loading:* `Skeleton` com a altura das linhas reais.
   - *Empty:* diferencia "ainda não há nada" (com a próxima ação) de "nenhum resultado para o filtro" (com "Limpar filtros").
   - *Error:* diz o que houve e oferece "Tentar de novo"; preserva o que foi digitado.
   - *Populated.*
3. **Nada de insinuar o oculto:** contagens, vazios e erros nunca revelam WIP de outra equipe. Item fora do alcance usa a mesma tela "Não encontrado" de um inexistente. Sem itens de menu com cadeado e sem avisos como "2 arquivos ocultos".
4. **Sem modais empilhados:** detalhes no inspetor; `AlertDialog` só para confirmar aprovação de publicação e decisões em lote.
5. **Retorno das ações:** sucesso em *toast*; erro junto do elemento que falhou. Estados de revisão só mudam na tela após a resposta do servidor.
6. **Acessibilidade:** contraste mínimo de 4,5:1 no texto e 3:1 em contornos de campos; foco visível; tabelas e fila de aprovação navegáveis por teclado; botões só com ícone têm `aria-label`.

---

## 6. Textos da Interface

- Português do Brasil, frases curtas, botões com verbo: "Enviar 18 arquivos", "Aprovar", "Devolver".
- Na tela: "Em elaboração (WIP)" na primeira menção e "WIP" nos badges; "Compartilhado", "Publicado", "Arquivado".
- Um termo por conceito: **enviar** (arquivo ao CDE), **submeter** (à aprovação), **devolver** (nunca "rejeitar"), **apontamento** (nunca "issue"), **RFI** (só a pergunta da obra), **interno** e **levar para as equipes** (visibilidade do apontamento), **liberar acesso** (nunca "dar permissão").
- Erro de nome aponta o campo e a saída: "Disciplina `ARQT` não existe neste projeto. Escolha um código da lista."

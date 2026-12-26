# Design System & Guia de UI — CDE

> Contrato visual para evitar *Visual Drift* entre sessões e agentes de IA.
> Status: em aprovação · 2026-12-26

---

## 1. Direção Visual e Densidade

- **Kit base:** `shadcn/ui`. Instalar primitivas sempre com `npx shadcn@latest add <comp>`.
- **Referências:** Trimble Modus 2.0 para cores, tipografia e densidade; ConstruCode para a organização das telas de documentos (árvore disciplina › fase, lista e fila de aprovação).
- **Limite da referência:** os valores marcados com **M** vêm do pacote público `@trimble-oss/moduswebcomponents` (1.26.0, licença MIT). Não instalar o pacote nem usar logotipos, nomes ou ícones de marca da Trimble ou da ConstruCode.
- **Tema:** somente claro no MVP. Todas as cores passam por variáveis, para permitir o escuro depois.

| Elemento | Valor |
| :--- | :--- |
| Fonte da interface | Open Sans (M), via `next/font` |
| Fonte de códigos | JetBrains Mono, via `next/font` |
| Texto padrão | 14 px (M); secundário 12 px (M); título de página 18 px semibold |
| Linha de tabela | 36 px; cabeçalho de 32 px, fixo no topo |
| Controles | 32 px de altura; 28 px dentro de tabelas |
| Raio | 4 px em controles e badges; 8 px em painéis e diálogos |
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
- **Status de apontamento** usa `<ApontamentoStatusBadge />`, só com contorno, para não se confundir com o estado da revisão.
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
│ Projeto ▾     Buscar código ou título        Alertas   Conta │ 48 px
├────┬──────────┬───────────────────────────────┬──────────────┤
│Rail│ Pastas   │ Barra de ações                │ Inspetor     │
│48px│ 240 px   │ Tabela (rola por dentro)      │ 440 px       │
│    │ recolhe  │                               │ abre ao      │
│    │          │ Rodapé: total e paginação     │ selecionar   │
└────┴──────────┴───────────────────────────────┴──────────────┘
```

- **Rail:** Painel (só para a coordenação), Documentos, Aprovações, Apontamentos, Verificar arquivo, Auditoria e Configurações, com *tooltip*. O servidor envia só os itens permitidos.
- **Pastas:** ícone cheio nos níveis gerais, que vêm do código, e contornado nas subpastas da equipe. Os filtros de estado ficam abaixo da árvore. "Ver sem pastas" mostra todos os documentos do nível em uma lista só.
- **Conta:** nome e papel no projeto, sempre com seta. O menu traz Meus projetos, Meu perfil e senha, Avisos por e-mail e Sair.
- **URL como estado:** `?disciplina=&fase=&pasta=&plano=&estado=&q=&doc=` (`plano=1` é "Ver sem pastas"). Recarregar ou compartilhar o endereço reproduz a tela.

| Tela | Rota | Layout | Feature |
| :--- | :--- | :--- | :--- |
| Entrar e aceitar convite | `/entrar`, `/convite/[token]` | Cartão central, sem shell | F00 |
| Meus projetos | `/projetos` | Tabela: projeto, seu papel e o que espera por você | F00 |
| Meu perfil | `/perfil` | Formulário simples | F00 |
| **Painel** | `/p/[projetoId]/painel` | Indicadores + gráficos em cartões; tela inicial da coordenação | F07 |
| **Documentos** | `/p/[projetoId]/documentos` | Pastas + tabela + inspetor | F02 |
| **Enviar** | `/p/[projetoId]/enviar` | Página inteira: área de soltar + tabela de conferência | F02 |
| **Aprovações** | `/p/[projetoId]/aprovacoes` | Lista (45%) + mesa de decisão (55%) | F03 |
| Apontamentos | `/p/[projetoId]/apontamentos` | Cards ou tabela + inspetor | F04 |
| Auditoria | `/p/[projetoId]/auditoria` | Tabela com filtros | F03 |
| Configurações | `/p/[projetoId]/configuracoes/*` | Abas: Projeto, Equipes, Membros, Permissões, Nomenclatura, Pastas | F00, F01 |
| Verificar arquivo | `/p/[projetoId]/verificar` | Área de soltar + resultado | F06 |
| Link permanente | `/d/[documentoId]` | Redireciona para o documento | F06 |

### Telas principais

**Documentos.** Uma linha por documento: código, título, revisão, estado, vigência, formatos, equipe, data. Se houver WIP mais novo visível, a linha mostra o aviso `R02 em WIP` ao lado do título. Com o inspetor aberto, ocultam-se formatos, equipe e data. O inspetor tem as abas Detalhes, Histórico e Apontamentos, com as ações fixas no topo. Se a revisão tem ressalvas, o texto aparece acima do botão de baixar, também no celular.

Ao abrir uma pasta, as subpastas vêm primeiro, com a contagem de documentos por estado, e depois os documentos soltos.

**Enviar.** Uma linha por arquivo, com uma coluna por campo do nome. Célula inválida vira seletor com os códigos do projeto; a mensagem aparece abaixo do valor. O topo resume ("18 prontos, 3 com problema") e o botão envia só os prontos. Cada linha tem progresso e "Tentar de novo" próprios.

**Aprovações.** A mesa mostra revisão, arquivos, autor, comparação com a revisão anterior e apontamentos em aberto. "Aprovar" é primário; "Devolver" abre o campo de motivo no próprio painel. Em pedidos de publicação há também "Aprovar com ressalvas", que abre um campo obrigatório e avisa que a obra verá o texto. A fila é a mesma para todos os coordenadores. Na seleção múltipla, a mesa vira resumo do lote.

**Apontamentos.** Um controle no topo alterna entre cards (padrão) e tabela; a escolha é lembrada, e filtros e ordem não mudam. O card mostra a primeira imagem, a quantidade de imagens, título, documento, pavimento, responsável, prioridade, prazo e status; sem imagem, o espaço diz "Sem imagem". A tabela troca a miniatura pela contagem. Nas duas, o clique abre o inspetor com a imagem grande, as miniaturas, a descrição e as ações; clicar na imagem a amplia, e as setas do teclado passam para as outras. Prioridade é texto, sem cor própria, para não competir com o prazo vencido.

**Painel.** Filtros de período e disciplina no topo; quatro indicadores; apontamentos por semana e em aberto por disciplina; documentos por estado, pedidos devolvidos e os pedidos mais antigos. Cada cartão diz se mostra "Hoje" ou o período. Referência: `docs/prototipos/painel-coordenacao.html`. Até a F07 existir, a coordenação entra em Documentos.

**Configurações.** Equipes e Membros usam lista + painel lateral. O convite resume em frases o que a pessoa poderá fazer. Permissões é só consulta, porque os papéis são fixos. Pastas tem a ordem dos níveis, a grade disciplina × fase e a prévia da árvore.

### Telas estreitas
Obra e cliente consultam pelo celular. **Entrar, Meus projetos, Documentos, Verificar arquivo e Link permanente** funcionam a partir de 360 px: tabela vira lista, pastas, filtros e inspetor abrem em `Sheet`. As demais são projetadas para 1280 px ou mais.

---

## 4. Componentes de Domínio (`src/components/domain/`)

| Componente | Responsabilidade |
| :--- | :--- |
| `RevisionStatusBadge`, `VigenciaBadge`, `RessalvaAviso`, `ApontamentoStatusBadge` | Únicos lugares que ligam estado a cor |
| `CodigoDocumento` | Código em `font-mono`, com corte no início e botão de copiar |
| `DataTable` | Base única de todas as tabelas: cabeçalho fixo, seleção, ordenação e os 4 estados |
| `ArvorePastas` | Árvore com contagens calculadas no servidor; usada em Documentos e na prévia de Configurações |
| `UserMenu` | Menu da conta na barra superior |
| `InspectorPanel` | Painel lateral; vira `Sheet` em telas estreitas |
| `ActionBar` | Desenha os botões a partir de `allowedActions` |
| `FileDropzone` | Área de soltar, usada em Enviar e Verificar arquivo |
| `IndicadorCard`, `GraficoCard` | Cartões do Painel; o segundo traz título, período, legenda e "Ver em tabela" |
| `HistoricoRevisoes` | Linha do tempo de revisões e versões internas |

Antes de criar um componente, verificar se um destes atende.

---

## 5. Contratos Obrigatórios de Comportamento

1. **Zero permissão no JSX:** cada item vem do servidor com `allowedActions` (ex.: `{ submeter: true, baixar: true }`). Ação não permitida **não aparece**. Ação permitida, mas bloqueada no momento, aparece desabilitada com o motivo.
2. **Quatro estados por tela de dados:**
   - *Loading:* `Skeleton` com a altura das linhas reais.
   - *Empty:* diferencia "ainda não há nada" (com a próxima ação) de "nenhum resultado para o filtro" (com "Limpar filtros").
   - *Error:* diz o que houve e oferece "Tentar de novo"; preserva o que foi digitado.
   - *Populated.*
3. **Nada de insinuar o oculto:** contagens, vazios e erros nunca revelam WIP de outra equipe. Item fora do alcance usa a mesma tela "Não encontrado" de um inexistente.
4. **Sem modais empilhados:** detalhes no inspetor; `AlertDialog` só para confirmar aprovação de publicação e decisões em lote.
5. **Retorno das ações:** sucesso em *toast*; erro junto do elemento que falhou. Estados de revisão só mudam na tela após a resposta do servidor.
6. **Acessibilidade:** contraste mínimo de 4,5:1 no texto e 3:1 em contornos de campos; foco visível; tabelas e fila de aprovação navegáveis por teclado; botões só com ícone têm `aria-label`.

---

## 6. Textos da Interface

- Português do Brasil, frases curtas, botões com verbo: "Enviar 18 arquivos", "Aprovar", "Devolver".
- Na tela: "Em elaboração (WIP)" na primeira menção e "WIP" nos badges; "Compartilhado", "Publicado", "Arquivado".
- Um termo por conceito: **enviar** (arquivo ao CDE), **submeter** (à aprovação), **devolver** (nunca "rejeitar"), **apontamento** (nunca "issue").
- Erro de nome aponta o campo e a saída: "Disciplina `ARQT` não existe neste projeto. Escolha um código da lista."

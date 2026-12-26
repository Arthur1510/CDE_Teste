# PRD — CDE (Ambiente Comum de Dados) / MVP

- **Versão:** 0.1 (MVP)
- **Status:** Em rascunho
- **Data:** 2026-12-26

---

## 1. Visão Geral e Problema

- **Problema:** equipes de projeto trocam arquivos sem um controle comum de estado, nome e revisão. Material inacabado circula antes da hora e há quem trabalhe sobre revisões substituídas.
- **Público-alvo:** equipes de projeto, coordenação e cliente/obra de um **projeto-piloto real**.
- **Objetivo do MVP:** levar um documento do envio à publicação, com os estados da ISO 19650, isolamento do WIP por equipe e histórico completo.
- **Critério de sucesso:** no piloto, todo documento compartilhado passou por aprovação e segue a nomenclatura, e qualquer membro consegue confirmar se o arquivo que tem em mãos é o vigente.

---

## 2. Recorte do MVP (Controle de Escopo)

| Entra no MVP (v1) | Fica FORA do MVP (v2+) |
| :--- | :--- |
| Projetos, equipes e papéis, com trilha de auditoria | Papel de administrador geral |
| Nomenclatura e fases configuráveis por projeto | Esquemas de revisão diferentes de RXX |
| Envio em lote, com correção de nomes na própria tela | Sincronização com pasta local; plugins para Revit/AutoCAD |
| Pastas: estrutura geral da coordenação e subpastas livres das equipes | Listas por local da obra ou outro critério, reunindo documentos de várias disciplinas |
| Estados WIP, Compartilhado, Publicado e Arquivado, com aprovação e publicação com ressalvas | Aprovação por líder de equipe ou em várias etapas |
| Apontamentos em cards ou tabela, com imagens, vinculados à revisão | Marcação sobre PDF; visualizador IFC; *clash detection* |
| Notificações no sistema e resumo por e-mail | App móvel; integração com mensageiros |
| Selo de vigência, link permanente e "Verificar arquivo" | QR code no carimbo |
| Painel da coordenação, com indicadores e gráficos do projeto | Painel para outros papéis; consolidação de vários projetos; relatórios exportáveis |

---

## 3. Atores e Matriz de Papéis

O acesso depende de **papel + equipe**, sempre dentro de um projeto.

| Papel | Descrição | Pode visualizar | Pode executar |
| :--- | :--- | :--- | :--- |
| `COORDENADOR` | Coordenação do projeto; não projeta | Tudo, inclusive o WIP de todas as equipes, a auditoria e o painel | Configurar projeto, equipes, membros, nomenclatura e estrutura de pastas; aprovar ou devolver; criar e encerrar apontamentos. **Não envia documentos** |
| `PROJETISTA` | Membro de uma equipe (ex.: Arquitetura) | WIP da própria equipe; Compartilhado e Publicado de todas | Enviar documentos da própria equipe, organizar suas subpastas, submeter à aprovação, criar e responder apontamentos |
| `LEITOR` | Cliente ou obra | **Apenas `PUBLICADO` vigente** | Consultar e baixar |

- Quem cria o projeto se torna seu primeiro `COORDENADOR`.
- O papel pertence à pessoa **naquele projeto**: ela pode ser `COORDENADOR` em um e `PROJETISTA` em outro, mas tem só um papel em cada.
- Um projeto pode ter **vários coordenadores**, com os mesmos poderes, e precisa ter sempre ao menos um. A decisão de um deles basta; a auditoria registra quem decidiu.
- Revisões arquivadas aparecem no histórico para a coordenação e a equipe autora. As demais equipes veem no histórico só as que chegaram a ser compartilhadas.

---

## 4. Conceitos e Invariantes de Domínio

### Conceitos

| Conceito | Definição |
| :--- | :--- |
| **Nome do arquivo** | `OBRA-ARQ-EX-PL-FXXX-RXX`: obra, disciplina, fase, tipo, folha e revisão |
| **Documento** | O código sem a revisão. Ex.: `OBRA-ARQ-EX-PL-F001` |
| **Fase** | Estudo preliminar, anteprojeto, legal, pré-executivo ou executivo. Faz parte do código; mudar de fase cria outro documento, com contagem a partir de `R00`, e preserva o da fase anterior |
| **Revisão (RXX)** | Emissão de um documento. Pode reunir um arquivo por formato: o PDF e o DWG da mesma folha formam uma só `R02` |
| **Versão interna** | Cada reenvio da mesma revisão em WIP (`R01 v1`, `v2`...). Só a equipe autora e a coordenação a veem |
| **Estado** | Pertence à **revisão**, não ao documento: a `R02` pode estar em WIP enquanto a `R01` segue Compartilhada |

### Pastas: a pasta organiza, o estado controla

- **Estrutura geral:** os dois primeiros níveis, disciplina e fase, vêm do código do documento. A coordenação escolhe a ordem deles e quais fases cada disciplina tem. Só fases marcadas viram pasta e aceitam envios; fase com documentos não pode ser desmarcada.
- **Subpastas:** abaixo desses níveis, o projetista cria, renomeia, move e exclui subpastas nas disciplinas da própria equipe; a coordenação, em qualquer uma. O leitor apenas navega.
- **Mover um documento** leva todas as revisões e não altera código, revisão, estado nem visibilidade. Mudar de disciplina ou fase não é mover: exige outro código e, portanto, outro documento.
- **Envio:** documento novo entra na subpasta aberta, se ela for da mesma disciplina e fase; senão, fica solto na fase. Nova revisão permanece onde o documento já está.
- **Exclusão:** só de pasta vazia.

### Transições de estado

| De | Para | Quem | Regra |
| :--- | :--- | :--- | :--- |
| `WIP` | `COMPARTILHADO` | Projetista submete; coordenador aprova | A revisão fica congelada até a decisão. Ao aprovar, o RXX é consumido e o próximo envio será o seguinte |
| `COMPARTILHADO` | `PUBLICADO` | Projetista submete; coordenador aprova | O RXX não muda. O leitor pode ver `R00` e depois `R02` |
| `COMPARTILHADO` | `ARQUIVADO` | Automática | Quando uma revisão mais nova do documento é compartilhada |
| `PUBLICADO` | `ARQUIVADO` | Automática | Somente quando uma revisão mais nova do documento é **publicada** |

**Publicação com ressalvas:** ao aprovar uma publicação, o coordenador pode registrar ressalvas em texto.
- O estado continua `PUBLICADO`; a ressalva não cria um estado novo.
- Quem vê a revisão vê as ressalvas, inclusive o leitor, em destaque e antes de baixar.
- O texto não pode ser alterado depois. Para retirar a ressalva, publica-se uma nova revisão.

**Devolução**, sempre com motivo:
- Pedido de compartilhamento: a revisão volta a ser editável em WIP e recebe nova versão com o mesmo RXX.
- Pedido de publicação: a revisão continua Compartilhada, e a correção exige um novo RXX.

### Invariantes (regras que JAMAIS podem ser violadas)

1. **Isolamento por projeto:** ninguém acessa dados de projetos dos quais não é membro.
2. **Isolamento do WIP:** só a equipe autora e a coordenação o veem, inclusive em buscas, notificações, apontamentos, links de download e pastas: subpasta sem nenhum documento visível para a pessoa não aparece, salvo para quem pode organizá-la, e as contagens só incluem o que ela pode ver.
3. **Imutabilidade:** arquivo enviado nunca é sobrescrito nem apagado pelo fluxo normal.
4. **Segregação:** só a coordenação aprova transições, e um coordenador não pertence a equipe de projeto no mesmo projeto.
5. **Nomenclatura:** nenhum arquivo fora do padrão do projeto entra no CDE.
6. **Vigência única:** cada documento tem no máximo uma revisão em `WIP`, uma em `COMPARTILHADO` e uma em `PUBLICADO`.
7. **Auditoria:** toda ação crítica gera registro que não pode ser editado nem excluído.

---

## 5. Histórias de Usuário e Funcionalidades

### F00 — Fundação
- **História:** Como coordenador, quero criar um projeto e organizar equipes e membros, para que cada um veja só o que lhe cabe.
- **Regras chave:** login; criação e seleção de projeto; equipes, membros e papéis; base da auditoria; estrutura de navegação.

### F01 — Nomenclatura e fases por projeto
- **História:** Como coordenador, quero definir o padrão de nomes do projeto, para que todos os arquivos sejam identificáveis.
- **Regras chave:**
  - Campos, separador e listas de códigos configuráveis, partindo do modelo `OBRA-ARQ-EX-PL-FXXX-RXX`.
  - Teste de um nome de exemplo na própria tela de configuração.
  - Estrutura geral de pastas: ordem dos níveis e fases de cada disciplina.
  - Mudanças no padrão valem para novos envios e não invalidam documentos existentes.

### F02 — Envio em lote e revisões
- **História:** Como projetista, quero enviar vários arquivos e corrigir os nomes ali mesmo, para não precisar renomear no computador e reenviar.
- **Regras chave:**
  - Uma tabela mostra os campos lidos de cada nome e destaca os inválidos; a correção usa as listas de códigos do projeto.
  - A conferência aponta também RXX diferente do esperado, nomes repetidos, disciplina de outra equipe, fase não prevista para a disciplina, formato não aceito e tamanho acima do limite.
  - Os arquivos válidos seguem sem esperar os demais.
  - A lista principal mostra **uma linha por documento**, com a revisão vigente para quem está olhando; as outras ficam no histórico.
  - Navegação por pastas e organização de subpastas, com as regras da seção 4. Criar, renomear, mover e excluir ficam na auditoria.
  - Todo download é registrado: quem, qual revisão e quando.

### F03 — Fluxo ISO 19650 e aprovações
- **História:** Como coordenador, quero aprovar ou devolver os documentos submetidos, para controlar o que circula entre equipes e o que chega à obra.
- **Regras chave:** transições, ressalvas e devolução da seção 4; fila de aprovação comum a todos os coordenadores do projeto; decisão individual ou em lote; consulta à auditoria.

### F04 — Apontamentos por revisão
- **História:** Como coordenador ou projetista, quero registrar um problema em uma revisão, para acompanhar sua solução.
- **Regras chave:**
  - Título, descrição, responsável, prazo, status (`ABERTO`, `EM_ANDAMENTO`, `RESOLVIDO`, `ENCERRADO`) e comentários.
  - **Localização:** pavimento obrigatório, escolhido em uma lista ou digitado, e local opcional em texto livre (ex.: "Shaft da cozinha").
  - **Prioridade:** `BAIXA`, `MEDIA` (padrão) ou `ALTA`.
  - **Imagens:** várias por apontamento, coladas com Ctrl+V ou escolhidas no computador, na criação ou depois.
  - A lista alterna entre cards (padrão) e tabela, com os mesmos filtros; abrir um item mostra suas imagens ao lado.
  - O responsável marca como resolvido; o autor ou a coordenação encerra.
  - Ao surgir nova revisão, apontamentos não encerrados seguem visíveis no documento, com a revisão de origem.
  - Apontamentos em aberto geram alerta na aprovação, mas não a bloqueiam.

### F05 — Notificações
- **História:** Como membro do projeto, quero ser avisado do que me afeta, para agir sem precisar conferir o CDE o tempo todo.
- **Regras chave:**
  - No sistema: submissão, aprovação, devolução, nova revisão compartilhada ou publicada, apontamento atribuído ou atualizado.
  - **Quem baixou uma revisão é avisado quando ela é substituída**, se puder ver a nova.
  - Os e-mails são agrupados em um resumo diário. Falha no e-mail não impede nem desfaz a ação de origem.

### F06 — Revisão correta
- **História:** Como projetista ou obra, quero confirmar se o arquivo que tenho é o vigente, para não trabalhar sobre material desatualizado.
- **Regras chave:**
  - Selo "Vigente" ou "Substituída" onde a revisão aparecer, com atalho para a atual.
  - Link permanente do documento, que abre a revisão vigente para aquele usuário.
  - Arquivo baixado com código, revisão, estado e, se houver, a indicação de ressalvas no nome.
  - **Verificar arquivo:** compara um arquivo local com os registrados e informa se é o vigente e se tem ressalvas, sem enviá-lo. O resultado não revela a existência de revisões que o usuário não pode ver.

### F07 — Painel da coordenação
- **História:** Como coordenador, quero ver em uma só tela a situação do projeto, para agir primeiro onde ele está travando.
- **Regras chave:**
  - Exclusivo do `COORDENADOR`, porque consolida o WIP de todas as equipes. É a primeira tela que ele vê ao abrir o projeto.
  - **Indicadores:** pedidos esperando decisão; apontamentos em aberto e vencidos; publicações vigentes com ressalvas; tempo mediano até a decisão.
  - **Gráficos:** apontamentos criados e encerrados por semana; apontamentos em aberto por disciplina; documentos por disciplina e estado; percentual de pedidos devolvidos por disciplina.
  - **Lista:** os pedidos que esperam decisão há mais tempo.
  - Filtros de período e disciplina valem para a tela toda; os números de situação são sempre os de hoje.
  - Cada número leva à lista correspondente, já filtrada, e os totais das duas telas coincidem.
- **Definições:**
  - *Em aberto:* apontamento ainda não `ENCERRADO`. *Vencido:* prazo passado, ainda em `ABERTO` ou `EM_ANDAMENTO`.
  - *Documento por estado:* cada documento conta uma vez, pelo estado mais avançado entre as revisões não arquivadas (`PUBLICADO`, depois `COMPARTILHADO`, depois `WIP`).
  - *Devolvidos:* pedidos devolvidos sobre o total de decididos no período.

---

## 6. Mapa de Dependências e Ondas de Execução (`git worktree`)

| Onda | Feature | Depende de | Execução | Blast Radius (1/3/5) |
| :--- | :--- | :--- | :--- | :--- |
| **Onda 0** | `F00` Fundação | — | Sequencial | Alto (5) |
| **Onda 1** | `F01` Nomenclatura e fases | `F00` | Sequencial | Médio (3) |
| **Onda 2** | `F02` Envio em lote e revisões | `F01` | Sequencial | Alto (5) |
| **Onda 3** | `F03` Fluxo ISO 19650 | `F02` | **Paralela** (worktree A) | Alto (5) |
| **Onda 3** | `F04` Apontamentos | `F02` | **Paralela** (worktree B) | Médio (3) |
| **Onda 4** | `F05` Notificações | `F03`, `F04` | **Paralela** (worktree A) | Médio (3) |
| **Onda 4** | `F06` Revisão correta | `F03` | **Paralela** (worktree B) | Médio (3) |
| **Onda 4** | `F07` Painel da coordenação | `F03`, `F04` | **Paralela** (worktree C) | Médio (3) |

**Portão antes da Onda 0:** arquitetura, design system e telas principais aprovados.

---

## 7. Restrições de Ambiente e Riscos do Piloto

| Tema | Situação | Tratamento no MVP |
| :--- | :--- | :--- |
| Formatos | PDF, DWG/DXF, IFC, RVT e outros nativos BIM | Lista de formatos aceitos configurável |
| Tamanho por arquivo | O armazenamento escolhido (Cloudflare R2) aceita arquivos grandes de IFC e RVT | Teto inicial de 500 MB. O que exceder é recusado com aviso claro |
| Espaço total | 10 GB gratuitos, somando todos os projetos; todas as revisões são mantidas e o excedente é cobrado | Uso visível para a coordenação, com alerta em 80%. Ao atingir o teto, novos envios são recusados |
| Troca de provedor | Os limites gratuitos podem não atender ao piloto | Limites são configuração; as regras de negócio não dependem do provedor |
| Hospedagem | O plano gratuito da Vercel é restrito a uso não comercial | Decidir o plano antes de iniciar o piloto |
| Backup e disponibilidade | Não contar com backup automático no plano gratuito; projetos inativos podem ser pausados | Definir cópia própria do banco e dos arquivos antes do piloto |

Limites conferidos na documentação oficial em 2026-12-26; fontes na seção 5 de `docs/ARCHITECTURE.md`.

# PRD — CDE (Ambiente Comum de Dados) / MVP

- **Versão:** 0.6 (MVP)
- **Status:** Aprovado
- **Data:** 2026-12-29
- **Referência navegável:** `docs/prototipos/cde-navegavel.html` (botão "Passo a passo")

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
| Projetos, equipes e papéis, com trilha de auditoria; administrador geral, que cria os projetos | Tela para nomear administradores gerais |
| Cadastro aberto: a pessoa cria a conta e encontra os projetos para os quais já foi convidada | Pedido de entrada em um projeto |
| Disciplinas, nomenclatura e fases configuráveis por projeto | Esquemas de revisão diferentes de RXX |
| Envio em lote, com correção de nomes na própria tela | Sincronização com pasta local; plugins para Revit/AutoCAD |
| Pastas por estado, com a estrutura geral da coordenação e subpastas livres das equipes; liberação de acesso por pasta | Listas por local da obra ou outro critério, reunindo documentos de várias disciplinas |
| Estados WIP, Compartilhado, Publicado e Arquivado, com aprovação e publicação com ressalvas | Aprovação por líder de equipe ou em várias etapas |
| Página do documento, com o PDF, os apontamentos, as revisões e o histórico | Visualizador IFC, com apontamentos marcados no modelo 3D; desenho livre sobre o PDF (nuvem, seta, cota); *clash detection* |
| Apontamentos avulsos (por disciplina, com vínculo posterior de prancha) ou em revisões, com seleção granular de equipes visíveis (`INTERNO`, equipes escolhidas ou todas), imagens e um ponto marcado no PDF; avisam na aprovação, sem travá-la | Apontamento que impede a publicação; marcar como "aguardando outra equipe" |
| RFIs: perguntas da obra sobre as pranchas publicadas | RFI aberto pelo cliente; modelo de RFI configurável |
| Notificações no sistema, com resumo diário por e-mail que cada pessoa pode desligar | App móvel; integração com mensageiros; avisos instantâneos; escolha por tipo de aviso |
| Selo de vigência, link permanente e "Verificar arquivo" | QR code no carimbo |
| Painel da coordenação, com indicadores e gráficos do projeto | Painel para outros papéis; consolidação de vários projetos; relatórios exportáveis |

---

## 3. Atores e Matriz de Papéis

O acesso depende de **papel + equipe**, sempre dentro de um projeto.

| Papel | Descrição | Pode visualizar | Pode executar |
| :--- | :--- | :--- | :--- |
| `COORDENADOR` | Coordenação do projeto; não projeta | Tudo, inclusive o WIP de todas as equipes, a auditoria e o painel | Configurar projeto, disciplinas, equipes, membros, nomenclatura e estrutura de pastas; liberar acesso a pastas; aprovar, devolver e publicar; criar e encerrar apontamentos; encaminhar, responder e encerrar RFIs. **Não envia documentos** |
| `PROJETISTA` | Membro de uma equipe (ex.: Arquitetura) | WIP da própria equipe; Compartilhado e Publicado de todas; todos os RFIs | Enviar documentos da própria equipe, organizar suas subpastas, pedir aprovação, criar e tratar apontamentos, responder RFIs |
| `OBRA` | Equipe que executa | **Apenas `PUBLICADO` vigente das fases que a obra recebe**; todos os RFIs | Consultar e baixar; abrir e encerrar RFIs |
| `LEITOR` | Cliente | **Apenas `PUBLICADO` vigente**, em qualquer fase | Consultar e baixar |

- Só o **administrador geral** cria projetos. Ao criar, ele indica o primeiro `COORDENADOR`: ele mesmo ou alguém convidado por e-mail.
- O papel pertence à pessoa **naquele projeto**: ela pode ser `COORDENADOR` em um e `PROJETISTA` em outro, mas tem só um papel em cada.
- Um projeto pode ter **vários coordenadores**, com os mesmos poderes, e, depois que o primeiro entra, precisa ter sempre ao menos um. A decisão de um deles basta; a auditoria registra quem decidiu.
- Revisões arquivadas só aparecem para a coordenação e a equipe autora. As demais equipes veem apenas o que está Compartilhado ou Publicado; quando uma revisão é substituída, deixam de abri-la.
- A tabela mostra o que o papel permite. Uma **liberação de pasta** (seção 4) pode ampliar o que alguém vê, nunca o que pode fazer.

### Administrador geral

Não é um quinto papel: é uma marca da conta, fora dos projetos.

- Vê a lista de todos os projetos, cria projetos e gerencia equipes, membros e convites em qualquer um deles.
- **Não vê documentos, apontamentos, painel nem auditoria** por ser administrador. Para isso, precisa ser membro do projeto, com um dos quatro papéis; entrar em um projeto fica na auditoria.
- O primeiro administrador, e qualquer outro, é definido por quem opera o sistema, fora da interface.

### Contas e convites

- Qualquer pessoa pode criar uma conta. Conta sem convite não vê nenhum projeto.
- A senha é criada depois de abrir o link enviado por e-mail, o que também confirma o endereço. No link de convite, ela é criada ali mesmo.
- O convite é feito para um e-mail, com papel e, se for projetista, equipe. Pode ser enviado antes ou depois de a pessoa criar a conta. A partir da F05, vai também por e-mail; o link continua na tela, para copiar.
- **Com o e-mail confirmado**, a pessoa entra sozinha em todos os projetos para os quais aquele e-mail foi convidado. Sem confirmação, só entra pelo link de cada convite.

### Menu de cada papel

O menu é fixo por papel. O que a pessoa não pode usar não aparece, nem com cadeado.

| Papel | Tela inicial | Demais itens |
| :--- | :--- | :--- |
| `COORDENADOR` | Painel | Documentos, Aprovações, Apontamentos (com os RFIs), Verificar arquivo, Auditoria, Configurações |
| `PROJETISTA` | Documentos | Apontamentos (com os RFIs), Verificar arquivo |
| `OBRA` | Documentos | RFIs, Verificar arquivo |
| `LEITOR` | Documentos | Verificar arquivo |

---

## 4. Conceitos e Invariantes de Domínio

### Conceitos

| Conceito | Definição |
| :--- | :--- |
| **Nome do arquivo** | `OBRA-ARQ-EX-PL-FXXX-RXX`: obra, disciplina, fase, tipo, folha e revisão. O tipo pode ser retirado do padrão pela coordenação |
| **Documento** | O código sem a revisão. Ex.: `OBRA-ARQ-EX-PL-F001` |
| **Empresa e centro de custo** | A contratante dos projetos e o número do empreendimento, se a coordenação os incluir no padrão. São os mesmos em todos os arquivos do projeto |
| **Descrição** | Texto livre no nome do arquivo, se a coordenação o incluir no padrão. É só informação: pode faltar ou mudar entre revisões sem criar outro documento |
| **Título** | A descrição lida do nome. Se o padrão não a tem ou ela falta, pode ser digitada no envio; sem nenhuma, fica a da revisão anterior ou, se não há, o tipo e a folha. Pertence à revisão |
| **Disciplina** | Especialidade do projeto (ex.: `ARQ` Arquitetura), cadastrada pela coordenação. Liga a equipe que envia, o código no nome do arquivo e a pasta. O apontamento tem disciplina própria e, quando ligado a um documento, segue obrigatoriamente a disciplina dele |
| **Equipe autora** | A equipe que responde hoje pela disciplina do documento. Se a coordenação trocar a equipe da disciplina, a nova assume tudo, inclusive o WIP, e a antiga deixa de vê-lo |
| **Fase** | Estudo preliminar, anteprojeto, legal, pré-executivo ou executivo. Faz parte do código; mudar de fase cria outro documento, com contagem a partir de `R00`, e preserva o da fase anterior |
| **Revisão (RXX)** | O número do selo da prancha. Reúne um arquivo por formato: o PDF e o DWG da mesma folha formam uma só `R02`. Um número nunca é reutilizado, e quem está fora da equipe pode ver saltos, como `R00` e depois `R03` |
| **Versão** | Cada reenvio da mesma revisão em WIP (`R01 v1`, `v2`...), para ajustes que não mudam o selo. Quem envia decide entre nova versão e nova revisão. Só a equipe autora e a coordenação veem as versões |
| **Estado** | Pertence à **revisão**, não ao documento: a `R02` pode estar em WIP enquanto a `R01` segue Compartilhada |
| **Apontamento** | Problema ou pendência de projeto, registrado pela coordenação ou por um projetista de forma avulsa (por disciplina, podendo vincular uma prancha depois) ou direto em uma revisão |
| **RFI** | Pergunta da obra sobre uma prancha publicada. Tem número próprio no projeto (ex.: `RFI 014`) |

### Fase e estado

A **fase** diz quanto o projeto amadureceu e muda poucas vezes, em uma entrega. O **estado** diz quem já pode usar a revisão e muda no dia a dia. Dentro de cada fase, o documento percorre os estados de novo.

| Fase | O que "Publicado" quer dizer | A obra recebe? |
| :--- | :--- | :--- |
| Estudo preliminar | O cliente aprovou a ideia | Não |
| Anteprojeto | O cliente aprovou a solução | Não |
| Legal, quando necessário | O conjunto pode ir para a aprovação legal | Não |
| Pré-executivo | As disciplinas estão compatibilizadas; é a base do executivo | Não |
| Executivo | Pode ser executado | **Sim** |

- **Fases que a obra recebe:** o padrão é só o executivo; a coordenação pode marcar outras.
- **Mesma prancha em fases diferentes:** é reconhecida pela disciplina, pelo tipo, se o projeto o usar, pela folha e pelos campos extras do projeto, que precisam se manter entre as fases.
- **Ao enviar o primeiro arquivo da nova fase**, os apontamentos ainda em aberto na fase anterior seguem para o documento novo. Eles continuam ligados à revisão de origem.
- Cada disciplina pode estar em uma fase diferente, e o Legal pode correr em paralelo.

### Pastas: a pasta organiza, o estado controla

- **Pastas de estado:** WIP, Compartilhado, Publicado e Arquivado são o primeiro nível da árvore, e a mesma estrutura se repete dentro de cada uma. "Todos os documentos" reúne tudo em uma lista só.
- **São automáticas:** ninguém move arquivo entre elas; a revisão muda de pasta quando a coordenação a aprova ou publica. Um documento pode aparecer em mais de uma, cada qual com a sua revisão. Quem só vê um estado não vê esse nível.
- **Estrutura geral:** os dois níveis seguintes, disciplina e fase, vêm do código do documento. A coordenação escolhe a ordem deles e quais fases cada disciplina tem. Só fases marcadas viram pasta e aceitam envios; fase com documentos não pode ser desmarcada.
- **Subpastas:** abaixo desses níveis, o projetista cria, renomeia, move e exclui subpastas nas disciplinas da própria equipe; a coordenação, em qualquer uma. Os demais apenas navegam. A subpasta é criada uma vez e vale para todos os estados.
- **Mover um documento** leva todas as revisões e não altera código, revisão nem estado. Se a origem ou o destino tiver acesso liberado, muda quem vê o documento, e o sistema informa quem ganha e quem perde acesso. Mudar de disciplina ou fase não é mover: exige outro código e, portanto, outro documento.
- **Envio:** documento novo entra na subpasta aberta, se ela for da mesma disciplina e fase; senão, fica solto na fase. Nova revisão permanece onde o documento já está.
- **Exclusão:** só de pasta vazia.

### Liberação de acesso por pasta

- Só a coordenação libera. Ela escolhe uma pasta (disciplina, fase ou subpasta), uma equipe ou pessoa, o que poderá ser visto a mais (WIP, Compartilhado ou ambos) e, se quiser, até quando.
- **Só amplia.** Não existe bloqueio que esconda de alguém o que o papel permite ver.
- Vale para ver e baixar, também nas subpastas. Não permite enviar, pedir aprovação nem decidir, e **não mostra apontamentos internos**.
- Liberar e remover ficam na auditoria.

### Transições de estado

| De | Para | Quem | Regra |
| :--- | :--- | :--- | :--- |
| `WIP` | `COMPARTILHADO` | Projetista pede aprovação; coordenador aprova | Até a decisão, o documento não recebe arquivos nem tem revisão retomada. A equipe pode cancelar o pedido |
| `WIP` | `ARQUIVADO` | Automática | Quando chega uma revisão mais nova do documento. A Compartilhada e a Publicada não mudam |
| `ARQUIVADO` | `WIP` | A equipe autora retoma | Só uma revisão mais nova que todas as já compartilhadas. Volta com o mesmo número e os mesmos arquivos, e a que estava em WIP vai para Arquivado |
| `COMPARTILHADO` | `PUBLICADO` | Coordenador publica, sem pedido | Toda revisão passa antes por Compartilhado. O RXX não muda. O leitor pode ver `R00` e depois `R02` |
| `COMPARTILHADO` | `ARQUIVADO` | Automática | Quando uma revisão mais nova do documento é compartilhada |
| `PUBLICADO` | `ARQUIVADO` | Automática | Somente quando uma revisão mais nova do documento é **publicada** |

**Publicação com ressalvas:** ao publicar, o coordenador pode registrar ressalvas em texto.
- O estado continua `PUBLICADO`; a ressalva não cria um estado novo.
- Quem vê a revisão vê as ressalvas, inclusive a obra e o cliente, em destaque e antes de baixar.
- O texto não pode ser alterado depois. Para retirar a ressalva, publica-se uma nova revisão.

**Devolução**, sempre com motivo:
- A revisão volta a ser editável em WIP, mas a versão devolvida não recebe mais nada. A correção chega como nova versão ou nova revisão, como a equipe preferir.
- Só o pedido de aprovação é devolvido. Uma revisão compartilhada que não serve para publicar segue como está até chegar um novo RXX, que passa por aprovação.

**Ao pedir aprovação**, a equipe pode escrever o que mudou na revisão, texto que todos os que a veem leem, e escolhe um destino para cada apontamento em aberto do documento:

| Destino | Efeito |
| :--- | :--- |
| Resolvido nesta revisão | Se o pedido for aprovado, passa a `RESOLVIDO`, com a revisão em que foi resolvido. Se devolvido ou cancelado, nada muda |
| Continua interno (padrão dos internos) | Nada muda; segue visível só para a equipe autora e a coordenação |
| Liberar para equipes | Se o pedido for aprovado, passa a ficar visível para todas as equipes ou para as equipes selecionadas, podendo trocar o responsável. Se devolvido ou cancelado, continua interno |
| Continua em aberto (padrão dos que outras equipes já veem) | Nada muda |

### Apontamentos: avisam, não travam

- **Nenhum apontamento bloqueia envio, compartilhamento, publicação ou mudança de fase.** Quem aprova vê os que estão em aberto e decide. Compartilhado quer dizer "pode servir de referência", não "sem problemas".
- **Visibilidade em três modos:**
  - **Interno:** apenas a coordenação e a equipe que responde hoje pela disciplina do apontamento. Todo apontamento ligado a uma revisão em `WIP` permanece `INTERNO` até o compartilhamento, e não se vincula revisão em `WIP` a um apontamento já visível a outras equipes.
  - **Equipes escolhidas:** coordenação, equipe da disciplina e as equipes selecionadas.
  - **Todas as equipes:** coordenação e todos os projetistas ativos do projeto (inclusive equipes criadas no futuro).
- **Gerir quem vê:** em apontamentos sem prancha ou ligados a revisão `COMPARTILHADO`/`PUBLICADO`, a equipe da disciplina e a coordenação podem adicionar e remover equipes enquanto não estiverem encerrados, sempre mantendo o responsável atual visível (ou reatribuindo-o na mesma operação).
- **Entre disciplinas:** é um só apontamento, na disciplina (e no documento, se vinculado) que precisa mudar, com um só responsável. Outro documento já compartilhado ou publicado pode entrar como relacionado, e o apontamento aparece nos dois.
- **Reabrir:** o autor, o responsável, a equipe da disciplina ou a coordenação devolve um item `RESOLVIDO` ou `ENCERRADO` para `EM_ANDAMENTO`, sem justificativa obrigatória. A auditoria registra quem reabriu.

### RFI: da pergunta à resposta

| Etapa | Quem | Status |
| :--- | :--- | :--- |
| Abre a pergunta em uma prancha publicada que a obra recebe | Obra | `ABERTO` |
| Escolhe o responsável e confirma o prazo, ou responde ela mesma | Coordenação | `EM_ANDAMENTO` |
| Responde | Responsável, equipe da disciplina ou coordenação | `RESOLVIDO`, exibido como "Respondido" |
| Encerra ou devolve com nova dúvida | Obra; a coordenação também pode encerrar | `ENCERRADO`, ou volta a `EM_ANDAMENTO` |

- Todo RFI passa pela coordenação. A obra não escolhe o responsável.
- Tudo o que se escreve no RFI fica visível para a obra, e a tela avisa quem responde.
- A obra vê RFIs, nunca apontamentos. O cliente não vê nenhum dos dois.
- RFI não muda de fase: continua ligado à prancha em que foi aberto.

### Invariantes (regras que JAMAIS podem ser violadas)

1. **Isolamento por projeto:** ninguém acessa dados de projetos dos quais não é membro. Única exceção: o administrador geral vê e altera nome, equipes, membros e convites de qualquer projeto, nunca o seu conteúdo. Do armazenamento, vê só o total usado por todos os projetos juntos.
2. **Isolamento do WIP:** só o veem a equipe autora, a coordenação e quem recebeu liberação vigente para a pasta. Isso vale também em buscas, notificações, apontamentos, links de download e pastas: subpasta sem nenhum documento visível para a pessoa não aparece, salvo para quem pode organizá-la, e as contagens só incluem o que ela pode ver. Apontamento interno não é alcançado por liberação.
3. **Imutabilidade:** arquivo enviado nunca é sobrescrito nem apagado pelo fluxo normal.
4. **Segregação:** só a coordenação aprova transições, e um coordenador não pertence a equipe de projeto no mesmo projeto.
5. **Nomenclatura:** nenhum arquivo fora do padrão do projeto entra no CDE.
6. **Vigência única:** cada documento tem no máximo uma revisão em `WIP`, uma em `COMPARTILHADO` e uma em `PUBLICADO`.
7. **Auditoria:** toda ação crítica gera registro que não pode ser editado nem excluído.
8. **Obra só com o que pode executar:** pelo papel, a obra nunca vê revisão de uma fase que a coordenação não marcou, mesmo que esteja publicada.

---

## 5. Histórias de Usuário e Funcionalidades

### F00 — Fundação
- **Histórias:**
  - Como administrador geral, quero criar projetos e indicar quem os coordena, para que cada equipe comece em um ambiente próprio.
  - Como coordenador, quero organizar equipes e membros, para que cada um veja só o que lhe cabe.
  - Como convidado, quero criar minha conta e já encontrar meus projetos, para não depender de alguém me cadastrar.
- **Regras chave:** cadastro, login e recuperação de senha; administrador geral; criação e seleção de projeto; equipes, membros, convites e os quatro papéis; base da auditoria; navegação com o menu de cada papel. Cada disciplina pertence a, no máximo, uma equipe do projeto.

### F01 — Disciplinas, nomenclatura e fases por projeto
- **Histórias:**
  - Como coordenador, quero cadastrar as disciplinas do projeto, para que equipes, nomes de arquivo, pastas e apontamentos usem a mesma lista.
  - Como coordenador, quero definir o padrão de nomes do projeto, para que todos os arquivos sejam identificáveis.
- **Regras chave:**
  - Disciplinas: cadastrar várias de uma vez, alterar, excluir e ligar a uma equipe. O projeto começa com uma lista padrão. Disciplina com documentos não pode ser excluída nem mudar de código.
  - Campos, separador e listas de códigos configuráveis, partindo do modelo `OBRA-ARQ-EX-PL-FXXX-RXX`. A coordenação pode acrescentar a empresa, o centro de custo e uma descrição livre; nenhum deles distingue um documento de outro.
  - Teste de um nome de exemplo na própria tela de configuração.
  - Estrutura geral de pastas: ordem dos níveis, fases de cada disciplina e fases que a obra recebe.
  - Mudanças no padrão valem para novos envios, também de novas revisões, e não invalidam documentos existentes.
  - **Com documentos enviados**, trava o que identifica a prancha: incluir ou tirar o tipo ou um campo extra, o formato da folha, os códigos em uso e o reaproveitamento do código de outra fase. O resto continua livre, e a tela mostra o motivo de cada trava.

### F02 — Envio em lote e revisões
- **História:** Como projetista, quero enviar vários arquivos e corrigir os nomes ali mesmo, para não precisar renomear no computador e reenviar.
- **Regras chave:**
  - Uma tabela mostra os campos lidos de cada nome e destaca os inválidos; a correção usa as listas de códigos do projeto.
  - Em WIP, um arquivo alterado entra como nova versão da mesma revisão ou como revisão nova. O número no nome já traz a escolha, e a pessoa pode trocá-la na tela.
  - Ao enviar uma nova versão ou revisão, a pessoa pode anotar o que mudou. Só a equipe autora e a coordenação leem essa anotação. Se a aprovação é pedida no mesmo envio (F03), o texto também acompanha o pedido, e a tela avisa quem o lerá.
  - A equipe autora pode retomar uma revisão arquivada, pela aba Revisões do documento.
  - A conferência aponta também RXX diferente do esperado, nomes repetidos, disciplina de outra equipe, fase não prevista para a disciplina, formato não aceito e tamanho acima do limite.
  - Os arquivos válidos seguem sem esperar os demais.
  - A lista principal mostra **uma linha por documento**, com a revisão vigente para quem está olhando; as outras ficam no histórico.
  - Navegação por pastas de estado e organização de subpastas, com as regras da seção 4. Criar, renomear, mover e excluir ficam na auditoria.
  - **Acesso à pasta:** a coordenação vê quem alcança a pasta pelo papel e quem recebeu liberação, libera e remove.
  - **Abrir um documento:** um clique mostra os detalhes ao lado da lista; "Abrir" leva à página do documento, com link próprio, a prancha em PDF e as revisões e o histórico ao lado. Formatos sem PDF mostram os dados do arquivo e o botão de baixar.
  - A página mostra as outras fases da mesma prancha que a pessoa pode ver, e uma tela explica a relação entre fases e estados com esse exemplo.
  - Todo download é registrado: quem, qual revisão e quando.

### F03 — Fluxo ISO 19650 e aprovações
- **História:** Como coordenador, quero aprovar, devolver e publicar os documentos, para controlar o que circula entre equipes e o que chega à obra.
- **Regras chave:**
  - Transições, ressalvas, devolução e texto do que mudou, da seção 4.
  - O projetista pede aprovação ao enviar, com a opção já marcada, ou depois, pela página do documento.
  - Fila de aprovação comum a todos os coordenadores do projeto; decisão na fila, na página do documento ou em lote. Ao decidir, a tela diz quem passará a ver a revisão.
  - A coordenação publica as compartilhadas, uma a uma ou em lote. Se houver revisão mais nova a caminho, a tela avisa, sem impedir.
  - Quem coordena pode decidir sobre o que ele mesmo enviou ou pediu quando era projetista. A tela avisa, e a auditoria registra.
  - Consulta à auditoria, só para a coordenação.

### F04 — Apontamentos por revisão e por disciplina
- **História:** Como coordenador ou projetista, quero registrar um problema de forma avulsa por disciplina ou direto em uma revisão, para acompanhar sua solução dentro da equipe ou com as equipes escolhidas.
- **Regras chave:**
  - Visibilidade em três modos (`INTERNO`, `EQUIPES_SELECIONADAS` e `TODAS_EQUIPES`), destinos ao pedir aprovação (aplicados somente na aprovação) e reabertura, com as regras da seção 4. O formulário e o apontamento sempre dizem quem pode vê-lo.
  - **Obrigatórios:** disciplina (ou documento e revisão, que determinam a disciplina), título, pavimento, responsável e prazo. **Opcionais:** documento e revisão (podendo vincular uma prancha principal da mesma disciplina depois na edição), descrição, local, imagens e um documento relacionado, já compartilhado ou publicado.
  - Status (`ABERTO`, `EM_ANDAMENTO`, `RESOLVIDO`, `ENCERRADO`) e comentários.
  - "Criar e adicionar outro" mantém o contexto (disciplina ou documento/revisão, pavimento e responsável).
  - **Localização:** pavimento escolhido em uma lista ou digitado e local em texto livre (ex.: "Shaft da cozinha").
  - **Ponto na prancha (opcional, quando há prancha vinculada):** ao criar ou depois, a pessoa marca no PDF onde está o problema. Escolher a marca abre o apontamento, e o apontamento leva à marca. Ela pertence ao arquivo em que foi feita e não passa para a nova revisão, em que o desenho pode ter mudado. Só aparece para quem pode ver o apontamento **e** aquele arquivo.
  - **Prioridade:** `BAIXA`, `MEDIA` (padrão) ou `ALTA`.
  - **Imagens:** várias por apontamento, coladas com Ctrl+V ou escolhidas no computador, na criação ou depois; quem pode editar também pode remover imagens enquanto o apontamento não estiver encerrado.
  - A lista alterna entre **cards** (padrão), **tabela** e **Kanban** (por status), com os mesmos filtros — incluindo filtro por **disciplina**; abrir um item mostra suas imagens ao lado.
  - O responsável, a equipe da disciplina ou a coordenação marca como resolvido; o autor ou a coordenação encerra.
  - Ao surgir nova revisão, apontamentos não encerrados seguem visíveis no documento, com a revisão de origem. Quem não abre mais essa revisão, por estar arquivada, continua lendo o apontamento, sem a marca na prancha.
  - Apontamentos em aberto geram alerta na aprovação, mas não a bloqueiam.

### F05 — Notificações
- **História:** Como membro do projeto, quero ser avisado do que me afeta, para agir sem precisar conferir o CDE o tempo todo.
- **Regras chave:**
  - No sistema: pedido de aprovação, aprovação, devolução, nova revisão compartilhada ou publicada, apontamento atribuído ou atualizado, RFI aberto, encaminhado, respondido ou devolvido com dúvida (os de RFI entram na F08), e acesso liberado a uma pasta.
  - Nova revisão compartilhada ou publicada avisa todos os que a veem. As decisões próximas, do mesmo autor e da mesma disciplina, viram um só aviso.
  - Comentário, prazo alterado, resolução, encerramento e reabertura de um apontamento avisam o autor e o responsável.
  - **Quem baixou uma revisão é avisado quando ela é substituída**, se puder ver a nova.
  - Quem fez a ação não é avisado dela. Um aviso some quando a pessoa deixa de poder ver o item.
  - O que não foi lido vai em um resumo diário por e-mail, que nasce ligado e cada pessoa pode desligar em Meu perfil.
  - O convite também vai por e-mail e mantém o link na tela.
  - Falha no e-mail não impede nem desfaz a ação de origem.

### F06 — Revisão correta
- **História:** Como projetista ou obra, quero confirmar se o arquivo que tenho é o vigente, para não trabalhar sobre material desatualizado.
- **Regras chave:**
  - Selo "Vigente" ou "Substituída" onde a revisão aparecer, com atalho para a atual.
  - Link permanente do documento, que abre a revisão vigente para aquele usuário.
  - Arquivo baixado com código, revisão, estado e, se houver, a indicação de ressalvas no nome.
  - **Verificar arquivo:** compara um arquivo local com os registrados e informa se é o vigente e se tem ressalvas, sem enviá-lo. O resultado não revela a existência de revisões que o usuário não pode ver. Exceção: uma revisão que já foi compartilhada e está arquivada responde "desatualizada" a quem podia vê-la, e não "desconhecida".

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
  - *Pedido:* o de aprovação, para compartilhar. Publicar não passa por pedido.
  - *Devolvidos:* pedidos devolvidos sobre o total de decididos no período.

### F08 — RFIs da obra
- **História:** Como equipe de obra, quero perguntar sobre uma prancha publicada e receber a resposta no mesmo lugar, para executar sem depender de mensagens soltas.
- **Regras chave:**
  - Fluxo, visibilidade e numeração da seção 4.
  - **A obra preenche:** pergunta, pavimento, prazo da resposta e se o serviço está parado. Detalhes, local e fotos são opcionais; no celular, dá para tirar a foto na hora. Prancha e revisão já vêm preenchidas quando o RFI é aberto a partir dela.
  - Serviço parado define a prioridade como `ALTA`; nos demais casos, `MEDIA`.
  - Na lista da coordenação, os RFIs sem responsável aparecem primeiro; na da obra, os respondidos.

---

## 6. Mapa de Dependências e Ondas de Execução (`git worktree`)

| Onda | Feature | Depende de | Execução | Blast Radius (1/3/5) |
| :--- | :--- | :--- | :--- | :--- |
| **Onda 0** | `F00` Fundação | — | Sequencial | Alto (5) |
| **Onda 1** | `F01` Disciplinas, nomenclatura e fases | `F00` | Sequencial | Alto (5) |
| **Onda 2** | `F02` Envio em lote e revisões | `F01` | Sequencial | Alto (5) |
| **Onda 3** | `F03` Fluxo ISO 19650 | `F02` | **Paralela** (worktree A) | Alto (5) |
| **Onda 3** | `F04` Apontamentos | `F02`; a última etapa depende de `F03` | **Paralela** (worktree B) | Médio (3) |
| **Onda 4** | `F05` Notificações | `F03`, `F04` | **Paralela** (worktree A) | Alto (5) |
| **Onda 4** | `F06` Revisão correta | `F03` | **Paralela** (worktree B) | Médio (3) |
| **Onda 4** | `F07` Painel da coordenação | `F03`, `F04` | **Paralela** (worktree C) | Médio (3) |
| **Onda 5** | `F08` RFIs da obra | `F04`, `F05` | Sequencial | Médio (3) |

**Portão antes da Onda 0:** arquitetura, design system e telas principais aprovados.

---

## 7. Restrições de Ambiente e Riscos do Piloto

| Tema | Situação | Tratamento no MVP |
| :--- | :--- | :--- |
| Formatos | PDF, DWG/DXF, IFC, RVT e outros nativos BIM; Word e Excel, só para baixar | Lista de formatos aceitos configurável |
| Tamanho por arquivo | O armazenamento escolhido (Cloudflare R2) aceita arquivos grandes de IFC e RVT | Teto inicial de 500 MB. O que exceder é recusado com aviso claro |
| Espaço total | 10 GB gratuitos, somando todos os projetos; todas as revisões são mantidas e o excedente é cobrado | Uso visível para a coordenação e o administrador geral, com alerta em 80%. Ao atingir o teto, novos envios são recusados |
| Troca de provedor | Os limites gratuitos podem não atender ao piloto | Limites são configuração; as regras de negócio não dependem do provedor |
| Hospedagem | O plano gratuito da Vercel é restrito a uso não comercial | Decidir o plano antes de iniciar o piloto |
| Backup e disponibilidade | Não contar com backup automático no plano gratuito; projetos inativos podem ser pausados | Definir cópia própria do banco e dos arquivos antes do piloto |

Limites conferidos na documentação oficial em 2026-12-26; fontes na seção 5 de `docs/ARCHITECTURE.md`.

---

## 8. Decisões a Confirmar

O texto acima já adota a coluna do meio. Mudar qualquer uma delas altera a spec indicada.

| Questão | Adotado neste documento | Confirmar até |
| :--- | :--- | :--- |
| Como os RFIs entram no painel? | Ainda sem regra; no protótipo, somam com os apontamentos. Sugestão: indicador próprio, porque RFI atrasado pode parar a obra | Spec da F08 |
| A obra também pode marcar o ponto na prancha ao abrir um RFI? | Ainda sem regra. Sugestão: sim, porque o RFI já nasce de uma prancha e usa a mesma base do apontamento | Spec da F08 |
| Quem encerra o RFI? | A obra e a coordenação | Spec da F08 |
| Os projetistas veem todos os RFIs? | Sim; só a equipe da disciplina, o responsável e a coordenação respondem | Spec da F08 |

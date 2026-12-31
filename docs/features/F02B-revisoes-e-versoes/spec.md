# Spec — F02B: Nova versão ou nova revisão, à escolha de quem envia

- **Status:** aprovada em 2026-12-30
- **Feature PRD:** `F02` (ajuste, antes da `F03`)
- **Blast Radius:** Alto (5): `visibilidade.ts`, `policies.ts`, confirmação do envio e migração
- **Revisão Humana Obrigatória:** Sim (pontos na seção 6)
- **Dependências:** `F02`, com a Entrega B na `main`

---

## 1. Resumo Técnico

Com uma revisão em `WIP`, quem envia escolhe: ajuste pequeno, com o mesmo selo, é uma **nova versão**; selo alterado é uma **nova revisão**, que arquiva a anterior. O número no nome do arquivo já traz a escolha. As telas passam a mostrar versões e revisões de forma compacta, e a equipe pode retomar uma revisão arquivada. O motivo está na ADR-013; o desenho, em `docs/prototipos/revisoes-e-versoes.html`.

**Fora desta entrega**

| Item | Onde entra |
| :--- | :--- |
| Aprovar, compartilhar, publicar e devolver | F03 |
| Impedir envio e retomada com pedido de aprovação em aberto | F03 |
| Apontamento feito em revisão que a pessoa não abre mais | F04 |
| Responder "desatualizada" ao verificar um arquivo antigo | F06 |
| Retomar uma versão antiga da mesma revisão | Sem feature: baixar e enviar de novo, como nova versão |

## 2. Regras

### RXX aceito no envio

| Situação do documento | RXX no arquivo | Efeito |
| :--- | :--- | :--- |
| Não existe | `R00` | Cria o documento e a revisão, na v1 |
| Tem `WIP` | O mesmo da `WIP` | Completa a versão atual ou abre a próxima |
| Tem `WIP` | O maior + 1 | Cria a revisão, na v1, e **arquiva a que estava em `WIP`** |
| Sem `WIP` | O maior + 1 | Cria a revisão, na v1 |

- "O maior" conta todas as revisões, também as arquivadas: um número nunca é reutilizado. Cada fase tem a sua contagem, a partir de `R00`.
- **Só a `WIP` é arquivada.** A compartilhada e a publicada seguem valendo até a F03 trocá-las.
- **Quando abre versão:** se aquele formato já foi enviado **na versão atual**. Um formato apenas herdado é trocado nela. Assim, o PDF e o DWG alterados, enviados juntos, formam uma só v2; hoje viram v2 e v3.
- **Herança:** uma versão nova herda da anterior os formatos que não recebeu. Uma revisão nova não herda nada; a página indica "DWG: na R00" a quem pode ver a `R00`.
- Arquivo idêntico (mesmo SHA-256) ao do mesmo formato na versão atual da revisão que o recebe é recusado e diz onde está. Em uma revisão nova é aceito: ela não herda nada, e o formato que não mudou precisa ir junto (ajuste de 2026-12-30).
- Envio sem título mantém o da revisão mais nova que não está arquivada. Assim, depois de retomar a `R00`, nem ela nem a `R02` seguinte recebem o título da `R01` arquivada (ajuste de 2026-12-30).
- No lote, os arquivos de um documento são todos da mesma revisão; se houver duas, as linhas são marcadas.
- Se a situação mudar entre a conferência e a confirmação, vale o RXX escolhido, conferido de novo. Se ele não for mais aceito, nada é gravado, e a linha pede nova escolha.

### Retomar

- Vale para uma revisão `ARQUIVADO` com número maior que o de todas as já compartilhadas.
- Ela volta a `WIP` com o mesmo número, os mesmos arquivos e as suas versões. A que estava em `WIP` vai para `ARQUIVADO` e também pode ser retomada.
- Só a equipe da disciplina retoma. A coordenação vê a revisão, mas não a ação: quem aprova não escolhe o conteúdo.
- Gera um evento, com a retomada, a arquivada e o motivo opcional.
- Uma revisão já substituída por outra compartilhada não volta: quem tem as duas confiaria no número maior. A equipe atualiza o selo e envia com o próximo RXX.

### O que mudou

- Texto opcional de até 200 caracteres, por arquivo, oferecido na tela Enviar quando o documento já existe. Um arquivo do mesmo documento no lote, com o campo vazio, recebe o texto digitado no outro.
- É gravado com o arquivo e, como ele, não muda depois. Aparece junto da versão e, no histórico, junto do envio.
- **Só a equipe da disciplina e a coordenação o leem**, também depois de a revisão ser compartilhada: é anotação de trabalho. O texto que todos leem continua sendo o da submissão (F03).

### Data e nome do arquivo

- A data de uma revisão, na lista, no painel e na página, é a do último arquivo recebido (ajuste de 2026-12-30). A do primeiro envio, ao lado do histórico, contaria a quem não vê versões que houve outra.
- No histórico, quem não pode ver as versões só recebe mudanças de pasta posteriores ao primeiro envio que conhece.
- Quem não pode ver as versões lê o nome oficial do arquivo, o mesmo do download. O nome original pode citar a revisão de que ele saiu, e só a equipe da disciplina e a coordenação o leem.

### Visibilidade

| Quem | `ARQUIVADO` | Versões |
| :--- | :--- | :--- |
| `COORDENADOR` | Todas | Todas |
| `PROJETISTA` | Só as das disciplinas da sua equipe. **Deixa de ver as das outras** | Só as da sua equipe |
| `OBRA` e `LEITOR` | Nenhuma, como hoje | Nenhuma |
| Liberação de pasta | Não alcança: quem recebeu `WIP` vê só a `WIP` atual | Nenhuma, nem o número |

- Vale para lista, árvore, contagens, busca, página, histórico e download. Quem não pode ver recebe `NAO_ENCONTRADO`, inclusive por um link antigo.
- Trocar a equipe da disciplina passa as arquivadas e as versões à nova equipe, junto com o WIP.
- O histórico não mostra envio, arquivamento nem retomada de revisão que a pessoa não vê.

### Telas

- **Enviar:** quando há `WIP`, a coluna Revisão vira um seletor com as duas opções, "R00, nova versão (v3)" e "R01, revisão nova", já na que o nome indica. Abaixo da situação, o efeito: "A R00 vai para Arquivado". Trocar a opção em um arquivo troca nos outros do mesmo documento. O nome gravado usa a escolha. Junto do título, o campo "O que mudou".
- **Revisões** (painel lateral e página do documento): uma linha por revisão, com um só botão de baixar, que abre a escolha do formato; com um só formato, baixa direto. "3 versões" e "Arquivadas (3)" ficam recolhidas. O que mudou aparece abaixo da data, em cada versão. Clicar no número abre a revisão ou a versão na página. "Retomar" fica no menu da revisão e pede confirmação.
- **Lista:** a versão aparece ao lado do RXX, a partir da v2, para quem pode vê-la.

## 3. Arquivos e Camadas Afetadas

| Camada | Arquivo | Mudança |
| :--- | :--- | :--- |
| `src/core/domain/` | `documento.ts`, `envio.ts` | RXX aceito, abertura de versão, arquivamento, retomada, mensagens |
| `src/core/domain/` | `visibilidade.ts`, `policies.ts`, `eventos.ts` | `ARQUIVADO` só da própria equipe; `podeRetomarRevisao`; eventos |
| `src/core/use-cases/` | `conferir-lote`, `confirmar-envio`, `abrir-documento`, `listar-documentos`, `obter-historico`, `retomar-revisao` (criar) | Opções de RXX; arquivar ao confirmar; `allowedActions` por revisão; abrir uma versão |
| `src/infra/db/` | schema, repositório e migração nova | Colunas `compartilhada_em` e `o_que_mudou` |
| `src/app/` e `src/components/` | Enviar, lista, inspetor, página do documento, `HistoricoRevisoes`, `Baixar` | O que está em "Telas" |

## 4. Modelo de Dados

- `revisao.compartilhada_em`: nula para o que nunca saiu do `WIP`. `CHECK`: obrigatória em `COMPARTILHADO` e `PUBLICADO`. A migração preenche as existentes nesses estados e em `ARQUIVADO`, que até aqui só vinha deles.
- O índice de uma só revisão por estado continua valendo para `WIP`: a anterior é arquivada antes, na mesma transação.
- `envio.o_que_mudou` e `arquivo.o_que_mudou`: opcionais, com `CHECK` de tamanho. O trigger que protege `arquivo` não muda, e os documentos já enviados continuam como estão, sem o texto.

## 5. Decisões Técnicas e Trade-offs

1. **O RXX do nome decide**, sem pergunta extra: ele repete o selo da prancha. *Trade-off:* quem esquecer de mudar o nome cria uma versão; por isso a tela mostra o efeito antes do envio.
2. **Reaproveitar `ARQUIVADO`** em vez de criar um estado para o WIP superado. *Trade-off:* as outras equipes deixam de abrir o que antes viam arquivado.
3. **Retomar mantém o número**, para continuar igual ao selo e não duplicar arquivos.
4. **`compartilhada_em` em vez de deduzir dos eventos:** o limite da retomada, a F04 e a F06 precisam saber se a revisão já circulou.
5. **O espaço usado não muda:** cada arquivo enviado continua guardado.

## 6. Pontos para Revisão Humana

| # | Decisão | Por que olhar |
| :--- | :--- | :--- |
| 1 | Outras equipes deixam de ver arquivadas | Quem usava a `R01` como referência não a abre mais quando a `R02` é compartilhada |
| 2 | A coordenação não retoma | Se quiser a anterior, pede à equipe |
| 3 | Limite da retomada | Depois de compartilhada uma revisão mais nova, a antiga só volta como número novo |
| 4 | Formato herdado é trocado na versão atual | Um DWG enviado dias depois do PDF entra na mesma v2, em vez de abrir a v3 |
| 5 | "O que mudou" só para a equipe autora e a coordenação | As outras equipes leem o texto da submissão, na F03 |

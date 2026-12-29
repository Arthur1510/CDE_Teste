# Spec — F01: Disciplinas, nomenclatura e fases por projeto

- **Feature PRD:** `F01`
- **Blast Radius:** Alto (5), porque inclui migração e `policies.ts`
- **Revisão Humana Obrigatória:** Sim (pontos na seção 6), aprovada em 2026-12-28
- **Dependências:** `F00`. Não depende da nuvem: tudo roda em `APP_RUNTIME=local`

---

## 1. Resumo Técnico

A coordenação passa a cadastrar as disciplinas do projeto, definir o padrão de nomes e escolher as fases de cada disciplina e as que a obra recebe. São três abas novas em Configurações: **Disciplinas**, **Nomenclatura** e **Pastas**. A disciplina é o eixo comum: ela liga a equipe que envia, o código no nome do arquivo e a pasta e, a partir da F04, diz quem cuida dos apontamentos.

```text
                    ┌─▶ Equipe           quem envia e organiza (F00, F02)
Disciplina (ARQ) ───┼─▶ Nome do arquivo  RIA-ARQ-EX-PL-F001-R00 (F01)
                    ├─▶ Pasta            Disciplina × fase (F01, F02)
                    └─▶ Documento ─▶ Apontamento: equipe que resolve, filtro e painel (F04, F07)
```

**Fora desta feature**

| Item | Onde entra |
| :--- | :--- |
| Leitura de arquivos reais, formatos aceitos, tamanho, subpastas e contagem de documentos | F02 |
| Impedir a mudança de código, a exclusão de disciplina e a retirada de fase **com documentos** | F02, junto com a tabela de documentos (seção 5) |
| Aplicar "fases que a obra recebe" ao que a obra vê | F02 (`escopoDeVisibilidade`) |
| Apontamentos por disciplina | F04 |

---

## 2. Arquivos e Camadas Afetadas

### `src/core/`

| Arquivo | Responsabilidade |
| :--- | :--- |
| `domain/disciplina.ts` (editar) | Leitura do código (2 a 6 letras maiúsculas ou números), criação em lote, edição, exclusão e catálogo de sugestões |
| `domain/fase.ts` (criar) | As cinco fases, fixas e em ordem: `ESTUDO_PRELIMINAR`, `ANTEPROJETO`, `LEGAL`, `PRE_EXECUTIVO`, `EXECUTIVO`, com nome e o que "Publicado" quer dizer |
| `domain/padrao-nomenclatura.ts` (criar) | `PadraoNomenclatura`, o padrão inicial, suas regras e `lerNomeDeArquivo` |
| `domain/estrutura-pastas.ts` (criar) | `EstruturaPastas`, a estrutura inicial, suas regras e a prévia da árvore |
| `domain/equipe.ts` (editar) | Regra "equipe tem ao menos uma disciplina" também quando a mudança parte da disciplina |
| `domain/policies.ts` (editar) | `podeConfigurarPadroes`: só `COORDENADOR`. `allowedActions` de disciplina, padrão e estrutura |
| `domain/menu.ts` (editar) | Abas `DISCIPLINAS`, `NOMENCLATURA` e `PASTAS` |
| `domain/eventos.ts` (editar) | `DISCIPLINA_CRIADA`, `DISCIPLINA_ALTERADA`, `DISCIPLINA_EXCLUIDA`, `PADRAO_DEFINIDO`, `ESTRUTURA_DEFINIDA` |
| `ports/projeto-repository.ts` (editar) | Exclusão de disciplina; ler e gravar padrão e estrutura |
| `use-cases/gerenciar-disciplinas.ts` (criar) | `cadastrarDisciplinas`, `alterarDisciplina`, `excluirDisciplina` |
| `use-cases/definir-padrao.ts`, `testar-nome.ts`, `definir-estrutura-pastas.ts` (criar) | Um por arquivo |
| `use-cases/consultar-configuracoes.ts` (criar) | Leitura das três abas, com `allowedActions` |
| `use-cases/criar-projeto.ts`, `contexto.ts` (editar) | O projeto nasce com padrão e estrutura iniciais; `configurarProjeto` trava o projeto e exige a política nova |

### `src/infra/`

| Arquivo | Responsabilidade |
| :--- | :--- |
| `db/schema/f01-nomenclatura.ts` (criar) | Tabelas da seção 3 |
| `db/schema/f00-fundacao.ts` (editar) | `disciplina`: único (`projeto_id`, `id`), para as FKs compostas, e `CHECK` do código |
| `db/migrations/` (criar) | Tabelas, trigger e preenchimento dos projetos que já existem |
| `db/repositorios/projeto-repository.ts`, `db/erro-do-banco.ts` (editar) | Métodos novos; código de disciplina repetido vira `CONFLITO` |

### `src/components/` e `src/app/`

| Arquivo | Responsabilidade |
| :--- | :--- |
| `components/domain/ArvorePastas.tsx` (criar) | Árvore só de leitura, usada na prévia; a F02 acrescenta navegação e contagens |
| `configuracoes/disciplinas/` (criar) | Lista + painel, e o cadastro de várias de uma vez |
| `configuracoes/nomenclatura/` (criar) | Editor do padrão e teste de nome |
| `configuracoes/pastas/` (criar) | Ordem dos níveis, grade disciplina × fase, fases da obra e prévia |
| `configuracoes/actions.ts`, `tela.tsx` (editar) | Actions finas e as três abas |
| `configuracoes/equipes/equipes.tsx` (editar) | Atalho para Disciplinas, quando a pessoa tem essa aba |

---

## 3. Regras e Modelo de Dados

### Disciplinas
- O projeto continua nascendo com as 7 de hoje. A coordenação acrescenta quantas quiser, altera e exclui.
- **Cadastro de várias de uma vez:** uma linha por disciplina, com código, nome e equipe opcional; até 30 por envio. As sugestões (Climatização, Gás, Telecomunicações, SPDA, Automação, Interiores, Luminotécnico, Topografia...) preenchem linhas. **Ou todas entram, ou nenhuma**, e o erro aponta a linha.
- **Equipe:** pode ser escolhida aqui ou na aba Equipes; é o mesmo dado. Disciplina sem equipe é permitida, e a lista avisa: "Sem equipe: ninguém pode enviar".
- Tirar de uma equipe a sua última disciplina, por troca ou exclusão, devolve `CONFLITO` com o nome da equipe.
- Disciplina nova começa com todas as fases marcadas, menos Legal.

### Padrão de nomes
- **Cinco campos obrigatórios:** obra, disciplina, fase, folha e revisão. As regras do CDE dependem deles, por isso não podem ser removidos, só reordenados.
- **Tipo (opcional):** vem no padrão inicial, e a coordenação pode removê-lo e trazê-lo de volta. Sem ele, a chave da prancha usa só disciplina, folha e campos extras, então planta e corte não podem ter o mesmo número de folha; a tela avisa. A lista de tipos salva continua guardada enquanto o campo está fora.
- **Até 3 campos extras**, com nome e lista de códigos próprios (ex.: Bloco: `A`, `B`). Eles identificam a prancha. O nome é só um rótulo: por trás dele há um identificador fixo, e renomear o campo não muda a chave das pranchas.
- **Empresa e centro de custo (opcionais):** a contratante dos projetos (2 a 10 letras ou números) e o número do empreendimento (até 12 dígitos). Cada um tem um só código por projeto, e todo arquivo precisa trazê-lo exatamente (ex.: `ABC-10234-RIA-ARQ-EX-PL-F001-R00`). Aparecem no código do documento, mas não na chave da prancha, porque não distinguem uma folha de outra.
- **Descrição (opcional):** campo de texto livre que a coordenação pode acrescentar, uma vez e em qualquer posição (ex.: `RIA-ARQ-EX-PL-F001-R01-Planta baixa térreo`). É só metadado: não entra no código do documento, na revisão nem na chave da prancha. Pode faltar no nome, conter o separador e mudar de uma revisão para outra.
- **Configurável:** ordem dos campos, separador (`-` ou `_`), código de cada fase, lista de tipos e, na folha, letras do prefixo (0 a 2) e quantidade de dígitos (2 a 4). A revisão é sempre `RXX`. A obra é o código do projeto.
- **Códigos** têm só letras maiúsculas sem acento e números (1 a 6; disciplina, 2 a 6; empresa, 2 a 10; centro de custo, 1 a 12, só números), portanto nunca contêm o separador, e não se repetem na mesma lista.
- **Padrão inicial:** `OBRA-ARQ-EX-PL-FXXX-RXX`; fases `EP`, `AP`, `LG`, `PE`, `EX`; tipos `PL` Planta, `CT` Corte, `FA` Fachada, `DT` Detalhe, `MD` Memorial descritivo, `LM` Lista de materiais e `MO` Modelo.
- **Leitura:** ignora a extensão (letras e números depois do último ponto, com ao menos uma letra) e não diferencia maiúsculas, salvo na descrição, que é guardada como foi escrita. Os campos antes da descrição são lidos do início do nome, e os seguintes, do fim; o que sobra é a descrição. Se a quantidade de campos não bater, diz quantos eram esperados e quantos vieram. Senão, avalia **todos** os campos e devolve um resultado para cada um.
- **Limites:** até 100 tipos e 100 códigos por campo extra.
- **Na tela, cada campo do nome é um bloco clicável,** com um valor de exemplo. Escolher um abre só os ajustes dele: ordem, códigos e, se for opcional, tirá-lo do nome. A ordem muda arrastando ou pelos botões, e um só menu acrescenta os campos que ainda não estão no nome.
- **Teste de nome:** usa o que está na tela, mesmo antes de salvar. Avisa também se a fase não está prevista para a disciplina ou se a disciplina está sem equipe. Não grava nada.
- **Versões:** salvar uma mudança cria a versão seguinte; as anteriores nunca mudam. Salvar sem mudança não cria versão.

### Estrutura de pastas
- Ordem dos níveis: "Disciplina, depois fase" (inicial) ou "Fase, depois disciplina".
- Grade disciplina × fase, com ao menos uma fase por disciplina.
- **Fases que a obra recebe:** inicia só com Executivo; ao menos uma marcada. A tela avisa que a mudança também alcança o que já foi publicado.

### Tabelas (schema `cde`, com RLS)

| Tabela | Pontos que o banco garante |
| :--- | :--- |
| `padrao_nomenclatura` | Chave (`projeto_id`, `versao`); definição em JSON. Trigger recusa `UPDATE`, `DELETE` e `TRUNCATE`. Vale a maior versão |
| `estrutura_pastas` | Uma linha por projeto: ordem, fases da obra (não vazia e só com fases válidas) e `versao` |
| `disciplina_fase` | Chave (`disciplina_id`, `fase`), com FK composta por projeto. É apagada junto com a disciplina |

---

## 4. Fluxo Principal

```text
[Aba Disciplinas / Nomenclatura / Pastas]
   │ Server Action: Zod + sessão
   ▼
[configurarProjeto] trava o projeto ─ fora do alcance ─▶ NAO_ENCONTRADO
   │                                └ não coordena ────▶ NEGADO
   ▼
[domínio] valida ── versão da tela ≠ versão atual ─▶ CONFLITO ("Outra pessoa mudou...")
   ▼
[IUnitOfWork.run] grava + registrarEventos, na mesma transação
```

| Caso de uso | Entrada | Resultado |
| :--- | :--- | :--- |
| `cadastrarDisciplinas` | Lista de `{ codigo, nome, equipeId? }` | As criadas. Um evento por disciplina |
| `alterarDisciplina` | Código, nome e equipe | Um evento, se algo mudou |
| `excluirDisciplina` | `disciplinaId` | Remove também as suas fases |
| `definirPadrao` | Definição completa e `versaoBase` | Nova versão |
| `testarNome` | Nome e, se houver, a definição em edição | Resultado por campo, documento, revisão e avisos |
| `definirEstruturaPastas` | Ordem, fases por disciplina, fases da obra e `versaoBase` | Nova `versao` |

Cadastrar ou excluir disciplina também avança a `versao` da estrutura, para que uma grade aberta antes disso não seja salva incompleta.

---

## 5. Decisões Técnicas e Trade-offs

1. **Disciplina fora do padrão versionado.** Ela já é entidade, ligada à equipe; copiá-la para cada versão criaria duas fontes de verdade. *Trade-off:* o código não tem versões, então precisa ser travado quando houver documentos (F02).
2. **`disciplina_fase` em tabela, não em lista dentro da disciplina.** Na F02, o documento aponta para ela por FK, e o próprio banco impede retirar uma fase com documentos ou enviar para uma fase não prevista.
3. **Padrão em JSON imutável.** É sempre lido e gravado inteiro, e cada documento guardará a versão usada. *Descartado:* uma tabela por campo e por código.
4. **Fases fixas, com código configurável.** O PRD liga regras a cada fase (o que "Publicado" quer dizer, o que a obra recebe). *Descartado:* criar fases livres.
5. **Campos extras entram no reconhecimento da mesma prancha entre fases.** Sem isso, a `F001` do Bloco A e a do Bloco B seriam a mesma prancha. Ajusta o PRD e a arquitetura.
6. **Apontamento não guarda a disciplina.** Ele a herda do documento, então nunca diverge dela.
7. **Só a coordenação configura estas abas.** O administrador geral que não é membro continua com Projeto, Equipes e Membros (ADR-011).
8. **Teste de nome no servidor.** A UI não executa regras do `core/`, e a F02 usará a mesma função.
9. **Descrição como campo próprio, não como campo extra livre** (2026-12-29). Os extras identificam a prancha; um extra que não identifica exigiria marcar o papel de cada campo e abriria a porta para tirar da identidade um código já usado. *Trade-off:* só uma descrição por nome, para que a leitura pelas duas pontas não seja ambígua.
10. **Identificador do campo extra derivado do primeiro nome dele** (2026-12-29). Os padrões já gravados, que são imutáveis, ganham identificador ao serem lidos, sem migração. Ao salvar, as versões anteriores dizem com que nome cada campo saiu do padrão: criá-lo de novo com esse nome religa as pranchas, e um campo com outro nome nunca as herda.
11. **Conflito em Disciplinas e Equipes pelos valores de origem** (2026-12-29). O painel envia o que mostrava ao abrir; se o banco já tem outra coisa, a resposta é `CONFLITO`. *Descartado:* coluna de versão, que exigiria migração para o mesmo efeito.
12. **Empresa e centro de custo como campos próprios** (2026-12-29). Um campo extra com um só código faria quase o mesmo, mas entraria na chave da prancha: incluí-lo ou corrigi-lo desligaria as folhas já enviadas. Também gastaria duas das três vagas e limitaria o número a 6 dígitos.
13. **Tipo opcional** (2026-12-29). Deixou de ser obrigatório a pedido do usuário. *Trade-off:* ele participa da chave da prancha, então tirá-lo ou trazê-lo de volta com documentos enviados desligaria as folhas; ver o compromisso da F02.
14. **Campos clicáveis, no lugar da lista de campos** (2026-12-29). Com os campos opcionais, a lista chegou a cinco botões de adicionar e até três por linha, e os códigos ficavam longe do campo. *Descartado:* uma biblioteca de arrastar; o recurso do navegador basta, e os botões de ordem atendem teclado e toque.

### O que fica combinado para as próximas features

| Feature | Compromisso |
| :--- | :--- |
| F02 | FK do documento para `disciplina_fase`; travar código e exclusão de disciplina com documentos, com o motivo na tela; contagens na grade |
| F02 | Nova revisão de documento existente é conferida pela versão do padrão com que ele nasceu |
| F02 | O documento é reconhecido pela chave da prancha e pela fase, não pela igualdade do código escrito: incluir ou corrigir empresa ou centro de custo não pode criar outro documento. **Decidir na spec da F02**, porque a linha acima manda conferir pela versão antiga do padrão: depois da correção, a nova revisão traz o código antigo ou o novo, e qual deles é exibido |
| F02 | **Decidir na spec da F02** o que fazer ao tirar ou incluir o tipo, ou um campo extra, em projeto com documentos, porque os dois participam da chave da prancha: impedir, com o motivo na tela, ou converter. Se a descrição vier logo depois da fase, um nome antigo ainda com o tipo é aceito, e o tipo é lido como descrição |
| F02 | A descrição é gravada em cada revisão, e a lista mostra a da revisão exibida. Arquivos com o mesmo código e revisão ficam juntos mesmo com descrições diferentes |
| F02 | Ao exibir a descrição, neutralizar caracteres que invertem a direção do texto (como U+202E), que disfarçariam o nome do arquivo |
| F02 | Definir o que acontece ao trocar a equipe de uma disciplina que já tem documentos (pendência 10 da arquitetura) |
| F04 | A disciplina do documento define a equipe que pode resolver, os responsáveis sugeridos e o filtro da lista |

---

## 6. Pontos para Revisão Humana

| # | Decisão | Por que olhar |
| :--- | :--- | :--- |
| 1 | Cinco campos obrigatórios, o tipo opcional e até 3 extras | Define quanto cada projeto pode se afastar do modelo |
| 2 | Lista inicial de tipos (`PL`, `CT`, `FA`, `DT`, `MD`, `LM`, `MO`) | O PRD só cita `PL`; os demais são sugestão |
| 3 | Disciplina nova com todas as fases, menos Legal | Vale também para os projetos que já existem |
| 4 | A obra recebe ao menos uma fase, e a mudança alcança o que já foi publicado | Desmarcar uma fase tira da obra o que ela já via |
| 5 | Só a coordenação cadastra disciplinas | O administrador geral cria equipes, mas só com as disciplinas existentes |
| 6 | Migração que preenche projetos existentes | Roda em banco com dados |

---

## 7. Riscos e Pontos de Atenção

- **Padrão inicial em dois lugares:** a migração o grava em SQL, e o domínio, em TypeScript. Um teste compara os dois (C15).
- **Testes da F00 que listam as abas do coordenador** passam a esperar sete. É mudança de requisito, não enfraquecimento; as três abas do administrador não mudam.
- **Duas pessoas salvando:** a trava do projeto e a `versaoBase` evitam que uma apague a mudança da outra sem perceber.
- **Telas do Paper:** não foram conferidas para esta spec. A referência foi `docs/prototipos/cde-navegavel.html`, que não tem a aba Disciplinas.

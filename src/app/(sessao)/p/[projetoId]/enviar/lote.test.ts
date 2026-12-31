import { afterAll, describe, expect, it } from "vitest";
import type { LinhaConferida, OpcaoDeRevisao, ProblemaDaLinha } from "@/core/domain/envio";
import type { ArquivoConfirmado } from "@/core/use-cases/confirmar-envio";
import {
  arquivosAConferir,
  emAndamento,
  jaExiste,
  LOTE_VAZIO,
  opcaoEscolhida,
  pedidoDaLinha,
  pedidosProntos,
  podeCorrigir,
  podeTrocarOpcao,
  proximasDaFila,
  reduzir,
  resumir,
  resumirPedidos,
  TRANSFERENCIAS_SIMULTANEAS,
  valorDoCampo,
  type Etapa,
  type EventoDoLote,
  type LinhaDoLote,
  type Lote,
  type PedidoDeAprovacao,
} from "./lote";

const conferida = (problemas: readonly ProblemaDaLinha[] = [], avisos: readonly string[] = []): LinhaConferida => ({
  campos: [{ chave: "FASE", nome: "Fase", valor: "EX", significado: "Executivo" }],
  documento: null,
  disciplinaId: null,
  formato: "PDF",
  nomeFinal: null,
  titulo: null,
  revisaoEsperada: null,
  opcoesDeRevisao: null,
  problemas,
  avisos,
});
const FASE_ERRADA: ProblemaDaLinha = { campo: "FASE", mensagem: "Fase “EXE” não existe no padrão." };
const REPETIDA: ProblemaDaLinha = { campo: "NOME", mensagem: "Mesmo código, revisão e formato da linha 2." };
const CONFIRMADO: ArquivoConfirmado = {
  documentoId: "d1",
  arquivoId: "a1",
  codigo: "RIA-ARQ-EX-PL-F001",
  numero: 0,
  versaoInterna: 1,
  formato: "PDF",
};

const aplicar = (lote: Lote, ...eventos: EventoDoLote[]) => eventos.reduce(reduzir, lote);
const comArquivos = (...ids: number[]) =>
  reduzir(LOTE_VAZIO, {
    tipo: "ACRESCENTADOS",
    arquivos: ids.map((id) => ({ id, nome: `arquivo-${id}.pdf`, tamanho: 10 })),
  });
/** Responde ao pedido em aberto. O que não está em `resultados` fica pronto. */
const responder = (lote: Lote, resultados: Record<number, LinhaConferida> = {}) =>
  reduzir(lote, {
    tipo: "CONFERIDAS",
    pedido: lote.emConferencia!,
    linhas: lote.linhas.map(({ id }) => ({ id, conferida: resultados[id] ?? conferida() })),
  });
const linha = (lote: Lote, id: number) => lote.linhas.find((candidata) => candidata.id === id)!;
const etapas = (lote: Lote) => lote.linhas.map(({ etapa }) => etapa.nome);

/** Os eventos que levam a linha 1, já pronta, até cada etapa. */
const PEDIR: EventoDoLote = { tipo: "ENVIO_PEDIDO" };
const INICIAR: EventoDoLote = { tipo: "INICIADA", id: 1 };
const AUTORIZAR: EventoDoLote = { tipo: "AUTORIZADA", id: 1, tentativa: 1, envioId: "e1" };
const TRANSFERIR: EventoDoLote = { tipo: "TRANSFERIDA", id: 1, tentativa: 1 };
const CONFIRMAR: EventoDoLote = { tipo: "CONFIRMADA", id: 1, tentativa: 1, confirmado: CONFIRMADO };
const FALHAR: EventoDoLote = { tipo: "FALHOU", id: 1, tentativa: 1, mensagem: "Caiu.", soFaltaConfirmar: false };
const PEDIR_APROVACAO: EventoDoLote = { tipo: "PEDIDO_INICIADO", id: 1 };
const APROVACAO_PEDIDA: EventoDoLote = { tipo: "PEDIDO_FEITO", id: 1, tentativa: 1 };
const DESMARCAR: EventoDoLote = { tipo: "OPCAO_ESCOLHIDA", pedirAprovacao: false };
const MARCAR: EventoDoLote = { tipo: "OPCAO_ESCOLHIDA", pedirAprovacao: true };

const pronta = responder(comArquivos(1));
const EM_CADA_ETAPA: Record<Etapa["nome"], Lote> = {
  CONFERINDO: comArquivos(1),
  COM_PROBLEMA: responder(comArquivos(1), { 1: conferida([FASE_ERRADA]) }),
  PRONTA: pronta,
  CALCULANDO_HASH: aplicar(pronta, PEDIR, INICIAR),
  ENVIANDO: aplicar(pronta, PEDIR, INICIAR, AUTORIZAR),
  CONFIRMANDO: aplicar(pronta, PEDIR, INICIAR, AUTORIZAR, TRANSFERIR),
  CONCLUIDA: aplicar(pronta, PEDIR, INICIAR, AUTORIZAR, TRANSFERIR, CONFIRMAR, PEDIR_APROVACAO, APROVACAO_PEDIDA),
  COM_FALHA: aplicar(pronta, PEDIR, INICIAR, FALHAR),
};
const NOMES = Object.keys(EM_CADA_ETAPA) as Etapa["nome"][];

describe("cada linha está em uma só etapa (C78)", () => {
  it.each(NOMES)("%s: o caminho até ela é o esperado, e o resumo a conta uma vez", (nome) => {
    const lote = EM_CADA_ETAPA[nome];
    expect(etapas(lote)).toEqual([nome]);
    const { total, ...partes } = resumir(lote);
    expect(total).toBe(1);
    expect(Object.values(partes).reduce((soma, parte) => soma + parte)).toBe(1);
  });

  it("guarda o que a tela mostra em cada uma", () => {
    expect(linha(EM_CADA_ETAPA.ENVIANDO, 1).etapa).toEqual({ nome: "ENVIANDO", envioId: "e1", percentual: 0 });
    const aMeio = reduzir(EM_CADA_ETAPA.ENVIANDO, { tipo: "PROGREDIU", id: 1, tentativa: 1, percentual: 40 });
    expect(linha(aMeio, 1).etapa).toMatchObject({ percentual: 40 });
    expect(linha(EM_CADA_ETAPA.CONCLUIDA, 1).etapa).toMatchObject({ confirmado: CONFIRMADO });
    expect(linha(EM_CADA_ETAPA.COM_FALHA, 1).etapa).toMatchObject({ mensagem: "Caiu." });
  });
});

describe("transição que não cabe na etapa atual não altera nada (C78)", () => {
  const TRANSICOES: readonly [EventoDoLote, readonly Etapa["nome"][]][] = [
    [{ tipo: "CORRIGIDA", id: 1, campo: "FASE", valor: "PE" }, ["CONFERINDO", "COM_PROBLEMA", "PRONTA"]],
    [PEDIR, ["PRONTA"]],
    // Só a que está na fila começa, e nenhuma destas está.
    [INICIAR, []],
    [AUTORIZAR, ["CALCULANDO_HASH"]],
    [{ tipo: "PROGREDIU", id: 1, tentativa: 1, percentual: 50 }, ["ENVIANDO"]],
    [TRANSFERIR, ["ENVIANDO"]],
    [CONFIRMAR, ["CONFIRMANDO"]],
    [FALHAR, ["CALCULANDO_HASH", "ENVIANDO", "CONFIRMANDO"]],
    [{ tipo: "TENTADA_DE_NOVO", id: 1 }, ["COM_FALHA"]],
    [{ tipo: "REMOVIDA", id: 1 }, NOMES.filter((nome) => nome !== "CONFIRMANDO")],
    [{ tipo: "LIMPADAS" }, ["CONFERINDO", "COM_PROBLEMA", "PRONTA", "CONCLUIDA", "COM_FALHA"]],
  ];
  const casos = TRANSICOES.flatMap(([evento, aceitas]) =>
    NOMES.map((nome) => [evento.tipo, nome, aceitas.includes(nome), evento] as const),
  );

  it.each(casos)("%s em %s muda o lote: %s", (_, nome, muda, evento) => {
    const antes = EM_CADA_ETAPA[nome];
    const depois = reduzir(antes, evento);
    if (muda) expect(depois).not.toBe(antes);
    else expect(depois).toBe(antes);
  });

  it("linha que não existe, ou que já saiu, também não altera nada", () => {
    const semLinha = reduzir(EM_CADA_ETAPA.ENVIANDO, { tipo: "REMOVIDA", id: 1 });
    for (const [evento] of TRANSICOES) expect(reduzir(semLinha, evento)).toBe(semLinha);
  });

  it("só falta confirmar apenas o que já estava confirmando", () => {
    const falha = { ...FALHAR, soFaltaConfirmar: true };
    expect(linha(reduzir(EM_CADA_ETAPA.ENVIANDO, falha), 1).etapa).toMatchObject({ retomada: { de: "CONFERENCIA" } });
    expect(linha(reduzir(EM_CADA_ETAPA.CONFIRMANDO, falha), 1).etapa).toMatchObject({
      retomada: { de: "CONFIRMACAO", envioId: "e1" },
    });
  });
});

describe("respostas atrasadas (C78)", () => {
  it("a conferência anterior à última correção é ignorada, e outra é pedida", () => {
    const conferindo = comArquivos(1, 2);
    const corrigido = reduzir(conferindo, { tipo: "CORRIGIDA", id: 1, campo: "FASE", valor: "PE" });
    expect(corrigido.emConferencia).toBe(conferindo.emConferencia);

    const depois = responder(corrigido, { 1: conferida([FASE_ERRADA]) });
    expect(depois.linhas).toBe(corrigido.linhas);
    expect(depois.emConferencia).toBeGreaterThan(conferindo.emConferencia!);
    expect(etapas(responder(depois))).toEqual(["PRONTA", "PRONTA"]);
  });

  it("arquivos concluídos durante a conferência não descartam a resposta: a correção não espera o fim do lote", () => {
    const emEnvio = aplicar(responder(comArquivos(1, 2), { 2: conferida([FASE_ERRADA]) }), PEDIR, INICIAR, AUTORIZAR, TRANSFERIR);
    const corrigido = reduzir(emEnvio, { tipo: "CORRIGIDA", id: 2, campo: "FASE", valor: "PE" });
    const concluido = reduzir(corrigido, CONFIRMAR);
    expect(concluido.pedido).toBeGreaterThan(corrigido.pedido);
    const respondido = responder(concluido);
    expect(etapas(respondido)).toEqual(["CONCLUIDA", "PRONTA"]);
    expect(respondido.emConferencia).toBeNull();
    // A mensagem pode citar o arquivo que acabou de ser concluído.
    const comRepeticao = responder(concluido, { 2: conferida([REPETIDA]) });
    expect(etapas(comRepeticao)).toEqual(["CONCLUIDA", "COM_PROBLEMA"]);
    expect(comRepeticao.emConferencia).toBe(concluido.pedido);
  });

  it("resposta repetida ou de um pedido que não está em aberto não altera nada", () => {
    const lote = EM_CADA_ETAPA.PRONTA;
    const linhas = [{ id: 1, conferida: conferida([FASE_ERRADA]) }];
    for (const pedido of [0, 1, 99]) expect(reduzir(lote, { tipo: "CONFERIDAS", pedido, linhas })).toBe(lote);
    expect(reduzir(lote, { tipo: "CONFERENCIA_FALHOU", pedido: 1, mensagem: "Caiu." })).toBe(lote);
  });

  it("o que chega de uma tentativa anterior não mexe na atual", () => {
    const novaTentativa = aplicar(
      responder(reduzir(EM_CADA_ETAPA.COM_FALHA, { tipo: "TENTADA_DE_NOVO", id: 1 })),
      INICIAR,
      { ...AUTORIZAR, tentativa: 2, envioId: "e2" },
    );
    expect(linha(novaTentativa, 1)).toMatchObject({ tentativa: 2, etapa: { nome: "ENVIANDO", envioId: "e2" } });
    const atrasados = [{ ...AUTORIZAR }, { tipo: "PROGREDIU", id: 1, tentativa: 1, percentual: 90 }, TRANSFERIR, CONFIRMAR, FALHAR] as const;
    for (const atrasado of atrasados) expect(reduzir(novaTentativa, atrasado)).toBe(novaTentativa);
  });
});

describe("conferência do lote", () => {
  it("corrigir uma linha deixa as outras como estão até a resposta, que pode criar ou resolver repetição nelas", () => {
    const antes = responder(comArquivos(1, 2, 3), { 1: conferida([REPETIDA]), 2: conferida([REPETIDA]) });
    const corrigido = reduzir(antes, { tipo: "CORRIGIDA", id: 2, campo: "FOLHA", valor: "F002" });
    expect(etapas(corrigido)).toEqual(["COM_PROBLEMA", "CONFERINDO", "PRONTA"]);
    expect([corrigido.linhas[0], corrigido.linhas[2]]).toEqual([antes.linhas[0], antes.linhas[2]]);
    expect(etapas(responder(corrigido, { 3: conferida([REPETIDA]) }))).toEqual(["PRONTA", "PRONTA", "COM_PROBLEMA"]);
  });

  it("mostra a correção enquanto o servidor não responde e, depois, o valor como ele o leu", () => {
    const antes = EM_CADA_ETAPA.COM_PROBLEMA;
    expect(valorDoCampo(linha(antes, 1), "FASE")).toBe("EX");
    const corrigido = reduzir(antes, { tipo: "CORRIGIDA", id: 1, campo: "FASE", valor: "pe" });
    expect(valorDoCampo(linha(corrigido, 1), "FASE")).toBe("pe");
    expect(valorDoCampo(linha(responder(corrigido), 1), "FASE")).toBe("EX");
    expect(arquivosAConferir(corrigido)).toEqual([{ nome: "arquivo-1.pdf", tamanho: 10, correcoes: { FASE: "pe" }, titulo: "" }]);
  });

  it("o mesmo valor de novo não pede outra conferência", () => {
    const lote = EM_CADA_ETAPA.PRONTA;
    expect(reduzir(lote, { tipo: "CORRIGIDA", id: 1, campo: "FASE", valor: "EX" })).toBe(lote);
    expect(reduzir(lote, { tipo: "CORRIGIDA", id: 1, campo: "TITULO", valor: "" })).toBe(lote);
  });

  it("remover uma linha pede outra só se alguma mensagem pode citar posições", () => {
    const semCitacao = responder(comArquivos(1, 2), { 2: conferida([FASE_ERRADA]) });
    expect(reduzir(semCitacao, { tipo: "REMOVIDA", id: 1 }).emConferencia).toBeNull();
    const emOutraRevisao = { campo: "REVISAO", mensagem: "As linhas 1 e 2 são do mesmo documento, em revisões diferentes." } as const;
    for (const citada of [
      conferida([REPETIDA]),
      conferida([emOutraRevisao]),
      conferida([], ["As linhas 1 e 2 têm títulos diferentes."]),
    ]) {
      const lote = responder(comArquivos(1, 2), { 2: citada });
      expect(reduzir(lote, { tipo: "REMOVIDA", id: 1 }).emConferencia).not.toBeNull();
    }
    // Com uma resposta a caminho, ela já traria as posições antigas.
    const aCaminho = comArquivos(1, 2);
    const removida = reduzir(aCaminho, { tipo: "REMOVIDA", id: 1 });
    expect(responder(removida).linhas).toBe(removida.linhas);
  });

  it("quem já está em envio continua no lote, para a repetição ser vista, mas a resposta não o altera", () => {
    const enviando = aplicar(EM_CADA_ETAPA.ENVIANDO, {
      tipo: "ACRESCENTADOS",
      arquivos: [{ id: 2, nome: "outro.pdf", tamanho: 5 }],
    });
    expect(arquivosAConferir(enviando).map(({ nome }) => nome)).toEqual(["arquivo-1.pdf", "outro.pdf"]);
    const depois = responder(enviando, { 1: conferida([REPETIDA]), 2: conferida([REPETIDA]) });
    expect(depois.linhas[0]).toBe(enviando.linhas[0]);
    expect(etapas(depois)).toEqual(["ENVIANDO", "COM_PROBLEMA"]);
  });

  it("a concluída só guarda o lugar: o mesmo nome, depois dela, é uma nova versão, e não repetição", () => {
    const repetida = responder(
      reduzir(EM_CADA_ETAPA.CONFIRMANDO, { tipo: "ACRESCENTADOS", arquivos: [{ id: 2, nome: "arquivo-1.pdf", tamanho: 9 }] }),
      { 2: conferida([REPETIDA]) },
    );
    const concluida = reduzir(repetida, CONFIRMAR);
    expect(concluida.linhas[1]).toBe(repetida.linhas[1]);
    expect(concluida.emConferencia).not.toBeNull();
    expect(arquivosAConferir(concluida)).toMatchObject([{ nome: "" }, { nome: "arquivo-1.pdf" }]);
    expect(etapas(responder(concluida))).toEqual(["CONCLUIDA", "PRONTA"]);
  });

  it("se a conferência falha, só quem esperava por ela falha, e tentar de novo não envia o que não foi pedido", () => {
    const lote = reduzir(EM_CADA_ETAPA.PRONTA, { tipo: "ACRESCENTADOS", arquivos: [{ id: 2, nome: "b.pdf", tamanho: 1 }] });
    const falhou = reduzir(lote, { tipo: "CONFERENCIA_FALHOU", pedido: lote.emConferencia!, mensagem: "Sem conexão." });
    expect(etapas(falhou)).toEqual(["PRONTA", "COM_FALHA"]);
    const refeita = responder(reduzir(falhou, { tipo: "TENTADA_DE_NOVO", id: 2 }));
    expect(linha(refeita, 2).etapa).toEqual({ nome: "PRONTA", naFila: false });
  });
});

describe("arquivos do mesmo documento (F02B)", () => {
  const COM_WIP: readonly OpcaoDeRevisao[] = [
    { rxx: "R00", efeito: { tipo: "NOVA_VERSAO", versao: 3 } },
    { rxx: "R01", efeito: { tipo: "NOVA_REVISAO", arquivada: "R00" } },
  ];
  const NOVO: readonly OpcaoDeRevisao[] = [{ rxx: "R00", efeito: { tipo: "PRIMEIRO_ENVIO" } }];
  const daFolha = (
    folha: string,
    revisao = "R00",
    opcoesDeRevisao: LinhaConferida["opcoesDeRevisao"] = COM_WIP,
    problemas: readonly ProblemaDaLinha[] = [],
  ): LinhaConferida => ({
    ...conferida(problemas),
    campos: [
      { chave: "FOLHA", nome: "Folha", valor: folha, significado: null },
      { chave: "REVISAO", nome: "Revisão", valor: revisao, significado: null },
      { chave: "DESCRICAO", nome: "Descrição", valor: `de ${revisao}`, significado: null },
    ],
    opcoesDeRevisao,
  });
  const trocar = (id: number, valor: string): EventoDoLote => ({ tipo: "CORRIGIDA", id, campo: "REVISAO", valor });
  const anotar = (id: number, valor: string): EventoDoLote => ({ tipo: "CORRIGIDA", id, campo: "O_QUE_MUDOU", valor });
  const revisoes = (lote: Lote) => lote.linhas.map((cada) => valorDoCampo(cada, "REVISAO"));
  const textos = (lote: Lote) => lote.linhas.map(({ oQueMudou }) => oQueMudou);

  /** As linhas 1 e 2 são da F001; a 3, da F002. */
  const LEITURAS = { 1: daFolha("F001"), 2: daFolha("F001"), 3: daFolha("F002") };
  const doisDocumentos = responder(comArquivos(1, 2, 3), LEITURAS);

  it("a opção escolhida é a da revisão da linha, e só um documento que existe pede o que mudou", () => {
    expect(opcaoEscolhida(linha(doisDocumentos, 1))).toEqual(COM_WIP[0]);
    const lote = responder(comArquivos(1, 2, 3), { 1: daFolha("F001", "R07"), 2: daFolha("F003", "R00", NOVO), 3: conferida() });
    expect(lote.linhas.map(opcaoEscolhida)).toEqual([null, NOVO[0], null]);
    expect([...doisDocumentos.linhas.slice(0, 1), ...lote.linhas].map(jaExiste)).toEqual([true, true, false, false]);
  });

  it("trocar a revisão em um troca nos outros do mesmo documento, e só neles (C22)", () => {
    const trocado = reduzir(doisDocumentos, trocar(2, "R01"));
    expect(revisoes(trocado)).toEqual(["R01", "R01", "R00"]);
    expect(etapas(trocado)).toEqual(["CONFERINDO", "CONFERINDO", "PRONTA"]);
    expect(arquivosAConferir(trocado).map(({ correcoes }) => correcoes)).toEqual([{ REVISAO: "R01" }, { REVISAO: "R01" }, {}]);
    expect(revisoes(reduzir(trocado, trocar(1, "R00")))).toEqual(["R00", "R00", "R00"]);
  });

  it("não troca em quem já está em envio, nem leva um valor que não é uma das opções", () => {
    const naFila = responder(
      aplicar(doisDocumentos, PEDIR, { tipo: "ACRESCENTADOS", arquivos: [{ id: 4, nome: "d.dwg", tamanho: 1 }] }),
      { ...LEITURAS, 4: daFolha("F001") },
    );
    expect(revisoes(reduzir(naFila, trocar(4, "R01")))).toEqual(["R00", "R00", "R00", "R01"]);
    expect(revisoes(reduzir(doisDocumentos, trocar(1, "R9")))).toEqual(["R9", "R00", "R00"]);
  });

  it("uma linha que acabou de mudar de folha já não é do mesmo documento", () => {
    const mudada = reduzir(doisDocumentos, { tipo: "CORRIGIDA", id: 2, campo: "FOLHA", valor: "F009" });
    expect(revisoes(reduzir(mudada, trocar(1, "R01")))).toEqual(["R01", "R00", "R00"]);
  });

  it("o que mudou vale para os outros do documento que estiverem vazios, e vai na conferência (C30)", () => {
    const anotado = reduzir(doisDocumentos, anotar(1, "Cota da escada"));
    expect(textos(anotado)).toEqual(["Cota da escada", "Cota da escada", ""]);
    expect(etapas(anotado)).toEqual(["CONFERINDO", "CONFERINDO", "PRONTA"]);
    expect(arquivosAConferir(anotado).map(({ oQueMudou }) => oQueMudou)).toEqual(["Cota da escada", "Cota da escada", undefined]);
  });

  it("corrigir o texto leva a correção aos que o receberam, sem apagar o que a pessoa escreveu em outro (C30)", () => {
    const anotado = aplicar(doisDocumentos, DESMARCAR, anotar(1, "Cota da escda"));
    expect(textos(reduzir(anotado, anotar(1, "Cota da escada")))).toEqual(["Cota da escada", "Cota da escada", ""]);
    expect(textos(reduzir(anotado, anotar(1, "")))).toEqual(["", "", ""]);

    const cadaUmComOSeu = reduzir(anotado, anotar(2, "Só o DWG"));
    expect(textos(cadaUmComOSeu)).toEqual(["Cota da escda", "Só o DWG", ""]);
    for (const novo of ["Cota da escada", ""]) expect(textos(reduzir(cadaUmComOSeu, anotar(1, novo)))).toEqual([novo, "Só o DWG", ""]);
    // Quem recebeu de um não passa a seguir outro.
    const tres = responder(comArquivos(1, 2, 3), { 1: daFolha("F001"), 2: daFolha("F001"), 3: daFolha("F001") });
    expect(textos(aplicar(tres, DESMARCAR, anotar(1, "A"), anotar(2, "B")))).toEqual(["A", "B", "A"]);
  });

  it("um arquivo acrescentado depois recebe o texto dos que já estavam; apagado pela pessoa, não volta sozinho", () => {
    const anotado = responder(aplicar(doisDocumentos, DESMARCAR, anotar(1, "Cota da escada")), LEITURAS);
    const comMais = reduzir(anotado, { tipo: "ACRESCENTADOS", arquivos: [{ id: 4, nome: "d.dwg", tamanho: 1 }] });
    const lido = responder(comMais, { ...LEITURAS, 4: daFolha("F001") });
    expect(textos(lido)).toEqual(["Cota da escada", "Cota da escada", "", "Cota da escada"]);
    expect(etapas(lido)).toEqual(["PRONTA", "PRONTA", "PRONTA", "PRONTA"]);
    const apagado = responder(reduzir(lido, anotar(4, "")), { ...LEITURAS, 4: daFolha("F001") });
    expect(textos(apagado)).toEqual(["Cota da escada", "Cota da escada", "", ""]);
  });

  it("um texto recusado não passa a quem chega depois", () => {
    const LONGO: ProblemaDaLinha = { campo: "O_QUE_MUDOU", mensagem: "Texto com 201 caracteres. Use até 200." };
    const recusado = { 1: daFolha("F001", "R00", COM_WIP, [LONGO]) };
    const anotado = responder(reduzir(responder(comArquivos(1), { 1: daFolha("F001") }), anotar(1, "longo")), recusado);
    const comMais = reduzir(anotado, { tipo: "ACRESCENTADOS", arquivos: [{ id: 2, nome: "b.dwg", tamanho: 1 }] });
    expect(textos(responder(comMais, { ...recusado, 2: daFolha("F001") }))).toEqual(["longo", ""]);
  });

  it("um enviado muda as opções dos outros do documento que ainda esperam, e eles são lidos de novo", () => {
    const ERRADA = daFolha("F001", "R00", COM_WIP, [FASE_ERRADA]);
    const enviar = (leituras: Record<number, LinhaConferida>) =>
      aplicar(responder(comArquivos(1, 2), leituras), PEDIR, INICIAR, AUTORIZAR, TRANSFERIR);
    expect(reduzir(enviar({ 1: daFolha("F001"), 2: ERRADA }), CONFIRMAR).emConferencia).not.toBeNull();
    expect(reduzir(enviar({ 1: daFolha("F002"), 2: ERRADA }), CONFIRMAR).emConferencia).toBeNull();
    // Na fila, o servidor confere cada um ao começar: ler o lote a cada arquivo atrasaria todos.
    expect(reduzir(enviar({ 1: daFolha("F001"), 2: daFolha("F001") }), CONFIRMAR).emConferencia).toBeNull();

    // A leitura pedida antes de ele chegar também já não serve.
    const lendo = reduzir(enviar({ 1: daFolha("F001"), 2: ERRADA }), anotar(2, "Cota"));
    const chegou = reduzir(lendo, CONFIRMAR);
    const respondido = responder(chegou, { 2: daFolha("F001") });
    expect(respondido.emConferencia).toBe(chegou.pedido);
    expect(responder(respondido, { 2: daFolha("F001") }).emConferencia).toBeNull();
  });
});

describe("pedir aprovação (F03)", () => {
  const COM_WIP: readonly OpcaoDeRevisao[] = [{ rxx: "R00", efeito: { tipo: "NOVA_VERSAO", versao: 3 } }];
  const daFolha = (folha: string, problemas: readonly ProblemaDaLinha[] = []): LinhaConferida => ({
    ...conferida(problemas),
    campos: [
      { chave: "FOLHA", nome: "Folha", valor: folha, significado: null },
      { chave: "REVISAO", nome: "Revisão", valor: "R00", significado: null },
    ],
    opcoesDeRevisao: COM_WIP,
  });
  const ILEGIVEL = conferida([FASE_ERRADA]);
  const F001 = daFolha("F001");
  const F002 = daFolha("F002");
  const lido = (leituras: Record<number, LinhaConferida>) => responder(comArquivos(...Object.keys(leituras).map(Number)), leituras);
  const anotar = (id: number, valor: string): EventoDoLote => ({ tipo: "CORRIGIDA", id, campo: "O_QUE_MUDOU", valor });
  const textos = (lote: Lote) => lote.linhas.map(({ oQueMudou }) => oQueMudou);

  const transferir = (lote: Lote, id: number) => {
    const iniciado = reduzir(lote, { tipo: "INICIADA", id });
    const { tentativa } = linha(iniciado, id);
    return aplicar(
      iniciado,
      { tipo: "AUTORIZADA", id, tentativa, envioId: `e${id}` },
      { tipo: "TRANSFERIDA", id, tentativa },
    );
  };
  const receber = (lote: Lote, id: number, mudancas: Partial<ArquivoConfirmado> = {}) => {
    const transferido = transferir(lote, id);
    const confirmado = { ...CONFIRMADO, arquivoId: `a${id}`, ...mudancas };
    return reduzir(transferido, { tipo: "CONFIRMADA", id, tentativa: linha(transferido, id).tentativa, confirmado });
  };
  const falhar = (lote: Lote, id: number) => {
    const iniciado = reduzir(lote, { tipo: "INICIADA", id });
    return reduzir(iniciado, { ...FALHAR, id, tentativa: linha(iniciado, id).tentativa });
  };
  const NO_F002 = { documentoId: "d2" };

  it("vem marcada, e não muda durante o envio nem com um pedido por sair (C32)", () => {
    expect(LOTE_VAZIO.pedirAprovacao).toBe(true);
    const lote = lido({ 1: F001, 2: F001 });
    expect(reduzir(lote, DESMARCAR).pedirAprovacao).toBe(false);
    expect(reduzir(lote, MARCAR)).toBe(lote);

    const enviando = reduzir(lote, PEDIR);
    const esperando = falhar(receber(enviando, 1), 2);
    const pedindo = reduzir(receber(receber(enviando, 1), 2), PEDIR_APROVACAO);
    for (const travado of [enviando, esperando, pedindo]) {
      expect(podeTrocarOpcao(travado)).toBe(false);
      expect(reduzir(travado, DESMARCAR)).toBe(travado);
    }
    expect(podeTrocarOpcao(reduzir(pedindo, APROVACAO_PEDIDA))).toBe(true);
  });

  it("sai um pedido por documento, só depois do último arquivo dele, com a versão do último recebido (C32)", () => {
    const enviando = reduzir(lido({ 1: F001, 2: F001, 3: F002 }), PEDIR);
    const comUm = receber(enviando, 1, { versaoInterna: 2 });
    expect(pedidosProntos(comUm)).toEqual([]);
    expect(reduzir(comUm, PEDIR_APROVACAO)).toBe(comUm);

    const comDois = receber(comUm, 2, { versaoInterna: 3 });
    expect(pedidosProntos(comDois)).toEqual([1]);
    expect(comDois.pedidosDeAprovacao).toMatchObject([{ id: 1, linhas: [1, 2], documentoId: "d1", numero: 0, versao: 3 }]);
    // Uma resposta fora de ordem não volta a versão.
    expect(receber(comUm, 2, { versaoInterna: 1 }).pedidosDeAprovacao).toMatchObject([{ versao: 2 }]);

    const comTres = receber(comDois, 3, NO_F002);
    expect(pedidosProntos(comTres)).toEqual([1, 3]);
    const pedido = aplicar(comTres, PEDIR_APROVACAO, APROVACAO_PEDIDA);
    expect([1, 2, 3].map((id) => pedidoDaLinha(pedido, id)?.etapa.nome)).toEqual(["FEITO", "FEITO", "ESPERANDO"]);
    expect(pedidosProntos(pedido)).toEqual([3]);
  });

  it("desmarcada, nada é pedido (C32)", () => {
    const lote = receber(aplicar(lido({ 1: F001 }), DESMARCAR, PEDIR), 1);
    expect(lote.pedidosDeAprovacao).toEqual([]);
    expect(pedidoDaLinha(lote, 1)).toBeNull();
  });

  it("um arquivo que falha segura o pedido até chegar ou sair do lote (C33)", () => {
    const parado = falhar(receber(reduzir(lido({ 1: F001, 2: F001 }), PEDIR), 1), 2);
    expect(pedidosProntos(parado)).toEqual([]);
    expect(pedidoDaLinha(parado, 1)?.etapa.nome).toBe("ESPERANDO");
    expect(pedidosProntos(reduzir(parado, { tipo: "REMOVIDA", id: 2 }))).toEqual([1]);

    const deNovo = reduzir(parado, { tipo: "TENTADA_DE_NOVO", id: 2 });
    expect(pedidosProntos(deNovo)).toEqual([]);
    const relido = responder(deNovo, { 1: F001, 2: F001 });
    expect(pedidosProntos(relido)).toEqual([]);
    expect(pedidosProntos(receber(relido, 2))).toEqual([1]);
  });

  it("também segura quem tem problema ou ainda não foi enviado; o de nome ilegível e o de outra prancha, não (C33)", () => {
    const com = (outra: LinhaConferida) => receber(reduzir(lido({ 1: F001, 2: outra }), PEDIR), 1);
    expect(pedidosProntos(com(daFolha("F001", [FASE_ERRADA])))).toEqual([]);
    expect(pedidosProntos(com(ILEGIVEL))).toEqual([1]);
    expect(pedidosProntos(com(F002))).toEqual([1]);

    // Ainda sem leitura, o que acabou de entrar pode ser da mesma prancha.
    const acrescentado = reduzir(receber(reduzir(lido({ 1: F001 }), PEDIR), 1), {
      tipo: "ACRESCENTADOS",
      arquivos: [{ id: 2, nome: "b.dwg", tamanho: 1 }],
    });
    expect(pedidosProntos(acrescentado)).toEqual([]);
    expect(pedidosProntos(responder(acrescentado, { 2: F001 }))).toEqual([]);
    expect(pedidosProntos(responder(acrescentado, { 2: F002 }))).toEqual([1]);
  });

  it("se só o pedido falha, pedir de novo o refaz sem reenviar, e a resposta anterior já não vale (C33)", () => {
    const pedindo = reduzir(receber(reduzir(lido({ 1: F001 }), PEDIR), 1), PEDIR_APROVACAO);
    const falhou = reduzir(pedindo, { tipo: "PEDIDO_FALHOU", id: 1, tentativa: 1, mensagem: "Caiu." });
    expect(pedidoDaLinha(falhou, 1)?.etapa).toEqual({ nome: "COM_FALHA", mensagem: "Caiu." });
    expect(pedidosProntos(falhou)).toEqual([]);
    expect(resumirPedidos(falhou)).toEqual({ porSair: 0, comFalha: 1, feitos: 0 });

    const deNovo = aplicar(falhou, { tipo: "PEDIDO_TENTADO_DE_NOVO", id: 1 }, PEDIR_APROVACAO);
    expect(deNovo.linhas).toBe(falhou.linhas);
    expect(reduzir(deNovo, APROVACAO_PEDIDA)).toBe(deNovo);
    expect(resumirPedidos(reduzir(deNovo, { ...APROVACAO_PEDIDA, tentativa: 2 }))).toEqual({ porSair: 0, comFalha: 0, feitos: 1 });
  });

  it("outro arquivo da prancha entra no pedido que falhou; no que já foi feito, abre outro", () => {
    const recebido = receber(reduzir(lido({ 1: F001 }), PEDIR), 1);
    const comOutro = (lote: Lote) => {
      const lidos = responder(reduzir(lote, { tipo: "ACRESCENTADOS", arquivos: [{ id: 2, nome: "b.dwg", tamanho: 1 }] }), { 2: F001 });
      return receber(reduzir(lidos, PEDIR), 2, { versaoInterna: 2 });
    };
    const falhou = aplicar(recebido, PEDIR_APROVACAO, { tipo: "PEDIDO_FALHOU", id: 1, tentativa: 1, mensagem: "Caiu." });
    expect(comOutro(falhou).pedidosDeAprovacao).toMatchObject([{ id: 1, linhas: [1, 2], versao: 2, etapa: { nome: "ESPERANDO" } }]);
    const feito = aplicar(recebido, PEDIR_APROVACAO, APROVACAO_PEDIDA);
    expect(comOutro(feito).pedidosDeAprovacao).toMatchObject([{ id: 1, versao: 1 }, { id: 2, linhas: [2], versao: 2 }]);
  });

  it("limpar os enviados não tira quem ainda tem pedido a fazer", () => {
    const parado = falhar(receber(reduzir(lido({ 1: F001, 2: F001 }), PEDIR), 1), 2);
    const limpo = reduzir(parado, { tipo: "LIMPADAS" });
    expect(limpo.linhas.map(({ id }) => id)).toEqual([1]);
    expect(pedidosProntos(limpo)).toEqual([1]);
    const feito = aplicar(limpo, PEDIR_APROVACAO, APROVACAO_PEDIDA, { tipo: "LIMPADAS" });
    expect(feito).toMatchObject({ linhas: [], pedidosDeAprovacao: [] });
    // O que falhou não prende a pessoa na tela: sem mais nada a limpar, sai também.
    const falhou = aplicar(limpo, PEDIR_APROVACAO, { tipo: "PEDIDO_FALHOU", id: 1, tentativa: 1, mensagem: "Caiu." });
    expect(reduzir(falhou, { tipo: "LIMPADAS" })).toMatchObject({ linhas: [], pedidosDeAprovacao: [] });
  });

  describe("o que mudou é um só por documento (C34)", () => {
    const tres = lido({ 1: F001, 2: F001, 3: F002 });

    it("corrigir em um corrige em todos os do documento, também no que já tinha outro texto ou falhou", () => {
      const doPrimeiro = reduzir(tres, anotar(1, "Cota"));
      expect(textos(doPrimeiro)).toEqual(["Cota", "Cota", ""]);
      expect(textos(reduzir(doPrimeiro, anotar(2, "Escada")))).toEqual(["Escada", "Escada", ""]);
      expect(textos(reduzir(doPrimeiro, anotar(2, "")))).toEqual(["", "", ""]);

      const comFalha = falhar(reduzir(lido({ 1: F001, 2: daFolha("F001", [FASE_ERRADA]) }), PEDIR), 1);
      const corrigido = reduzir(comFalha, anotar(2, "Escada"));
      expect(textos(corrigido)).toEqual(["Escada", "Escada"]);
      expect(etapas(corrigido)).toEqual(["COM_FALHA", "CONFERINDO"]);
    });

    it("marcar a opção de novo junta os textos que ficaram diferentes", () => {
      const diferentes = aplicar(tres, DESMARCAR, anotar(1, "Cota"), anotar(2, "Escada"));
      expect(textos(diferentes)).toEqual(["Cota", "Escada", ""]);
      expect(textos(reduzir(diferentes, MARCAR))).toEqual(["Cota", "Cota", ""]);
    });

    it("quem passa a ser do documento recebe o texto dele, também de um pedido que já espera", () => {
      const anotado = responder(reduzir(tres, anotar(1, "Cota")), { 1: F001, 2: F001, 3: F002 });
      const deOutra = responder(reduzir(anotado, anotar(3, "Porta")), { 1: F001, 2: F001, 3: F002 });
      expect(textos(responder(reduzir(deOutra, { tipo: "CORRIGIDA", id: 3, campo: "FOLHA", valor: "F001" }), { 1: F001, 2: F001, 3: F001 }))).toEqual([
        "Cota", "Cota", "Cota",
      ]);

      const esperando = falhar(receber(reduzir(anotado, PEDIR), 1), 2);
      const comMais = reduzir(reduzir(esperando, { tipo: "REMOVIDA", id: 2 }), {
        tipo: "ACRESCENTADOS",
        arquivos: [{ id: 4, nome: "d.rvt", tamanho: 1 }],
      });
      expect(linha(responder(comMais, { 4: F001 }), 4).oQueMudou).toBe("Cota");
    });

    it("o pedido leva o texto do último recebido", () => {
      const anotado = responder(reduzir(lido({ 1: F001, 2: F001 }), anotar(1, "Cota")), { 1: F001, 2: F001 });
      const recebido = receber(receber(reduzir(anotado, PEDIR), 1), 2);
      expect(recebido.pedidosDeAprovacao).toMatchObject([{ oQueMudou: "Cota" }]);

      const comProblema = receber(reduzir(lido({ 1: F001, 2: daFolha("F001", [FASE_ERRADA]) }), PEDIR), 1);
      // A primeira resposta é a de antes da correção.
      const corrigido = [1, 2].reduce((lote) => responder(lote, { 1: F001, 2: F001 }), reduzir(comProblema, anotar(2, "Escada")));
      expect(receber(reduzir(corrigido, PEDIR), 2).pedidosDeAprovacao).toMatchObject([{ oQueMudou: "Escada" }]);
    });
  });
});

describe("envio", () => {
  it("só os prontos entram na fila, e um problema descoberto depois tira a linha dela", () => {
    const lote = reduzir(responder(comArquivos(1, 2, 3), { 2: conferida([FASE_ERRADA]) }), PEDIR);
    expect(lote.linhas.map(emAndamento)).toEqual([true, false, true]);
    const corrigido = reduzir(lote, { tipo: "CORRIGIDA", id: 2, campo: "FASE", valor: "PE" });
    const depois = responder(corrigido, { 1: conferida([REPETIDA]), 2: conferida([REPETIDA]) });
    expect(depois.linhas.map(emAndamento)).toEqual([false, false, true]);
  });

  it("quem está na fila não é corrigido no meio do caminho", () => {
    const naFila = reduzir(EM_CADA_ETAPA.PRONTA, PEDIR);
    expect(podeCorrigir(linha(naFila, 1))).toBe(false);
    expect(reduzir(naFila, { tipo: "CORRIGIDA", id: 1, campo: "FASE", valor: "PE" })).toBe(naFila);
  });

  it(`a fila libera até ${TRANSFERENCIAS_SIMULTANEAS} de cada vez, na ordem, e o que está com problema não a segura`, () => {
    let lote = reduzir(responder(comArquivos(1, 2, 3, 4, 5, 6), { 1: conferida([FASE_ERRADA]) }), PEDIR);
    expect(proximasDaFila(lote)).toEqual([2, 3, 4]);
    lote = aplicar(lote, ...[2, 3, 4].map((id): EventoDoLote => ({ tipo: "INICIADA", id })));
    expect(proximasDaFila(lote)).toEqual([]);
    expect(reduzir(lote, { tipo: "INICIADA", id: 5 })).toBe(lote);
    expect(proximasDaFila(reduzir(lote, { ...FALHAR, id: 3 }))).toEqual([5]);
  });

  it("tentar de novo recomeça do ponto certo", () => {
    const refeita = reduzir(EM_CADA_ETAPA.COM_FALHA, { tipo: "TENTADA_DE_NOVO", id: 1 });
    expect(linha(refeita, 1).etapa).toEqual({ nome: "CONFERINDO", naFila: true });
    expect(proximasDaFila(responder(refeita))).toEqual([1]);

    const semConfirmar = reduzir(EM_CADA_ETAPA.CONFIRMANDO, { ...FALHAR, soFaltaConfirmar: true });
    const confirmando = reduzir(semConfirmar, { tipo: "TENTADA_DE_NOVO", id: 1 });
    expect(linha(confirmando, 1)).toMatchObject({ tentativa: 2, etapa: { nome: "CONFIRMANDO", envioId: "e1" } });
    expect(confirmando.emConferencia).toBeNull();
  });

  it("limpar tira primeiro os enviados; sem eles, tudo o que não está em envio", () => {
    const enviado = responder(
      reduzir(EM_CADA_ETAPA.CONCLUIDA, { tipo: "ACRESCENTADOS", arquivos: [2, 3].map((id) => ({ id, nome: "x.pdf", tamanho: 1 })) }),
      { 3: conferida([FASE_ERRADA]) },
    );
    const semEnviados = reduzir(enviado, { tipo: "LIMPADAS" });
    expect(semEnviados.linhas.map(({ id }) => id)).toEqual([2, 3]);
    const enviando = reduzir(semEnviados, PEDIR);
    expect(reduzir(enviando, { tipo: "LIMPADAS" }).linhas.map(({ id }) => id)).toEqual([2]);
  });

  it("mais arquivos do que cabem não entram", () => {
    const cheio = comArquivos(...Array.from({ length: 200 }, (_, indice) => indice));
    expect(cheio.linhas).toHaveLength(200);
    expect(reduzir(cheio, { tipo: "ACRESCENTADOS", arquivos: [{ id: 200, nome: "x.pdf", tamanho: 1 }] })).toBe(cheio);
    expect(reduzir(cheio, { tipo: "ACRESCENTADOS", arquivos: [] })).toBe(cheio);
  });
});

/** Sempre a mesma sequência para a mesma semente: uma falha pode ser repetida. */
function sorteador(semente: number) {
  let estado = semente;
  const proximo = () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let valor = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    valor = (valor + Math.imul(valor ^ (valor >>> 7), 61 | valor)) ^ valor;
    return ((valor ^ (valor >>> 14)) >>> 0) / 4294967296;
  };
  const inteiro = (limite: number) => Math.floor(proximo() * limite);
  return { inteiro, um: <T>(opcoes: readonly T[]): T => opcoes[inteiro(opcoes.length)] };
}

const DE_UMA_LINHA = [
  "CORRIGIDA", "REMOVIDA", "INICIADA", "AUTORIZADA", "PROGREDIU", "TRANSFERIDA", "CONFIRMADA", "FALHOU", "TENTADA_DE_NOVO",
] as const;

describe("sequências aleatórias mantêm os invariantes (C78)", () => {
  function sortearEvento(lote: Lote, { inteiro, um }: ReturnType<typeof sorteador>, proximoId: () => number): EventoDoLote {
    // Quase sempre, uma que já saiu do lugar: senão, poucas chegariam ao fim.
    const andando = lote.linhas.filter(({ tentativa }) => tentativa > 0);
    const alvo: LinhaDoLote | undefined = um(andando.length > 0 && inteiro(4) > 0 ? andando : lote.linhas);
    const id = inteiro(10) === 0 ? 999 : (alvo?.id ?? 0);
    // Às vezes, de uma tentativa ou de um pedido que não é o atual.
    const tentativa = (alvo?.tentativa ?? 0) - (inteiro(5) === 0 ? 1 : 0);
    const pedido = inteiro(5) === 0 ? inteiro(lote.pedido + 1) : (lote.emConferencia ?? 0);
    const daAprovacao: PedidoDeAprovacao | undefined = um(lote.pedidosDeAprovacao);
    const doPedido = { id: daAprovacao?.id ?? 999, tentativa: (daAprovacao?.tentativa ?? 0) - (inteiro(5) === 0 ? 1 : 0) };
    switch (
      um([
        ...DE_UMA_LINHA, "ACRESCENTADOS", "CONFERIDAS", "CONFERIDAS", "CONFERENCIA_FALHOU", "ENVIO_PEDIDO", "INICIADA", "LIMPADAS",
        "OPCAO_ESCOLHIDA", "PEDIDO_INICIADO", "PEDIDO_FEITO", "PEDIDO_FALHOU", "PEDIDO_TENTADO_DE_NOVO",
      ] as const)
    ) {
      case "OPCAO_ESCOLHIDA":
        return inteiro(4) === 0 ? DESMARCAR : MARCAR;
      case "PEDIDO_INICIADO":
        return { tipo: "PEDIDO_INICIADO", id: pedidosProntos(lote)[0] ?? doPedido.id };
      case "PEDIDO_FEITO":
        return { tipo: "PEDIDO_FEITO", ...doPedido };
      case "PEDIDO_FALHOU":
        return { tipo: "PEDIDO_FALHOU", ...doPedido, mensagem: "Caiu." };
      case "PEDIDO_TENTADO_DE_NOVO":
        return { tipo: "PEDIDO_TENTADO_DE_NOVO", id: doPedido.id };
      case "ACRESCENTADOS":
        return { tipo: "ACRESCENTADOS", arquivos: Array.from({ length: inteiro(3) }, () => ({ id: proximoId(), nome: "a.pdf", tamanho: 1 })) };
      case "CONFERIDAS": {
        const sorteada = () => um([conferida(), conferida(), conferida([FASE_ERRADA]), conferida([REPETIDA]), conferida([], ["Aviso."])]);
        return { tipo: "CONFERIDAS", pedido, linhas: lote.linhas.map((cada) => ({ id: cada.id, conferida: sorteada() })) };
      }
      case "CONFERENCIA_FALHOU":
        return { tipo: "CONFERENCIA_FALHOU", pedido, mensagem: "Caiu." };
      case "ENVIO_PEDIDO":
        return PEDIR;
      case "LIMPADAS":
        return inteiro(8) === 0 ? { tipo: "LIMPADAS" } : PEDIR;
      case "CORRIGIDA":
        return { tipo: "CORRIGIDA", id, campo: um(["FASE", "TITULO"] as const), valor: um(["EX", "PE", ""]) };
      case "REMOVIDA":
        return inteiro(4) === 0 ? { tipo: "REMOVIDA", id } : { tipo: "INICIADA", id };
      case "INICIADA":
        return { tipo: "INICIADA", id: proximasDaFila(lote)[0] ?? id };
      case "AUTORIZADA":
        return { tipo: "AUTORIZADA", id, tentativa, envioId: `e${inteiro(100)}` };
      case "PROGREDIU":
        return { tipo: "PROGREDIU", id, tentativa, percentual: inteiro(101) };
      case "TRANSFERIDA":
        return { tipo: "TRANSFERIDA", id, tentativa };
      case "CONFIRMADA":
        return { tipo: "CONFIRMADA", id, tentativa, confirmado: { ...CONFIRMADO, documentoId: um(["d1", "d2"]) } };
      case "FALHOU":
        return { tipo: "FALHOU", id, tentativa, mensagem: "Caiu.", soFaltaConfirmar: inteiro(2) === 0 };
      case "TENTADA_DE_NOVO":
        return { tipo: "TENTADA_DE_NOVO", id };
    }
  }

  function conferirInvariantes(antes: Lote, evento: EventoDoLote, depois: Lote) {
    const { linhas } = depois;
    expect(new Set(linhas.map(({ id }) => id)).size).toBe(linhas.length);

    const { total, conferindo, comProblema, prontas, emEnvio, concluidas, comFalha } = resumir(depois);
    expect(total).toBe(linhas.length);
    expect(conferindo + comProblema + prontas + emEnvio + concluidas + comFalha).toBe(total);
    expect(emEnvio).toBe(linhas.filter(emAndamento).length);

    const transferindo = linhas.filter(({ etapa }) => ["CALCULANDO_HASH", "ENVIANDO"].includes(etapa.nome));
    expect(transferindo.length).toBeLessThanOrEqual(TRANSFERENCIAS_SIMULTANEAS);
    for (const { etapa, conferida: resultado } of linhas) {
      if (etapa.nome === "COM_PROBLEMA") expect(resultado?.problemas.length).toBeGreaterThan(0);
      if (etapa.nome === "PRONTA") expect(resultado?.problemas).toEqual([]);
      // Ninguém espera por uma conferência que não foi pedida.
      if (etapa.nome === "CONFERINDO") expect(depois.emConferencia).not.toBeNull();
    }

    for (const anterior of antes.linhas) {
      const atual = linha(depois, anterior.id);
      const deUmaLinha = DE_UMA_LINHA.some((tipo) => tipo === evento.tipo);
      if (deUmaLinha && "id" in evento && evento.id !== anterior.id) expect(atual).toBe(anterior);
      const { nome } = anterior.etapa;
      if (nome === "CONCLUIDA" && atual) expect(atual).toBe(anterior);
      if (nome === "CONFIRMANDO") expect(atual).toBeDefined();
      if (evento.tipo.startsWith("CONFER") && emAndamento(anterior) && !["CONFERINDO", "PRONTA"].includes(nome)) {
        expect(atual).toBe(anterior);
      }
      if (atual) expect(atual.tentativa).toBeGreaterThanOrEqual(anterior.tentativa);
    }
  }

  function conferirPedidos(antes: Lote, evento: EventoDoLote, depois: Lote) {
    const { pedidosDeAprovacao: pedidos, linhas } = depois;
    const comPedido = pedidos.flatMap((pedido) => pedido.linhas);
    expect(new Set(comPedido).size).toBe(comPedido.length);
    const abertos = pedidos.filter(({ etapa: { nome } }) => nome === "ESPERANDO" || nome === "COM_FALHA");
    expect(new Set(abertos.map(({ documentoId }) => documentoId)).size).toBe(abertos.length);
    for (const { id } of linhas.filter(({ etapa }) => etapa.nome !== "CONCLUIDA")) expect(comPedido).not.toContain(id);

    const { tipo } = evento;
    if (tipo === "CONFIRMADA" && antes !== depois && antes.pedirAprovacao) expect(comPedido).toContain(evento.id);
    for (const anterior of antes.pedidosDeAprovacao) {
      const atual = pedidos.find(({ id }) => id === anterior.id);
      const { nome } = anterior.etapa;
      // Só sai da tela o que já não espera resposta.
      if (nome === "ESPERANDO" || nome === "PEDINDO") expect(atual).toBeDefined();
      if (!atual) continue;
      if (nome === "FEITO") expect(atual.etapa.nome).toBe("FEITO");
      if (nome !== "PEDINDO" && atual.etapa.nome === "PEDINDO") expect(pedidosProntos(antes)).toContain(anterior.id);
      if (nome !== atual.etapa.nome && tipo !== "CONFIRMADA") expect(tipo).toMatch(/^PEDIDO_/);
      expect(atual.versao).toBeGreaterThanOrEqual(anterior.versao);
      expect(atual.tentativa).toBeGreaterThanOrEqual(anterior.tentativa);
    }
  }

  const visitadas = new Set<string>();
  const dosPedidos = new Set<string>();
  afterAll(() => {
    expect([...visitadas].sort()).toEqual([...NOMES].sort());
    expect([...dosPedidos].sort()).toEqual(["COM_FALHA", "ESPERANDO", "FEITO", "PEDINDO"]);
  });

  it.each(Array.from({ length: 60 }, (_, semente) => [semente]))("semente %i", (semente) => {
    const sorteio = sorteador(semente);
    let ultimoId = 0;
    let lote = LOTE_VAZIO;
    for (let passo = 0; passo < 400; passo += 1) {
      const evento = sortearEvento(lote, sorteio, () => (ultimoId += 1));
      const depois = reduzir(lote, evento);
      conferirInvariantes(lote, evento, depois);
      conferirPedidos(lote, evento, depois);
      for (const nome of etapas(depois)) visitadas.add(nome);
      for (const { etapa } of depois.pedidosDeAprovacao) dosPedidos.add(etapa.nome);
      lote = depois;
    }
  });
});

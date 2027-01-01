import { describe, expect, it } from "vitest";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import { descreverFase, FASES, type Fase } from "@/core/domain/fase";
import type { ApontamentoNoDocumento, DocumentoDaPessoa, FaseDaPrancha, RevisaoAberta } from "@/core/use-cases/abrir-documento";
import type { AcessoAoArquivo, HistoricoDoDocumento } from "@/core/use-cases/obter-historico";
import { montarFases } from "./fases/tela";
import { montarPagina } from "./tela";

const EM = (dia: number) => new Date(Date.UTC(2026, 2, dia, 15));
const NEGADA = { permitida: false, motivoDoBloqueio: null };

const arquivo = (id: string, formato: "PDF" | "DWG" | "IFC" = "PDF", dia = 10) => ({
  id,
  formato,
  tamanho: 2048,
  nomeOriginal: `${id}.${formato.toLowerCase()}`,
  criadoEm: EM(dia),
});
const SEM_ACOES: RevisaoAberta["allowedActions"] = {
  retomar: NEGADA,
  pedirAprovacao: NEGADA,
  cancelarPedido: NEGADA,
  aprovar: NEGADA,
  devolver: NEGADA,
  publicar: NEGADA,
};
const revisao = (numero: number, estado: EstadoDaRevisao, mudancas: Partial<RevisaoAberta> = {}): RevisaoAberta => ({
  id: `r${numero}`,
  numero,
  rxx: `R0${numero}`,
  estado,
  codigo: "RIA-ARQ-EX-PL-F001",
  titulo: `Térreo ${numero}`,
  atualizadaEm: EM(10 + numero),
  vigencia: null,
  arquivos: [arquivo(`a${numero}`)],
  versoesInternas: null,
  soNaAnterior: [],
  ressalvas: null,
  textoDoPedido: null,
  situacaoDoPedido: null,
  pedidos: null,
  allowedActions: SEM_ACOES,
  ...mudancas,
});
const naFase = (fase: Fase, mudancas: Partial<FaseDaPrancha> = {}): FaseDaPrancha => ({
  fase: descreverFase(fase),
  atual: fase === "EXECUTIVO",
  previstaNaDisciplina: fase !== "LEGAL",
  obraRecebe: fase === "EXECUTIVO",
  documento: null,
  ...mudancas,
});
const PUBLICADA = revisao(1, "PUBLICADO", { vigencia: "VIGENTE" });
const ANTIGA = revisao(0, "ARQUIVADO", { vigencia: "SUBSTITUIDA" });
const documento = (mudancas: Partial<DocumentoDaPessoa> = {}): DocumentoDaPessoa => ({
  documentoId: "d1",
  disciplina: { id: "arq", codigo: "ARQ", nome: "Arquitetura" },
  fase: descreverFase("EXECUTIVO"),
  equipe: "Arquitetura",
  pastaId: "plantas",
  estados: ["WIP", "COMPARTILHADO", "PUBLICADO", "ARQUIVADO"],
  revisoes: [revisao(2, "WIP"), PUBLICADA, ANTIGA],
  numeroExibido: 1,
  fases: FASES.map((fase) => naFase(fase)),
  apontamentos: null,
  allowedActions: { enviarRevisao: NEGADA, mover: NEGADA },
  ...mudancas,
});

const montar = (rxx = "", mudancas?: Partial<DocumentoDaPessoa>, historico: Partial<HistoricoDoDocumento> = {}, versao = "") =>
  montarPagina({
    projetoId: "p",
    documento: documento(mudancas),
    historico: { eventos: [], acessos: null, ...historico },
    rxx,
    versao,
  });

describe("a revisão aberta", () => {
  it("sem escolha, é a que vale hoje, e não a mais nova", () => {
    expect(montar()).toMatchObject({ rxx: "R01", titulo: "Térreo 1", vigencia: "VIGENTE", atual: null, pdf: { id: "a1" } });
    expect(montar()!.revisoes.map(({ rxx, aberta }) => [rxx, aberta])).toEqual([
      ["R02", false],
      ["R01", true],
      ["R00", false],
    ]);
  });

  it("uma substituída aponta a vigente", () => {
    expect(montar("R00")).toMatchObject({ rxx: "R00", atual: { rxx: "R01", endereco: "/p/p/documentos/d1" } });
    expect(montar("R00", { revisoes: [ANTIGA], numeroExibido: 0 })!.atual).toBeNull();
  });

  it("uma que a pessoa não vê é igual a uma que não existe (C68)", () => {
    const daObra = { revisoes: [PUBLICADA] };
    for (const rxx of ["R02", "R00", "R77", "r01", "1"]) expect(montar(rxx, daObra), rxx).toBeNull();
  });

  it("sem PDF, não há prancha a desenhar, e os dados dizem o que é cada arquivo (C66)", () => {
    const tela = montar("", { revisoes: [{ ...PUBLICADA, arquivos: [arquivo("m", "IFC")] }] })!;
    expect(tela.pdf).toBeNull();
    expect(tela.arquivos).toMatchObject([{ id: "m", nomeDoFormato: "IFC (modelo aberto)" }]);
  });

  it("voltar leva à pasta do documento, que é a de Arquivado se só restam arquivadas", () => {
    expect(montar()!.enderecoDaPasta).toBe("/p/p/documentos?disciplina=arq&fase=EXECUTIVO&pasta=plantas");
    expect(montar("", { revisoes: [ANTIGA], numeroExibido: 0, pastaId: null })!.enderecoDaPasta).toBe(
      "/p/p/documentos?estado=ARQUIVADO&disciplina=arq&fase=EXECUTIVO",
    );
  });

  it("Mover leva ao formulário na pasta dele, e nem o endereço existe para quem não o move (C71)", () => {
    const allowedActions = { enviarRevisao: NEGADA, mover: { permitida: true, motivoDoBloqueio: null } };
    expect(montar("", { allowedActions })!.enderecoDeMover).toBe(
      "/p/p/documentos?disciplina=arq&fase=EXECUTIVO&pasta=plantas&doc=d1&painel=mover",
    );
    expect(montar()).not.toHaveProperty("enderecoDeMover");
  });
});

const versao = (numero: number, atual: boolean, ...arquivos: RevisaoAberta["arquivos"]) => ({
  numero,
  atual,
  criadaEm: EM(11 + numero),
  oQueMudou: [] as readonly string[],
  arquivos,
});

describe("as versões internas", () => {
  const V2 = versao(2, true, arquivo("v2", "PDF", 14));
  const V1 = versao(1, false, arquivo("v1", "PDF", 12), arquivo("dwg", "DWG", 13));
  const COM_DUAS = { ...PUBLICADA, atualizadaEm: EM(13), versoesInternas: [V2, V1], arquivos: V2.arquivos };
  const naLista = (mudancas: Partial<RevisaoAberta>) => montar("", { revisoes: [{ ...COM_DUAS, ...mudancas }] })!.revisoes[0];

  it("com mais de uma, a revisão diz em qual está, e cada uma tem a sua data, os seus arquivos e o seu endereço", () => {
    const revisao = naLista({});
    expect(revisao).toMatchObject({ versao: "v2", arquivos: [{ id: "v2", formato: "PDF" }], endereco: "/p/p/documentos/d1?rev=R01" });
    expect(revisao.data).toContain("13/03/2026");
    expect(revisao.versoes).toEqual([
      { nome: "v2", data: expect.stringContaining("13/03/2026"), atual: true, aberta: false, endereco: "/p/p/documentos/d1?rev=R01", arquivos: [{ id: "v2", formato: "PDF" }] },
      {
        nome: "v1",
        data: expect.stringContaining("12/03/2026"),
        atual: false,
        aberta: false,
        endereco: "/p/p/documentos/d1?rev=R01&versao=1",
        arquivos: [{ id: "v1", formato: "PDF" }, { id: "dwg", formato: "DWG" }],
      },
    ]);
  });

  it("o que mudou fica na versão; com uma só, na própria revisão (C30)", () => {
    const comTexto = { ...V1, oQueMudou: ["Cota da escada", "Porta"] };
    const duas = naLista({ versoesInternas: [V2, comTexto] });
    expect(duas.versoes!.map((uma) => uma.oQueMudou)).toEqual([undefined, ["Cota da escada", "Porta"]]);
    expect(duas).not.toHaveProperty("oQueMudou");
    const uma = naLista({ versoesInternas: [{ ...comTexto, atual: true }] });
    expect(uma).toMatchObject({ oQueMudou: ["Cota da escada", "Porta"] });
    expect(uma).not.toHaveProperty("versoes");
  });

  it("nem o campo existe com uma só, ou para quem não pode saber delas (C68)", () => {
    for (const versoesInternas of [[{ ...V1, atual: true }], null]) {
      const mostrada = naLista({ versoesInternas });
      for (const campo of ["versao", "versoes", "oQueMudou", "soNaAnterior", "retomar"]) expect(mostrada).not.toHaveProperty(campo);
    }
  });

  it("a escolhida na URL abre com os arquivos dela, e diz qual é a atual (C25)", () => {
    const abrir = (pedida: string) => montar("R01", { revisoes: [COM_DUAS] }, {}, pedida);
    const primeira = abrir("1")!;
    expect(primeira).toMatchObject({
      rxx: "R01",
      versaoAnterior: { nome: "v1", atual: "v2", enderecoDaAtual: "/p/p/documentos/d1?rev=R01" },
      pdf: { id: "v1" },
      arquivos: [{ id: "v1" }, { id: "dwg" }],
    });
    expect(primeira.revisoes[0].aberta).toBe(false);
    expect(primeira.revisoes[0].versoes!.map(({ aberta }) => aberta)).toEqual([false, true]);

    for (const pedida of ["", "2"]) {
      expect(abrir(pedida)).toMatchObject({ pdf: { id: "v2" }, revisoes: [{ aberta: true }] });
      expect(abrir(pedida)).not.toHaveProperty("versaoAnterior");
    }
  });

  it("uma que não existe, ou que a pessoa não pode saber que existe, não abre (C68)", () => {
    for (const pedida of ["3", "0", "-1", "01", "1.0", "v1", " "]) expect(montar("R01", { revisoes: [COM_DUAS] }, {}, pedida), pedida).toBeNull();
    for (const pedida of ["1", "2", "3"]) expect(montar("R01", { revisoes: [PUBLICADA] }, {}, pedida), pedida).toBeNull();
  });
});

describe("as ações e os formatos de cada revisão", () => {
  it("retomar só vai com a permissão do servidor", () => {
    const retomavel = revisao(0, "ARQUIVADO", { allowedActions: { ...SEM_ACOES, retomar: { permitida: true, motivoDoBloqueio: null } } });
    const mostradas = montar("", { revisoes: [revisao(1, "WIP"), retomavel] })!.revisoes;
    expect(mostradas[1]).toMatchObject({ retomar: { revisaoId: "r0" } });
    expect(mostradas[0]).not.toHaveProperty("retomar");
  });

  it("com um pedido pendente, retomar vai bloqueada, com o motivo (F03)", () => {
    const motivoDoBloqueio = "A R01 espera a decisão da coordenação. Cancele o pedido para retomar.";
    const retomar = { permitida: true, motivoDoBloqueio };
    const congelada = revisao(0, "ARQUIVADO", { allowedActions: { ...SEM_ACOES, retomar } });
    const pendente = revisao(1, "WIP", { situacaoDoPedido: "PENDENTE" });
    const tela = montar("R01", { revisoes: [pendente, congelada] })!;
    expect(tela.revisoes[1].retomar).toEqual({ revisaoId: "r0", motivoDoBloqueio });
    expect([tela.pedido, tela.revisoes[0].pedido]).toEqual(["PENDENTE", "PENDENTE"]);
    expect(tela.revisoes[1]).not.toHaveProperty("pedido");
  });

  it("a linha da revisão diz que ela tem ressalvas (F03)", () => {
    const comRessalvas = { ...PUBLICADA, ressalvas: "Conferir o shaft" };
    const tela = montar("", { revisoes: [comRessalvas, ANTIGA] })!;
    expect(tela.fluxo).toEqual({ ressalvas: "Conferir o shaft" });
    expect(tela.revisoes[0]).toMatchObject({ comRessalvas: true });
    expect(tela.revisoes[1]).not.toHaveProperty("comRessalvas");
  });

  it("o formato que falta aponta a revisão anterior que o tem (C27)", () => {
    const semDwg = { ...PUBLICADA, soNaAnterior: [{ formato: "DWG", numero: 0, rxx: "R00" } as const] };
    expect(montar("", { revisoes: [semDwg, ANTIGA] })!.revisoes[0].soNaAnterior).toEqual([
      { formato: "DWG", rxx: "R00", endereco: "/p/p/documentos/d1?rev=R00" },
    ]);
  });
});

describe("o histórico", () => {
  const comum = { quem: "Paula", quando: EM(10) };
  const envio = { ...comum, tipo: "ARQUIVO_ENVIADO", rxx: "R01", formato: "PDF", oQueMudou: null } as const;
  const mudanca = (de: string | null, para: string | null) => ({ ...comum, tipo: "DOCUMENTO_MOVIDO", de, para }) as const;
  const abertura: AcessoAoArquivo = { ...comum, tipo: "PRANCHA_ABERTA", rxx: "R01", formato: "PDF", versaoInterna: 1 };

  it("a versão interna só aparece para quem pode saber dela", () => {
    const eventos = [{ ...envio, versaoInterna: 2 }, { ...envio, versaoInterna: null }];
    expect(montar("", {}, { eventos })!.eventos).toMatchObject([
      { oQue: "enviou o PDF da", versao: "R01 v2" },
      { oQue: "enviou o PDF da", versao: "R01" },
    ]);
  });

  it("uma revisão nova, compartilhada ou publicada diz a que arquivou, e uma retomada, a que voltou (F02B, F03)", () => {
    const troca = { ...comum, tipo: "REVISAO_RETOMADA", rxx: "R00", motivo: null } as const;
    const eventos = [
      { ...troca, arquivada: "R01" },
      { ...troca, arquivada: null },
      ...([null, "COMPARTILHADO", "PUBLICADO"] as const).map(
        (saiuDe) => ({ ...comum, tipo: "REVISAO_ARQUIVADA", rxx: "R00", substituidaPor: "R01", saiuDe }) as const,
      ),
    ];
    expect(montar("", {}, { eventos })!.eventos).toMatchObject([
      { oQue: "arquivou a R01 e retomou a", versao: "R00" },
      { oQue: "retomou a", versao: "R00" },
      { oQue: "enviou a R01 e arquivou a", versao: "R00" },
      { oQue: "compartilhou a R01 e arquivou a", versao: "R00" },
      { oQue: "publicou a R01 e arquivou a", versao: "R00" },
    ]);
  });

  it("o pedido e as decisões dizem a versão, a quem pode saber dela, e trazem os textos (F03, C31)", () => {
    const da = { ...comum, rxx: "R01", versaoInterna: 2 };
    const eventos = [
      { ...da, tipo: "APROVACAO_PEDIDA", oQueMudou: "Escada nova" },
      { ...da, tipo: "PEDIDO_CANCELADO" },
      { ...da, tipo: "PEDIDO_DEVOLVIDO", motivo: "Falta a cota", conteudoProprio: false },
      { ...da, tipo: "REVISAO_COMPARTILHADA", conteudoProprio: false },
      { ...da, tipo: "REVISAO_COMPARTILHADA", versaoInterna: null, conteudoProprio: null },
      { ...comum, rxx: "R01", tipo: "REVISAO_PUBLICADA", ressalvas: "Conferir o shaft", conteudoProprio: null },
      { ...comum, rxx: "R01", tipo: "REVISAO_PUBLICADA", ressalvas: null, conteudoProprio: null },
    ] as const;
    expect(montar("", {}, { eventos })!.eventos.map(({ oQue, versao, nota }) => [oQue, versao, nota])).toEqual([
      ["pediu a aprovação da", "R01 v2", { rotulo: "O que mudou", texto: "Escada nova" }],
      ["cancelou o pedido de aprovação da", "R01 v2", undefined],
      ["devolveu a", "R01 v2", { rotulo: "Motivo", texto: "Falta a cota" }],
      ["compartilhou a", "R01 v2", undefined],
      ["compartilhou a", "R01", undefined],
      ["publicou com ressalvas a", "R01", { rotulo: "Ressalvas", texto: "Conferir o shaft" }],
      ["publicou a", "R01", undefined],
    ]);
  });

  it("o que mudou e o motivo vão com o fato, e nem o campo existe sem eles (C30)", () => {
    const retomada = { ...comum, tipo: "REVISAO_RETOMADA", rxx: "R00", arquivada: null } as const;
    const eventos = [
      { ...envio, versaoInterna: 2, oQueMudou: "Cota da escada" },
      { ...retomada, motivo: "A R01 não foi aprovada" },
      { ...envio, versaoInterna: null },
      { ...retomada, motivo: null },
    ];
    const fatos = montar("", {}, { eventos })!.eventos;
    expect(fatos.slice(0, 2).map(({ nota }) => nota)).toEqual([
      { rotulo: "O que mudou", texto: "Cota da escada" },
      { rotulo: "Motivo", texto: "A R01 não foi aprovada" },
    ]);
    for (const fato of fatos.slice(2)) expect(fato).not.toHaveProperty("nota");
  });

  it("uma mudança de pasta não afirma o que o servidor não disse", () => {
    const eventos = [mudanca("Plantas", "Cortes"), mudanca(null, "Cortes"), mudanca("Plantas", null), mudanca(null, null)];
    expect(montar("", {}, { eventos })!.eventos.map(({ oQue }) => oQue)).toEqual([
      "moveu o documento de “Plantas” para “Cortes”",
      "moveu o documento para “Cortes”",
      "moveu o documento, que estava em “Plantas”",
      "moveu o documento de lugar",
    ]);
  });

  it("quem abriu e quem baixou só existe para a coordenação, com o total quando a lista foi cortada", () => {
    expect(montar()).not.toHaveProperty("acessos");
    const resumo = (total: number, recentes: readonly AcessoAoArquivo[]) =>
      montar("", {}, { acessos: { total, recentes } })!.acessos!.resumo;
    expect(resumo(0, [])).toBe("Ninguém abriu nem baixou ainda.");
    expect(resumo(1, [abertura])).toBe("1 no total.");
    expect(resumo(9, [abertura, abertura])).toBe("Os 2 mais recentes, de 9.");
    const baixado: AcessoAoArquivo = { ...abertura, tipo: "ARQUIVO_BAIXADO" };
    expect(montar("", {}, { acessos: { total: 2, recentes: [abertura, baixado] } })!.acessos!.recentes).toMatchObject([
      { quem: "Paula", oQue: "abriu o PDF da", versao: "R01 v1" },
      { quem: "Paula", oQue: "baixou o PDF da", versao: "R01 v1" },
    ]);
  });
});

describe("as outras fases", () => {
  const outra = (documentoId: string, ...revisoes: NonNullable<FaseDaPrancha["documento"]>["revisoes"]) => ({
    documento: { documentoId, revisoes },
  });
  const fases = [
    naFase("ESTUDO_PRELIMINAR", outra("ep", { numero: 0, rxx: "R00", estado: "ARQUIVADO" })),
    naFase(
      "ANTEPROJETO",
      outra("ap", { numero: 1, rxx: "R01", estado: "WIP" }, { numero: 0, rxx: "R00", estado: "PUBLICADO" }),
    ),
    naFase("LEGAL"),
    naFase("PRE_EXECUTIVO"),
    naFase("EXECUTIVO", outra("d1", { numero: 1, rxx: "R01", estado: "PUBLICADO" })),
  ];

  it("o atalho diz a revisão que a página da outra fase abre, e a fase sem nada visível não aparece", () => {
    expect(montar("", { fases })!.fases).toEqual([
      { nome: "Estudo preliminar", atual: false, revisao: { rxx: "R00", estado: "ARQUIVADO" }, endereco: "/p/p/documentos/ep" },
      { nome: "Anteprojeto", atual: false, revisao: { rxx: "R00", estado: "PUBLICADO" }, endereco: "/p/p/documentos/ap" },
      { nome: "Executivo", atual: true, revisao: { rxx: "R01", estado: "PUBLICADO" }, endereco: "/p/p/documentos/d1" },
    ]);
  });

  it("Fases e estados mostra todas, com o que Publicado quer dizer só nas previstas (C70)", () => {
    const tela = montarFases("p", documento({ fases, estados: ["PUBLICADO"] }));
    expect(tela).toMatchObject({ titulo: "Térreo 1", estados: ["PUBLICADO"], enderecoDoDocumento: "/p/p/documentos/d1" });
    expect(tela.fases.map(({ nome, atual, publicado, obraRecebe }) => [nome, atual, publicado, obraRecebe])).toEqual(
      FASES.map((fase) => {
        const { nome, publicado } = descreverFase(fase);
        return [nome, fase === "EXECUTIVO", fase === "LEGAL" ? null : publicado, fase === "EXECUTIVO"];
      }),
    );
    expect(tela.fases[1].revisoes).toEqual([
      { rxx: "R01", estado: "WIP", endereco: "/p/p/documentos/ap?rev=R01" },
      { rxx: "R00", estado: "PUBLICADO", endereco: "/p/p/documentos/ap?rev=R00" },
    ]);
  });
});

it("nenhum texto de pessoas inverte a direção do que está em volta", () => {
  const disfarcada = {
    ...PUBLICADA,
    titulo: "planta \u202Efdp.exe",
    versoesInternas: [{ ...versao(1, true, arquivo("a")), oQueMudou: ["cota \u202Efdp.exe"] }],
    arquivos: [{ ...arquivo("a"), nomeOriginal: "a\u202Efdp.exe" }],
  };
  const aberto = {
    revisoes: [disfarcada],
    disciplina: { id: "arq", codigo: "ARQ", nome: "Arq\u202E" },
  };
  const mudanca = { tipo: "DOCUMENTO_MOVIDO", quem: "Ana\u202E", quando: EM(1), de: "X\u202E", para: "Y\u2066" } as const;
  const comum = { quem: "Ana", quando: EM(1), rxx: "R01" };
  const envio = { ...comum, tipo: "ARQUIVO_ENVIADO", formato: "PDF", versaoInterna: 1, oQueMudou: "a\u202Eb" } as const;
  const retomada = { ...comum, tipo: "REVISAO_RETOMADA", arquivada: null, motivo: "a\u202Eb" } as const;
  const telas = [montar("", aberto, { eventos: [mudanca, envio, retomada] }), montarFases("p", documento(aberto))];
  expect(JSON.stringify(telas)).not.toMatch(/[\u202A-\u202E\u2066-\u2069]/);
});

describe("aba de apontamentos na página do documento (F04)", () => {
  const SEM_ACOES_APONT: ApontamentoNoDocumento["allowedActions"] = {
    editar: NEGADA,
    vincularPrancha: NEGADA,
    editarPosicao: NEGADA,
    anexarImagem: NEGADA,
    removerImagem: NEGADA,
    gerirVisibilidade: NEGADA,
    iniciar: NEGADA,
    resolver: NEGADA,
    encerrar: NEGADA,
    reabrir: NEGADA,
    comentar: NEGADA,
  };

  const apontamentoNoDoc = (
    id: string,
    mudancas: Partial<ApontamentoNoDocumento> = {},
  ): ApontamentoNoDocumento => ({
    id,
    disciplinaId: "arq",
    documentoId: "d1",
    revisaoId: "r1",
    revisaoOrigemRxx: "R01",
    documentoOrigemCodigo: "RIA-ARQ-EX-PL-F001",
    relacao: "ORIGEM",
    visibilidade: "TODAS_EQUIPES",
    equipesVisiveis: [],
    titulo: "Conferir shaft",
    pavimento: "Térreo",
    local: null,
    prioridade: "MEDIA",
    status: "ABERTO",
    prazo: "2027-02-20",
    estaEmAberto: true,
    estaVencido: false,
    responsavel: { id: "u1", nome: "Ana" },
    autor: { id: "u1", nome: "Ana" },
    posicao: { tipo: "PRANCHA", arquivoId: "a1", pagina: 1, x: 0.4, y: 0.6 },
    totalComentarios: 1,
    totalImagens: 2,
    allowedActions: SEM_ACOES_APONT,
    ...mudancas,
  });

  it("omite o campo apontamentos quando o servidor retorna nulo (OBRA e LEITOR, C49)", () => {
    const tela = montar("", { apontamentos: null })!;
    expect(tela).not.toHaveProperty("apontamentos");
    expect(tela.podeCriarApontamento).toBe(false);
  });

  it("numera pinos, gera link da revisão de origem e respeita podeCriarApontamento", () => {
    const apAtual = apontamentoNoDoc("ap1");
    const apOutraRev = apontamentoNoDoc("ap2", {
      revisaoId: "r0",
      revisaoOrigemRxx: "R00",
      posicao: { tipo: "PRANCHA", arquivoId: "a0", pagina: 1, x: 0.2, y: 0.3 },
    });
    const apPropagado = apontamentoNoDoc("ap3", {
      relacao: "FASE_SEGUINTE",
      documentoId: "d-ap",
      revisaoOrigemRxx: "R02",
      documentoOrigemCodigo: "RIA-ARQ-AP-PL-F001",
      posicao: null,
    });
    const tela = montar("", {
      revisoes: [revisao(2, "WIP"), PUBLICADA, ANTIGA],
      apontamentos: [apAtual, apOutraRev, apPropagado],
      revisoesParaCriarApontamento: ["r2", "r1"],
    })!;
    expect(tela.podeCriarApontamento).toBe(true);
    expect(tela.apontamentos).toHaveLength(3);
    expect(tela.apontamentos![0]).toMatchObject({ id: "ap1", numero: 1, enderecoDaRevisaoDeOrigem: null });
    expect(tela.apontamentos![1]).toMatchObject({
      id: "ap2",
      numero: 2,
      enderecoDaRevisaoDeOrigem: "/p/p/documentos/d1?rev=R00&aba=apontamentos&apontamento=ap2",
    });
    expect(tela.apontamentos![2]).toMatchObject({
      id: "ap3",
      numero: 3,
      relacao: "FASE_SEGUINTE",
      revisaoOrigemRxx: "R02",
      documentoOrigemCodigo: "RIA-ARQ-AP-PL-F001",
    });
  });

  it("bloqueia criação em versão interna anterior mesmo quando a revisão permitiria", () => {
    const v2 = versao(2, true, arquivo("v2"));
    const v1 = versao(1, false, arquivo("v1"));
    const wip = revisao(2, "WIP", {
      versoesInternas: [v2, v1],
      arquivos: v2.arquivos,
    });
    expect(montar("R02", { revisoes: [wip], apontamentos: [], revisoesParaCriarApontamento: ["r2"] }, {}, "1")!.podeCriarApontamento).toBe(false);
    expect(montar("R02", { revisoes: [wip], apontamentos: [], revisoesParaCriarApontamento: ["r2"] }, {}, "")!.podeCriarApontamento).toBe(true);
  });
});

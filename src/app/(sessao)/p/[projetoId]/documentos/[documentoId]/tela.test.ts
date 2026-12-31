import { describe, expect, it } from "vitest";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import { descreverFase, FASES, type Fase } from "@/core/domain/fase";
import type { DocumentoDaPessoa, FaseDaPrancha, RevisaoAberta } from "@/core/use-cases/abrir-documento";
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
const revisao = (numero: number, estado: EstadoDaRevisao, mudancas: Partial<RevisaoAberta> = {}): RevisaoAberta => ({
  id: `r${numero}`,
  numero,
  rxx: `R0${numero}`,
  estado,
  codigo: "RIA-ARQ-EX-PL-F001",
  titulo: `Térreo ${numero}`,
  criadaEm: EM(10 + numero),
  vigencia: null,
  arquivos: [arquivo(`a${numero}`)],
  versoesInternas: null,
  soNaAnterior: [],
  allowedActions: { retomar: NEGADA },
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
  allowedActions: { enviarRevisao: NEGADA, mover: NEGADA },
  ...mudancas,
});

const montar = (rxx = "", mudancas?: Partial<DocumentoDaPessoa>, historico: Partial<HistoricoDoDocumento> = {}) =>
  montarPagina({ projetoId: "p", documento: documento(mudancas), historico: { eventos: [], acessos: null, ...historico }, rxx });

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

describe("as versões internas", () => {
  const versao = (numero: number, atual: boolean, ...arquivos: RevisaoAberta["arquivos"]) => ({
    numero,
    atual,
    criadaEm: EM(12),
    oQueMudou: [],
    arquivos,
  });

  it("com mais de uma, as anteriores aparecem com a data em que nasceram", () => {
    const duas = [versao(2, true, arquivo("v2", "PDF", 14)), versao(1, false, arquivo("v1", "PDF", 12), arquivo("dwg", "DWG", 13))];
    const { versoes } = montar("", { revisoes: [{ ...PUBLICADA, versoesInternas: duas }] })!.revisoes[0];
    expect(versoes).toMatchObject({ atual: "v2", anteriores: [{ nome: "v1", arquivos: [{ id: "v1" }, { id: "dwg" }] }] });
    expect(versoes!.anteriores[0].data).toContain("13/03/2026");
  });

  it("nem o campo existe com uma só, ou para quem não pode saber delas (C68)", () => {
    const uma = { ...PUBLICADA, versoesInternas: [versao(1, true, arquivo("v1"))] };
    expect(montar("", { revisoes: [uma] })!.revisoes[0]).not.toHaveProperty("versoes");
    expect(montar("", { revisoes: [PUBLICADA] })!.revisoes[0]).not.toHaveProperty("versoes");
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

  it("uma revisão nova diz a que arquivou, e uma retomada, a que voltou (F02B)", () => {
    const troca = { ...comum, tipo: "REVISAO_RETOMADA", rxx: "R00", motivo: null } as const;
    const eventos = [
      { ...troca, arquivada: "R01" },
      { ...troca, arquivada: null },
      { ...comum, tipo: "REVISAO_ARQUIVADA", rxx: "R00", substituidaPor: "R01" } as const,
    ];
    expect(montar("", {}, { eventos })!.eventos).toMatchObject([
      { oQue: "arquivou a R01 e retomou a", versao: "R00" },
      { oQue: "retomou a", versao: "R00" },
      { oQue: "enviou a R01 e arquivou a", versao: "R00" },
    ]);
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
  const disfarcada = { ...PUBLICADA, titulo: "planta \u202Efdp.exe", arquivos: [{ ...arquivo("a"), nomeOriginal: "a\u202Efdp.exe" }] };
  const aberto = {
    revisoes: [disfarcada],
    disciplina: { id: "arq", codigo: "ARQ", nome: "Arq\u202E" },
  };
  const mudanca = { tipo: "DOCUMENTO_MOVIDO", quem: "Ana\u202E", quando: EM(1), de: "X\u202E", para: "Y\u2066" } as const;
  const telas = [montar("", aberto, { eventos: [mudanca] }), montarFases("p", documento(aberto))];
  expect(JSON.stringify(telas)).not.toMatch(/[\u202A-\u202E\u2066-\u2069]/);
});

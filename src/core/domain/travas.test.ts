import { describe, expect, it } from "vitest";
import { editarDisciplina, conferirExclusaoDaDisciplina, motivoParaManterCodigo, type Disciplina } from "./disciplina";
import {
  estruturaInicial,
  motivoParaManterFase,
  proximaEstrutura,
  travaDasFases,
  type FaseComDocumentos,
} from "./estrutura-pastas";
import type { Fase } from "./fase";
import {
  chaveDaPrancha,
  lerNomeDeArquivo,
  PADRAO_INICIAL,
  proximaVersao,
  travasDoPadrao,
  type DefinicaoDoPadrao,
  type DefinicaoInformada,
  type PadraoNomenclatura,
} from "./padrao-nomenclatura";

const erro = (codigo: string, campo?: string, mensagem = /./) =>
  expect.objectContaining({ codigo, campo, message: expect.stringMatching(mensagem) });

const BLOCO = { tipo: "EXTRA", id: "bloco", nome: "Bloco", codigos: ["A", "B"] } as const;
const TORRE = { tipo: "EXTRA", nome: "Torre", codigos: ["T1"] } as const;
const DEFINICAO: DefinicaoDoPadrao = { ...PADRAO_INICIAL, campos: [...PADRAO_INICIAL.campos, BLOCO] };
const versao = (numero: number, definicao: DefinicaoDoPadrao): PadraoNomenclatura => ({ projetoId: "p1", versao: numero, definicao });
const ATUAL = versao(1, DEFINICAO);

const chave = (nome: string, definicao = DEFINICAO) =>
  chaveDaPrancha(
    lerNomeDeArquivo(nome, { definicao, codigoDaObra: "RIA", disciplinas: [{ codigo: "ARQ", nome: "Arquitetura" }] }).documento!,
  );
/** Em uso: o tipo PL e o bloco A. */
const CHAVES = [chave("RIA-ARQ-EX-PL-F001-R00-A"), chave("RIA-ARQ-EX-PL-F002-R00-A")];

const mudar = (mudanca: Partial<DefinicaoInformada>, chaves = CHAVES, atual = ATUAL, anteriores: PadraoNomenclatura[] = []) =>
  proximaVersao(atual, { ...atual.definicao, ...mudanca }, atual.versao, anteriores, chaves);
const semCampo = (tipo: string) => DEFINICAO.campos.filter((campo) => campo.tipo !== tipo);
const semTipo = (codigo: string) => DEFINICAO.tipos.filter((tipo) => tipo.codigo !== codigo);
const comBloco = (mudanca: object) => [...PADRAO_INICIAL.campos, { ...BLOCO, ...mudanca }];
const comFases = (fases: Partial<Record<Fase, string>>) => ({ fases: { ...DEFINICAO.fases, ...fases } });

describe("travas do padrão com documentos (C16)", () => {
  const IMPEDIDAS: [string, Partial<DefinicaoInformada>, string, RegExp][] = [
    ["tirar o tipo", { campos: semCampo("TIPO") }, "campos", /Tipo ou um campo extra/],
    ["tirar um campo extra", { campos: PADRAO_INICIAL.campos }, "campos", /Tipo ou um campo extra/],
    ["incluir um campo extra", { campos: [...DEFINICAO.campos, TORRE] }, "campos", /Tipo ou um campo extra/],
    ["trocar um campo extra por outro", { campos: [...PADRAO_INICIAL.campos, TORRE] }, "campos", /Tipo ou um campo extra/],
    ["mudar o prefixo da folha", { folha: { prefixo: "", digitos: 3 } }, "folha.prefixo", /folha/],
    ["mudar os dígitos da folha", { folha: { prefixo: "F", digitos: 4 } }, "folha.digitos", /folha/],
    ["tirar um tipo em uso", { tipos: semTipo("PL") }, "tipos", /PL/],
    ["tirar um código de campo extra em uso", { campos: comBloco({ codigos: ["B"] }) }, "campos.6.codigos", /código A .*Bloco/],
    ["trocar o código de duas fases", comFases({ LEGAL: "PE", PRE_EXECUTIVO: "LG" }), "fases.LEGAL", /PE.*Pré-executivo/],
    ["passar o código de uma fase a outra", comFases({ ESTUDO_PRELIMINAR: "XX", ANTEPROJETO: "EP" }), "fases.ANTEPROJETO", /EP.*Estudo preliminar/],
  ];
  it.each(IMPEDIDAS)("%s é CONFLITO, com o motivo no campo", (_, mudanca, campo, motivo) => {
    expect(() => mudar(mudanca)).toThrow(erro("CONFLITO", campo, motivo));
  });

  it.each(IMPEDIDAS)("sem documentos, %s continua livre", (_, mudanca) => {
    expect(mudar(mudanca, [])).toMatchObject({ versao: 2 });
    expect(proximaVersao(ATUAL, { ...DEFINICAO, ...mudanca }, 1, [])).toEqual(mudar(mudanca, []));
  });

  it("incluir o tipo também é CONFLITO", () => {
    const definicao = { ...PADRAO_INICIAL, campos: PADRAO_INICIAL.campos.filter(({ tipo }) => tipo !== "TIPO") };
    const chaves = [chave("RIA-ARQ-EX-F001-R00", definicao)];
    expect(() => mudar({ campos: PADRAO_INICIAL.campos }, chaves, versao(1, definicao))).toThrow(erro("CONFLITO", "campos"));
    expect(mudar({ separador: "_" }, chaves, versao(1, definicao))).toMatchObject({ versao: 2 });
  });

  it.each<[string, Partial<DefinicaoInformada>]>([
    ["a ordem", { campos: DEFINICAO.campos.toReversed() }],
    ["o separador", { separador: "_" }],
    ["o código de uma fase para um novo", comFases({ EXECUTIVO: "PX" })],
    ["empresa, centro de custo e descrição", { campos: [{ tipo: "EMPRESA", codigo: "ABC" }, { tipo: "CENTRO_DE_CUSTO", codigo: "1" }, ...DEFINICAO.campos, { tipo: "DESCRICAO" }] }],
    ["um tipo novo", { tipos: [...DEFINICAO.tipos, { codigo: "XX", nome: "Novo" }] }],
    ["um código novo no campo extra", { campos: comBloco({ codigos: ["A", "B", "C"] }) }],
    ["tirar um tipo sem uso", { tipos: semTipo("CT") }],
    ["tirar um código extra sem uso", { campos: comBloco({ codigos: ["A"] }) }],
    ["o nome de um tipo em uso", { tipos: DEFINICAO.tipos.map((tipo) => ({ ...tipo, nome: `${tipo.nome} 2` })) }],
    ["o nome do campo extra", { campos: comBloco({ nome: "Prédio" }) }],
    ["o campo extra refeito com o mesmo nome", { campos: comBloco({ id: undefined, codigos: ["A"] }) }],
  ])("com documentos, mudar %s é aceito", (_, mudanca) => {
    expect(mudar(mudanca)).toMatchObject({ versao: 2 });
  });

  it("não mudar nada continua não criando versão", () => {
    expect(mudar({})).toBeNull();
  });

  describe("código que já foi de outra fase, em qualquer versão", () => {
    const fases = (mudanca: Partial<Record<Fase, string>>) => ({ ...DEFINICAO, ...comFases(mudanca) });
    const V1 = versao(1, DEFINICAO);
    const V2 = versao(2, fases({ LEGAL: "LL" }));
    const V3 = versao(3, fases({ LEGAL: "L3" }));

    it("é recusado mesmo que não esteja na versão atual", () => {
      expect(() => mudar({ fases: { ...V3.definicao.fases, EXECUTIVO: "LG" } }, CHAVES, V3, [V1, V2])).toThrow(
        erro("CONFLITO", "fases.EXECUTIVO", /LG.*Legal/),
      );
      expect(() => mudar({ fases: { ...V3.definicao.fases, EXECUTIVO: "LL" } }, CHAVES, V3, [V1, V2])).toThrow(
        erro("CONFLITO", "fases.EXECUTIVO", /LL.*Legal/),
      );
    });

    it("a própria fase pode voltar ao código que teve", () => {
      expect(mudar({ fases: V1.definicao.fases }, CHAVES, V3, [V1, V2])).toMatchObject({ versao: 4 });
    });

    it("uma troca feita antes dos documentos não trava as outras mudanças", () => {
      const trocada = versao(2, fases({ LEGAL: "PE", PRE_EXECUTIVO: "LG" }));
      expect(mudar({ separador: "_" }, CHAVES, trocada, [V1])).toMatchObject({ versao: 3 });
    });
  });

  it("os motivos podem ser consultados antes de salvar, e são os mesmos do erro", () => {
    const travas = travasDoPadrao(ATUAL, [], CHAVES);
    expect(travas).toMatchObject({
      campos: expect.stringContaining("Tipo ou um campo extra"),
      folha: expect.stringContaining("folha"),
      tipos: [{ codigo: "PL", motivo: expect.stringContaining("PL") }],
      extras: [{ id: "bloco", codigo: "A", motivo: expect.stringContaining("Bloco") }],
    });
    expect(travas.fases.filter(({ fase }) => fase === "LEGAL").map(({ codigo }) => codigo)).toEqual(["EP", "AP", "PE", "EX"]);
    expect(() => mudar({ tipos: semTipo("PL") })).toThrow(expect.objectContaining({ message: travas.tipos[0].motivo }));
  });

  it("sem documentos, não há trava", () => {
    expect(travasDoPadrao(ATUAL, [], [])).toEqual({ campos: null, folha: null, tipos: [], extras: [], fases: [] });
  });
});

const ARQ: Disciplina = { id: "d-arq", projetoId: "p1", codigo: "ARQ", nome: "Arquitetura", equipeId: "eq-arq" };
const INT: Disciplina = { id: "d-int", projetoId: "p1", codigo: "INT", nome: "Interiores", equipeId: "eq-arq" };
const DIVISAO = {
  disciplinasDoProjeto: [ARQ, INT],
  equipesDoProjeto: [
    { id: "eq-arq", projetoId: "p1", nome: "Arquitetos" },
    { id: "eq-int", projetoId: "p1", nome: "Interiores" },
  ],
};

describe("travas da disciplina com documentos (C17)", () => {
  const editar = (mudanca: Partial<Disciplina>, temDocumentos?: boolean) =>
    editarDisciplina(ARQ, { ...ARQ, ...mudanca }, DIVISAO, temDocumentos);

  it("o código não muda, com o motivo; nome e equipe, sim", () => {
    expect(() => editar({ codigo: "ARI" }, true)).toThrow(erro("CONFLITO", "codigo", /Arquitetura.*documentos/));
    expect(motivoParaManterCodigo(ARQ, true)).toMatch(/documentos/);
    expect(editar({ nome: "Arquitetura e urbanismo", equipeId: "eq-int" }, true)).toEqual({
      ...ARQ,
      nome: "Arquitetura e urbanismo",
      equipeId: "eq-int",
    });
  });

  it("a exclusão é impedida, com o motivo", () => {
    expect(() => conferirExclusaoDaDisciplina(ARQ, DIVISAO, true)).toThrow(erro("CONFLITO", undefined, /Arquitetura.*documentos/));
  });

  it("sem documentos, vale só a regra da F01", () => {
    expect(editar({ codigo: "ARI" }, false).codigo).toBe("ARI");
    expect(editar({ codigo: "ARI" }).codigo).toBe("ARI");
    expect(motivoParaManterCodigo(ARQ, false)).toBeNull();
    expect(() => conferirExclusaoDaDisciplina(ARQ, DIVISAO, false)).not.toThrow();
    const unica = { ...DIVISAO, disciplinasDoProjeto: [ARQ] };
    expect(() => conferirExclusaoDaDisciplina(ARQ, unica, false)).toThrow(erro("CONFLITO", undefined, /única disciplina/));
  });
});

describe("travas da fase com documentos (C17)", () => {
  const ESTRUTURA = estruturaInicial("p1", [ARQ, INT]);
  const COM_DOCUMENTOS: FaseComDocumentos[] = [{ disciplinaId: "d-arq", fase: "EXECUTIVO" }];
  const marcar = (arq: readonly Fase[], int: readonly Fase[], documentos?: readonly FaseComDocumentos[]) =>
    proximaEstrutura(
      ESTRUTURA,
      {
        ordem: "FASE_DISCIPLINA",
        fasesDaObra: ["EXECUTIVO"],
        fasesPorDisciplina: [
          { disciplinaId: "d-arq", fases: arq },
          { disciplinaId: "d-int", fases: int },
        ],
      },
      1,
      [ARQ, INT],
      documentos,
    );

  it("não pode ser desmarcada, e o motivo diz qual é", () => {
    expect(() => marcar(["LEGAL"], ["LEGAL"], COM_DOCUMENTOS)).toThrow(
      erro("CONFLITO", "fases.d-arq", /Executivo.*Arquitetura.*documentos/),
    );
    expect(motivoParaManterFase(ARQ, "EXECUTIVO", COM_DOCUMENTOS)).toMatch(/Executivo.*documentos/);
  });

  it("as outras fases, as outras disciplinas e a ordem continuam livres", () => {
    expect(marcar(["EXECUTIVO"], ["LEGAL"], COM_DOCUMENTOS)).toMatchObject({
      versao: 2,
      ordem: "FASE_DISCIPLINA",
      fasesPorDisciplina: { "d-arq": ["EXECUTIVO"], "d-int": ["LEGAL"] },
    });
    expect(motivoParaManterFase(ARQ, "LEGAL", COM_DOCUMENTOS)).toBeNull();
    expect(motivoParaManterFase(INT, "EXECUTIVO", COM_DOCUMENTOS)).toBeNull();
  });

  it("sem documentos, qualquer uma pode ser desmarcada", () => {
    expect(marcar(["LEGAL"], ["LEGAL"], [])).toMatchObject({ fasesPorDisciplina: { "d-arq": ["LEGAL"] } });
    expect(marcar(["LEGAL"], ["LEGAL"])).toEqual(marcar(["LEGAL"], ["LEGAL"], []));
  });
});

describe("fases travadas para a grade de Pastas (C64)", () => {
  it("junta as fases de cada disciplina, com um só motivo", () => {
    const comDocumentos: FaseComDocumentos[] = [
      { disciplinaId: "d-arq", fase: "LEGAL" },
      { disciplinaId: "d-int", fase: "EXECUTIVO" },
      { disciplinaId: "d-arq", fase: "EXECUTIVO" },
    ];
    expect(travaDasFases(comDocumentos)).toEqual({
      motivo: expect.stringMatching(/documentos enviados.*não podem ser desmarcadas/),
      fasesPorDisciplina: { "d-arq": ["LEGAL", "EXECUTIVO"], "d-int": ["EXECUTIVO"] },
    });
  });

  it("é nula sem documentos", () => {
    expect(travaDasFases([])).toBeNull();
  });
});

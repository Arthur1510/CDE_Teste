import { describe, expect, it } from "vitest";
import {
  chaveDaPrancha,
  exemploDeNome,
  lerDefinicao,
  lerNomeDeArquivo,
  mesmaDefinicao,
  PADRAO_INICIAL,
  padraoInicial,
  proximaVersao,
  type CampoDoPadrao,
  type DefinicaoDoPadrao,
  type DefinicaoInformada,
} from "./padrao-nomenclatura";

const DISCIPLINAS = [
  { codigo: "ARQ", nome: "Arquitetura" },
  { codigo: "EST", nome: "Estrutura" },
];

const ler = (nome: string, definicao: DefinicaoDoPadrao = PADRAO_INICIAL) =>
  lerNomeDeArquivo(nome, { definicao, codigoDaObra: "RIA", disciplinas: DISCIPLINAS });

const problemas = (nome: string, definicao?: DefinicaoDoPadrao) =>
  Object.fromEntries(ler(nome, definicao).campos.flatMap(({ nome: campo, problema }) => (problema ? [[campo, problema]] : [])));

const BLOCO: CampoDoPadrao = { tipo: "EXTRA", nome: "Bloco", codigos: ["A", "B"] };
const COM_BLOCO: DefinicaoDoPadrao = {
  ...PADRAO_INICIAL,
  campos: [PADRAO_INICIAL.campos[0], BLOCO, ...PADRAO_INICIAL.campos.slice(1)],
};

describe("leitura de um nome no padrão inicial (C05)", () => {
  it.each([
    "RIA-ARQ-EX-PL-F001-R00.pdf",
    "ria-arq-ex-pl-f001-r00.pdf",
    "RIA-ARQ-EX-PL-F001-R00",
    "  ria-arq-ex-pl-f001-r00.DWG ",
  ])("%s resulta no documento e na revisão", (nome) => {
    const { documento, campos } = ler(nome);
    expect(documento).toEqual({
      codigo: "RIA-ARQ-EX-PL-F001",
      revisao: "R00",
      disciplina: "ARQ",
      fase: "EXECUTIVO",
      tipo: "PL",
      folha: "F001",
      extras: [],
    });
    expect(campos.map(({ nome: campo, valor, significado }) => [campo, valor, significado])).toEqual([
      ["Obra", "RIA", null],
      ["Disciplina", "ARQ", "Arquitetura"],
      ["Fase", "EX", "Executivo"],
      ["Tipo", "PL", "Planta"],
      ["Folha", "F001", null],
      ["Revisão", "R00", null],
    ]);
  });
});

describe("nomes com problema (C06)", () => {
  it("devolve todos os erros, cada um no seu campo", () => {
    const nome = "IPE-ARQT-XX-PZ-001-00.pdf";
    expect(ler(nome).documento).toBeNull();
    expect(ler(nome).campos).toHaveLength(6);
    expect(problemas(nome)).toEqual({
      Obra: "Obra “IPE” não é a deste projeto. Use RIA.",
      Disciplina: "Disciplina “ARQT” não existe neste projeto. Escolha um código da lista: ARQ ou EST.",
      Fase: "Fase “XX” não existe no padrão. Use EP, AP, LG, PE ou EX.",
      Tipo: "Tipo “PZ” não existe no padrão. Use PL, CT, FA, DT, MD, LM ou MO.",
      Folha: "Folha “001” está fora do formato. Use F e 3 dígitos, como F001.",
      Revisão: "Revisão “00” está fora do formato. Use R e 2 dígitos, como R00.",
    });
  });

  it("aponta só o campo errado e mantém os demais válidos", () => {
    expect(Object.keys(problemas("RIA-ARQ-EX-PL-F01-R00"))).toEqual(["Folha"]);
    expect(Object.keys(problemas("RIA-ARQ-EX-PL-F001-R1"))).toEqual(["Revisão"]);
    expect(problemas("RIA--EX-PL-F001-R00")).toEqual({
      Disciplina: "Disciplina em branco. Escolha um código da lista: ARQ ou EST.",
    });
  });

  it.each([
    ["RIA-ARQ-EX-PL-F001.pdf", 5],
    ["RIA-ARQ-EX-PL-F001-R00-final.pdf", 7],
    ["planta.pdf", 1],
    ["", 0],
    [".pdf", 0],
  ])("em %j, informa a quantidade esperada e a encontrada", (nome, camposEncontrados) => {
    expect(ler(nome)).toEqual({ camposEsperados: 6, camposEncontrados, campos: [], documento: null });
  });

  it("não confunde letras parecidas com as do código", () => {
    expect(Object.keys(problemas("rıa-ARQ-EX-PL-F001-R00"))).toEqual(["Obra"]);
    expect(Object.keys(problemas("RIA-ARQ-EX-PL-F٠٠١-R00"))).toEqual(["Folha"]);
  });
});

describe("padrão alterado (C07)", () => {
  it("respeita ordem, separador, códigos de fase, formato da folha e campos extras", () => {
    const definicao = lerDefinicao({
      campos: [{ tipo: "FASE" }, { tipo: "REVISAO" }, BLOCO, { tipo: "OBRA" }, { tipo: "FOLHA" }, { tipo: "DISCIPLINA" }, { tipo: "TIPO" }],
      separador: "_",
      fases: { ...PADRAO_INICIAL.fases, EXECUTIVO: "PEX" },
      tipos: [{ codigo: "PLT", nome: "Planta" }],
      folha: { prefixo: "", digitos: 4 },
    });
    expect(ler("pex_r07_b_ria_0012_est_plt.dwg", definicao).documento).toEqual({
      codigo: "PEX_B_RIA_0012_EST_PLT",
      revisao: "R07",
      disciplina: "EST",
      fase: "EXECUTIVO",
      tipo: "PLT",
      folha: "0012",
      extras: [{ nome: "Bloco", codigo: "B" }],
    });
    expect(problemas("EX_R07_C_RIA_F012_EST_PL", definicao)).toEqual({
      Fase: "Fase “EX” não existe no padrão. Use EP, AP, LG, PE ou PEX.",
      Bloco: "Bloco “C” não existe no padrão. Use A ou B.",
      Folha: "Folha “F012” está fora do formato. Use 4 dígitos, como 0001.",
      Tipo: "Tipo “PL” não existe no padrão. Use PLT.",
    });
    expect(ler("PEX-R07-B-RIA-0012-EST-PLT", definicao)).toMatchObject({ camposEsperados: 7, camposEncontrados: 1 });
  });

  it("o exemplo do padrão é sempre um nome válido nele", () => {
    expect(exemploDeNome(PADRAO_INICIAL, { obra: "RIA", disciplina: "ARQ" })).toBe("RIA-ARQ-EX-PL-F001-R00");
    const exemplo = exemploDeNome({ ...COM_BLOCO, separador: "_" }, { obra: "RIA", disciplina: "EST" });
    expect(exemplo).toBe("RIA_A_EST_EX_PL_F001_R00");
    expect(ler(exemplo, { ...COM_BLOCO, separador: "_" }).documento).not.toBeNull();
  });
});

describe("a mesma prancha entre fases (C08)", () => {
  const chave = (nome: string, definicao: DefinicaoDoPadrao) => chaveDaPrancha(ler(nome, definicao).documento!);

  it("é reconhecida por disciplina, tipo, folha e campos extras, sem fase nem revisão", () => {
    const executivo = chave("RIA-A-ARQ-EX-PL-F001-R00", COM_BLOCO);
    expect(chave("RIA-A-ARQ-AP-PL-F001-R03", COM_BLOCO)).toBe(executivo);
    for (const outra of [
      "RIA-B-ARQ-EX-PL-F001-R00",
      "RIA-A-EST-EX-PL-F001-R00",
      "RIA-A-ARQ-EX-CT-F001-R00",
      "RIA-A-ARQ-EX-PL-F002-R00",
    ]) {
      expect(chave(outra, COM_BLOCO), outra).not.toBe(executivo);
    }
  });

  it("não depende da ordem dos campos", () => {
    const zona: CampoDoPadrao = { tipo: "EXTRA", nome: "Zona", codigos: ["A", "B"] };
    const blocoEZona = { ...PADRAO_INICIAL, campos: [BLOCO, zona, ...PADRAO_INICIAL.campos] };
    const zonaEBloco = { ...PADRAO_INICIAL, campos: [zona, BLOCO, ...PADRAO_INICIAL.campos] };
    expect(chave("A-B-RIA-ARQ-EX-PL-F001-R00", blocoEZona)).toBe(chave("B-A-RIA-ARQ-EX-PL-F001-R00", zonaEBloco));
    expect(chave("A-B-RIA-ARQ-EX-PL-F001-R00", blocoEZona)).not.toBe(chave("A-B-RIA-ARQ-EX-PL-F001-R00", zonaEBloco));
  });
});

describe("regras do padrão (C04)", () => {
  const recusado = (mudanca: Partial<DefinicaoInformada>) => {
    try {
      lerDefinicao({ ...PADRAO_INICIAL, ...mudanca });
      return null;
    } catch (erro) {
      const { codigo, campo } = erro as { codigo: string; campo?: string };
      return [codigo, campo];
    }
  };
  const extra = (nome: string, codigos: string[] = ["A"]) => ({ tipo: "EXTRA", nome, codigos });
  const comExtras = (...extras: object[]) => ({ campos: [...PADRAO_INICIAL.campos, ...extras] as DefinicaoInformada["campos"] });

  it("o inicial é válido e é o combinado com o projeto", () => {
    expect(lerDefinicao(PADRAO_INICIAL)).toEqual(PADRAO_INICIAL);
    expect(padraoInicial("p1")).toEqual({ projetoId: "p1", versao: 1, definicao: PADRAO_INICIAL });
  });

  it("exige os seis campos, uma vez cada", () => {
    for (const { tipo } of PADRAO_INICIAL.campos) {
      expect(recusado({ campos: PADRAO_INICIAL.campos.filter((campo) => campo.tipo !== tipo) }), tipo).toEqual(["INVALIDO", "campos"]);
      expect(recusado(comExtras({ tipo })), tipo).toEqual(["INVALIDO", "campos"]);
    }
    expect(recusado(comExtras({ tipo: "PAVIMENTO" }))).toEqual(["INVALIDO", "campos"]);
    expect(recusado({ campos: PADRAO_INICIAL.campos.toReversed() })).toBeNull();
  });

  it("aceita até 3 extras, com nome próprio e lista não vazia", () => {
    expect(recusado(comExtras(extra("Bloco"), extra("Zona"), extra("Pavimento")))).toBeNull();
    expect(recusado(comExtras(extra("A"), extra("B"), extra("C"), extra("D")))).toEqual(["INVALIDO", "campos"]);
    expect(recusado(comExtras(extra("Bloco", [])))).toEqual(["INVALIDO", "campos.6.codigos"]);
    expect(recusado(comExtras(extra(" ")))).toEqual(["INVALIDO", "campos.6.nome"]);
    expect(recusado(comExtras(extra("Bloco"), extra("bloco")))).toEqual(["INVALIDO", "campos.7.nome"]);
    expect(recusado(comExtras(extra("Fase")))).toEqual(["INVALIDO", "campos.6.nome"]);
  });

  it.each(["A-B", "A_B", "pl", "ÇA", "", "ABCDEFG", "P L", "PL\n"])("recusa o código %j em qualquer lista", (codigo) => {
    expect(recusado({ tipos: [{ codigo, nome: "Planta" }] })).toEqual(["INVALIDO", "tipos.0.codigo"]);
    expect(recusado({ fases: { ...PADRAO_INICIAL.fases, LEGAL: codigo } })).toEqual(["INVALIDO", "fases.LEGAL"]);
    expect(recusado(comExtras(extra("Bloco", ["A", codigo])))).toEqual(["INVALIDO", "campos.6.codigos"]);
  });

  it("recusa código repetido na mesma lista, mas não entre listas", () => {
    const planta = { codigo: "PL", nome: "Planta" };
    expect(recusado({ tipos: [planta, { codigo: "PL", nome: "Outra" }] })).toEqual(["INVALIDO", "tipos.1.codigo"]);
    expect(recusado({ fases: { ...PADRAO_INICIAL.fases, EXECUTIVO: "AP" } })).toEqual(["INVALIDO", "fases.EXECUTIVO"]);
    expect(recusado(comExtras(extra("Bloco", ["A", "A"])))).toEqual(["INVALIDO", "campos.6.codigos"]);
    expect(recusado({ tipos: [planta], fases: { ...PADRAO_INICIAL.fases, EXECUTIVO: "PL" } })).toBeNull();
  });

  it("recusa separador, tipos, fases e folha fora do previsto", () => {
    for (const separador of [".", " ", "", "--"]) expect(recusado({ separador })).toEqual(["INVALIDO", "separador"]);
    expect(recusado({ tipos: [] })).toEqual(["INVALIDO", "tipos"]);
    expect(recusado({ tipos: [{ codigo: "PL", nome: "" }] })).toEqual(["INVALIDO", "tipos.0.nome"]);
    expect(recusado({ fases: {} })).toEqual(["INVALIDO", "fases.ESTUDO_PRELIMINAR"]);
    for (const prefixo of ["ABC", "f", "1", "-"]) {
      expect(recusado({ folha: { prefixo, digitos: 3 } })).toEqual(["INVALIDO", "folha.prefixo"]);
    }
    for (const digitos of [1, 5, 2.5, Number.NaN]) {
      expect(recusado({ folha: { prefixo: "F", digitos } })).toEqual(["INVALIDO", "folha.digitos"]);
    }
  });
});

describe("versões do padrão", () => {
  const atual = padraoInicial("p1");

  it("mudar cria a versão seguinte, e não mudar não cria nenhuma", () => {
    const depois = proximaVersao(atual, { ...PADRAO_INICIAL, separador: "_" }, 1);
    expect(depois).toEqual({ projetoId: "p1", versao: 2, definicao: { ...PADRAO_INICIAL, separador: "_" } });
    expect(proximaVersao(atual, PADRAO_INICIAL, 1)).toBeNull();
  });

  it("a comparação não depende da ordem em que o banco devolve as chaves", () => {
    const { folha, tipos, fases, separador, campos } = PADRAO_INICIAL;
    const reordenada = { folha: { digitos: folha.digitos, prefixo: folha.prefixo }, tipos, fases, separador, campos };
    expect(mesmaDefinicao(PADRAO_INICIAL, reordenada)).toBe(true);
  });

  it.each([0, 2])("partir da versão %i, que não é a atual, é CONFLITO", (versaoBase) => {
    expect(() => proximaVersao(atual, PADRAO_INICIAL, versaoBase)).toThrow(
      expect.objectContaining({ codigo: "CONFLITO", message: expect.stringContaining("Outra pessoa mudou") }),
    );
  });
});

import { describe, expect, it } from "vitest";
import type { Documento } from "./documento";
import {
  comDescendentes,
  destinosDaPasta,
  excluirPasta,
  LIMITE_DE_NIVEIS,
  motivoParaNaoCriarSubpasta,
  motivoParaNaoExcluirPasta,
  moverDocumento,
  moverPasta,
  nivelDaPasta,
  novaPasta,
  renomearPasta,
  type Pasta,
} from "./pasta";

const AGORA = new Date("2027-01-10T12:00:00Z");

const pasta = (id: string, maeId: string | null = null, mudanca: Partial<Pasta> = {}): Pasta => ({
  id,
  projetoId: "p1",
  disciplinaId: "d-arq",
  fase: "EXECUTIVO",
  maeId,
  nome: id,
  criadaEm: AGORA,
  excluidaEm: null,
  ...mudanca,
});

/** n1 > n2 > n3 > n4 > n5, e um ramo de dois níveis: ramo > folha. */
const [N1, N2, N3, N4, N5] = [pasta("n1"), pasta("n2", "n1"), pasta("n3", "n2"), pasta("n4", "n3"), pasta("n5", "n4")];
const RAMO = pasta("ramo");
const FOLHA = pasta("folha", "ramo");
const DE_EST = pasta("de-est", null, { disciplinaId: "d-est" });
const DO_LEGAL = pasta("do-legal", null, { fase: "LEGAL" });
const EXCLUIDA = pasta("excluida", null, { excluidaEm: AGORA });
const PASTAS = [N1, N2, N3, N4, N5, RAMO, FOLHA, DE_EST, DO_LEGAL, EXCLUIDA];

const criar = (nome: string, maeId: string | null, par: Partial<Pick<Pasta, "disciplinaId" | "fase">> = {}) =>
  novaPasta({ projetoId: "p1", disciplinaId: "d-arq", fase: "EXECUTIVO", maeId, nome, ...par }, PASTAS, AGORA);
const erro = (codigo: string, campo?: string, mensagem = /./) =>
  expect.objectContaining({ codigo, campo, message: expect.stringMatching(mensagem) });

describe("níveis das subpastas (C19)", () => {
  it("aceita até o quinto nível e recusa o sexto", () => {
    expect(LIMITE_DE_NIVEIS).toBe(5);
    expect(criar(" Plantas  baixas ", null)).toEqual(pasta(expect.any(String), null, { nome: "Plantas baixas" }));
    expect(criar("Quinto", "n4")).toMatchObject({ maeId: "n4" });
    expect(() => criar("Sexto", "n5")).toThrow(erro("INVALIDO", undefined, /5 níveis/));
  });

  it("o motivo de não criar outra dentro pode ser consultado antes", () => {
    expect([N1, N4, N5].map((alvo) => nivelDaPasta(alvo, PASTAS))).toEqual([1, 4, 5]);
    expect(motivoParaNaoCriarSubpasta(N4, PASTAS)).toBeNull();
    expect(motivoParaNaoCriarSubpasta(N5, PASTAS)).toMatch(/5 níveis/);
  });

  it("ao mover, conta também os níveis que vão junto", () => {
    expect(moverPasta(RAMO, "n3", PASTAS)).toEqual({ ...RAMO, maeId: "n3" });
    expect(() => moverPasta(RAMO, "n4", PASTAS)).toThrow(erro("INVALIDO", "destino", /5 níveis/));
    expect(moverPasta(FOLHA, "n4", PASTAS)).toEqual({ ...FOLHA, maeId: "n4" });
  });

  it("não cria nem move para pasta excluída, inexistente ou de outra disciplina ou fase", () => {
    for (const maeId of ["excluida", "nenhuma"]) {
      expect(() => criar("Nova", maeId)).toThrow(erro("NAO_ENCONTRADO"));
      expect(() => moverPasta(RAMO, maeId, PASTAS)).toThrow(erro("NAO_ENCONTRADO"));
    }
    for (const maeId of ["de-est", "do-legal"]) {
      expect(() => criar("Nova", maeId)).toThrow(erro("INVALIDO", undefined, /disciplina nem de fase/));
      expect(() => moverPasta(RAMO, maeId, PASTAS)).toThrow(erro("INVALIDO", "destino", /disciplina nem de fase/));
    }
  });
});

describe("nome repetido entre irmãs (C19)", () => {
  it.each(["RAMO", " ramo ", "ｒamo", "ra\u200bmo"])("%j é o mesmo nome que ramo", (nome) => {
    expect(() => criar(nome, null)).toThrow(erro("CONFLITO", "nome"));
    expect(() => renomearPasta(N1, nome, PASTAS)).toThrow(erro("CONFLITO", "nome"));
  });

  it("vale só entre irmãs da mesma disciplina e fase, sem contar as excluídas", () => {
    expect(criar("ramo", "n1").nome).toBe("ramo");
    expect(criar("ramo", null, { disciplinaId: "d-est" }).nome).toBe("ramo");
    expect(criar("ramo", null, { fase: "LEGAL" }).nome).toBe("ramo");
    expect(criar("excluida", null).nome).toBe("excluida");
  });

  it("a própria pasta não conta, e o destino da mudança conta", () => {
    expect(renomearPasta(RAMO, "Ramo", PASTAS)).toEqual({ ...RAMO, nome: "Ramo" });
    const homonima = pasta("outra", "n1", { nome: "RAMO" });
    expect(() => moverPasta(RAMO, "n1", [...PASTAS, homonima])).toThrow(erro("CONFLITO", "destino", /ramo/));
    expect(moverPasta(RAMO, null, PASTAS)).toEqual(RAMO);
  });

  it("recusa nome em branco", () => {
    expect(() => criar(" ", null)).toThrow(erro("INVALIDO", "nome"));
    expect(() => renomearPasta(N1, "", PASTAS)).toThrow(erro("INVALIDO", "nome"));
  });
});

describe("a subpasta não entra em si mesma (C19)", () => {
  it.each(["n1", "n2", "n5"])("n1 não vai para %s", (destino) => {
    expect(() => moverPasta(N1, destino, PASTAS)).toThrow(erro("INVALIDO", "destino", /dentro dela mesma/));
  });

  it("os descendentes incluem a própria pasta e ignoram as excluídas", () => {
    expect(comDescendentes("n3", PASTAS).toSorted()).toEqual(["n3", "n4", "n5"]);
    expect(comDescendentes("excluida", PASTAS)).toEqual([]);
    expect(comDescendentes("nenhuma", PASTAS)).toEqual([]);
  });

  it("um ciclo nos dados não trava a leitura", () => {
    const ciclo = [pasta("a", "b"), pasta("b", "a")];
    expect(comDescendentes("a", ciclo).toSorted()).toEqual(["a", "b"]);
    expect(nivelDaPasta(ciclo[0], ciclo)).toBeGreaterThan(0);
  });
});

describe("para onde uma subpasta pode ir", () => {
  it("só os lugares do mesmo par que a aceitam, sem o atual, ela mesma e o que está dentro dela", () => {
    // Em n4 e n5, os dois níveis do ramo passariam do quinto.
    expect(destinosDaPasta(RAMO, PASTAS)).toEqual(["n1", "n2", "n3"]);
    expect(destinosDaPasta(FOLHA, PASTAS)).toEqual([null, "n1", "n2", "n3", "n4"]);
    expect(destinosDaPasta(N1, PASTAS)).toEqual([]);
    expect(destinosDaPasta(DE_EST, PASTAS)).toEqual([]);
  });

  it("onde já existe outra com o mesmo nome, não", () => {
    const homonima = pasta("outra", "n1", { nome: "FOLHA" });
    expect(destinosDaPasta(FOLHA, [...PASTAS, homonima])).not.toContain("n1");
  });
});

describe("exclusão de subpasta (C19)", () => {
  it("só sem documentos e sem subpastas, e é lógica", () => {
    expect(excluirPasta(FOLHA, { documentos: 0, subpastas: 0 }, AGORA)).toEqual({ ...FOLHA, excluidaEm: AGORA });
    expect(motivoParaNaoExcluirPasta({ documentos: 0, subpastas: 0 })).toBeNull();
  });

  it.each([
    [{ documentos: 1, subpastas: 0 }, /documentos/],
    [{ documentos: 0, subpastas: 1 }, /subpastas/],
    [{ documentos: 2, subpastas: 3 }, /documentos/],
  ])("%j impede, com o motivo", (ocupacao, motivo) => {
    expect(motivoParaNaoExcluirPasta(ocupacao)).toMatch(motivo);
    expect(() => excluirPasta(FOLHA, ocupacao, AGORA)).toThrow(erro("CONFLITO", undefined, motivo));
  });

  it("a excluída é inexistente para qualquer mudança", () => {
    expect(() => excluirPasta(EXCLUIDA, { documentos: 0, subpastas: 0 }, AGORA)).toThrow(erro("NAO_ENCONTRADO"));
    expect(() => renomearPasta(EXCLUIDA, "Nova", PASTAS)).toThrow(erro("NAO_ENCONTRADO"));
    expect(() => moverPasta(EXCLUIDA, "n1", PASTAS)).toThrow(erro("NAO_ENCONTRADO"));
  });
});

describe("mover um documento (C59)", () => {
  const DOCUMENTO: Documento = {
    id: "doc",
    projetoId: "p1",
    disciplinaId: "d-arq",
    fase: "EXECUTIVO",
    chavePrancha: "ARQ-F001",
    pastaId: "ramo",
    criadoEm: AGORA,
  };

  it("só muda a subpasta, e nula é o solto na fase", () => {
    expect(moverDocumento(DOCUMENTO, N5)).toEqual({ ...DOCUMENTO, pastaId: "n5" });
    expect(moverDocumento(DOCUMENTO, null)).toEqual({ ...DOCUMENTO, pastaId: null });
  });

  it("não muda de disciplina, fase nem projeto, e não entra em pasta excluída", () => {
    for (const destino of [DE_EST, DO_LEGAL]) {
      expect(() => moverDocumento(DOCUMENTO, destino)).toThrow(erro("INVALIDO", "destino", /disciplina nem de fase/));
    }
    for (const destino of [EXCLUIDA, pasta("de-fora", null, { projetoId: "p2" })]) {
      expect(() => moverDocumento(DOCUMENTO, destino)).toThrow(erro("NAO_ENCONTRADO"));
    }
  });
});

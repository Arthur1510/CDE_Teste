import { describe, expect, it } from "vitest";
import type { Disciplina } from "./disciplina";
import { atribuirDisciplinas, conferirExclusaoDaEquipe, conferirOrigemDaEquipe, type Equipe } from "./equipe";

const ESTRUTURA: Equipe = { id: "eq-est", projetoId: "p1", nome: "Estrutura" };
const ARQUITETURA: Equipe = { id: "eq-arq", projetoId: "p1", nome: "Arquitetos Associados" };

const disciplina = (codigo: string, equipeId: string | null, projetoId = "p1"): Disciplina => ({
  id: `d-${codigo}`,
  projetoId,
  codigo,
  nome: codigo,
  equipeId,
});

const DISCIPLINAS = [
  disciplina("ARQ", "eq-arq"),
  disciplina("EST", "eq-est"),
  disciplina("FUN", null),
  disciplina("ELE", null),
];

const atribuir = (escolhidas: string[], disciplinasDoProjeto = DISCIPLINAS) =>
  atribuirDisciplinas({
    equipe: ESTRUTURA,
    escolhidas,
    disciplinasDoProjeto,
    equipesDoProjeto: [ESTRUTURA, ARQUITETURA],
  });

describe("disciplinas da equipe", () => {
  it("devolve só as que entram e as que ficam livres", () => {
    expect(atribuir(["d-EST", "d-FUN", "d-FUN"])).toEqual([disciplina("FUN", "eq-est")]);
    expect(atribuir(["d-ELE"])).toEqual([disciplina("EST", null), disciplina("ELE", "eq-est")]);
  });

  it("exige ao menos uma", () => {
    expect(() => atribuir([])).toThrow(expect.objectContaining({ codigo: "INVALIDO", campo: "disciplinas" }));
  });

  it("recusa a de outra equipe, dizendo de quem é", () => {
    expect(() => atribuir(["d-EST", "d-ARQ"])).toThrow(
      expect.objectContaining({
        codigo: "CONFLITO",
        campo: "disciplinas",
        message: expect.stringMatching(/ARQ.*Arquitetos Associados/),
      }),
    );
  });

  it("trata como inexistente a de outro projeto", () => {
    expect(() => atribuir(["d-HID"])).toThrow(expect.objectContaining({ codigo: "NAO_ENCONTRADO" }));
    expect(() => atribuir(["d-HID"], [...DISCIPLINAS, disciplina("HID", null, "p2")])).toThrow(
      expect.objectContaining({ codigo: "NAO_ENCONTRADO" }),
    );
  });
});

describe("edição a partir de um painel desatualizado (C46)", () => {
  const COM_DUAS = [disciplina("ARQ", "eq-arq"), disciplina("EST", "eq-est"), disciplina("FUN", "eq-est"), disciplina("ELE", null)];
  const conferir = (disciplinas: string[], nome = "Estrutura") =>
    conferirOrigemDaEquipe(ESTRUTURA, COM_DUAS, { nome, disciplinas });

  it("aceita as mesmas disciplinas, em qualquer ordem e mesmo repetidas", () => {
    expect(() => conferir(["d-EST", "d-FUN"])).not.toThrow();
    expect(() => conferir(["d-FUN", "d-EST", "d-FUN"])).not.toThrow();
  });

  it.each([
    ["outro nome", ["d-EST", "d-FUN"], "Cálculo"],
    ["uma disciplina a menos", ["d-EST"], "Estrutura"],
    ["uma disciplina a mais", ["d-EST", "d-FUN", "d-ELE"], "Estrutura"],
    ["o mesmo número, com uma trocada", ["d-EST", "d-ELE"], "Estrutura"],
  ])("é CONFLITO, sem campo, se o painel mostrava %s", (_, disciplinas, nome) => {
    expect(() => conferir(disciplinas, nome)).toThrow(
      expect.objectContaining({
        codigo: "CONFLITO",
        campo: undefined,
        message: expect.stringContaining("Outra pessoa mudou esta equipe"),
      }),
    );
  });
});

describe("excluir equipe", () => {
  it("só sem membros ativos nem convites pendentes", () => {
    expect(() => conferirExclusaoDaEquipe({ membrosAtivos: 0, convitesPendentes: 0 })).not.toThrow();
    expect(() => conferirExclusaoDaEquipe({ membrosAtivos: 1, convitesPendentes: 0 })).toThrow(
      expect.objectContaining({ codigo: "CONFLITO" }),
    );
    expect(() => conferirExclusaoDaEquipe({ membrosAtivos: 0, convitesPendentes: 1 })).toThrow(
      expect.objectContaining({ codigo: "CONFLITO" }),
    );
  });
});

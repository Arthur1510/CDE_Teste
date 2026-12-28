import { describe, expect, it } from "vitest";
import { disciplinasPadrao } from "./disciplina";
import { lerCodigoDoProjeto, novoProjeto } from "./projeto";

const AGORA = new Date("2027-01-10T12:00:00Z");

describe("código do projeto (C07)", () => {
  it.each(["AB", "RIA", "R2D2", "123456", "ABCDEF"])("aceita %s", (codigo) => {
    expect(lerCodigoDoProjeto(codigo)).toBe(codigo);
  });

  it.each(["", "A", "ABCDEFG", "ria", "Ria", "R-A", "R A", " RIA", "RIA ", "RIA\n", "ÁREA", "R_A", "ＲＩＡ"])(
    "recusa %j",
    (codigo) => {
      expect(() => lerCodigoDoProjeto(codigo)).toThrow(
        expect.objectContaining({ codigo: "INVALIDO", campo: "codigo" }),
      );
    },
  );
});

describe("novo projeto", () => {
  it("apara o nome e exige que ele exista", () => {
    expect(novoProjeto({ codigo: "RIA", nome: "  Residencial   Ipê " }, AGORA)).toEqual({
      id: expect.any(String),
      codigo: "RIA",
      nome: "Residencial Ipê",
      criadoEm: AGORA,
    });
    expect(() => novoProjeto({ codigo: "RIA", nome: "  " }, AGORA)).toThrow(
      expect.objectContaining({ codigo: "INVALIDO", campo: "nome" }),
    );
  });

  it("tem as 7 disciplinas padrão, sem equipe", () => {
    const disciplinas = disciplinasPadrao("p1");

    expect(disciplinas.map((d) => d.codigo)).toEqual(["ARQ", "EST", "FUN", "HID", "INC", "ELE", "PAI"]);
    expect(disciplinas.every((d) => d.projetoId === "p1" && d.equipeId === null)).toBe(true);
    expect(new Set(disciplinas.map((d) => d.id)).size).toBe(7);
  });
});

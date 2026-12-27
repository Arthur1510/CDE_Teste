import { describe, expect, it } from "vitest";
import { alterarFuncao, encerrarMembro, lerFuncao, novoMembro, OPCOES_DE_PAPEL, type Funcao, type Membro } from "./membro";

const AGORA = new Date("2027-01-10T12:00:00Z");
const DEPOIS = new Date("2027-01-11T12:00:00Z");
const COORDENADOR: Funcao = { papel: "COORDENADOR", equipeId: null };
const LEITOR: Funcao = { papel: "LEITOR", equipeId: null };
const PROJETISTA: Funcao = { papel: "PROJETISTA", equipeId: "eq-est" };

const membro = (usuarioId: string, funcao: Funcao, projetoId = "p1"): Membro =>
  novoMembro({ projetoId, usuarioId, funcao }, AGORA);

describe("papel e equipe (C08)", () => {
  it.each([undefined, null, ""])("PROJETISTA sem equipe é inválido: %j", (equipeId) => {
    expect(() => lerFuncao({ papel: "PROJETISTA", equipeId })).toThrow(
      expect.objectContaining({ codigo: "INVALIDO", campo: "equipeId" }),
    );
  });

  it.each(["COORDENADOR", "OBRA", "LEITOR"])("%s com equipe é inválido", (papel) => {
    expect(() => lerFuncao({ papel, equipeId: "eq-est" })).toThrow(
      expect.objectContaining({ codigo: "INVALIDO", campo: "equipeId" }),
    );
  });

  it("aceita as combinações coerentes", () => {
    expect(lerFuncao({ papel: "PROJETISTA", equipeId: "eq-est" })).toEqual({ papel: "PROJETISTA", equipeId: "eq-est" });
    expect(lerFuncao({ papel: "COORDENADOR", equipeId: "" })).toEqual({ papel: "COORDENADOR", equipeId: null });
    expect(lerFuncao({ papel: "OBRA" })).toEqual({ papel: "OBRA", equipeId: null });
    expect(lerFuncao({ papel: "LEITOR", equipeId: null })).toEqual({ papel: "LEITOR", equipeId: null });
  });

  it.each(["", "ADMIN", "projetista"])("recusa papel desconhecido: %j", (papel) => {
    expect(() => lerFuncao({ papel })).toThrow(expect.objectContaining({ codigo: "INVALIDO", campo: "papel" }));
  });

  it("a interface sabe, sem comparar papéis, quais exigem equipe", () => {
    expect(OPCOES_DE_PAPEL.map(({ valor, nome, exigeEquipe }) => [valor, nome, exigeEquipe])).toEqual([
      ["COORDENADOR", "Coordenador", false],
      ["PROJETISTA", "Projetista", true],
      ["OBRA", "Obra", false],
      ["LEITOR", "Leitor", false],
    ]);
  });
});

describe("último coordenador (C09)", () => {
  const rafael = membro("rafael", COORDENADOR);
  const bia = membro("bia", COORDENADOR);
  const ana = membro("ana", PROJETISTA);

  it("o único não pode sair nem mudar de papel", () => {
    expect(() => encerrarMembro(rafael, [rafael, ana], DEPOIS)).toThrow(expect.objectContaining({ codigo: "CONFLITO" }));
    expect(() => alterarFuncao(rafael, LEITOR, [rafael, ana])).toThrow(
      expect.objectContaining({ codigo: "CONFLITO", campo: "papel" }),
    );
    expect(() => alterarFuncao(rafael, PROJETISTA, [rafael, ana])).toThrow(
      expect.objectContaining({ codigo: "CONFLITO" }),
    );
  });

  it("com dois, um deles pode; depois, o que ficou não", () => {
    const encerrado = encerrarMembro(rafael, [rafael, bia], DEPOIS);

    expect(encerrado).toEqual({ ...rafael, encerradoEm: DEPOIS });
    expect(alterarFuncao(rafael, LEITOR, [rafael, bia])).toEqual({ ...rafael, papel: "LEITOR", equipeId: null });
    expect(() => encerrarMembro(bia, [encerrado, bia], DEPOIS)).toThrow(expect.objectContaining({ codigo: "CONFLITO" }));
  });

  it("coordenador de outro projeto não conta", () => {
    expect(() => encerrarMembro(rafael, [rafael, membro("bia", COORDENADOR, "p2")], DEPOIS)).toThrow(
      expect.objectContaining({ codigo: "CONFLITO" }),
    );
  });

  it("os demais papéis mudam e saem livremente", () => {
    expect(alterarFuncao(ana, COORDENADOR, [rafael, ana])).toEqual({ ...ana, papel: "COORDENADOR", equipeId: null });
    expect(encerrarMembro(ana, [rafael, ana], DEPOIS).encerradoEm).toEqual(DEPOIS);
  });

  it("vínculo encerrado não pode ser alterado nem encerrado de novo", () => {
    const encerrada = encerrarMembro(ana, [rafael, ana], DEPOIS);

    expect(() => alterarFuncao(encerrada, LEITOR, [rafael])).toThrow(expect.objectContaining({ codigo: "NAO_ENCONTRADO" }));
    expect(() => encerrarMembro(encerrada, [rafael], DEPOIS)).toThrow(expect.objectContaining({ codigo: "NAO_ENCONTRADO" }));
  });
});

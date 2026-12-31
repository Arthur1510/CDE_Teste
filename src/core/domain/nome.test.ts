import { describe, expect, it } from "vitest";
import { exigirTextoLongo, lerNome, lerTextoLongo, nomeValido } from "./nome";

describe("nome de pessoa, projeto ou equipe", () => {
  it.each([
    "Ana",
    "João D'Ávila",
    "Conceição O’Neill",
    "Jean-Luc",
    "Bloco 2 (fase A) & anexo",
    "李小龍",
    "Jose\u0301",
    "نمی\u200cخواهم",
    "Obra 👷\u200d♀️",
  ])("aceita %j sem alterar", (nome) => {
    expect(lerNome(nome)).toBe(nome);
  });

  it("apara as pontas e junta espaços, inclusive tabulação e quebra de linha", () => {
    expect(lerNome("\t Ana \n Maria\u00a0 Ribeiro ")).toBe("Ana Maria Ribeiro");
  });

  it.each([
    ["nulo", "Ana\u0000"],
    ["controle", "Ana\u001b[31m"],
    ["meio par substituto", "Ana\ud83d"],
    ["vazio", ""],
    ["só espaços", " \u00a0\u3000"],
    ["só largura zero", "\u200b\u200c\u200d\u2060\ufeff"],
    ["largura zero e espaços", " \u200b \u200b "],
    ["só marcas de direção e hífen invisível", "\u202e\u200f\u00ad"],
    ["só letras em branco", "\u3164\u115f\uffa0\u2800"],
    ["longo demais", "x".repeat(121)],
  ])("recusa: %s", (_, nome) => {
    expect(nomeValido(nome)).toBe(false);
    expect(() => lerNome(nome)).toThrow(expect.objectContaining({ codigo: "INVALIDO", campo: "nome" }));
  });
});

describe("texto com quebras de linha (F03, C08)", () => {
  it("apara as pontas e guarda as quebras, com a do Windows igual às outras", () => {
    expect(lerTextoLongo(" \r\nUm\r\n  Dois\rTrês\n\n", "motivo")).toBe("Um\n  Dois\nTrês");
    expect(lerTextoLongo("Jose\u0301", "motivo")).toBe("Jos\u00e9");
  });

  it("troca cada tabulação por um espaço, e só tabulações é em branco", () => {
    expect(lerTextoLongo("\tEixo\tCota\nA\t\t3,20\t", "motivo")).toBe("Eixo Cota\nA  3,20");
    expect(lerTextoLongo("\t\n\t", "motivo")).toBeNull();
  });

  it("em branco é nulo ou, se obrigatório, INVALIDO", () => {
    for (const texto of ["", " \n\r\n ", "\u200b\n\u200b"]) {
      expect(lerTextoLongo(texto, "motivo")).toBeNull();
      expect(() => exigirTextoLongo(texto, "motivo", "Diga o motivo.")).toThrow(
        expect.objectContaining({ codigo: "INVALIDO", campo: "motivo", message: "Diga o motivo." }),
      );
    }
    expect(exigirTextoLongo(" Um ", "motivo", "Diga o motivo.")).toBe("Um");
  });

  it("aceita 1.000 caracteres, contando a quebra do Windows como um, e recusa 1.001", () => {
    expect(lerTextoLongo(`${"x".repeat(499)}\r\n${"x".repeat(500)}`, "motivo")).toHaveLength(1000);
    expect(() => lerTextoLongo("x".repeat(1001), "motivo")).toThrow(
      expect.objectContaining({ codigo: "INVALIDO", campo: "motivo", message: "Texto com 1.001 caracteres. Use até 1.000." }),
    );
  });

  it.each(["a\u000bb", "\u000ba", "a\u000b", "\u0000", "a\u001b[31m", "a\u0085b", "a\ud83d"])("recusa outro caractere de controle: %j", (texto) => {
    expect(() => lerTextoLongo(texto, "motivo")).toThrow(expect.objectContaining({ codigo: "INVALIDO", campo: "motivo" }));
  });
});

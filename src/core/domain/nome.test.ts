import { describe, expect, it } from "vitest";
import { lerNome, nomeValido } from "./nome";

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

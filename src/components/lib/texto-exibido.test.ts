import { describe, expect, it } from "vitest";
import { formatarTamanho, semInverterDirecao } from "./texto-exibido";

describe("texto que inverte a direção", () => {
  it("fica visível, na ordem em que foi escrito", () => {
    expect(semInverterDirecao("planta-\u202Efdp.exe")).toBe("planta-\uFFFDfdp.exe");
    for (const marca of ["\u061C", "\u200E", "\u200F", "\u202A", "\u202D", "\u2066", "\u2069"]) {
      expect(semInverterDirecao(`a${marca}b`)).toBe("a\uFFFDb");
    }
  });

  it("não mexe em acentos, emojis nem em escritas da direita para a esquerda", () => {
    for (const texto of ["Planta baixa do térreo — 1º pav.", "👩‍🔧", "תוכנית"]) expect(semInverterDirecao(texto)).toBe(texto);
  });
});

describe("tamanho de arquivo", () => {
  it.each([
    [0, "0 B"],
    [1023, "1.023 B"],
    [1024, "1 KB"],
    [1536, "1,5 KB"],
    [500 * 1024 ** 2, "500 MB"],
    [3 * 1024 ** 4, "3.072 GB"],
  ])("%i bytes: %s", (bytes, texto) => {
    expect(formatarTamanho(bytes)).toBe(texto);
  });
});

describe("tamanho do espaço contratado, em base decimal", () => {
  it.each([
    [10_000_000_000, "10 GB"],
    [3_849_000_000, "3,8 GB"],
    [999, "999 B"],
    [1_000, "1 KB"],
    [0, "0 B"],
  ])("%d bytes: %s", (bytes, texto) => {
    expect(formatarTamanho(bytes, 1000)).toBe(texto);
  });
});

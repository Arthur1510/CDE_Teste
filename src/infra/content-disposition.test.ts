import { describe, expect, it } from "vitest";
import { contentDispositionDeAnexo } from "./content-disposition";

describe("Content-Disposition", () => {
  it("um nome comum vai igual nas duas formas", () => {
    expect(contentDispositionDeAnexo("RIA-ARQ-EX-PL-F001-R00.pdf")).toBe(
      `attachment; filename="RIA-ARQ-EX-PL-F001-R00.pdf"; filename*=UTF-8''RIA-ARQ-EX-PL-F001-R00.pdf`,
    );
  });

  it("acentos, aspas e emojis vão codificados, com uma versão simples ao lado", () => {
    expect(contentDispositionDeAnexo(`Fundação "A" (1)'😀.pdf`)).toBe(
      `attachment; filename="Fundacao _A_ (1)'_.pdf"; filename*=UTF-8''Funda%C3%A7%C3%A3o%20%22A%22%20%281%29%27%F0%9F%98%80.pdf`,
    );
  });

  it("nenhum nome quebra o cabeçalho", () => {
    for (const nome of ["a\r\nSet-Cookie: x=1.pdf", "a\\\".pdf", "a\u0000.pdf", "a\uD83D.pdf", "a%22.pdf"]) {
      const valor = contentDispositionDeAnexo(nome);
      expect(valor).toMatch(/^attachment; filename="[^"\\%]*"; filename\*=UTF-8''[\w.!~%-]*$/);
      expect(() => new Headers({ "Content-Disposition": valor })).not.toThrow();
    }
  });
});

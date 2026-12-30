import { describe, expect, it } from "vitest";
import { consultaDe, enderecoDosDocumentos } from "./endereco";

describe("o endereço da tela", () => {
  it("não traz o que está no padrão", () => {
    const padrao = { lugar: {}, busca: "", ordem: "CODIGO", sentido: "CRESCENTE", pagina: 1 } as const;
    expect(enderecoDosDocumentos("p", padrao)).toBe("/p/p/documentos");
    expect(enderecoDosDocumentos("p")).toBe("/p/p/documentos");
  });

  it("codifica a busca", () => {
    expect(enderecoDosDocumentos("p", { busca: "a&doc=x #1" })).toBe("/p/p/documentos?q=a%26doc%3Dx+%231");
  });

  it("a consulta recebida volta igual, com os repetidos", () => {
    expect(consultaDe({ q: "térreo", ordem: ["DATA", "TITULO"], pagina: undefined })).toBe("q=t%C3%A9rreo&ordem=DATA&ordem=TITULO");
  });
});

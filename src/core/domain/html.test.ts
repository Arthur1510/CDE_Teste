import { describe, expect, it } from "vitest";
import { escaparHtml } from "./html";

describe("escaparHtml", () => {
  it("troca os caracteres que abrem marcação, entidade ou atributo", () => {
    expect(escaparHtml(`<img src="x" onerror='a()'> & cia`)).toBe(
      "&lt;img src=&quot;x&quot; onerror=&#39;a()&#39;&gt; &amp; cia",
    );
  });

  it("escapa de novo o que já parecia escapado, para chegar como foi escrito", () => {
    expect(escaparHtml("&lt;b&gt;")).toBe("&amp;lt;b&amp;gt;");
  });

  it("mantém acentos, símbolos e quebras de linha", () => {
    expect(escaparHtml("Térreo — 2º\npavimento")).toBe("Térreo — 2º\npavimento");
  });
});

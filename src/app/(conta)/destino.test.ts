import { describe, expect, it } from "vitest";
import { destinoSeguro } from "./destino";

describe("destinoSeguro (C41)", () => {
  it.each([
    "/projetos",
    "/perfil",
    "/p/123/configuracoes/membros?aba=convites&q=a%20b#topo",
    "/projetos?volta=//evil.com",
    "/projetos?url=https%3A%2F%2Fexemplo.com",
  ])("aceita %j, do próprio site", (voltar) => {
    expect(destinoSeguro(voltar)).toBe(voltar);
  });

  it.each([
    undefined,
    "",
    " ",
    "projetos",
    "evil.com",
    "//evil.com",
    "///evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "\\/evil.com",
    "https://evil.com",
    "https:evil.com",
    "https:/evil.com",
    "HTTPS://evil.com",
    "javascript:alert(1)",
    "data:text/html,x",
    " //evil.com",
    " /projetos",
    "/\t/evil.com",
    "/\n/evil.com",
    "/\r\n/evil.com",
    "\t//evil.com",
    "/projetos\r\nLocation: https://evil.com",
    "/%2F/evil.com",
    "/%2f%2fevil.com",
    "/%5Cevil.com",
    "/%0d%0aLocation:%20https://evil.com",
    "/%09/evil.com",
    "/.//evil.com",
    "/..//evil.com",
    "/x/..//evil.com",
    "/%2e//evil.com",
    "/.%2e//evil.com",
    "/./\\evil.com",
    "/projetos\u0000",
    "//evil.com/%2f..",
    "//usuario@evil.com",
    "http://interno.invalid@evil.com",
    "//interno.invalid.evil.com",
  ])("troca %j pelo destino padrão", (voltar) => {
    expect(destinoSeguro(voltar)).toBe("/projetos");
  });

  it("o resultado sempre fica no site, como o navegador o lê", () => {
    const partes = ["/", "\\", ".", "..", "%2e", "%2f", "%5c", "\t", "\n", " ", "evil.com", "@", ":", "?", "#", "x"];
    for (const a of partes) for (const b of partes) for (const c of partes) for (const d of partes) {
      const destino = destinoSeguro(`/${a}${b}${c}${d}evil.com`);
      const { origin } = new URL(destino, "https://cde.exemplo");
      if (origin !== "https://cde.exemplo") expect.fail(JSON.stringify([a, b, c, d, destino]));
    }
  });
});

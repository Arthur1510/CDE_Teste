import { describe, expect, it } from "vitest";
import { FILTROS_DE_PEDIDO } from "@/core/use-cases/listar-documentos";
import {
  comAba,
  comApontamento,
  consultaDe,
  enderecoDasFases,
  enderecoDeEnviar,
  enderecoDoDocumento,
  enderecoDosDocumentos,
} from "./endereco";

describe("o endereço da tela", () => {
  it("não traz o que está no padrão", () => {
    const padrao = { lugar: {}, busca: "", ordem: "CODIGO", sentido: "CRESCENTE", pagina: 1 } as const;
    expect(enderecoDosDocumentos("p", padrao)).toBe("/p/p/documentos");
    expect(enderecoDosDocumentos("p")).toBe("/p/p/documentos");
  });

  it("guarda o painel aberto, da pasta ou do documento", () => {
    expect(enderecoDosDocumentos("p", { lugar: { pastaId: "s" }, painel: "acesso" })).toBe("/p/p/documentos?pasta=s&painel=acesso");
    expect(enderecoDosDocumentos("p", { documentoId: "d", painel: "mover" })).toBe("/p/p/documentos?doc=d&painel=mover");
  });

  it("guarda o filtro de pedidos, como o servidor o lê (F03)", () => {
    const situacoes = ["PENDENTE", "DEVOLVIDO", "SEM_PEDIDO"] as const;
    for (const pedido of situacoes) {
      const valor = new URL(enderecoDosDocumentos("p", { pedido }), "http://x").searchParams.get("pedido")!;
      expect(FILTROS_DE_PEDIDO[valor]).toBe(pedido);
    }
    expect(enderecoDosDocumentos("p", { pedido: null })).toBe("/p/p/documentos");
  });

  it("o de enviar leva a subpasta aberta", () => {
    expect(enderecoDeEnviar("p")).toBe("/p/p/enviar");
    expect(enderecoDeEnviar("p", "s")).toBe("/p/p/enviar?pasta=s");
  });

  it("codifica a busca", () => {
    expect(enderecoDosDocumentos("p", { busca: "a&doc=x #1" })).toBe("/p/p/documentos?q=a%26doc%3Dx+%231");
  });

  it("a consulta recebida volta igual, com os repetidos", () => {
    expect(consultaDe({ q: "térreo", ordem: ["DATA", "TITULO"], pagina: undefined })).toBe("q=t%C3%A9rreo&ordem=DATA&ordem=TITULO");
  });
});

describe("os endereços da página do documento", () => {
  it("a revisão só aparece se foi escolhida", () => {
    expect(enderecoDoDocumento("p", "d")).toBe("/p/p/documentos/d");
    expect(enderecoDoDocumento("p", "d", { rxx: "R02" })).toBe("/p/p/documentos/d?rev=R02");
    expect(enderecoDoDocumento("p", "d", { rxx: "R02", versao: 1 })).toBe("/p/p/documentos/d?rev=R02&versao=1");
    expect(enderecoDasFases("p", "d")).toBe("/p/p/documentos/d/fases");
  });

  it("trocar de aba mantém a revisão, e a primeira aba não aparece", () => {
    expect(comAba("/p/p/documentos/d", "historico")).toBe("/p/p/documentos/d?aba=historico");
    expect(comAba("/p/p/documentos/d?rev=R02", "historico")).toBe("/p/p/documentos/d?rev=R02&aba=historico");
    expect(comAba("/p/p/documentos/d?rev=R02&aba=historico", "revisoes")).toBe("/p/p/documentos/d?rev=R02");
    expect(comAba("/p/p/documentos/d?aba=historico", "revisoes")).toBe("/p/p/documentos/d");
  });

  it("suporta aba apontamentos e apontamento selecionado na URL (F04, C40)", () => {
    expect(enderecoDoDocumento("p", "d", { rxx: "R02", aba: "apontamentos" })).toBe(
      "/p/p/documentos/d?rev=R02&aba=apontamentos",
    );
    expect(enderecoDoDocumento("p", "d", { rxx: "R02", apontamentoId: "ap1" })).toBe(
      "/p/p/documentos/d?rev=R02&aba=apontamentos&apontamento=ap1",
    );
    expect(comApontamento("/p/p/documentos/d?rev=R02", "ap1")).toBe(
      "/p/p/documentos/d?rev=R02&aba=apontamentos&apontamento=ap1",
    );
    expect(comApontamento("/p/p/documentos/d?rev=R02&aba=apontamentos&apontamento=ap1", null)).toBe(
      "/p/p/documentos/d?rev=R02&aba=apontamentos",
    );
    expect(comAba("/p/p/documentos/d?rev=R02&aba=apontamentos&apontamento=ap1", "revisoes")).toBe(
      "/p/p/documentos/d?rev=R02",
    );
    expect(comAba("/p/p/documentos/d?rev=R02&aba=apontamentos&apontamento=ap1", "historico")).toBe(
      "/p/p/documentos/d?rev=R02&aba=historico",
    );
  });
});

import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lerCabecalhos } from "@/app/_servidor/requisicao";
import type { Requisicao } from "@/infra/container";
import { proxy } from "@/proxy";

const renovarSessao = vi.hoisted(() => vi.fn<(requisicao: Requisicao) => Promise<void>>());
vi.mock("@/infra/container", () => ({ renovarSessao }));
afterEach(() => renovarSessao.mockReset());

const pedir = () =>
  proxy(new NextRequest("http://localhost:3000/projetos", { headers: { cookie: "sessao=antiga; outro=1" } }));

describe("proxy", () => {
  it("entrega a sessão renovada à página e ao navegador, sem deixar um cache guardá-la", async () => {
    renovarSessao.mockImplementation(async ({ cookies }) => {
      expect(cookies.ler()).toContainEqual(expect.objectContaining({ name: "sessao", value: "antiga" }));
      cookies.gravar([{ name: "sessao", value: "nova", options: { httpOnly: true, path: "/" } }], {
        "Cache-Control": "private, no-store",
      });
    });
    const resposta = await pedir();

    expect(resposta.headers.get("x-middleware-request-cookie")).toBe("sessao=nova; outro=1");
    expect(resposta.headers.get("set-cookie")).toMatch(/^sessao=nova;.*HttpOnly/);
    expect(resposta.headers.get("cache-control")).toBe("private, no-store");
  });

  it("não barra quem está sem sessão: isso cabe a cada página e action", async () => {
    const resposta = await pedir();
    expect(resposta.headers.get("x-middleware-next")).toBe("1");
    expect(resposta.headers.get("location")).toBeNull();
    expect(resposta.headers.get("set-cookie")).toBeNull();
  });
});

describe("lerCabecalhos", () => {
  it("lê HTTPS, endereço e IP de trás da Vercel", () => {
    const cabecalhos = { "x-forwarded-proto": "https", "x-forwarded-host": "cde.exemplo", "x-forwarded-for": "203.0.113.7, 10.0.0.1" };
    expect(lerCabecalhos(new Headers({ host: "interno", ...cabecalhos }))).toEqual({
      https: true,
      origem: "https://cde.exemplo",
      ip: "203.0.113.7",
    });
  });

  it("sem eles, fica com o endereço local e nenhum IP; texto que não é IP é descartado", () => {
    const esperado = { https: false, origem: "http://localhost:3000", ip: null };
    expect(lerCabecalhos(new Headers({ host: "localhost:3000" }))).toEqual(esperado);
    expect(lerCabecalhos(new Headers({ host: "localhost:3000", "x-forwarded-for": "x" }))).toEqual(esperado);
  });
});

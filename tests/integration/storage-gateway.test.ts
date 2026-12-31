import { readdir } from "node:fs/promises";
import { createServer, request } from "node:http";
import { once } from "node:events";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { iniciarServidorDeArquivos, PortaDeArquivosEmUso } from "@/infra/local/servidor-de-arquivos";
import { abrirArmazenamentoLocal, ORIGEM, resumo, transferir } from "../apoio/envio";
import { bateriaDeStorage } from "./apoio/bateria-de-storage";

bateriaDeStorage("servidor local", abrirArmazenamentoLocal);

describe("servidor de arquivos local", () => {
  let aberto: Awaited<ReturnType<typeof abrirArmazenamentoLocal>>;
  beforeAll(async () => {
    aberto = await abrirArmazenamentoLocal();
  });
  afterAll(() => aberto.encerrar());

  const autorizar = (chave: `pendentes/${string}`, conteudo: string) =>
    aberto.storage.createUploadTicket({
      chave,
      tipoDeConteudo: "application/pdf",
      tamanho: Buffer.byteLength(conteudo),
      md5: resumo("md5", conteudo),
      validadeEmSegundos: 60,
    });

  const preparar = (url: string, origem: string) =>
    fetch(url, {
      method: "OPTIONS",
      headers: { Origin: origem, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-md5" },
    });

  it("só a origem da aplicação é liberada no navegador, para enviar e para ler", async () => {
    const autorizacao = await autorizar("pendentes/cors", "prancha");
    const liberada = await preparar(autorizacao.url, ORIGEM);
    expect(liberada.status).toBe(204);
    expect(liberada.headers.get("access-control-allow-origin")).toBe(ORIGEM);
    expect(liberada.headers.get("access-control-allow-methods")).toContain("PUT");
    expect(liberada.headers.get("access-control-allow-headers")?.toLowerCase()).toBe("content-type, content-md5");

    for (const outra of ["https://exemplo.invalid", "http://localhost:3001", "null"]) {
      const recusada = await preparar(autorizacao.url, outra);
      expect([recusada.status, recusada.headers.get("access-control-allow-origin")]).toEqual([403, null]);
    }

    await transferir(autorizacao, "prancha");
    const leitura = await aberto.storage.createDownloadUrl("pendentes/cors", 60);
    const daAplicacao = await fetch(leitura, { headers: { Origin: ORIGEM } });
    expect(daAplicacao.headers.get("access-control-allow-origin")).toBe(ORIGEM);
    const deOutra = await fetch(leitura, { headers: { Origin: "https://exemplo.invalid" } });
    expect(deOutra.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("nenhuma chave sai da pasta dos arquivos", async () => {
    for (const chave of [
      "pendentes/../../fora",
      "../fora",
      "pendentes/..",
      "pendentes/a.json",
      "pendentes\\..\\fora",
      "C:/fora",
      "/fora",
      "pendentes",
      "",
    ]) {
      const objeto = { tamanho: 1, etag: resumo("md5", "x"), tipoDeConteudo: "text/plain", nomeParaDownload: null };
      await expect(aberto.emDisco.gravar(chave, Readable.from(["x"]), objeto), chave).rejects.toThrow("Chave");
      await expect(aberto.storage.getObjectMetadata(chave), chave).rejects.toThrow("Chave");
      await expect(aberto.storage.discardObject(chave as never), chave).rejects.toThrow("Chave");
    }

    // Pela rede, sem o `fetch`, que já resolveria os pontos.
    const { url, cabecalhos } = await autorizar("pendentes/rede", "x");
    for (const caminho of ["/pendentes/../../fora", "/pendentes/%2e%2e%2f%2e%2e%2ffora", "//fora", "/%00"]) {
      const saida = request({
        host: "127.0.0.1",
        port: aberto.porta,
        method: "PUT",
        path: caminho + new URL(url).search,
        headers: { ...cabecalhos, "Content-Length": 1 },
      });
      saida.end("x");
      const [resposta] = await once(saida, "response");
      resposta.resume();
      expect(resposta.statusCode, caminho).toBe(403);
    }
    expect(await readdir(aberto.pasta)).toEqual(["arquivos"]);
  });

  it("um envio que cai no meio não deixa nada para trás", async () => {
    const conteudo = "x".repeat(200_000);
    const { url, cabecalhos } = await autorizar("pendentes/caiu", conteudo);
    const saida = request(url, { method: "PUT", headers: { ...cabecalhos, "Content-Length": conteudo.length } });
    saida.on("error", () => undefined);
    saida.write(conteudo.slice(0, 100_000));
    const pasta = join(aberto.pasta, "arquivos", "pendentes");
    await vi.waitFor(async () => expect((await readdir(pasta)).join()).toContain("caiu"), { timeout: 5_000 });
    saida.destroy();

    await vi.waitFor(async () => expect((await readdir(pasta)).join()).not.toContain("caiu"), { timeout: 5_000 });
    expect(await aberto.storage.getObjectMetadata("pendentes/caiu")).toBeNull();
    expect((await transferir({ url, cabecalhos }, conteudo)).status).toBe(200);
  });

  it("só atende nesta máquina", async () => {
    const daRede = Object.values(networkInterfaces())
      .flat()
      .find((interfaceDeRede) => interfaceDeRede?.family === "IPv4" && !interfaceDeRede.internal);
    if (!daRede) return;
    await expect(fetch(`http://${daRede.address}:${aberto.porta}/`, { signal: AbortSignal.timeout(3_000) })).rejects.toThrow();
  });

  it("na mesma porta, resiste ao módulo recarregado, e as URLs já emitidas continuam valendo", async () => {
    const livre = createServer().listen(0, "127.0.0.1");
    await once(livre, "listening");
    const { port: porta } = livre.address() as { port: number };
    await expect(iniciarServidorDeArquivos({ pastaLocal: aberto.pasta, porta })).rejects.toThrow(PortaDeArquivosEmUso);
    livre.close();
    await once(livre, "close");

    const primeiro = await iniciarServidorDeArquivos({ pastaLocal: aberto.pasta, porta });
    const { url, cabecalhos } = await autorizar("pendentes/recarga", "prancha");
    vi.resetModules();
    const recarregado = await import("@/infra/local/servidor-de-arquivos");
    expect(recarregado.iniciarServidorDeArquivos).not.toBe(iniciarServidorDeArquivos);
    expect((await recarregado.iniciarServidorDeArquivos({ pastaLocal: aberto.pasta, porta })).porta).toBe(porta);

    const naOutraPorta = url.replace(`:${aberto.porta}/`, `:${porta}/`);
    expect((await transferir({ url: naOutraPorta, cabecalhos }, "prancha")).status).toBe(200);
    await primeiro.encerrar();
  });
});

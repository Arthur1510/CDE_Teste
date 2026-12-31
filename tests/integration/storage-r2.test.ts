import { once } from "node:events";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PedidoDeCopia, PedidoDeEnvio } from "@/core/ports/storage-gateway";
import { StorageR2 } from "@/infra/cloud/storage-r2";
import { lerConfigDoR2 } from "@/infra/config";
import { resumo } from "../apoio/envio";
import { bateriaDeStorage } from "./apoio/bateria-de-storage";

const acessoReal = lerConfigDoR2({
  R2_ACCOUNT_ID: process.env.TEST_R2_ACCOUNT_ID,
  R2_BUCKET: process.env.TEST_R2_BUCKET,
  R2_ACCESS_KEY_ID: process.env.TEST_R2_ACCESS_KEY_ID,
  R2_SECRET_ACCESS_KEY: process.env.TEST_R2_SECRET_ACCESS_KEY,
});

/** Anota as chaves que podem ter recebido um objeto, para apagar só elas ao terminar. */
class StorageAnotado extends StorageR2 {
  readonly usadas = new Set<PedidoDeEnvio["chave"] | PedidoDeCopia["destino"]>();

  override createUploadTicket(pedido: PedidoDeEnvio) {
    this.usadas.add(pedido.chave);
    return super.createUploadTicket(pedido);
  }

  override promoteObject(pedido: PedidoDeCopia) {
    this.usadas.add(pedido.destino);
    return super.promoteObject(pedido);
  }
}

if (acessoReal) {
  bateriaDeStorage("Cloudflare R2 (C74)", async () => {
    const storage = new StorageAnotado(acessoReal);
    return { storage, encerrar: () => Promise.all([...storage.usadas].map((chave) => storage.discardObject(chave))) };
  });
}

/** Só o que não depende do R2 de verdade: o que é assinado e como as respostas são lidas. */
describe("adapter do R2, sem rede externa", () => {
  const ETAG = resumo("md5", "prancha");
  const COPIA: PedidoDeCopia = {
    origem: "pendentes/envio",
    destino: "projetos/projeto/envio",
    etag: ETAG,
    nomeParaDownload: "RIA-ARQ-EX-PL-F001-R00.pdf",
    tipoDeConteudo: "application/pdf",
  };

  let servidor: Server;
  let storage: StorageR2;
  let recebidas: { metodo: string; caminho: string; cabecalhos: IncomingHttpHeaders }[];
  let responder: (metodo: string) => { status: number; etag?: string; corpo?: string };

  beforeAll(async () => {
    servidor = createServer((requisicao, resposta) => {
      const metodo = requisicao.method ?? "";
      recebidas.push({ metodo, caminho: new URL(requisicao.url ?? "/", "http://r2").pathname, cabecalhos: requisicao.headers });
      const { status, etag, corpo = "" } = responder(metodo);
      resposta.writeHead(status, etag ? { ETag: `"${etag}"`, "Content-Length": metodo === "HEAD" ? 7 : corpo.length } : {});
      resposta.end(metodo === "HEAD" ? undefined : corpo);
    }).listen(0, "127.0.0.1");
    await once(servidor, "listening");
    storage = new StorageR2({
      endereco: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`,
      bucket: "cde-teste",
      idDaChave: "id-da-chave",
      chaveSecreta: "segredo-da-chave",
    });
  });
  beforeEach(() => {
    recebidas = [];
  });
  afterAll(async () => {
    servidor.closeAllConnections();
    servidor.close();
    await once(servidor, "close");
  });

  it("a URL de envio assina tamanho, tipo e MD5, sem checksum do SDK nem o segredo", async () => {
    const { url, cabecalhos } = await storage.createUploadTicket({
      chave: "pendentes/envio",
      tipoDeConteudo: "application/pdf",
      tamanho: 7,
      md5: ETAG,
      validadeEmSegundos: 900,
    });
    const { pathname, searchParams } = new URL(url);
    expect(pathname).toBe("/cde-teste/pendentes/envio");
    expect(searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-md5;content-type;host");
    expect(searchParams.get("X-Amz-Expires")).toBe("900");
    expect(url).not.toMatch(/checksum|segredo-da-chave/i);
    expect(cabecalhos).toEqual({
      "Content-Type": "application/pdf",
      "Content-MD5": Buffer.from(ETAG, "hex").toString("base64"),
    });
    expect(recebidas).toEqual([]);
  });

  it("a URL de download não traz o segredo, e só vale pelo tempo pedido", async () => {
    const url = await storage.createDownloadUrl("projetos/projeto/envio", 300);
    expect(new URL(url).searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url).not.toMatch(/segredo-da-chave/i);
    expect(recebidas).toEqual([]);
  });

  it("lê tamanho e ETag sem aspas, e a ausência como nulo", async () => {
    responder = () => ({ status: 200, etag: ETAG });
    expect(await storage.getObjectMetadata("pendentes/envio")).toEqual({ tamanho: 7, etag: ETAG });
    responder = () => ({ status: 404 });
    expect(await storage.getObjectMetadata("pendentes/envio")).toBeNull();
  });

  it("acesso negado é erro, não ausência", async () => {
    responder = () => ({ status: 403 });
    await expect(storage.getObjectMetadata("pendentes/envio")).rejects.toThrow();
    await expect(storage.promoteObject(COPIA)).rejects.toThrow();
  });

  it("a cópia exige o ETag conferido e troca o tipo e o nome de download", async () => {
    const corpo = `<CopyObjectResult><ETag>"${ETAG}"</ETag></CopyObjectResult>`;
    responder = (metodo) => (metodo === "HEAD" ? { status: 404 } : { status: 200, etag: ETAG, corpo });
    expect(await storage.promoteObject(COPIA)).toBe(true);
    expect(recebidas.map(({ metodo, caminho }) => [metodo, caminho])).toEqual([
      ["HEAD", "/cde-teste/projetos/projeto/envio"],
      ["PUT", "/cde-teste/projetos/projeto/envio"],
    ]);
    expect(recebidas[1].cabecalhos).toMatchObject({
      "x-amz-copy-source": "cde-teste/pendentes/envio",
      "x-amz-copy-source-if-match": `"${ETAG}"`,
      "x-amz-metadata-directive": "REPLACE",
      "content-type": "application/pdf",
      "content-disposition": expect.stringMatching(/^attachment;.*RIA-ARQ-EX-PL-F001-R00\.pdf/),
    });
  });

  it("não copia de novo o que já está no destino", async () => {
    responder = () => ({ status: 200, etag: ETAG });
    expect(await storage.promoteObject(COPIA)).toBe(true);
    expect(recebidas.map(({ metodo }) => metodo)).toEqual(["HEAD"]);
  });

  it.each([404, 412])("origem ausente ou trocada (%s) é falso, a não ser que outra confirmação já tenha copiado", async (status) => {
    responder = (metodo) => ({ status: metodo === "HEAD" ? 404 : status });
    expect(await storage.promoteObject(COPIA)).toBe(false);

    let copiou = false;
    responder = (metodo) => {
      if (metodo === "HEAD") return copiou ? { status: 200, etag: ETAG } : { status: 404 };
      copiou = true;
      return { status };
    };
    expect(await storage.promoteObject(COPIA)).toBe(true);
  });
});

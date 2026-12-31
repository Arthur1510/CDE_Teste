import { once } from "node:events";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { pipeline } from "node:stream/promises";
import { contentDispositionDeAnexo } from "../content-disposition";
import { ArquivosEmDisco, assinaturaVale, ConteudoDiferente, ehOrigemDaAplicacao } from "./storage-local";

const CHAVE = Symbol.for("cde.servidores-de-arquivos");

/** Um por porta, também depois da recarga do `next dev`, que reavalia este módulo no mesmo processo. */
const processo = globalThis as typeof globalThis & { [CHAVE]?: Map<number, Promise<Server>> };
const servidores = (processo[CHAVE] ??= new Map());

export class PortaDeArquivosEmUso extends Error {
  constructor(porta: number) {
    super(
      `A porta ${porta}, do servidor de arquivos local, está em uso por outro processo. ` +
        "Pare-o ou escolha outra em APP_LOCAL_PORTA_ARQUIVOS.",
    );
    this.name = "PortaDeArquivosEmUso";
  }
}

export interface ServidorDeArquivos {
  readonly porta: number;
  encerrar(): Promise<void>;
}

/** Atende as URLs de `StorageLocal`, só nesta máquina. Porta 0: uma livre qualquer. */
export async function iniciarServidorDeArquivos(dados: {
  pastaLocal: string;
  porta: number;
}): Promise<ServidorDeArquivos> {
  const { porta } = dados;
  let abertura = servidores.get(porta);
  if (!abertura) {
    abertura = escutar(porta);
    if (porta !== 0) {
      servidores.set(porta, abertura);
      abertura.catch(() => servidores.delete(porta));
    }
  }
  const servidor = await abertura;
  // Também no que já estava aberto: depois de uma recarga, quem atende é o código novo.
  servidor.removeAllListeners("request");
  servidor.on("request", criarAtendente(new ArquivosEmDisco(dados.pastaLocal)));
  return {
    porta: (servidor.address() as AddressInfo).port,
    async encerrar() {
      servidores.delete(porta);
      servidor.closeAllConnections();
      servidor.close();
      await once(servidor, "close");
    },
  };
}

async function escutar(porta: number): Promise<Server> {
  // O limite padrão, de 5 minutos por requisição, cortaria um arquivo grande enviado devagar.
  const servidor = createServer({ requestTimeout: 0 });
  servidor.listen(porta, "127.0.0.1");
  try {
    await once(servidor, "listening");
  } catch (erro) {
    throw (erro as NodeJS.ErrnoException).code === "EADDRINUSE" ? new PortaDeArquivosEmUso(porta) : erro;
  }
  // Sozinho, ele não mantém o processo de pé.
  return servidor.unref();
}

const CLIENTE_DESISTIU = new Set(["ERR_STREAM_PREMATURE_CLOSE", "ECONNRESET"]);

const criarAtendente = (arquivos: ArquivosEmDisco) => (requisicao: IncomingMessage, resposta: ServerResponse) =>
  void atender(arquivos, requisicao, resposta).catch((erro: unknown) => {
    if (CLIENTE_DESISTIU.has((erro as NodeJS.ErrnoException).code ?? "")) return;
    console.error("Falha no servidor de arquivos local:", erro);
    if (resposta.headersSent) resposta.destroy();
    else responder(resposta, 500);
  });

function responder(resposta: ServerResponse, status: number, cabecalhos: Record<string, string> = {}): void {
  // Com parte do corpo por ler, a conexão não serve para a próxima requisição.
  resposta.writeHead(status, { ...cabecalhos, Connection: "close" }).end();
}

function liberarOrigem(requisicao: IncomingMessage, resposta: ServerResponse): boolean {
  const { origin } = requisicao.headers;
  resposta.setHeader("Vary", "Origin");
  if (!origin || !ehOrigemDaAplicacao(origin)) return false;
  resposta.setHeader("Access-Control-Allow-Origin", origin);
  return true;
}

async function atender(
  arquivos: ArquivosEmDisco,
  requisicao: IncomingMessage,
  resposta: ServerResponse,
): Promise<void> {
  const liberada = liberarOrigem(requisicao, resposta);
  if (requisicao.method === "OPTIONS") {
    return responder(resposta, liberada ? 204 : 403, {
      "Access-Control-Allow-Methods": "GET, PUT",
      "Access-Control-Allow-Headers": "Content-Type, Content-MD5",
    });
  }

  const endereco = URL.parse(requisicao.url ?? "/", "http://127.0.0.1");
  if (!endereco) return responder(resposta, 400);
  const { pathname, searchParams } = endereco;
  const chave = pathname.slice(1);
  const { "content-type": tipoDeConteudo, "content-length": tamanho, "content-md5": md5 } = requisicao.headers;
  const assinada = {
    metodo: requisicao.method ?? "",
    chave,
    validaAte: searchParams.get("validaAte"),
    ...(requisicao.method !== "GET" && { tipoDeConteudo, tamanho, md5: md5?.toString() }),
  };
  if (!assinaturaVale(assinada, searchParams.get("assinatura"))) return responder(resposta, 403);
  return requisicao.method === "GET"
    ? entregar(arquivos, chave, resposta)
    : receber(arquivos, chave, requisicao, resposta);
}

/** Os cabeçalhos já conferem com a assinatura; falta o conteúdo conferir com eles. */
async function receber(
  arquivos: ArquivosEmDisco,
  chave: string,
  requisicao: IncomingMessage,
  resposta: ServerResponse,
): Promise<void> {
  const { headers } = requisicao;
  const etag = Buffer.from(String(headers["content-md5"]), "base64").toString("hex");
  const objeto = {
    tamanho: Number(headers["content-length"]),
    etag,
    tipoDeConteudo: headers["content-type"]!,
    nomeParaDownload: null,
  };
  try {
    await arquivos.gravar(chave, requisicao, objeto);
  } catch (erro) {
    if (!(erro instanceof ConteudoDiferente)) throw erro;
    return responder(resposta, 400);
  }
  resposta.writeHead(200, { ETag: `"${etag}"` }).end();
}

async function entregar(arquivos: ArquivosEmDisco, chave: string, resposta: ServerResponse): Promise<void> {
  const objeto = await arquivos.ler(chave);
  if (!objeto) return responder(resposta, 404);
  resposta.writeHead(200, {
    "Content-Type": objeto.tipoDeConteudo,
    "Content-Length": objeto.tamanho,
    "X-Content-Type-Options": "nosniff",
    ETag: `"${objeto.etag}"`,
    ...(objeto.nomeParaDownload && { "Content-Disposition": contentDispositionDeAnexo(objeto.nomeParaDownload) }),
  });
  await pipeline(arquivos.abrir(chave), resposta);
}

import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type {
  AutorizacaoDeEnvio,
  IStorageGateway,
  ObjetoGuardado,
  PedidoDeCopia,
  PedidoDeEnvio,
} from "@/core/ports/storage-gateway";
import { trocar } from "./contas-em-arquivo";

export interface ObjetoLocal extends ObjetoGuardado {
  readonly tipoDeConteudo: string;
  /** Nulo nos pendentes, que ninguém baixa. */
  readonly nomeParaDownload: string | null;
}

export class ConteudoDiferente extends Error {}

/** Sem ponto, barra invertida nem dois-pontos: nenhuma chave sai da pasta nem coincide com um arquivo auxiliar. */
const CHAVE_VALIDA = /^[\w-]+(\/[\w-]+)+$/;

const seExistir = (erro: NodeJS.ErrnoException) => {
  if (erro.code === "ENOENT") return null;
  throw erro;
};

/** Cada objeto são dois arquivos: o conteúdo e, ao lado, os seus dados. Só com os dois ele existe. */
export class ArquivosEmDisco {
  private readonly pasta: string;

  constructor(pastaLocal: string) {
    this.pasta = join(resolve(pastaLocal), "arquivos");
  }

  async ler(chave: string): Promise<ObjetoLocal | null> {
    const dados = await readFile(`${this.caminho(chave)}.json`, "utf8").catch(seExistir);
    return dados && JSON.parse(dados);
  }

  abrir(chave: string): Readable {
    return createReadStream(this.caminho(chave));
  }

  /** Em blocos, porque um arquivo pode ter 500 MB. Só troca o anterior depois de conferir o conteúdo inteiro. */
  async gravar(chave: string, conteudo: Readable, objeto: ObjetoLocal): Promise<void> {
    const caminho = this.caminho(chave);
    const parcial = `${caminho}.${randomUUID()}.parcial`;
    await mkdir(dirname(caminho), { recursive: true });
    try {
      const md5 = createHash("md5");
      let tamanho = 0;
      const conferir = new Transform({
        transform(bloco: Buffer, _, pronto) {
          tamanho += bloco.length;
          md5.update(bloco);
          pronto(null, bloco);
        },
      });
      await pipeline(conteudo, conferir, createWriteStream(parcial, { flags: "wx" }));
      if (tamanho !== objeto.tamanho || md5.digest("hex") !== objeto.etag) throw new ConteudoDiferente();
      await rm(`${caminho}.json`, { force: true });
      await trocar(parcial, caminho);
      await writeFile(parcial, JSON.stringify(objeto));
      await trocar(parcial, `${caminho}.json`);
    } finally {
      await rm(parcial, { force: true });
    }
  }

  async apagar(chave: string): Promise<void> {
    const caminho = this.caminho(chave);
    await rm(`${caminho}.json`, { force: true });
    await rm(caminho, { force: true });
  }

  private caminho(chave: string): string {
    if (!CHAVE_VALIDA.test(chave)) throw new Error("Chave de arquivo inválida.");
    return join(this.pasta, ...chave.split("/"));
  }
}

const CHAVE = Symbol.for("cde.arquivos-locais");

/** Do processo, e não do módulo, por causa da recarga do `next dev`. As URLs não precisam durar mais que ele. */
const processo = globalThis as typeof globalThis & {
  [CHAVE]?: { segredo: Buffer; origens: Set<string>; copias: Map<string, Promise<boolean>> };
};
const { segredo, origens, copias } = (processo[CHAVE] ??= {
  segredo: randomBytes(32),
  origens: new Set(),
  copias: new Map(),
});

/** Os endereços em que a aplicação foi aberta: só páginas deles recebem respostas do servidor de arquivos. */
export const ehOrigemDaAplicacao = (origem: string): boolean => origens.has(origem);

/** Tudo o que a requisição não pode mudar. O que falta nela fica indefinido, e a assinatura não confere. */
export interface RequisicaoAssinada {
  readonly metodo: string;
  readonly chave: string;
  readonly validaAte: string | null;
  readonly tipoDeConteudo?: string;
  readonly tamanho?: string;
  /** Em base64, como em `Content-MD5`. */
  readonly md5?: string;
}

const calcular = ({ metodo, chave, validaAte, tipoDeConteudo, tamanho, md5 }: RequisicaoAssinada): Buffer =>
  createHmac("sha256", segredo)
    .update(JSON.stringify([metodo, chave, validaAte, tipoDeConteudo ?? null, tamanho ?? null, md5 ?? null]))
    .digest();

export function assinaturaVale(requisicao: RequisicaoAssinada, assinatura: string | null): boolean {
  const recebida = Buffer.from(assinatura ?? "", "base64url");
  const esperada = calcular(requisicao);
  const confere = recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
  return confere && Date.now() < Number(requisicao.validaAte);
}

/** O armazenamento do modo local (ADR-003): os arquivos ficam em disco, e quem atende as URLs é `servidor-de-arquivos`. */
export class StorageLocal implements IStorageGateway {
  private readonly arquivos: ArquivosEmDisco;

  constructor(private readonly dados: { pastaLocal: string; porta: number; origem: string }) {
    this.arquivos = new ArquivosEmDisco(dados.pastaLocal);
  }

  async createUploadTicket(pedido: PedidoDeEnvio): Promise<AutorizacaoDeEnvio> {
    const { chave, tipoDeConteudo, tamanho, validadeEmSegundos } = pedido;
    const md5 = Buffer.from(pedido.md5, "hex").toString("base64");
    const assinado = { metodo: "PUT", chave, tipoDeConteudo, tamanho: String(tamanho), md5 };
    return {
      url: this.assinar(assinado, validadeEmSegundos),
      cabecalhos: { "Content-Type": tipoDeConteudo, "Content-MD5": md5 },
    };
  }

  async getObjectMetadata(chave: string): Promise<ObjetoGuardado | null> {
    const objeto = await this.arquivos.ler(chave);
    return objeto && { tamanho: objeto.tamanho, etag: objeto.etag };
  }

  /** Uma cópia por vez em cada destino: a segunda desmontaria por instantes um arquivo que a primeira já entregou. */
  async promoteObject(pedido: PedidoDeCopia): Promise<boolean> {
    const anterior = copias.get(pedido.destino);
    const atual = anterior ? anterior.then(() => this.copiar(pedido)) : this.copiar(pedido);
    const terminada = atual.catch(() => false);
    copias.set(pedido.destino, terminada);
    try {
      return await atual;
    } finally {
      if (copias.get(pedido.destino) === terminada) copias.delete(pedido.destino);
    }
  }

  private async copiar({ origem, destino, etag, nomeParaDownload, tipoDeConteudo }: PedidoDeCopia): Promise<boolean> {
    if ((await this.arquivos.ler(destino))?.etag === etag) return true;
    const { arquivos } = this;
    const objeto = await arquivos.ler(origem);
    if (objeto?.etag !== etag) return false;
    try {
      const dados = { tamanho: objeto.tamanho, etag, tipoDeConteudo, nomeParaDownload };
      await arquivos.gravar(destino, arquivos.abrir(origem), dados);
      return true;
    } catch (erro) {
      // A origem mudou ou saiu durante a cópia.
      if (!(erro instanceof ConteudoDiferente)) seExistir(erro as NodeJS.ErrnoException);
      return false;
    }
  }

  async createDownloadUrl(chave: string, validadeEmSegundos: number): Promise<string> {
    return this.assinar({ metodo: "GET", chave }, validadeEmSegundos);
  }

  discardObject(chave: string): Promise<void> {
    return this.arquivos.apagar(chave);
  }

  private assinar(requisicao: Omit<RequisicaoAssinada, "validaAte">, validadeEmSegundos: number): string {
    origens.add(this.dados.origem);
    const validaAte = String(Date.now() + validadeEmSegundos * 1000);
    const url = new URL(`http://127.0.0.1:${this.dados.porta}/${requisicao.chave}`);
    url.searchParams.set("validaAte", validaAte);
    url.searchParams.set("assinatura", calcular({ ...requisicao, validaAte }).toString("base64url"));
    return url.href;
  }
}

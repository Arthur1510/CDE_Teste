import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll } from "vitest";
import type { LimitesDeArquivos, LinhaAEnviar } from "@/core/domain/envio";
import type { IStorageGateway } from "@/core/ports/storage-gateway";
import { confirmarEnvio } from "@/core/use-cases/confirmar-envio";
import { iniciarEnvio, type EnvioIniciado } from "@/core/use-cases/iniciar-envio";
import { iniciarServidorDeArquivos, type ServidorDeArquivos } from "@/infra/local/servidor-de-arquivos";
import { ArquivosEmDisco, StorageLocal } from "@/infra/local/storage-local";
import type { Pessoa } from "./cenario";

export const ORIGEM = "http://localhost:3000";
const MB = 1024 * 1024;
export const LIMITES: LimitesDeArquivos = { tamanhoMaximo: 500 * MB, espacoTotal: 1000 * MB };

export const resumo = (algoritmo: "sha256" | "md5", conteudo: string | Buffer) =>
  createHash(algoritmo).update(conteudo).digest("hex");

/** O que o navegador informa sobre um arquivo com este conteúdo. */
export const arquivoCom = (
  nome: string,
  conteudo: string | Buffer = `Conteúdo de ${nome}`,
  mudancas: Partial<LinhaAEnviar> = {},
): LinhaAEnviar => ({
  nome,
  tamanho: Buffer.byteLength(conteudo),
  sha256: resumo("sha256", conteudo),
  md5: resumo("md5", conteudo),
  ...mudancas,
});

/** O PUT que o navegador faz. */
export const transferir = (
  { url, cabecalhos }: Pick<EnvioIniciado, "url" | "cabecalhos">,
  conteudo: string | Buffer,
): Promise<Response> => fetch(url, { method: "PUT", headers: cabecalhos, body: new Uint8Array(Buffer.from(conteudo)) });

/** Um servidor de arquivos de verdade, em pasta temporária e porta livre. */
export async function abrirArmazenamentoLocal() {
  const pasta = await mkdtemp(join(tmpdir(), "cde-arquivos-"));
  const servidor: ServidorDeArquivos = await iniciarServidorDeArquivos({ pastaLocal: pasta, porta: 0 });
  return {
    pasta,
    porta: servidor.porta,
    emDisco: new ArquivosEmDisco(pasta),
    storage: new StorageLocal({ pastaLocal: pasta, porta: servidor.porta, origem: ORIGEM }) as IStorageGateway,
    async encerrar() {
      await servidor.encerrar();
      await rm(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

type Aberto = Awaited<ReturnType<typeof abrirArmazenamentoLocal>>;

interface DadosDoEnvio {
  readonly projetoId: string;
  readonly nome: string;
  readonly conteudo?: string;
  readonly pastaId?: string | null;
  readonly titulo?: string;
  readonly oQueMudou?: string;
  readonly correcoes?: LinhaAEnviar["correcoes"];
  readonly agora?: Date;
}

export function usarArmazenamento() {
  let aberto: Aberto;
  beforeAll(async () => {
    aberto = await abrirArmazenamentoLocal();
  });
  afterAll(() => aberto.encerrar());

  const contextoDe = (
    pessoa: Pessoa,
    { agora, limites = LIMITES, armazenamento = aberto.storage }: {
      agora?: Date;
      limites?: LimitesDeArquivos;
      armazenamento?: IStorageGateway;
    } = {},
  ) => ({ ...pessoa.em(agora), armazenamento, limitesDeArquivos: limites });

  /** Sem confirmar: o arquivo já está em `pendentes/`. */
  async function transferido(pessoa: Pessoa, dados: DadosDoEnvio): Promise<EnvioIniciado> {
    const { projetoId, nome, conteudo = randomUUID(), pastaId, titulo, oQueMudou, correcoes, agora } = dados;
    const arquivo = arquivoCom(nome, conteudo, { titulo, oQueMudou, correcoes });
    const iniciado = await iniciarEnvio(contextoDe(pessoa, { agora }), { projetoId, arquivo, pastaId });
    const resposta = await transferir(iniciado, conteudo);
    if (!resposta.ok) throw new Error(`O servidor de arquivos recusou o envio (${resposta.status}).`);
    return iniciado;
  }

  const confirmar = (pessoa: Pessoa, { envioId }: Pick<EnvioIniciado, "envioId">, agora?: Date) =>
    confirmarEnvio(contextoDe(pessoa, { agora }), { envioId });

  const enviar = async (pessoa: Pessoa, dados: DadosDoEnvio) =>
    confirmar(pessoa, await transferido(pessoa, dados), dados.agora);

  return { aberto: () => aberto, contextoDe, transferido, confirmar, enviar };
}

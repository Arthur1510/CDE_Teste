import { createMD5, createSHA256 } from "hash-wasm";

export interface HashesDoArquivo {
  /** Em hexadecimal minúsculo. */
  readonly sha256: string;
  readonly md5: string;
}

/** Nulo se o arquivo não pôde ser lido, como o que foi movido ou alterado depois de escolhido. */
export type RespostaDoWorker = HashesDoArquivo | null;

const TAMANHO_DO_BLOCO = 4 * 1024 * 1024;

/** Em blocos: um arquivo de 500 MB não precisa caber na memória. */
async function calcular(arquivo: Blob): Promise<HashesDoArquivo> {
  const [sha256, md5] = await Promise.all([createSHA256(), createMD5()]);
  for (let inicio = 0; inicio < arquivo.size; inicio += TAMANHO_DO_BLOCO) {
    const bloco = new Uint8Array(await arquivo.slice(inicio, inicio + TAMANHO_DO_BLOCO).arrayBuffer());
    sha256.update(bloco);
    md5.update(bloco);
  }
  return { sha256: sha256.digest(), md5: md5.digest() };
}

self.onmessage = async ({ data }: MessageEvent<Blob>) => {
  const resposta: RespostaDoWorker = await calcular(data).catch(() => null);
  self.postMessage(resposta);
};

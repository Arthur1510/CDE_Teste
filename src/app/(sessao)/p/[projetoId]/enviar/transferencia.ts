import type { AutorizacaoDeEnvio } from "@/core/ports/storage-gateway";
import type { HashesDoArquivo, RespostaDoWorker } from "./worker-de-hash";

/** A mensagem é para a pessoa. */
export class FalhaNoEnvio extends Error {}

/** Um Worker por arquivo: encerrá-lo é o único modo de parar uma conta no meio, e um RVT não atrasa os PDFs. */
export function calcularHashes(arquivo: File, sinal: AbortSignal): Promise<HashesDoArquivo> {
  const worker = new Worker(new URL("./worker-de-hash.ts", import.meta.url), { type: "module" });
  const { promise, resolve, reject } = Promise.withResolvers<HashesDoArquivo>();
  worker.onmessage = ({ data }: MessageEvent<RespostaDoWorker>) =>
    data
      ? resolve(data)
      : reject(new FalhaNoEnvio("Não foi possível ler o arquivo. Se ele foi alterado ou movido, remova-o e escolha-o de novo."));
  worker.onerror = () =>
    reject(new FalhaNoEnvio("Não foi possível preparar o arquivo neste navegador. Recarregue a página e tente de novo."));
  sinal.addEventListener("abort", () => reject(sinal.reason), { once: true });
  worker.postMessage(arquivo);
  return promise.finally(() => worker.terminate());
}

/** Direto ao armazenamento (ADR-001). `XMLHttpRequest` porque o `fetch` não informa o progresso do que é enviado. */
export function transferir(
  { url, cabecalhos }: AutorizacaoDeEnvio,
  arquivo: File,
  { sinal, aoProgredir }: { sinal: AbortSignal; aoProgredir: (percentual: number) => void },
): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const requisicao = new XMLHttpRequest();
  requisicao.open("PUT", url);
  for (const [nome, valor] of Object.entries(cabecalhos)) requisicao.setRequestHeader(nome, valor);
  requisicao.upload.onprogress = ({ loaded, total }) => aoProgredir(Math.floor((loaded / total) * 100));
  requisicao.onload = () =>
    requisicao.status >= 200 && requisicao.status < 300
      ? resolve()
      : reject(new FalhaNoEnvio("O armazenamento recusou o arquivo. Tente de novo."));
  requisicao.onerror = () => reject(new FalhaNoEnvio("O envio foi interrompido. Confira a sua conexão e tente de novo."));
  sinal.addEventListener(
    "abort",
    () => {
      requisicao.abort();
      reject(sinal.reason);
    },
    { once: true },
  );
  requisicao.send(arquivo);
  return promise;
}

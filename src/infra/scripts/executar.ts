import { ErroDeDominio } from "@/core/domain/erros";
import { ConfiguracaoInvalida } from "../config";
import { encerrarContainer } from "../container";
import { PastaLocalEmUso } from "../local/trava-da-pasta";
import type { Requisicao } from "../requisicao";

/** Falha prevista termina com a mensagem, sem a pilha de chamadas. */
export async function executarScript(script: () => Promise<void>): Promise<void> {
  try {
    await script();
    await encerrarContainer();
  } catch (erro) {
    const prevista = [ErroDeDominio, ConfiguracaoInvalida, PastaLocalEmUso].some((tipo) => erro instanceof tipo);
    console.error(prevista ? (erro as Error).message : erro);
    process.exit(1);
  }
}

/** Um script não atende ninguém: cada um que ele cria "entra" em um navegador próprio, sem cookies. */
export function requisicaoDeScript(): Requisicao {
  const cookies = new Map<string, string>();
  return {
    cookies: {
      ler: () => [...cookies].map(([name, value]) => ({ name, value })),
      gravar: (novos) => novos.forEach(({ name, value }) => cookies.set(name, value)),
    },
    https: false,
    origem: "http://localhost:3000",
    ip: null,
  };
}

import type { CookieGravado } from "@/infra/container";
import { abrirNavegador, type Navegador } from "./navegador";

let atual = abrirNavegador();
const depois: Promise<unknown>[] = [];

/** No lugar de `next/headers` e `next/server`: `vi.mock(..., async () => (await import("./apoio/next-de-teste")).nextHeaders)`. */
export const nextHeaders = {
  headers: async () => new Headers({ host: "localhost:3000" }),
  cookies: async () => ({
    get: (nome: string) => atual.requisicao.cookies.ler().find(({ name }) => name === nome),
    getAll: () => atual.requisicao.cookies.ler(),
    set: (name: string, value: string, options: CookieGravado["options"]) =>
      atual.requisicao.cookies.gravar([{ name, value, options }]),
  }),
};

export const nextServer = { after: (tarefa: () => Promise<unknown>) => void depois.push(tarefa()) };

/** As requisições seguintes partem deste navegador. */
export function usarNavegador(navegador: Navegador = abrirNavegador()): Navegador {
  atual = navegador;
  return navegador;
}

/** Espera o que as actions deixaram para depois da resposta. */
export const terminarOQueFicouParaDepois = async () => void (await Promise.all(depois.splice(0)));

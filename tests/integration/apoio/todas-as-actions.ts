import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { ResultadoDaAction } from "@/core/domain/erros";

export type Action = (entrada: unknown) => Promise<ResultadoDaAction<unknown>>;

const RAIZ = resolve("src");
const DIRETIVA = /^\s*["']use server["'];?\s*$/m;
const DIRETIVA_NO_TOPO = /^(\s|\/\/.*\n|\/\*[\s\S]*?\*\/)*["']use server["']/;

const arquivosComActions = () =>
  readdirSync(RAIZ, { recursive: true, encoding: "utf8" })
    .filter((caminho) => /(?<!\.test)\.tsx?$/.test(caminho))
    .map((caminho) => ({ caminho: caminho.replaceAll("\\", "/"), texto: readFileSync(join(RAIZ, caminho), "utf8") }))
    .filter(({ texto }) => DIRETIVA.test(texto));

/**
 * Tudo o que o navegador consegue chamar: as exportações dos arquivos com `"use server"`, pela chave
 * `arquivo#nome`. A diretiva dentro de uma função escaparia desta lista; por isso é recusada.
 */
export async function carregarTodasAsActions(): Promise<Map<string, Action>> {
  const actions = new Map<string, Action>();
  for (const { caminho, texto } of arquivosComActions()) {
    if (!DIRETIVA_NO_TOPO.test(texto)) throw new Error(`"use server" só no topo do arquivo: src/${caminho}`);
    const modulo: Record<string, unknown> = await import(/* @vite-ignore */ pathToFileURL(join(RAIZ, caminho)).href);
    for (const [nome, valor] of Object.entries(modulo)) actions.set(`${caminho}#${nome}`, valor as Action);
  }
  return actions;
}

import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

interface Referencia {
  readonly exportedName: string;
}

/** Chama a action como faria quem escreve a requisição à mão, sem passar pela tela. */
export async function chamarAction(page: Page, nome: string, dados: unknown, endereco = "/projetos"): Promise<string> {
  const { node } = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")) as {
    node: Record<string, Referencia>;
  };
  const id = Object.keys(node).find((chave) => node[chave].exportedName === nome);
  if (!id) throw new Error(`A action ${nome} não existe na build.`);
  const resposta = await page.request.post(endereco, {
    headers: { "Next-Action": id, "Content-Type": "text/plain;charset=UTF-8" },
    data: JSON.stringify([dados]),
  });
  return resposta.text();
}

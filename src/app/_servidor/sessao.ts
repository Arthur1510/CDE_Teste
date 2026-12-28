import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { ErroDeDominio, naoAutenticado } from "@/core/domain/erros";
import type { IdentidadeAutenticada } from "@/core/ports/auth-provider";
import type { Contexto } from "@/core/use-cases/contexto";
import { criarContainer, type Container } from "@/infra/container";
import { lerRequisicao } from "./requisicao";

/** Um por requisição. */
export const obterContainer = cache(async (): Promise<Container> => criarContainer(await lerRequisicao()));

export const quemEntrou = cache(
  async (): Promise<IdentidadeAutenticada | null> => (await obterContainer()).auth.getCurrentUser(),
);

/** O `Contexto` dos casos de uso, mais o que uma action autenticada pode precisar. */
export type Sessao = Contexto & Container;

export async function exigirSessao(): Promise<Sessao> {
  const container = await obterContainer();
  const atual = await quemEntrou();
  if (!atual) throw naoAutenticado();
  return { ...container, identidade: atual.identidade, agora: new Date() };
}

/**
 * Os dados de uma página autenticada. `caminho` é o dela, para onde a pessoa volta depois de entrar.
 * O que está fora do alcance responde 404, como o que não existe.
 */
export async function carregarPagina<T>(caminho: string, consultar: (sessao: Sessao) => Promise<T>): Promise<T> {
  try {
    return await consultar(await exigirSessao());
  } catch (erro) {
    if (!(erro instanceof ErroDeDominio)) throw erro;
    if (erro.codigo === "NAO_AUTENTICADO") redirect(`/entrar?voltar=${encodeURIComponent(caminho)}`);
    if (erro.codigo === "NAO_ENCONTRADO") notFound();
    throw erro;
  }
}

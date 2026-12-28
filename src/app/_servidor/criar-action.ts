import type { z } from "zod";
import { ErroDeDominio, invalido, type ResultadoDaAction } from "@/core/domain/erros";
import type { ContextoDeConta } from "@/core/use-cases/entrar-na-conta";
import { exigirSessao, obterContainer, type Sessao } from "./sessao";

function ler<S extends z.ZodType>(schema: S, entrada: unknown): z.output<S> {
  const resultado = schema.safeParse(entrada);
  if (resultado.success) return resultado.data;
  throw invalido("Confira os dados informados.", resultado.error.issues[0].path[0]?.toString());
}

/** Falha imprevista sobe: o Next.js a registra e esconde da resposta, e o formulário avisa a pessoa. */
async function responder<T>(executar: () => Promise<T>): Promise<ResultadoDaAction<T>> {
  try {
    return { ok: true, dados: await executar() };
  } catch (erro) {
    if (erro instanceof ErroDeDominio) return { ok: false, erro: erro.dados };
    throw erro;
  }
}

/** Toda action nasce daqui. A sessão é conferida antes dos dados, para que nada seja dito a quem não entrou. */
export const actionAutenticada =
  <S extends z.ZodType, T>(schema: S, executar: (dados: z.output<S>, sessao: Sessao) => Promise<T>) =>
  async (entrada: z.input<S>): Promise<ResultadoDaAction<T>> =>
    responder(async () => {
      const sessao = await exigirSessao();
      return executar(ler(schema, entrada), sessao);
    });

/** Só para as telas de conta: cada uso precisa constar da lista de tests/integration/actions.test.ts. */
export const actionPublica =
  <S extends z.ZodType, T>(schema: S, executar: (dados: z.output<S>, contexto: ContextoDeConta) => Promise<T>) =>
  async (entrada: z.input<S>): Promise<ResultadoDaAction<T>> =>
    responder(async () => {
      const dados = ler(schema, entrada);
      return executar(dados, { ...(await obterContainer()), agora: new Date() });
    });

import { ErroDeDominio } from "@/core/domain/erros";
import type { AcessoAoProjeto } from "@/core/domain/policies";
import { conferirTamanhoDoLote } from "@/core/domain/submissao";
import { acessarDocumentos } from "./acessar-documentos";
import type { Contexto } from "./contexto";

export interface ResultadoDoItem {
  readonly id: string;
  /** Por que não passou. Nulo se passou. */
  readonly motivo: string | null;
}

/** Recebe a falha imprevista de um item. A resposta não a conta, e sem isto ela não deixaria rastro. */
export type RelatarFalha = (falha: unknown) => void;

const FALHA_IMPREVISTA = "Não foi possível concluir. Tente de novo.";

/**
 * Cada item na sua transação, um depois do outro, com as mesmas conferências da decisão sozinha. A permissão é
 * conferida antes, uma vez: a recusa é a mesma para qualquer lista, exista ou não o que ela pede.
 */
export async function decidirEmLote<Item>(
  contexto: Contexto,
  lote: {
    readonly projetoId: string;
    readonly exigir: (acesso: AcessoAoProjeto) => void;
    /** O que vale para todos os itens. */
    readonly conferir?: () => void;
    readonly itens: readonly Item[];
    readonly idDe: (item: Item) => string;
    readonly decidir: (item: Item) => Promise<void>;
    readonly relatar: RelatarFalha;
  },
): Promise<ResultadoDoItem[]> {
  await contexto.unitOfWork.run(async (repositorios) =>
    lote.exigir((await acessarDocumentos(repositorios, contexto, lote.projetoId)).acesso),
  );
  conferirTamanhoDoLote(lote.itens);
  lote.conferir?.();

  const resultados: ResultadoDoItem[] = [];
  for (const [id, item] of new Map(lote.itens.map((item) => [lote.idDe(item), item]))) {
    resultados.push({ id, motivo: await motivoDaRecusa(() => lote.decidir(item), lote.relatar) });
  }
  return resultados;
}

async function motivoDaRecusa(decidir: () => Promise<void>, relatar: RelatarFalha): Promise<string | null> {
  try {
    await decidir();
    return null;
  } catch (falha) {
    if (falha instanceof ErroDeDominio) return falha.message;
    relatar(falha);
    return FALHA_IMPREVISTA;
  }
}

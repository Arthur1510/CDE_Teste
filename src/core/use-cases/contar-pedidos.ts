import { podeDecidir, type AcessoAoProjeto } from "@/core/domain/policies";
import type { Repositorios } from "@/core/ports/unit-of-work";

/** O mesmo total da fila sem filtro. Nulo para quem não decide: nem o número pode chegar a essa pessoa. */
export const contarPedidosADecidir = async (
  { documentos }: Repositorios,
  acesso: AcessoAoProjeto,
): Promise<number | null> =>
  podeDecidir(acesso) ? documentos.semEscopo.pedidosPendentes(acesso.projetoId) : null;

import type { Membro } from "@/core/domain/membro";
import { podeDecidir, type AcessoAoProjeto } from "@/core/domain/policies";
import type { Repositorios } from "@/core/ports/unit-of-work";

/** O mesmo total da fila sem filtro. Nulo para quem não decide: nem o número pode chegar a essa pessoa. */
export const contarPedidosADecidir = async (
  { documentos }: Repositorios,
  acesso: AcessoAoProjeto,
): Promise<number | null> =>
  podeDecidir(acesso) ? documentos.semEscopo.pedidosPendentes(acesso.projetoId) : null;

export type PendenciaDoProjeto =
  | { readonly tipo: "PEDIDOS_PARA_DECIDIR"; readonly quantidade: number }
  | { readonly tipo: "DEVOLVIDAS_PARA_CORRIGIR"; readonly quantidade: number };

const membroAtivo = (membro: Membro | null): membro is Membro => membro !== null && membro.encerradoEm === null;

/**
 * Por `projetoId`, o que espera pela pessoa em cada projeto: pedidos pendentes para a coordenação e revisões
 * devolvidas da própria equipe para o projetista. Os demais papéis (e o administrador não membro) nunca recebem
 * contagem.
 */
export async function contarPendenciasDosProjetos(
  { documentos }: Repositorios,
  vinculos: readonly { readonly projetoId: string; readonly membro: Membro | null }[],
): Promise<ReadonlyMap<string, PendenciaDoProjeto>> {
  const coordenados = vinculos
    .filter(({ membro }) => membroAtivo(membro) && membro.papel === "COORDENADOR")
    .map(({ projetoId }) => projetoId);
  const equipesProjetistas = vinculos.flatMap(({ projetoId, membro }) =>
    membroAtivo(membro) && membro.papel === "PROJETISTA" ? [{ projetoId, equipeId: membro.equipeId }] : [],
  );
  const [pedidosPorProjeto, devolvidasPorProjeto] = await Promise.all([
    documentos.semEscopo.pedidosPendentesPorProjeto(coordenados),
    documentos.semEscopo.devolvidasPorEquipe(equipesProjetistas),
  ]);

  const pendencias = new Map<string, PendenciaDoProjeto>();
  for (const { projetoId, membro } of vinculos) {
    if (!membroAtivo(membro)) continue;
    if (membro.papel === "COORDENADOR") {
      const quantidade = pedidosPorProjeto.get(projetoId) ?? 0;
      if (quantidade > 0) pendencias.set(projetoId, { tipo: "PEDIDOS_PARA_DECIDIR", quantidade });
    } else if (membro.papel === "PROJETISTA") {
      const quantidade = devolvidasPorProjeto.get(projetoId) ?? 0;
      if (quantidade > 0) pendencias.set(projetoId, { tipo: "DEVOLVIDAS_PARA_CORRIGIR", quantidade });
    }
  }
  return pendencias;
}

import { descreverPapel, type DescricaoDoPapel } from "@/core/domain/membro";
import { podeCriarProjeto } from "@/core/domain/policies";
import type { Projeto } from "@/core/domain/projeto";
import { contarApontamentosPendentesPorProjeto } from "./contar-apontamentos";
import { contarPendenciasDosProjetos, type PendenciaDoProjeto } from "./contar-pedidos";
import { exigirUsuario, type Contexto } from "./contexto";

export type { PendenciaDoProjeto } from "./contar-pedidos";

export interface MeuProjeto {
  readonly projeto: Projeto;
  /** Nulo onde o administrador geral não é membro. */
  readonly papel: DescricaoDoPapel | null;
  readonly equipe: string | null;
  /** O que espera pela pessoa neste projeto. Nulo quando nada espera ou quando o papel não tem fila nem devoluções. */
  readonly pendencia: PendenciaDoProjeto | null;
  /** Apontamentos pendentes da pessoa neste projeto (`ABERTO`/`EM_ANDAMENTO` sob sua responsabilidade + `RESOLVIDO` criados por ela). Nulo para quem não vê apontamentos. */
  readonly apontamentosPendentes: number | null;
}

export const listarMeusProjetos = (
  contexto: Contexto,
): Promise<{ projetos: MeuProjeto[]; podeCriarProjeto: boolean }> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const usuario = await exigirUsuario(repositorios, contexto);
    const lista = await repositorios.projetos.listar(usuario.id, usuario.adminGeral ? "TODOS" : "VINCULADOS");
    const vinculos = lista.map(({ projeto, membro }) => ({ projetoId: projeto.id, membro }));
    const [pendencias, apontamentosPorProjeto] = await Promise.all([
      contarPendenciasDosProjetos(repositorios, vinculos),
      contarApontamentosPendentesPorProjeto(repositorios, usuario.id, vinculos),
    ]);
    return {
      podeCriarProjeto: podeCriarProjeto(usuario),
      projetos: lista.map(({ projeto, membro, equipe }) => ({
        projeto,
        papel: membro && descreverPapel(membro.papel),
        equipe: equipe?.nome ?? null,
        pendencia: pendencias.get(projeto.id) ?? null,
        apontamentosPendentes: apontamentosPorProjeto.get(projeto.id) ?? null,
      })),
    };
  });

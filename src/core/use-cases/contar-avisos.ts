import { vinculoAtivo, type AcessoAoProjeto } from "@/core/domain/policies";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { acessarAvisos } from "./acessar-documentos";
import type { Contexto } from "./contexto";

/**
 * O contador do sino: os não lidos que a pessoa ainda vê, em grupos. Nulo para quem não é membro, que não tem sino.
 * Roda em toda página do projeto, e por isso só monta o escopo se houver algo não lido.
 */
export async function contarAvisos(
  repositorios: Repositorios,
  contexto: Contexto,
  acesso: AcessoAoProjeto,
): Promise<number | null> {
  const membro = vinculoAtivo(acesso);
  if (!membro) return null;
  if (!(await repositorios.avisos.temNaoLidos(membro.id))) return 0;
  const { escopoDosAvisos } = await acessarAvisos(repositorios, contexto, acesso.projetoId);
  return repositorios.avisos.contarNaoLidos(escopoDosAvisos);
}

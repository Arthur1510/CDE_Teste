import { naoEncontrado } from "@/core/domain/erros";
import { acessarAvisos } from "./acessar-documentos";
import type { Contexto } from "./contexto";

/**
 * Ao abrir um aviso ou um item dele: todos os do grupo que a página mostrava. `ultimoId`: o que `listarAvisos` devolveu.
 * O grupo de outra pessoa ou que ela deixou de ver e o `ultimoId` de outra pessoa são iguais ao que não existe. O
 * `ultimoId` dela vale mesmo que ela já não o veja.
 */
export const marcarAvisoLido = (
  contexto: Contexto,
  { projetoId, grupo, ultimoId }: { readonly projetoId: string; readonly grupo: string; readonly ultimoId: string },
): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { escopoDosAvisos } = await acessarAvisos(repositorios, contexto, projetoId);
    const marcado = await repositorios.avisos.marcarGrupoLido(escopoDosAvisos, { grupo, ultimoId }, contexto.agora);
    if (!marcado) throw naoEncontrado();
  });

/** `ultimoId`: o que `listarAvisos` devolveu. O que chegou depois de a página carregar continua não lido. */
export const marcarTodosOsAvisosLidos = (
  contexto: Contexto,
  { projetoId, ultimoId }: { readonly projetoId: string; readonly ultimoId: string },
): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { escopoDosAvisos } = await acessarAvisos(repositorios, contexto, projetoId);
    if (!(await repositorios.avisos.marcarTodosLidos(escopoDosAvisos, ultimoId, contexto.agora))) throw naoEncontrado();
  });

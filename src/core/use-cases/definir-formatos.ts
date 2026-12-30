import { formatosDefinidos } from "@/core/domain/eventos";
import { definirFormatosAceitos, type Projeto } from "@/core/domain/projeto";
import { configurarProjeto, type Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

/** Vale para os próximos envios. Sem mudança, devolve o projeto como está. */
export const definirFormatos = (
  contexto: Contexto,
  dados: { projetoId: string; formatos: readonly string[]; origem: readonly string[] },
): Promise<Projeto> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projeto, usuario } = await configurarProjeto(repositorios, contexto, dados.projetoId);
    const alterado = definirFormatosAceitos(projeto, dados.formatos, dados.origem);
    if (!alterado) return projeto;

    await repositorios.projetos.salvar(alterado);
    await registrarEventos(
      repositorios,
      formatosDefinidos(projeto.id, projeto.formatosAceitos, alterado.formatosAceitos, {
        usuarioId: usuario.id,
        agora: contexto.agora,
      }),
    );
    return alterado;
  });

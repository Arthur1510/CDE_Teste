import { naoEncontrado } from "@/core/domain/erros";
import { membroAlterado, membroRemovido } from "@/core/domain/eventos";
import { alterarFuncao, encerrarMembro, lerFuncao, type Membro } from "@/core/domain/membro";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { gerirProjeto, type Contexto } from "./contexto";
import { exigirEquipe } from "./gerenciar-equipes";
import { registrarEventos } from "./registrar-eventos";

/** Com o projeto travado: a regra do último coordenador depende de a lista não mudar. */
async function lerMembros({ projetos }: Repositorios, projetoId: string, membroId: string) {
  const membros = (await projetos.membrosAtivos(projetoId)).map(({ membro }) => membro);
  const membro = membros.find(({ id }) => id === membroId);
  if (!membro) throw naoEncontrado();
  return { membro, membros };
}

export const alterarMembro = (
  contexto: Contexto,
  dados: { projetoId: string; membroId: string; papel: string; equipeId?: string | null },
): Promise<Membro> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projeto, usuario } = await gerirProjeto(repositorios, contexto, dados.projetoId);
    const { membro, membros } = await lerMembros(repositorios, projeto.id, dados.membroId);
    const funcao = lerFuncao(dados);
    if (funcao.equipeId) await exigirEquipe(repositorios, projeto.id, funcao.equipeId);

    const alterado = alterarFuncao(membro, funcao, membros);
    if (alterado.papel === membro.papel && alterado.equipeId === membro.equipeId) return membro;

    await repositorios.projetos.salvarMembro(alterado);
    await registrarEventos(
      repositorios,
      membroAlterado(membro, alterado, { usuarioId: usuario.id, agora: contexto.agora }),
    );
    return alterado;
  });

export const removerMembro = (contexto: Contexto, dados: { projetoId: string; membroId: string }): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projeto, usuario } = await gerirProjeto(repositorios, contexto, dados.projetoId);
    const { membro, membros } = await lerMembros(repositorios, projeto.id, dados.membroId);

    await repositorios.projetos.salvarMembro(encerrarMembro(membro, membros, contexto.agora));
    await registrarEventos(
      repositorios,
      membroRemovido(membro, { usuarioId: usuario.id, agora: contexto.agora }),
    );
  });

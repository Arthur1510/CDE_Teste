import { projetoRenomeado } from "@/core/domain/eventos";
import { lerNome } from "@/core/domain/nome";
import type { Projeto } from "@/core/domain/projeto";
import { gerirProjeto, type Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

export const alterarProjeto = (
  contexto: Contexto,
  dados: { projetoId: string; nome: string },
): Promise<Projeto> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projeto, usuario } = await gerirProjeto(repositorios, contexto, dados.projetoId);
    const renomeado = { ...projeto, nome: lerNome(dados.nome) };
    if (renomeado.nome === projeto.nome) return projeto;

    await repositorios.projetos.salvar(renomeado);
    await registrarEventos(
      repositorios,
      projetoRenomeado(projeto, renomeado, { usuarioId: usuario.id, agora: contexto.agora }),
    );
    return renomeado;
  });

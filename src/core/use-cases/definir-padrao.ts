import { padraoDefinido } from "@/core/domain/eventos";
import { proximaVersao, type DefinicaoInformada, type PadraoNomenclatura } from "@/core/domain/padrao-nomenclatura";
import { configurarProjeto, type Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

/** Cria a versão seguinte. Sem mudança, devolve a atual. */
export const definirPadrao = (
  contexto: Contexto,
  dados: { projetoId: string; versaoBase: number; definicao: DefinicaoInformada },
): Promise<PadraoNomenclatura> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projeto, usuario } = await configurarProjeto(repositorios, contexto, dados.projetoId);
    const atual = await repositorios.projetos.padrao(projeto.id);
    const anteriores = await repositorios.projetos.padroesAnteriores(atual);
    const proximo = proximaVersao(atual, dados.definicao, dados.versaoBase, anteriores);
    if (!proximo) return atual;

    await repositorios.projetos.acrescentarPadrao(proximo);
    await registrarEventos(
      repositorios,
      padraoDefinido(atual, proximo, { usuarioId: usuario.id, agora: contexto.agora }),
    );
    return proximo;
  });

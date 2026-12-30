import { proximaEstrutura, type EstruturaInformada, type EstruturaPastas } from "@/core/domain/estrutura-pastas";
import { estruturaDefinida } from "@/core/domain/eventos";
import { configurarProjeto, type Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

/** Sem mudança, devolve a atual. */
export const definirEstruturaPastas = (
  contexto: Contexto,
  dados: { projetoId: string; versaoBase: number } & EstruturaInformada,
): Promise<EstruturaPastas> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos, documentos } = repositorios;
    const { projeto, usuario } = await configurarProjeto(repositorios, contexto, dados.projetoId);
    const disciplinas = await projetos.disciplinas(projeto.id);
    const atual = await projetos.estrutura(projeto.id);
    const comDocumentos = await documentos.semEscopo.fasesComDocumentos(projeto.id);
    const proxima = proximaEstrutura(atual, dados, dados.versaoBase, disciplinas, comDocumentos);
    if (!proxima) return atual;

    await projetos.salvarEstrutura(proxima);
    await registrarEventos(
      repositorios,
      estruturaDefinida(atual, proxima, disciplinas, { usuarioId: usuario.id, agora: contexto.agora }),
    );
    return proxima;
  });

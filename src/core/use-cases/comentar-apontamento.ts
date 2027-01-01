import { novoComentarioDeApontamento } from "@/core/domain/apontamento";
import { naoEncontrado } from "@/core/domain/erros";
import { apontamentoComentado } from "@/core/domain/eventos";
import { exigirComentarApontamento } from "@/core/domain/policies";
import { travarParaApontamento } from "./acessar-apontamentos";
import type { Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

export interface DadosComentarApontamento {
  readonly projetoId: string;
  readonly apontamentoId: string;
  readonly texto: string;
}

export interface ComentarioCriado {
  readonly comentarioId: string;
}

/** Qualquer pessoa que vê o apontamento pode comentar enquanto ele não estiver `ENCERRADO`. */
export const comentarApontamento = (
  contexto: Contexto,
  dados: DadosComentarApontamento,
): Promise<ComentarioCriado> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { apontamentos } = repositorios;
    const { usuario, acesso, escopo } = await travarParaApontamento(repositorios, contexto, dados.projetoId);
    const detalhe = await apontamentos.abrir(escopo, dados.apontamentoId);
    if (!detalhe) throw naoEncontrado();
    const { apontamento } = detalhe;
    exigirComentarApontamento(acesso, apontamento);

    const por = { usuarioId: usuario.id, agora: contexto.agora };
    const comentario = novoComentarioDeApontamento(apontamento, dados.texto, por);
    await apontamentos.acrescentarComentario(comentario);
    await registrarEventos(repositorios, apontamentoComentado(apontamento, comentario, por));
    return { comentarioId: comentario.id };
  });

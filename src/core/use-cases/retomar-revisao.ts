import { motivoDoCongelamento, problemaDaAnotacao, retomarRevisao as trocar } from "@/core/domain/documento";
import { conflito, invalido, naoEncontrado } from "@/core/domain/erros";
import { revisaoRetomada } from "@/core/domain/eventos";
import { lerDescricao } from "@/core/domain/padrao-nomenclatura";
import { exigirRetomarRevisao } from "@/core/domain/policies";
import { mudarDocumentos } from "./acessar-documentos";
import type { Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

/** A revisão volta a `WIP` como estava, e a que estava em `WIP` vai para Arquivado. */
export const retomarRevisao = (
  contexto: Contexto,
  dados: { projetoId: string; documentoId: string; revisaoId: string; motivo?: string },
): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos } = repositorios;
    const { usuario, acesso, escopo, disciplinas } = await mudarDocumentos(repositorios, contexto, dados.projetoId);
    const aberto = await documentos.abrir(escopo, dados.documentoId);
    if (!aberto?.revisoes.some(({ id }) => id === dados.revisaoId)) throw naoEncontrado();
    const { documento } = aberto;
    exigirRetomarRevisao(acesso, disciplinas.find(({ id }) => id === documento.disciplinaId)!);

    const motivo = lerDescricao(dados.motivo ?? "");
    const problema = problemaDaAnotacao(motivo);
    if (problema) throw invalido(problema, "motivo");

    const lidas = await documentos.semEscopo.revisoes(documento.id);
    const revisoes = lidas.map(({ revisao }) => revisao);
    const troca = trocar(revisoes.find(({ id }) => id === dados.revisaoId)!, revisoes);
    // Depois da troca: cancelar o pedido não ajudaria se a revisão não pudesse voltar de qualquer modo.
    const comPedidos = lidas.map(({ revisao: { numero }, submissoes }) => ({ numero, submissoes }));
    const congelamento = motivoDoCongelamento(comPedidos, "RETOMAR");
    if (congelamento) throw conflito(congelamento);
    // Antes da retomada: o banco só aceita uma em WIP por documento.
    if (troca.arquivada) await documentos.salvarRevisao(documento, troca.arquivada);
    await documentos.salvarRevisao(documento, troca.retomada);
    await registrarEventos(
      repositorios,
      revisaoRetomada(documento, { ...troca, motivo: motivo || null }, { usuarioId: usuario.id, agora: contexto.agora }),
    );
  });

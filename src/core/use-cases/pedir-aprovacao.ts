import { naoEncontrado } from "@/core/domain/erros";
import { aprovacaoPedida, pedidoCancelado } from "@/core/domain/eventos";
import { exigirPedirAprovacao } from "@/core/domain/policies";
import { cancelarPedido as cancelar, pedidoPendente, pedirAprovacao as pedir } from "@/core/domain/submissao";
import { mudarDocumentos } from "./acessar-documentos";
import { acessarPedido, type DadosDoPedido } from "./acessar-pedido";
import type { Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

export interface PedidoFeito {
  readonly submissaoId: string;
}

/**
 * `numero`: o do RXX. `versao`: a que a pessoa tinha à vista. Repetir, com o pedido ainda pendente, devolve o mesmo
 * resultado sem gravar nada: vale o texto do primeiro.
 */
export const pedirAprovacao = (
  contexto: Contexto,
  dados: { projetoId: string; documentoId: string; numero: number; versao: number; oQueMudou?: string },
): Promise<PedidoFeito> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos } = repositorios;
    const { usuario, acesso, escopo, disciplinas } = await mudarDocumentos(repositorios, contexto, dados.projetoId);
    const aberto = await documentos.abrir(escopo, dados.documentoId);
    if (!aberto?.revisoes.some(({ numero }) => numero === dados.numero)) throw naoEncontrado();
    const { documento } = aberto;
    exigirPedirAprovacao(acesso, disciplinas.find(({ id }) => id === documento.disciplinaId)!);

    const lidas = await documentos.semEscopo.revisoes(documento.id);
    const { revisao, submissoes } = lidas.find((lida) => lida.revisao.numero === dados.numero)!;
    const pendente = pedidoPendente(submissoes);
    if (pendente?.pedidaPor === usuario.id && pendente.versao === dados.versao) return { submissaoId: pendente.id };

    const por = { usuarioId: usuario.id, agora: contexto.agora };
    const { projetoId } = documento;
    const submissao = pedir(revisao, submissoes, { projetoId, versao: dados.versao, oQueMudou: dados.oQueMudou }, por);
    await documentos.salvarSubmissao(submissao);
    await registrarEventos(repositorios, aprovacaoPedida(documento, { revisao, submissao }, por));
    return { submissaoId: submissao.id };
  });

/** Também o de outra pessoa da equipe. A revisão segue em `WIP`, e o documento volta a receber arquivos. */
export const cancelarPedido = (contexto: Contexto, dados: DadosDoPedido): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const pedido = await acessarPedido(repositorios, contexto, dados, exigirPedirAprovacao);
    const { documento, revisao, quemDecidiu, por } = pedido;
    const submissao = cancelar(pedido.submissao, por, quemDecidiu);
    await repositorios.documentos.salvarSubmissao(submissao);
    await registrarEventos(repositorios, pedidoCancelado(documento, { revisao, submissao }, por));
  });

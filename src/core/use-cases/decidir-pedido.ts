import { compartilharRevisao } from "@/core/domain/documento";
import { pedidoDevolvido, revisaoArquivada, revisaoCompartilhada } from "@/core/domain/eventos";
import { exigirDecidir } from "@/core/domain/policies";
import {
  aprovarPedido as aprovar,
  devolverPedido as devolver,
  lerMotivoDaDevolucao,
  temConteudoProprio,
} from "@/core/domain/submissao";
import { acessarPedido, type DadosDoPedido, type PedidoAcessado } from "./acessar-pedido";
import type { Contexto } from "./contexto";
import { decidirEmLote, type RelatarFalha, type ResultadoDoItem } from "./decidir-em-lote";
import { registrarEventos } from "./registrar-eventos";

const conteudoProprio = ({ por, submissao, revisao, arquivos }: PedidoAcessado) =>
  temConteudoProprio(por.usuarioId, submissao, revisao, arquivos);

/** A revisão passa a `COMPARTILHADO`, e a que estava nele vai para Arquivado. A publicada não muda. */
export const aprovarPedido = (contexto: Contexto, dados: DadosDoPedido): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos } = repositorios;
    const pedido = await acessarPedido(repositorios, contexto, dados, exigirDecidir);
    const { documento, por } = pedido;
    const submissao = aprovar(pedido.submissao, por, pedido.quemDecidiu);
    const { compartilhada, arquivada } = compartilharRevisao(pedido.revisao, pedido.revisoes, por.agora);
    // Antes da nova: o banco só aceita uma compartilhada por documento.
    if (arquivada) await documentos.salvarRevisao(documento, arquivada);
    await documentos.salvarRevisao(documento, compartilhada);
    await documentos.salvarSubmissao(submissao);
    const decisao = { revisao: compartilhada, submissao, conteudoProprio: conteudoProprio(pedido) };
    await registrarEventos(
      repositorios,
      revisaoCompartilhada(documento, decisao, por),
      ...(arquivada
        ? [revisaoArquivada(documento, { arquivada, nova: compartilhada, saiuDe: "COMPARTILHADO" }, por)]
        : []),
    );
  });

/** A revisão segue em `WIP`. A versão devolvida se encerra: o próximo arquivo do mesmo RXX abre outra. */
export const devolverPedido = (contexto: Contexto, dados: DadosDoPedido & { motivo: string }): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const pedido = await acessarPedido(repositorios, contexto, dados, exigirDecidir);
    const { documento, revisao, por } = pedido;
    const submissao = devolver(pedido.submissao, dados.motivo, por, pedido.quemDecidiu);
    await repositorios.documentos.salvarSubmissao(submissao);
    await registrarEventos(
      repositorios,
      pedidoDevolvido(documento, { revisao, submissao, conteudoProprio: conteudoProprio(pedido) }, por),
    );
  });

interface LoteDePedidos {
  readonly projetoId: string;
  /** Por `id`. */
  readonly submissoes: readonly string[];
}

export const aprovarEmLote = (
  contexto: Contexto,
  { projetoId, submissoes }: LoteDePedidos,
  relatar: RelatarFalha,
): Promise<ResultadoDoItem[]> =>
  decidirEmLote(contexto, {
    projetoId,
    exigir: exigirDecidir,
    itens: submissoes,
    idDe: (submissaoId) => submissaoId,
    decidir: (submissaoId) => aprovarPedido(contexto, { projetoId, submissaoId }),
    relatar,
  });

/** Um motivo para todos. */
export const devolverEmLote = (
  contexto: Contexto,
  { projetoId, submissoes, motivo }: LoteDePedidos & { readonly motivo: string },
  relatar: RelatarFalha,
): Promise<ResultadoDoItem[]> =>
  decidirEmLote(contexto, {
    projetoId,
    exigir: exigirDecidir,
    conferir: () => lerMotivoDaDevolucao(motivo),
    itens: submissoes,
    idDe: (submissaoId) => submissaoId,
    decidir: (submissaoId) => devolverPedido(contexto, { projetoId, submissaoId, motivo }),
    relatar,
  });

import { formatarDataHora } from "@/components/lib/data-hora";
import { semInverterDirecao } from "@/components/lib/texto-exibido";
import type { EstadoDaAcao } from "@/core/domain/policies";
import type { SituacaoDoPedido } from "@/core/domain/submissao";
import type { DocumentoDaPessoa, RevisaoAberta } from "@/core/use-cases/abrir-documento";
import type { DecisaoPreparada } from "@/core/use-cases/preparar-decisao";
import { mostrarDecisao, type DecisaoNaTela } from "../aprovacoes/decisao";
import { enderecoDeEnviar } from "./endereco";

/*
 * Tudo o que está aqui chega ao navegador. O que a pessoa não vê não pode ir nem como campo nulo: o nome dele já diria
 * que existe algo além.
 */

export type PedidoAVista = Exclude<SituacaoDoPedido, "SEM_PEDIDO">;

export interface PedidoNaTela {
  readonly situacao: PedidoAVista;
  /** Como `R02`: pode não ser a revisão que está na tela. */
  readonly rxx: string;
  /** Como `v3`. Ausente na v1. */
  readonly versao?: string;
  /** Quem pediu ou, na devolvida, quem devolveu. */
  readonly quem: string;
  readonly quando: string;
  readonly oQueMudou?: string;
  /** O da devolução. */
  readonly motivo?: string;
}

/** O que o fluxo de aprovação acrescenta a um documento, no inspetor e na página dele. */
export interface FluxoNaTela {
  /** Da revisão na tela, como o texto abaixo. */
  readonly ressalvas?: string;
  /** O do pedido aprovado: todos os que veem a revisão o leem. */
  readonly oQueMudou?: string;
  readonly pedido?: PedidoNaTela;
  readonly pedir?: {
    readonly rotulo: string;
    readonly rxx: string;
    readonly versao?: string;
    /** Como a action os espera. */
    readonly dados: { readonly numero: number; readonly versao: number };
  };
  readonly cancelar?: { readonly submissaoId: string; readonly rxx: string };
  /** A da revisão na tela. */
  readonly decidir?: DecisaoNaTela;
  /** O pedido que espera por quem decide é desta outra. */
  readonly decidirOutra?: { readonly rxx: string };
  readonly enviar?: { readonly estado: EstadoDaAcao; readonly endereco: string };
}

/** Com uma só, o número não diria nada. */
export const nomearVersao = (numero: number | null | undefined) => (numero && numero > 1 ? { versao: `v${numero}` } : {});

/** Para o selo e a etiqueta. */
export const marcarPedido = (situacao: SituacaoDoPedido | null): { pedido?: PedidoAVista } =>
  situacao === "PENDENTE" || situacao === "DEVOLVIDO" ? { pedido: situacao } : {};

function mostrarPedido({ situacaoDoPedido, pedidos }: RevisaoAberta): { pedido?: PedidoNaTela } {
  const { pedido: situacao } = marcarPedido(situacaoDoPedido);
  const ultimo = pedidos?.[0];
  if (!situacao || !ultimo) return {};
  const { rxx, versao, quemPediu, pedidaEm, quemDecidiu, decididaEm, oQueMudou, motivo } = ultimo;
  return {
    pedido: {
      situacao,
      rxx,
      ...nomearVersao(versao),
      quem: semInverterDirecao(quemDecidiu ?? quemPediu),
      quando: formatarDataHora(decididaEm ?? pedidaEm),
      ...(oQueMudou !== null && { oQueMudou: semInverterDirecao(oQueMudou) }),
      ...(motivo !== null && { motivo: semInverterDirecao(motivo) }),
    },
  };
}

/**
 * `naTela`: a revisão aberta e se é uma versão anterior dela, de que não se pede aprovação nem se decide. `preparadas`:
 * as decisões que a pessoa pode tomar neste documento.
 */
export function mostrarFluxo(
  projetoId: string,
  { revisoes, allowedActions: { enviarRevisao } }: Pick<DocumentoDaPessoa, "revisoes" | "allowedActions">,
  {
    rxx,
    emVersaoAnterior = false,
    preparadas = [],
  }: { readonly rxx: string; readonly emVersaoAnterior?: boolean; readonly preparadas?: readonly DecisaoPreparada[] },
): FluxoNaTela {
  const aberta = revisoes.find((revisao) => revisao.rxx === rxx)!;
  const emWip = revisoes.find(({ estado }) => estado === "WIP");
  const { pedirAprovacao, cancelarPedido, aprovar } = emWip?.allowedActions ?? {};
  const versao = emWip?.versoesInternas?.length;
  const pendente = emWip?.pedidos?.find(({ situacao }) => situacao === "PENDENTE");
  const daAberta = emVersaoAnterior ? undefined : preparadas.find(({ revisaoId }) => revisaoId === aberta.id);
  return {
    ...(aberta.ressalvas !== null && { ressalvas: semInverterDirecao(aberta.ressalvas) }),
    ...(aberta.textoDoPedido !== null && { oQueMudou: semInverterDirecao(aberta.textoDoPedido) }),
    ...(emWip && mostrarPedido(emWip)),
    ...(emWip &&
      versao &&
      pedirAprovacao?.permitida &&
      !emVersaoAnterior && {
        pedir: {
          rotulo: emWip === aberta ? "Pedir aprovação" : `Pedir aprovação da ${emWip.rxx}`,
          rxx: emWip.rxx,
          ...nomearVersao(versao),
          dados: { numero: emWip.numero, versao },
        },
      }),
    ...(emWip && pendente && cancelarPedido?.permitida && { cancelar: { submissaoId: pendente.submissaoId, rxx: emWip.rxx } }),
    ...(daAberta && { decidir: mostrarDecisao(daAberta) }),
    ...(emWip && aprovar?.permitida && (emWip !== aberta || emVersaoAnterior) && { decidirOutra: { rxx: emWip.rxx } }),
    ...(enviarRevisao.permitida && { enviar: { estado: enviarRevisao, endereco: enderecoDeEnviar(projetoId) } }),
  };
}

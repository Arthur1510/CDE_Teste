import {
  estaVencido,
  type ApontamentoDeProjeto,
  type PrioridadeDoApontamento,
  type StatusDoApontamento,
  type VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import type { Disciplina } from "@/core/domain/disciplina";
import {
  compartilharRevisao,
  publicarRevisao,
  wipMaisNovo,
  type EstadoDaRevisao,
  type Revisao,
} from "@/core/domain/documento";
import type { Equipe } from "@/core/domain/equipe";
import type { Autoria } from "@/core/domain/eventos";
import { descreverFase, type DescricaoDaFase } from "@/core/domain/fase";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import {
  devolucaoAnterior,
  pedidoAprovado,
  pedidoPendente,
  situacaoDoPedido,
  temConteudoProprio,
  type DestinoDeApontamentoNoPedido,
  type SituacaoDoPedido,
  type Submissao,
} from "@/core/domain/submissao";
import type { RevisaoADecidir, RevisaoComSubmissoes, TipoDeDecisao } from "@/core/ports/documento-repository";
import type { Repositorios } from "@/core/ports/unit-of-work";

/** Só para quem `podeVerVersoesInternas`. */
export interface PedidoExibido extends Pick<Submissao, "situacao" | "versao" | "oQueMudou" | "motivo"> {
  readonly submissaoId: string;
  /** Como `R02`. */
  readonly rxx: string;
  readonly quemPediu: string;
  readonly pedidaEm: Date;
  /** Nulos só enquanto está pendente. Também dizem quem cancelou. */
  readonly quemDecidiu: string | null;
  readonly decididaEm: Date | null;
}

export type NomesPorId = ReadonlyMap<string, string>;

/** Os de quem pediu, decidiu, responsáveis de apontamentos e novos responsáveis agendados, também se já saíram do projeto. */
export const lerNomes = (
  { usuarios }: Repositorios,
  revisoes: readonly Pick<RevisaoComSubmissoes, "submissoes">[],
  extras: readonly string[] = [],
): Promise<NomesPorId> => {
  const pessoas = [
    ...revisoes.flatMap(({ submissoes }) =>
      submissoes.flatMap(({ pedidaPor, decididaPor }) => [pedidaPor, ...(decididaPor === null ? [] : [decididaPor])]),
    ),
    ...extras,
  ];
  return usuarios.nomes([...new Set(pessoas)]);
};

export const mostrarPedido = (
  { id, situacao, versao, oQueMudou, motivo, pedidaPor, pedidaEm, decididaPor, decididaEm }: Submissao,
  { numero }: Pick<Revisao, "numero">,
  nomes: NomesPorId,
): PedidoExibido => ({
  submissaoId: id,
  situacao,
  rxx: codigoDaRevisao(numero),
  versao,
  oQueMudou,
  quemPediu: nomes.get(pedidaPor)!,
  pedidaEm,
  quemDecidiu: decididaPor === null ? null : nomes.get(decididaPor)!,
  decididaEm,
  motivo,
});

interface RevisaoCitada {
  /** Como `R02`. */
  readonly rxx: string;
  readonly estado: EstadoDaRevisao;
}

export const citar = ({ numero, estado }: Pick<Revisao, "numero" | "estado">): RevisaoCitada => ({
  rxx: codigoDaRevisao(numero),
  estado,
});

export type DestinoAgendadoExibido =
  | { readonly destino: "RESOLVER" }
  | {
      readonly destino: "LIBERAR_VISIBILIDADE";
      readonly novaVisibilidade: "EQUIPES_SELECIONADAS" | "TODAS_EQUIPES";
      readonly novasEquipes: readonly { readonly id: string; readonly nome: string }[];
      readonly novoResponsavel: { readonly id: string; readonly nome: string } | null;
    };

export interface ApontamentoNaDecisao {
  readonly id: string;
  readonly titulo: string;
  readonly status: StatusDoApontamento;
  readonly prioridade: PrioridadeDoApontamento;
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly pavimento: string;
  readonly prazo: string;
  readonly estaVencido: boolean;
  readonly responsavelNome: string;
  /** Preenchido apenas em `PEDIDO` quando a equipe agendou um destino para este apontamento. */
  readonly destinoAgendado: DestinoAgendadoExibido | null;
}

export interface ItemDaFila extends Pick<Revisao, "codigo" | "titulo" | "compartilhadaEm"> {
  readonly documentoId: string;
  readonly revisaoId: string;
  /** Como `R02`. */
  readonly rxx: string;
  readonly versaoInterna: number;
  readonly disciplina: Pick<Disciplina, "id" | "codigo" | "nome">;
  readonly fase: DescricaoDaFase;
  /** A da disciplina. Nula se ela está sem equipe. */
  readonly equipe: string | null;
  /** O que espera decisão ou, na compartilhada, o que foi aprovado: nulo só nas de antes da F03. */
  readonly pedido: PedidoExibido | null;
  /** A última decisão antes do pedido, se foi uma devolução. Nula na compartilhada. */
  readonly devolucaoAnterior: PedidoExibido | null;
  /** A que dá lugar a esta quando a decisão é aprovar ou publicar. */
  readonly vaiParaArquivado: RevisaoCitada | null;
  /** Para o aviso "R02 em WIP", "esperando decisão" ou "devolvida". Só na compartilhada. */
  readonly maisNova: { readonly rxx: string; readonly pedido: SituacaoDoPedido } | null;
  /** Quem decide pediu a aprovação ou enviou algum dos arquivos da versão atual. */
  readonly conteudoProprio: boolean;
  /** Apontamentos em aberto do documento no escopo de quem decide. Ausente quando não há nenhum; nunca impede aprovar nem publicar. */
  readonly apontamentosEmAberto?: readonly ApontamentoNaDecisao[];
}

export interface TrocaPrevista {
  readonly tipo: TipoDeDecisao;
  /** A revisão como ficará. */
  readonly depois: Revisao;
  readonly arquivada: Revisao | null;
}

/** Nula se não há o que decidir. `revisoes`: todas as do documento. */
export function preverTroca(
  { revisao, submissoes }: RevisaoComSubmissoes,
  revisoes: readonly Revisao[],
  por: Autoria,
): TrocaPrevista | null {
  if (revisao.estado === "WIP" && pedidoPendente(submissoes)) {
    const { compartilhada, arquivada } = compartilharRevisao(revisao, revisoes, por.agora);
    return { tipo: "PEDIDO", depois: compartilhada, arquivada };
  }
  if (revisao.estado !== "COMPARTILHADO") return null;
  const { publicada, arquivada } = publicarRevisao(revisao, revisoes, { ressalvas: null, quemPublicou: null }, por);
  return { tipo: "PUBLICACAO", depois: publicada, arquivada };
}

function mostrarMaisNova(revisao: Revisao, comSubmissoes: readonly RevisaoComSubmissoes[]): ItemDaFila["maisNova"] {
  const emWip = wipMaisNovo(
    comSubmissoes.map((lida) => lida.revisao),
    revisao,
  );
  if (!emWip) return null;
  const { submissoes } = comSubmissoes.find((lida) => lida.revisao.id === emWip.id)!;
  return { rxx: codigoDaRevisao(emWip.numero), pedido: situacaoDoPedido(emWip, submissoes)! };
}

function mostrarDestinoAgendado(
  destino: DestinoDeApontamentoNoPedido,
  equipePorId: ReadonlyMap<string, Equipe>,
  nomes: NomesPorId,
): DestinoAgendadoExibido {
  if (destino.destino === "RESOLVER") return { destino: "RESOLVER" };
  return {
    destino: "LIBERAR_VISIBILIDADE",
    novaVisibilidade: destino.novaVisibilidade,
    novasEquipes: destino.novasEquipesIds
      .map((id) => equipePorId.get(id))
      .filter((equipe): equipe is Equipe => Boolean(equipe))
      .map(({ id, nome }) => ({ id, nome })),
    novoResponsavel:
      destino.novoResponsavelId === null
        ? null
        : {
            id: destino.novoResponsavelId,
            nome: nomes.get(destino.novoResponsavelId) ?? "Responsável",
          },
  };
}

/** Nulo se não há o que decidir. */
export function montarItem(
  { documento, revisaoId, revisoes }: RevisaoADecidir,
  {
    disciplinas,
    equipes,
    nomes,
    por,
    apontamentosDoDocumento = [],
    destinosDoPedido = [],
  }: {
    readonly disciplinas: readonly Disciplina[];
    readonly equipes: readonly Equipe[];
    readonly nomes: NomesPorId;
    readonly por: Autoria;
    readonly apontamentosDoDocumento?: readonly ApontamentoDeProjeto[];
    readonly destinosDoPedido?: readonly DestinoDeApontamentoNoPedido[];
  },
): { readonly item: ItemDaFila; readonly troca: TrocaPrevista } | null {
  const lida = revisoes.find(({ revisao }) => revisao.id === revisaoId)!;
  const troca = preverTroca(
    lida,
    revisoes.map(({ revisao }) => revisao),
    por,
  );
  if (!troca) return null;
  const { revisao, arquivos, submissoes } = lida;
  const pendente = pedidoPendente(submissoes);
  const pedido = pendente ?? pedidoAprovado(submissoes);
  const devolvida = pendente && devolucaoAnterior(pendente, revisoes.flatMap((uma) => uma.submissoes));
  const daDevolvida = devolvida && revisoes.find((uma) => uma.revisao.id === devolvida.revisaoId)!.revisao;
  const { id, codigo, nome, equipeId } = disciplinas.find((disciplina) => disciplina.id === documento.disciplinaId)!;
  const equipePorId = new Map(equipes.map((equipe) => [equipe.id, equipe]));
  const destinosPorApontamento = new Map(destinosDoPedido.map((destino) => [destino.apontamentoId, destino]));
  const item: ItemDaFila = {
    documentoId: documento.id,
    revisaoId,
    codigo: revisao.codigo,
    titulo: revisao.titulo,
    rxx: codigoDaRevisao(revisao.numero),
    versaoInterna: revisao.versaoAtual,
    disciplina: { id, codigo, nome },
    fase: descreverFase(documento.fase),
    equipe: equipes.find((equipe) => equipe.id === equipeId)?.nome ?? null,
    compartilhadaEm: revisao.compartilhadaEm,
    pedido: pedido && mostrarPedido(pedido, revisao, nomes),
    devolucaoAnterior: daDevolvida && mostrarPedido(devolvida, daDevolvida, nomes),
    vaiParaArquivado: troca.arquivada && citar({ ...troca.arquivada, estado: troca.depois.estado }),
    maisNova: mostrarMaisNova(revisao, revisoes),
    conteudoProprio: temConteudoProprio(por.usuarioId, pedido, revisao, arquivos),
    ...(apontamentosDoDocumento.length > 0 && {
      apontamentosEmAberto: apontamentosDoDocumento.map((apontamento) => {
        const agendado = troca.tipo === "PEDIDO" ? destinosPorApontamento.get(apontamento.id) : undefined;
        return {
          id: apontamento.id,
          titulo: apontamento.titulo,
          status: apontamento.status,
          prioridade: apontamento.prioridade,
          visibilidade: apontamento.visibilidade,
          pavimento: apontamento.pavimento,
          prazo: apontamento.prazo,
          estaVencido: estaVencido(apontamento, por.agora),
          responsavelNome: nomes.get(apontamento.responsavelId) ?? "Responsável",
          destinoAgendado: agendado ? mostrarDestinoAgendado(agendado, equipePorId, nomes) : null,
        };
      }),
    }),
  };
  return { item, troca };
}

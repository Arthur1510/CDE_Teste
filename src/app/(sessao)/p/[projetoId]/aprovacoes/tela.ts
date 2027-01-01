import type { Aba } from "@/components/domain/Abas";
import { formatarDataHora, formatarHaQuanto } from "@/components/lib/data-hora";
import { semInverterDirecao } from "@/components/lib/texto-exibido";
import { diasEntre } from "@/core/domain/dia";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import type { AcaoDaFila, AllowedActions } from "@/core/domain/policies";
import type { FilaListada } from "@/core/use-cases/listar-fila";
import type { ItemDaFila, PedidoExibido } from "@/core/use-cases/mostrar-decisao";
import type { DecisaoPreparada } from "@/core/use-cases/preparar-decisao";
import { enderecoDoDocumento } from "../documentos/endereco";
import { nomearVersao } from "../documentos/pedido";
import { mostrarArquivos, type ArquivoNoInspetor, type OpcaoDaLista } from "../documentos/tela";
import { mostrarDecisao, type DecisaoNaTela, type MaisNova } from "./decisao";
import { enderecoDasAprovacoes } from "./endereco";
import { proximoItem } from "./lote";

/** O que cada action em lote responde. `motivo`: nulo se o item passou. */
export interface DecisaoDoLote {
  readonly id: string;
  readonly motivo: string | null;
}

export interface ItemNaTela {
  readonly revisaoId: string;
  readonly documentoId: string;
  /** Ausente na compartilhada. */
  readonly submissaoId?: string;
  readonly endereco: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly rxx: string;
  readonly versao?: string;
  /** Quem pediu. Ausente nas compartilhadas. */
  readonly quem?: string;
  readonly quando: string;
  readonly haQuanto: string;
  readonly maisNova?: MaisNova;
  readonly conteudoProprio: boolean;
  /** Se for aprovada ou publicada. */
  readonly arquivaOutra: boolean;
  /** Quantidade de apontamentos em aberto no documento. Ausente quando zero. */
  readonly apontamentosEmAberto?: number;
}

export interface MesaNaTela {
  readonly decisao: DecisaoNaTela;
  readonly codigo: string;
  readonly titulo: string;
  readonly enderecoDoDocumento: string;
  readonly estado: EstadoDaRevisao;
  readonly disciplina: string;
  readonly fase: string;
  /** Quem pediu, ainda que a revisão já esteja compartilhada. Ausente nas de antes da F03. */
  readonly pedida?: { readonly quem: string; readonly quando: string };
  readonly compartilhada?: { readonly quem?: string; readonly quando: string };
  readonly oQueMudou?: string;
  readonly devolucao?: {
    readonly rxx: string;
    readonly versao: string;
    readonly quem: string;
    readonly quando: string;
    readonly motivo: string;
  };
  readonly valendo?: { readonly rxx: string; readonly estado: EstadoDaRevisao; readonly endereco: string };
  readonly arquivos: readonly ArquivoNoInspetor[];
  /** Ausente se não há PDF entre eles. */
  readonly pdf?: ArquivoNoInspetor;
}

export type VazioDaFila =
  | { readonly motivo: "NADA" }
  | { readonly motivo: "FILTRO"; readonly disciplina: string; readonly limpar: string }
  | { readonly motivo: "PAGINA"; readonly primeira: string };

export interface TelaDeAprovacoes {
  readonly tipo: FilaListada["tipo"];
  /** Uma lista por aba, disciplina e página: a seleção vale só dentro dela. */
  readonly lista: string;
  readonly abas: readonly Aba[];
  readonly filtro: { readonly opcoes: readonly OpcaoDaLista[]; readonly emVigor: string };
  readonly itens: readonly ItemNaTela[];
  readonly vazio: VazioDaFila | null;
  readonly paginas: { readonly resumo: string; readonly anterior: string | null; readonly proxima: string | null };
  /** O da URL. */
  readonly item: string | null;
  /** Nula se não há o que decidir ali, ou sem item na URL. */
  readonly mesa: MesaNaTela | null;
  /** O endereço para depois de decidir o item da URL. */
  readonly proximo: string;
  readonly semItem: string;
  /** As em lote, desta aba. */
  readonly acoes: AllowedActions<AcaoDaFila>;
}

/** A compartilhada mostra quando chegou às equipes; o pedido, quando foi feito. */
const dataDe = ({ pedido, compartilhadaEm }: ItemDaFila): Date =>
  pedido?.situacao === "PENDENTE" ? pedido.pedidaEm : compartilhadaEm!;

const mostrarItem = (item: ItemDaFila, endereco: string, agora: Date): ItemNaTela => {
  const { revisaoId, documentoId, codigo, titulo, rxx, versaoInterna, pedido, maisNova, conteudoProprio } = item;
  const pendente = pedido?.situacao === "PENDENTE" ? pedido : null;
  return {
    revisaoId,
    documentoId,
    ...(pendente && { submissaoId: pendente.submissaoId, quem: semInverterDirecao(pendente.quemPediu) }),
    endereco,
    codigo: semInverterDirecao(codigo),
    titulo: semInverterDirecao(titulo),
    rxx,
    ...(pendente && nomearVersao(versaoInterna)),
    quando: formatarDataHora(dataDe(item)),
    haQuanto: formatarHaQuanto(diasEntre(dataDe(item), agora)),
    ...(maisNova && { maisNova }),
    conteudoProprio,
    arquivaOutra: item.vaiParaArquivado !== null,
    ...(item.apontamentosEmAberto &&
      item.apontamentosEmAberto.length > 0 && { apontamentosEmAberto: item.apontamentosEmAberto.length }),
  };
};

const mostrarDevolucao = ({ rxx, versao, quemDecidiu, decididaEm, motivo }: PedidoExibido) => ({
  rxx,
  versao: `v${versao}`,
  quem: semInverterDirecao(quemDecidiu!),
  quando: formatarDataHora(decididaEm!),
  motivo: semInverterDirecao(motivo ?? ""),
});

function mostrarMesa(projetoId: string, preparada: DecisaoPreparada): MesaNaTela {
  const { documentoId, codigo, titulo, rxx, disciplina, fase, pedido, compartilhadaEm, devolucaoAnterior, valendo } = preparada;
  const decisao = mostrarDecisao(preparada);
  const arquivos = mostrarArquivos(preparada.arquivos);
  const pdf = arquivos.find(({ formato }) => formato === "PDF");
  const quemCompartilhou = pedido?.situacao === "APROVADA" ? pedido.quemDecidiu : null;
  return {
    decisao,
    codigo: semInverterDirecao(codigo),
    titulo: semInverterDirecao(titulo),
    enderecoDoDocumento: enderecoDoDocumento(projetoId, documentoId, { rxx }),
    estado: decisao.tipo === "PEDIDO" ? "WIP" : "COMPARTILHADO",
    disciplina: `${disciplina.codigo} · ${semInverterDirecao(disciplina.nome)}`,
    fase: fase.nome,
    ...(pedido && { pedida: { quem: semInverterDirecao(pedido.quemPediu), quando: formatarDataHora(pedido.pedidaEm) } }),
    ...(compartilhadaEm && {
      compartilhada: {
        quando: formatarDataHora(compartilhadaEm),
        ...(quemCompartilhou && { quem: semInverterDirecao(quemCompartilhou) }),
      },
    }),
    ...(pedido?.oQueMudou && { oQueMudou: semInverterDirecao(pedido.oQueMudou) }),
    ...(devolucaoAnterior && { devolucao: mostrarDevolucao(devolucaoAnterior) }),
    ...(valendo && { valendo: { ...valendo, endereco: enderecoDoDocumento(projetoId, documentoId, { rxx: valendo.rxx }) } }),
    arquivos,
    ...(pdf && { pdf }),
  };
}

const TODAS = "Todas as disciplinas";
const NOMES = { PEDIDO: ["pedido", "pedidos"], PUBLICACAO: ["revisão compartilhada", "revisões compartilhadas"] } as const;

/** `item`: o da URL. `preparada`: nula se já não há o que decidir. */
export function montarTela({
  projetoId,
  fila: { tipo, disciplinas, disciplinaId, totais, pagina, porPagina, itens, allowedActions },
  item,
  preparada,
  agora,
}: {
  readonly projetoId: string;
  readonly fila: FilaListada;
  readonly item: string | null;
  readonly preparada: DecisaoPreparada | null;
  readonly agora: Date;
}): TelaDeAprovacoes {
  const daqui = { tipo, disciplinaId };
  const enderecoDe = (mudancas: Parameters<typeof enderecoDasAprovacoes>[1]) =>
    enderecoDasAprovacoes(projetoId, { ...daqui, pagina, ...mudancas });
  const nomear = ({ codigo, nome }: FilaListada["disciplinas"][number]) => `${codigo} · ${semInverterDirecao(nome)}`;
  const total = totais[tipo];
  const antes = (pagina - 1) * porPagina;
  const disciplina = disciplinas.find(({ id }) => id === disciplinaId);
  const paginaExiste = pagina === 1 || antes < total;
  const seguinte = item ? proximoItem(itens.map(({ revisaoId }) => revisaoId), item) : null;
  const mesa = preparada && mostrarMesa(projetoId, preparada);
  const vazio: VazioDaFila = disciplina
    ? { motivo: "FILTRO", disciplina: nomear(disciplina), limpar: enderecoDe({ disciplinaId: null, pagina: 1 }) }
    : { motivo: "NADA" };
  return {
    tipo,
    lista: [tipo, disciplinaId, pagina].join(),
    abas: (["PEDIDO", "PUBLICACAO"] as const).map((aba) => ({
      nome: `${aba === "PEDIDO" ? "Pedidos" : "Publicar"} (${totais[aba]})`,
      endereco: enderecoDe({ tipo: aba, pagina: 1 }),
      atual: aba === tipo,
    })),
    filtro: {
      emVigor: disciplina ? nomear(disciplina) : TODAS,
      opcoes: [null, ...disciplinas].map((opcao) => ({
        nome: opcao ? nomear(opcao) : TODAS,
        endereco: enderecoDe({ disciplinaId: opcao?.id, pagina: 1 }),
        atual: (opcao?.id ?? null) === disciplinaId,
      })),
    },
    itens: itens.map((umItem) => mostrarItem(umItem, enderecoDe({ item: umItem.revisaoId }), agora)),
    vazio: itens.length > 0 ? null : paginaExiste ? vazio : { motivo: "PAGINA", primeira: enderecoDe({ pagina: 1 }) },
    paginas: {
      resumo:
        itens.length > 0 && total > porPagina
          ? `${antes + 1} a ${antes + itens.length} de ${total} ${NOMES[tipo][1]}`
          : `${total} ${NOMES[tipo][total === 1 ? 0 : 1]}`,
      anterior: pagina > 1 && paginaExiste ? enderecoDe({ pagina: pagina - 1 }) : null,
      proxima: antes + porPagina < total ? enderecoDe({ pagina: pagina + 1 }) : null,
    },
    item,
    // De outra aba, já foi decidida nesta: outra pessoa a aprovou depois que o endereço foi aberto.
    mesa: mesa?.decisao.tipo === tipo ? mesa : null,
    proximo: enderecoDe(seguinte ? { item: seguinte } : { pagina: Math.max(1, pagina - 1) }),
    semItem: enderecoDe({}),
    acoes: allowedActions,
  };
}

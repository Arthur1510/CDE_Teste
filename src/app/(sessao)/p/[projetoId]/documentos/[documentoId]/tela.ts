import {
  descreverQuemVe,
  type ApontamentoDetalheNaUi,
  type EquipeSimples,
} from "@/components/domain/apontamento-tipos";
import type { FaseComPrancha } from "@/components/domain/FasesDaPrancha";
import type { RevisaoNoHistorico } from "@/components/domain/HistoricoRevisoes";
import { formatarDataHora, formatarDia } from "@/components/lib/data-hora";
import { semInverterDirecao } from "@/components/lib/texto-exibido";
import {
  descreverPrioridadeDoApontamento,
  type PosicaoNaPrancha,
  type PrioridadeDoApontamento,
  type StatusDoApontamento,
  type VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import { revisaoExibida, type EstadoDaRevisao, type Vigencia } from "@/core/domain/documento";
import { descreverFormato } from "@/core/domain/formato";
import type { AcaoDoApontamento, AllowedActions } from "@/core/domain/policies";
import type { RelacaoComDocumento } from "@/core/ports/apontamento-repository";
import {
  abrirVersao,
  type ApontamentoNoDocumento,
  type ArquivoExibido,
  type DocumentoDaPessoa,
  type FaseDaPrancha,
} from "@/core/use-cases/abrir-documento";
import type { DecisaoPreparada } from "@/core/use-cases/preparar-decisao";
import type {
  AcessoAoArquivo,
  FatoDoDocumento,
  HistoricoDoDocumento,
  MudancaDeLugar,
} from "@/core/use-cases/obter-historico";
import { enderecoDasFases, enderecoDoDocumento, enderecoDosDocumentos, type EstadoDaTela } from "../endereco";
import { marcarPedido, mostrarFluxo, type FluxoNaTela, type PedidoAVista } from "../pedido";
import { mostrarArquivos, mostrarNoHistorico, type ArquivoNoInspetor } from "../tela";

/*
 * Tudo o que está aqui chega ao navegador. O que a pessoa não vê não pode ir nem como campo nulo: o nome dele já diria
 * que existe algo além.
 */

export interface ArquivoNaPagina extends ArquivoNoInspetor {
  /** Como "IFC (modelo aberto)". */
  readonly nomeDoFormato: string;
}

export interface FatoNaTela {
  readonly quem: string;
  readonly oQue: string;
  /** Como `R02 v2`, ao fim da frase. Ausente se o fato não é de um arquivo. */
  readonly versao?: string;
  /** O que quem agiu escreveu. */
  readonly nota?: { readonly rotulo: string; readonly texto: string };
  readonly quando: string;
}

export interface ApontamentoNaPagina {
  readonly id: string;
  /** Número sequencial estável (1..N) exibido no pino sobre o PDF e na lista. */
  readonly numero: number;
  readonly disciplinaId: string;
  readonly documentoId: string | null;
  readonly revisaoId: string | null;
  readonly revisaoOrigemRxx: string | null;
  readonly documentoOrigemCodigo: string | null;
  readonly relacao: RelacaoComDocumento;
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly equipesVisiveis: readonly EquipeSimples[];
  readonly quemVeResumo: string;
  readonly titulo: string;
  readonly pavimento: string;
  readonly local: string | null;
  readonly prioridade: PrioridadeDoApontamento;
  readonly prioridadeNome: string;
  readonly status: StatusDoApontamento;
  readonly prazo: string;
  readonly prazoFormatado: string;
  readonly estaEmAberto: boolean;
  readonly estaVencido: boolean;
  readonly responsavel: { readonly id: string; readonly nome: string };
  readonly autor: { readonly id: string; readonly nome: string };
  readonly posicao: PosicaoNaPrancha | null;
  readonly totalComentarios: number;
  readonly totalImagens: number;
  /** Quando o apontamento é de origem em outra revisão deste documento, link direto para aquela revisão. */
  readonly enderecoDaRevisaoDeOrigem: string | null;
  readonly allowedActions: AllowedActions<AcaoDoApontamento>;
}

export interface TelaDoDocumento {
  readonly documentoId: string;
  readonly disciplinaId: string;
  readonly revisaoId: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly rxx: string;
  /** Ausente se a versão aberta é a atual da revisão. Os nomes, como `v1`. */
  readonly versaoAnterior?: { readonly nome: string; readonly atual: string; readonly enderecoDaAtual: string };
  readonly estado: EstadoDaRevisao;
  /** O da revisão aberta. */
  readonly pedido?: PedidoAVista;
  readonly fluxo: FluxoNaTela;
  readonly vigencia: Vigencia | null;
  /** Se a aberta foi substituída. */
  readonly atual: { readonly rxx: string; readonly endereco: string } | null;
  readonly enderecoDaPasta: string;
  /** O de Documentos, na pasta dele e com o formulário aberto. Ausente para quem não o move. */
  readonly enderecoDeMover?: string;
  readonly enderecoDasFases: string;
  readonly fases: readonly FaseComPrancha[];
  /** Os da revisão ou versão aberta. */
  readonly arquivos: readonly ArquivoNaPagina[];
  /** Nulo se não há PDF entre eles. */
  readonly pdf: ArquivoNaPagina | null;
  readonly revisoes: readonly RevisaoNoHistorico[];
  readonly eventos: readonly FatoNaTela[];
  /** Ausente para quem não vê apontamentos (OBRA e LEITOR). */
  readonly apontamentos?: readonly ApontamentoNaPagina[];
  /** Verdadeiro quando o usuário pode criar um apontamento na revisão aberta. */
  readonly podeCriarApontamento: boolean;
  /** Detalhe pré-carregado quando `?apontamento=<id>` veio na URL. */
  readonly apontamentoInicial?: ApontamentoDetalheNaUi | null;
  /** Ausente para quem não é da coordenação. */
  readonly acessos?: { readonly resumo: string; readonly recentes: readonly FatoNaTela[] };
}

const mostrarNaPagina = (arquivos: readonly ArquivoExibido[]): ArquivoNaPagina[] =>
  mostrarArquivos(arquivos).map((arquivo, indice) => ({
    ...arquivo,
    nomeDoFormato: descreverFormato(arquivos[indice].formato).nome,
  }));

/** O número na URL. Vazio, a atual; o que não é um número não existe, como uma versão que não existe. */
const lerVersao = (versao: string) => (versao === "" ? undefined : /^[1-9]\d*$/.test(versao) ? Number(versao) : NaN);

/** A lista não mostra documentos só com arquivadas em "Todos": para eles, a pasta é a de Arquivado. */
function enderecoDaPasta(
  projetoId: string,
  { disciplina, fase, pastaId, revisoes }: DocumentoDaPessoa,
  aberto: Pick<EstadoDaTela, "documentoId" | "painel"> = {},
): string {
  const estado = revisaoExibida(revisoes) ? undefined : "ARQUIVADO";
  return enderecoDosDocumentos(projetoId, {
    ...aberto,
    lugar: { estado, disciplinaId: disciplina.id, fase: fase.valor, ...(pastaId && { pastaId }) },
  });
}

/** A mesma que a página da outra fase abre. */
const mostrarFase = (projetoId: string, { fase, atual, documento }: FaseDaPrancha): FaseComPrancha[] => {
  if (!documento) return [];
  const { rxx, estado } = revisaoExibida(documento.revisoes) ?? documento.revisoes[0];
  return [
    { nome: fase.nome, atual, revisao: { rxx, estado }, endereco: enderecoDoDocumento(projetoId, documento.documentoId) },
  ];
};

const descreverVersao = ({ rxx, versaoInterna }: { readonly rxx: string; readonly versaoInterna: number | null }) =>
  versaoInterna === null ? rxx : `${rxx} v${versaoInterna}`;

function descreverMudanca({ de, para }: MudancaDeLugar): string {
  const [origem, destino] = [de, para].map((nome) => nome && `“${semInverterDirecao(nome)}”`);
  if (origem && destino) return `moveu o documento de ${origem} para ${destino}`;
  if (destino) return `moveu o documento para ${destino}`;
  if (origem) return `moveu o documento, que estava em ${origem}`;
  return "moveu o documento de lugar";
}

/** O que fez a outra ir para Arquivado, pelo estado de onde ela saiu. */
const QUE_ARQUIVA = { WIP: "enviou", COMPARTILHADO: "compartilhou", PUBLICADO: "publicou" } as const;

const VERBOS = { ARQUIVO_ENVIADO: "enviou", ARQUIVO_BAIXADO: "baixou", PRANCHA_ABERTA: "abriu" } as const;

function descreverFato(fato: FatoDoDocumento | AcessoAoArquivo): Pick<FatoNaTela, "oQue" | "versao"> {
  switch (fato.tipo) {
    case "DOCUMENTO_MOVIDO":
      return { oQue: descreverMudanca(fato) };
    case "REVISAO_ARQUIVADA":
      return { oQue: `${QUE_ARQUIVA[fato.saiuDe ?? "WIP"]} a ${fato.substituidaPor} e arquivou a`, versao: fato.rxx };
    case "REVISAO_RETOMADA":
      return { oQue: `${fato.arquivada ? `arquivou a ${fato.arquivada} e ` : ""}retomou a`, versao: fato.rxx };
    case "APROVACAO_PEDIDA":
      return { oQue: "pediu a aprovação da", versao: descreverVersao(fato) };
    case "PEDIDO_CANCELADO":
      return { oQue: "cancelou o pedido de aprovação da", versao: descreverVersao(fato) };
    case "PEDIDO_DEVOLVIDO":
      return { oQue: "devolveu a", versao: descreverVersao(fato) };
    case "REVISAO_COMPARTILHADA":
      return { oQue: "compartilhou a", versao: descreverVersao(fato) };
    case "REVISAO_PUBLICADA":
      return { oQue: `publicou ${fato.ressalvas ? "com ressalvas " : ""}a`, versao: fato.rxx };
    default:
      return { oQue: `${VERBOS[fato.tipo]} o ${fato.formato} da`, versao: descreverVersao(fato) };
  }
}

function anotar(fato: FatoDoDocumento | AcessoAoArquivo): Pick<FatoNaTela, "nota"> {
  const nota = (rotulo: string, texto: string | null) =>
    texto ? { nota: { rotulo, texto: semInverterDirecao(texto) } } : {};
  switch (fato.tipo) {
    case "ARQUIVO_ENVIADO":
    case "APROVACAO_PEDIDA":
      return nota("O que mudou", fato.oQueMudou);
    case "REVISAO_RETOMADA":
    case "PEDIDO_DEVOLVIDO":
      return nota("Motivo", fato.motivo);
    case "REVISAO_PUBLICADA":
      return nota("Ressalvas", fato.ressalvas);
    default:
      return {};
  }
}

const mostrarFato = (fato: FatoDoDocumento | AcessoAoArquivo): FatoNaTela => ({
  quem: semInverterDirecao(fato.quem),
  ...descreverFato(fato),
  ...anotar(fato),
  quando: formatarDataHora(fato.quando),
});

function resumirAcessos({ total, recentes }: NonNullable<HistoricoDoDocumento["acessos"]>): string {
  if (total === 0) return "Ninguém abriu nem baixou ainda.";
  return total > recentes.length ? `Os ${recentes.length} mais recentes, de ${total}.` : `${total} no total.`;
}

function mostrarApontamentoNaPagina(
  projetoId: string,
  documentoId: string,
  rxxAberta: string,
  equipeNome: string | null,
  item: ApontamentoNoDocumento,
  indice: number,
): ApontamentoNaPagina {
  const equipesVisiveis = item.equipesVisiveis.map(({ id, nome }) => ({ id, nome: semInverterDirecao(nome) }));
  const outraRevisaoDoMesmoDocumento =
    item.relacao === "ORIGEM" && item.revisaoOrigemRxx !== null && item.revisaoOrigemRxx !== rxxAberta;
  return {
    id: item.id,
    numero: indice + 1,
    disciplinaId: item.disciplinaId,
    documentoId: item.documentoId,
    revisaoId: item.revisaoId,
    revisaoOrigemRxx: item.revisaoOrigemRxx,
    documentoOrigemCodigo: item.documentoOrigemCodigo ? semInverterDirecao(item.documentoOrigemCodigo) : null,
    relacao: item.relacao,
    visibilidade: item.visibilidade,
    equipesVisiveis,
    quemVeResumo: descreverQuemVe(item.visibilidade, equipeNome, equipesVisiveis),
    titulo: semInverterDirecao(item.titulo),
    pavimento: semInverterDirecao(item.pavimento),
    local: item.local ? semInverterDirecao(item.local) : null,
    prioridade: item.prioridade,
    prioridadeNome: descreverPrioridadeDoApontamento(item.prioridade).nome,
    status: item.status,
    prazo: item.prazo,
    prazoFormatado: formatarDia(item.prazo),
    estaEmAberto: item.estaEmAberto,
    estaVencido: item.estaVencido,
    responsavel: { id: item.responsavel.id, nome: semInverterDirecao(item.responsavel.nome) },
    autor: { id: item.autor.id, nome: semInverterDirecao(item.autor.nome) },
    posicao: item.posicao,
    totalComentarios: item.totalComentarios,
    totalImagens: item.totalImagens,
    enderecoDaRevisaoDeOrigem: outraRevisaoDoMesmoDocumento
      ? enderecoDoDocumento(projetoId, documentoId, {
          rxx: item.revisaoOrigemRxx!,
          aba: "apontamentos",
          apontamentoId: item.id,
        })
      : null,
    allowedActions: item.allowedActions,
  };
}

/** Nula se `rxx` ou `versao`, os da URL, não existem para esta pessoa. Vazios, abre a revisão que vale hoje. */
export function montarPagina({
  projetoId,
  documento,
  historico: { eventos, acessos },
  preparadas,
  apontamentoInicial,
  rxx,
  versao: versaoPedida,
}: {
  readonly projetoId: string;
  readonly documento: DocumentoDaPessoa;
  readonly historico: HistoricoDoDocumento;
  /** As de `prepararDecisoes`, para quem decide. */
  readonly preparadas?: readonly DecisaoPreparada[];
  /** Pré-carregado quando `?apontamento=<id>` veio na URL. */
  readonly apontamentoInicial?: ApontamentoDetalheNaUi | null;
  readonly rxx: string;
  readonly versao: string;
}): TelaDoDocumento | null {
  const { documentoId, disciplina, equipe, revisoes, apontamentos, revisoesParaCriarApontamento } = documento;
  const escolhida = abrirVersao(documento, { rxx, versao: lerVersao(versaoPedida) });
  if (!escolhida) return null;

  const { revisao: aberta, versao } = escolhida;
  const anterior = versao?.atual === false ? versao.numero : undefined;
  const vigente = aberta.vigencia === "SUBSTITUIDA" && revisoes.find(({ vigencia }) => vigencia === "VIGENTE");
  const arquivos = mostrarNaPagina(escolhida.arquivos);
  const equipeNome = equipe ? semInverterDirecao(equipe) : null;
  return {
    documentoId,
    disciplinaId: disciplina.id,
    revisaoId: aberta.id,
    codigo: semInverterDirecao(aberta.codigo),
    titulo: semInverterDirecao(aberta.titulo),
    rxx: aberta.rxx,
    ...(anterior && {
      versaoAnterior: {
        nome: `v${anterior}`,
        atual: `v${aberta.versoesInternas!.length}`,
        enderecoDaAtual: enderecoDoDocumento(projetoId, documentoId, { rxx: aberta.rxx }),
      },
    }),
    estado: aberta.estado,
    ...marcarPedido(aberta.situacaoDoPedido),
    fluxo: mostrarFluxo(projetoId, documento, { rxx: aberta.rxx, emVersaoAnterior: anterior !== undefined, preparadas }),
    vigencia: aberta.vigencia,
    atual: vigente ? { rxx: vigente.rxx, endereco: enderecoDoDocumento(projetoId, documentoId) } : null,
    enderecoDaPasta: enderecoDaPasta(projetoId, documento),
    ...(documento.allowedActions.mover.permitida && {
      enderecoDeMover: enderecoDaPasta(projetoId, documento, { documentoId, painel: "mover" }),
    }),
    enderecoDasFases: enderecoDasFases(projetoId, documentoId),
    fases: documento.fases.flatMap((fase) => mostrarFase(projetoId, fase)),
    arquivos,
    pdf: arquivos.find(({ formato }) => formato === "PDF") ?? null,
    revisoes: mostrarNoHistorico(projetoId, documento, { rxx: aberta.rxx, versao: anterior }),
    eventos: eventos.map(mostrarFato),
    ...(apontamentos !== null && {
      apontamentos: apontamentos.map((item, indice) =>
        mostrarApontamentoNaPagina(projetoId, documentoId, aberta.rxx, equipeNome, item, indice),
      ),
    }),
    podeCriarApontamento: Boolean(
      apontamentos !== null && anterior === undefined && (revisoesParaCriarApontamento?.includes(aberta.id) ?? false),
    ),
    ...(apontamentos !== null && apontamentoInicial !== undefined && { apontamentoInicial }),
    ...(acessos && { acessos: { resumo: resumirAcessos(acessos), recentes: acessos.recentes.map(mostrarFato) } }),
  };
}

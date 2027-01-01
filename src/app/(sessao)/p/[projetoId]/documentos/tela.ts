import type { PastaNavegavel } from "@/components/domain/ArvorePastas";
import type { RevisaoNoHistorico } from "@/components/domain/HistoricoRevisoes";
import { nomeDoEstado } from "@/components/domain/RevisionStatusBadge";
import { formatarDataHora, formatarDia } from "@/components/lib/data-hora";
import { formatarTamanho, semInverterDirecao } from "@/components/lib/texto-exibido";
import type { StatusDoApontamento, VisibilidadeDoApontamento } from "@/core/domain/apontamento";
import type { EstadoDaRevisao, Vigencia } from "@/core/domain/documento";
import { descreverFase } from "@/core/domain/fase";
import type { AcaoDaPasta, AllowedActions, EstadoDaAcao } from "@/core/domain/policies";
import type { SituacaoDoPedido } from "@/core/domain/submissao";
import type { RelacaoComDocumento } from "@/core/ports/apontamento-repository";
import type { OrdemDaLista } from "@/core/ports/documento-repository";
import type { ApontamentoNoDocumento, ArquivoExibido, DocumentoDaPessoa, RevisaoAberta } from "@/core/use-cases/abrir-documento";
import type { DecisaoPreparada } from "@/core/use-cases/preparar-decisao";
import type { AcessoDaPasta } from "@/core/use-cases/acesso-a-pasta";
import type {
  Contagem,
  DocumentosListados,
  LinhaDeDocumento,
  LugarDosDocumentos,
  PastaDeDocumentos,
} from "@/core/use-cases/listar-documentos";
import { mostrarAcesso, type AcessoNaTela } from "./acesso";
import {
  enderecoDeEnviar,
  enderecoDoDocumento,
  enderecoDosDocumentos,
  PAINEIS_DA_PASTA,
  type EstadoDaTela,
  type Painel,
  type PainelDaPasta,
} from "./endereco";
import { marcarPedido, mostrarFluxo, nomearVersao, type FluxoNaTela, type PedidoAVista } from "./pedido";

/*
 * Tudo o que está aqui chega ao navegador. O que a pessoa não vê não pode ir nem como campo nulo: o nome dele já diria
 * que existe algo além.
 */

export interface LinhaNaTela {
  readonly documentoId: string;
  readonly endereco: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly rxx: string;
  /** Como `v3`. Ausente na v1 e para quem não pode saber que há versões. */
  readonly versao?: string;
  readonly estado: EstadoDaRevisao;
  readonly vigencia: Vigencia | null;
  readonly formatos: string;
  readonly equipe: string;
  readonly data: string;
  /** O WIP mais novo que a revisão da linha ou, em uma pasta de estado, a revisão de cada um dos outros. */
  readonly outras?: readonly { readonly rxx: string; readonly estado: EstadoDaRevisao }[];
  /** Da revisão em WIP, seja a da linha ou uma de `outras`. */
  readonly pedido?: PedidoAVista;
  readonly comRessalvas?: true;
}

export interface SubpastaNaTela {
  readonly chave: string;
  readonly nome: string;
  readonly endereco: string;
  readonly documentos: number;
  /** Só em "Todos os documentos" e para quem vê mais de um. */
  readonly porEstado?: readonly { readonly estado: EstadoDaRevisao; readonly documentos: number }[];
}

export interface OrdemNaTela {
  readonly direcao: "ascending" | "descending" | null;
  readonly endereco: string;
}

export interface OpcaoDaLista {
  readonly nome: string;
  readonly endereco: string;
  readonly atual: boolean;
}

export type Vazio =
  | { readonly motivo: "PROJETO" | "SO_SUBPASTAS" }
  | { readonly motivo: "PASTA" | "NAO_ENCONTRADO"; readonly enderecoDeTudo: string }
  | { readonly motivo: "BUSCA"; readonly busca: string; readonly limpar: string; readonly emTudo: string | null }
  | { readonly motivo: "FILTRO"; readonly filtro: string; readonly limpar: string }
  | { readonly motivo: "PAGINA"; readonly primeira: string };

export interface ArquivoNoInspetor {
  readonly id: string;
  readonly formato: string;
  readonly nome: string;
  readonly tamanho: string;
}

export interface RevisaoNoInspetor extends Pick<LinhaNaTela, "pedido"> {
  readonly rxx: string;
  /** Como em `LinhaNaTela`. */
  readonly versao?: string;
  readonly estado: EstadoDaRevisao;
  readonly vigencia: Vigencia | null;
  readonly data: string;
  readonly arquivos: readonly ArquivoNoInspetor[];
}

export interface ApontamentoNoInspetor {
  readonly id: string;
  readonly titulo: string;
  readonly status: StatusDoApontamento;
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly quantidadeDeEquipes: number;
  readonly pavimento: string;
  readonly prazoFormatado: string;
  readonly estaVencido: boolean;
  readonly estaEmAberto: boolean;
  readonly responsavelNome: string;
  readonly relacao: RelacaoComDocumento;
  readonly revisaoOrigemRxx: string | null;
  readonly endereco: string;
}

export interface DocumentoNoInspetor {
  /** O da página do documento, nesta mesma revisão. */
  readonly endereco: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly exibida: RevisaoNoInspetor;
  /** Se a exibida foi substituída. */
  readonly atual: { readonly rxx: string; readonly endereco: string } | null;
  readonly disciplina: string;
  readonly fase: string;
  readonly equipe: string;
  /** Nula se está solto na fase. */
  readonly subpasta: string | null;
  readonly revisoes: readonly RevisaoNoHistorico[];
  readonly fluxo: FluxoNaTela;
  /** Ausente para quem não vê apontamentos (OBRA e LEITOR). */
  readonly apontamentos?: readonly ApontamentoNoInspetor[];
  /** Atalho direto para a aba de apontamentos na página do documento. Ausente para OBRA e LEITOR. */
  readonly enderecoDosApontamentos?: string;
  /** Ausente para quem não o move. */
  readonly mover?: {
    readonly estado: EstadoDaAcao;
    readonly endereco: string;
    /** O deste mesmo documento, sem o formulário. */
    readonly enderecoDeVolta: string;
    readonly destinos: readonly DestinoNaTela[];
  };
}

export interface DestinoNaTela {
  /** Nulo: direto na fase. */
  readonly id: string | null;
  readonly nome: string;
}

/** O lugar aberto, só para quem pode fazer algo nele. */
export interface PastaAberta {
  readonly nome: string;
  /** Da disciplina a ela, sem o estado. */
  readonly caminho: string;
  /** Como as actions o esperam. */
  readonly lugar: LugarDaPasta;
  readonly barra: readonly {
    readonly painel: PainelDaPasta;
    readonly rotulo: string;
    readonly estado: EstadoDaAcao;
    readonly endereco: string;
  }[];
  /** Só as permitidas. */
  readonly acoes: Partial<AllowedActions<AcaoDaPasta>>;
  /** Para onde a subpasta pode ir. */
  readonly destinos: readonly DestinoNaTela[];
  /** O do lugar em que ela está, para depois de excluí-la. */
  readonly enderecoDeFora: string;
}

export interface LugarDaPasta {
  readonly disciplinaId: string;
  readonly fase: string | null;
  readonly pastaId: string | null;
}

export interface TelaDeDocumentos {
  readonly caminho: string;
  readonly pastas: readonly PastaNavegavel[];
  readonly subpastas: readonly SubpastaNaTela[];
  readonly emPastaDeEstado: boolean;
  readonly linhas: readonly LinhaNaTela[];
  readonly vazio: Vazio | null;
  readonly busca: { readonly texto: string; readonly limpar: string; readonly emTudo: string | null } | null;
  readonly ordens: Readonly<Record<OrdemDaLista, OrdemNaTela>>;
  readonly opcoesDeOrdem: readonly OpcaoDaLista[];
  /** Ausente para quem não vê pedidos em nenhuma disciplina. */
  readonly filtroDePedido?: {
    readonly opcoes: readonly OpcaoDaLista[];
    /** Ausente sem filtro. */
    readonly emVigor?: { readonly nome: string; readonly limpar: string };
  };
  readonly paginas: { readonly resumo: string; readonly anterior: string | null; readonly proxima: string | null };
  /** Ausente para quem não envia. */
  readonly enderecoDeEnviar?: string;
  /** O da URL. */
  readonly documentoId: string | null;
  /** Nulo também quando o da URL não existe para esta pessoa. */
  readonly inspetor: DocumentoNoInspetor | null;
  /** O da URL, se a pessoa pode usá-lo. */
  readonly painel: Painel | null;
  /** Ausente para quem não organiza nem libera acesso ali. */
  readonly pastaAberta?: PastaAberta;
  /** Só com o painel dele aberto. */
  readonly acesso?: AcessoNaTela;
  /** Sem inspetor nem painel. */
  readonly semInspetor: string;
}

interface Consulta {
  readonly projetoId: string;
  readonly listados: DocumentosListados;
  /** O da URL, com o que foi lido dele. */
  readonly pedido: {
    readonly documentoId: string;
    readonly aberto: DocumentoDaPessoa | null;
    /** As de `prepararDecisoes`, para quem decide. */
    readonly preparadas?: readonly DecisaoPreparada[];
  } | null;
  /** O da URL, sem conferir. */
  readonly painel?: string;
  /** O de `lugarDoAcesso`, com esse painel aberto. */
  readonly acesso?: AcessoDaPasta | null;
}

const NUMERO = new Intl.NumberFormat("pt-BR");
const contarDocumentos = (total: number) => `${NUMERO.format(total)} ${total === 1 ? "documento" : "documentos"}`;

const quantos = ({ todos, porEstado }: Contagem, estado?: EstadoDaRevisao) => (estado ? porEstado[estado] : todos);

const aparece = ({ contagem, apareceVazia }: PastaDeDocumentos, estado?: EstadoDaRevisao) =>
  apareceVazia || quantos(contagem, estado) > 0;

const mesmoLugar = (um: LugarDosDocumentos, outro: LugarDosDocumentos) =>
  um.estado === outro.estado &&
  um.disciplinaId === outro.disciplinaId &&
  um.fase === outro.fase &&
  um.pastaId === outro.pastaId;

const ehTodoOProjeto = (lugar: LugarDosDocumentos) => mesmoLugar(lugar, {});

/** `dentro` tem tudo o que `fora` exige: é o próprio lugar ou está dentro dele. */
const contem = (fora: LugarDosDocumentos, dentro: LugarDosDocumentos) =>
  (["estado", "disciplinaId", "fase", "pastaId"] as const).every((parte) => !fora[parte] || fora[parte] === dentro[parte]);

/** Da mais geral à procurada. Vazio se não está na árvore. */
function caminhoAte(
  procurada: (pasta: PastaDeDocumentos) => boolean,
  pastas: readonly PastaDeDocumentos[],
): readonly PastaDeDocumentos[] {
  for (const pasta of pastas) {
    if (procurada(pasta)) return [pasta];
    const dentro = caminhoAte(procurada, pasta.pastas);
    if (dentro.length > 0) return [pasta, ...dentro];
  }
  return [];
}

const existeNaArvore = (
  lugar: LugarDosDocumentos,
  estado: EstadoDaRevisao | undefined,
  pastas: readonly PastaDeDocumentos[],
): boolean =>
  pastas.some(
    (pasta) => aparece(pasta, estado) && (contem({ ...lugar, estado: undefined }, pasta.lugar) || existeNaArvore(lugar, estado, pasta.pastas)),
  );

/**
 * O lugar como a árvore desta pessoa o mostra. Quem vê um só estado não tem pastas de estado, nem se a URL pedir. O que
 * não apareceria na árvore é tratado como inexistente: dizer que está vazio contaria que existe.
 */
function lerLugar({ lugar, estados, arvore }: DocumentosListados): LugarDosDocumentos | null {
  if (!lugar) return null;
  const { estado, ...semEstado } = lugar;
  const lido: LugarDosDocumentos = estados.length > 1 && estado ? { estado, ...semEstado } : semEstado;
  return ehTodoOProjeto(semEstado) || existeNaArvore(semEstado, lido.estado, arvore) ? lido : null;
}

function nomearEstado(estado: EstadoDaRevisao, { wipSoDaPropriaEquipe }: DocumentosListados): string {
  if (estado !== "WIP") return nomeDoEstado(estado);
  return wipSoDaPropriaEquipe ? "WIP da minha equipe" : "Em elaboração (WIP)";
}

function montarArvore(
  listados: DocumentosListados,
  aberto: LugarDosDocumentos | null,
  enderecoDe: (lugar: LugarDosDocumentos) => string,
): PastaNavegavel[] {
  const posicao = (lugar: LugarDosDocumentos) => {
    const atual = aberto !== null && mesmoLugar(lugar, aberto);
    // Sem isto, "Todos os documentos" conteria também o que está nas pastas de estado.
    const noCaminho = aberto !== null && !atual && lugar.estado === aberto.estado && contem(lugar, aberto);
    return { atual, noCaminho };
  };
  const chaveDe = ({ estado, disciplinaId, fase, pastaId }: LugarDosDocumentos) =>
    [estado, disciplinaId, fase, pastaId].map((parte) => parte ?? "").join("/");

  const ramo = (pastas: readonly PastaDeDocumentos[], estado?: EstadoDaRevisao): PastaNavegavel[] =>
    pastas
      .filter((pasta) => aparece(pasta, estado))
      .map((pasta) => {
        const lugar = { ...(estado && { estado }), ...pasta.lugar };
        return {
          chave: chaveDe(lugar),
          nome: semInverterDirecao(pasta.nome),
          endereco: enderecoDe(lugar),
          icone: pasta.lugar.pastaId ? "SUBPASTA" : "NIVEL_GERAL",
          documentos: quantos(pasta.contagem, estado),
          ...posicao(lugar),
          pastas: ramo(pasta.pastas, estado),
        };
      });

  const { estados, contagem, arvore } = listados;
  const comEstados = estados.length > 1;
  const todos: PastaNavegavel = {
    chave: chaveDe({}),
    nome: "Todos os documentos",
    endereco: enderecoDe({}),
    icone: "TODOS",
    documentos: contagem.todos,
    ...posicao({}),
    pastas: comEstados ? ramo(arvore) : [],
  };
  if (!comEstados) return [todos, ...ramo(arvore)];
  return [
    todos,
    ...estados.map(
      (estado): PastaNavegavel => ({
        chave: chaveDe({ estado }),
        nome: nomearEstado(estado, listados),
        endereco: enderecoDe({ estado }),
        icone: estado,
        documentos: contagem.porEstado[estado],
        ...posicao({ estado }),
        pastas: ramo(arvore, estado),
      }),
    ),
  ];
}

function descreverCaminho(lugar: LugarDosDocumentos | null, listados: DocumentosListados): string {
  if (!lugar) return "";
  const pastas = caminhoAte(
    (pasta) => mesmoLugar({ ...lugar, estado: undefined }, pasta.lugar),
    listados.arvore,
  ).map(({ nome }) => semInverterDirecao(nome));
  // Só a fase, com a disciplina no primeiro nível: é um filtro válido na URL, mas não uma pasta.
  const soltos = pastas.length === 0 && lugar.fase ? [descreverFase(lugar.fase).nome] : [];
  const partes = [...(lugar.estado ? [nomearEstado(lugar.estado, listados)] : []), ...pastas, ...soltos];
  return partes.length > 0 ? partes.join(" / ") : "Todo o projeto";
}

/** As da fase ou da subpasta aberta: nos outros lugares, a lista já traz o que está dentro delas. */
function listarSubpastas(
  { arvore, estados }: DocumentosListados,
  { estado, ...lugar }: LugarDosDocumentos,
  enderecoDe: (lugar: LugarDosDocumentos) => string,
): SubpastaNaTela[] {
  const aberta = caminhoAte((pasta) => mesmoLugar(lugar, pasta.lugar), arvore).at(-1);
  return (aberta?.pastas ?? [])
    .filter((pasta) => pasta.lugar.pastaId && aparece(pasta, estado))
    .map((pasta) => ({
      chave: pasta.chave,
      nome: semInverterDirecao(pasta.nome),
      endereco: enderecoDe({ ...(estado && { estado }), ...pasta.lugar }),
      documentos: quantos(pasta.contagem, estado),
      ...(!estado &&
        estados.length > 1 && {
          porEstado: estados
            .map((visto) => ({ estado: visto, documentos: pasta.contagem.porEstado[visto] }))
            .filter(({ documentos }) => documentos > 0),
        }),
    }));
}

const nomearCaminho = (pastas: readonly PastaDeDocumentos[]) =>
  pastas.map(({ nome }) => semInverterDirecao(nome)).join(" / ");

const PROIBIDA: EstadoDaAcao = { permitida: false, motivoDoBloqueio: null };
const LIVRE: EstadoDaAcao = { permitida: true, motivoDoBloqueio: null };

/** Vazio nos lugares que não são de uma só disciplina, onde a lista é um filtro e não uma pasta. */
function caminhoDaAberta({ arvore }: DocumentosListados, lugar: LugarDosDocumentos | null) {
  const semEstado = { ...lugar, estado: undefined };
  return lugar?.disciplinaId ? caminhoAte((pasta) => mesmoLugar(semEstado, pasta.lugar), arvore) : [];
}

const comoAAction = ({ disciplinaId, fase, pastaId }: LugarDosDocumentos): LugarDaPasta => ({
  disciplinaId: disciplinaId!,
  fase: fase ?? null,
  pastaId: pastaId ?? null,
});

/** O lugar cujo acesso a pessoa pode consultar. Nulo: o painel não existe para ela, ou ali. */
export function lugarDoAcesso(listados: DocumentosListados): LugarDaPasta | null {
  const aberta = caminhoDaAberta(listados, lerLugar(listados)).at(-1);
  return aberta?.allowedActions.liberarAcesso?.permitida ? comoAAction(aberta.lugar) : null;
}

/** Todos os lugares da fase, na ordem da árvore: ela mesma e as suas subpastas. Só para quem vê todas. */
function lugaresDaFase({ disciplinaId, fase }: LugarDosDocumentos, arvore: readonly PastaDeDocumentos[]): DestinoNaTela[] {
  const daFase = caminhoAte((pasta) => mesmoLugar({ disciplinaId, fase }, pasta.lugar), arvore).at(-1);
  const subpastas = (pastas: readonly PastaDeDocumentos[], acima: readonly PastaDeDocumentos[]): DestinoNaTela[] =>
    pastas.flatMap((pasta) => {
      const caminho = [...acima, pasta];
      return [{ id: pasta.lugar.pastaId!, nome: nomearCaminho(caminho) }, ...subpastas(pasta.pastas, caminho)];
    });
  return [{ id: null, nome: `${descreverFase(fase!).nome}, fora das subpastas` }, ...subpastas(daFase?.pastas ?? [], [])];
}

function mostrarPastaAberta(
  listados: DocumentosListados,
  lugar: LugarDosDocumentos | null,
  { enderecoDoPainel, enderecoDaPasta }: {
    enderecoDoPainel: (painel: PainelDaPasta) => string;
    enderecoDaPasta: (lugar: LugarDosDocumentos) => string;
  },
): PastaAberta | null {
  const caminho = caminhoDaAberta(listados, lugar);
  const aberta = caminho.at(-1);
  if (!aberta) return null;

  const destinos = lugaresDaFase(aberta.lugar, aberta.lugar.pastaId ? listados.arvore : []).filter(({ id }) =>
    listados.destinosDaAberta.includes(id),
  );
  const { mover = PROIBIDA, ...outras } = aberta.allowedActions;
  const semDestino = mover.permitida && destinos.length === 0;
  const acoes = Object.fromEntries(
    Object.entries({
      ...outras,
      mover: semDestino ? { ...mover, motivoDoBloqueio: "Nenhum outro lugar desta fase pode recebê-la." } : mover,
    }).filter(([, { permitida }]) => permitida),
  ) as PastaAberta["acoes"];

  const { renomear, mover: moverAPasta, excluir, criarSubpasta = PROIBIDA, liberarAcesso = PROIBIDA } = acoes;
  const botoes: Readonly<Record<PainelDaPasta, { rotulo: string; estado: EstadoDaAcao }>> = {
    acesso: { rotulo: "Acesso à pasta", estado: liberarAcesso },
    "nova-subpasta": { rotulo: "Nova subpasta", estado: criarSubpasta },
    subpasta: { rotulo: "Editar subpasta", estado: renomear || moverAPasta || excluir ? LIVRE : PROIBIDA },
  };
  const barra = PAINEIS_DA_PASTA.map((painel) => ({ painel, ...botoes[painel], endereco: enderecoDoPainel(painel) })).filter(
    ({ estado }) => estado.permitida,
  );
  if (barra.length === 0) return null;
  const noEstado = lugar?.estado && { estado: lugar.estado };
  return {
    nome: semInverterDirecao(aberta.nome),
    caminho: nomearCaminho(caminho),
    lugar: comoAAction(aberta.lugar),
    barra,
    acoes,
    destinos,
    enderecoDeFora: enderecoDaPasta({ ...noEstado, ...caminho.at(-2)?.lugar }),
  };
}

function mostrarLinha(linha: LinhaDeDocumento, emPastaDeEstado: boolean, endereco: string): LinhaNaTela {
  const { wipMaisNovo, outrosEstados } = linha;
  const outras = emPastaDeEstado
    ? outrosEstados.map(({ rxx, estado }) => ({ rxx, estado }))
    : wipMaisNovo
      ? [{ rxx: wipMaisNovo, estado: "WIP" as const }]
      : [];
  return {
    documentoId: linha.documentoId,
    endereco,
    codigo: linha.codigo,
    titulo: semInverterDirecao(linha.titulo),
    rxx: linha.rxx,
    ...nomearVersao(linha.versaoInterna),
    estado: linha.estado,
    vigencia: linha.vigencia,
    formatos: linha.formatos.join(", "),
    equipe: linha.equipe ?? "Sem equipe",
    data: formatarDataHora(linha.atualizadaEm),
    ...(outras.length > 0 && { outras }),
    ...marcarPedido(linha.pedido),
    ...(linha.comRessalvas && { comRessalvas: true }),
  };
}

export const mostrarArquivos = (arquivos: readonly ArquivoExibido[]): ArquivoNoInspetor[] =>
  arquivos.map(({ id, formato, nomeOriginal, tamanho }) => ({
    id,
    formato,
    nome: semInverterDirecao(nomeOriginal),
    tamanho: formatarTamanho(tamanho),
  }));

const mostrarRevisao = ({
  rxx,
  estado,
  vigencia,
  atualizadaEm,
  arquivos,
  versoesInternas,
  situacaoDoPedido,
}: RevisaoAberta): RevisaoNoInspetor => ({
  rxx,
  ...nomearVersao(versoesInternas?.length),
  estado,
  ...marcarPedido(situacaoDoPedido),
  vigencia,
  data: formatarDataHora(atualizadaEm),
  arquivos: mostrarArquivos(arquivos),
});

const paraBaixar = (arquivos: readonly ArquivoExibido[]) => arquivos.map(({ id, formato }) => ({ id, formato }));

const mostrarOQueMudou = (textos: readonly string[] = []) =>
  textos.length > 0 ? { oQueMudou: textos.map(semInverterDirecao) } : {};

/** `naTela`: a revisão aberta, e a versão, se não é a atual. */
export function mostrarNoHistorico(
  projetoId: string,
  { documentoId, revisoes }: Pick<DocumentoDaPessoa, "documentoId" | "revisoes">,
  naTela: { readonly rxx: string; readonly versao?: number },
): RevisaoNoHistorico[] {
  const abrir = (rxx: string, versao?: number) => enderecoDoDocumento(projetoId, documentoId, { rxx, versao });
  return revisoes.map((revisao) => {
    const { id, rxx, estado, vigencia, atualizadaEm, arquivos, versoesInternas, soNaAnterior } = revisao;
    const { retomar } = revisao.allowedActions;
    const daRevisao = rxx === naTela.rxx;
    const versoes = versoesInternas ?? [];
    const versaoAtual = versoes.find(({ atual }) => atual);
    return {
      rxx,
      ...nomearVersao(versoes.length),
      estado,
      ...marcarPedido(revisao.situacaoDoPedido),
      ...(revisao.ressalvas !== null && { comRessalvas: true as const }),
      vigencia,
      data: formatarDataHora(atualizadaEm),
      endereco: abrir(rxx),
      aberta: daRevisao && naTela.versao === undefined,
      arquivos: paraBaixar(arquivos),
      ...(versoes.length > 1
        ? {
            versoes: versoes.map(({ numero, atual, criadaEm: nascida, oQueMudou, arquivos: dela }) => ({
              nome: `v${numero}`,
              data: formatarDataHora(nascida),
              atual,
              aberta: daRevisao && naTela.versao === numero,
              endereco: abrir(rxx, atual ? undefined : numero),
              arquivos: paraBaixar(dela),
              ...mostrarOQueMudou(oQueMudou),
            })),
          }
        : mostrarOQueMudou(versaoAtual?.oQueMudou)),
      ...(soNaAnterior.length > 0 && {
        soNaAnterior: soNaAnterior.map((anterior) => ({
          formato: anterior.formato,
          rxx: anterior.rxx,
          endereco: abrir(anterior.rxx),
        })),
      }),
      ...(retomar.permitida && {
        retomar: { revisaoId: id, ...(retomar.motivoDoBloqueio !== null && { motivoDoBloqueio: retomar.motivoDoBloqueio }) },
      }),
    };
  });
}

function mostrarApontamentoNoInspetor(
  projetoId: string,
  documentoId: string,
  rxxPadrao: string | undefined,
  item: ApontamentoNoDocumento,
): ApontamentoNoInspetor {
  const rxxAlvo = item.relacao === "ORIGEM" && item.revisaoOrigemRxx ? item.revisaoOrigemRxx : rxxPadrao;
  return {
    id: item.id,
    titulo: semInverterDirecao(item.titulo),
    status: item.status,
    visibilidade: item.visibilidade,
    quantidadeDeEquipes: item.equipesVisiveis.length,
    pavimento: semInverterDirecao(item.pavimento),
    prazoFormatado: formatarDia(item.prazo),
    estaVencido: item.estaVencido,
    estaEmAberto: item.estaEmAberto,
    responsavelNome: semInverterDirecao(item.responsavel.nome),
    relacao: item.relacao,
    revisaoOrigemRxx: item.revisaoOrigemRxx,
    endereco: enderecoDoDocumento(projetoId, documentoId, {
      rxx: rxxAlvo,
      aba: "apontamentos",
      apontamentoId: item.id,
    }),
  };
}

function mostrarInspetor(
  documento: DocumentoDaPessoa,
  { arvore }: DocumentosListados,
  { lugar, ...estadoDaTela }: EstadoDaTela,
  projetoId: string,
  preparadas?: readonly DecisaoPreparada[],
): DocumentoNoInspetor {
  const { documentoId, disciplina, fase, equipe, pastaId, revisoes, numeroExibido, apontamentos, allowedActions } =
    documento;
  const { estado, ...semEstado } = lugar ?? {};
  // Em uma pasta de estado ou com o filtro de pedidos, que é do WIP, a mesma revisão que a linha mostra.
  const daLinha = estadoDaTela.pedido ? "WIP" : estado;
  const exibida =
    revisoes.find((revisao) => revisao.estado === daLinha) ?? revisoes.find(({ numero }) => numero === numeroExibido)!;
  const vigente = exibida.vigencia === "SUBSTITUIDA" && revisoes.find(({ vigencia }) => vigencia === "VIGENTE");
  const subpastas = caminhoAte((pasta) => pastaId !== null && pasta.lugar.pastaId === pastaId, arvore).filter(
    (pasta) => pasta.lugar.pastaId,
  );
  const rxx = exibida.numero === numeroExibido ? undefined : exibida.rxx;
  const { mover } = allowedActions;
  const destinos = mover.permitida
    ? lugaresDaFase({ disciplinaId: disciplina.id, fase: fase.valor }, arvore).filter(({ id }) => id !== pastaId)
    : [];
  const semDestino = "Ainda não há subpastas nesta fase para onde mover.";
  const nestaTela: EstadoDaTela = { ...estadoDaTela, lugar, documentoId };
  return {
    endereco: enderecoDoDocumento(projetoId, documentoId, { rxx }),
    codigo: exibida.codigo,
    titulo: semInverterDirecao(exibida.titulo),
    exibida: mostrarRevisao(exibida),
    atual: vigente
      ? {
          rxx: vigente.rxx,
          endereco: enderecoDosDocumentos(projetoId, {
            ...estadoDaTela,
            pedido: null,
            pagina: 1,
            lugar: semEstado,
            documentoId,
          }),
        }
      : null,
    disciplina: disciplina.nome,
    fase: fase.nome,
    equipe: equipe ?? "Sem equipe",
    subpasta: subpastas.map(({ nome }) => semInverterDirecao(nome)).join(" / ") || null,
    revisoes: mostrarNoHistorico(projetoId, documento, { rxx: exibida.rxx }),
    fluxo: mostrarFluxo(projetoId, documento, { rxx: exibida.rxx, preparadas }),
    ...(apontamentos !== null && {
      apontamentos: apontamentos.map((item) => mostrarApontamentoNoInspetor(projetoId, documentoId, rxx, item)),
      enderecoDosApontamentos: enderecoDoDocumento(projetoId, documentoId, { rxx, aba: "apontamentos" }),
    }),
    ...(mover.permitida && {
      mover: {
        estado: destinos.length > 0 ? mover : { ...mover, motivoDoBloqueio: mover.motivoDoBloqueio ?? semDestino },
        endereco: enderecoDosDocumentos(projetoId, { ...nestaTela, painel: "mover" }),
        enderecoDeVolta: enderecoDosDocumentos(projetoId, nestaTela),
        destinos,
      },
    }),
  };
}

function descreverPagina({ pagina, porPagina, total, linhas }: DocumentosListados): string {
  if (total <= porPagina || linhas.length === 0) return contarDocumentos(total);
  const primeira = (pagina - 1) * porPagina + 1;
  return `${NUMERO.format(primeira)} a ${NUMERO.format(primeira + linhas.length - 1)} de ${contarDocumentos(total)}`;
}

const OPCOES_DE_ORDEM = [
  { nome: "Código", ordem: "CODIGO", sentido: "CRESCENTE" },
  { nome: "Título", ordem: "TITULO", sentido: "CRESCENTE" },
  { nome: "Revisão mais alta", ordem: "REVISAO", sentido: "DECRESCENTE" },
  { nome: "Mais recentes", ordem: "DATA", sentido: "DECRESCENTE" },
  { nome: "Mais antigos", ordem: "DATA", sentido: "CRESCENTE" },
] as const;

const FILTROS_DE_PEDIDO: readonly { readonly nome: string; readonly pedido: SituacaoDoPedido | null }[] = [
  { nome: "Todos", pedido: null },
  { nome: "Esperando decisão", pedido: "PENDENTE" },
  { nome: "Devolvidos", pedido: "DEVOLVIDO" },
  { nome: "Sem pedido", pedido: "SEM_PEDIDO" },
];

/** O pedido na URL, se a pessoa pode usá-lo agora. O bloqueado continua atrás do botão, que diz o motivo. */
function abrirPainel(
  pedido: string | undefined,
  documentoId: string | undefined,
  { inspetor, pastaAberta, acesso }: Pick<TelaDeDocumentos, "inspetor" | "pastaAberta" | "acesso">,
): Painel | null {
  if (documentoId) return pedido === "mover" && inspetor?.mover?.estado.motivoDoBloqueio === null ? "mover" : null;
  const botao = pastaAberta?.barra.find(({ painel }) => painel === pedido);
  if (!botao || botao.estado.motivoDoBloqueio !== null || (botao.painel === "acesso" && !acesso)) return null;
  return botao.painel;
}

export function montarTela({ projetoId, listados, pedido, painel, acesso }: Consulta): TelaDeDocumentos {
  const { busca, ordem, sentido, pagina, porPagina, total, linhas } = listados;
  const lugar = lerLugar(listados);
  const { pedido: filtro, filtraPorPedido } = listados;
  const atual: EstadoDaTela = { lugar: lugar ?? {}, busca, pedido: filtro, ordem, sentido, pagina };
  const documentoId = pedido?.documentoId;
  const enderecoCom = (mudanca: EstadoDaTela) => enderecoDosDocumentos(projetoId, { ...atual, ...mudanca });
  // As contagens da árvore não são as da busca nem as do filtro: abrir uma pasta mostra tudo o que ela diz ter.
  const enderecoDaPasta = (destino: LugarDosDocumentos) => enderecoCom({ lugar: destino, busca: "", pedido: null, pagina: 1 });
  const emOrdem = (nova: OrdemDaLista): OrdemNaTela => {
    const mesma = nova === ordem;
    const invertido = mesma && sentido === "CRESCENTE" ? "DECRESCENTE" : "CRESCENTE";
    return {
      direcao: mesma ? (sentido === "CRESCENTE" ? "ascending" : "descending") : null,
      endereco: enderecoCom({ ordem: nova, sentido: invertido, pagina: 1, documentoId }),
    };
  };

  const mostradas = lugar ? linhas : [];
  const subpastas = lugar && !busca && !filtro ? listarSubpastas(listados, lugar, enderecoDaPasta) : [];
  const emTudo = lugar && ehTodoOProjeto(lugar) ? null : enderecoCom({ lugar: {}, pagina: 1 });
  const limpar = enderecoCom({ busca: "", pagina: 1 });
  const nomeDoFiltro = FILTROS_DE_PEDIDO.find(({ pedido: situacao }) => situacao === filtro)!.nome;
  const vazio = ((): Vazio | null => {
    if (!lugar) return { motivo: "NAO_ENCONTRADO", enderecoDeTudo: enderecoDosDocumentos(projetoId) };
    if (mostradas.length > 0) return null;
    if (total > 0) return { motivo: "PAGINA", primeira: enderecoCom({ pagina: 1 }) };
    if (filtro) return { motivo: "FILTRO", filtro: nomeDoFiltro, limpar: enderecoCom({ busca: "", pedido: null, pagina: 1 }) };
    if (busca) return { motivo: "BUSCA", busca: semInverterDirecao(busca), limpar, emTudo };
    if (subpastas.length > 0) return { motivo: "SO_SUBPASTAS" };
    return emTudo ? { motivo: "PASTA", enderecoDeTudo: emTudo } : { motivo: "PROJETO" };
  })();

  const pastaAberta = mostrarPastaAberta(listados, lugar, {
    enderecoDoPainel: (daPasta) => enderecoCom({ painel: daPasta }),
    enderecoDaPasta,
  });
  const paineis = {
    inspetor: pedido?.aberto ? mostrarInspetor(pedido.aberto, listados, atual, projetoId, pedido.preparadas) : null,
    ...(pastaAberta && { pastaAberta }),
    ...(acesso && { acesso: mostrarAcesso(acesso) }),
  };
  const naSubpasta = pastaAberta?.acoes.renomear && pastaAberta.lugar.pastaId;

  return {
    ...paineis,
    painel: abrirPainel(painel, documentoId, paineis),
    caminho: descreverCaminho(lugar, listados),
    pastas: montarArvore(listados, lugar, enderecoDaPasta),
    subpastas,
    emPastaDeEstado: lugar?.estado !== undefined,
    linhas: mostradas.map((linha) =>
      mostrarLinha(linha, lugar?.estado !== undefined, enderecoCom({ documentoId: linha.documentoId })),
    ),
    vazio,
    busca: busca && lugar ? { texto: semInverterDirecao(busca), limpar, emTudo } : null,
    ordens: { CODIGO: emOrdem("CODIGO"), TITULO: emOrdem("TITULO"), REVISAO: emOrdem("REVISAO"), DATA: emOrdem("DATA") },
    opcoesDeOrdem: OPCOES_DE_ORDEM.map((opcao) => ({
      nome: opcao.nome,
      endereco: enderecoCom({ ordem: opcao.ordem, sentido: opcao.sentido, pagina: 1 }),
      atual: opcao.ordem === ordem && opcao.sentido === sentido,
    })),
    ...(filtraPorPedido && {
      filtroDePedido: {
        opcoes: FILTROS_DE_PEDIDO.map(({ nome, pedido: situacao }) => ({
          nome,
          endereco: enderecoCom({ pedido: situacao, pagina: 1 }),
          atual: situacao === filtro,
        })),
        ...(filtro && lugar && { emVigor: { nome: nomeDoFiltro, limpar: enderecoCom({ pedido: null, pagina: 1 }) } }),
      },
    }),
    paginas: {
      resumo: lugar ? descreverPagina(listados) : contarDocumentos(0),
      anterior: lugar && pagina > 1 && mostradas.length > 0 ? enderecoCom({ pagina: pagina - 1 }) : null,
      proxima: lugar && pagina * porPagina < total ? enderecoCom({ pagina: pagina + 1 }) : null,
    },
    ...(listados.allowedActions.enviar.permitida && {
      enderecoDeEnviar: enderecoDeEnviar(projetoId, naSubpasta || undefined),
    }),
    documentoId: documentoId ?? null,
    semInspetor: enderecoCom({}),
  };
}

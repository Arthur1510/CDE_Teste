import type { Disciplina } from "@/core/domain/disciplina";
import {
  arquivosDaVersao,
  formatosNaAnterior,
  motivoDoCongelamento,
  motivoParaNaoRetomar,
  revisaoExibida,
  ultimaAtualizacao,
  vigenciaDaRevisao,
  type Arquivo,
  type EstadoDaRevisao,
  type FormatoNaAnterior,
  type Revisao,
  type Vigencia,
} from "@/core/domain/documento";
import { nomeParaDownload } from "@/core/domain/envio";
import { naoEncontrado } from "@/core/domain/erros";
import { descreverFase, FASES, type DescricaoDaFase } from "@/core/domain/fase";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import {
  allowedActionsDaRevisao,
  allowedActionsDoDocumento,
  allowedActionsDoFluxo,
  podeVerVersoesInternas,
  type AcaoDaRevisao,
  type AcaoDoDocumento,
  type AcaoDoFluxo,
  type AllowedActions,
} from "@/core/domain/policies";
import { situacaoDoPedido, type SituacaoDoPedido } from "@/core/domain/submissao";
import { estadosAlcancados } from "@/core/domain/visibilidade";
import type { DocumentoVisivel, RevisaoComVersoes } from "@/core/ports/documento-repository";
import { acessarDocumentos, type DocumentosAcessados } from "./acessar-documentos";
import type { Contexto } from "./contexto";
import { lerNomes, mostrarPedido, type PedidoExibido } from "./mostrar-decisao";

/** `nomeOriginal`: para quem não pode ver as versões, o oficial. O outro pode citar a revisão de que o arquivo saiu. */
export type ArquivoExibido = Pick<Arquivo, "id" | "formato" | "tamanho" | "nomeOriginal" | "criadoEm">;

export interface VersaoInterna {
  readonly numero: number;
  readonly atual: boolean;
  /** A do primeiro arquivo enviado nela. */
  readonly criadaEm: Date;
  /** Os textos dos arquivos enviados nela, sem repetir. Vazia se nenhum trouxe. */
  readonly oQueMudou: readonly string[];
  /** Também os formatos herdados das anteriores. */
  readonly arquivos: readonly ArquivoExibido[];
}

export interface RevisaoAberta extends Pick<Revisao, "id" | "numero" | "estado" | "codigo" | "titulo" | "ressalvas"> {
  readonly atualizadaEm: Date;
  /** Como `R02`. */
  readonly rxx: string;
  readonly vigencia: Vigencia | null;
  /** Os da versão atual, na ordem do catálogo. */
  readonly arquivos: readonly ArquivoExibido[];
  /** Da mais nova à mais antiga. Nulas para quem não pode saber que existem. */
  readonly versoesInternas: readonly VersaoInterna[] | null;
  /** Para "DWG: na R00": cada formato que falta nesta e a anterior mais próxima, entre as visíveis, que o tem. */
  readonly soNaAnterior: readonly (FormatoNaAnterior & { readonly rxx: string })[];
  /** O que mudou, do pedido aprovado: todos os que veem a revisão o leem. O de um pendente está só em `pedidos`. */
  readonly textoDoPedido: string | null;
  /** Nula fora do `WIP` e para quem não pode saber de pedidos. */
  readonly situacaoDoPedido: SituacaoDoPedido | null;
  /** Do mais novo ao mais antigo. Nulos para quem não pode saber que existem. */
  readonly pedidos: readonly PedidoExibido[] | null;
  readonly allowedActions: AllowedActions<AcaoDaRevisao | AcaoDoFluxo>;
}

export interface FaseDaPrancha {
  readonly fase: DescricaoDaFase;
  /** A do documento aberto. */
  readonly atual: boolean;
  readonly previstaNaDisciplina: boolean;
  readonly obraRecebe: boolean;
  /** Nulo tanto sem documento quanto com um que a pessoa não vê. */
  readonly documento: {
    readonly documentoId: string;
    /** Da mais nova à mais antiga. */
    readonly revisoes: readonly (Pick<Revisao, "numero" | "estado"> & { readonly rxx: string })[];
  } | null;
}

export interface DocumentoDaPessoa {
  readonly documentoId: string;
  readonly disciplina: Pick<Disciplina, "id" | "codigo" | "nome">;
  readonly fase: DescricaoDaFase;
  /** A da disciplina. Nula se ela está sem equipe. */
  readonly equipe: string | null;
  readonly pastaId: string | null;
  /** Os que a pessoa pode ver no projeto, estejam ou não neste documento. */
  readonly estados: readonly EstadoDaRevisao[];
  /** Só as que a pessoa vê, da mais nova à mais antiga. */
  readonly revisoes: readonly RevisaoAberta[];
  /** `numero` da que abre se a pessoa não escolheu outra. */
  readonly numeroExibido: number;
  /** Todas as do sistema, em ordem. */
  readonly fases: readonly FaseDaPrancha[];
  readonly allowedActions: AllowedActions<AcaoDoDocumento>;
}

export const mostrarArquivo = ({ id, formato, tamanho, nomeOriginal, criadoEm }: ArquivoExibido): ArquivoExibido => ({
  id,
  formato,
  tamanho,
  nomeOriginal,
  criadoEm,
});

const mostrarVersoes = ({ revisao: { versaoAtual }, arquivos }: RevisaoComVersoes): VersaoInterna[] =>
  Array.from({ length: versaoAtual }, (_, indice) => versaoAtual - indice).map((numero) => {
    const enviados = arquivos.filter(({ versaoInterna }) => versaoInterna === numero);
    return {
      numero,
      atual: numero === versaoAtual,
      criadaEm: new Date(Math.min(...enviados.map(({ criadoEm }) => criadoEm.getTime()))),
      oQueMudou: [...new Set(enviados.flatMap(({ oQueMudou }) => oQueMudou ?? []))],
      arquivos: arquivosDaVersao(arquivos, numero).map(mostrarArquivo),
    };
  });

export interface VersaoAberta {
  readonly revisao: RevisaoAberta;
  /** Nula para quem não pode saber que existem. */
  readonly versao: VersaoInterna | null;
  /** Os da versão. */
  readonly arquivos: readonly ArquivoExibido[];
}

/**
 * A pedida na URL, como `R02` e o número da versão. Sem a revisão, a que o documento exibe; sem a versão, a atual. Nula
 * se não existe para esta pessoa: quem não pode ver as versões recebe o mesmo por qualquer número.
 */
export function abrirVersao(
  { revisoes, numeroExibido }: Pick<DocumentoDaPessoa, "revisoes" | "numeroExibido">,
  { rxx, versao: pedida }: { readonly rxx?: string; readonly versao?: number },
): VersaoAberta | null {
  const revisao = revisoes.find((uma) => (rxx ? uma.rxx === rxx : uma.numero === numeroExibido));
  if (!revisao) return null;
  const versao =
    revisao.versoesInternas?.find(({ numero, atual }) => (pedida === undefined ? atual : numero === pedida)) ?? null;
  if (pedida !== undefined && !versao) return null;
  return { revisao, versao, arquivos: versao?.arquivos ?? revisao.arquivos };
}

const mostrarFases = (
  { estrutura }: DocumentosAcessados,
  { fase: atual, disciplinaId }: DocumentoVisivel["documento"],
  visiveis: readonly DocumentoVisivel[],
): FaseDaPrancha[] =>
  FASES.map((fase) => {
    const visivel = visiveis.find(({ documento }) => documento.fase === fase);
    return {
      fase: descreverFase(fase),
      atual: fase === atual,
      previstaNaDisciplina: estrutura.fasesPorDisciplina[disciplinaId]?.includes(fase) ?? false,
      obraRecebe: estrutura.fasesDaObra.includes(fase),
      documento: visivel
        ? {
            documentoId: visivel.documento.id,
            revisoes: visivel.revisoes.map(({ numero, estado }) => ({ numero, estado, rxx: codigoDaRevisao(numero) })),
          }
        : null,
    };
  });

/** Serve à página do documento, ao inspetor e a Fases e estados. Só lê: abrir a prancha é de `abrirPrancha`. */
export const abrirDocumento = (
  contexto: Contexto,
  dados: { projetoId: string; documentoId: string },
): Promise<DocumentoDaPessoa> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos, projetos } = repositorios;
    const acessado = await acessarDocumentos(repositorios, contexto, dados.projetoId);
    const { projeto, acesso, escopo, disciplinas } = acessado;
    const aberto = await documentos.abrir(escopo, dados.documentoId);
    if (!aberto) throw naoEncontrado();

    const { documento, revisoes } = aberto;
    const disciplina = disciplinas.find(({ id }) => id === documento.disciplinaId)!;
    const comVersoes = podeVerVersoesInternas(acesso, disciplina)
      ? await documentos.versoesInternas(escopo, documento.id)
      : null;
    // Quem pode retomar vê todas as revisões. Aos demais a política já nega, sem depender destas.
    const circuladas = comVersoes?.map(({ revisao }) => revisao) ?? [];
    const comPedidos = comVersoes?.map(({ revisao: { numero }, submissoes }) => ({ numero, submissoes })) ?? [];
    const nomes = await lerNomes(repositorios, comVersoes ?? []);
    const equipes = await projetos.equipes(projeto.id);
    return {
      documentoId: documento.id,
      disciplina: { id: disciplina.id, codigo: disciplina.codigo, nome: disciplina.nome },
      fase: descreverFase(documento.fase),
      equipe: equipes.find(({ id }) => id === disciplina.equipeId)?.nome ?? null,
      pastaId: documento.pastaId,
      estados: estadosAlcancados(escopo),
      revisoes: revisoes.map((revisao) => {
        const versoes = comVersoes?.find((lida) => lida.revisao.id === revisao.id);
        const pedido = versoes ? situacaoDoPedido(versoes.revisao, versoes.submissoes) : null;
        const motivo = motivoParaNaoRetomar(revisao, circuladas);
        return {
          id: revisao.id,
          numero: revisao.numero,
          rxx: codigoDaRevisao(revisao.numero),
          estado: revisao.estado,
          codigo: revisao.codigo,
          titulo: revisao.titulo,
          atualizadaEm: ultimaAtualizacao(revisao, revisao.arquivos),
          vigencia: vigenciaDaRevisao(revisao, revisoes),
          arquivos: revisao.arquivos.map((arquivo) =>
            mostrarArquivo(versoes ? arquivo : { ...arquivo, nomeOriginal: nomeParaDownload({ ...revisao, formato: arquivo.formato }) }),
          ),
          versoesInternas: versoes ? mostrarVersoes(versoes) : null,
          soNaAnterior: formatosNaAnterior(revisao, revisoes).map(({ formato, numero }) => ({
            formato,
            numero,
            rxx: codigoDaRevisao(numero),
          })),
          ressalvas: revisao.ressalvas,
          textoDoPedido: revisao.textoDoPedido,
          situacaoDoPedido: pedido,
          pedidos: versoes?.submissoes.map((submissao) => mostrarPedido(submissao, revisao, nomes)) ?? null,
          allowedActions: {
            ...allowedActionsDaRevisao(acesso, disciplina, motivo, motivoDoCongelamento(comPedidos, "RETOMAR")),
            ...allowedActionsDoFluxo(acesso, disciplina, { estado: revisao.estado, pedido }),
          },
        };
      }),
      // Só com arquivadas visíveis, nenhuma representa o documento na lista, mas ele ainda pode ser aberto.
      numeroExibido: (revisaoExibida(revisoes) ?? revisoes[0]).numero,
      fases: mostrarFases(acessado, documento, await documentos.fasesDaPrancha(escopo, documento.chavePrancha)),
      allowedActions: allowedActionsDoDocumento(acesso, disciplina, motivoDoCongelamento(comPedidos, "ENVIAR")),
    };
  });

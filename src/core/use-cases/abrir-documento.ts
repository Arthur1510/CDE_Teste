import {
  estaEmAberto,
  estaVencido,
  type PosicaoNaPrancha,
  type PrioridadeDoApontamento,
  type StatusDoApontamento,
  type VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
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
  allowedActionsDoApontamento,
  allowedActionsDoDocumento,
  allowedActionsDoFluxo,
  podeCriarApontamento,
  podeVerApontamentos,
  podeVerVersoesInternas,
  vinculoAtivo,
  type AcaoDaRevisao,
  type AcaoDoApontamento,
  type AcaoDoDocumento,
  type AcaoDoFluxo,
  type AllowedActions,
} from "@/core/domain/policies";
import { situacaoDoPedido, type SituacaoDoPedido } from "@/core/domain/submissao";
import { escopoDeApontamentos, estadosAlcancados } from "@/core/domain/visibilidade";
import type { RelacaoComDocumento } from "@/core/ports/apontamento-repository";
import type { DocumentoVisivel, RevisaoComVersoes } from "@/core/ports/documento-repository";
import { carregarResumoDeRevisoes, filtrarPosicaoParaLeitor } from "./acessar-apontamentos";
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

export interface ApontamentoNoDocumento {
  readonly id: string;
  readonly disciplinaId: string;
  readonly documentoId: string | null;
  readonly revisaoId: string | null;
  readonly revisaoOrigemRxx: string | null;
  readonly documentoOrigemCodigo: string | null;
  readonly relacao: RelacaoComDocumento;
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly equipesVisiveis: readonly { readonly id: string; readonly nome: string }[];
  readonly titulo: string;
  readonly pavimento: string;
  readonly local: string | null;
  readonly prioridade: PrioridadeDoApontamento;
  readonly status: StatusDoApontamento;
  readonly prazo: string;
  readonly estaEmAberto: boolean;
  readonly estaVencido: boolean;
  readonly responsavel: { readonly id: string; readonly nome: string };
  readonly autor: { readonly id: string; readonly nome: string };
  /** Filtrada por `podeVerPosicaoNaPrancha`: nula se o leitor não vê a revisão ou a versão interna do arquivo. */
  readonly posicao: PosicaoNaPrancha | null;
  readonly totalComentarios: number;
  readonly totalImagens: number;
  readonly allowedActions: AllowedActions<AcaoDoApontamento>;
}

export interface DocumentoDaPessoa {
  readonly documentoId: string;
  readonly disciplina: Pick<Disciplina, "id" | "codigo" | "nome"> & { readonly equipeId?: string | null };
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
  /** Apontamentos visíveis ligados a este documento; nulo para OBRA e LEITOR. */
  readonly apontamentos: readonly ApontamentoNoDocumento[] | null;
  /** IDs das revisões deste documento em que o ator pode criar um apontamento. */
  readonly revisoesParaCriarApontamento?: readonly string[];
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
    const { documentos, projetos, apontamentos: repoApontamentos } = repositorios;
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
    const equipes = await projetos.equipes(projeto.id);
    const equipePorId = new Map(equipes.map((equipe) => [equipe.id, equipe]));
    const disciplinaPorId = new Map(disciplinas.map((item) => [item.id, item]));

    const apontamentosBrutos = podeVerApontamentos(acesso)
      ? await repoApontamentos.doDocumento(escopoDeApontamentos(vinculoAtivo(acesso)!, disciplinas), documento.id)
      : null;

    const nomesExtras =
      apontamentosBrutos?.flatMap(({ apontamento }) => [apontamento.responsavelId, apontamento.autorId]) ?? [];
    const nomes = await lerNomes(repositorios, comVersoes ?? [], nomesExtras);

    let apontamentosExibidos: ApontamentoNoDocumento[] | null = null;
    if (apontamentosBrutos !== null) {
      const origemDocIds = [
        ...new Set(
          apontamentosBrutos
            .map(({ apontamento }) => apontamento.documentoId)
            .filter((id): id is string => id !== null),
        ),
      ];
      const revisoesPorDoc = await carregarResumoDeRevisoes(repositorios, origemDocIds);

      apontamentosExibidos = await Promise.all(
        apontamentosBrutos.map(async ({ apontamento, relacao, totalComentarios, totalImagens }) => {
          const disciplinaDoApont = disciplinaPorId.get(apontamento.disciplinaId)!;
          const revisaoOrigem =
            apontamento.documentoId !== null && apontamento.revisaoId !== null
              ? (revisoesPorDoc
                  .get(apontamento.documentoId)
                  ?.find(({ id }) => id === apontamento.revisaoId) ?? null)
              : null;
          const posicao =
            relacao === "ORIGEM"
              ? await filtrarPosicaoParaLeitor(repositorios, escopo, acesso, disciplinas, apontamento)
              : null;
          return {
            id: apontamento.id,
            disciplinaId: apontamento.disciplinaId,
            documentoId: apontamento.documentoId,
            revisaoId: apontamento.revisaoId,
            revisaoOrigemRxx: revisaoOrigem ? codigoDaRevisao(revisaoOrigem.numero) : null,
            documentoOrigemCodigo: revisaoOrigem?.codigo ?? null,
            relacao,
            visibilidade: apontamento.visibilidade,
            equipesVisiveis: apontamento.equipesVisiveisIds
              .map((id) => equipePorId.get(id))
              .filter((equipe): equipe is NonNullable<typeof equipe> => Boolean(equipe))
              .map(({ id, nome }) => ({ id, nome })),
            titulo: apontamento.titulo,
            pavimento: apontamento.pavimento,
            local: apontamento.local,
            prioridade: apontamento.prioridade,
            status: apontamento.status,
            prazo: apontamento.prazo,
            estaEmAberto: estaEmAberto(apontamento),
            estaVencido: estaVencido(apontamento, contexto.agora),
            responsavel: {
              id: apontamento.responsavelId,
              nome: nomes.get(apontamento.responsavelId) ?? "Responsável",
            },
            autor: {
              id: apontamento.autorId,
              nome: nomes.get(apontamento.autorId) ?? "Autor",
            },
            posicao,
            totalComentarios,
            totalImagens,
            allowedActions: allowedActionsDoApontamento(
              acesso,
              apontamento,
              disciplinaDoApont,
              revisaoOrigem?.estado ?? null,
            ),
          };
        }),
      );
    }

    return {
      documentoId: documento.id,
      disciplina: { id: disciplina.id, codigo: disciplina.codigo, nome: disciplina.nome, equipeId: disciplina.equipeId },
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
      apontamentos: apontamentosExibidos,
      ...(apontamentosExibidos !== null && {
        revisoesParaCriarApontamento: revisoes
          .filter((revisao) => podeCriarApontamento(acesso, disciplina, revisao.estado))
          .map(({ id }) => id),
      }),
      allowedActions: allowedActionsDoDocumento(acesso, disciplina, motivoDoCongelamento(comPedidos, "ENVIAR")),
    };
  });

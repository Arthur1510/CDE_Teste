import {
  estaEmAberto,
  estaVencido,
  type FormatoDeImagem,
  type PosicaoNaPrancha,
  type PrioridadeDoApontamento,
  type StatusDoApontamento,
  type VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import { revisaoExibida, type EstadoDaRevisao } from "@/core/domain/documento";
import { naoEncontrado } from "@/core/domain/erros";
import { descreverFase, type DescricaoDaFase } from "@/core/domain/fase";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import {
  allowedActionsDoApontamento,
  type AcaoDoApontamento,
  type AllowedActions,
} from "@/core/domain/policies";
import type { IStorageGateway } from "@/core/ports/storage-gateway";
import {
  acessarApontamentos,
  carregarDocumentoRelacionadoVisivel,
  carregarResumoDeRevisoes,
  filtrarPosicaoParaLeitor,
  montarEscopoDeDocumentos,
  type DocumentoRelacionadoVisivel,
} from "./acessar-apontamentos";
import type { Contexto } from "./contexto";
import { VALIDADE_DO_DOWNLOAD_EM_SEGUNDOS } from "./emitir-download";

export interface ContextoDeLeituraDeApontamento extends Contexto {
  readonly armazenamento?: IStorageGateway | null;
}

export interface ComentarioExibido {
  readonly id: string;
  readonly autorId: string;
  readonly autorNome: string;
  readonly texto: string;
  readonly criadoEm: Date;
}

export interface ImagemExibida {
  readonly id: string;
  readonly formato: FormatoDeImagem;
  readonly tamanho: number;
  readonly nomeOriginal: string;
  readonly autorId: string;
  readonly autorNome: string;
  readonly criadoEm: Date;
  /** URL assinada de leitura; só emitida após conferir `escopoDeApontamentos`. Nula se o storage não está disponível. */
  readonly url: string | null;
}

export interface ApontamentoAberto {
  readonly id: string;
  readonly projetoId: string;
  readonly disciplina: {
    readonly id: string;
    readonly codigo: string;
    readonly nome: string;
    readonly equipeId: string | null;
    readonly equipeNome: string | null;
  };
  readonly documentoId: string | null;
  readonly revisaoId: string | null;
  readonly prancha: {
    readonly documentoId: string;
    readonly revisaoId: string;
    readonly codigo: string;
    readonly titulo: string;
    readonly rxx: string;
    readonly estadoDaRevisao: EstadoDaRevisao;
  } | null;
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly equipesVisiveis: readonly { readonly id: string; readonly nome: string }[];
  readonly titulo: string;
  readonly descricao: string | null;
  readonly pavimento: string;
  readonly local: string | null;
  readonly prioridade: PrioridadeDoApontamento;
  readonly status: StatusDoApontamento;
  readonly prazo: string;
  readonly estaEmAberto: boolean;
  readonly estaVencido: boolean;
  readonly responsavel: { readonly id: string; readonly nome: string };
  readonly autor: { readonly id: string; readonly nome: string };
  /** Nula se não há marca ou se o leitor não pode ver a revisão de origem ou a versão interna do arquivo. */
  readonly posicao: PosicaoNaPrancha | null;
  /** Nulo se não há documento relacionado ou se o leitor não pode ver nenhuma revisão dele. */
  readonly documentoRelacionado: DocumentoRelacionadoVisivel | null;
  readonly resolvidoNaRevisao: {
    readonly revisaoId: string;
    readonly rxx: string;
    readonly codigo: string;
  } | null;
  readonly propagadoParaDocumentos: readonly {
    readonly documentoId: string;
    readonly fase: DescricaoDaFase;
    readonly codigo: string;
    readonly titulo: string;
  }[];
  readonly comentarios: readonly ComentarioExibido[];
  readonly imagens: readonly ImagemExibida[];
  readonly criadoEm: Date;
  readonly atualizadoEm: Date;
  readonly allowedActions: AllowedActions<AcaoDoApontamento>;
}

/** Detalhe completo de um apontamento, filtrando posição, documento relacionado e emitindo URLs assinadas após o escopo. */
export async function abrirApontamento(
  contexto: ContextoDeLeituraDeApontamento,
  dados: { readonly projetoId: string; readonly apontamentoId: string },
): Promise<ApontamentoAberto> {
  const lido = await contexto.unitOfWork.run(async (repositorios) => {
    const { projetos, documentos, apontamentos, usuarios } = repositorios;
    const { projeto, acesso, escopo, disciplinas } = await acessarApontamentos(
      repositorios,
      contexto,
      dados.projetoId,
    );

    const detalhe = await apontamentos.abrir(escopo, dados.apontamentoId);
    if (!detalhe) throw naoEncontrado();
    const { apontamento, comentarios, imagens, propagadoParaDocumentosIds } = detalhe;
    const disciplina = disciplinas.find(({ id }) => id === apontamento.disciplinaId)!;

    const [equipes, escopoDoc] = await Promise.all([
      projetos.equipes(projeto.id),
      montarEscopoDeDocumentos(repositorios, contexto, acesso, disciplinas),
    ]);
    const equipePorId = new Map(equipes.map((equipe) => [equipe.id, equipe]));

    const revisoesDoDocumento =
      apontamento.documentoId !== null
        ? ((await carregarResumoDeRevisoes(repositorios, [apontamento.documentoId])).get(apontamento.documentoId) ?? [])
        : [];
    const revisaoOrigem =
      apontamento.revisaoId !== null
        ? (revisoesDoDocumento.find(({ id }) => id === apontamento.revisaoId) ?? null)
        : null;
    const revisaoResolucao =
      apontamento.resolvidoNaRevisaoId !== null
        ? (revisoesDoDocumento.find(({ id }) => id === apontamento.resolvidoNaRevisaoId) ?? null)
        : null;

    const [posicao, documentoRelacionado] = await Promise.all([
      filtrarPosicaoParaLeitor(repositorios, escopoDoc, acesso, disciplinas, apontamento),
      carregarDocumentoRelacionadoVisivel(repositorios, escopoDoc, apontamento.documentoRelacionadoId),
    ]);

    const propagadoParaDocumentos = (
      await Promise.all(
        propagadoParaDocumentosIds.map(async (documentoId) => {
          const aberto = await documentos.abrir(escopoDoc, documentoId);
          if (!aberto || aberto.revisoes.length === 0) return null;
          const exibida = revisaoExibida(aberto.revisoes) ?? aberto.revisoes[0];
          return {
            documentoId: aberto.documento.id,
            fase: descreverFase(aberto.documento.fase),
            codigo: exibida.codigo,
            titulo: exibida.titulo,
          };
        }),
      )
    ).filter((item): item is NonNullable<typeof item> => item !== null);

    const pessoaIds = [
      ...new Set([
        apontamento.responsavelId,
        apontamento.autorId,
        ...comentarios.map(({ autorId }) => autorId),
        ...imagens.map(({ autorId }) => autorId),
      ]),
    ];
    const nomes = await usuarios.nomes(pessoaIds);

    return {
      base: {
        id: apontamento.id,
        projetoId: apontamento.projetoId,
        disciplina: {
          id: disciplina.id,
          codigo: disciplina.codigo,
          nome: disciplina.nome,
          equipeId: disciplina.equipeId,
          equipeNome: disciplina.equipeId ? (equipePorId.get(disciplina.equipeId)?.nome ?? null) : null,
        },
        documentoId: apontamento.documentoId,
        revisaoId: apontamento.revisaoId,
        prancha:
          apontamento.documentoId !== null && apontamento.revisaoId !== null && revisaoOrigem !== null
            ? {
                documentoId: apontamento.documentoId,
                revisaoId: apontamento.revisaoId,
                codigo: revisaoOrigem.codigo,
                titulo: revisaoOrigem.titulo,
                rxx: codigoDaRevisao(revisaoOrigem.numero),
                estadoDaRevisao: revisaoOrigem.estado,
              }
            : null,
        visibilidade: apontamento.visibilidade,
        equipesVisiveis: apontamento.equipesVisiveisIds
          .map((id) => equipePorId.get(id))
          .filter((equipe): equipe is NonNullable<typeof equipe> => Boolean(equipe))
          .map(({ id, nome }) => ({ id, nome })),
        titulo: apontamento.titulo,
        descricao: apontamento.descricao,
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
        documentoRelacionado,
        resolvidoNaRevisao: revisaoResolucao
          ? {
              revisaoId: revisaoResolucao.id,
              rxx: codigoDaRevisao(revisaoResolucao.numero),
              codigo: revisaoResolucao.codigo,
            }
          : null,
        propagadoParaDocumentos,
        comentarios: comentarios.map((comentario) => ({
          id: comentario.id,
          autorId: comentario.autorId,
          autorNome: nomes.get(comentario.autorId) ?? "Usuário",
          texto: comentario.texto,
          criadoEm: comentario.criadoEm,
        })),
        criadoEm: apontamento.criadoEm,
        atualizadoEm: apontamento.atualizadoEm,
        allowedActions: allowedActionsDoApontamento(acesso, apontamento, disciplina, revisaoOrigem?.estado ?? null),
      },
      imagens: imagens.map((imagem) => ({
        imagem,
        autorNome: nomes.get(imagem.autorId) ?? "Usuário",
      })),
    };
  });

  // URLs assinadas sempre fora da transação do banco, e somente após `escopoDeApontamentos` liberar o apontamento.
  const armazenamento = contexto.armazenamento ?? null;
  const imagens: ImagemExibida[] = await Promise.all(
    lido.imagens.map(async ({ imagem, autorNome }) => ({
      id: imagem.id,
      formato: imagem.formato,
      tamanho: imagem.tamanho,
      nomeOriginal: imagem.nomeOriginal,
      autorId: imagem.autorId,
      autorNome,
      criadoEm: imagem.criadoEm,
      url: armazenamento
        ? await armazenamento.createDownloadUrl(imagem.chaveStorage, VALIDADE_DO_DOWNLOAD_EM_SEGUNDOS)
        : null,
    })),
  );

  return { ...lido.base, imagens };
}

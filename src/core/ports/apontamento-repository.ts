import type {
  ApontamentoDeProjeto,
  ComentarioDeApontamento,
  EnvioDeImagem,
  ImagemDeApontamento,
  PrioridadeDoApontamento,
  StatusDoApontamento,
  VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import type { DestinoDeApontamentoNoPedido } from "@/core/domain/submissao";
import type { EscopoDeApontamentos } from "@/core/domain/visibilidade";
import type { ChaveDefinitiva } from "./storage-gateway";

export type FiltroDeStatusDoApontamento = "EM_ABERTO" | "VENCIDOS" | "TODOS" | StatusDoApontamento;

export type FiltroDeVinculoPrancha = "TODOS" | "COM_PRANCHA" | "AVULSO";

export const ORDENS_DE_APONTAMENTOS = ["PRAZO", "PRIORIDADE", "CRIADO_EM", "STATUS", "TITULO"] as const;
export type OrdemDeApontamentos = (typeof ORDENS_DE_APONTAMENTOS)[number];

export interface FiltrosDeApontamentos {
  readonly status?: FiltroDeStatusDoApontamento;
  readonly disciplinaId?: string;
  readonly prioridade?: PrioridadeDoApontamento;
  readonly responsavelId?: string;
  readonly visibilidade?: VisibilidadeDoApontamento;
  readonly vinculo?: FiltroDeVinculoPrancha;
  /** Encontra apontamentos cuja origem, fase seguinte ou documento relacionado seja este documento. */
  readonly documentoId?: string;
  /** Parte do título, descrição, pavimento ou local, sem diferenciar maiúsculas. */
  readonly busca?: string;
  /** Dia de Brasília (`AAAA-MM-DD`), usado quando `status === "VENCIDOS"`. */
  readonly hoje?: string;
}

export interface PaginaPedidaDeApontamentos {
  readonly ordem: OrdemDeApontamentos;
  readonly sentido: "CRESCENTE" | "DECRESCENTE";
  /** A partir de 1. */
  readonly pagina: number;
  readonly porPagina: number;
}

export interface ApontamentoResumo {
  readonly apontamento: ApontamentoDeProjeto;
  readonly totalComentarios: number;
  readonly totalImagens: number;
  /** Chave no storage da primeira imagem anexada (mais antiga), para miniatura nos cards. */
  readonly primeiraImagemChave?: ChaveDefinitiva | null;
}

export interface PaginaDeApontamentos {
  readonly total: number;
  readonly itens: readonly ApontamentoResumo[];
}

export interface ApontamentoDetalhado {
  readonly apontamento: ApontamentoDeProjeto;
  readonly comentarios: readonly ComentarioDeApontamento[];
  readonly imagens: readonly ImagemDeApontamento[];
  readonly propagadoParaDocumentosIds: readonly string[];
}

export type RelacaoComDocumento = "ORIGEM" | "FASE_SEGUINTE" | "RELACIONADO";

export interface ApontamentoDoDocumento {
  readonly apontamento: ApontamentoDeProjeto;
  readonly relacao: RelacaoComDocumento;
  readonly totalComentarios: number;
  readonly totalImagens: number;
}

/**
 * Leituras sem escopo usadas apenas para decisões internas (propagação de fase em `confirmarEnvio`,
 * aplicação atômica de destinos em `aprovarPedido` e cálculo global de espaço).
 */
export interface LeiturasSemEscopoDeApontamentos {
  /** Todos os apontamentos `PROJETO` não `ENCERRADO` ligados ao documento (origem ou fase seguinte). */
  emAbertoDoDocumento(documentoId: string): Promise<ApontamentoDeProjeto[]>;
  /** Mesma consulta em lote para vários documentos. */
  emAbertoDosDocumentos(documentoIds: readonly string[]): Promise<ReadonlyMap<string, readonly ApontamentoDeProjeto[]>>;
  /** Apontamentos `PROJETO` do projeto pelos IDs informados. */
  porIds(projetoId: string, ids: readonly string[]): Promise<ApontamentoDeProjeto[]>;
  /** Em bytes, de todos os projetos: imagens gravadas e reservas ainda válidas em `agora`. */
  espacoDeImagensEmUso(agora: Date): Promise<number>;
}

export interface IApontamentoRepository {
  readonly semEscopo: LeiturasSemEscopoDeApontamentos;

  /** A ordem nunca empata: páginas não repetem nem pulam itens. */
  listar(
    escopo: EscopoDeApontamentos,
    filtros: FiltrosDeApontamentos,
    pagina: PaginaPedidaDeApontamentos,
  ): Promise<PaginaDeApontamentos>;

  /** Nulo se não existe ou está fora do escopo (ou `id` malformado). */
  abrir(escopo: EscopoDeApontamentos, apontamentoId: string): Promise<ApontamentoDetalhado | null>;

  /** Todos os apontamentos visíveis ligados ao documento por origem, fase seguinte ou documento relacionado. */
  doDocumento(escopo: EscopoDeApontamentos, documentoId: string): Promise<ApontamentoDoDocumento[]>;

  /** Apontamentos `PROJETO` visíveis e não `ENCERRADO` do documento (origem ou fase seguinte). */
  emAbertoDoDocumento(escopo: EscopoDeApontamentos, documentoId: string): Promise<ApontamentoDeProjeto[]>;

  /** Insere ou atualiza pelo `id` e sincroniza `apontamento_equipe_visivel`. */
  salvar(apontamento: ApontamentoDeProjeto): Promise<void>;

  /** Só acrescenta: o banco recusa editar ou apagar comentários. */
  acrescentarComentario(comentario: ComentarioDeApontamento): Promise<void>;

  /** Nulo se é de outra pessoa ou se o `id` é malformado. */
  envioImagemDoAutor(autorId: string, envioId: string): Promise<EnvioDeImagem | null>;

  /** Insere ou atualiza pelo `id`. Só a situação, o motivo, a imagem e a validade mudam. */
  salvarEnvioImagem(envio: EnvioDeImagem): Promise<void>;

  /** Trava a linha do envio de imagem com `FOR UPDATE`. */
  bloquearEnvioImagem(envio: Pick<EnvioDeImagem, "id">): Promise<EnvioDeImagem>;

  acrescentarImagem(imagem: ImagemDeApontamento): Promise<void>;

  /** Remove e retorna a imagem se existir no apontamento do projeto; nulo caso contrário. */
  removerImagem(projetoId: string, apontamentoId: string, imagemId: string): Promise<ImagemDeApontamento | null>;

  /** Registra propagação dos apontamentos para o documento da fase seguinte (idempotente). */
  seguirParaFase(
    projetoId: string,
    apontamentoIds: readonly string[],
    documentoDestinoId: string,
    criadoEm: Date,
  ): Promise<void>;

  /** Pavimentos distintos usados apenas nos apontamentos visíveis pelo escopo. */
  pavimentosUsados(escopo: EscopoDeApontamentos): Promise<string[]>;

  /**
   * Contador do menu para a pessoa no projeto:
   * `ABERTO`/`EM_ANDAMENTO` sob sua responsabilidade + `RESOLVIDO` criados por ela, dentro do escopo.
   */
  contarPendentes(escopo: EscopoDeApontamentos, usuarioId: string): Promise<number>;

  /** Mesmo contador agrupado por `projetoId` (para `Meus projetos`). */
  contarPendentesPorProjeto(
    escopos: readonly EscopoDeApontamentos[],
    usuarioId: string,
  ): Promise<ReadonlyMap<string, number>>;

  /** Grava os destinos agendados de um pedido de aprovação ainda `PENDENTE`. */
  salvarDestinosDoPedido(
    projetoId: string,
    submissaoId: string,
    destinos: readonly DestinoDeApontamentoNoPedido[],
  ): Promise<void>;

  destinosDoPedido(submissaoId: string): Promise<DestinoDeApontamentoNoPedido[]>;

  destinosDosPedidos(
    submissaoIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly DestinoDeApontamentoNoPedido[]>>;

  /** Em bytes, de todos os projetos: imagens gravadas e reservas ainda válidas em `agora`. */
  espacoDeImagensEmUso(agora: Date): Promise<number>;
}

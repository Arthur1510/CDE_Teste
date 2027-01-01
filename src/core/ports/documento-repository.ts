import type { Arquivo, Documento, EstadoDaRevisao, Revisao } from "@/core/domain/documento";
import type { ContextoDaConferencia, Envio, PranchaNaFase } from "@/core/domain/envio";
import type { FaseComDocumentos } from "@/core/domain/estrutura-pastas";
import type { ArquivoDoDocumento } from "@/core/domain/eventos";
import type { Fase } from "@/core/domain/fase";
import type { Formato } from "@/core/domain/formato";
import type { DocumentoNoLugar } from "@/core/domain/mudanca-de-acesso";
import type { Pasta } from "@/core/domain/pasta";
import type { SituacaoDoPedido, Submissao } from "@/core/domain/submissao";
import type { EscopoDeVisibilidade } from "@/core/domain/visibilidade";

/** Sem a versão interna e sem dizer se já circulou: quem vê o WIP por uma liberação não pode receber nenhuma das duas. */
export type RevisaoVisivel = Omit<Revisao, "versaoAtual" | "compartilhadaEm" | "publicadaEm" | "publicadaPor"> & {
  /** O que mudou, do pedido aprovado. Nulo também se há um que espera decisão ou foi devolvido: ainda não é público. */
  readonly textoDoPedido: string | null;
};

/** O de cada formato na versão atual. */
export type ArquivoVisivel = Omit<Arquivo, "versaoInterna" | "chaveStorage" | "oQueMudou">;

/** Com ao menos uma revisão, da mais nova à mais antiga. */
export interface DocumentoVisivel {
  readonly documento: Documento;
  readonly revisoes: readonly RevisaoVisivel[];
}

export interface DocumentoAberto extends DocumentoVisivel {
  readonly revisoes: readonly (RevisaoVisivel & { readonly arquivos: readonly ArquivoVisivel[] })[];
}

export interface FiltrosDaLista {
  /** A pasta de estado aberta. Ausente: "Todos os documentos". */
  readonly estado?: EstadoDaRevisao;
  readonly disciplinaId?: string;
  readonly fase?: Fase;
  /** Só o que está direto em uma delas; nula é o solto na fase. Ausente: qualquer lugar. Vazia: nenhum. */
  readonly pastas?: readonly (string | null)[];
  /** Parte do código ou do título da revisão exibida, sem diferenciar maiúsculas. Em branco não filtra. */
  readonly busca?: string;
  /**
   * Só os documentos com uma revisão em `WIP` nesta situação, representados por ela. `disciplinas`: aquelas em que a
   * pessoa `podeVerVersoesInternas`. Nas demais nada aparece, porque o filtro revelaria o pedido.
   */
  readonly pedido?: { readonly situacao: SituacaoDoPedido; readonly disciplinas: readonly string[] };
}

/** `DATA` é a da criação da revisão exibida. */
export const ORDENS_DA_LISTA = ["CODIGO", "TITULO", "REVISAO", "DATA"] as const;
export type OrdemDaLista = (typeof ORDENS_DA_LISTA)[number];

export interface PaginaPedida {
  readonly ordem: OrdemDaLista;
  readonly sentido: "CRESCENTE" | "DECRESCENTE";
  /** A partir de 1. */
  readonly pagina: number;
  readonly porPagina: number;
}

export interface LinhaDaLista {
  readonly documento: Documento;
  /** A de `revisaoExibida`, escolhida entre as visíveis. */
  readonly exibida: RevisaoVisivel;
  /** Da exibida. Só para quem `podeVerVersoesInternas`. */
  readonly versaoAtual: number;
  /** A de `ultimaAtualizacao`. */
  readonly atualizadaEm: Date;
  /** Os da versão atual da exibida, na ordem do catálogo. */
  readonly formatos: readonly Formato[];
  /** Todas as do documento que a pessoa vê, da mais nova à mais antiga, para `wipMaisNovo` e `vigenciaDaRevisao`. */
  readonly visiveis: readonly Pick<Revisao, "numero" | "estado">[];
  /** As mesmas, com os pedidos. Só para quem `podeVerVersoesInternas`. */
  readonly comPedidos: readonly (Pick<Revisao, "numero" | "estado" | "versaoAtual"> & {
    readonly submissoes: readonly Submissao[];
  })[];
}

export interface PaginaDaLista {
  /** De todas as páginas. */
  readonly total: number;
  /** Vazia depois da última página. */
  readonly linhas: readonly LinhaDaLista[];
}

/** Só o que está direto no lugar, sem as subpastas. */
export interface ContagemDoLugar extends Pick<Documento, "disciplinaId" | "fase" | "pastaId"> {
  /** Os de "Todos os documentos". Não é a soma dos estados: um documento pode estar em vários. */
  readonly todos: number;
  readonly porEstado: Readonly<Record<EstadoDaRevisao, number>>;
}

export interface ArvoreVisivel {
  /** Só lugares com algo visível. */
  readonly contagens: readonly ContagemDoLugar[];
  /** Com algo visível nelas ou dentro delas, e as de `vaziasDe`. */
  readonly pastas: readonly Pasta[];
}

/** `daVersaoAtual` falso: só para quem `podeVerVersoesInternas`. */
export interface ArquivoAlcancado extends ArquivoDoDocumento {
  readonly daVersaoAtual: boolean;
}

/** `arquivos`: os de todas as versões internas. */
export interface RevisaoComVersoes {
  readonly revisao: Revisao;
  readonly arquivos: readonly Arquivo[];
}

/** `submissoes`: todas, da mais nova à mais antiga. Revelam o pedido: só para quem `podeVerVersoesInternas`. */
export interface RevisaoComSubmissoes extends RevisaoComVersoes {
  readonly submissoes: readonly Submissao[];
}

/** Aprovar ou devolver um pedido, ou publicar uma compartilhada. */
export type TipoDeDecisao = "PEDIDO" | "PUBLICACAO";

export interface FilaPedida extends Pick<PaginaPedida, "pagina" | "porPagina"> {
  readonly tipo: TipoDeDecisao;
  readonly disciplinaId?: string;
}

export interface RevisaoADecidir {
  readonly documento: Documento;
  readonly revisaoId: string;
  /** Todas as visíveis do documento, da mais nova à mais antiga. */
  readonly revisoes: readonly RevisaoComSubmissoes[];
}

export interface PaginaDaFila {
  /** De todas as páginas, com o mesmo filtro de disciplina. */
  readonly totais: Readonly<Record<TipoDeDecisao, number>>;
  /** Vazia depois da última página. */
  readonly linhas: readonly RevisaoADecidir[];
}

export interface SubmissaoAlcancada {
  readonly documento: Documento;
  readonly submissao: Submissao;
}

/**
 * Incluem o que a pessoa não pode ver. Só para decidir: RXX esperado, travas e o próprio escopo. Nada daqui pode ir
 * para a tela sem passar por `podeVer` ou por uma política.
 */
export interface LeiturasSemEscopo {
  /** As não excluídas. */
  pastas(projetoId: string): Promise<Pasta[]>;
  documento(documentoId: string): Promise<Documento | null>;
  /** As que existem entre as pedidas. Os `arquivos` são só os enviados na versão atual. */
  pranchas(projetoId: string, pedidas: readonly PranchaNaFase[]): Promise<ContextoDaConferencia["documentos"]>;
  /** O documento da mesma `chavePrancha` na fase anterior mais próxima (ordem de `FASES`), ou nulo se não houver. */
  documentoNaFaseAnterior(projetoId: string, chavePrancha: string, fase: Fase): Promise<Documento | null>;
  /** Da mais nova à mais antiga. Trave antes o documento, com `criarOuBloquear`, ou o projeto, com `bloquear`. */
  revisoes(documentoId: string): Promise<RevisaoComSubmissoes[]>;
  /**
   * Os que estão direto em uma delas, com todas as revisões, e também os que não têm nenhuma: a ocupação de uma pasta
   * conta todos.
   */
  documentosDasPastas(pastas: readonly string[]): Promise<DocumentoNoLugar[]>;
  fasesComDocumentos(projetoId: string): Promise<FaseComDocumentos[]>;
  /** Sem repetir. Para `travasDoPadrao`. */
  chavesEmUso(projetoId: string): Promise<string[]>;
  arquivoGravado(arquivoId: string): Promise<ArquivoDoDocumento | null>;
  /** Quantos esperam decisão. Uma contagem só, com o índice da fila: roda em toda página da coordenação. */
  pedidosPendentes(projetoId: string): Promise<number>;
  /** Por `projetoId`, só os projetos com ao menos um pedido esperando decisão. */
  pedidosPendentesPorProjeto(projetoIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
  /** Por `projetoId`, quantas revisões em `WIP` estão devolvidas nas disciplinas da equipe informada. */
  devolvidasPorEquipe(
    pares: readonly { readonly projetoId: string; readonly equipeId: string }[],
  ): Promise<ReadonlyMap<string, number>>;
  /** Em bytes, de todos os projetos: os arquivos gravados e as reservas ainda válidas em `agora`. */
  espacoEmUso(agora: Date): Promise<number>;
}

/**
 * - Toda leitura para exibição recebe o `escopo`, que filtra na própria consulta (ADR-004). As que não o recebem ficam
 *   em `semEscopo`.
 * - O que está fora do escopo é igual ao que não existe: nulo ou ausente. `id` malformado, vindo de uma URL, também.
 * - Trave na ordem projeto, espaço, envio e documento.
 */
export interface IDocumentoRepository {
  readonly semEscopo: LeiturasSemEscopo;

  /** Uma linha por documento. A ordem nunca empata: as páginas não repetem nem pulam linhas. */
  listar(escopo: EscopoDeVisibilidade, filtros: FiltrosDaLista, pagina: PaginaPedida): Promise<PaginaDaLista>;
  /** `vaziasDe`: as disciplinas em que a pessoa organiza subpastas, por `id`. */
  arvore(escopo: EscopoDeVisibilidade, vaziasDe: readonly string[]): Promise<ArvoreVisivel>;
  abrir(escopo: EscopoDeVisibilidade, documentoId: string): Promise<DocumentoAberto | null>;
  /** A mesma prancha em cada fase em que há algo visível, na ordem das fases. */
  fasesDaPrancha(escopo: EscopoDeVisibilidade, chavePrancha: string): Promise<DocumentoVisivel[]>;
  /** Só depois de `podeVerVersoesInternas`: o escopo não diz quem pode vê-las. */
  versoesInternas(escopo: EscopoDeVisibilidade, documentoId: string): Promise<RevisaoComSubmissoes[]>;
  /**
   * Os pedidos, do mais antigo ao mais novo; as compartilhadas, da mais recente à mais antiga. A ordem nunca empata.
   * Só depois de `podeVerAprovacoes`.
   */
  fila(escopo: EscopoDeVisibilidade, pedida: FilaPedida): Promise<PaginaDaFila>;
  documentoDaRevisao(escopo: EscopoDeVisibilidade, revisaoId: string): Promise<Documento | null>;
  arquivo(escopo: EscopoDeVisibilidade, arquivoId: string): Promise<ArquivoAlcancado | null>;
  /**
   * Nula se a pessoa não vê a revisão do pedido. Quem a vê por uma liberação também a recebe: confira
   * `podeVerVersoesInternas` ou a política da decisão antes de usá-la.
   */
  submissao(escopo: EscopoDeVisibilidade, submissaoId: string): Promise<SubmissaoAlcancada | null>;

  /** Se a prancha já existe na fase, devolve a gravada. De um jeito ou de outro, a linha fica travada. */
  criarOuBloquear(documento: Documento): Promise<Documento>;
  /** Só a subpasta muda. Trave o projeto antes, com `IProjetoRepository.bloquear`: o destino pode estar sendo excluído. */
  moverDocumento(documento: Documento): Promise<void>;
  /**
   * Insere ou atualiza pelo `id`. O documento e o RXX não mudam, nem os dados de uma publicação. O banco só aceita uma
   * por estado, fora as arquivadas: grave antes a que dá lugar à outra.
   */
  salvarRevisao(documento: Documento, revisao: Revisao): Promise<void>;
  /** Insere ou, no pedido ainda pendente, grava a decisão. O banco recusa o resto. */
  salvarSubmissao(submissao: Submissao): Promise<void>;
  /** Só acrescenta: o banco recusa mudar um arquivo. */
  acrescentarArquivo(documento: Documento, arquivo: Arquivo): Promise<void>;
  /** Insere ou atualiza pelo `id`. A disciplina e a fase não mudam. */
  salvarPasta(pasta: Pasta): Promise<void>;

  /**
   * Segura, até o fim da transação, quem mais for reservar espaço em qualquer projeto. Leia `espacoEmUso` depois: antes
   * da espera, a soma não veria a reserva que estava na frente.
   */
  bloquearEspaco(): Promise<void>;
  /** Nulo se é de outra pessoa ou se o `id` é malformado. */
  envioDoAutor(autorId: string, envioId: string): Promise<Envio | null>;
  /** Como está depois da espera. */
  bloquearEnvio(envio: Pick<Envio, "id">): Promise<Envio>;
  /** Insere ou atualiza pelo `id`. Só a situação, o motivo, o arquivo e a validade mudam. */
  salvarEnvio(envio: Envio): Promise<void>;
}

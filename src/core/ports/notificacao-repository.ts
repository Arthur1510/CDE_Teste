import type { AvisoAgrupado, EscopoDeAvisos, GrupoDeAvisos, TipoDeAviso } from "@/core/domain/aviso";
import type { Revisao } from "@/core/domain/documento";
import type { LiberacaoPasta } from "@/core/domain/liberacao-pasta";

export type FiltroDeAvisos = "NAO_LIDOS" | "TODOS";

export interface AvisosPedidos {
  readonly filtro: FiltroDeAvisos;
  /** A partir de 1. */
  readonly pagina: number;
  readonly porPagina: number;
}

/** Um fato do grupo, com o que ele cita como está hoje. */
export interface AvisoGravado {
  readonly id: string;
  readonly ocorridoEm: Date;
  readonly lido: boolean;
  /** O nome de quem fez, também se a pessoa já saiu do projeto. */
  readonly quem: string;
  readonly revisao: Pick<Revisao, "id" | "documentoId" | "codigo" | "numero" | "titulo" | "ressalvas"> | null;
  readonly numeroDaBaixada: number | null;
  /** O do aviso. Não diz quem pode saber do pedido: confira `EscopoDeAvisos.daEquipe`. */
  readonly submissao: { readonly motivo: string | null } | null;
  readonly apontamento: { readonly id: string; readonly titulo: string } | null;
  readonly liberacao: Pick<LiberacaoPasta, "disciplinaId" | "fase" | "pastaId"> | null;
}

/** `avisos`: só os que a pessoa ainda vê, ao menos um, do mais novo ao mais antigo. */
export interface GrupoGravado {
  readonly grupo: string;
  readonly tipo: TipoDeAviso;
  readonly disciplina: { readonly id: string; readonly nome: string };
  readonly avisos: readonly AvisoGravado[];
}

export interface PaginaDeAvisos {
  /** Os grupos de todas as páginas, com o mesmo filtro. */
  readonly total: number;
  /** Do mais novo ao mais antigo, pelo fato mais recente. A ordem nunca empata. */
  readonly grupos: readonly GrupoGravado[];
  /** O `id` do último gravado entre todos os visíveis, com qualquer filtro. Nulo sem nenhum. */
  readonly ultimoId: string | null;
}

/** Os de um projeto que entram no resumo de hoje, com o que já foi lido ou resumido de fora. */
export interface AvisosParaResumo {
  /** Os grupos, também os que passaram de `maximoDeGrupos`. */
  readonly total: number;
  readonly grupos: readonly GrupoGravado[];
  /** Os `id` de todos os avisos do `total`. */
  readonly ids: readonly string[];
}

/** O resumo de uma pessoa em um dia. */
export interface ResumoDoDia {
  readonly usuarioId: string;
  /** No calendário de Brasília, como `2027-01-15`. */
  readonly dia: string;
}

/**
 * - Toda leitura para exibição recebe o `escopo`, que filtra na própria consulta (ADR-004 e ADR-005).
 * - O que é de outra pessoa ou deixou de ser visível é igual ao que não existe. `id` malformado também. A exceção é o
 *   `ultimoId` ao marcar, que só precisa ser da pessoa.
 */
export interface INotificacaoRepository {
  /** Os grupos dessas pessoas com algum aviso não lido entre os dois instantes. Só para agrupar, ao gravar. */
  gruposRecentes(
    membroIds: readonly string[],
    janela: { readonly de: Date; readonly ate: Date },
  ): Promise<GrupoDeAvisos[]>;
  criar(avisos: readonly AvisoAgrupado[]): Promise<void>;

  /** Sem escopo: diz só se vale a pena montá-lo para contar. Roda em toda página do projeto. */
  temNaoLidos(membroId: string): Promise<boolean>;
  /** Em grupos. O mesmo que o `total` de `NAO_LIDOS`. */
  contarNaoLidos(escopo: EscopoDeAvisos): Promise<number>;
  listar(escopo: EscopoDeAvisos, pedidos: AvisosPedidos): Promise<PaginaDeAvisos>;

  /**
   * Os dois marcam só os visíveis gravados até `ultimoId`, inclusive, e não mudam o que já estava lido. Falso: o
   * `ultimoId` não é da pessoa ou, no primeiro, ela não vê nada do grupo até ele. O `ultimoId` vale também se deixou de
   * ser visível com a página aberta.
   */
  marcarGrupoLido(
    escopo: EscopoDeAvisos,
    alvo: { readonly grupo: string; readonly ultimoId: string },
    agora: Date,
  ): Promise<boolean>;
  marcarTodosLidos(escopo: EscopoDeAvisos, ultimoId: string, agora: Date): Promise<boolean>;

  /**
   * Por `id`, as pessoas com a preferência ligada, sem resumo no `dia` e com algo a resumir em um projeto de que são
   * membros ativos: um aviso não lido, nunca resumido e ocorrido de `desde` em diante. Sem escopo: diz só para quem
   * vale a pena montá-lo.
   *
   * Vem primeiro quem espera há mais tempo, contado do aviso mais antigo ou, se for depois dele, do último resumo
   * tentado. Assim, quem o limite de uma execução deixou de fora passa à frente de quem ela atendeu e de quem só
   * passou a ter avisos depois.
   */
  pessoasAResumir(pedido: { readonly dia: string; readonly desde: Date }): Promise<string[]>;
  /** Por `id`, em ordem de código, só os projetos da pessoa com algo a resumir, como em `pessoasAResumir`. */
  projetosAResumir(usuarioId: string, desde: Date): Promise<string[]>;
  listarParaResumo(
    escopo: EscopoDeAvisos,
    pedido: { readonly desde: Date; readonly maximoDeGrupos: number },
  ): Promise<AvisosParaResumo>;
  /** Falso: a pessoa já tem um resumo no dia, em qualquer situação. Espera por quem estiver reservando o mesmo. */
  reservarResumo(resumo: ResumoDoDia, agora: Date): Promise<boolean>;
  concluirResumo(resumo: ResumoDoDia, situacao: "ENVIADO" | "FALHOU", agora: Date): Promise<void>;
  marcarResumidos(ids: readonly string[], agora: Date): Promise<void>;
}

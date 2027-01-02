import type {
  EventoDoProjeto,
  IdsParaAuditoria,
  NomesParaAuditoria,
  TipoDeEventoDoProjeto,
} from "@/core/domain/auditoria";
import type { RevisaoBaixada } from "@/core/domain/aviso";
import type { EventoAuditavel, EventoDeDocumento, EventoDeFluxo, EventoDeRevisao } from "@/core/domain/eventos";

export type TipoDoHistorico =
  | "ARQUIVO_ENVIADO"
  | "DOCUMENTO_MOVIDO"
  | "ARQUIVO_BAIXADO"
  | "PRANCHA_ABERTA"
  | EventoDeRevisao["tipo"]
  | EventoDeFluxo["tipo"];

/** Traz a versão interna, o que mudou, o pedido e as subpastas por `id`: quem exibe retira o que a pessoa não pode ver. */
export type EventoDoHistorico<T extends TipoDoHistorico> = T extends TipoDoHistorico
  ? Pick<Extract<EventoDeDocumento | EventoDeRevisao | EventoDeFluxo, { tipo: T }>, "tipo" | "antes" | "depois" | "ocorridoEm"> & {
      /** O nome de quem fez, também se a pessoa já saiu do projeto. */
      readonly autor: string;
    }
  : never;

export interface HistoricoLido<T extends TipoDoHistorico> {
  /** Também os que ficaram além do limite. */
  readonly total: number;
  /** Do mais novo ao mais antigo. */
  readonly eventos: readonly EventoDoHistorico<T>[];
}

export type EventoAuditado = EventoDoProjeto & {
  readonly id: number;
  /** O nome de quem fez, também se a pessoa já saiu do projeto. */
  readonly autor: string;
};

export interface ConsultaDeAuditoria {
  readonly projetoId: string;
  readonly atorUsuarioId?: string;
  readonly tipos?: readonly TipoDeEventoDoProjeto[];
  /** Primeiro instante incluído (meia-noite de Brasília). Ausente: todo o histórico. */
  readonly desde?: Date;
  /** A partir de 1. */
  readonly pagina: number;
  readonly porPagina: number;
}

export interface PessoaDaAuditoria {
  readonly id: string;
  readonly nome: string;
}

export interface PaginaDeAuditoria {
  /** De todas as páginas, com os mesmos filtros. */
  readonly total: number;
  /** Do mais novo ao mais antigo, desempatado por `id` decrescente. */
  readonly eventos: readonly EventoAuditado[];
}

export interface IEventoRepository {
  /** `PRANCHA_ABERTA` repetida pela mesma pessoa, no mesmo arquivo e dia do Brasil, é ignorada, sem erro. */
  registrar(eventos: readonly EventoAuditavel[]): Promise<void>;
  /** Não confere quem pode ver: só para um documento que a pessoa já pôde abrir. */
  doDocumento<T extends TipoDoHistorico>(
    documentoId: string,
    tipos: readonly T[],
    limite?: number,
  ): Promise<HistoricoLido<T>>;
  /** Por `usuarioId`, a última de cada pessoa. Abrir a prancha na página não conta como baixar. */
  ultimasRevisoesBaixadas(documentoId: string): Promise<ReadonlyMap<string, RevisaoBaixada>>;
  /** Só depois de `podeVerAuditoria`. */
  consultarAuditoria(consulta: ConsultaDeAuditoria): Promise<PaginaDeAuditoria>;
  /** Quem é ou já foi membro ou autor de eventos no projeto, ordenado por nome. */
  pessoasDoProjeto(projetoId: string): Promise<PessoaDaAuditoria[]>;
  /** Resolve nomes atuais e históricos (inclusive de entidades excluídas) para os IDs da página. */
  nomesDaAuditoria(projetoId: string, ids: IdsParaAuditoria): Promise<NomesParaAuditoria>;
}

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

export interface IEventoRepository {
  /** `PRANCHA_ABERTA` repetida pela mesma pessoa, no mesmo arquivo e dia do Brasil, é ignorada, sem erro. */
  registrar(eventos: readonly EventoAuditavel[]): Promise<void>;
  /** Não confere quem pode ver: só para um documento que a pessoa já pôde abrir. */
  doDocumento<T extends TipoDoHistorico>(
    documentoId: string,
    tipos: readonly T[],
    limite?: number,
  ): Promise<HistoricoLido<T>>;
}

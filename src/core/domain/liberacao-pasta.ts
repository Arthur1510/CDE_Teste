import type { EstadoDaRevisao } from "./documento";
import type { Fase } from "./fase";
import type { Membro } from "./membro";

export const ESTADOS_LIBERAVEIS = ["WIP", "COMPARTILHADO"] as const satisfies readonly EstadoDaRevisao[];
export type EstadoLiberavel = (typeof ESTADOS_LIBERAVEIS)[number];

/** Em `MEMBRO`, o `id` é o do vínculo, não o da pessoa: quem sai e volta não recupera o acesso. */
export interface DestinatarioDaLiberacao {
  readonly tipo: "EQUIPE" | "MEMBRO";
  readonly id: string;
}

/** Só acrescenta estados visíveis ao que o papel já mostra (ADR-009). */
export interface LiberacaoPasta {
  readonly id: string;
  readonly projetoId: string;
  readonly disciplinaId: string;
  /** Nula: todas as da disciplina. */
  readonly fase: Fase | null;
  /** Nula: a fase inteira. Alcança também as subpastas. */
  readonly pastaId: string | null;
  readonly para: DestinatarioDaLiberacao;
  readonly estados: readonly EstadoLiberavel[];
  /** Nulo: sem prazo. */
  readonly validoAte: Date | null;
  readonly liberadaPor: string;
  readonly criadaEm: Date;
  readonly encerradaEm: Date | null;
}

export type SituacaoDaLiberacao = "VALIDA" | "VENCIDA" | "ENCERRADA";

export function situacaoDaLiberacao(
  { validoAte, encerradaEm }: Pick<LiberacaoPasta, "validoAte" | "encerradaEm">,
  agora: Date,
): SituacaoDaLiberacao {
  if (encerradaEm !== null) return "ENCERRADA";
  // Escrito como "ainda não venceu" para que uma data inválida conte como vencida.
  return validoAte === null || agora.getTime() < validoAte.getTime() ? "VALIDA" : "VENCIDA";
}

export const liberacaoParaOMembro = ({ projetoId, para }: LiberacaoPasta, membro: Membro): boolean =>
  projetoId === membro.projetoId && para.id === (para.tipo === "EQUIPE" ? membro.equipeId : membro.id);

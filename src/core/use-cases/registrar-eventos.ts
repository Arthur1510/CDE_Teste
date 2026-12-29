import type { EventoAuditavel } from "@/core/domain/eventos";
import type { Repositorios } from "@/core/ports/unit-of-work";

/** Chame na transação que alterou os dados (ADR-005). A F05 cria as notificações aqui. */
export const registrarEventos = (
  { eventos: repositorio }: Repositorios,
  ...eventos: readonly EventoAuditavel[]
): Promise<void> => repositorio.registrar(eventos);

import type { EventoAuditavel } from "@/core/domain/eventos";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { notificar } from "./notificar";

/** Chame na transação que alterou os dados, depois de gravá-los (ADR-005): os avisos dependem de como ficaram. */
export async function registrarEventos(
  repositorios: Repositorios,
  ...eventos: readonly EventoAuditavel[]
): Promise<void> {
  await repositorios.eventos.registrar(eventos);
  await notificar(repositorios, eventos);
}

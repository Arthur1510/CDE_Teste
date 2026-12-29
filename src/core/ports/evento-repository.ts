import type { EventoAuditavel } from "@/core/domain/eventos";

export interface IEventoRepository {
  registrar(eventos: readonly EventoAuditavel[]): Promise<void>;
}

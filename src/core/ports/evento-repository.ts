import type { EventoDeDominio } from "@/core/domain/eventos";

export interface IEventoRepository {
  registrar(eventos: readonly EventoDeDominio[]): Promise<void>;
}

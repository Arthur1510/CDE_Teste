import type { EventoDeDominio } from "@/core/domain/eventos";
import type { IEventoRepository } from "@/core/ports/evento-repository";
import type { Banco } from "../banco";
import { evento as tabela } from "../schema/f00-fundacao";

export class EventoRepository implements IEventoRepository {
  constructor(private readonly banco: Banco) {}

  async registrar(eventos: readonly EventoDeDominio[]): Promise<void> {
    if (eventos.length === 0) return;
    await this.banco.insert(tabela).values(
      eventos.map(({ ator, alvo, ...evento }) => ({
        ...evento,
        atorUsuarioId: ator.tipo === "USUARIO" ? ator.usuarioId : null,
        alvoTipo: alvo.tipo,
        alvoId: alvo.id,
      })),
    );
  }
}

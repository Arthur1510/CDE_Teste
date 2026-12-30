import { and, count, desc, eq, inArray } from "drizzle-orm";
import type { EventoAuditavel } from "@/core/domain/eventos";
import type {
  EventoDoHistorico,
  HistoricoLido,
  IEventoRepository,
  TipoDoHistorico,
} from "@/core/ports/evento-repository";
import type { Banco } from "../banco";
import { evento as tabela, usuario as tabelaDeUsuarios } from "../schema/f00-fundacao";

export class EventoRepository implements IEventoRepository {
  constructor(private readonly banco: Banco) {}

  async registrar(eventos: readonly EventoAuditavel[]): Promise<void> {
    if (eventos.length === 0) return;
    await this.banco
      .insert(tabela)
      .values(
        eventos.map(({ ator, alvo, ...evento }) => ({
          ...evento,
          atorUsuarioId: ator.tipo === "USUARIO" ? ator.usuarioId : null,
          alvoTipo: alvo.tipo,
          alvoId: alvo.id,
        })),
      )
      // A única unicidade que um evento pode violar é a da prancha aberta duas vezes no dia.
      .onConflictDoNothing();
  }

  async doDocumento<T extends TipoDoHistorico>(
    documentoId: string,
    tipos: readonly T[],
    limite?: number,
  ): Promise<HistoricoLido<T>> {
    const doDocumento = and(
      eq(tabela.alvoTipo, "DOCUMENTO"),
      eq(tabela.alvoId, documentoId),
      inArray(tabela.tipo, [...tipos]),
    );
    const consulta = this.banco
      .select({
        tipo: tabela.tipo,
        antes: tabela.antes,
        depois: tabela.depois,
        ocorridoEm: tabela.ocorridoEm,
        autor: tabelaDeUsuarios.nome,
      })
      .from(tabela)
      .innerJoin(tabelaDeUsuarios, eq(tabelaDeUsuarios.id, tabela.atorUsuarioId))
      .where(doDocumento)
      .orderBy(desc(tabela.ocorridoEm), desc(tabela.id));
    const eventos = (await (limite === undefined ? consulta : consulta.limit(limite))) as EventoDoHistorico<T>[];
    if (limite === undefined) return { total: eventos.length, eventos };

    const [{ total }] = await this.banco.select({ total: count() }).from(tabela).where(doDocumento);
    return { total, eventos };
  }
}

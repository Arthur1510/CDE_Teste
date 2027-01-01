import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { TAMANHO_MAXIMO_DO_TEXTO_LONGO } from "@/core/domain/nome";
import type { SituacaoDaSubmissao } from "@/core/domain/submissao";
import { cde, usuario } from "./f00-fundacao";
import { revisao } from "./f02-documentos";

const instante = (nome: string) => timestamp(nome, { withTimezone: true });

const MAXIMO_DO_TEXTO = sql.raw(String(TAMANHO_MAXIMO_DO_TEXTO_LONGO));

/** Do pedido pendente, só a decisão muda; depois dela, nada: triggers da migração recusam o resto. */
export const submissao = cde
  .table(
    "submissao",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id").notNull(),
      revisaoId: uuid("revisao_id").notNull(),
      versao: integer().notNull(),
      situacao: text().$type<SituacaoDaSubmissao>().notNull(),
      oQueMudou: text("o_que_mudou"),
      pedidaPor: uuid("pedida_por")
        .notNull()
        .references(() => usuario.id),
      pedidaEm: instante("pedida_em").notNull(),
      decididaPor: uuid("decidida_por").references(() => usuario.id),
      decididaEm: instante("decidida_em"),
      motivo: text(),
    },
    (t) => [
      unique("submissao_projeto_id_unico").on(t.projetoId, t.id),
      uniqueIndex("submissao_pendente_unica").on(t.revisaoId).where(sql`${t.situacao} = 'PENDENTE'`),
      uniqueIndex("submissao_aprovada_unica").on(t.revisaoId).where(sql`${t.situacao} = 'APROVADA'`),
      index("submissao_da_revisao").on(t.revisaoId, t.pedidaEm),
      // A fila e a contagem dela, que roda em toda página da coordenação.
      index("submissao_fila").on(t.projetoId, t.pedidaEm, t.id).where(sql`${t.situacao} = 'PENDENTE'`),
      check("submissao_situacao_valida", sql`${t.situacao} in ('PENDENTE', 'APROVADA', 'DEVOLVIDA', 'CANCELADA')`),
      check("submissao_versao_positiva", sql`${t.versao} > 0`),
      check(
        "submissao_so_pendente_sem_decisao",
        sql`num_nonnulls(${t.decididaPor}, ${t.decididaEm}) = case when ${t.situacao} = 'PENDENTE' then 0 else 2 end`,
      ),
      check("submissao_motivo_so_devolvida", sql`(${t.situacao} = 'DEVOLVIDA') = (${t.motivo} is not null)`),
      check("submissao_motivo_valido", sql`char_length(${t.motivo}) between 1 and ${MAXIMO_DO_TEXTO}`),
      check("submissao_o_que_mudou_valido", sql`char_length(${t.oQueMudou}) between 1 and ${MAXIMO_DO_TEXTO}`),
      foreignKey({
        name: "submissao_revisao_do_projeto",
        columns: [t.projetoId, t.revisaoId],
        foreignColumns: [revisao.projetoId, revisao.id],
      }),
    ],
  )
  .enableRLS();

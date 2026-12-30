import { sql } from "drizzle-orm";
import { check, foreignKey, integer, jsonb, primaryKey, text, unique, uuid } from "drizzle-orm/pg-core";
import type { OrdemDosNiveis } from "@/core/domain/estrutura-pastas";
import type { Fase } from "@/core/domain/fase";
import type { DefinicaoAIdentificar } from "@/core/domain/padrao-nomenclatura";
import { cde, disciplina, projeto } from "./f00-fundacao";

const FASES = sql.raw("'ESTUDO_PRELIMINAR', 'ANTEPROJETO', 'LEGAL', 'PRE_EXECUTIVO', 'EXECUTIVO'");

/** Só recebe `INSERT`: um trigger da migração recusa o resto. Vale a maior versão. */
export const padraoNomenclatura = cde
  .table(
    "padrao_nomenclatura",
    {
      projetoId: uuid("projeto_id")
        .notNull()
        .references(() => projeto.id),
      versao: integer().notNull(),
      definicao: jsonb().$type<DefinicaoAIdentificar>().notNull(),
    },
    (t) => [
      primaryKey({ name: "padrao_nomenclatura_pk", columns: [t.projetoId, t.versao] }),
      check("padrao_versao_positiva", sql`${t.versao} > 0`),
    ],
  )
  .enableRLS();

export const estruturaPastas = cde
  .table(
    "estrutura_pastas",
    {
      projetoId: uuid("projeto_id")
        .primaryKey()
        .references(() => projeto.id),
      versao: integer().notNull(),
      ordem: text().$type<OrdemDosNiveis>().notNull(),
      fasesDaObra: text("fases_da_obra").array().$type<Fase[]>().notNull(),
    },
    (t) => [
      check("estrutura_versao_positiva", sql`${t.versao} > 0`),
      check("estrutura_ordem_valida", sql`${t.ordem} in ('DISCIPLINA_FASE', 'FASE_DISCIPLINA')`),
      check("estrutura_fases_da_obra_nao_vazia", sql`cardinality(${t.fasesDaObra}) > 0`),
      check("estrutura_fases_da_obra_validas", sql`${t.fasesDaObra} <@ array[${FASES}]`),
    ],
  )
  .enableRLS();

/** As fases previstas de cada disciplina. Documentos, subpastas e liberações apontam para cá. */
export const disciplinaFase = cde
  .table(
    "disciplina_fase",
    {
      projetoId: uuid("projeto_id").notNull(),
      disciplinaId: uuid("disciplina_id").notNull(),
      fase: text().$type<Fase>().notNull(),
    },
    (t) => [
      primaryKey({ name: "disciplina_fase_pk", columns: [t.disciplinaId, t.fase] }),
      unique("disciplina_fase_projeto_unica").on(t.projetoId, t.disciplinaId, t.fase),
      check("disciplina_fase_valida", sql`${t.fase} in (${FASES})`),
      foreignKey({
        name: "disciplina_fase_do_projeto",
        columns: [t.projetoId, t.disciplinaId],
        foreignColumns: [disciplina.projetoId, disciplina.id],
      }).onDelete("cascade"),
    ],
  )
  .enableRLS();

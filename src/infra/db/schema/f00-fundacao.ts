import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  jsonb,
  pgSchema,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { SituacaoGravada } from "@/core/domain/convite";
import type { EventoAuditavel } from "@/core/domain/eventos";
import type { Formato } from "@/core/domain/formato";
import type { Papel } from "@/core/domain/membro";

/** Fora de `public` para não ser exposto pela API de dados do Supabase (ADR-002). */
export const cde = pgSchema("cde");

/** O de `FORMATOS`. Um formato novo pede só uma migração que troque os `CHECK`, sem reescrever dados. */
export const CATALOGO_DE_FORMATOS = sql.raw(
  "'PDF', 'DWG', 'DXF', 'IFC', 'RVT', 'RFA', 'NWD', 'NWC', 'PLN', 'SKP', 'DGN', 'DOCX', 'XLSX', 'DOC', 'XLS'",
);

const instante = (nome: string) => timestamp(nome, { withTimezone: true });

export const usuario = cde
  .table(
    "usuario",
    {
      id: uuid().primaryKey(),
      identidadeExterna: text("identidade_externa").notNull(),
      email: text().notNull(),
      nome: text().notNull(),
      emailConfirmadoEm: instante("email_confirmado_em"),
      adminGeral: boolean("admin_geral").notNull().default(false),
      resumoPorEmail: boolean("resumo_por_email").notNull().default(true),
    },
    (t) => [
      unique("usuario_identidade_unica").on(t.identidadeExterna),
      unique("usuario_email_unico").on(t.email),
      check("usuario_email_minusculo", sql`${t.email} = lower(${t.email})`),
    ],
  )
  .enableRLS();

export const projeto = cde
  .table(
    "projeto",
    {
      id: uuid().primaryKey(),
      codigo: text().notNull(),
      nome: text().notNull(),
      criadoEm: instante("criado_em").notNull(),
      formatosAceitos: text("formatos_aceitos").array().$type<readonly Formato[]>().notNull(),
    },
    (t) => [
      unique("projeto_codigo_unico").on(t.codigo),
      check("projeto_codigo_formato", sql`${t.codigo} ~ '^[A-Z0-9]{2,6}$'`),
      check("projeto_formatos_nao_vazios", sql`cardinality(${t.formatosAceitos}) > 0`),
      check("projeto_formatos_validos", sql`${t.formatosAceitos} <@ array[${CATALOGO_DE_FORMATOS}]`),
    ],
  )
  .enableRLS();

export const equipe = cde
  .table(
    "equipe",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id")
        .notNull()
        .references(() => projeto.id),
      nome: text().notNull(),
      encerradaEm: instante("encerrada_em"),
    },
    (t) => [
      unique("equipe_projeto_id_unico").on(t.projetoId, t.id),
      uniqueIndex("equipe_nome_unico").on(t.projetoId, t.nome).where(sql`${t.encerradaEm} is null`),
    ],
  )
  .enableRLS();

export const disciplina = cde
  .table(
    "disciplina",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id")
        .notNull()
        .references(() => projeto.id),
      codigo: text().notNull(),
      nome: text().notNull(),
      equipeId: uuid("equipe_id"),
    },
    (t) => [
      unique("disciplina_codigo_unico").on(t.projetoId, t.codigo),
      unique("disciplina_projeto_id_unico").on(t.projetoId, t.id),
      check("disciplina_codigo_formato", sql`${t.codigo} ~ '^[A-Z0-9]{2,6}$'`),
      foreignKey({
        name: "disciplina_equipe_do_projeto",
        columns: [t.projetoId, t.equipeId],
        foreignColumns: [equipe.projetoId, equipe.id],
      }),
    ],
  )
  .enableRLS();

export const membro = cde
  .table(
    "membro",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id")
        .notNull()
        .references(() => projeto.id),
      usuarioId: uuid("usuario_id")
        .notNull()
        .references(() => usuario.id),
      papel: text().$type<Papel>().notNull(),
      equipeId: uuid("equipe_id"),
      desde: instante("desde").notNull(),
      encerradoEm: instante("encerrado_em"),
    },
    (t) => [
      unique("membro_projeto_id_unico").on(t.projetoId, t.id),
      uniqueIndex("membro_ativo_unico").on(t.projetoId, t.usuarioId).where(sql`${t.encerradoEm} is null`),
      index("membro_usuario").on(t.usuarioId),
      check("membro_papel_valido", sql`${t.papel} in ('COORDENADOR', 'PROJETISTA', 'OBRA', 'LEITOR')`),
      check("membro_papel_e_equipe", sql`(${t.papel} = 'PROJETISTA') = (${t.equipeId} is not null)`),
      foreignKey({
        name: "membro_equipe_do_projeto",
        columns: [t.projetoId, t.equipeId],
        foreignColumns: [equipe.projetoId, equipe.id],
      }),
    ],
  )
  .enableRLS();

export const convite = cde
  .table(
    "convite",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id")
        .notNull()
        .references(() => projeto.id),
      email: text().notNull(),
      papel: text().$type<Papel>().notNull(),
      equipeId: uuid("equipe_id"),
      tokenHash: text("token_hash").notNull(),
      situacao: text().$type<SituacaoGravada>().notNull(),
      validoAte: instante("valido_ate").notNull(),
      criadoEm: instante("criado_em").notNull(),
    },
    (t) => [
      unique("convite_token_unico").on(t.tokenHash),
      uniqueIndex("convite_pendente_unico").on(t.projetoId, t.email).where(sql`${t.situacao} = 'PENDENTE'`),
      index("convite_pendente_por_email").on(t.email).where(sql`${t.situacao} = 'PENDENTE'`),
      check("convite_email_minusculo", sql`${t.email} = lower(${t.email})`),
      check("convite_papel_valido", sql`${t.papel} in ('COORDENADOR', 'PROJETISTA', 'OBRA', 'LEITOR')`),
      check("convite_papel_e_equipe", sql`(${t.papel} = 'PROJETISTA') = (${t.equipeId} is not null)`),
      check("convite_situacao_valida", sql`${t.situacao} in ('PENDENTE', 'ACEITO', 'CANCELADO')`),
      // Um token gravado por engano no lugar do hash não passa por aqui.
      check("convite_token_em_hash", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
      foreignKey({
        name: "convite_equipe_do_projeto",
        columns: [t.projetoId, t.equipeId],
        foreignColumns: [equipe.projetoId, equipe.id],
      }),
    ],
  )
  .enableRLS();

/** Só recebe `INSERT`: um trigger da migração recusa o resto. */
export const evento = cde
  .table(
    "evento",
    {
      /** Dá a ordem entre eventos gravados no mesmo instante. */
      id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
      tipo: text().$type<EventoAuditavel["tipo"]>().notNull(),
      projetoId: uuid("projeto_id").references(() => projeto.id),
      /** Nulo quando o ator é o operador do sistema. */
      atorUsuarioId: uuid("ator_usuario_id").references(() => usuario.id),
      alvoTipo: text("alvo_tipo").$type<EventoAuditavel["alvo"]["tipo"]>().notNull(),
      alvoId: uuid("alvo_id").notNull(),
      antes: jsonb().$type<EventoAuditavel["antes"]>(),
      depois: jsonb().$type<EventoAuditavel["depois"]>(),
      ocorridoEm: instante("ocorrido_em").notNull(),
    },
    (t) => [
      index("evento_do_alvo").on(t.alvoId, t.ocorridoEm),
      index("evento_do_projeto").on(t.projetoId, t.ocorridoEm, t.id),
      // Só no banco: entre duas requisições simultâneas, nenhuma veria o evento da outra. O dia é o do Brasil.
      uniqueIndex("evento_prancha_aberta_uma_vez_por_dia")
        .on(
          t.atorUsuarioId,
          sql`(${t.depois} ->> 'arquivoId')`,
          sql`((${t.ocorridoEm} at time zone 'America/Sao_Paulo')::date)`,
        )
        .where(sql`${t.tipo} = 'PRANCHA_ABERTA'`),
      check("evento_projeto_nulo_so_em_conta", sql`(${t.projetoId} is null) = (${t.tipo} = 'ADMINISTRADOR_CONCEDIDO')`),
      check("evento_ator_nulo_so_do_operador", sql`(${t.atorUsuarioId} is null) = (${t.tipo} = 'ADMINISTRADOR_CONCEDIDO')`),
    ],
  )
  .enableRLS();

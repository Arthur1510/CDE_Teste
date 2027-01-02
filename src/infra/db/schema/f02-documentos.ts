import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { TAMANHO_MAXIMO_DA_ANOTACAO, type EstadoDaRevisao } from "@/core/domain/documento";
import type { SituacaoGravadaDoEnvio } from "@/core/domain/envio";
import type { Fase } from "@/core/domain/fase";
import type { Formato } from "@/core/domain/formato";
import { TAMANHO_MAXIMO_DO_TEXTO_LONGO } from "@/core/domain/nome";
import type { EstadoLiberavel } from "@/core/domain/liberacao-pasta";
import { CATALOGO_DE_FORMATOS, cde, disciplina, equipe, membro, projeto, usuario } from "./f00-fundacao";
import { disciplinaFase, padraoNomenclatura } from "./f01-nomenclatura";

const instante = (nome: string) => timestamp(nome, { withTimezone: true });

const MAXIMO_DA_ANOTACAO = sql.raw(String(TAMANHO_MAXIMO_DA_ANOTACAO));
const MAXIMO_DAS_RESSALVAS = sql.raw(String(TAMANHO_MAXIMO_DO_TEXTO_LONGO));

/** Sai junto com a disciplina ou com a fase; se houver documentos, são eles que impedem a retirada. */
export const pasta = cde
  .table(
    "pasta",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id").notNull(),
      disciplinaId: uuid("disciplina_id").notNull(),
      fase: text().$type<Fase>().notNull(),
      maeId: uuid("mae_id"),
      nome: text().notNull(),
      /** `formaComparavel(nome)`: o PostgreSQL não tem como calculá-la igual ao domínio. */
      nomeComparavel: text("nome_comparavel").notNull(),
      criadaEm: instante("criada_em").notNull(),
      excluidaEm: instante("excluida_em"),
    },
    (t) => [
      unique("pasta_do_par_unica").on(t.projetoId, t.disciplinaId, t.fase, t.id),
      // Dois índices porque, em um só, a mãe nula nunca contaria como repetida.
      uniqueIndex("pasta_nome_unico_na_fase")
        .on(t.disciplinaId, t.fase, t.nomeComparavel)
        .where(sql`${t.maeId} is null and ${t.excluidaEm} is null`),
      uniqueIndex("pasta_nome_unico_na_mae")
        .on(t.maeId, t.nomeComparavel)
        .where(sql`${t.maeId} is not null and ${t.excluidaEm} is null`),
      check("pasta_fora_de_si", sql`${t.maeId} <> ${t.id}`),
      foreignKey({
        name: "pasta_fase_prevista",
        columns: [t.projetoId, t.disciplinaId, t.fase],
        foreignColumns: [disciplinaFase.projetoId, disciplinaFase.disciplinaId, disciplinaFase.fase],
      }).onDelete("cascade"),
      foreignKey({
        name: "pasta_mae_do_par",
        columns: [t.projetoId, t.disciplinaId, t.fase, t.maeId],
        foreignColumns: [t.projetoId, t.disciplinaId, t.fase, t.id],
      }).onDelete("cascade"),
    ],
  )
  .enableRLS();

export const documento = cde
  .table(
    "documento",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id").notNull(),
      disciplinaId: uuid("disciplina_id").notNull(),
      fase: text().$type<Fase>().notNull(),
      chavePrancha: text("chave_prancha").notNull(),
      pastaId: uuid("pasta_id"),
      criadoEm: instante("criado_em").notNull(),
    },
    (t) => [
      unique("documento_prancha_unica").on(t.projetoId, t.fase, t.chavePrancha),
      unique("documento_projeto_id_unico").on(t.projetoId, t.id),
      unique("documento_disciplina_id_unico").on(t.projetoId, t.disciplinaId, t.id),
      index("documento_lugar").on(t.disciplinaId, t.fase, t.pastaId),
      // Sem cascata: é o que impede retirar uma fase ou disciplina com documentos.
      foreignKey({
        name: "documento_fase_prevista",
        columns: [t.projetoId, t.disciplinaId, t.fase],
        foreignColumns: [disciplinaFase.projetoId, disciplinaFase.disciplinaId, disciplinaFase.fase],
      }),
      foreignKey({
        name: "documento_pasta_do_par",
        columns: [t.projetoId, t.disciplinaId, t.fase, t.pastaId],
        foreignColumns: [pasta.projetoId, pasta.disciplinaId, pasta.fase, pasta.id],
      }),
    ],
  )
  .enableRLS();

/** Os três dados da publicação, depois de gravados, não mudam: um trigger da migração recusa. */
export const revisao = cde
  .table(
    "revisao",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id").notNull(),
      documentoId: uuid("documento_id").notNull(),
      numero: integer().notNull(),
      estado: text().$type<EstadoDaRevisao>().notNull(),
      versaoAtual: integer("versao_atual").notNull(),
      versaoDoPadrao: integer("versao_do_padrao").notNull(),
      codigo: text().notNull(),
      descricao: text(),
      titulo: text().notNull(),
      criadaEm: instante("criada_em").notNull(),
      compartilhadaEm: instante("compartilhada_em"),
      publicadaEm: instante("publicada_em"),
      publicadaPor: uuid("publicada_por").references(() => usuario.id),
      ressalvas: text(),
    },
    (t) => [
      unique("revisao_numero_unico").on(t.documentoId, t.numero),
      unique("revisao_projeto_id_unico").on(t.projetoId, t.id),
      unique("revisao_documento_id_unico").on(t.projetoId, t.documentoId, t.id),
      uniqueIndex("revisao_estado_unico").on(t.documentoId, t.estado).where(sql`${t.estado} <> 'ARQUIVADO'`),
      check("revisao_numero_valido", sql`${t.numero} >= 0`),
      check("revisao_estado_valido", sql`${t.estado} in ('WIP', 'COMPARTILHADO', 'PUBLICADO', 'ARQUIVADO')`),
      check("revisao_versao_positiva", sql`${t.versaoAtual} > 0`),
      // A arquivada fica de fora: nela, nula quer dizer que nunca saiu do WIP.
      check(
        "revisao_compartilhada_com_data",
        sql`${t.estado} not in ('COMPARTILHADO', 'PUBLICADO') or ${t.compartilhadaEm} is not null`,
      ),
      check("revisao_publicada_com_data", sql`${t.estado} <> 'PUBLICADO' or ${t.publicadaEm} is not null`),
      check(
        "revisao_autor_e_ressalvas_so_publicada",
        sql`${t.publicadaEm} is not null or num_nonnulls(${t.publicadaPor}, ${t.ressalvas}) = 0`,
      ),
      check("revisao_ressalvas_validas", sql`char_length(${t.ressalvas}) between 1 and ${MAXIMO_DAS_RESSALVAS}`),
      foreignKey({
        name: "revisao_documento_do_projeto",
        columns: [t.projetoId, t.documentoId],
        foreignColumns: [documento.projetoId, documento.id],
      }),
      foreignKey({
        name: "revisao_padrao_do_projeto",
        columns: [t.projetoId, t.versaoDoPadrao],
        foreignColumns: [padraoNomenclatura.projetoId, padraoNomenclatura.versao],
      }),
    ],
  )
  .enableRLS();

/** Só recebe `INSERT`: um trigger da migração recusa o resto. */
export const arquivo = cde
  .table(
    "arquivo",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id").notNull(),
      revisaoId: uuid("revisao_id").notNull(),
      versaoInterna: integer("versao_interna").notNull(),
      formato: text().$type<Formato>().notNull(),
      /** Em bytes. */
      tamanho: bigint({ mode: "number" }).notNull(),
      sha256: text().notNull(),
      nomeOriginal: text("nome_original").notNull(),
      chaveStorage: text("chave_storage").notNull(),
      autorId: uuid("autor_id")
        .notNull()
        .references(() => usuario.id),
      criadoEm: instante("criado_em").notNull(),
      oQueMudou: text("o_que_mudou"),
    },
    (t) => [
      check("arquivo_o_que_mudou_valido", sql`char_length(${t.oQueMudou}) between 1 and ${MAXIMO_DA_ANOTACAO}`),
      unique("arquivo_formato_unico_na_versao").on(t.revisaoId, t.versaoInterna, t.formato),
      unique("arquivo_chave_unica").on(t.chaveStorage),
      unique("arquivo_projeto_id_unico").on(t.projetoId, t.id),
      unique("arquivo_revisao_id_unico").on(t.projetoId, t.revisaoId, t.id),
      check("arquivo_versao_positiva", sql`${t.versaoInterna} > 0`),
      check("arquivo_formato_valido", sql`${t.formato} in (${CATALOGO_DE_FORMATOS})`),
      check("arquivo_tamanho_positivo", sql`${t.tamanho} > 0`),
      check("arquivo_sha256_valido", sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
      foreignKey({
        name: "arquivo_revisao_do_projeto",
        columns: [t.projetoId, t.revisaoId],
        foreignColumns: [revisao.projetoId, revisao.id],
      }),
    ],
  )
  .enableRLS();

/**
 * Sem FK para a disciplina, a fase e a subpasta: um envio em andamento ou já recusado não pode impedir que elas
 * saiam, nem sumir com elas. Quem confirma confere de novo se ainda existem.
 */
export const envio = cde
  .table(
    "envio",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id")
        .notNull()
        .references(() => projeto.id),
      autorId: uuid("autor_id")
        .notNull()
        .references(() => usuario.id),
      disciplinaId: uuid("disciplina_id").notNull(),
      fase: text().$type<Fase>().notNull(),
      chavePrancha: text("chave_prancha").notNull(),
      codigo: text().notNull(),
      numero: integer().notNull(),
      descricao: text(),
      titulo: text().notNull(),
      versaoDoPadrao: integer("versao_do_padrao").notNull(),
      formato: text().$type<Formato>().notNull(),
      tamanho: bigint({ mode: "number" }).notNull(),
      sha256: text().notNull(),
      md5: text().notNull(),
      nomeOriginal: text("nome_original").notNull(),
      oQueMudou: text("o_que_mudou"),
      pastaId: uuid("pasta_id"),
      situacao: text().$type<SituacaoGravadaDoEnvio>().notNull(),
      motivoDaRecusa: text("motivo_da_recusa"),
      arquivoId: uuid("arquivo_id"),
      validoAte: instante("valido_ate").notNull(),
      criadoEm: instante("criado_em").notNull(),
    },
    (t) => [
      unique("envio_arquivo_unico").on(t.arquivoId),
      check("envio_situacao_valida", sql`${t.situacao} in ('AGUARDANDO', 'CONFIRMADO', 'RECUSADO')`),
      check("envio_arquivo_so_confirmado", sql`(${t.situacao} = 'CONFIRMADO') = (${t.arquivoId} is not null)`),
      check("envio_motivo_so_recusado", sql`(${t.situacao} = 'RECUSADO') = (${t.motivoDaRecusa} is not null)`),
      check("envio_numero_valido", sql`${t.numero} >= 0`),
      check("envio_formato_valido", sql`${t.formato} in (${CATALOGO_DE_FORMATOS})`),
      check("envio_tamanho_positivo", sql`${t.tamanho} > 0`),
      check("envio_sha256_valido", sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
      check("envio_md5_valido", sql`${t.md5} ~ '^[0-9a-f]{32}$'`),
      check("envio_o_que_mudou_valido", sql`char_length(${t.oQueMudou}) between 1 and ${MAXIMO_DA_ANOTACAO}`),
      foreignKey({
        name: "envio_padrao_do_projeto",
        columns: [t.projetoId, t.versaoDoPadrao],
        foreignColumns: [padraoNomenclatura.projetoId, padraoNomenclatura.versao],
      }),
      foreignKey({
        name: "envio_arquivo_do_projeto",
        columns: [t.projetoId, t.arquivoId],
        foreignColumns: [arquivo.projetoId, arquivo.id],
      }),
    ],
  )
  .enableRLS();

export const liberacaoPasta = cde
  .table(
    "liberacao_pasta",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id").notNull(),
      disciplinaId: uuid("disciplina_id").notNull(),
      fase: text().$type<Fase>(),
      pastaId: uuid("pasta_id"),
      equipeId: uuid("equipe_id"),
      membroId: uuid("membro_id"),
      estados: text().array().$type<readonly EstadoLiberavel[]>().notNull(),
      validoAte: instante("valido_ate"),
      liberadaPor: uuid("liberada_por")
        .notNull()
        .references(() => usuario.id),
      criadaEm: instante("criada_em").notNull(),
      encerradaEm: instante("encerrada_em"),
    },
    (t) => [
      unique("liberacao_projeto_id_unico").on(t.projetoId, t.id),
      check("liberacao_equipe_ou_membro", sql`num_nonnulls(${t.equipeId}, ${t.membroId}) = 1`),
      check("liberacao_estados_nao_vazios", sql`cardinality(${t.estados}) > 0`),
      check("liberacao_estados_validos", sql`${t.estados} <@ array['WIP', 'COMPARTILHADO']`),
      // Com a fase nula, a FK da subpasta não confere nada.
      check("liberacao_pasta_exige_fase", sql`${t.pastaId} is null or ${t.fase} is not null`),
      foreignKey({
        name: "liberacao_disciplina_do_projeto",
        columns: [t.projetoId, t.disciplinaId],
        foreignColumns: [disciplina.projetoId, disciplina.id],
      }).onDelete("cascade"),
      foreignKey({
        name: "liberacao_fase_prevista",
        columns: [t.projetoId, t.disciplinaId, t.fase],
        foreignColumns: [disciplinaFase.projetoId, disciplinaFase.disciplinaId, disciplinaFase.fase],
      }).onDelete("cascade"),
      foreignKey({
        name: "liberacao_pasta_do_par",
        columns: [t.projetoId, t.disciplinaId, t.fase, t.pastaId],
        foreignColumns: [pasta.projetoId, pasta.disciplinaId, pasta.fase, pasta.id],
      }).onDelete("cascade"),
      foreignKey({
        name: "liberacao_equipe_do_projeto",
        columns: [t.projetoId, t.equipeId],
        foreignColumns: [equipe.projetoId, equipe.id],
      }),
      foreignKey({
        name: "liberacao_membro_do_projeto",
        columns: [t.projetoId, t.membroId],
        foreignColumns: [membro.projetoId, membro.id],
      }),
    ],
  )
  .enableRLS();

import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  FormatoDeImagem,
  PrioridadeDoApontamento,
  StatusDoApontamento,
  TipoDeApontamento,
  VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import type { SituacaoGravadaDoEnvio } from "@/core/domain/envio";
import { TAMANHO_MAXIMO_DO_NOME, TAMANHO_MAXIMO_DO_TEXTO_LONGO } from "@/core/domain/nome";
import { cde, disciplina, equipe, projeto, usuario } from "./f00-fundacao";
import { arquivo, documento, revisao } from "./f02-documentos";
import { submissao } from "./f03-fluxo";

const instante = (nome: string) => timestamp(nome, { withTimezone: true });

const MAXIMO_CURTO = sql.raw(String(TAMANHO_MAXIMO_DO_NOME));
const MAXIMO_LONGO = sql.raw(String(TAMANHO_MAXIMO_DO_TEXTO_LONGO));

/** Apontamento nunca é apagado: trigger da migração recusa DELETE e TRUNCATE. */
export const apontamento = cde
  .table(
    "apontamento",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id")
        .notNull()
        .references(() => projeto.id),
      tipo: text().$type<TipoDeApontamento>().notNull(),
      disciplinaId: uuid("disciplina_id").notNull(),
      documentoId: uuid("documento_id"),
      revisaoId: uuid("revisao_id"),
      visibilidade: text().$type<VisibilidadeDoApontamento>(),
      numero: integer(),
      servicoParado: boolean("servico_parado"),
      titulo: text().notNull(),
      descricao: text(),
      pavimento: text().notNull(),
      local: text(),
      prioridade: text().$type<PrioridadeDoApontamento>().notNull(),
      status: text().$type<StatusDoApontamento>().notNull(),
      responsavelId: uuid("responsavel_id")
        .notNull()
        .references(() => usuario.id),
      prazo: date({ mode: "string" }).notNull(),
      posicaoTipo: text("posicao_tipo").$type<"PRANCHA">(),
      posicaoArquivoId: uuid("posicao_arquivo_id"),
      posicaoPagina: integer("posicao_pagina"),
      posicaoX: doublePrecision("posicao_x"),
      posicaoY: doublePrecision("posicao_y"),
      documentoRelacionadoId: uuid("documento_relacionado_id"),
      resolvidoNaRevisaoId: uuid("resolvido_na_revisao_id"),
      autorId: uuid("autor_id")
        .notNull()
        .references(() => usuario.id),
      criadoEm: instante("criado_em").notNull(),
      atualizadoEm: instante("atualizado_em").notNull(),
    },
    (t) => [
      unique("apontamento_projeto_id_unico").on(t.projetoId, t.id),
      uniqueIndex("apontamento_rfi_numero_unico").on(t.projetoId, t.numero).where(sql`${t.tipo} = 'RFI'`),
      index("apontamento_projeto_tipo_status_prazo").on(t.projetoId, t.tipo, t.status, t.prazo),
      index("apontamento_projeto_disciplina").on(t.projetoId, t.disciplinaId),
      index("apontamento_projeto_documento").on(t.projetoId, t.documentoId),
      index("apontamento_projeto_documento_relacionado").on(t.projetoId, t.documentoRelacionadoId),
      index("apontamento_projeto_responsavel").on(t.projetoId, t.responsavelId),
      check("apontamento_tipo_valido", sql`${t.tipo} in ('PROJETO', 'RFI')`),
      check(
        "apontamento_visibilidade_valida",
        sql`${t.visibilidade} is null or ${t.visibilidade} in ('INTERNO', 'EQUIPES_SELECIONADAS', 'TODAS_EQUIPES')`,
      ),
      check("apontamento_prioridade_valida", sql`${t.prioridade} in ('BAIXA', 'MEDIA', 'ALTA')`),
      check("apontamento_status_valido", sql`${t.status} in ('ABERTO', 'EM_ANDAMENTO', 'RESOLVIDO', 'ENCERRADO')`),
      check("apontamento_titulo_valido", sql`char_length(${t.titulo}) between 1 and ${MAXIMO_CURTO}`),
      check("apontamento_descricao_valida", sql`char_length(${t.descricao}) between 1 and ${MAXIMO_LONGO}`),
      check("apontamento_pavimento_valido", sql`char_length(${t.pavimento}) between 1 and ${MAXIMO_CURTO}`),
      check("apontamento_local_valido", sql`char_length(${t.local}) between 1 and ${MAXIMO_CURTO}`),
      // Discriminated union (ADR-010): PROJETO vs RFI.
      check(
        "apontamento_tipo_campos",
        sql`(
          ${t.tipo} = 'PROJETO'
          and ${t.visibilidade} is not null
          and ${t.numero} is null
          and ${t.servicoParado} is null
        ) or (
          ${t.tipo} = 'RFI'
          and ${t.visibilidade} is null
          and ${t.documentoId} is not null
          and ${t.revisaoId} is not null
          and ${t.numero} is not null
          and ${t.numero} > 0
          and ${t.servicoParado} is not null
        )`,
      ),
      check("apontamento_par_prancha", sql`(${t.documentoId} is null) = (${t.revisaoId} is null)`),
      check(
        "apontamento_posicao_valida",
        sql`(
          ${t.posicaoTipo} is null
          and ${t.posicaoArquivoId} is null
          and ${t.posicaoPagina} is null
          and ${t.posicaoX} is null
          and ${t.posicaoY} is null
        ) or (
          ${t.revisaoId} is not null
          and ${t.posicaoTipo} = 'PRANCHA'
          and ${t.posicaoArquivoId} is not null
          and ${t.posicaoPagina} is not null
          and ${t.posicaoPagina} >= 1
          and ${t.posicaoX} is not null
          and ${t.posicaoX} between 0 and 1
          and ${t.posicaoY} is not null
          and ${t.posicaoY} between 0 and 1
        )`,
      ),
      check(
        "apontamento_documento_relacionado_diferente",
        sql`${t.documentoRelacionadoId} is null or ${t.documentoId} is null or ${t.documentoRelacionadoId} <> ${t.documentoId}`,
      ),
      foreignKey({
        name: "apontamento_disciplina_do_projeto",
        columns: [t.projetoId, t.disciplinaId],
        foreignColumns: [disciplina.projetoId, disciplina.id],
      }),
      foreignKey({
        name: "apontamento_documento_da_disciplina",
        columns: [t.projetoId, t.disciplinaId, t.documentoId],
        foreignColumns: [documento.projetoId, documento.disciplinaId, documento.id],
      }),
      foreignKey({
        name: "apontamento_revisao_do_documento",
        columns: [t.projetoId, t.documentoId, t.revisaoId],
        foreignColumns: [revisao.projetoId, revisao.documentoId, revisao.id],
      }),
      foreignKey({
        name: "apontamento_posicao_arquivo_da_revisao",
        columns: [t.projetoId, t.revisaoId, t.posicaoArquivoId],
        foreignColumns: [arquivo.projetoId, arquivo.revisaoId, arquivo.id],
      }),
      foreignKey({
        name: "apontamento_documento_relacionado_do_projeto",
        columns: [t.projetoId, t.documentoRelacionadoId],
        foreignColumns: [documento.projetoId, documento.id],
      }),
      foreignKey({
        name: "apontamento_resolvido_na_revisao_do_projeto",
        columns: [t.projetoId, t.resolvidoNaRevisaoId],
        foreignColumns: [revisao.projetoId, revisao.id],
      }),
    ],
  )
  .enableRLS();

export const apontamentoEquipeVisivel = cde
  .table(
    "apontamento_equipe_visivel",
    {
      projetoId: uuid("projeto_id").notNull(),
      apontamentoId: uuid("apontamento_id").notNull(),
      equipeId: uuid("equipe_id").notNull(),
    },
    (t) => [
      primaryKey({ name: "apontamento_equipe_visivel_pk", columns: [t.apontamentoId, t.equipeId] }),
      index("apontamento_equipe_visivel_por_equipe").on(t.projetoId, t.equipeId, t.apontamentoId),
      foreignKey({
        name: "apontamento_equipe_visivel_apontamento",
        columns: [t.projetoId, t.apontamentoId],
        foreignColumns: [apontamento.projetoId, apontamento.id],
      }),
      foreignKey({
        name: "apontamento_equipe_visivel_equipe",
        columns: [t.projetoId, t.equipeId],
        foreignColumns: [equipe.projetoId, equipe.id],
      }).onDelete("cascade"),
    ],
  )
  .enableRLS();

export const apontamentoFaseSeguinte = cde
  .table(
    "apontamento_fase_seguinte",
    {
      projetoId: uuid("projeto_id").notNull(),
      apontamentoId: uuid("apontamento_id").notNull(),
      documentoId: uuid("documento_id").notNull(),
      criadoEm: instante("criado_em").notNull(),
    },
    (t) => [
      primaryKey({ name: "apontamento_fase_seguinte_pk", columns: [t.apontamentoId, t.documentoId] }),
      index("apontamento_fase_seguinte_por_documento").on(t.projetoId, t.documentoId),
      foreignKey({
        name: "apontamento_fase_seguinte_apontamento",
        columns: [t.projetoId, t.apontamentoId],
        foreignColumns: [apontamento.projetoId, apontamento.id],
      }),
      foreignKey({
        name: "apontamento_fase_seguinte_documento",
        columns: [t.projetoId, t.documentoId],
        foreignColumns: [documento.projetoId, documento.id],
      }),
    ],
  )
  .enableRLS();

/** Só recebe INSERT: trigger da migração recusa UPDATE, DELETE e TRUNCATE. */
export const apontamentoComentario = cde
  .table(
    "apontamento_comentario",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id").notNull(),
      apontamentoId: uuid("apontamento_id").notNull(),
      autorId: uuid("autor_id")
        .notNull()
        .references(() => usuario.id),
      texto: text().notNull(),
      criadoEm: instante("criado_em").notNull(),
    },
    (t) => [
      index("apontamento_comentario_do_apontamento").on(t.apontamentoId, t.criadoEm, t.id),
      check("apontamento_comentario_texto_valido", sql`char_length(${t.texto}) between 1 and ${MAXIMO_LONGO}`),
      foreignKey({
        name: "apontamento_comentario_apontamento",
        columns: [t.projetoId, t.apontamentoId],
        foreignColumns: [apontamento.projetoId, apontamento.id],
      }),
    ],
  )
  .enableRLS();

export const apontamentoImagem = cde
  .table(
    "apontamento_imagem",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id").notNull(),
      apontamentoId: uuid("apontamento_id").notNull(),
      formato: text().$type<FormatoDeImagem>().notNull(),
      /** Em bytes. */
      tamanho: bigint({ mode: "number" }).notNull(),
      sha256: text().notNull(),
      nomeOriginal: text("nome_original").notNull(),
      chaveStorage: text("chave_storage").notNull(),
      autorId: uuid("autor_id")
        .notNull()
        .references(() => usuario.id),
      criadoEm: instante("criado_em").notNull(),
    },
    (t) => [
      unique("apontamento_imagem_chave_unica").on(t.chaveStorage),
      unique("apontamento_imagem_projeto_id_unico").on(t.projetoId, t.id),
      index("apontamento_imagem_do_apontamento").on(t.apontamentoId, t.criadoEm, t.id),
      check("apontamento_imagem_formato_valido", sql`${t.formato} in ('PNG', 'JPEG', 'WEBP')`),
      check("apontamento_imagem_tamanho_positivo", sql`${t.tamanho} > 0`),
      check("apontamento_imagem_sha256_valido", sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
      foreignKey({
        name: "apontamento_imagem_apontamento",
        columns: [t.projetoId, t.apontamentoId],
        foreignColumns: [apontamento.projetoId, apontamento.id],
      }),
    ],
  )
  .enableRLS();

/**
 * `imagem_id` não tem FK para `apontamento_imagem` para permitir remover imagens anexadas
 * preservando o histórico do envio confirmado (C22).
 */
export const envioImagemApontamento = cde
  .table(
    "envio_imagem_apontamento",
    {
      id: uuid().primaryKey(),
      projetoId: uuid("projeto_id").notNull(),
      apontamentoId: uuid("apontamento_id").notNull(),
      autorId: uuid("autor_id")
        .notNull()
        .references(() => usuario.id),
      formato: text().$type<FormatoDeImagem>().notNull(),
      tamanho: bigint({ mode: "number" }).notNull(),
      sha256: text().notNull(),
      md5: text().notNull(),
      nomeOriginal: text("nome_original").notNull(),
      situacao: text().$type<SituacaoGravadaDoEnvio>().notNull(),
      motivoDaRecusa: text("motivo_da_recusa"),
      imagemId: uuid("imagem_id"),
      validoAte: instante("valido_ate").notNull(),
      criadoEm: instante("criado_em").notNull(),
    },
    (t) => [
      unique("envio_imagem_imagem_unica").on(t.imagemId),
      check("envio_imagem_situacao_valida", sql`${t.situacao} in ('AGUARDANDO', 'CONFIRMADO', 'RECUSADO')`),
      check("envio_imagem_imagem_so_confirmado", sql`(${t.situacao} = 'CONFIRMADO') = (${t.imagemId} is not null)`),
      check("envio_imagem_motivo_so_recusado", sql`(${t.situacao} = 'RECUSADO') = (${t.motivoDaRecusa} is not null)`),
      check("envio_imagem_formato_valido", sql`${t.formato} in ('PNG', 'JPEG', 'WEBP')`),
      check("envio_imagem_tamanho_positivo", sql`${t.tamanho} > 0`),
      check("envio_imagem_sha256_valido", sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
      check("envio_imagem_md5_valido", sql`${t.md5} ~ '^[0-9a-f]{32}$'`),
      foreignKey({
        name: "envio_imagem_apontamento",
        columns: [t.projetoId, t.apontamentoId],
        foreignColumns: [apontamento.projetoId, apontamento.id],
      }),
    ],
  )
  .enableRLS();

/** Imutável após a submissão sair de PENDENTE: trigger da migração recusa INSERT/UPDATE/DELETE/TRUNCATE. */
export const submissaoDestinoApontamento = cde
  .table(
    "submissao_destino_apontamento",
    {
      projetoId: uuid("projeto_id").notNull(),
      submissaoId: uuid("submissao_id").notNull(),
      apontamentoId: uuid("apontamento_id").notNull(),
      destino: text().$type<"RESOLVER" | "LIBERAR_VISIBILIDADE">().notNull(),
      novaVisibilidade: text("nova_visibilidade").$type<"EQUIPES_SELECIONADAS" | "TODAS_EQUIPES">(),
      novasEquipesIds: uuid("novas_equipes_ids")
        .array()
        .$type<readonly string[]>()
        .notNull()
        .default(sql`'{}'::uuid[]`),
      novoResponsavelId: uuid("novo_responsavel_id").references(() => usuario.id),
    },
    (t) => [
      primaryKey({ name: "submissao_destino_apontamento_pk", columns: [t.submissaoId, t.apontamentoId] }),
      check("submissao_destino_valido", sql`${t.destino} in ('RESOLVER', 'LIBERAR_VISIBILIDADE')`),
      check(
        "submissao_destino_campos",
        sql`(
          ${t.destino} = 'RESOLVER'
          and ${t.novaVisibilidade} is null
          and cardinality(${t.novasEquipesIds}) = 0
          and ${t.novoResponsavelId} is null
        ) or (
          ${t.destino} = 'LIBERAR_VISIBILIDADE'
          and (
            (${t.novaVisibilidade} = 'TODAS_EQUIPES' and cardinality(${t.novasEquipesIds}) = 0)
            or (${t.novaVisibilidade} = 'EQUIPES_SELECIONADAS' and cardinality(${t.novasEquipesIds}) > 0)
          )
        )`,
      ),
      foreignKey({
        name: "submissao_destino_submissao",
        columns: [t.projetoId, t.submissaoId],
        foreignColumns: [submissao.projetoId, submissao.id],
      }),
      foreignKey({
        name: "submissao_destino_apontamento_fk",
        columns: [t.projetoId, t.apontamentoId],
        foreignColumns: [apontamento.projetoId, apontamento.id],
      }),
    ],
  )
  .enableRLS();

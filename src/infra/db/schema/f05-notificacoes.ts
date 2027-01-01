import { sql } from "drizzle-orm";
import { bigint, check, date, foreignKey, index, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import type { TipoDeAviso } from "@/core/domain/aviso";
import { cde, disciplina, membro, usuario } from "./f00-fundacao";
import { documento, liberacaoPasta, revisao } from "./f02-documentos";
import { submissao } from "./f03-fluxo";
import { apontamento } from "./f04-apontamentos";

const instante = (nome: string) => timestamp(nome, { withTimezone: true });

/** Uma linha por fato e pessoa. Só referências: o que a tela mostra é lido na hora, pelo escopo de quem olha. */
export const notificacao = cde
  .table(
    "notificacao",
    {
      id: uuid().primaryKey().defaultRandom(),
      /** Desempata fatos do mesmo instante e diz quais existiam quando a página carregou. Não sai do servidor. */
      ordem: bigint({ mode: "number" }).notNull().generatedAlwaysAsIdentity(),
      projetoId: uuid("projeto_id").notNull(),
      membroId: uuid("membro_id").notNull(),
      tipo: text().$type<TipoDeAviso>().notNull(),
      grupo: uuid().notNull(),
      atorUsuarioId: uuid("ator_usuario_id")
        .notNull()
        .references(() => usuario.id),
      ocorridoEm: instante("ocorrido_em").notNull(),
      disciplinaId: uuid("disciplina_id").notNull(),
      documentoId: uuid("documento_id"),
      revisaoId: uuid("revisao_id"),
      submissaoId: uuid("submissao_id"),
      apontamentoId: uuid("apontamento_id"),
      liberacaoId: uuid("liberacao_id"),
      revisaoBaixadaId: uuid("revisao_baixada_id"),
      lidaEm: instante("lida_em"),
      resumidaEm: instante("resumida_em"),
    },
    (t) => [
      unique("notificacao_ordem_unica").on(t.ordem),
      // O contador, que roda em toda página.
      index("notificacao_nao_lida").on(t.membroId, t.ocorridoEm).where(sql`${t.lidaEm} is null`),
      index("notificacao_do_grupo").on(t.membroId, t.grupo),
      check(
        "notificacao_tipo_e_alvos",
        sql`case
          when ${t.tipo} in ('PEDIDO_DE_APROVACAO', 'PEDIDO_APROVADO', 'PEDIDO_DEVOLVIDO', 'REVISAO_COMPARTILHADA')
            then num_nonnulls(${t.documentoId}, ${t.revisaoId}, ${t.submissaoId}) = 3
              and num_nonnulls(${t.revisaoBaixadaId}, ${t.apontamentoId}, ${t.liberacaoId}) = 0
          when ${t.tipo} = 'REVISAO_PUBLICADA'
            then num_nonnulls(${t.documentoId}, ${t.revisaoId}) = 2
              and num_nonnulls(${t.submissaoId}, ${t.revisaoBaixadaId}, ${t.apontamentoId}, ${t.liberacaoId}) = 0
          when ${t.tipo} = 'REVISAO_SUBSTITUIDA'
            then num_nonnulls(${t.documentoId}, ${t.revisaoId}, ${t.revisaoBaixadaId}) = 3
              and num_nonnulls(${t.apontamentoId}, ${t.liberacaoId}) = 0
          when ${t.tipo} = 'ACESSO_A_PASTA'
            then ${t.liberacaoId} is not null
              and num_nonnulls(${t.documentoId}, ${t.revisaoId}, ${t.submissaoId}, ${t.revisaoBaixadaId}, ${t.apontamentoId}) = 0
          when ${t.tipo} in (
            'APONTAMENTO_ATRIBUIDO', 'PRAZO_ALTERADO', 'APONTAMENTO_COMENTADO',
            'APONTAMENTO_REABERTO', 'APONTAMENTO_RESOLVIDO', 'APONTAMENTO_ENCERRADO'
          )
            then ${t.apontamentoId} is not null
              and num_nonnulls(${t.documentoId}, ${t.revisaoId}, ${t.submissaoId}, ${t.revisaoBaixadaId}, ${t.liberacaoId}) = 0
          else false
        end`,
      ),
      foreignKey({
        name: "notificacao_membro_do_projeto",
        columns: [t.projetoId, t.membroId],
        foreignColumns: [membro.projetoId, membro.id],
      }),
      // Sem a cascata aqui e na liberação, excluir uma disciplina com acessos já avisados passaria a falhar.
      foreignKey({
        name: "notificacao_disciplina_do_projeto",
        columns: [t.projetoId, t.disciplinaId],
        foreignColumns: [disciplina.projetoId, disciplina.id],
      }).onDelete("cascade"),
      foreignKey({
        name: "notificacao_documento_da_disciplina",
        columns: [t.projetoId, t.disciplinaId, t.documentoId],
        foreignColumns: [documento.projetoId, documento.disciplinaId, documento.id],
      }),
      foreignKey({
        name: "notificacao_revisao_do_documento",
        columns: [t.projetoId, t.documentoId, t.revisaoId],
        foreignColumns: [revisao.projetoId, revisao.documentoId, revisao.id],
      }),
      foreignKey({
        name: "notificacao_revisao_baixada_do_documento",
        columns: [t.projetoId, t.documentoId, t.revisaoBaixadaId],
        foreignColumns: [revisao.projetoId, revisao.documentoId, revisao.id],
      }),
      foreignKey({
        name: "notificacao_submissao_do_projeto",
        columns: [t.projetoId, t.submissaoId],
        foreignColumns: [submissao.projetoId, submissao.id],
      }),
      foreignKey({
        name: "notificacao_apontamento_do_projeto",
        columns: [t.projetoId, t.apontamentoId],
        foreignColumns: [apontamento.projetoId, apontamento.id],
      }),
      foreignKey({
        name: "notificacao_liberacao_do_projeto",
        columns: [t.projetoId, t.liberacaoId],
        foreignColumns: [liberacaoPasta.projetoId, liberacaoPasta.id],
      }).onDelete("cascade"),
    ],
  )
  .enableRLS();

/** A reserva do resumo diário de cada pessoa: a chave impede um segundo e-mail no mesmo dia. */
export const resumoEnviado = cde
  .table(
    "resumo_enviado",
    {
      usuarioId: uuid("usuario_id")
        .notNull()
        .references(() => usuario.id),
      /** No calendário de Brasília. */
      dia: date({ mode: "string" }).notNull(),
      situacao: text().$type<"ENVIANDO" | "ENVIADO" | "FALHOU">().notNull(),
      reservadoEm: instante("reservado_em").notNull(),
      concluidoEm: instante("concluido_em"),
    },
    (t) => [
      primaryKey({ name: "resumo_enviado_um_por_dia", columns: [t.usuarioId, t.dia] }),
      check("resumo_enviado_situacao_valida", sql`${t.situacao} in ('ENVIANDO', 'ENVIADO', 'FALHOU')`),
      check("resumo_enviado_conclusao", sql`(${t.situacao} = 'ENVIANDO') = (${t.concluidoEm} is null)`),
    ],
  )
  .enableRLS();

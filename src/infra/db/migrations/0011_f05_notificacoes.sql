CREATE TABLE "cde"."notificacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ordem" bigint GENERATED ALWAYS AS IDENTITY (sequence name "cde"."notificacao_ordem_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"projeto_id" uuid NOT NULL,
	"membro_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"grupo" uuid NOT NULL,
	"ator_usuario_id" uuid NOT NULL,
	"ocorrido_em" timestamp with time zone NOT NULL,
	"disciplina_id" uuid NOT NULL,
	"documento_id" uuid,
	"revisao_id" uuid,
	"submissao_id" uuid,
	"apontamento_id" uuid,
	"liberacao_id" uuid,
	"revisao_baixada_id" uuid,
	"lida_em" timestamp with time zone,
	"resumida_em" timestamp with time zone,
	CONSTRAINT "notificacao_ordem_unica" UNIQUE("ordem"),
	CONSTRAINT "notificacao_tipo_e_alvos" CHECK (case
          when "cde"."notificacao"."tipo" in ('PEDIDO_DE_APROVACAO', 'PEDIDO_APROVADO', 'PEDIDO_DEVOLVIDO', 'REVISAO_COMPARTILHADA')
            then num_nonnulls("cde"."notificacao"."documento_id", "cde"."notificacao"."revisao_id", "cde"."notificacao"."submissao_id") = 3
              and num_nonnulls("cde"."notificacao"."revisao_baixada_id", "cde"."notificacao"."apontamento_id", "cde"."notificacao"."liberacao_id") = 0
          when "cde"."notificacao"."tipo" = 'REVISAO_PUBLICADA'
            then num_nonnulls("cde"."notificacao"."documento_id", "cde"."notificacao"."revisao_id") = 2
              and num_nonnulls("cde"."notificacao"."submissao_id", "cde"."notificacao"."revisao_baixada_id", "cde"."notificacao"."apontamento_id", "cde"."notificacao"."liberacao_id") = 0
          when "cde"."notificacao"."tipo" = 'REVISAO_SUBSTITUIDA'
            then num_nonnulls("cde"."notificacao"."documento_id", "cde"."notificacao"."revisao_id", "cde"."notificacao"."revisao_baixada_id") = 3
              and num_nonnulls("cde"."notificacao"."apontamento_id", "cde"."notificacao"."liberacao_id") = 0
          when "cde"."notificacao"."tipo" = 'ACESSO_A_PASTA'
            then "cde"."notificacao"."liberacao_id" is not null
              and num_nonnulls("cde"."notificacao"."documento_id", "cde"."notificacao"."revisao_id", "cde"."notificacao"."submissao_id", "cde"."notificacao"."revisao_baixada_id", "cde"."notificacao"."apontamento_id") = 0
          when "cde"."notificacao"."tipo" in (
            'APONTAMENTO_ATRIBUIDO', 'PRAZO_ALTERADO', 'APONTAMENTO_COMENTADO',
            'APONTAMENTO_REABERTO', 'APONTAMENTO_RESOLVIDO', 'APONTAMENTO_ENCERRADO'
          )
            then "cde"."notificacao"."apontamento_id" is not null
              and num_nonnulls("cde"."notificacao"."documento_id", "cde"."notificacao"."revisao_id", "cde"."notificacao"."submissao_id", "cde"."notificacao"."revisao_baixada_id", "cde"."notificacao"."liberacao_id") = 0
          else false
        end)
);
--> statement-breakpoint
ALTER TABLE "cde"."notificacao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."resumo_enviado" (
	"usuario_id" uuid NOT NULL,
	"dia" date NOT NULL,
	"situacao" text NOT NULL,
	"reservado_em" timestamp with time zone NOT NULL,
	"concluido_em" timestamp with time zone,
	CONSTRAINT "resumo_enviado_um_por_dia" PRIMARY KEY("usuario_id","dia"),
	CONSTRAINT "resumo_enviado_situacao_valida" CHECK ("cde"."resumo_enviado"."situacao" in ('ENVIANDO', 'ENVIADO', 'FALHOU')),
	CONSTRAINT "resumo_enviado_conclusao" CHECK (("cde"."resumo_enviado"."situacao" = 'ENVIANDO') = ("cde"."resumo_enviado"."concluido_em" is null))
);
--> statement-breakpoint
ALTER TABLE "cde"."resumo_enviado" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cde"."usuario" ADD COLUMN "resumo_por_email" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- Antes das chaves estrangeiras, porque uma delas aponta para esta.
ALTER TABLE "cde"."liberacao_pasta" ADD CONSTRAINT "liberacao_projeto_id_unico" UNIQUE("projeto_id","id");--> statement-breakpoint
ALTER TABLE "cde"."notificacao" ADD CONSTRAINT "notificacao_ator_usuario_id_usuario_id_fk" FOREIGN KEY ("ator_usuario_id") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."notificacao" ADD CONSTRAINT "notificacao_membro_do_projeto" FOREIGN KEY ("projeto_id","membro_id") REFERENCES "cde"."membro"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."notificacao" ADD CONSTRAINT "notificacao_disciplina_do_projeto" FOREIGN KEY ("projeto_id","disciplina_id") REFERENCES "cde"."disciplina"("projeto_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."notificacao" ADD CONSTRAINT "notificacao_documento_da_disciplina" FOREIGN KEY ("projeto_id","disciplina_id","documento_id") REFERENCES "cde"."documento"("projeto_id","disciplina_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."notificacao" ADD CONSTRAINT "notificacao_revisao_do_documento" FOREIGN KEY ("projeto_id","documento_id","revisao_id") REFERENCES "cde"."revisao"("projeto_id","documento_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."notificacao" ADD CONSTRAINT "notificacao_revisao_baixada_do_documento" FOREIGN KEY ("projeto_id","documento_id","revisao_baixada_id") REFERENCES "cde"."revisao"("projeto_id","documento_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."notificacao" ADD CONSTRAINT "notificacao_submissao_do_projeto" FOREIGN KEY ("projeto_id","submissao_id") REFERENCES "cde"."submissao"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."notificacao" ADD CONSTRAINT "notificacao_apontamento_do_projeto" FOREIGN KEY ("projeto_id","apontamento_id") REFERENCES "cde"."apontamento"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."notificacao" ADD CONSTRAINT "notificacao_liberacao_do_projeto" FOREIGN KEY ("projeto_id","liberacao_id") REFERENCES "cde"."liberacao_pasta"("projeto_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."resumo_enviado" ADD CONSTRAINT "resumo_enviado_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notificacao_nao_lida" ON "cde"."notificacao" USING btree ("membro_id","ocorrido_em") WHERE "cde"."notificacao"."lida_em" is null;--> statement-breakpoint
CREATE INDEX "notificacao_do_grupo" ON "cde"."notificacao" USING btree ("membro_id","grupo");

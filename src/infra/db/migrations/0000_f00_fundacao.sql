CREATE SCHEMA "cde";
--> statement-breakpoint
CREATE TABLE "cde"."convite" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"email" text NOT NULL,
	"papel" text NOT NULL,
	"equipe_id" uuid,
	"token_hash" text NOT NULL,
	"situacao" text NOT NULL,
	"valido_ate" timestamp with time zone NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "convite_token_unico" UNIQUE("token_hash"),
	CONSTRAINT "convite_email_minusculo" CHECK ("cde"."convite"."email" = lower("cde"."convite"."email")),
	CONSTRAINT "convite_papel_valido" CHECK ("cde"."convite"."papel" in ('COORDENADOR', 'PROJETISTA', 'OBRA', 'LEITOR')),
	CONSTRAINT "convite_papel_e_equipe" CHECK (("cde"."convite"."papel" = 'PROJETISTA') = ("cde"."convite"."equipe_id" is not null)),
	CONSTRAINT "convite_situacao_valida" CHECK ("cde"."convite"."situacao" in ('PENDENTE', 'ACEITO', 'CANCELADO')),
	CONSTRAINT "convite_token_em_hash" CHECK ("cde"."convite"."token_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "cde"."convite" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."disciplina" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"codigo" text NOT NULL,
	"nome" text NOT NULL,
	"equipe_id" uuid,
	CONSTRAINT "disciplina_codigo_unico" UNIQUE("projeto_id","codigo")
);
--> statement-breakpoint
ALTER TABLE "cde"."disciplina" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."equipe" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"encerrada_em" timestamp with time zone,
	CONSTRAINT "equipe_projeto_id_unico" UNIQUE("projeto_id","id")
);
--> statement-breakpoint
ALTER TABLE "cde"."equipe" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."evento" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cde"."evento_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"tipo" text NOT NULL,
	"projeto_id" uuid,
	"ator_usuario_id" uuid,
	"alvo_tipo" text NOT NULL,
	"alvo_id" uuid NOT NULL,
	"antes" jsonb,
	"depois" jsonb,
	"ocorrido_em" timestamp with time zone NOT NULL,
	CONSTRAINT "evento_projeto_nulo_so_em_conta" CHECK (("cde"."evento"."projeto_id" is null) = ("cde"."evento"."tipo" = 'ADMINISTRADOR_CONCEDIDO')),
	CONSTRAINT "evento_ator_nulo_so_do_operador" CHECK (("cde"."evento"."ator_usuario_id" is null) = ("cde"."evento"."tipo" = 'ADMINISTRADOR_CONCEDIDO'))
);
--> statement-breakpoint
ALTER TABLE "cde"."evento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."membro" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"papel" text NOT NULL,
	"equipe_id" uuid,
	"desde" timestamp with time zone NOT NULL,
	"encerrado_em" timestamp with time zone,
	CONSTRAINT "membro_papel_valido" CHECK ("cde"."membro"."papel" in ('COORDENADOR', 'PROJETISTA', 'OBRA', 'LEITOR')),
	CONSTRAINT "membro_papel_e_equipe" CHECK (("cde"."membro"."papel" = 'PROJETISTA') = ("cde"."membro"."equipe_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "cde"."membro" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."projeto" (
	"id" uuid PRIMARY KEY NOT NULL,
	"codigo" text NOT NULL,
	"nome" text NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "projeto_codigo_unico" UNIQUE("codigo"),
	CONSTRAINT "projeto_codigo_formato" CHECK ("cde"."projeto"."codigo" ~ '^[A-Z0-9]{2,6}$')
);
--> statement-breakpoint
ALTER TABLE "cde"."projeto" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."usuario" (
	"id" uuid PRIMARY KEY NOT NULL,
	"identidade_externa" text NOT NULL,
	"email" text NOT NULL,
	"nome" text NOT NULL,
	"email_confirmado_em" timestamp with time zone,
	"admin_geral" boolean DEFAULT false NOT NULL,
	CONSTRAINT "usuario_identidade_unica" UNIQUE("identidade_externa"),
	CONSTRAINT "usuario_email_unico" UNIQUE("email"),
	CONSTRAINT "usuario_email_minusculo" CHECK ("cde"."usuario"."email" = lower("cde"."usuario"."email"))
);
--> statement-breakpoint
ALTER TABLE "cde"."usuario" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cde"."convite" ADD CONSTRAINT "convite_projeto_id_projeto_id_fk" FOREIGN KEY ("projeto_id") REFERENCES "cde"."projeto"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."convite" ADD CONSTRAINT "convite_equipe_do_projeto" FOREIGN KEY ("projeto_id","equipe_id") REFERENCES "cde"."equipe"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."disciplina" ADD CONSTRAINT "disciplina_projeto_id_projeto_id_fk" FOREIGN KEY ("projeto_id") REFERENCES "cde"."projeto"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."disciplina" ADD CONSTRAINT "disciplina_equipe_do_projeto" FOREIGN KEY ("projeto_id","equipe_id") REFERENCES "cde"."equipe"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."equipe" ADD CONSTRAINT "equipe_projeto_id_projeto_id_fk" FOREIGN KEY ("projeto_id") REFERENCES "cde"."projeto"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."evento" ADD CONSTRAINT "evento_projeto_id_projeto_id_fk" FOREIGN KEY ("projeto_id") REFERENCES "cde"."projeto"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."evento" ADD CONSTRAINT "evento_ator_usuario_id_usuario_id_fk" FOREIGN KEY ("ator_usuario_id") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."membro" ADD CONSTRAINT "membro_projeto_id_projeto_id_fk" FOREIGN KEY ("projeto_id") REFERENCES "cde"."projeto"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."membro" ADD CONSTRAINT "membro_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."membro" ADD CONSTRAINT "membro_equipe_do_projeto" FOREIGN KEY ("projeto_id","equipe_id") REFERENCES "cde"."equipe"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "convite_pendente_unico" ON "cde"."convite" USING btree ("projeto_id","email") WHERE "cde"."convite"."situacao" = 'PENDENTE';--> statement-breakpoint
CREATE INDEX "convite_pendente_por_email" ON "cde"."convite" USING btree ("email") WHERE "cde"."convite"."situacao" = 'PENDENTE';--> statement-breakpoint
CREATE UNIQUE INDEX "equipe_nome_unico" ON "cde"."equipe" USING btree ("projeto_id","nome") WHERE "cde"."equipe"."encerrada_em" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "membro_ativo_unico" ON "cde"."membro" USING btree ("projeto_id","usuario_id") WHERE "cde"."membro"."encerrado_em" is null;--> statement-breakpoint
CREATE INDEX "membro_usuario" ON "cde"."membro" USING btree ("usuario_id");
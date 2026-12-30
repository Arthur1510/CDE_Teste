CREATE TABLE "cde"."arquivo" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"revisao_id" uuid NOT NULL,
	"versao_interna" integer NOT NULL,
	"formato" text NOT NULL,
	"tamanho" bigint NOT NULL,
	"sha256" text NOT NULL,
	"nome_original" text NOT NULL,
	"chave_storage" text NOT NULL,
	"autor_id" uuid NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "arquivo_formato_unico_na_versao" UNIQUE("revisao_id","versao_interna","formato"),
	CONSTRAINT "arquivo_chave_unica" UNIQUE("chave_storage"),
	CONSTRAINT "arquivo_projeto_id_unico" UNIQUE("projeto_id","id"),
	CONSTRAINT "arquivo_versao_positiva" CHECK ("cde"."arquivo"."versao_interna" > 0),
	CONSTRAINT "arquivo_formato_valido" CHECK ("cde"."arquivo"."formato" in ('PDF', 'DWG', 'DXF', 'IFC', 'RVT', 'RFA', 'NWD', 'NWC', 'PLN', 'SKP', 'DGN')),
	CONSTRAINT "arquivo_tamanho_positivo" CHECK ("cde"."arquivo"."tamanho" > 0),
	CONSTRAINT "arquivo_sha256_valido" CHECK ("cde"."arquivo"."sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "cde"."arquivo" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."documento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"disciplina_id" uuid NOT NULL,
	"fase" text NOT NULL,
	"chave_prancha" text NOT NULL,
	"pasta_id" uuid,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "documento_prancha_unica" UNIQUE("projeto_id","fase","chave_prancha"),
	CONSTRAINT "documento_projeto_id_unico" UNIQUE("projeto_id","id")
);
--> statement-breakpoint
ALTER TABLE "cde"."documento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."envio" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"autor_id" uuid NOT NULL,
	"disciplina_id" uuid NOT NULL,
	"fase" text NOT NULL,
	"chave_prancha" text NOT NULL,
	"codigo" text NOT NULL,
	"numero" integer NOT NULL,
	"descricao" text,
	"titulo" text NOT NULL,
	"versao_do_padrao" integer NOT NULL,
	"formato" text NOT NULL,
	"tamanho" bigint NOT NULL,
	"sha256" text NOT NULL,
	"md5" text NOT NULL,
	"nome_original" text NOT NULL,
	"pasta_id" uuid,
	"situacao" text NOT NULL,
	"motivo_da_recusa" text,
	"arquivo_id" uuid,
	"valido_ate" timestamp with time zone NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "envio_arquivo_unico" UNIQUE("arquivo_id"),
	CONSTRAINT "envio_situacao_valida" CHECK ("cde"."envio"."situacao" in ('AGUARDANDO', 'CONFIRMADO', 'RECUSADO')),
	CONSTRAINT "envio_arquivo_so_confirmado" CHECK (("cde"."envio"."situacao" = 'CONFIRMADO') = ("cde"."envio"."arquivo_id" is not null)),
	CONSTRAINT "envio_motivo_so_recusado" CHECK (("cde"."envio"."situacao" = 'RECUSADO') = ("cde"."envio"."motivo_da_recusa" is not null)),
	CONSTRAINT "envio_numero_valido" CHECK ("cde"."envio"."numero" >= 0),
	CONSTRAINT "envio_formato_valido" CHECK ("cde"."envio"."formato" in ('PDF', 'DWG', 'DXF', 'IFC', 'RVT', 'RFA', 'NWD', 'NWC', 'PLN', 'SKP', 'DGN')),
	CONSTRAINT "envio_tamanho_positivo" CHECK ("cde"."envio"."tamanho" > 0),
	CONSTRAINT "envio_sha256_valido" CHECK ("cde"."envio"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "envio_md5_valido" CHECK ("cde"."envio"."md5" ~ '^[0-9a-f]{32}$')
);
--> statement-breakpoint
ALTER TABLE "cde"."envio" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."liberacao_pasta" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"disciplina_id" uuid NOT NULL,
	"fase" text,
	"pasta_id" uuid,
	"equipe_id" uuid,
	"membro_id" uuid,
	"estados" text[] NOT NULL,
	"valido_ate" timestamp with time zone,
	"liberada_por" uuid NOT NULL,
	"criada_em" timestamp with time zone NOT NULL,
	"encerrada_em" timestamp with time zone,
	CONSTRAINT "liberacao_equipe_ou_membro" CHECK (num_nonnulls("cde"."liberacao_pasta"."equipe_id", "cde"."liberacao_pasta"."membro_id") = 1),
	CONSTRAINT "liberacao_estados_nao_vazios" CHECK (cardinality("cde"."liberacao_pasta"."estados") > 0),
	CONSTRAINT "liberacao_estados_validos" CHECK ("cde"."liberacao_pasta"."estados" <@ array['WIP', 'COMPARTILHADO']),
	CONSTRAINT "liberacao_pasta_exige_fase" CHECK ("cde"."liberacao_pasta"."pasta_id" is null or "cde"."liberacao_pasta"."fase" is not null)
);
--> statement-breakpoint
ALTER TABLE "cde"."liberacao_pasta" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."pasta" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"disciplina_id" uuid NOT NULL,
	"fase" text NOT NULL,
	"mae_id" uuid,
	"nome" text NOT NULL,
	"nome_comparavel" text NOT NULL,
	"criada_em" timestamp with time zone NOT NULL,
	"excluida_em" timestamp with time zone,
	CONSTRAINT "pasta_do_par_unica" UNIQUE("projeto_id","disciplina_id","fase","id"),
	CONSTRAINT "pasta_fora_de_si" CHECK ("cde"."pasta"."mae_id" <> "cde"."pasta"."id")
);
--> statement-breakpoint
ALTER TABLE "cde"."pasta" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."revisao" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"documento_id" uuid NOT NULL,
	"numero" integer NOT NULL,
	"estado" text NOT NULL,
	"versao_atual" integer NOT NULL,
	"versao_do_padrao" integer NOT NULL,
	"codigo" text NOT NULL,
	"descricao" text,
	"titulo" text NOT NULL,
	"criada_em" timestamp with time zone NOT NULL,
	CONSTRAINT "revisao_numero_unico" UNIQUE("documento_id","numero"),
	CONSTRAINT "revisao_projeto_id_unico" UNIQUE("projeto_id","id"),
	CONSTRAINT "revisao_numero_valido" CHECK ("cde"."revisao"."numero" >= 0),
	CONSTRAINT "revisao_estado_valido" CHECK ("cde"."revisao"."estado" in ('WIP', 'COMPARTILHADO', 'PUBLICADO', 'ARQUIVADO')),
	CONSTRAINT "revisao_versao_positiva" CHECK ("cde"."revisao"."versao_atual" > 0)
);
--> statement-breakpoint
ALTER TABLE "cde"."revisao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- O valor padrão existe só para preencher os projetos que já estavam gravados. Um teste o compara com
-- FORMATOS_INICIAIS, em src/core/domain/.
ALTER TABLE "cde"."projeto" ADD COLUMN "formatos_aceitos" text[] DEFAULT ARRAY['PDF', 'DWG', 'DXF', 'IFC', 'RVT'] NOT NULL;--> statement-breakpoint
ALTER TABLE "cde"."projeto" ALTER COLUMN "formatos_aceitos" DROP DEFAULT;--> statement-breakpoint
-- Antes das FKs que dependem delas: o drizzle-kit as gera depois, e a migração falharia.
ALTER TABLE "cde"."membro" ADD CONSTRAINT "membro_projeto_id_unico" UNIQUE("projeto_id","id");--> statement-breakpoint
ALTER TABLE "cde"."disciplina_fase" ADD CONSTRAINT "disciplina_fase_projeto_unica" UNIQUE("projeto_id","disciplina_id","fase");--> statement-breakpoint
ALTER TABLE "cde"."arquivo" ADD CONSTRAINT "arquivo_autor_id_usuario_id_fk" FOREIGN KEY ("autor_id") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."arquivo" ADD CONSTRAINT "arquivo_revisao_do_projeto" FOREIGN KEY ("projeto_id","revisao_id") REFERENCES "cde"."revisao"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."documento" ADD CONSTRAINT "documento_fase_prevista" FOREIGN KEY ("projeto_id","disciplina_id","fase") REFERENCES "cde"."disciplina_fase"("projeto_id","disciplina_id","fase") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."documento" ADD CONSTRAINT "documento_pasta_do_par" FOREIGN KEY ("projeto_id","disciplina_id","fase","pasta_id") REFERENCES "cde"."pasta"("projeto_id","disciplina_id","fase","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."envio" ADD CONSTRAINT "envio_projeto_id_projeto_id_fk" FOREIGN KEY ("projeto_id") REFERENCES "cde"."projeto"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."envio" ADD CONSTRAINT "envio_autor_id_usuario_id_fk" FOREIGN KEY ("autor_id") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."envio" ADD CONSTRAINT "envio_padrao_do_projeto" FOREIGN KEY ("projeto_id","versao_do_padrao") REFERENCES "cde"."padrao_nomenclatura"("projeto_id","versao") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."envio" ADD CONSTRAINT "envio_arquivo_do_projeto" FOREIGN KEY ("projeto_id","arquivo_id") REFERENCES "cde"."arquivo"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."liberacao_pasta" ADD CONSTRAINT "liberacao_pasta_liberada_por_usuario_id_fk" FOREIGN KEY ("liberada_por") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."liberacao_pasta" ADD CONSTRAINT "liberacao_disciplina_do_projeto" FOREIGN KEY ("projeto_id","disciplina_id") REFERENCES "cde"."disciplina"("projeto_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."liberacao_pasta" ADD CONSTRAINT "liberacao_fase_prevista" FOREIGN KEY ("projeto_id","disciplina_id","fase") REFERENCES "cde"."disciplina_fase"("projeto_id","disciplina_id","fase") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."liberacao_pasta" ADD CONSTRAINT "liberacao_pasta_do_par" FOREIGN KEY ("projeto_id","disciplina_id","fase","pasta_id") REFERENCES "cde"."pasta"("projeto_id","disciplina_id","fase","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."liberacao_pasta" ADD CONSTRAINT "liberacao_equipe_do_projeto" FOREIGN KEY ("projeto_id","equipe_id") REFERENCES "cde"."equipe"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."liberacao_pasta" ADD CONSTRAINT "liberacao_membro_do_projeto" FOREIGN KEY ("projeto_id","membro_id") REFERENCES "cde"."membro"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."pasta" ADD CONSTRAINT "pasta_fase_prevista" FOREIGN KEY ("projeto_id","disciplina_id","fase") REFERENCES "cde"."disciplina_fase"("projeto_id","disciplina_id","fase") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."pasta" ADD CONSTRAINT "pasta_mae_do_par" FOREIGN KEY ("projeto_id","disciplina_id","fase","mae_id") REFERENCES "cde"."pasta"("projeto_id","disciplina_id","fase","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."revisao" ADD CONSTRAINT "revisao_documento_do_projeto" FOREIGN KEY ("projeto_id","documento_id") REFERENCES "cde"."documento"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."revisao" ADD CONSTRAINT "revisao_padrao_do_projeto" FOREIGN KEY ("projeto_id","versao_do_padrao") REFERENCES "cde"."padrao_nomenclatura"("projeto_id","versao") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documento_lugar" ON "cde"."documento" USING btree ("disciplina_id","fase","pasta_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pasta_nome_unico_na_fase" ON "cde"."pasta" USING btree ("disciplina_id","fase","nome_comparavel") WHERE "cde"."pasta"."mae_id" is null and "cde"."pasta"."excluida_em" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "pasta_nome_unico_na_mae" ON "cde"."pasta" USING btree ("mae_id","nome_comparavel") WHERE "cde"."pasta"."mae_id" is not null and "cde"."pasta"."excluida_em" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "revisao_estado_unico" ON "cde"."revisao" USING btree ("documento_id","estado") WHERE "cde"."revisao"."estado" <> 'ARQUIVADO';--> statement-breakpoint
ALTER TABLE "cde"."projeto" ADD CONSTRAINT "projeto_formatos_nao_vazios" CHECK (cardinality("cde"."projeto"."formatos_aceitos") > 0);--> statement-breakpoint
ALTER TABLE "cde"."projeto" ADD CONSTRAINT "projeto_formatos_validos" CHECK ("cde"."projeto"."formatos_aceitos" <@ array['PDF', 'DWG', 'DXF', 'IFC', 'RVT', 'RFA', 'NWD', 'NWC', 'PLN', 'SKP', 'DGN']);
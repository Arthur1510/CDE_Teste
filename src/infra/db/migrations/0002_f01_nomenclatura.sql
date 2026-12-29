CREATE TABLE "cde"."disciplina_fase" (
	"projeto_id" uuid NOT NULL,
	"disciplina_id" uuid NOT NULL,
	"fase" text NOT NULL,
	CONSTRAINT "disciplina_fase_pk" PRIMARY KEY("disciplina_id","fase"),
	CONSTRAINT "disciplina_fase_valida" CHECK ("cde"."disciplina_fase"."fase" in ('ESTUDO_PRELIMINAR', 'ANTEPROJETO', 'LEGAL', 'PRE_EXECUTIVO', 'EXECUTIVO'))
);
--> statement-breakpoint
ALTER TABLE "cde"."disciplina_fase" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."estrutura_pastas" (
	"projeto_id" uuid PRIMARY KEY NOT NULL,
	"versao" integer NOT NULL,
	"ordem" text NOT NULL,
	"fases_da_obra" text[] NOT NULL,
	CONSTRAINT "estrutura_versao_positiva" CHECK ("cde"."estrutura_pastas"."versao" > 0),
	CONSTRAINT "estrutura_ordem_valida" CHECK ("cde"."estrutura_pastas"."ordem" in ('DISCIPLINA_FASE', 'FASE_DISCIPLINA')),
	CONSTRAINT "estrutura_fases_da_obra_nao_vazia" CHECK (cardinality("cde"."estrutura_pastas"."fases_da_obra") > 0),
	CONSTRAINT "estrutura_fases_da_obra_validas" CHECK ("cde"."estrutura_pastas"."fases_da_obra" <@ array['ESTUDO_PRELIMINAR', 'ANTEPROJETO', 'LEGAL', 'PRE_EXECUTIVO', 'EXECUTIVO'])
);
--> statement-breakpoint
ALTER TABLE "cde"."estrutura_pastas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."padrao_nomenclatura" (
	"projeto_id" uuid NOT NULL,
	"versao" integer NOT NULL,
	"definicao" jsonb NOT NULL,
	CONSTRAINT "padrao_nomenclatura_pk" PRIMARY KEY("projeto_id","versao"),
	CONSTRAINT "padrao_versao_positiva" CHECK ("cde"."padrao_nomenclatura"."versao" > 0)
);
--> statement-breakpoint
ALTER TABLE "cde"."padrao_nomenclatura" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Antes da FK que depende dela: o drizzle-kit a gera depois, e a migração falharia.
ALTER TABLE "cde"."disciplina" ADD CONSTRAINT "disciplina_projeto_id_unico" UNIQUE("projeto_id","id");--> statement-breakpoint
ALTER TABLE "cde"."disciplina_fase" ADD CONSTRAINT "disciplina_fase_do_projeto" FOREIGN KEY ("projeto_id","disciplina_id") REFERENCES "cde"."disciplina"("projeto_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."estrutura_pastas" ADD CONSTRAINT "estrutura_pastas_projeto_id_projeto_id_fk" FOREIGN KEY ("projeto_id") REFERENCES "cde"."projeto"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."padrao_nomenclatura" ADD CONSTRAINT "padrao_nomenclatura_projeto_id_projeto_id_fk" FOREIGN KEY ("projeto_id") REFERENCES "cde"."projeto"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."disciplina" ADD CONSTRAINT "disciplina_codigo_formato" CHECK ("cde"."disciplina"."codigo" ~ '^[A-Z0-9]{2,6}$');
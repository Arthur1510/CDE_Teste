CREATE TABLE "cde"."apontamento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"disciplina_id" uuid NOT NULL,
	"documento_id" uuid,
	"revisao_id" uuid,
	"visibilidade" text,
	"numero" integer,
	"servico_parado" boolean,
	"titulo" text NOT NULL,
	"descricao" text,
	"pavimento" text NOT NULL,
	"local" text,
	"prioridade" text NOT NULL,
	"status" text NOT NULL,
	"responsavel_id" uuid NOT NULL,
	"prazo" date NOT NULL,
	"posicao_tipo" text,
	"posicao_arquivo_id" uuid,
	"posicao_pagina" integer,
	"posicao_x" double precision,
	"posicao_y" double precision,
	"documento_relacionado_id" uuid,
	"resolvido_na_revisao_id" uuid,
	"autor_id" uuid NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	"atualizado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "apontamento_projeto_id_unico" UNIQUE("projeto_id","id"),
	CONSTRAINT "apontamento_tipo_valido" CHECK ("cde"."apontamento"."tipo" in ('PROJETO', 'RFI')),
	CONSTRAINT "apontamento_visibilidade_valida" CHECK ("cde"."apontamento"."visibilidade" is null or "cde"."apontamento"."visibilidade" in ('INTERNO', 'EQUIPES_SELECIONADAS', 'TODAS_EQUIPES')),
	CONSTRAINT "apontamento_prioridade_valida" CHECK ("cde"."apontamento"."prioridade" in ('BAIXA', 'MEDIA', 'ALTA')),
	CONSTRAINT "apontamento_status_valido" CHECK ("cde"."apontamento"."status" in ('ABERTO', 'EM_ANDAMENTO', 'RESOLVIDO', 'ENCERRADO')),
	CONSTRAINT "apontamento_titulo_valido" CHECK (char_length("cde"."apontamento"."titulo") between 1 and 120),
	CONSTRAINT "apontamento_descricao_valida" CHECK (char_length("cde"."apontamento"."descricao") between 1 and 1000),
	CONSTRAINT "apontamento_pavimento_valido" CHECK (char_length("cde"."apontamento"."pavimento") between 1 and 120),
	CONSTRAINT "apontamento_local_valido" CHECK (char_length("cde"."apontamento"."local") between 1 and 120),
	CONSTRAINT "apontamento_tipo_campos" CHECK ((
          "cde"."apontamento"."tipo" = 'PROJETO'
          and "cde"."apontamento"."visibilidade" is not null
          and "cde"."apontamento"."numero" is null
          and "cde"."apontamento"."servico_parado" is null
        ) or (
          "cde"."apontamento"."tipo" = 'RFI'
          and "cde"."apontamento"."visibilidade" is null
          and "cde"."apontamento"."documento_id" is not null
          and "cde"."apontamento"."revisao_id" is not null
          and "cde"."apontamento"."numero" is not null
          and "cde"."apontamento"."numero" > 0
          and "cde"."apontamento"."servico_parado" is not null
        )),
	CONSTRAINT "apontamento_par_prancha" CHECK (("cde"."apontamento"."documento_id" is null) = ("cde"."apontamento"."revisao_id" is null)),
	CONSTRAINT "apontamento_posicao_valida" CHECK ((
          "cde"."apontamento"."posicao_tipo" is null
          and "cde"."apontamento"."posicao_arquivo_id" is null
          and "cde"."apontamento"."posicao_pagina" is null
          and "cde"."apontamento"."posicao_x" is null
          and "cde"."apontamento"."posicao_y" is null
        ) or (
          "cde"."apontamento"."revisao_id" is not null
          and "cde"."apontamento"."posicao_tipo" = 'PRANCHA'
          and "cde"."apontamento"."posicao_arquivo_id" is not null
          and "cde"."apontamento"."posicao_pagina" is not null
          and "cde"."apontamento"."posicao_pagina" >= 1
          and "cde"."apontamento"."posicao_x" is not null
          and "cde"."apontamento"."posicao_x" between 0 and 1
          and "cde"."apontamento"."posicao_y" is not null
          and "cde"."apontamento"."posicao_y" between 0 and 1
        )),
	CONSTRAINT "apontamento_documento_relacionado_diferente" CHECK ("cde"."apontamento"."documento_relacionado_id" is null or "cde"."apontamento"."documento_id" is null or "cde"."apontamento"."documento_relacionado_id" <> "cde"."apontamento"."documento_id")
);
--> statement-breakpoint
ALTER TABLE "cde"."apontamento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."apontamento_comentario" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"apontamento_id" uuid NOT NULL,
	"autor_id" uuid NOT NULL,
	"texto" text NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "apontamento_comentario_texto_valido" CHECK (char_length("cde"."apontamento_comentario"."texto") between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "cde"."apontamento_comentario" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."apontamento_equipe_visivel" (
	"projeto_id" uuid NOT NULL,
	"apontamento_id" uuid NOT NULL,
	"equipe_id" uuid NOT NULL,
	CONSTRAINT "apontamento_equipe_visivel_pk" PRIMARY KEY("apontamento_id","equipe_id")
);
--> statement-breakpoint
ALTER TABLE "cde"."apontamento_equipe_visivel" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."apontamento_fase_seguinte" (
	"projeto_id" uuid NOT NULL,
	"apontamento_id" uuid NOT NULL,
	"documento_id" uuid NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "apontamento_fase_seguinte_pk" PRIMARY KEY("apontamento_id","documento_id")
);
--> statement-breakpoint
ALTER TABLE "cde"."apontamento_fase_seguinte" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."apontamento_imagem" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"apontamento_id" uuid NOT NULL,
	"formato" text NOT NULL,
	"tamanho" bigint NOT NULL,
	"sha256" text NOT NULL,
	"nome_original" text NOT NULL,
	"chave_storage" text NOT NULL,
	"autor_id" uuid NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "apontamento_imagem_chave_unica" UNIQUE("chave_storage"),
	CONSTRAINT "apontamento_imagem_projeto_id_unico" UNIQUE("projeto_id","id"),
	CONSTRAINT "apontamento_imagem_formato_valido" CHECK ("cde"."apontamento_imagem"."formato" in ('PNG', 'JPEG', 'WEBP')),
	CONSTRAINT "apontamento_imagem_tamanho_positivo" CHECK ("cde"."apontamento_imagem"."tamanho" > 0),
	CONSTRAINT "apontamento_imagem_sha256_valido" CHECK ("cde"."apontamento_imagem"."sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "cde"."apontamento_imagem" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."envio_imagem_apontamento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"apontamento_id" uuid NOT NULL,
	"autor_id" uuid NOT NULL,
	"formato" text NOT NULL,
	"tamanho" bigint NOT NULL,
	"sha256" text NOT NULL,
	"md5" text NOT NULL,
	"nome_original" text NOT NULL,
	"situacao" text NOT NULL,
	"motivo_da_recusa" text,
	"imagem_id" uuid,
	"valido_ate" timestamp with time zone NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "envio_imagem_imagem_unica" UNIQUE("imagem_id"),
	CONSTRAINT "envio_imagem_situacao_valida" CHECK ("cde"."envio_imagem_apontamento"."situacao" in ('AGUARDANDO', 'CONFIRMADO', 'RECUSADO')),
	CONSTRAINT "envio_imagem_imagem_so_confirmado" CHECK (("cde"."envio_imagem_apontamento"."situacao" = 'CONFIRMADO') = ("cde"."envio_imagem_apontamento"."imagem_id" is not null)),
	CONSTRAINT "envio_imagem_motivo_so_recusado" CHECK (("cde"."envio_imagem_apontamento"."situacao" = 'RECUSADO') = ("cde"."envio_imagem_apontamento"."motivo_da_recusa" is not null)),
	CONSTRAINT "envio_imagem_formato_valido" CHECK ("cde"."envio_imagem_apontamento"."formato" in ('PNG', 'JPEG', 'WEBP')),
	CONSTRAINT "envio_imagem_tamanho_positivo" CHECK ("cde"."envio_imagem_apontamento"."tamanho" > 0),
	CONSTRAINT "envio_imagem_sha256_valido" CHECK ("cde"."envio_imagem_apontamento"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "envio_imagem_md5_valido" CHECK ("cde"."envio_imagem_apontamento"."md5" ~ '^[0-9a-f]{32}$')
);
--> statement-breakpoint
ALTER TABLE "cde"."envio_imagem_apontamento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cde"."submissao_destino_apontamento" (
	"projeto_id" uuid NOT NULL,
	"submissao_id" uuid NOT NULL,
	"apontamento_id" uuid NOT NULL,
	"destino" text NOT NULL,
	"nova_visibilidade" text,
	"novas_equipes_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"novo_responsavel_id" uuid,
	CONSTRAINT "submissao_destino_apontamento_pk" PRIMARY KEY("submissao_id","apontamento_id"),
	CONSTRAINT "submissao_destino_valido" CHECK ("cde"."submissao_destino_apontamento"."destino" in ('RESOLVER', 'LIBERAR_VISIBILIDADE')),
	CONSTRAINT "submissao_destino_campos" CHECK ((
          "cde"."submissao_destino_apontamento"."destino" = 'RESOLVER'
          and "cde"."submissao_destino_apontamento"."nova_visibilidade" is null
          and cardinality("cde"."submissao_destino_apontamento"."novas_equipes_ids") = 0
          and "cde"."submissao_destino_apontamento"."novo_responsavel_id" is null
        ) or (
          "cde"."submissao_destino_apontamento"."destino" = 'LIBERAR_VISIBILIDADE'
          and (
            ("cde"."submissao_destino_apontamento"."nova_visibilidade" = 'TODAS_EQUIPES' and cardinality("cde"."submissao_destino_apontamento"."novas_equipes_ids") = 0)
            or ("cde"."submissao_destino_apontamento"."nova_visibilidade" = 'EQUIPES_SELECIONADAS' and cardinality("cde"."submissao_destino_apontamento"."novas_equipes_ids") > 0)
          )
        ))
);
--> statement-breakpoint
ALTER TABLE "cde"."submissao_destino_apontamento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cde"."arquivo" ADD CONSTRAINT "arquivo_revisao_id_unico" UNIQUE("projeto_id","revisao_id","id");--> statement-breakpoint
ALTER TABLE "cde"."documento" ADD CONSTRAINT "documento_disciplina_id_unico" UNIQUE("projeto_id","disciplina_id","id");--> statement-breakpoint
ALTER TABLE "cde"."revisao" ADD CONSTRAINT "revisao_documento_id_unico" UNIQUE("projeto_id","documento_id","id");--> statement-breakpoint
ALTER TABLE "cde"."submissao" ADD CONSTRAINT "submissao_projeto_id_unico" UNIQUE("projeto_id","id");--> statement-breakpoint
ALTER TABLE "cde"."apontamento" ADD CONSTRAINT "apontamento_projeto_id_projeto_id_fk" FOREIGN KEY ("projeto_id") REFERENCES "cde"."projeto"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento" ADD CONSTRAINT "apontamento_responsavel_id_usuario_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento" ADD CONSTRAINT "apontamento_autor_id_usuario_id_fk" FOREIGN KEY ("autor_id") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento" ADD CONSTRAINT "apontamento_disciplina_do_projeto" FOREIGN KEY ("projeto_id","disciplina_id") REFERENCES "cde"."disciplina"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento" ADD CONSTRAINT "apontamento_documento_da_disciplina" FOREIGN KEY ("projeto_id","disciplina_id","documento_id") REFERENCES "cde"."documento"("projeto_id","disciplina_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento" ADD CONSTRAINT "apontamento_revisao_do_documento" FOREIGN KEY ("projeto_id","documento_id","revisao_id") REFERENCES "cde"."revisao"("projeto_id","documento_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento" ADD CONSTRAINT "apontamento_posicao_arquivo_da_revisao" FOREIGN KEY ("projeto_id","revisao_id","posicao_arquivo_id") REFERENCES "cde"."arquivo"("projeto_id","revisao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento" ADD CONSTRAINT "apontamento_documento_relacionado_do_projeto" FOREIGN KEY ("projeto_id","documento_relacionado_id") REFERENCES "cde"."documento"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento" ADD CONSTRAINT "apontamento_resolvido_na_revisao_do_projeto" FOREIGN KEY ("projeto_id","resolvido_na_revisao_id") REFERENCES "cde"."revisao"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento_comentario" ADD CONSTRAINT "apontamento_comentario_autor_id_usuario_id_fk" FOREIGN KEY ("autor_id") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento_comentario" ADD CONSTRAINT "apontamento_comentario_apontamento" FOREIGN KEY ("projeto_id","apontamento_id") REFERENCES "cde"."apontamento"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento_equipe_visivel" ADD CONSTRAINT "apontamento_equipe_visivel_apontamento" FOREIGN KEY ("projeto_id","apontamento_id") REFERENCES "cde"."apontamento"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento_equipe_visivel" ADD CONSTRAINT "apontamento_equipe_visivel_equipe" FOREIGN KEY ("projeto_id","equipe_id") REFERENCES "cde"."equipe"("projeto_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento_fase_seguinte" ADD CONSTRAINT "apontamento_fase_seguinte_apontamento" FOREIGN KEY ("projeto_id","apontamento_id") REFERENCES "cde"."apontamento"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento_fase_seguinte" ADD CONSTRAINT "apontamento_fase_seguinte_documento" FOREIGN KEY ("projeto_id","documento_id") REFERENCES "cde"."documento"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento_imagem" ADD CONSTRAINT "apontamento_imagem_autor_id_usuario_id_fk" FOREIGN KEY ("autor_id") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."apontamento_imagem" ADD CONSTRAINT "apontamento_imagem_apontamento" FOREIGN KEY ("projeto_id","apontamento_id") REFERENCES "cde"."apontamento"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."envio_imagem_apontamento" ADD CONSTRAINT "envio_imagem_apontamento_autor_id_usuario_id_fk" FOREIGN KEY ("autor_id") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."envio_imagem_apontamento" ADD CONSTRAINT "envio_imagem_apontamento" FOREIGN KEY ("projeto_id","apontamento_id") REFERENCES "cde"."apontamento"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."submissao_destino_apontamento" ADD CONSTRAINT "submissao_destino_apontamento_novo_responsavel_id_usuario_id_fk" FOREIGN KEY ("novo_responsavel_id") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."submissao_destino_apontamento" ADD CONSTRAINT "submissao_destino_submissao" FOREIGN KEY ("projeto_id","submissao_id") REFERENCES "cde"."submissao"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."submissao_destino_apontamento" ADD CONSTRAINT "submissao_destino_apontamento_fk" FOREIGN KEY ("projeto_id","apontamento_id") REFERENCES "cde"."apontamento"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "apontamento_rfi_numero_unico" ON "cde"."apontamento" USING btree ("projeto_id","numero") WHERE "cde"."apontamento"."tipo" = 'RFI';--> statement-breakpoint
CREATE INDEX "apontamento_projeto_tipo_status_prazo" ON "cde"."apontamento" USING btree ("projeto_id","tipo","status","prazo");--> statement-breakpoint
CREATE INDEX "apontamento_projeto_disciplina" ON "cde"."apontamento" USING btree ("projeto_id","disciplina_id");--> statement-breakpoint
CREATE INDEX "apontamento_projeto_documento" ON "cde"."apontamento" USING btree ("projeto_id","documento_id");--> statement-breakpoint
CREATE INDEX "apontamento_projeto_documento_relacionado" ON "cde"."apontamento" USING btree ("projeto_id","documento_relacionado_id");--> statement-breakpoint
CREATE INDEX "apontamento_projeto_responsavel" ON "cde"."apontamento" USING btree ("projeto_id","responsavel_id");--> statement-breakpoint
CREATE INDEX "apontamento_comentario_do_apontamento" ON "cde"."apontamento_comentario" USING btree ("apontamento_id","criado_em","id");--> statement-breakpoint
CREATE INDEX "apontamento_equipe_visivel_por_equipe" ON "cde"."apontamento_equipe_visivel" USING btree ("projeto_id","equipe_id","apontamento_id");--> statement-breakpoint
CREATE INDEX "apontamento_fase_seguinte_por_documento" ON "cde"."apontamento_fase_seguinte" USING btree ("projeto_id","documento_id");--> statement-breakpoint
CREATE INDEX "apontamento_imagem_do_apontamento" ON "cde"."apontamento_imagem" USING btree ("apontamento_id","criado_em","id");--> statement-breakpoint
CREATE FUNCTION "cde"."recusar_exclusao_de_apontamento"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
	RAISE EXCEPTION 'Os apontamentos ficam registrados: % recusado em %.', TG_OP, TG_TABLE_NAME
		USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "apontamento_permanente"
BEFORE DELETE OR TRUNCATE ON "cde"."apontamento"
FOR EACH STATEMENT EXECUTE FUNCTION "cde"."recusar_exclusao_de_apontamento"();
--> statement-breakpoint
CREATE FUNCTION "cde"."recusar_mudanca_em_comentario"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
	RAISE EXCEPTION 'Os comentários de apontamentos são imutáveis: % recusado em %.', TG_OP, TG_TABLE_NAME
		USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "apontamento_comentario_imutavel"
BEFORE UPDATE OR DELETE OR TRUNCATE ON "cde"."apontamento_comentario"
FOR EACH STATEMENT EXECUTE FUNCTION "cde"."recusar_mudanca_em_comentario"();
--> statement-breakpoint
CREATE FUNCTION "cde"."exigir_submissao_pendente_no_destino"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
	situacao_atual text;
BEGIN
	IF TG_OP IN ('UPDATE', 'DELETE') THEN
		SELECT "situacao" INTO situacao_atual FROM "cde"."submissao" WHERE "id" = OLD."submissao_id";
		IF situacao_atual IS DISTINCT FROM 'PENDENTE' THEN
			RAISE EXCEPTION 'Os destinos de um pedido já decidido não mudam.'
				USING ERRCODE = 'integrity_constraint_violation';
		END IF;
	END IF;
	IF TG_OP IN ('INSERT', 'UPDATE') THEN
		SELECT "situacao" INTO situacao_atual FROM "cde"."submissao" WHERE "id" = NEW."submissao_id";
		IF situacao_atual IS DISTINCT FROM 'PENDENTE' THEN
			RAISE EXCEPTION 'Os destinos só podem ser gravados em um pedido pendente.'
				USING ERRCODE = 'integrity_constraint_violation';
		END IF;
	END IF;
	RETURN COALESCE(NEW, OLD);
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "submissao_destino_so_pendente"
BEFORE INSERT OR UPDATE OR DELETE ON "cde"."submissao_destino_apontamento"
FOR EACH ROW EXECUTE FUNCTION "cde"."exigir_submissao_pendente_no_destino"();
--> statement-breakpoint
CREATE FUNCTION "cde"."recusar_truncate_em_destino"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
	RAISE EXCEPTION 'Os destinos de pedidos de aprovação não podem ser truncados.'
		USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "submissao_destino_sem_truncate"
BEFORE TRUNCATE ON "cde"."submissao_destino_apontamento"
FOR EACH STATEMENT EXECUTE FUNCTION "cde"."recusar_truncate_em_destino"();
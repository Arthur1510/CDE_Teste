CREATE TABLE "cde"."submissao" (
	"id" uuid PRIMARY KEY NOT NULL,
	"projeto_id" uuid NOT NULL,
	"revisao_id" uuid NOT NULL,
	"versao" integer NOT NULL,
	"situacao" text NOT NULL,
	"o_que_mudou" text,
	"pedida_por" uuid NOT NULL,
	"pedida_em" timestamp with time zone NOT NULL,
	"decidida_por" uuid,
	"decidida_em" timestamp with time zone,
	"motivo" text,
	CONSTRAINT "submissao_situacao_valida" CHECK ("cde"."submissao"."situacao" in ('PENDENTE', 'APROVADA', 'DEVOLVIDA', 'CANCELADA')),
	CONSTRAINT "submissao_versao_positiva" CHECK ("cde"."submissao"."versao" > 0),
	CONSTRAINT "submissao_so_pendente_sem_decisao" CHECK (num_nonnulls("cde"."submissao"."decidida_por", "cde"."submissao"."decidida_em") = case when "cde"."submissao"."situacao" = 'PENDENTE' then 0 else 2 end),
	CONSTRAINT "submissao_motivo_so_devolvida" CHECK (("cde"."submissao"."situacao" = 'DEVOLVIDA') = ("cde"."submissao"."motivo" is not null)),
	CONSTRAINT "submissao_motivo_valido" CHECK (char_length("cde"."submissao"."motivo") between 1 and 1000),
	CONSTRAINT "submissao_o_que_mudou_valido" CHECK (char_length("cde"."submissao"."o_que_mudou") between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "cde"."submissao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cde"."revisao" ADD COLUMN "publicada_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cde"."revisao" ADD COLUMN "publicada_por" uuid;--> statement-breakpoint
ALTER TABLE "cde"."revisao" ADD COLUMN "ressalvas" text;--> statement-breakpoint
-- A data exata não foi guardada: a do compartilhamento é a mais próxima. Quem publicou não se sabe.
UPDATE "cde"."revisao" SET "publicada_em" = "compartilhada_em" WHERE "estado" = 'PUBLICADO';--> statement-breakpoint
ALTER TABLE "cde"."submissao" ADD CONSTRAINT "submissao_pedida_por_usuario_id_fk" FOREIGN KEY ("pedida_por") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."submissao" ADD CONSTRAINT "submissao_decidida_por_usuario_id_fk" FOREIGN KEY ("decidida_por") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cde"."submissao" ADD CONSTRAINT "submissao_revisao_do_projeto" FOREIGN KEY ("projeto_id","revisao_id") REFERENCES "cde"."revisao"("projeto_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "submissao_pendente_unica" ON "cde"."submissao" USING btree ("revisao_id") WHERE "cde"."submissao"."situacao" = 'PENDENTE';--> statement-breakpoint
CREATE UNIQUE INDEX "submissao_aprovada_unica" ON "cde"."submissao" USING btree ("revisao_id") WHERE "cde"."submissao"."situacao" = 'APROVADA';--> statement-breakpoint
CREATE INDEX "submissao_da_revisao" ON "cde"."submissao" USING btree ("revisao_id","pedida_em");--> statement-breakpoint
CREATE INDEX "submissao_fila" ON "cde"."submissao" USING btree ("projeto_id","pedida_em","id") WHERE "cde"."submissao"."situacao" = 'PENDENTE';--> statement-breakpoint
ALTER TABLE "cde"."revisao" ADD CONSTRAINT "revisao_publicada_por_usuario_id_fk" FOREIGN KEY ("publicada_por") REFERENCES "cde"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "evento_do_projeto" ON "cde"."evento" USING btree ("projeto_id","ocorrido_em","id");--> statement-breakpoint
ALTER TABLE "cde"."revisao" ADD CONSTRAINT "revisao_publicada_com_data" CHECK ("cde"."revisao"."estado" <> 'PUBLICADO' or "cde"."revisao"."publicada_em" is not null);--> statement-breakpoint
ALTER TABLE "cde"."revisao" ADD CONSTRAINT "revisao_autor_e_ressalvas_so_publicada" CHECK ("cde"."revisao"."publicada_em" is not null or num_nonnulls("cde"."revisao"."publicada_por", "cde"."revisao"."ressalvas") = 0);--> statement-breakpoint
ALTER TABLE "cde"."revisao" ADD CONSTRAINT "revisao_ressalvas_validas" CHECK (char_length("cde"."revisao"."ressalvas") between 1 and 1000);--> statement-breakpoint
CREATE FUNCTION "cde"."recusar_mudanca_em_submissao"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
	RAISE EXCEPTION 'Os pedidos de aprovação ficam registrados: % recusado em %.', TG_OP, TG_TABLE_NAME
		USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "submissao_permanente"
BEFORE DELETE OR TRUNCATE ON "cde"."submissao"
FOR EACH STATEMENT EXECUTE FUNCTION "cde"."recusar_mudanca_em_submissao"();
--> statement-breakpoint
-- Compara a linha inteira, menos a decisão: uma coluna criada depois já nasce protegida.
CREATE FUNCTION "cde"."permitir_so_a_decisao"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
	decisao CONSTANT text[] := ARRAY['situacao', 'decidida_por', 'decidida_em', 'motivo'];
BEGIN
	IF OLD."situacao" <> 'PENDENTE' THEN
		RAISE EXCEPTION 'Um pedido já decidido não muda.' USING ERRCODE = 'integrity_constraint_violation';
	END IF;
	IF to_jsonb(NEW) - decisao IS DISTINCT FROM to_jsonb(OLD) - decisao THEN
		RAISE EXCEPTION 'Em um pedido pendente, só a decisão muda.' USING ERRCODE = 'integrity_constraint_violation';
	END IF;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "submissao_so_decide"
BEFORE UPDATE ON "cde"."submissao"
FOR EACH ROW EXECUTE FUNCTION "cde"."permitir_so_a_decisao"();
--> statement-breakpoint
CREATE FUNCTION "cde"."recusar_mudanca_na_publicacao"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
	RAISE EXCEPTION 'A data, o autor e as ressalvas de uma publicação não mudam.'
		USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "revisao_publicacao_imutavel"
BEFORE UPDATE ON "cde"."revisao"
FOR EACH ROW WHEN (
	OLD."publicada_em" IS NOT NULL
	AND (NEW."publicada_em", NEW."publicada_por", NEW."ressalvas")
		IS DISTINCT FROM (OLD."publicada_em", OLD."publicada_por", OLD."ressalvas")
)
EXECUTE FUNCTION "cde"."recusar_mudanca_na_publicacao"();

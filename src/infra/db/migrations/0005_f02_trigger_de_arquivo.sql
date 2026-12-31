CREATE FUNCTION "cde"."recusar_mudanca_em_arquivo"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
	RAISE EXCEPTION 'Os arquivos enviados são imutáveis: % recusado em %.', TG_OP, TG_TABLE_NAME
		USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
--> statement-breakpoint
-- Dispara também no TRUNCATE ... CASCADE que chega aqui a partir de outra tabela.
CREATE TRIGGER "arquivo_imutavel"
BEFORE UPDATE OR DELETE OR TRUNCATE ON "cde"."arquivo"
FOR EACH STATEMENT EXECUTE FUNCTION "cde"."recusar_mudanca_em_arquivo"();

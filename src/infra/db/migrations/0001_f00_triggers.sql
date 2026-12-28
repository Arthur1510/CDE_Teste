CREATE FUNCTION "cde"."recusar_mudanca_em_evento"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
	RAISE EXCEPTION 'A auditoria é imutável: % recusado em %.', TG_OP, TG_TABLE_NAME
		USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
--> statement-breakpoint
-- Por comando, e não por linha: recusa também o que não alcança nenhuma linha e é o único nível do TRUNCATE.
CREATE TRIGGER "evento_imutavel"
BEFORE UPDATE OR DELETE OR TRUNCATE ON "cde"."evento"
FOR EACH STATEMENT EXECUTE FUNCTION "cde"."recusar_mudanca_em_evento"();
--> statement-breakpoint
-- As duas funções abaixo mantêm a mesma regra pelos dois lados: equipe encerrada não tem disciplina,
-- membro ativo nem convite pendente. O FOR SHARE impede que ela seja encerrada durante a gravação.
CREATE FUNCTION "cde"."exigir_equipe_ativa"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
	encerramento timestamptz;
BEGIN
	SELECT "encerrada_em" INTO encerramento FROM "cde"."equipe" WHERE "id" = NEW."equipe_id" FOR SHARE;
	IF encerramento IS NOT NULL THEN
		RAISE EXCEPTION 'A equipe está encerrada.' USING ERRCODE = 'integrity_constraint_violation';
	END IF;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "disciplina_equipe_ativa"
BEFORE INSERT OR UPDATE ON "cde"."disciplina"
FOR EACH ROW WHEN (NEW."equipe_id" IS NOT NULL)
EXECUTE FUNCTION "cde"."exigir_equipe_ativa"();
--> statement-breakpoint
CREATE TRIGGER "membro_equipe_ativa"
BEFORE INSERT OR UPDATE ON "cde"."membro"
FOR EACH ROW WHEN (NEW."equipe_id" IS NOT NULL AND NEW."encerrado_em" IS NULL)
EXECUTE FUNCTION "cde"."exigir_equipe_ativa"();
--> statement-breakpoint
CREATE TRIGGER "convite_equipe_ativa"
BEFORE INSERT OR UPDATE ON "cde"."convite"
FOR EACH ROW WHEN (NEW."equipe_id" IS NOT NULL AND NEW."situacao" = 'PENDENTE')
EXECUTE FUNCTION "cde"."exigir_equipe_ativa"();
--> statement-breakpoint
CREATE FUNCTION "cde"."exigir_equipe_vazia"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
	IF EXISTS (SELECT 1 FROM "cde"."disciplina" WHERE "equipe_id" = NEW."id")
		OR EXISTS (SELECT 1 FROM "cde"."membro" WHERE "equipe_id" = NEW."id" AND "encerrado_em" IS NULL)
		OR EXISTS (SELECT 1 FROM "cde"."convite" WHERE "equipe_id" = NEW."id" AND "situacao" = 'PENDENTE')
	THEN
		RAISE EXCEPTION 'A equipe ainda tem disciplinas, membros ativos ou convites pendentes.'
			USING ERRCODE = 'integrity_constraint_violation';
	END IF;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "equipe_encerrada_vazia"
BEFORE INSERT OR UPDATE ON "cde"."equipe"
FOR EACH ROW WHEN (NEW."encerrada_em" IS NOT NULL)
EXECUTE FUNCTION "cde"."exigir_equipe_vazia"();

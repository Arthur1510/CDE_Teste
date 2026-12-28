CREATE FUNCTION "cde"."recusar_mudanca_em_padrao"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
	RAISE EXCEPTION 'As versões do padrão de nomes são imutáveis: % recusado em %.', TG_OP, TG_TABLE_NAME
		USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "padrao_nomenclatura_imutavel"
BEFORE UPDATE OR DELETE OR TRUNCATE ON "cde"."padrao_nomenclatura"
FOR EACH STATEMENT EXECUTE FUNCTION "cde"."recusar_mudanca_em_padrao"();
--> statement-breakpoint
-- Os projetos que já existem recebem o mesmo que um projeto novo. Um teste compara estes valores com
-- PADRAO_INICIAL e estruturaInicial, em src/core/domain/.
INSERT INTO "cde"."padrao_nomenclatura" ("projeto_id", "versao", "definicao")
SELECT "id", 1, '{
	"campos": [
		{"tipo": "OBRA"}, {"tipo": "DISCIPLINA"}, {"tipo": "FASE"}, {"tipo": "TIPO"}, {"tipo": "FOLHA"}, {"tipo": "REVISAO"}
	],
	"separador": "-",
	"fases": {
		"ESTUDO_PRELIMINAR": "EP", "ANTEPROJETO": "AP", "LEGAL": "LG", "PRE_EXECUTIVO": "PE", "EXECUTIVO": "EX"
	},
	"tipos": [
		{"codigo": "PL", "nome": "Planta"},
		{"codigo": "CT", "nome": "Corte"},
		{"codigo": "FA", "nome": "Fachada"},
		{"codigo": "DT", "nome": "Detalhe"},
		{"codigo": "MD", "nome": "Memorial descritivo"},
		{"codigo": "LM", "nome": "Lista de materiais"},
		{"codigo": "MO", "nome": "Modelo"}
	],
	"folha": {"prefixo": "F", "digitos": 3}
}'::jsonb
FROM "cde"."projeto";
--> statement-breakpoint
INSERT INTO "cde"."estrutura_pastas" ("projeto_id", "versao", "ordem", "fases_da_obra")
SELECT "id", 1, 'DISCIPLINA_FASE', ARRAY['EXECUTIVO']
FROM "cde"."projeto";
--> statement-breakpoint
INSERT INTO "cde"."disciplina_fase" ("projeto_id", "disciplina_id", "fase")
SELECT d."projeto_id", d."id", f."fase"
FROM "cde"."disciplina" d
CROSS JOIN unnest(ARRAY['ESTUDO_PRELIMINAR', 'ANTEPROJETO', 'PRE_EXECUTIVO', 'EXECUTIVO']) AS f("fase");

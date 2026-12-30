ALTER TABLE "cde"."projeto" DROP CONSTRAINT "projeto_formatos_validos";--> statement-breakpoint
ALTER TABLE "cde"."arquivo" DROP CONSTRAINT "arquivo_formato_valido";--> statement-breakpoint
ALTER TABLE "cde"."envio" DROP CONSTRAINT "envio_formato_valido";--> statement-breakpoint
ALTER TABLE "cde"."projeto" ADD CONSTRAINT "projeto_formatos_validos" CHECK ("cde"."projeto"."formatos_aceitos" <@ array['PDF', 'DWG', 'DXF', 'IFC', 'RVT', 'RFA', 'NWD', 'NWC', 'PLN', 'SKP', 'DGN', 'DOCX', 'XLSX', 'DOC', 'XLS']);--> statement-breakpoint
ALTER TABLE "cde"."arquivo" ADD CONSTRAINT "arquivo_formato_valido" CHECK ("cde"."arquivo"."formato" in ('PDF', 'DWG', 'DXF', 'IFC', 'RVT', 'RFA', 'NWD', 'NWC', 'PLN', 'SKP', 'DGN', 'DOCX', 'XLSX', 'DOC', 'XLS'));--> statement-breakpoint
ALTER TABLE "cde"."envio" ADD CONSTRAINT "envio_formato_valido" CHECK ("cde"."envio"."formato" in ('PDF', 'DWG', 'DXF', 'IFC', 'RVT', 'RFA', 'NWD', 'NWC', 'PLN', 'SKP', 'DGN', 'DOCX', 'XLSX', 'DOC', 'XLS'));--> statement-breakpoint
-- Só os projetos que ainda têm a lista com que nasceram: onde a coordenação já escolheu, a escolha dela fica.
UPDATE "cde"."projeto" SET "formatos_aceitos" = ARRAY['PDF', 'DWG', 'DXF', 'IFC', 'RVT', 'DOCX', 'XLSX', 'DOC', 'XLS'] WHERE "formatos_aceitos" = ARRAY['PDF', 'DWG', 'DXF', 'IFC', 'RVT'];
ALTER TABLE "cde"."arquivo" ADD COLUMN "o_que_mudou" text;--> statement-breakpoint
ALTER TABLE "cde"."envio" ADD COLUMN "o_que_mudou" text;--> statement-breakpoint
ALTER TABLE "cde"."revisao" ADD COLUMN "compartilhada_em" timestamp with time zone;--> statement-breakpoint
-- Até aqui, só se chegava a Arquivado depois de compartilhar. A data exata não foi guardada: a da criação é a mais próxima.
UPDATE "cde"."revisao" SET "compartilhada_em" = "criada_em" WHERE "estado" <> 'WIP';--> statement-breakpoint
ALTER TABLE "cde"."arquivo" ADD CONSTRAINT "arquivo_o_que_mudou_valido" CHECK (char_length("cde"."arquivo"."o_que_mudou") between 1 and 200);--> statement-breakpoint
ALTER TABLE "cde"."envio" ADD CONSTRAINT "envio_o_que_mudou_valido" CHECK (char_length("cde"."envio"."o_que_mudou") between 1 and 200);--> statement-breakpoint
ALTER TABLE "cde"."revisao" ADD CONSTRAINT "revisao_compartilhada_com_data" CHECK ("cde"."revisao"."estado" not in ('COMPARTILHADO', 'PUBLICADO') or "cde"."revisao"."compartilhada_em" is not null);
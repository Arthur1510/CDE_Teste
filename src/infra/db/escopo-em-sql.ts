import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { EscopoDeVisibilidade, Recorte, RegraDeVisibilidade } from "@/core/domain/visibilidade";
import { documento, revisao } from "./schema/f02-documentos";

/** Um valor nulo, como o da subpasta de um documento solto, só passa em `TODAS`. */
const noRecorte = (coluna: PgColumn, recorte: Recorte<string>): SQL =>
  recorte === "TODAS" ? sql`true` : inArray(coluna, [...recorte]);

const alcancadoPela = ({ estados, disciplinas, fases, pastas }: RegraDeVisibilidade): SQL =>
  and(
    inArray(revisao.estado, [...estados]),
    noRecorte(documento.disciplinaId, disciplinas),
    noRecorte(documento.fase, fases),
    noRecorte(documento.pastaId, pastas),
  )!;

/**
 * O equivalente de `podeVer` (ADR-004), e o único lugar que traduz o escopo. Para o `WHERE` de uma consulta que junte
 * `documento` e `revisao`.
 */
export const escopoEmSql = ({ projetoId, regras }: EscopoDeVisibilidade): SQL =>
  // Sem regras, `or()` seria `undefined`, e o `and()` o ignoraria: o projeto inteiro ficaria visível.
  and(eq(documento.projetoId, projetoId), or(...regras.map(alcancadoPela)) ?? sql`false`)!;

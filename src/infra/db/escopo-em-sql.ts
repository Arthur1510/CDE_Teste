import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type {
  EscopoDeApontamentos,
  EscopoDeVisibilidade,
  Recorte,
  RegraDeVisibilidade,
} from "@/core/domain/visibilidade";
import { documento, revisao } from "./schema/f02-documentos";
import { apontamento, apontamentoEquipeVisivel } from "./schema/f04-apontamentos";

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

/**
 * O equivalente de `podeVerApontamento` (ADR-004/ADR-010), e o único lugar que traduz `EscopoDeApontamentos` para SQL.
 * Nunca considera liberações de pasta nem `adminGeral`.
 */
export function escopoDeApontamentosEmSql(escopo: EscopoDeApontamentos): SQL {
  if (escopo.acesso === "NENHUM") return sql`false`;
  const base = and(eq(apontamento.projetoId, escopo.projetoId), eq(apontamento.tipo, "PROJETO"))!;
  if (escopo.acesso === "TODOS_PROJETO") return base;

  const condicoes: SQL[] = [
    eq(apontamento.visibilidade, "TODAS_EQUIPES"),
    and(
      eq(apontamento.visibilidade, "EQUIPES_SELECIONADAS"),
      sql`exists (
        select 1 from ${apontamentoEquipeVisivel}
        where ${apontamentoEquipeVisivel.projetoId} = ${apontamento.projetoId}
          and ${apontamentoEquipeVisivel.apontamentoId} = ${apontamento.id}
          and ${apontamentoEquipeVisivel.equipeId} = ${escopo.equipeId}
      )`,
    )!,
  ];
  if (escopo.disciplinasDaEquipe.length > 0) {
    condicoes.push(inArray(apontamento.disciplinaId, [...escopo.disciplinasDaEquipe]));
  }
  return and(base, or(...condicoes)!)!;
}

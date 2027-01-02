import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { EscopoDeAvisos } from "@/core/domain/aviso";
import type {
  EscopoDeApontamentos,
  EscopoDeVisibilidade,
  Recorte,
  RegraDeVisibilidade,
} from "@/core/domain/visibilidade";
import { documento, revisao } from "./schema/f02-documentos";
import { submissao } from "./schema/f03-fluxo";
import { apontamento, apontamentoEquipeVisivel } from "./schema/f04-apontamentos";
import { notificacao } from "./schema/f05-notificacoes";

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

/**
 * Os avisos da pessoa que ela ainda pode ver. Para o `WHERE` de uma consulta que junte a `notificacao`, com
 * `LEFT JOIN`, `documento`, `revisao`, `submissao` e `apontamento`. Um tipo sem ramo aqui nunca aparece.
 */
export function escopoDeAvisosEmSql(escopo: EscopoDeAvisos): SQL {
  const { tipo, disciplinaId, liberacaoId, membroId } = notificacao;
  const revisaoVisivel = escopoEmSql(escopo.documentos);
  return and(
    eq(membroId, escopo.membroId),
    or(
      and(inArray(tipo, ["REVISAO_SUBSTITUIDA", "REVISAO_COMPARTILHADA", "REVISAO_PUBLICADA"]), revisaoVisivel),
      // Quem vê o WIP por uma liberação vê a revisão, e não o pedido.
      escopo.decide
        ? and(eq(tipo, "PEDIDO_DE_APROVACAO"), eq(submissao.situacao, "PENDENTE"), revisaoVisivel)
        : undefined,
      and(
        inArray(tipo, ["PEDIDO_APROVADO", "PEDIDO_DEVOLVIDO"]),
        inArray(disciplinaId, [...escopo.comVersoesInternas]),
        revisaoVisivel,
      ),
      and(
        inArray(tipo, [
          "APONTAMENTO_ATRIBUIDO",
          "PRAZO_ALTERADO",
          "APONTAMENTO_COMENTADO",
          "APONTAMENTO_REABERTO",
          "APONTAMENTO_RESOLVIDO",
          "APONTAMENTO_ENCERRADO",
        ]),
        escopoDeApontamentosEmSql(escopo.apontamentos),
      ),
      and(eq(tipo, "ACESSO_A_PASTA"), inArray(liberacaoId, [...escopo.liberacoes])),
    ),
  )!;
}

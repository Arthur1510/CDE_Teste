import {
  descreverGrupo,
  descreverPeriodo,
  PERIODO_PADRAO_DA_AUDITORIA,
  type GrupoDaAuditoria,
  type PeriodoDaAuditoria,
} from "@/core/domain/auditoria";

/** O que a URL guarda. O que está no padrão não aparece nela. */
export interface EstadoDaAuditoria {
  readonly pessoaId?: string | null;
  readonly grupo?: GrupoDaAuditoria | null;
  readonly periodo?: PeriodoDaAuditoria;
  readonly pagina?: number;
}

export function enderecoDaAuditoria(
  projetoId: string,
  { pessoaId, grupo, periodo = PERIODO_PADRAO_DA_AUDITORIA, pagina = 1 }: EstadoDaAuditoria = {},
): string {
  const parametros: readonly (readonly [string, string | undefined | null | false])[] = [
    ["pessoa", pessoaId],
    ["grupo", grupo && descreverGrupo(grupo).slug],
    ["periodo", periodo !== PERIODO_PADRAO_DA_AUDITORIA && descreverPeriodo(periodo).slug],
    ["pagina", pagina > 1 && String(pagina)],
  ];
  const consulta = new URLSearchParams(parametros.flatMap(([nome, valor]) => (valor ? [[nome, valor]] : [])));
  return `/p/${projetoId}/auditoria${consulta.size > 0 ? `?${consulta}` : ""}`;
}

import type { TipoDeDecisao } from "@/core/ports/documento-repository";

/** O que a URL guarda. O que está no padrão não aparece nela. */
export interface EstadoDaFila {
  readonly tipo?: TipoDeDecisao;
  readonly disciplinaId?: string | null;
  readonly pagina?: number;
  /** A revisão na mesa. */
  readonly item?: string | null;
}

export function enderecoDasAprovacoes(
  projetoId: string,
  { tipo = "PEDIDO", disciplinaId, pagina = 1, item }: EstadoDaFila = {},
): string {
  const parametros: readonly (readonly [string, string | undefined | null | false])[] = [
    ["aba", tipo === "PUBLICACAO" && "publicar"],
    ["disciplina", disciplinaId],
    ["pagina", pagina > 1 && String(pagina)],
    ["item", item],
  ];
  const consulta = new URLSearchParams(parametros.flatMap(([nome, valor]) => (valor ? [[nome, valor]] : [])));
  return `/p/${projetoId}/aprovacoes${consulta.size > 0 ? `?${consulta}` : ""}`;
}

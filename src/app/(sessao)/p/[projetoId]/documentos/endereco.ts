import type { DocumentosListados, LugarDosDocumentos, ParametrosDaLista } from "@/core/use-cases/listar-documentos";

/** O que a URL guarda. O que está no padrão não aparece nela. */
export interface EstadoDaTela extends Partial<Pick<DocumentosListados, "busca" | "ordem" | "sentido" | "pagina">> {
  readonly lugar?: LugarDosDocumentos;
  /** O do inspetor. */
  readonly documentoId?: string;
}

export function enderecoDosDocumentos(
  projetoId: string,
  { lugar = {}, busca, ordem = "CODIGO", sentido = "CRESCENTE", pagina = 1, documentoId }: EstadoDaTela = {},
): string {
  const parametros: readonly (readonly [string, string | undefined | false])[] = [
    ["estado", lugar.estado],
    ["disciplina", lugar.disciplinaId],
    ["fase", lugar.fase],
    ["pasta", lugar.pastaId],
    ["q", busca],
    ["ordem", ordem !== "CODIGO" && ordem],
    ["sentido", sentido !== "CRESCENTE" && sentido],
    ["pagina", pagina > 1 && String(pagina)],
    ["doc", documentoId],
  ];
  const consulta = new URLSearchParams(parametros.flatMap(([nome, valor]) => (valor ? [[nome, valor]] : [])));
  return `/p/${projetoId}/documentos${consulta.size > 0 ? `?${consulta}` : ""}`;
}

/** Como veio na URL, com os repetidos: para voltar ao mesmo endereço e para distinguir uma consulta da outra. */
export const consultaDe = (parametros: ParametrosDaLista): string =>
  new URLSearchParams(
    Object.entries(parametros).flatMap(([nome, valor]) =>
      [valor ?? []].flat().map((item): [string, string] => [nome, item]),
    ),
  ).toString();

import type { SituacaoDoPedido } from "@/core/domain/submissao";
import type { DocumentosListados, LugarDosDocumentos, ParametrosDaLista } from "@/core/use-cases/listar-documentos";

/** Os da pasta aberta e, com um documento no inspetor, o de movê-lo. */
export const PAINEIS_DA_PASTA = ["acesso", "nova-subpasta", "subpasta"] as const;
export type PainelDaPasta = (typeof PAINEIS_DA_PASTA)[number];
export type Painel = PainelDaPasta | "mover";

const PEDIDO_NA_URL: Readonly<Record<SituacaoDoPedido, string>> = {
  PENDENTE: "pendente",
  DEVOLVIDO: "devolvido",
  SEM_PEDIDO: "sem",
};

/** O que a URL guarda. O que está no padrão não aparece nela. */
export interface EstadoDaTela extends Partial<Pick<DocumentosListados, "busca" | "pedido" | "ordem" | "sentido" | "pagina">> {
  readonly lugar?: LugarDosDocumentos;
  /** O do inspetor. */
  readonly documentoId?: string;
  readonly painel?: Painel;
}

export function enderecoDosDocumentos(
  projetoId: string,
  { lugar = {}, busca, pedido, ordem = "CODIGO", sentido = "CRESCENTE", pagina = 1, documentoId, painel }: EstadoDaTela = {},
): string {
  const parametros: readonly (readonly [string, string | undefined | null | false])[] = [
    ["estado", lugar.estado],
    ["disciplina", lugar.disciplinaId],
    ["fase", lugar.fase],
    ["pasta", lugar.pastaId],
    ["q", busca],
    ["pedido", pedido && PEDIDO_NA_URL[pedido]],
    ["ordem", ordem !== "CODIGO" && ordem],
    ["sentido", sentido !== "CRESCENTE" && sentido],
    ["pagina", pagina > 1 && String(pagina)],
    ["doc", documentoId],
    ["painel", painel],
  ];
  const consulta = new URLSearchParams(parametros.flatMap(([nome, valor]) => (valor ? [[nome, valor]] : [])));
  return `/p/${projetoId}/documentos${consulta.size > 0 ? `?${consulta}` : ""}`;
}

/** `pastaId`: a aberta, que recebe os documentos novos. */
export const enderecoDeEnviar = (projetoId: string, pastaId?: string): string =>
  `/p/${projetoId}/enviar${pastaId ? `?${new URLSearchParams({ pasta: pastaId })}` : ""}`;

export const ABAS_DO_DOCUMENTO = ["apontamentos", "revisoes", "historico"] as const;
export type AbaDoDocumento = (typeof ABAS_DO_DOCUMENTO)[number];

/** Sem `rxx`, a página abre na revisão que estiver valendo no dia da visita. */
export function enderecoDoDocumento(
  projetoId: string,
  documentoId: string,
  {
    rxx,
    versao,
    aba,
    apontamentoId,
  }: {
    readonly rxx?: string;
    /** Só a que não é a atual. */
    readonly versao?: number;
    readonly aba?: AbaDoDocumento;
    readonly apontamentoId?: string;
  } = {},
): string {
  const abaEfetiva = apontamentoId ? "apontamentos" : aba;
  const consulta = new URLSearchParams({
    ...(rxx && { rev: rxx }),
    ...(versao && { versao: String(versao) }),
    ...(abaEfetiva && abaEfetiva !== "revisoes" && { aba: abaEfetiva }),
    ...(apontamentoId && { apontamento: apontamentoId }),
  });
  return `/p/${projetoId}/documentos/${documentoId}${consulta.size > 0 ? `?${consulta}` : ""}`;
}

/** O mesmo endereço, da página do documento, em outra aba. `revisoes` é o padrão e não aparece. */
export function comAba(endereco: string, aba: AbaDoDocumento): string {
  const [caminho, consulta] = endereco.split("?");
  const parametros = new URLSearchParams(consulta);
  if (aba === "revisoes") {
    parametros.delete("aba");
    parametros.delete("apontamento");
  } else {
    parametros.set("aba", aba);
    if (aba !== "apontamentos") parametros.delete("apontamento");
  }
  return parametros.size > 0 ? `${caminho}?${parametros}` : caminho;
}

/** Atualiza o apontamento selecionado na URL da página do documento (sempre na aba `apontamentos`). */
export function comApontamento(endereco: string, apontamentoId: string | null): string {
  const [caminho, consulta] = endereco.split("?");
  const parametros = new URLSearchParams(consulta);
  parametros.set("aba", "apontamentos");
  if (apontamentoId) parametros.set("apontamento", apontamentoId);
  else parametros.delete("apontamento");
  return `${caminho}?${parametros}`;
}

export const enderecoDasFases = (projetoId: string, documentoId: string): string =>
  `${enderecoDoDocumento(projetoId, documentoId)}/fases`;

/** Como veio na URL, com os repetidos: para voltar ao mesmo endereço e para distinguir uma consulta da outra. */
export const consultaDe = (parametros: ParametrosDaLista): string =>
  new URLSearchParams(
    Object.entries(parametros).flatMap(([nome, valor]) =>
      [valor ?? []].flat().map((item): [string, string] => [nome, item]),
    ),
  ).toString();

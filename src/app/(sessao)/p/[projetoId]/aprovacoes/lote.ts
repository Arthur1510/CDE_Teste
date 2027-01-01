import type { AcaoDaFila } from "@/core/domain/policies";
import type { DecisaoDoLote, ItemNaTela, TelaDeAprovacoes } from "./tela";

/** Depois de decidir ou de trocar de lista, o que saiu dela deixa de estar marcado. */
export const podar = (marcadas: ReadonlySet<string>, itens: readonly Pick<ItemNaTela, "revisaoId">[]): readonly string[] =>
  itens.map(({ revisaoId }) => revisaoId).filter((id) => marcadas.has(id));

/** O seguinte na fila; do último, volta ao anterior. Nulo se não sobra nenhum. Fora da lista, o primeiro dela. */
export function proximoItem(ids: readonly string[], atual: string): string | null {
  const posicao = ids.indexOf(atual);
  return (posicao < 0 ? ids[0] : (ids[posicao + 1] ?? ids[posicao - 1])) ?? null;
}

const contar = (total: number, um: string, varios: string) => `${total} ${total === 1 ? um : varios}`;

const NOMES = { aprovar: ["pedido", "pedidos"], devolver: ["pedido", "pedidos"], publicar: ["revisão", "revisões"] } as const;

/** Como "3 pedidos". */
export function contarItens(acao: AcaoDaFila, total: number): string {
  const [um, varios] = NOMES[acao];
  return contar(total, um, varios);
}

/** Como "3 pedidos selecionados": o mesmo nome do resumo do lote. */
export const contarSelecionados = (tipo: TelaDeAprovacoes["tipo"], total: number): string =>
  tipo === "PEDIDO"
    ? contar(total, "pedido selecionado", "pedidos selecionados")
    : contar(total, "revisão selecionada", "revisões selecionadas");

const HIPOTESES: Readonly<Record<AcaoDaFila, string>> = {
  aprovar: "Se aprovar, ",
  devolver: "Se devolver, ",
  publicar: "Se publicar, ",
};

/** O que muda se todos os itens passarem. `antesDeEscolher`: no resumo, a pessoa ainda não disse o que vai fazer. */
export function descreverLote(
  acao: AcaoDaFila,
  itens: readonly Pick<ItemNaTela, "conteudoProprio" | "arquivaOutra" | "maisNova" | "apontamentosEmAberto">[],
  { antesDeEscolher = false } = {},
): string[] {
  const quantos = (vale: (item: (typeof itens)[number]) => unknown) => itens.filter(vale).length;
  const arquivam = acao === "devolver" ? 0 : quantos(({ arquivaOutra }) => arquivaOutra);
  const comMaisNova = quantos(({ maisNova }) => maisNova);
  const proprios = quantos(({ conteudoProprio }) => conteudoProprio);
  const comApontamentos = acao === "devolver" ? 0 : quantos(({ apontamentosEmAberto }) => (apontamentosEmAberto ?? 0) > 0);
  return [
    arquivam > 0 && `${antesDeEscolher ? HIPOTESES[acao] : ""}${contar(arquivam, "revisão anterior vai", "revisões anteriores vão")} para Arquivado.`,
    comMaisNova > 0 && `${contar(comMaisNova, "tem", "têm")} uma revisão mais nova a caminho.`,
    comApontamentos > 0 &&
      `${contar(comApontamentos, "tem", "têm")} apontamentos em aberto (isso não impede aprovar nem publicar).`,
    proprios > 0 &&
      `${contar(proprios, "é", "são")} de conteúdo seu: você pediu a aprovação ou enviou um dos arquivos. Isso fica registrado.`,
  ].filter((frase) => frase !== false);
}

export interface ResultadoDoLote {
  /** Como "2 aprovados, 1 não". */
  readonly titulo: string;
  readonly recusas: readonly (Pick<ItemNaTela, "revisaoId" | "codigo" | "rxx" | "titulo"> & { readonly motivo: string })[];
}

const FEITOS = {
  aprovar: ["aprovado", "aprovados", "Nenhum aprovado"],
  devolver: ["devolvido", "devolvidos", "Nenhum devolvido"],
  publicar: ["publicada", "publicadas", "Nenhuma publicada"],
} as const;

/** `respostas`: as da action, com o id do pedido ou, ao publicar, o da revisão. */
export function lerResultado(
  acao: AcaoDaFila,
  itens: readonly ItemNaTela[],
  respostas: readonly DecisaoDoLote[],
): ResultadoDoLote {
  const recusas = respostas.flatMap(({ id, motivo }) => {
    const item = itens.find(({ revisaoId, submissaoId }) => (submissaoId ?? revisaoId) === id);
    if (motivo === null || !item) return [];
    const { revisaoId, codigo, rxx, titulo } = item;
    return [{ revisaoId, codigo, rxx, titulo, motivo }];
  });
  const feitos = respostas.length - recusas.length;
  const [um, varios, nenhum] = FEITOS[acao];
  const passaram = feitos === 0 ? nenhum : contar(feitos, um, varios);
  return { titulo: recusas.length > 0 ? `${passaram}, ${recusas.length} não` : passaram, recusas };
}

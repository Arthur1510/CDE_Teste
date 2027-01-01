import { describe, expect, it } from "vitest";
import { contarItens, contarSelecionados, descreverLote, lerResultado, podar, proximoItem } from "./lote";
import type { ItemNaTela } from "./tela";

const item = (numero: number, mudancas: Partial<ItemNaTela> = {}): ItemNaTela => ({
  revisaoId: `r${numero}`,
  documentoId: `d${numero}`,
  submissaoId: `s${numero}`,
  endereco: `/${numero}`,
  codigo: `RIA-ARQ-EX-PL-F00${numero}`,
  titulo: `Planta ${numero}`,
  rxx: "R01",
  quando: "31/12/2026 09:00",
  haQuanto: "hoje",
  conteudoProprio: false,
  arquivaOutra: false,
  ...mudancas,
});

describe("o próximo item da fila", () => {
  it("é o seguinte; do último, o anterior; e nenhum, se era o único", () => {
    expect(proximoItem(["a", "b", "c"], "a")).toBe("b");
    expect(proximoItem(["a", "b", "c"], "c")).toBe("b");
    expect(proximoItem(["a"], "a")).toBeNull();
    expect(proximoItem([], "a")).toBeNull();
  });

  it("de um item que não está na página, é o primeiro dela", () => {
    expect(proximoItem(["a", "b"], "z")).toBe("a");
  });
});

describe("a seleção", () => {
  it("perde o que saiu da lista e segue a ordem dela", () => {
    expect(podar(new Set(["r3", "sumiu", "r1"]), [item(1), item(2), item(3)])).toEqual(["r1", "r3"]);
  });
});

describe("o resumo do lote", () => {
  const itens = [
    item(1, { conteudoProprio: true, arquivaOutra: true }),
    item(2, { arquivaOutra: true, maisNova: { rxx: "R02", pedido: "PENDENTE" } }),
    item(3),
  ];

  it("conta as que vão para Arquivado, as que têm revisão mais nova e as de conteúdo próprio", () => {
    expect(descreverLote("publicar", itens)).toEqual([
      "2 revisões anteriores vão para Arquivado.",
      "1 tem uma revisão mais nova a caminho.",
      "1 é de conteúdo seu: você pediu a aprovação ou enviou um dos arquivos. Isso fica registrado.",
    ]);
  });

  it("antes de a pessoa escolher, diz de qual decisão é a consequência", () => {
    const arquiva = [item(1, { arquivaOutra: true })];
    const resumo = (acao: "aprovar" | "devolver" | "publicar") => descreverLote(acao, arquiva, { antesDeEscolher: true });
    expect(resumo("aprovar")).toEqual(["Se aprovar, 1 revisão anterior vai para Arquivado."]);
    expect(resumo("publicar")).toEqual(["Se publicar, 1 revisão anterior vai para Arquivado."]);
    expect(resumo("devolver")).toEqual([]);
  });

  it("devolver não arquiva nada, e sem nada a avisar não há frases", () => {
    expect(descreverLote("devolver", [item(1, { arquivaOutra: true })])).toEqual([]);
  });

  it("resume itens com apontamentos em aberto sem bloquear aprovar ou publicar (F04, C47)", () => {
    const comPendencias = [item(1, { apontamentosEmAberto: 2 }), item(2)];
    expect(descreverLote("aprovar", comPendencias)).toEqual([
      "1 tem apontamentos em aberto (isso não impede aprovar nem publicar).",
    ]);
    expect(descreverLote("publicar", [item(1, { apontamentosEmAberto: 1 }), item(2, { apontamentosEmAberto: 3 })])).toEqual([
      "2 têm apontamentos em aberto (isso não impede aprovar nem publicar).",
    ]);
    expect(descreverLote("devolver", comPendencias)).toEqual([]);
  });

  it("usa o singular com um só", () => {
    expect(contarItens("aprovar", 1)).toBe("1 pedido");
    expect(contarItens("publicar", 3)).toBe("3 revisões");
  });

  it("a barra da seleção dá às marcadas o nome que elas têm no resumo", () => {
    expect([1, 3].map((total) => contarSelecionados("PEDIDO", total))).toEqual(["1 pedido selecionado", "3 pedidos selecionados"]);
    expect([1, 4].map((total) => contarSelecionados("PUBLICACAO", total))).toEqual(["1 revisão selecionada", "4 revisões selecionadas"]);
  });
});

describe("o resultado do lote", () => {
  it("diz quantos passaram e o motivo de cada recusa, com o item dela", () => {
    const respostas = [
      { id: "s1", motivo: null },
      { id: "s2", motivo: "Já devolvida por Carla Menezes." },
      { id: "s3", motivo: null },
    ];
    expect(lerResultado("aprovar", [item(1), item(2), item(3)], respostas)).toEqual({
      titulo: "2 aprovados, 1 não",
      recusas: [
        {
          revisaoId: "r2",
          codigo: "RIA-ARQ-EX-PL-F002",
          rxx: "R01",
          titulo: "Planta 2",
          motivo: "Já devolvida por Carla Menezes.",
        },
      ],
    });
  });

  it("ao publicar, o id é o da revisão; se nenhuma passou, diz isso", () => {
    const itens = [item(1, { submissaoId: undefined })];
    expect(lerResultado("publicar", itens, [{ id: "r1", motivo: null }]).titulo).toBe("1 publicada");
    expect(lerResultado("publicar", itens, [{ id: "r1", motivo: "Já publicada." }])).toMatchObject({
      titulo: "Nenhuma publicada, 1 não",
      recusas: [{ revisaoId: "r1", motivo: "Já publicada." }],
    });
  });
});

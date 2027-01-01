import { describe, expect, it } from "vitest";
import type { AvisoListado, AvisosListados, DestinoDoAviso, ItemDoAviso } from "@/core/use-cases/listar-avisos";
import { enderecoDoDestino, enderecoDosAvisos } from "./endereco";
import { montarTela } from "./tela";

const AGORA = new Date("2027-01-15T15:00:00Z");
const minutosAntes = (minutos: number) => new Date(AGORA.getTime() - minutos * 60_000);

const itemDe = (mudancas: Partial<ItemDoAviso> = {}): ItemDoAviso => ({
  id: "a1",
  texto: "Ana pediu a aprovação de RIA-ARQ-F001-R01",
  codigo: "RIA-ARQ-F001-R01",
  titulo: "Térreo",
  detalhe: null,
  ocorridoEm: minutosAntes(5),
  lido: false,
  destino: { tipo: "REVISAO", documentoId: "d1", rxx: "R01" },
  ...mudancas,
});
const avisoDe = (grupo: string, itens: readonly ItemDoAviso[], mudancas: Partial<AvisoListado> = {}): AvisoListado => ({
  grupo,
  tipo: "PEDIDO_APROVADO",
  texto: itens[0].texto,
  ocorridoEm: itens[0].ocorridoEm,
  lido: false,
  itens,
  ...mudancas,
});

const SEM_AVISOS: AvisosListados = {
  filtro: "NAO_LIDOS",
  total: 0,
  pagina: 1,
  porPagina: 20,
  avisos: [],
  naoLidos: 0,
  ultimoId: null,
};
const montar = (mudancas: Partial<AvisosListados>) =>
  montarTela({ projetoId: "p1", listados: { ...SEM_AVISOS, ...mudancas }, agora: AGORA });

describe("endereços da página Avisos", () => {
  it("o padrão não aparece na URL", () => {
    expect(enderecoDosAvisos("p1")).toBe("/p/p1/avisos");
    expect(enderecoDosAvisos("p1", { filtro: "NAO_LIDOS", pagina: 1 })).toBe("/p/p1/avisos");
    expect(enderecoDosAvisos("p1", { filtro: "TODOS", pagina: 2 })).toBe("/p/p1/avisos?filtro=todos&pagina=2");
  });

  it.each<[DestinoDoAviso, string]>([
    [{ tipo: "PEDIDO", revisaoId: "r1" }, "/p/p1/aprovacoes?item=r1"],
    [{ tipo: "REVISAO", documentoId: "d1", rxx: "R02" }, "/p/p1/documentos/d1?rev=R02"],
    [{ tipo: "APONTAMENTO", apontamentoId: "ap1" }, "/p/p1/apontamentos?apontamento=ap1"],
    [{ tipo: "PASTA" }, "/p/p1/documentos"],
    [{ tipo: "PASTA", disciplinaId: "dis", fase: "EXECUTIVO", pastaId: "pa" }, "/p/p1/documentos?disciplina=dis&fase=EXECUTIVO&pasta=pa"],
  ])("leva %o ao lugar certo", (destino, endereco) => {
    expect(enderecoDoDestino("p1", destino)).toBe(endereco);
  });
});

describe("tela de Avisos", () => {
  it("separa por dia de Brasília e diz há quanto tempo", () => {
    const quandos = [minutosAntes(0), minutosAntes(5), minutosAntes(60), new Date("2027-01-15T02:59:00Z"), new Date("2027-01-10T12:00:00Z")];
    const { dias } = montar({
      total: quandos.length,
      avisos: quandos.map((ocorridoEm, indice) => avisoDe(`g${indice}`, [itemDe({ ocorridoEm })])),
      ultimoId: "a1",
    });
    expect(dias.map(({ dia, titulo, avisos }) => [dia, titulo, avisos.map(({ quando, haQuanto }) => `${quando} · ${haQuanto}`)])).toEqual([
      ["2027-01-15", "Hoje", ["15/01/2027 12:00 · agora há pouco", "15/01/2027 11:55 · há 5 minutos", "15/01/2027 11:00 · há 1 hora"]],
      ["2027-01-14", "Ontem", ["14/01/2027 23:59 · há 12 horas"]],
      ["2027-01-10", "10/01/2027", ["10/01/2027 09:00 · há 5 dias"]],
    ]);
  });

  it("conta minutos e horas nas primeiras 24 horas", () => {
    const quandos = [-3, 0, 1, 59, 60, 23 * 60, 24 * 60, 3 * 24 * 60].map(minutosAntes);
    const avisos = quandos.map((ocorridoEm, indice) => avisoDe(`g${indice}`, [itemDe({ ocorridoEm })]));
    const { dias } = montar({ total: avisos.length, avisos, ultimoId: "a1" });
    expect(dias.flatMap(({ avisos }) => avisos.map(({ haQuanto }) => haQuanto))).toEqual([
      "agora há pouco",
      "agora há pouco",
      "há 1 minuto",
      "há 59 minutos",
      "há 1 hora",
      "há 23 horas",
      "ontem",
      "há 3 dias",
    ]);
  });

  it("separa “ainda não há avisos”, “nenhum não lido” e uma página que não existe", () => {
    expect(montar({}).vazio).toEqual({ motivo: "NENHUM" });
    expect(montar({ filtro: "TODOS" }).vazio).toEqual({ motivo: "NENHUM" });
    const todosLidos = { motivo: "TODOS_LIDOS", verTodos: "/p/p1/avisos?filtro=todos" };
    expect(montar({ ultimoId: "a1" }).vazio).toEqual(todosLidos);
    expect(montar({ ultimoId: "a1", pagina: 3 }).vazio).toEqual(todosLidos);
    expect(montar({ ultimoId: "a1", filtro: "TODOS", total: 4, pagina: 3 }).vazio).toEqual({
      motivo: "PAGINA",
      primeira: "/p/p1/avisos?filtro=todos",
    });
    expect(montar({ total: 1, avisos: [avisoDe("g", [itemDe()])] }).vazio).toBeNull();
  });

  it("só oferece marcar todos quando há um não lido, mesmo fora desta página", () => {
    const avisos = [avisoDe("g", [itemDe({ lido: true })], { lido: true })];
    expect(montar({ filtro: "TODOS", total: 1, avisos, ultimoId: "a9" })).toMatchObject({ temNaoLidos: false });
    expect(montar({ filtro: "TODOS", total: 1, avisos, ultimoId: "a9", naoLidos: 2 })).toMatchObject({
      temNaoLidos: true,
      ultimoId: "a9",
    });
  });

  it("as páginas mantêm o filtro", () => {
    const avisos = [avisoDe("g", [itemDe()])];
    const { paginas, abas } = montar({ filtro: "TODOS", total: 45, pagina: 2, naoLidos: 3, avisos, ultimoId: "a1" });
    expect(paginas).toEqual({
      resumo: "21 a 21 de 45 avisos",
      anterior: "/p/p1/avisos?filtro=todos",
      proxima: "/p/p1/avisos?filtro=todos&pagina=3",
    });
    expect(abas).toEqual([
      { nome: "Não lidos (3)", endereco: "/p/p1/avisos", atual: false },
      { nome: "Todos", endereco: "/p/p1/avisos?filtro=todos", atual: true },
    ]);
    expect(montar({ total: 1, avisos, ultimoId: "a1" }).paginas.resumo).toBe("1 aviso");
  });

  it("mostra os caracteres que inverteriam a leitura, venham de onde vierem", () => {
    const item = itemDe({ texto: "A\u202Ena", codigo: "C\u202E1", titulo: "T\u202E", detalhe: { rotulo: "Motivo", texto: "M\u202E" } });
    const tela = JSON.stringify(montar({ total: 1, avisos: [avisoDe("g", [item])], ultimoId: "a1" }));
    expect(tela).not.toContain("\u202E");
    expect(tela.match(/\uFFFD/g)).toHaveLength(5);
  });
});

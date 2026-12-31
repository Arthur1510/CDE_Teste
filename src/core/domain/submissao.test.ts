import { describe, expect, it } from "vitest";
import type { EstadoDaRevisao } from "./documento";
import type { Formato } from "./formato";
import {
  aprovarPedido,
  cancelarPedido,
  conferirTamanhoDoLote,
  devolucaoAnterior,
  devolverPedido,
  pedidoPendente,
  pedirAprovacao,
  situacaoDoPedido,
  temConteudoProprio,
  type Submissao,
} from "./submissao";

const dia = (numero: number) => new Date(Date.UTC(2027, 0, numero, 12));
const ANA = { usuarioId: "ana", agora: dia(10) };
const RAFAEL = { usuarioId: "rafael", agora: dia(11) };

const revisao = (estado: EstadoDaRevisao = "WIP", versaoAtual = 1) => ({ id: "r1", numero: 1, estado, versaoAtual });
const pedir = (
  submissoes: readonly Submissao[] = [],
  dados: { uma?: ReturnType<typeof revisao>; versao?: number; oQueMudou?: string; agora?: Date } = {},
) => {
  const { uma = revisao(), versao = uma.versaoAtual, oQueMudou, agora = ANA.agora } = dados;
  return pedirAprovacao(uma, submissoes, { projetoId: "p1", versao, oQueMudou }, { ...ANA, agora });
};

const conflito = (message: string) => expect.objectContaining({ codigo: "CONFLITO", message });
const invalido = (campo: string) => expect.objectContaining({ codigo: "INVALIDO", campo });

describe("pedir aprovação (F03, C03)", () => {
  it("cria um pedido pendente da versão informada, com o texto e quem pediu", () => {
    const pedido = pedir([], { uma: revisao("WIP", 2), oQueMudou: "Cota da escada" });
    expect(pedido).toEqual({
      id: expect.any(String),
      projetoId: "p1",
      revisaoId: "r1",
      versao: 2,
      situacao: "PENDENTE",
      oQueMudou: "Cota da escada",
      pedidaPor: "ana",
      pedidaEm: ANA.agora,
      decididaPor: null,
      decididaEm: null,
      motivo: null,
    });
    expect(pedir().oQueMudou).toBeNull();
  });

  it.each<EstadoDaRevisao>(["COMPARTILHADO", "PUBLICADO", "ARQUIVADO"])("recusa a revisão em %s", (estado) => {
    expect(() => pedir([], { uma: revisao(estado) })).toThrow(
      conflito("Só se pede aprovação de uma revisão em WIP, e a R01 não está em WIP."),
    );
  });

  it("recusa com outro pendente, e não com os já decididos", () => {
    const pendente = pedir();
    const motivo = conflito("A R01 já espera a decisão da coordenação.");
    expect(() => pedir([pendente])).toThrow(motivo);
    const devolvido = devolverPedido(pendente, "Corrigir a cota", RAFAEL, null);
    const cancelado = cancelarPedido(pendente, ANA, null);
    expect(pedir([devolvido, cancelado]).situacao).toBe("PENDENTE");
    expect(() => pedir([devolvido, pendente, cancelado])).toThrow(motivo);
  });

  it("recusa se a versão mudou, dizendo qual é a atual", () => {
    for (const versao of [1, 3]) {
      expect(() => pedir([], { uma: revisao("WIP", 2), versao })).toThrow(
        conflito("A R01 mudou, e a versão atual é a v2. Confira-a antes de pedir aprovação."),
      );
    }
  });
});

const DECISOES = {
  aprovar: aprovarPedido,
  devolver: (pedido: Submissao, por: typeof ANA, quem: string | null) => devolverPedido(pedido, "Outro motivo", por, quem),
  cancelar: cancelarPedido,
};

describe("decidir um pedido (F03, C04)", () => {
  const pendente = pedir([], { oQueMudou: "Cota da escada" });

  it("aprovar, devolver e cancelar gravam só a decisão, com quem e quando", () => {
    const decidido = { decididaPor: "rafael", decididaEm: RAFAEL.agora };
    expect(aprovarPedido(pendente, RAFAEL, null)).toEqual({ ...pendente, ...decidido, situacao: "APROVADA" });
    expect(cancelarPedido(pendente, RAFAEL, null)).toEqual({ ...pendente, ...decidido, situacao: "CANCELADA" });
    expect(devolverPedido(pendente, " Falta a cota\r\nda escada ", RAFAEL, null)).toEqual({
      ...pendente,
      ...decidido,
      situacao: "DEVOLVIDA",
      motivo: "Falta a cota\nda escada",
    });
  });

  const DECIDIDOS = [
    ["aprovado", aprovarPedido(pendente, RAFAEL, null), "Já aprovada"],
    ["devolvido", devolverPedido(pendente, "Corrigir", RAFAEL, null), "Já devolvida"],
    ["cancelado", cancelarPedido(pendente, RAFAEL, null), "Pedido já cancelado"],
  ] as const;

  it.each(DECIDIDOS)("%s não aceita outra decisão, e a mensagem diz o que houve e quem foi", (_, decidido, oQueHouve) => {
    for (const decidir of Object.values(DECISOES)) {
      expect(() => decidir(decidido, ANA, "Rafael Nogueira")).toThrow(conflito(`${oQueHouve} por Rafael Nogueira.`));
      expect(() => decidir(decidido, ANA, null)).toThrow(conflito(`${oQueHouve}.`));
    }
  });

  it("o que houve vem antes do problema no motivo", () => {
    expect(() => devolverPedido(DECIDIDOS[0][1], "", ANA, "Rafael")).toThrow(conflito("Já aprovada por Rafael."));
  });
});

describe("textos do pedido (F03, C08)", () => {
  const devolver = (motivo: string) => devolverPedido(pedir(), motivo, RAFAEL, null).motivo;
  const TEXTOS = [
    ["oQueMudou", (texto: string) => pedir([], { oQueMudou: texto }).oQueMudou],
    ["motivo", devolver],
  ] as const;

  it.each(TEXTOS)("%s aceita quebra de linha e 1.000 caracteres, e recusa 1.001 ou outro controle", (campo, ler) => {
    expect(ler("Um\n\nDois")).toBe("Um\n\nDois");
    expect(ler("x".repeat(1000))).toHaveLength(1000);
    for (const texto of ["x".repeat(1001), "a\u000bb", "a\u0000"]) expect(() => ler(texto)).toThrow(invalido(campo));
  });

  it.each(TEXTOS)("%s troca a tabulação por espaço", (_, ler) => {
    expect(ler("Eixo B\tcota\n\tselo")).toBe("Eixo B cota\n selo");
  });

  it("sem motivo não há devolução; o que mudou pode faltar", () => {
    for (const texto of ["", " \n ", "\u200b"]) {
      expect(() => devolver(texto)).toThrow(invalido("motivo"));
      expect(pedir([], { oQueMudou: texto }).oQueMudou).toBeNull();
    }
  });
});

describe("situação do pedido (F03, C05)", () => {
  it("acompanha devolver, corrigir, pedir de novo e cancelar", () => {
    const [v1, v2] = [revisao("WIP", 1), revisao("WIP", 2)];
    expect(situacaoDoPedido(v1, [])).toBe("SEM_PEDIDO");

    const primeiro = pedir([], { uma: v1, agora: dia(1) });
    expect(situacaoDoPedido(v1, [primeiro])).toBe("PENDENTE");
    const devolvido = devolverPedido(primeiro, "Corrigir a cota", { ...RAFAEL, agora: dia(2) }, null);
    expect(situacaoDoPedido(v1, [devolvido])).toBe("DEVOLVIDO");
    expect(situacaoDoPedido(v2, [devolvido])).toBe("SEM_PEDIDO");

    const segundo = pedir([devolvido], { uma: v2, agora: dia(3) });
    expect(situacaoDoPedido(v2, [devolvido, segundo])).toBe("PENDENTE");
    const cancelado = cancelarPedido(segundo, { ...ANA, agora: dia(4) }, null);
    expect(situacaoDoPedido(v2, [devolvido, cancelado])).toBe("SEM_PEDIDO");
  });

  it("pedido de novo sem corrigir, vale o último, em qualquer ordem", () => {
    const devolvido = devolverPedido(pedir([], { agora: dia(1) }), "Corrigir", RAFAEL, null);
    const denovo = pedir([devolvido], { agora: dia(3) });
    const cancelado = cancelarPedido(denovo, ANA, null);
    const outraVez = devolverPedido(denovo, "Ainda falta", RAFAEL, null);
    for (const [ultimo, esperada] of [[denovo, "PENDENTE"], [cancelado, "SEM_PEDIDO"], [outraVez, "DEVOLVIDO"]] as const) {
      expect(situacaoDoPedido(revisao(), [devolvido, ultimo])).toBe(esperada);
      expect(situacaoDoPedido(revisao(), [ultimo, devolvido])).toBe(esperada);
    }
  });

  it.each<EstadoDaRevisao>(["COMPARTILHADO", "PUBLICADO", "ARQUIVADO"])("só existe em WIP: %s", (estado) => {
    const devolvido = devolverPedido(pedir(), "Corrigir", RAFAEL, null);
    expect(situacaoDoPedido(revisao(estado), [devolvido])).toBeNull();
    expect(situacaoDoPedido(revisao(estado), [aprovarPedido(pedir(), RAFAEL, null)])).toBeNull();
  });

  it("o pendente é achado entre os decididos", () => {
    const pendente = pedir();
    const cancelado = cancelarPedido(pendente, ANA, null);
    expect(pedidoPendente([cancelado, pendente])).toBe(pendente);
    expect(pedidoPendente([cancelado])).toBeNull();
  });
});

describe("conteúdo próprio (F03, C10)", () => {
  const arquivo = (formato: Formato, versaoInterna: number, autorId: string) => ({ formato, versaoInterna, autorId });
  const proprio = (pedidaPor: string | null, ...arquivos: ReturnType<typeof arquivo>[]) =>
    temConteudoProprio("eu", pedidaPor === null ? null : { pedidaPor }, revisao("WIP", 2), arquivos);

  it("há se a pessoa pediu a aprovação", () => {
    expect(proprio("eu", arquivo("PDF", 2, "ana"))).toBe(true);
    expect(proprio("ana", arquivo("PDF", 2, "ana"))).toBe(false);
    expect(proprio(null, arquivo("PDF", 2, "ana"))).toBe(false);
  });

  it("há se ela enviou um arquivo da versão atual, próprio ou herdado", () => {
    expect(proprio("ana", arquivo("PDF", 2, "eu"), arquivo("DWG", 1, "ana"))).toBe(true);
    expect(proprio("ana", arquivo("PDF", 2, "ana"), arquivo("DWG", 1, "eu"))).toBe(true);
  });

  it("não há se só enviou um arquivo já substituído", () => {
    expect(proprio("ana", arquivo("PDF", 1, "eu"), arquivo("PDF", 2, "ana"), arquivo("DWG", 1, "ana"))).toBe(false);
  });
});

describe("a devolução anterior ao pedido (F03)", () => {
  const no = (numero: number, situacao: Submissao["situacao"]) => ({ id: `s${numero}`, situacao, pedidaEm: dia(numero) });

  it.each<[string, readonly Submissao["situacao"][], string | null]>([
    ["sem nada antes", [], null],
    ["a última, entre duas", ["DEVOLVIDA", "DEVOLVIDA"], "s2"],
    ["um cancelamento no meio não a esconde", ["DEVOLVIDA", "CANCELADA"], "s1"],
    ["uma aprovação depois dela a encerra", ["DEVOLVIDA", "APROVADA"], null],
    ["só canceladas", ["CANCELADA"], null],
  ])("%s", (_, anteriores, esperada) => {
    const antes = anteriores.map((situacao, indice) => no(indice + 1, situacao));
    const pedido = no(9, "PENDENTE");
    // A ordem em que chegam não importa, e o que veio depois do pedido não conta.
    for (const lista of [antes, antes.toReversed()]) {
      expect(devolucaoAnterior(pedido, [...lista, pedido, no(10, "DEVOLVIDA")])?.id ?? null).toBe(esperada);
    }
  });
});

it("um lote tem de 1 a 50 itens (F03, C21)", () => {
  for (const quantidade of [1, 50]) expect(() => conferirTamanhoDoLote(Array(quantidade))).not.toThrow();
  expect(() => conferirTamanhoDoLote([])).toThrow("Selecione ao menos um item.");
  expect(() => conferirTamanhoDoLote(Array(51))).toThrow("Decida até 50 itens de cada vez.");
});

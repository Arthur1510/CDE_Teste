import { describe, expect, it } from "vitest";
import {
  enderecoDosApontamentos,
  lerEstadoDosApontamentos,
  temFiltrosAtivos,
} from "./endereco";

describe("endereço e URL da tela de Apontamentos", () => {
  it("padrão omite parâmetros na URL e lê defaults seguros", () => {
    expect(enderecoDosApontamentos("p1")).toBe("/p/p1/apontamentos");
    expect(
      enderecoDosApontamentos("p1", {
        visao: null,
        status: "EM_ABERTO",
        vinculo: "TODOS",
        ordem: "PRAZO",
        sentido: "CRESCENTE",
        pagina: 1,
        busca: "   ",
      }),
    ).toBe("/p/p1/apontamentos");

    const lido = lerEstadoDosApontamentos({});
    expect(lido).toEqual({
      visaoNaUrl: null,
      status: "EM_ABERTO",
      disciplinaId: null,
      prioridade: null,
      responsavelId: null,
      visibilidade: null,
      vinculo: "TODOS",
      documentoId: null,
      busca: "",
      ordem: "PRAZO",
      sentido: "CRESCENTE",
      pagina: 1,
      apontamentoId: null,
    });
    expect(temFiltrosAtivos(lido)).toBe(false);
  });

  it("serializa e lê todos os filtros, visão e apontamento selecionado", () => {
    const url = enderecoDosApontamentos("proj", {
      visao: "kanban",
      status: "VENCIDOS",
      disciplinaId: "disc-arq",
      prioridade: "ALTA",
      responsavelId: "user-1",
      visibilidade: "EQUIPES_SELECIONADAS",
      vinculo: "AVULSO",
      documentoId: "doc-1",
      busca: "shaft B3",
      ordem: "PRIORIDADE",
      sentido: "DECRESCENTE",
      pagina: 3,
      apontamentoId: "ap-9",
    });

    const params = Object.fromEntries(new URL(url, "http://localhost").searchParams.entries());
    const lido = lerEstadoDosApontamentos(params);
    expect(lido).toEqual({
      visaoNaUrl: "kanban",
      status: "VENCIDOS",
      disciplinaId: "disc-arq",
      prioridade: "ALTA",
      responsavelId: "user-1",
      visibilidade: "EQUIPES_SELECIONADAS",
      vinculo: "AVULSO",
      documentoId: "doc-1",
      busca: "shaft B3",
      ordem: "PRIORIDADE",
      sentido: "DECRESCENTE",
      pagina: 3,
      apontamentoId: "ap-9",
    });
    expect(temFiltrosAtivos(lido)).toBe(true);
  });

  it("ignora valores inválidos na URL sem lançar erro", () => {
    const lido = lerEstadoDosApontamentos({
      visao: "invalida",
      status: "qualquer",
      prioridade: "URGENTE",
      visibilidade: "PUBLICA",
      vinculo: "x",
      ordem: "OUTRA",
      sentido: "LADO",
      pagina: "0",
    });
    expect(lido.visaoNaUrl).toBeNull();
    expect(lido.status).toBe("EM_ABERTO");
    expect(lido.prioridade).toBeNull();
    expect(lido.visibilidade).toBeNull();
    expect(lido.vinculo).toBe("TODOS");
    expect(lido.ordem).toBe("PRAZO");
    expect(lido.sentido).toBe("CRESCENTE");
    expect(lido.pagina).toBe(1);
  });

  it("aceita alias `prancha` para vínculo e todos os status", () => {
    expect(lerEstadoDosApontamentos({ prancha: "com-prancha" }).vinculo).toBe("COM_PRANCHA");
    expect(lerEstadoDosApontamentos({ status: "em-andamento" }).status).toBe("EM_ANDAMENTO");
    expect(lerEstadoDosApontamentos({ status: "todos" }).status).toBe("TODOS");
    expect(lerEstadoDosApontamentos({ status: "encerrado" }).status).toBe("ENCERRADO");
  });
});

import { describe, expect, it } from "vitest";
import { descreverQuemVe, responsavelEnxergaNaUi } from "@/components/domain/apontamento-tipos";
import type { ListaDeApontamentos } from "@/core/use-cases/listar-apontamentos";
import { lerEstadoDosApontamentos } from "./endereco";
import { montarTelaDeApontamentos } from "./tela";

const PERMITIDA = { permitida: true, motivoDoBloqueio: null } as const;
const NEGADA = { permitida: false, motivoDoBloqueio: null } as const;

const LISTA_BASE: ListaDeApontamentos = {
  total: 0,
  pagina: 1,
  porPagina: 50,
  itens: [],
  disciplinas: [{ id: "d1", codigo: "ARQ", nome: "Arquitetura", equipeId: "e1", equipeNome: "Equipe ARQ" }],
  equipes: [
    { id: "e1", nome: "Equipe ARQ" },
    { id: "e2", nome: "Equipe EST" },
  ],
  responsaveis: [{ id: "u1", nome: "Ana", equipeId: "e1" }],
  allowedActions: { criar: PERMITIDA },
};

describe("montagem da tela de Apontamentos", () => {
  it("diferencia vazio inicial de vazio por filtro e página inexistente", () => {
    const semFiltro = montarTelaDeApontamentos({
      projetoId: "p1",
      estado: lerEstadoDosApontamentos({}),
      lista: LISTA_BASE,
      aberto: null,
    });
    expect(semFiltro.vazio).toEqual({ motivo: "NADA" });
    expect(semFiltro.paginas.resumo).toBe("0 apontamentos");

    const comFiltro = montarTelaDeApontamentos({
      projetoId: "p1",
      estado: lerEstadoDosApontamentos({ disciplina: "d1", visao: "kanban" }),
      lista: LISTA_BASE,
      aberto: null,
    });
    expect(comFiltro.vazio).toEqual({ motivo: "FILTRO", limpar: "/p/p1/apontamentos?visao=kanban" });

    const paginaAlta = montarTelaDeApontamentos({
      projetoId: "p1",
      estado: lerEstadoDosApontamentos({ pagina: "3" }),
      lista: { ...LISTA_BASE, total: 10, pagina: 3, porPagina: 50 },
      aberto: null,
    });
    expect(paginaAlta.vazio).toEqual({ motivo: "PAGINA", primeira: "/p/p1/apontamentos" });
  });

  it("monta itens com prazo formatado, resumo de Quem vê e paginação", () => {
    const lista: ListaDeApontamentos = {
      ...LISTA_BASE,
      total: 55,
      pagina: 1,
      porPagina: 50,
      itens: [
        {
          id: "ap1",
          disciplina: { id: "d1", codigo: "ARQ", nome: "Arquitetura", equipeId: "e1", equipeNome: "Equipe ARQ" },
          documentoId: null,
          revisaoId: null,
          prancha: null,
          visibilidade: "EQUIPES_SELECIONADAS",
          equipesVisiveis: [{ id: "e2", nome: "Equipe EST" }],
          titulo: "Ajustar shaft",
          descricao: "Conferir passagem",
          pavimento: "Térreo",
          local: "Eixo B",
          prioridade: "ALTA",
          status: "ABERTO",
          prazo: "2027-01-10",
          estaEmAberto: true,
          estaVencido: true,
          responsavel: { id: "u1", nome: "Ana" },
          autor: { id: "u2", nome: "Carlos" },
          documentoRelacionado: null,
          temPosicaoVisivel: false,
          totalComentarios: 2,
          totalImagens: 1,
          criadoEm: new Date("2027-01-01T15:00:00Z"),
          atualizadoEm: new Date("2027-01-01T15:00:00Z"),
          allowedActions: {
            editar: PERMITIDA,
            vincularPrancha: PERMITIDA,
            editarPosicao: NEGADA,
            anexarImagem: PERMITIDA,
            removerImagem: PERMITIDA,
            gerirVisibilidade: PERMITIDA,
            iniciar: PERMITIDA,
            resolver: PERMITIDA,
            encerrar: NEGADA,
            reabrir: NEGADA,
            comentar: PERMITIDA,
          },
        },
      ],
    };

    const tela = montarTelaDeApontamentos({
      projetoId: "p1",
      estado: lerEstadoDosApontamentos({ visao: "tabela" }),
      lista,
      aberto: null,
    });

    expect(tela.vazio).toBeNull();
    expect(tela.itens[0].prazoFormatado).toBe("10/01/2027");
    expect(tela.itens[0].quemVeResumo).toBe("Coordenação · Equipe ARQ · Equipe EST");
    expect(tela.itens[0].endereco).toBe("/p/p1/apontamentos?visao=tabela&apontamento=ap1");
    expect(tela.paginas.anterior).toBeNull();
    expect(tela.paginas.proxima).toBe("/p/p1/apontamentos?visao=tabela&pagina=2");
  });

  it("descreve Quem vê e filtra responsáveis corretamente para os 3 modos", () => {
    expect(descreverQuemVe("INTERNO", "Equipe ARQ", [])).toBe("Coordenação · Equipe ARQ");
    expect(descreverQuemVe("TODAS_EQUIPES", "Equipe ARQ", [])).toBe(
      "Coordenação e todas as equipes do projeto",
    );
    expect(descreverQuemVe("EQUIPES_SELECIONADAS", "Equipe ARQ", [{ id: "e2", nome: "EST" }])).toBe(
      "Coordenação · Equipe ARQ · EST",
    );

    expect(responsavelEnxergaNaUi({ equipeId: null }, "e1", "INTERNO", [])).toBe(true);
    expect(responsavelEnxergaNaUi({ equipeId: "e1" }, "e1", "INTERNO", [])).toBe(true);
    expect(responsavelEnxergaNaUi({ equipeId: "e2" }, "e1", "INTERNO", [])).toBe(false);
    expect(responsavelEnxergaNaUi({ equipeId: "e2" }, "e1", "EQUIPES_SELECIONADAS", ["e2"])).toBe(true);
    expect(responsavelEnxergaNaUi({ equipeId: "e3" }, "e1", "EQUIPES_SELECIONADAS", ["e2"])).toBe(false);
    expect(responsavelEnxergaNaUi({ equipeId: "e3" }, "e1", "TODAS_EQUIPES", [])).toBe(true);
  });
});

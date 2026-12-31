import { describe, expect, it } from "vitest";
import type { AuditoriaConsultada } from "@/core/use-cases/consultar-auditoria";
import { enderecoDaAuditoria } from "./endereco";
import { montarTela } from "./tela";

const BASE: AuditoriaConsultada = {
  pessoas: [
    { id: "u1", nome: "Ana Paula" },
    { id: "u2", nome: "Rafael Coordenador" },
  ],
  pessoaId: null,
  grupo: null,
  periodo: 30,
  total: 0,
  pagina: 1,
  porPagina: 50,
  registros: [],
};

describe("endereço e montagem da tela de Auditoria", () => {
  it("omite valores padrão na URL e preserva filtros combinados", () => {
    expect(enderecoDaAuditoria("p1")).toBe("/p/p1/auditoria");
    expect(enderecoDaAuditoria("p1", { periodo: 30, pagina: 1 })).toBe("/p/p1/auditoria");
    expect(enderecoDaAuditoria("p1", { pessoaId: "u1", grupo: "APROVACOES", periodo: "TUDO", pagina: 2 })).toBe(
      "/p/p1/auditoria?pessoa=u1&grupo=aprovacoes&periodo=tudo&pagina=2",
    );
  });

  it("diferencia vazio por período, por filtro, por página inexistente e sem nenhum registro", () => {
    expect(montarTela({ projetoId: "p1", auditoria: BASE }).vazio).toEqual({
      motivo: "PERIODO",
      periodo: "Últimos 30 dias",
      verTudo: "/p/p1/auditoria?periodo=tudo",
    });

    expect(montarTela({ projetoId: "p1", auditoria: { ...BASE, periodo: "TUDO" } }).vazio).toEqual({
      motivo: "NADA",
    });

    expect(montarTela({ projetoId: "p1", auditoria: { ...BASE, grupo: "APROVACOES" } }).vazio).toEqual({
      motivo: "FILTRO",
      limpar: "/p/p1/auditoria",
    });

    expect(montarTela({ projetoId: "p1", auditoria: { ...BASE, total: 10, pagina: 2 } }).vazio).toEqual({
      motivo: "PAGINA",
      primeira: "/p/p1/auditoria",
    });
  });

  it("formata data em Brasília, expõe motivo/ressalvas e paginação", () => {
    const tela = montarTela({
      projetoId: "p1",
      auditoria: {
        ...BASE,
        pessoaId: "u2",
        grupo: "APROVACOES",
        periodo: 90,
        total: 75,
        pagina: 1,
        registros: [
          {
            id: 10,
            quando: new Date("2026-12-31T15:30:00Z"),
            quem: "Rafael Coordenador",
            grupo: "APROVACOES",
            acao: "Devolveu",
            alvo: "RIA-ARQ-EX-PL-F001-R01 (v1)",
            alvoEmCodigo: true,
            detalhe: { rotulo: "Motivo", texto: "Falta cota" },
            conteudoProprio: true,
          },
        ],
      },
    });
    expect(tela.filtros.pessoa.emVigor).toBe("Rafael Coordenador");
    expect(tela.filtros.grupo.emVigor).toBe("Aprovações");
    expect(tela.filtros.periodo.emVigor).toBe("Últimos 90 dias");
    expect(tela.filtros.limpar).toBe("/p/p1/auditoria");
    expect(tela.paginas).toEqual({
      resumo: "1 a 1 de 75 registros",
      anterior: null,
      proxima: "/p/p1/auditoria?pessoa=u2&grupo=aprovacoes&periodo=90&pagina=2",
    });
    expect(tela.registros[0]).toMatchObject({
      quando: "31/12/2026 12:30",
      quem: "Rafael Coordenador",
      acao: "Devolveu",
      alvo: "RIA-ARQ-EX-PL-F001-R01 (v1)",
      detalhe: { rotulo: "Motivo", texto: "Falta cota" },
      conteudoProprio: true,
    });
  });
});

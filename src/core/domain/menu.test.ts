import { describe, expect, it } from "vitest";
import { novoMembro, type Papel } from "./membro";
import { MENU_COMPLETO, menuExibido, TELAS_ENTREGUES } from "./menu";
import type { AcessoAoProjeto } from "./policies";

const AGORA = new Date("2027-01-10T12:00:00Z");

const acessoDe = (papel: Papel | null, adminGeral = false): AcessoAoProjeto => ({
  usuario: { id: "eu", adminGeral },
  projetoId: "p1",
  membro:
    papel &&
    novoMembro(
      {
        projetoId: "p1",
        usuarioId: "eu",
        funcao: papel === "PROJETISTA" ? { papel, equipeId: "eq-est" } : { papel, equipeId: null },
      },
      AGORA,
    ),
});

describe("menu completo de cada papel, na ordem do PRD (C13)", () => {
  it("COORDENADOR", () => {
    expect(MENU_COMPLETO.COORDENADOR).toEqual([
      "PAINEL",
      "DOCUMENTOS",
      "APROVACOES",
      "APONTAMENTOS",
      "VERIFICAR_ARQUIVO",
      "AUDITORIA",
      "CONFIGURACOES",
    ]);
  });

  it("PROJETISTA", () => {
    expect(MENU_COMPLETO.PROJETISTA).toEqual(["DOCUMENTOS", "APONTAMENTOS", "VERIFICAR_ARQUIVO"]);
  });

  it("OBRA", () => {
    expect(MENU_COMPLETO.OBRA).toEqual(["DOCUMENTOS", "RFIS", "VERIFICAR_ARQUIVO"]);
  });

  it("LEITOR", () => {
    expect(MENU_COMPLETO.LEITOR).toEqual(["DOCUMENTOS", "VERIFICAR_ARQUIVO"]);
  });
});

describe("menu exibido, só com telas entregues (C13)", () => {
  const DOCUMENTOS = { tela: "DOCUMENTOS", nome: "Documentos" };
  const APROVACOES = { tela: "APROVACOES", nome: "Aprovações" };
  const AUDITORIA = { tela: "AUDITORIA", nome: "Auditoria" };
  const CONFIGURACOES = { tela: "CONFIGURACOES", nome: "Configurações" };

  it("a F00 entregou Documentos e Configurações, e a F03, Aprovações e Auditoria", () => {
    expect(TELAS_ENTREGUES).toEqual(["DOCUMENTOS", "APROVACOES", "AUDITORIA", "CONFIGURACOES"]);
  });

  it.each<[string, Papel | null, boolean, object[]]>([
    ["COORDENADOR", "COORDENADOR", false, [DOCUMENTOS, APROVACOES, AUDITORIA, CONFIGURACOES]],
    ["PROJETISTA", "PROJETISTA", false, [DOCUMENTOS]],
    ["OBRA", "OBRA", false, [DOCUMENTOS]],
    ["LEITOR", "LEITOR", false, [DOCUMENTOS]],
    ["não membro", null, false, []],
    ["administrador não membro", null, true, [CONFIGURACOES]],
    ["administrador COORDENADOR", "COORDENADOR", true, [DOCUMENTOS, APROVACOES, AUDITORIA, CONFIGURACOES]],
    ["administrador PROJETISTA", "PROJETISTA", true, [DOCUMENTOS, CONFIGURACOES]],
    ["administrador OBRA", "OBRA", true, [DOCUMENTOS, CONFIGURACOES]],
    ["administrador LEITOR", "LEITOR", true, [DOCUMENTOS, CONFIGURACOES]],
  ])("%s", (_, papel, admin, itens) => {
    expect(menuExibido(acessoDe(papel, admin))).toEqual(itens);
  });

  it("a contagem só vai na tela dela, também em zero, e nunca a quem não a tem no menu (F03, C22)", () => {
    for (const contagem of [3, 0]) {
      const comContagem = [DOCUMENTOS, { ...APROVACOES, contagem }, AUDITORIA, CONFIGURACOES];
      expect(menuExibido(acessoDe("COORDENADOR"), { APROVACOES: contagem })).toEqual(comContagem);
    }
    expect(menuExibido(acessoDe("COORDENADOR"), { APROVACOES: null })).toEqual([
      DOCUMENTOS,
      APROVACOES,
      AUDITORIA,
      CONFIGURACOES,
    ]);
    expect(menuExibido(acessoDe("LEITOR"), { APROVACOES: 3 })).toEqual([DOCUMENTOS]);
  });
});

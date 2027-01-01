import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ApontamentoStatusBadge,
  EtiquetaInterno,
  SeloDeVisibilidade,
} from "./ApontamentoStatusBadge";
import { acaoParaTransicao } from "./KanbanApontamentos";

const SIM = { permitida: true, motivoDoBloqueio: null } as const;
const NAO = { permitida: false, motivoDoBloqueio: null } as const;

const ACOES_BASE = {
  editar: NAO,
  vincularPrancha: NAO,
  editarPosicao: NAO,
  anexarImagem: NAO,
  removerImagem: NAO,
  gerirVisibilidade: NAO,
  iniciar: NAO,
  resolver: NAO,
  encerrar: NAO,
  reabrir: NAO,
  comentar: SIM,
} as const;

describe("ApontamentoStatusBadge e etiquetas de visibilidade", () => {
  it("renderiza status só com contorno e texto, diferenciando RFI resolvido como Respondido", () => {
    const aberto = renderToStaticMarkup(<ApontamentoStatusBadge status="ABERTO" />);
    expect(aberto).toContain("Aberto");
    expect(aberto).toContain("border-status-wip-fg");

    const resolvidoProjeto = renderToStaticMarkup(<ApontamentoStatusBadge status="RESOLVIDO" />);
    expect(resolvidoProjeto).toContain("Resolvido");

    const resolvidoRfi = renderToStaticMarkup(<ApontamentoStatusBadge status="RESOLVIDO" tipo="RFI" />);
    expect(resolvidoRfi).toContain("Respondido");

    const interno = renderToStaticMarkup(<EtiquetaInterno />);
    expect(interno).toContain("Interno");
    expect(interno).toContain("bg-status-wip-bg");

    const equipes = renderToStaticMarkup(
      <SeloDeVisibilidade visibilidade="EQUIPES_SELECIONADAS" quantidadeDeEquipes={2} />,
    );
    expect(equipes).toContain("+2 equipes");
  });
});

describe("regras de transição no Kanban (allowedActions)", () => {
  it("permite transições apenas quando allowedActions autoriza", () => {
    expect(acaoParaTransicao({ status: "ABERTO", allowedActions: { ...ACOES_BASE, iniciar: SIM } }, "EM_ANDAMENTO")).toEqual({
      acao: "INICIAR",
    });
    expect(acaoParaTransicao({ status: "ABERTO", allowedActions: ACOES_BASE }, "EM_ANDAMENTO")).toHaveProperty("motivo");

    expect(acaoParaTransicao({ status: "EM_ANDAMENTO", allowedActions: { ...ACOES_BASE, resolver: SIM } }, "RESOLVIDO")).toEqual({
      acao: "RESOLVER",
    });
    expect(acaoParaTransicao({ status: "RESOLVIDO", allowedActions: { ...ACOES_BASE, encerrar: SIM } }, "ENCERRADO")).toEqual({
      acao: "ENCERRAR",
    });
    expect(acaoParaTransicao({ status: "RESOLVIDO", allowedActions: ACOES_BASE }, "ENCERRADO")).toHaveProperty("motivo");
    expect(acaoParaTransicao({ status: "ENCERRADO", allowedActions: { ...ACOES_BASE, reabrir: SIM } }, "EM_ANDAMENTO")).toEqual({
      acao: "REABRIR",
    });
    // Nunca volta diretamente para ABERTO
    expect(acaoParaTransicao({ status: "EM_ANDAMENTO", allowedActions: { ...ACOES_BASE, reabrir: SIM, iniciar: SIM } }, "ABERTO")).toHaveProperty("motivo");
  });
});

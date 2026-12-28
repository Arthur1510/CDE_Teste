import { describe, expect, it } from "vitest";
import type { Disciplina } from "./disciplina";
import { estruturaInicial } from "./estrutura-pastas";
import {
  disciplinaAlterada,
  disciplinaCriada,
  disciplinaExcluida,
  estruturaDefinida,
  padraoDefinido,
  type EventoDeConfiguracao,
} from "./eventos";
import { novoMembro, type Papel } from "./membro";
import { abasDeConfiguracoes } from "./menu";
import { PADRAO_INICIAL, padraoInicial } from "./padrao-nomenclatura";
import {
  allowedActionsDaDisciplina,
  allowedActionsDosPadroes,
  exigirConfigurarPadroes,
  podeConfigurarPadroes,
  type AcessoAoProjeto,
} from "./policies";

const AGORA = new Date("2027-01-10T12:00:00Z");
const POR = { usuarioId: "rafael", agora: AGORA };
const ARQ: Disciplina = { id: "d-arq", projetoId: "p1", codigo: "ARQ", nome: "Arquitetura", equipeId: "eq-arq" };
const EQUIPE = { id: "eq-arq", projetoId: "p1", nome: "Arquitetura" };

const acessoDe = (papel: Papel | null, adminGeral: boolean): AcessoAoProjeto => ({
  usuario: { id: "eu", adminGeral },
  projetoId: "p1",
  membro:
    papel &&
    novoMembro(
      {
        projetoId: "p1",
        usuarioId: "eu",
        funcao: papel === "PROJETISTA" ? { papel, equipeId: "eq-arq" } : { papel, equipeId: null },
      },
      AGORA,
    ),
});

const resultadoDe = (fn: () => void) => {
  try {
    fn();
    return "OK";
  } catch (erro) {
    return (erro as { codigo: string }).codigo;
  }
};

const DA_GESTAO = ["PROJETO", "EQUIPES", "MEMBROS"];
const TODAS = ["PROJETO", "DISCIPLINAS", "EQUIPES", "MEMBROS", "PERMISSOES", "NOMENCLATURA", "PASTAS"];

describe("quem configura disciplinas, padrão e pastas (C11)", () => {
  it.each<[string, Papel | null, boolean, string, string[]]>([
    ["COORDENADOR", "COORDENADOR", false, "OK", TODAS],
    ["PROJETISTA", "PROJETISTA", false, "NEGADO", []],
    ["OBRA", "OBRA", false, "NEGADO", []],
    ["LEITOR", "LEITOR", false, "NEGADO", []],
    ["não membro", null, false, "NAO_ENCONTRADO", []],
    ["administrador não membro", null, true, "NEGADO", DA_GESTAO],
    ["administrador COORDENADOR", "COORDENADOR", true, "OK", TODAS],
    ["administrador PROJETISTA", "PROJETISTA", true, "NEGADO", DA_GESTAO],
    ["administrador OBRA", "OBRA", true, "NEGADO", DA_GESTAO],
    ["administrador LEITOR", "LEITOR", true, "NEGADO", DA_GESTAO],
  ])("%s", (_, papel, admin, resultado, abas) => {
    const acesso = acessoDe(papel, admin);
    const estado = { permitida: resultado === "OK", motivoDoBloqueio: null };
    const livre = { disciplinasDoProjeto: [{ ...ARQ, equipeId: null }], equipesDoProjeto: [EQUIPE] };

    expect(resultadoDe(() => exigirConfigurarPadroes(acesso))).toBe(resultado);
    expect(podeConfigurarPadroes(acesso)).toBe(resultado === "OK");
    expect(abasDeConfiguracoes(acesso)).toEqual(abas);
    expect(allowedActionsDosPadroes(acesso)).toEqual({
      cadastrarDisciplinas: estado,
      definirPadrao: estado,
      definirEstrutura: estado,
    });
    expect(allowedActionsDaDisciplina(acesso, livre.disciplinasDoProjeto[0], livre)).toEqual({
      alterar: estado,
      trocarEquipe: estado,
      excluir: estado,
    });
  });

  it("a única disciplina da equipe aparece bloqueada, com o nome da equipe, só para quem coordena", () => {
    const divisao = { disciplinasDoProjeto: [ARQ], equipesDoProjeto: [EQUIPE] };
    const motivo = expect.stringContaining("equipe Arquitetura");
    expect(allowedActionsDaDisciplina(acessoDe("COORDENADOR", false), ARQ, divisao)).toEqual({
      alterar: { permitida: true, motivoDoBloqueio: null },
      trocarEquipe: { permitida: true, motivoDoBloqueio: motivo },
      excluir: { permitida: true, motivoDoBloqueio: motivo },
    });
    expect(allowedActionsDaDisciplina(acessoDe(null, true), ARQ, divisao).excluir).toEqual({
      permitida: false,
      motivoDoBloqueio: null,
    });
  });
});

describe("eventos de configuração", () => {
  const comum = { projetoId: "p1", ator: { tipo: "USUARIO", usuarioId: "rafael" }, ocorridoEm: AGORA };
  const alvo = { tipo: "DISCIPLINA", id: "d-arq" };
  const dados = { codigo: "ARQ", nome: "Arquitetura", equipeId: "eq-arq" };

  it("disciplina criada, alterada e excluída", () => {
    const depois = { ...ARQ, codigo: "ARI", equipeId: null };
    expect(disciplinaCriada(ARQ, POR)).toEqual({ ...comum, tipo: "DISCIPLINA_CRIADA", alvo, antes: null, depois: dados });
    expect(disciplinaAlterada(ARQ, depois, POR)).toEqual({
      ...comum,
      tipo: "DISCIPLINA_ALTERADA",
      alvo,
      antes: dados,
      depois: { codigo: "ARI", nome: "Arquitetura", equipeId: null },
    });
    expect(disciplinaExcluida(ARQ, POR)).toEqual({ ...comum, tipo: "DISCIPLINA_EXCLUIDA", alvo, antes: dados, depois: null });
  });

  it("padrão e estrutura têm o projeto como alvo e guardam a versão", () => {
    const padrao = padraoInicial("p1");
    const outroPadrao = { ...padrao, versao: 2, definicao: { ...PADRAO_INICIAL, separador: "_" as const } };
    expect(padraoDefinido(padrao, outroPadrao, POR)).toEqual({
      ...comum,
      tipo: "PADRAO_DEFINIDO",
      alvo: { tipo: "PADRAO_NOMENCLATURA", id: "p1" },
      antes: { versao: 1, definicao: PADRAO_INICIAL },
      depois: { versao: 2, definicao: { ...PADRAO_INICIAL, separador: "_" } },
    });

    const estrutura = estruturaInicial("p1", [ARQ]);
    const outra = { ...estrutura, versao: 2, fasesPorDisciplina: { "d-arq": ["LEGAL"] as const } };
    expect(estruturaDefinida(estrutura, outra, [ARQ], POR)).toMatchObject({
      ...comum,
      tipo: "ESTRUTURA_DEFINIDA",
      alvo: { tipo: "ESTRUTURA_PASTAS", id: "p1" },
      antes: { versao: 1, ordem: "DISCIPLINA_FASE", fasesDaObra: ["EXECUTIVO"] },
      depois: { versao: 2, fasesPorDisciplina: { ARQ: ["LEGAL"] } },
    });
  });

  it("a união cobre exatamente a lista da spec", () => {
    const TIPOS: Record<EventoDeConfiguracao["tipo"], true> = {
      DISCIPLINA_CRIADA: true,
      DISCIPLINA_ALTERADA: true,
      DISCIPLINA_EXCLUIDA: true,
      PADRAO_DEFINIDO: true,
      ESTRUTURA_DEFINIDA: true,
    };
    expect(Object.keys(TIPOS)).toHaveLength(5);
  });
});

import { describe, expect, it } from "vitest";
import type { Disciplina } from "./disciplina";
import {
  acrescentarDisciplinas,
  estruturaInicial,
  previaDaArvore,
  proximaEstrutura,
  retirarDisciplina,
  type EstruturaInformada,
  type EstruturaPastas,
} from "./estrutura-pastas";
import { FASES } from "./fase";

const disciplina = (codigo: string, nome: string): Disciplina => ({ id: `d-${codigo}`, projetoId: "p1", codigo, nome, equipeId: null });
const ARQ = disciplina("ARQ", "Arquitetura");
const EST = disciplina("EST", "Estrutura");
const GAS = disciplina("GAS", "Gás");
const SEM_LEGAL = ["ESTUDO_PRELIMINAR", "ANTEPROJETO", "PRE_EXECUTIVO", "EXECUTIVO"];

const INICIAL = estruturaInicial("p1", [ARQ, EST]);
const informar = (mudanca: Partial<EstruturaInformada> = {}): EstruturaInformada => ({
  ordem: INICIAL.ordem,
  fasesDaObra: INICIAL.fasesDaObra,
  fasesPorDisciplina: Object.entries(INICIAL.fasesPorDisciplina).map(([disciplinaId, fases]) => ({ disciplinaId, fases })),
  ...mudanca,
});
const definir = (mudanca: Partial<EstruturaInformada>, versaoBase = 1) =>
  proximaEstrutura(INICIAL, informar(mudanca), versaoBase, [ARQ, EST]);
const erro = (codigo: string, campo?: string) => expect.objectContaining({ codigo, campo });

describe("fases de cada disciplina e da obra (C09)", () => {
  it("a inicial tem todas as fases, menos Legal, e a obra só recebe o Executivo", () => {
    expect(INICIAL).toEqual({
      projetoId: "p1",
      versao: 1,
      ordem: "DISCIPLINA_FASE",
      fasesDaObra: ["EXECUTIVO"],
      fasesPorDisciplina: { "d-ARQ": SEM_LEGAL, "d-EST": SEM_LEGAL },
    });
  });

  it("disciplina que entra recebe as mesmas fases, e a que sai leva as suas; as duas avançam a versão", () => {
    const comGas = acrescentarDisciplinas({ ...INICIAL, fasesPorDisciplina: { "d-ARQ": ["LEGAL"] } }, [GAS]);
    expect(comGas).toMatchObject({ versao: 2, fasesPorDisciplina: { "d-ARQ": ["LEGAL"], "d-GAS": SEM_LEGAL } });
    expect(retirarDisciplina(comGas, ARQ)).toMatchObject({ versao: 3, fasesPorDisciplina: { "d-GAS": SEM_LEGAL } });
    expect(Object.keys(retirarDisciplina(comGas, ARQ).fasesPorDisciplina)).toEqual(["d-GAS"]);
  });

  it("exige ao menos uma fase por disciplina, também das que não vieram", () => {
    const arq = { disciplinaId: "d-ARQ", fases: ["EXECUTIVO"] };
    expect(() => definir({ fasesPorDisciplina: [arq, { disciplinaId: "d-EST", fases: [] }] })).toThrow(erro("INVALIDO", "fases.d-EST"));
    expect(() => definir({ fasesPorDisciplina: [arq] })).toThrow(erro("INVALIDO", "fases.d-EST"));
  });

  it("exige ao menos uma fase para a obra", () => {
    expect(() => definir({ fasesDaObra: [] })).toThrow(erro("INVALIDO", "fasesDaObra"));
  });

  it("recusa ordem e fase inexistentes, e disciplina de outro projeto", () => {
    expect(() => definir({ ordem: "ESTADO" })).toThrow(erro("INVALIDO", "ordem"));
    expect(() => definir({ fasesDaObra: ["EXECUTIVO", "OBRA"] })).toThrow(erro("INVALIDO", "fasesDaObra"));
    expect(() => definir({ fasesPorDisciplina: [{ disciplinaId: "d-GAS", fases: ["LEGAL"] }] })).toThrow(erro("NAO_ENCONTRADO"));
  });
});

describe("versões da estrutura", () => {
  it("mudar qualquer parte avança a versão, com as fases em ordem e sem repetição", () => {
    expect(definir({ fasesDaObra: ["EXECUTIVO", "PRE_EXECUTIVO", "EXECUTIVO"] })).toEqual({
      ...INICIAL,
      versao: 2,
      fasesDaObra: ["PRE_EXECUTIVO", "EXECUTIVO"],
    });
    expect(definir({ ordem: "FASE_DISCIPLINA" })).toMatchObject({ versao: 2, ordem: "FASE_DISCIPLINA" });
    const fasesPorDisciplina = [
      { disciplinaId: "d-ARQ", fases: [...FASES] },
      { disciplinaId: "d-EST", fases: SEM_LEGAL },
    ];
    expect(definir({ fasesPorDisciplina })).toMatchObject({ versao: 2, fasesPorDisciplina: { "d-ARQ": [...FASES] } });
  });

  it("não mudar nada, mesmo em outra ordem, não cria versão", () => {
    expect(definir({ fasesPorDisciplina: informar().fasesPorDisciplina.toReversed() })).toBeNull();
  });

  it("partir de outra versão é CONFLITO, antes de qualquer outra conferência", () => {
    expect(() => definir({ fasesPorDisciplina: [{ disciplinaId: "d-GAS", fases: [] }] }, 2)).toThrow(erro("CONFLITO"));
  });
});

describe("prévia da árvore (C10)", () => {
  const estrutura: Pick<EstruturaPastas, "ordem" | "fasesPorDisciplina"> = {
    ordem: "DISCIPLINA_FASE",
    fasesPorDisciplina: { "d-ARQ": ["ANTEPROJETO", "EXECUTIVO"], "d-EST": ["EXECUTIVO"] },
  };
  const resumir = (ordem: EstruturaPastas["ordem"]) =>
    previaDaArvore({ ...estrutura, ordem }, [ARQ, EST]).map(({ nome, pastas }) => [nome, pastas.map((pasta) => pasta.nome)]);

  it("segue a ordem escolhida e mostra só as fases marcadas", () => {
    expect(resumir("DISCIPLINA_FASE")).toEqual([
      ["Arquitetura", ["Anteprojeto", "Executivo"]],
      ["Estrutura", ["Executivo"]],
    ]);
    expect(resumir("FASE_DISCIPLINA")).toEqual([
      ["Anteprojeto", ["Arquitetura"]],
      ["Executivo", ["Arquitetura", "Estrutura"]],
    ]);
  });

  it("omite a disciplina sem fases, e só a pasta de disciplina tem código", () => {
    const arvore = previaDaArvore({ ...estrutura, fasesPorDisciplina: { "d-EST": ["LEGAL"] } }, [ARQ, EST]);
    expect(arvore).toEqual([
      { chave: "d-EST", nome: "Estrutura", codigo: "EST", pastas: [{ chave: "LEGAL", nome: "Legal", pastas: [] }] },
    ]);
  });
});

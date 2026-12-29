import { describe, expect, it } from "vitest";
import {
  conferirOrigemDaDisciplina,
  DISCIPLINAS_PADRAO,
  editarDisciplina,
  lerCodigoDaDisciplina,
  LIMITE_POR_CADASTRO,
  novasDisciplinas,
  SUGESTOES_DE_DISCIPLINAS,
  type Disciplina,
  type DisciplinaInformada,
} from "./disciplina";
import { conferirSaidaDaEquipe, motivoParaManterNaEquipe, type DivisaoDoProjeto } from "./equipe";

const disciplina = (codigo: string, equipeId: string | null = null): Disciplina => ({
  id: `d-${codigo}`,
  projetoId: "p1",
  codigo,
  nome: codigo,
  equipeId,
});

const DIVISAO: DivisaoDoProjeto = {
  disciplinasDoProjeto: [disciplina("ARQ", "eq-arq"), disciplina("EST", "eq-est"), disciplina("FUN", "eq-est"), disciplina("ELE")],
  equipesDoProjeto: [
    { id: "eq-arq", projetoId: "p1", nome: "Arquitetos Associados" },
    { id: "eq-est", projetoId: "p1", nome: "Estrutura" },
  ],
};
const [ARQ, EST, , ELE] = DIVISAO.disciplinasDoProjeto;

const cadastrar = (...linhas: DisciplinaInformada[]) => novasDisciplinas("p1", linhas, DIVISAO);
const erro = (codigo: string, campo?: string, mensagem = /./) =>
  expect.objectContaining({ codigo, campo, message: expect.stringMatching(mensagem) });

describe("código da disciplina (C01)", () => {
  it.each(["GA", "GAS", "SPDA", "H2O", "123456"])("aceita %s", (codigo) => {
    expect(lerCodigoDaDisciplina(codigo)).toBe(codigo);
  });

  it.each(["", "A", "ABCDEFG", "gas", "GÁS", "G-S", "G_S", "G S", " GAS", "GAS\n", "ＧＡＳ"])("recusa %j", (codigo) => {
    expect(() => lerCodigoDaDisciplina(codigo)).toThrow(erro("INVALIDO", "codigo"));
  });

  it("a lista padrão e as sugestões são válidas e não se repetem", () => {
    const codigos = [...DISCIPLINAS_PADRAO, ...SUGESTOES_DE_DISCIPLINAS].map(({ codigo }) => lerCodigoDaDisciplina(codigo));
    expect(new Set(codigos).size).toBe(codigos.length);
  });
});

describe("cadastro de várias (C02)", () => {
  it("cria todas, com a equipe escolhida ou nenhuma", () => {
    expect(
      cadastrar({ codigo: "GAS", nome: " Gás " }, { codigo: "CLI", nome: "Climatização", equipeId: "eq-est" }, { codigo: "TOP", nome: "Topografia", equipeId: "" }),
    ).toEqual([
      { id: expect.any(String), projetoId: "p1", codigo: "GAS", nome: "Gás", equipeId: null },
      { id: expect.any(String), projetoId: "p1", codigo: "CLI", nome: "Climatização", equipeId: "eq-est" },
      { id: expect.any(String), projetoId: "p1", codigo: "TOP", nome: "Topografia", equipeId: null },
    ]);
  });

  it("código repetido entre as linhas ou já existente aponta a linha", () => {
    const gas = { codigo: "GAS", nome: "Gás" };
    expect(() => cadastrar(gas, gas)).toThrow(erro("CONFLITO", "disciplinas.1.codigo", /GAS.*linha 1/));
    expect(() => cadastrar(gas, { codigo: "ARQ", nome: "Outra" })).toThrow(erro("CONFLITO", "disciplinas.1.codigo", /ARQ/));
  });

  it("código, nome e equipe inválidos também apontam a linha", () => {
    const gas = { codigo: "GAS", nome: "Gás" };
    expect(() => cadastrar(gas, { codigo: "x", nome: "X" })).toThrow(erro("INVALIDO", "disciplinas.1.codigo"));
    expect(() => cadastrar(gas, { codigo: "CLI", nome: " " })).toThrow(erro("INVALIDO", "disciplinas.1.nome"));
    expect(() => cadastrar({ ...gas, equipeId: "eq-de-outro-projeto" })).toThrow(erro("NAO_ENCONTRADO"));
  });

  it("recusa lote vazio ou com mais de 30 linhas", () => {
    const linhas = Array.from({ length: LIMITE_POR_CADASTRO + 1 }, (_, i) => ({ codigo: `X${i}`, nome: "X" }));
    expect(LIMITE_POR_CADASTRO).toBe(30);
    expect(() => cadastrar()).toThrow(erro("INVALIDO", "disciplinas"));
    expect(() => cadastrar(...linhas)).toThrow(erro("INVALIDO", "disciplinas"));
    expect(cadastrar(...linhas.slice(1))).toHaveLength(30);
  });
});

describe("a última disciplina de uma equipe (C03)", () => {
  const editar = (alvo: Disciplina, equipeId: string | null) =>
    editarDisciplina(alvo, { codigo: alvo.codigo, nome: "Novo nome", equipeId }, DIVISAO);

  it("não sai por troca, para outra equipe ou para nenhuma", () => {
    for (const equipeId of ["eq-est", "", null]) {
      expect(() => editar(ARQ, equipeId)).toThrow(erro("CONFLITO", "equipeId", /Arquitetos Associados/));
    }
  });

  it("não sai por exclusão", () => {
    expect(() => conferirSaidaDaEquipe(ARQ, DIVISAO)).toThrow(erro("CONFLITO", undefined, /Arquitetos Associados/));
    expect(motivoParaManterNaEquipe(EST, DIVISAO)).toBeNull();
    expect(motivoParaManterNaEquipe(ELE, DIVISAO)).toBeNull();
  });

  it("as demais mudam de equipe, e a última ainda pode mudar de código e nome", () => {
    expect(editar(EST, "eq-arq").equipeId).toBe("eq-arq");
    expect(editar(EST, "").equipeId).toBeNull();
    expect(editar(ELE, "eq-est").equipeId).toBe("eq-est");
    expect(editar(ARQ, "eq-arq")).toEqual({ ...ARQ, nome: "Novo nome" });
    expect(() => editar(ELE, "eq-de-outro-projeto")).toThrow(erro("NAO_ENCONTRADO"));
  });
});

describe("edição a partir de um painel desatualizado (C46)", () => {
  const origem = { codigo: "ARQ", nome: "ARQ", equipeId: "eq-arq" };

  it("aceita se código, nome e equipe ainda são os que o painel mostrava", () => {
    expect(() => conferirOrigemDaDisciplina(ARQ, origem)).not.toThrow();
    expect(() => conferirOrigemDaDisciplina(ELE, { codigo: "ELE", nome: "ELE", equipeId: null })).not.toThrow();
  });

  it.each([{ codigo: "ARN" }, { nome: "Outro nome" }, { equipeId: "eq-est" }, { equipeId: null }])(
    "é CONFLITO, sem campo, se o painel mostrava %j",
    (mudanca) => {
      expect(() => conferirOrigemDaDisciplina(ARQ, { ...origem, ...mudanca })).toThrow(
        erro("CONFLITO", undefined, /Outra pessoa mudou esta disciplina/),
      );
    },
  );
});

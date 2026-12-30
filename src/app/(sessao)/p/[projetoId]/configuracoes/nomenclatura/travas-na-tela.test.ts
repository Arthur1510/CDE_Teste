import { describe, expect, it } from "vitest";
import {
  lerDefinicao,
  PADRAO_INICIAL,
  type DefinicaoInformada,
  type TravasDoPadrao,
} from "@/core/domain/padrao-nomenclatura";
import { novaChave, rascunhar, type CampoNaTela, type Rascunho } from "./rascunho";
import { motivoParaManterFolha, motivoParaManterTipo, motivoParaNaoIncluir, motivoParaNaoTirar } from "./travas-na-tela";

const TRAVAS: TravasDoPadrao = {
  campos: "motivo dos campos",
  folha: "motivo da folha",
  tipos: [{ codigo: "PL", motivo: "motivo do PL" }],
  extras: [],
  fases: [],
};
const SEM_TRAVAS: TravasDoPadrao = { campos: null, folha: null, tipos: [], extras: [], fases: [] };

const salvoCom = (campos: DefinicaoInformada["campos"]) => rascunhar(lerDefinicao({ ...PADRAO_INICIAL, campos }, []));
const SALVO = salvoCom([...PADRAO_INICIAL.campos, { tipo: "EXTRA", nome: "Bloco", codigos: ["A"] }]);
const situacao = (mudanca: Partial<Rascunho> = {}, travas = TRAVAS, salvo = SALVO) => ({
  travas,
  salvo,
  rascunho: { ...salvo, ...mudanca },
});
const campo = (tipo: CampoNaTela["tipo"], { campos }: Rascunho = SALVO) => campos.find((outro) => outro.tipo === tipo)!;
const sem = (tipo: CampoNaTela["tipo"]) => ({ campos: SALVO.campos.filter((outro) => outro.tipo !== tipo) });
const TORRE: CampoNaTela = { chave: novaChave(), tipo: "EXTRA", nome: "Torre", codigos: "T1", codigo: "" };

describe("travas da Nomenclatura na tela (C64)", () => {
  it("o Tipo e o campo extra salvos não saem; os outros, sim", () => {
    expect(motivoParaNaoTirar(campo("TIPO"), situacao())).toBe("motivo dos campos");
    expect(motivoParaNaoTirar(campo("EXTRA"), situacao())).toBe("motivo dos campos");
    expect(motivoParaNaoTirar({ ...TORRE, tipo: "EMPRESA" }, situacao())).toBeNull();
  });

  it("um campo extra que só existe no rascunho pode sair", () => {
    expect(motivoParaNaoTirar(TORRE, situacao({ campos: [...SALVO.campos, TORRE] }))).toBeNull();
  });

  it("não entram Tipo nem campo extra além dos salvos, mas os tirados antes da trava podem voltar", () => {
    const semTipo = salvoCom(PADRAO_INICIAL.campos.filter(({ tipo }) => tipo !== "TIPO"));
    expect(motivoParaNaoIncluir("TIPO", situacao({}, TRAVAS, semTipo))).toBe("motivo dos campos");
    expect(motivoParaNaoIncluir("EXTRA", situacao())).toBe("motivo dos campos");
    expect(motivoParaNaoIncluir("DESCRICAO", situacao())).toBeNull();
    expect(motivoParaNaoIncluir("TIPO", situacao(sem("TIPO")))).toBeNull();
    expect(motivoParaNaoIncluir("EXTRA", situacao(sem("EXTRA")))).toBeNull();
  });

  it("a folha salva não muda, e a já alterada no rascunho pode voltar", () => {
    expect(motivoParaManterFolha(situacao())).toBe("motivo da folha");
    expect(motivoParaManterFolha(situacao({ folha: { prefixo: "F", digitos: 4 } }))).toBeNull();
  });

  it("só a linha salva do tipo em uso fica presa", () => {
    const [planta, corte] = SALVO.tipos;
    expect(motivoParaManterTipo(planta, situacao())).toBe("motivo do PL");
    expect(motivoParaManterTipo({ ...planta, nome: "Planta baixa" }, situacao())).toBe("motivo do PL");
    expect(motivoParaManterTipo(corte, situacao())).toBeNull();
    expect(motivoParaManterTipo({ ...corte, codigo: "PL" }, situacao())).toBeNull();
    expect(motivoParaManterTipo({ chave: novaChave(), codigo: "PL", nome: "" }, situacao())).toBeNull();
  });

  it("sem documentos, nada fica preso", () => {
    const livre = situacao({}, SEM_TRAVAS);
    expect([
      motivoParaNaoTirar(campo("TIPO"), livre),
      motivoParaNaoIncluir("EXTRA", livre),
      motivoParaManterFolha(livre),
      motivoParaManterTipo(SALVO.tipos[0], livre),
    ]).toEqual([null, null, null, null]);
  });
});

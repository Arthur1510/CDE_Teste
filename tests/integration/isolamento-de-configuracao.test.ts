import { describe, expect, it } from "vitest";
import { estruturaInicial } from "@/core/domain/estrutura-pastas";
import { PADRAO_INICIAL, padraoInicial, type DefinicaoDoPadrao } from "@/core/domain/padrao-nomenclatura";
import { consultarConfiguracoes } from "@/core/use-cases/consultar-configuracoes";
import { definirEstruturaPastas } from "@/core/use-cases/definir-estrutura-pastas";
import { definirPadrao } from "@/core/use-cases/definir-padrao";
import { cadastrarDisciplinas, excluirDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import { testarNome } from "@/core/use-cases/testar-nome";
import { codigoDoErro, type MontagemDeProjeto } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { cenario, fotografar } = usarBancoDeTeste();

const COM_SUBLINHADO: DefinicaoDoPadrao = { ...PADRAO_INICIAL, separador: "_" };
const ler = (projeto: MontagemDeProjeto) => consultarConfiguracoes(projeto.coordenador.em(), projeto.id);

describe("mudar um projeto não alcança os outros", () => {
  it("padrão, disciplinas, grade e fases da obra do vizinho continuam os iniciais", async () => {
    const [ria, ipe] = [await cenario.projeto("RIA"), await cenario.projeto("IPE")];
    const contexto = ria.coordenador.em();

    await definirPadrao(contexto, { projetoId: ria.id, versaoBase: 1, definicao: COM_SUBLINHADO });
    await cadastrarDisciplinas(contexto, { projetoId: ria.id, disciplinas: [{ codigo: "GAS", nome: "Gás" }] });
    await excluirDisciplina(contexto, { projetoId: ria.id, disciplinaId: ria.disciplinas.PAI });
    const { estrutura } = await ler(ria);
    await definirEstruturaPastas(contexto, {
      projetoId: ria.id,
      versaoBase: estrutura.versao,
      ordem: "FASE_DISCIPLINA",
      fasesDaObra: ["LEGAL"],
      fasesPorDisciplina: Object.keys(estrutura.fasesPorDisciplina).map((disciplinaId) => ({ disciplinaId, fases: ["LEGAL"] })),
    });

    const doIpe = await ler(ipe);
    const disciplinas = doIpe.disciplinas.map(({ disciplina }) => disciplina);
    expect(disciplinas.map(({ codigo }) => codigo)).toEqual(["ARQ", "ELE", "EST", "FUN", "HID", "INC", "PAI"]);
    expect(doIpe.padrao).toEqual(padraoInicial(ipe.id));
    expect(doIpe.estrutura).toEqual(estruturaInicial(ipe.id, disciplinas));

    const testar = (projeto: MontagemDeProjeto, nome: string) =>
      testarNome(projeto.coordenador.em(), { projetoId: projeto.id, nome });
    expect((await testar(ipe, "IPE-ARQ-EX-PL-F001-R00")).documento).not.toBeNull();
    expect((await testar(ria, "RIA_GAS_LG_PL_F001_R00")).avisos).toEqual([expect.stringMatching(/Gás está sem equipe/)]);
    // A disciplina e a obra são as do próprio projeto.
    expect((await testar(ipe, "RIA-GAS-EX-PL-F001-R00")).campos.filter(({ problema }) => problema).map(({ tipo }) => tipo)).toEqual([
      "OBRA",
      "DISCIPLINA",
    ]);
  });

  it("a versão de um projeto não vale como base no outro", async () => {
    const [ria, ipe] = [await cenario.projeto("RIA"), await cenario.projeto("IPE")];
    await definirPadrao(ria.coordenador.em(), { projetoId: ria.id, versaoBase: 1, definicao: COM_SUBLINHADO });
    const definir = (versaoBase: number) =>
      codigoDoErro(definirPadrao(ipe.coordenador.em(), { projetoId: ipe.id, versaoBase, definicao: COM_SUBLINHADO }));
    expect(await definir(2)).toBe("CONFLITO");
    expect(await definir(1)).toBeNull();
    expect((await ler(ipe)).padrao.versao).toBe(2);
  });
});

describe("limites do lote e da grade, no banco", () => {
  const linhas = (total: number) => Array.from({ length: total }, (_, i) => ({ codigo: `X${i}`, nome: `Disciplina ${i}` }));

  it("30 disciplinas entram de uma vez; 31 ou nenhuma são recusadas, sem gravar", async () => {
    const ria = await cenario.projeto("RIA");
    const cadastrar = (total: number) =>
      cadastrarDisciplinas(ria.coordenador.em(), { projetoId: ria.id, disciplinas: linhas(total) });
    const antes = await fotografar();
    for (const total of [0, 31]) {
      await expect(cadastrar(total)).rejects.toMatchObject({ codigo: "INVALIDO", campo: "disciplinas" });
    }
    expect(await fotografar()).toEqual(antes);
    await cadastrar(30);
    const { disciplinas, estrutura } = await ler(ria);
    expect(disciplinas).toHaveLength(37);
    expect(Object.keys(estrutura.fasesPorDisciplina)).toHaveLength(37);
  });

  it("grade incompleta, na versão certa, é recusada sem gravar", async () => {
    const ria = await cenario.projeto("RIA");
    const antes = await fotografar();
    const { ARQ, ...outras } = ria.disciplinas;
    const definir = definirEstruturaPastas(ria.coordenador.em(), {
      projetoId: ria.id,
      versaoBase: 1,
      ordem: "FASE_DISCIPLINA",
      fasesDaObra: ["EXECUTIVO"],
      fasesPorDisciplina: Object.values(outras).map((disciplinaId) => ({ disciplinaId, fases: ["EXECUTIVO"] })),
    });
    await expect(definir).rejects.toMatchObject({ codigo: "INVALIDO", campo: `fases.${ARQ}` });
    expect(await fotografar()).toEqual(antes);
  });
});

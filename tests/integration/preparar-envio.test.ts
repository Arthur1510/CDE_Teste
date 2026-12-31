import { beforeEach, describe, expect, it } from "vitest";
import { consultarConfiguracoes } from "@/core/use-cases/consultar-configuracoes";
import { definirEstruturaPastas } from "@/core/use-cases/definir-estrutura-pastas";
import { definirPadrao } from "@/core/use-cases/definir-padrao";
import { criarSubpasta } from "@/core/use-cases/organizar-subpastas";
import { acoesDosDocumentos, prepararEnvio } from "@/core/use-cases/preparar-envio";
import { codigoDoErro, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { LIMITES } from "../apoio/envio";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { cenario } = usarBancoDeTeste();

let ria: MontagemDeProjeto;
let ana: Pessoa;

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  const { id } = await cenario.equipe(ria, "Arquitetura", ["ARQ", "PAI"]);
  await cenario.equipe(ria, "Estrutura", ["EST"]);
  ana = await cenario.membro(ria, "ana", "PROJETISTA", id);
});

const preparar = (pessoa: Pessoa, pastaId?: string) =>
  prepararEnvio({ ...pessoa.em(), limitesDeArquivos: LIMITES }, { projetoId: ria.id, pastaId });
const podeEnviar = async (pessoa: Pessoa) =>
  (await acoesDosDocumentos(pessoa.em(), { projetoId: ria.id })).enviar.permitida;

describe("o que a tela Enviar oferece", () => {
  it("só as disciplinas da pessoa, e só as fases previstas para elas", async () => {
    await definirEstruturaPastas(ria.coordenador.em(), {
      projetoId: ria.id,
      versaoBase: 1,
      ordem: "FASE_DISCIPLINA",
      fasesDaObra: ["EXECUTIVO"],
      fasesPorDisciplina: Object.entries(ria.disciplinas).map(([codigo, disciplinaId]) => ({
        disciplinaId,
        fases: codigo === "ARQ" ? ["LEGAL", "EXECUTIVO"] : codigo === "EST" ? ["ANTEPROJETO"] : ["EXECUTIVO"],
      })),
    });
    const { equipe, campos, formatos, tamanhoMaximo } = await preparar(ana);
    const opcoes = Object.fromEntries(campos.map((campo) => [campo.chave, campo.opcoes]));
    expect([equipe, tamanhoMaximo, formatos.map(({ extensao }) => extensao)]).toEqual([
      "Arquitetura",
      LIMITES.tamanhoMaximo,
      ["pdf", "dwg", "dxf", "ifc", "rvt", "docx", "xlsx", "doc", "xls"],
    ]);
    expect(campos.map(({ nome }) => nome)).toEqual(["Obra", "Disciplina", "Fase", "Tipo", "Folha", "Revisão"]);
    expect(opcoes).toMatchObject({
      OBRA: [{ valor: "RIA", nome: "Projeto RIA" }],
      DISCIPLINA: [{ valor: "ARQ", nome: "Arquitetura" }, { valor: "PAI", nome: "Paisagismo" }],
      FOLHA: null,
      REVISAO: null,
    });
    expect(opcoes.FASE).toEqual([
      { valor: "LG", nome: "Legal", disciplinas: ["ARQ"] },
      { valor: "EX", nome: "Executivo", disciplinas: ["ARQ", "PAI"] },
    ]);
  });

  it("segue o padrão atual, com códigos únicos e campos extras", async () => {
    const { padrao } = await consultarConfiguracoes(ria.coordenador.em(), ria.id);
    const { definicao } = padrao;
    const campos = [
      { tipo: "EMPRESA", codigo: "ABC" },
      ...definicao.campos.filter(({ tipo }) => tipo !== "TIPO"),
      { tipo: "EXTRA", nome: "Bloco", codigos: ["A", "B"] },
      { tipo: "DESCRICAO" },
    ];
    await definirPadrao(ria.coordenador.em(), { projetoId: ria.id, versaoBase: 1, definicao: { ...definicao, campos } });
    const preparo = await preparar(ana);
    expect(preparo.campos.map(({ chave }) => chave)).toEqual([
      "EMPRESA", "OBRA", "DISCIPLINA", "FASE", "FOLHA", "REVISAO", "EXTRA:bloco", "DESCRICAO",
    ]);
    const opcoesDe = (chave: string) => preparo.campos.find((campo) => campo.chave === chave)!.opcoes;
    expect(opcoesDe("EMPRESA")).toEqual([{ valor: "ABC", nome: null }]);
    expect(opcoesDe("EXTRA:bloco")).toEqual([{ valor: "A", nome: null }, { valor: "B", nome: null }]);
    expect(opcoesDe("DESCRICAO")).toBeNull();
  });

  it("a subpasta aberta vem com o caminho; a de outra equipe é igual à que não existe", async () => {
    const criar = async (codigo: string, nome: string, maeId: string | null = null) => {
      const lugar = { projetoId: ria.id, disciplinaId: ria.disciplinas[codigo], fase: "EXECUTIVO", maeId };
      return (await criarSubpasta(ria.coordenador.em(), { ...lugar, nome })).pastaId;
    };
    const plantas = await criar("ARQ", "Plantas");
    const terreo = await criar("ARQ", "Térreo", plantas);
    const deOutraEquipe = await criar("EST", "Formas");
    expect((await preparar(ana, terreo)).subpasta).toEqual({
      id: terreo,
      disciplina: { id: ria.disciplinas.ARQ, nome: "Arquitetura" },
      fase: expect.objectContaining({ valor: "EXECUTIVO" }),
      caminho: ["Plantas", "Térreo"],
    });
    const semSubpasta = await preparar(ana);
    expect(semSubpasta).not.toHaveProperty("subpasta");
    for (const pastaId of [deOutraEquipe, "00000000-0000-4000-8000-000000000000", "x", ""]) {
      expect(await preparar(ana, pastaId), pastaId).toEqual(semSubpasta);
    }
  });

  it("para quem não envia nada, o botão não aparece e a tela não existe", async () => {
    expect(await podeEnviar(ana)).toBe(true);
    const daEquipeNenhuma = [
      ria.coordenador,
      await cenario.membro(ria, "obra", "OBRA"),
      await cenario.membro(ria, "leitor", "LEITOR"),
    ];
    for (const pessoa of daEquipeNenhuma) {
      expect(await podeEnviar(pessoa), pessoa.email).toBe(false);
      expect(await codigoDoErro(preparar(pessoa)), pessoa.email).toBe("NAO_ENCONTRADO");
    }
    for (const pessoa of [await cenario.administrador(), await cenario.conta("estranho")]) {
      expect(await codigoDoErro(podeEnviar(pessoa)), pessoa.email).toBe("NAO_ENCONTRADO");
      expect(await codigoDoErro(preparar(pessoa)), pessoa.email).toBe("NAO_ENCONTRADO");
    }
  });
});

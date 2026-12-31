import { beforeEach, describe, expect, it } from "vitest";
import type { EstruturaInformada } from "@/core/domain/estrutura-pastas";
import type { Fase } from "@/core/domain/fase";
import type { DefinicaoDoPadrao, DefinicaoInformada } from "@/core/domain/padrao-nomenclatura";
import { listarPessoas } from "@/core/use-cases/abrir-projeto";
import { consultarConfiguracoes, consultarNomenclatura } from "@/core/use-cases/consultar-configuracoes";
import { definirEstruturaPastas } from "@/core/use-cases/definir-estrutura-pastas";
import { definirPadrao } from "@/core/use-cases/definir-padrao";
import { alterarDisciplina, excluirDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import { alterarEquipe, excluirEquipe } from "@/core/use-cases/gerenciar-equipes";
import { codigoDoErro, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { usarArmazenamento } from "../apoio/envio";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { fotografar, cenario } = usarBancoDeTeste();
const { enviar } = usarArmazenamento();

let ria: MontagemDeProjeto;
let ana: Pessoa;
let equipes: Record<"arquitetura" | "estrutura", string>;

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  equipes = {
    arquitetura: (await cenario.equipe(ria, "Arquitetura", ["ARQ", "PAI"])).id,
    estrutura: (await cenario.equipe(ria, "Estrutura", ["EST"])).id,
  };
  ana = await cenario.membro(ria, "ana", "PROJETISTA", equipes.arquitetura);
  await mudarPadrao(({ campos }) => ({ campos: [...campos, { tipo: "EXTRA", nome: "Bloco", codigos: ["A", "B"] }] }));
});

const contexto = () => ria.coordenador.em();
const nomenclatura = () => consultarNomenclatura(contexto(), ria.id);
/** De Arquitetura, no Executivo, com o tipo PL e o bloco A. */
const enviarDocumento = () => enviar(ana, { projetoId: ria.id, nome: "RIA-ARQ-EX-PL-F001-R00-A.pdf" });

async function mudarPadrao(mudar: (atual: DefinicaoDoPadrao) => Partial<DefinicaoInformada>) {
  const { padrao } = await nomenclatura();
  const definicao = { ...padrao.definicao, ...mudar(padrao.definicao) };
  return definirPadrao(contexto(), { projetoId: ria.id, versaoBase: padrao.versao, definicao });
}
const comBloco = ({ campos }: DefinicaoDoPadrao, mudanca: object) => ({
  campos: campos.map((campo) => (campo.tipo === "EXTRA" ? { ...campo, ...mudanca } : campo)),
});
const comFases = ({ fases }: DefinicaoDoPadrao, mudanca: Partial<Record<Fase, string>>) => ({
  fases: { ...fases, ...mudanca },
});

const ARQUITETURA = () => ({ codigo: "ARQ", nome: "Arquitetura", equipeId: equipes.arquitetura });
const mudarArquitetura = (mudanca: Partial<ReturnType<typeof ARQUITETURA>>) =>
  alterarDisciplina(contexto(), {
    projetoId: ria.id,
    disciplinaId: ria.disciplinas.ARQ,
    ...ARQUITETURA(),
    ...mudanca,
    origem: ARQUITETURA(),
  });
const excluir = (codigo: string) =>
  excluirDisciplina(contexto(), { projetoId: ria.id, disciplinaId: ria.disciplinas[codigo] });

async function mudarFases(codigo: string, fases: Fase[], outras: Partial<EstruturaInformada> = {}) {
  const { estrutura } = await consultarConfiguracoes(contexto(), ria.id);
  return definirEstruturaPastas(contexto(), {
    projetoId: ria.id,
    versaoBase: estrutura.versao,
    ordem: estrutura.ordem,
    fasesDaObra: estrutura.fasesDaObra,
    fasesPorDisciplina: Object.entries({ ...estrutura.fasesPorDisciplina, [ria.disciplinas[codigo]]: fases }).map(
      ([disciplinaId, marcadas]) => ({ disciplinaId, fases: marcadas }),
    ),
    ...outras,
  });
}

/** Trava, caso de uso, a mudança, o campo do erro e o motivo. */
const IMPEDIDAS: [string, () => Promise<unknown>, string | undefined, RegExp][] = [
  ["alterarDisciplina: o código", () => mudarArquitetura({ codigo: "AQT" }), "codigo", /Arquitetura já tem documentos/],
  ["excluirDisciplina: a exclusão", () => excluir("ARQ"), undefined, /Arquitetura já tem documentos .*excluída/],
  [
    "definirEstruturaPastas: a fase com documentos",
    () => mudarFases("ARQ", ["ANTEPROJETO"]),
    "fases.ARQ",
    /fase Executivo de Arquitetura já tem documentos/,
  ],
  [
    "definirPadrao: tirar o Tipo",
    () => mudarPadrao(({ campos }) => ({ campos: campos.filter(({ tipo }) => tipo !== "TIPO") })),
    "campos",
    /já tem documentos.*Tipo/,
  ],
  [
    "definirPadrao: tirar um campo extra",
    () => mudarPadrao(({ campos }) => ({ campos: campos.filter(({ tipo }) => tipo !== "EXTRA") })),
    "campos",
    /já tem documentos.*campo extra/,
  ],
  [
    "definirPadrao: incluir um campo extra",
    () => mudarPadrao(({ campos }) => ({ campos: [...campos, { tipo: "EXTRA", nome: "Torre", codigos: ["T1"] }] })),
    "campos",
    /já tem documentos.*campo extra/,
  ],
  [
    "definirPadrao: o formato da folha",
    () => mudarPadrao(() => ({ folha: { prefixo: "F", digitos: 4 } })),
    "folha.digitos",
    /formato da folha/,
  ],
  [
    "definirPadrao: tirar um tipo em uso",
    () => mudarPadrao(({ tipos }) => ({ tipos: tipos.filter(({ codigo }) => codigo !== "PL") })),
    "tipos",
    /tipo PL/,
  ],
  [
    "definirPadrao: tirar um código de campo extra em uso",
    () => mudarPadrao((atual) => comBloco(atual, { codigos: ["B"] })),
    "campos.6.codigos",
    /código A de Bloco/,
  ],
  [
    "definirPadrao: dar a uma fase o código que foi de outra",
    () => mudarPadrao((atual) => comFases(atual, { PRE_EXECUTIVO: "PX", LEGAL: "PE" })),
    "fases.LEGAL",
    /PE já foi da fase Pré-executivo/,
  ],
];

describe("travas com documentos, em cada caso de uso (C16, C17)", () => {
  it.each(IMPEDIDAS)("%s é CONFLITO com o motivo, e nada é gravado", async (_, mudar, campo, motivo) => {
    await enviarDocumento();
    const antes = await fotografar();
    await expect(mudar()).rejects.toMatchObject({
      codigo: "CONFLITO",
      campo: campo === "fases.ARQ" ? `fases.${ria.disciplinas.ARQ}` : campo,
      message: expect.stringMatching(motivo),
    });
    expect(await fotografar()).toEqual(antes);
  });

  it.each(IMPEDIDAS)("sem documentos, %s continua livre", async (qual, mudar) => {
    // A equipe com projetista não pode ficar sem disciplina: é da F01, e não vem ao caso.
    if (qual.startsWith("excluirDisciplina")) expect(await codigoDoErro(excluir("PAI"))).toBeNull();
    expect(await codigoDoErro(mudar())).toBe(qual.startsWith("excluirDisciplina") ? "CONFLITO" : null);
  });

  it("um código abandonado antes do primeiro documento também não passa para outra fase", async () => {
    await mudarPadrao((atual) => comFases(atual, { LEGAL: "LL" }));
    await enviarDocumento();
    await expect(mudarPadrao((atual) => comFases(atual, { PRE_EXECUTIVO: "LG" }))).rejects.toMatchObject({
      codigo: "CONFLITO",
      campo: "fases.PRE_EXECUTIVO",
      message: expect.stringContaining("LG já foi da fase Legal"),
    });
  });

  it.each<[string, () => Promise<unknown>]>([
    ["nome e equipe da disciplina", () => mudarArquitetura({ nome: "Arquitetura e urbanismo", equipeId: equipes.estrutura })],
    ["a disciplina sem documentos", () => excluir("PAI")],
    ["desmarcar a fase sem documentos e marcar outra", () => mudarFases("ARQ", ["LEGAL", "EXECUTIVO"])],
    ["a ordem das pastas", () => mudarFases("EST", ["EXECUTIVO"], { ordem: "FASE_DISCIPLINA" })],
    ["o separador", () => mudarPadrao(() => ({ separador: "_" }))],
    ["a ordem dos campos", () => mudarPadrao(({ campos }) => ({ campos: campos.toReversed() }))],
    ["um código novo para uma fase", () => mudarPadrao((atual) => comFases(atual, { EXECUTIVO: "PX" }))],
    ["um código a mais no campo extra", () => mudarPadrao((atual) => comBloco(atual, { codigos: ["A", "C"] }))],
    [
      "empresa, centro de custo, descrição e um tipo novo",
      () =>
        mudarPadrao(({ campos, tipos }) => ({
          campos: [{ tipo: "EMPRESA", codigo: "ABC" }, { tipo: "CENTRO_DE_CUSTO", codigo: "12" }, ...campos, { tipo: "DESCRICAO" }],
          tipos: [...tipos.filter(({ codigo }) => codigo !== "CT"), { codigo: "QD", nome: "Quadro" }],
        })),
    ],
  ])("com documentos, %s continua livre", async (_, mudar) => {
    await enviarDocumento();
    expect(await codigoDoErro(mudar())).toBeNull();
  });
});

describe("o que cada aba mostra antes de salvar (C64)", () => {
  const travas = async () => {
    const { disciplinas, travasDoPadrao, travaDasFases } = await nomenclatura();
    const { travaDoCodigo, allowedActions } = disciplinas.find(({ disciplina }) => disciplina.codigo === "ARQ")!;
    return { travaDoCodigo, excluir: allowedActions.excluir, travasDoPadrao, travaDasFases };
  };

  it("sem documentos, nenhuma trava", async () => {
    const { travaDoCodigo, travasDoPadrao, travaDasFases } = await travas();
    expect([travaDoCodigo, travaDasFases]).toEqual([null, null]);
    expect(travasDoPadrao).toEqual({ campos: null, folha: null, tipos: [], extras: [], fases: [] });
  });

  it("com documentos, só o que eles prendem, com os mesmos motivos da recusa", async () => {
    await enviarDocumento();
    const { travaDoCodigo, excluir: exclusao, travasDoPadrao, travaDasFases } = await travas();
    await expect(mudarArquitetura({ codigo: "AQT" })).rejects.toMatchObject({ message: travaDoCodigo });
    await expect(excluir("ARQ")).rejects.toMatchObject({ message: exclusao.motivoDoBloqueio });
    expect(travaDasFases).toEqual({
      motivo: expect.stringContaining("documentos"),
      fasesPorDisciplina: { [ria.disciplinas.ARQ]: ["EXECUTIVO"] },
    });
    expect(travasDoPadrao).toMatchObject({
      campos: expect.stringContaining("documentos"),
      folha: expect.stringContaining("documentos"),
      tipos: [{ codigo: "PL" }],
      extras: [{ codigo: "A" }],
    });
    const { disciplinas } = await nomenclatura();
    expect(disciplinas.filter(({ travaDoCodigo: trava }) => trava !== null)).toHaveLength(1);
  });

  it("só para quem coordena: para os demais, a aba não existe", async () => {
    await enviarDocumento();
    for (const pessoa of [await cenario.administrador(), ana, await cenario.membro(ria, "obra", "OBRA")]) {
      expect(await codigoDoErro(consultarConfiguracoes(pessoa.em(), ria.id))).toBe("NAO_ENCONTRADO");
      expect(await codigoDoErro(consultarNomenclatura(pessoa.em(), ria.id))).toBe("NAO_ENCONTRADO");
    }
  });
});

describe("a aba Equipes não diz ao administrador geral se há documentos", () => {
  it("o que ele lê e as respostas ao salvar são iguais antes e depois do primeiro envio", async () => {
    const admin = (await cenario.administrador()).em();
    const daArquitetura = [ria.disciplinas.ARQ, ria.disciplinas.PAI];
    const salvar = (disciplinas: string[], origem = daArquitetura) =>
      alterarEquipe(admin, {
        projetoId: ria.id,
        equipeId: equipes.arquitetura,
        nome: "Arquitetura",
        disciplinas,
        origem: { nome: "Arquitetura", disciplinas: origem },
      });
    const resposta = (acao: Promise<unknown>) =>
      acao.then(
        () => "salva",
        ({ codigo, campo, message }: { codigo: string; campo?: string; message: string }) => ({ codigo, campo, message }),
      );
    async function percorrer() {
      const lido = await listarPessoas(admin, ria.id);
      const respostas = [
        await resposta(salvar([])),
        await resposta(excluirEquipe(admin, { projetoId: ria.id, equipeId: equipes.arquitetura })),
        // Tira a que terá o documento e a devolve.
        await resposta(salvar([ria.disciplinas.PAI])),
        await resposta(salvar(daArquitetura, [ria.disciplinas.PAI])),
      ];
      return JSON.stringify({ lido, respostas });
    }

    const antes = await percorrer();
    await enviarDocumento();
    expect(await percorrer()).toBe(antes);
    expect(antes).toContain("salva");
  });
});

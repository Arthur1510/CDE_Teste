import { drizzle } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { definirPadrao, testarNome } from "@/app/(sessao)/p/[projetoId]/configuracoes/actions";
import { criarContaDoConvite } from "@/app/(conta)/actions";
import { chaveDaPrancha, PADRAO_INICIAL, type DefinicaoInformada } from "@/core/domain/padrao-nomenclatura";
import { consultarConfiguracoes } from "@/core/use-cases/consultar-configuracoes";
import { definirPadrao as definirPadraoDireto } from "@/core/use-cases/definir-padrao";
import { encerrarContainer } from "@/infra/container";
import { abrirBancoLocal } from "@/infra/db/conexao-local";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { criarCenario, type Cenario, type MontagemDeProjeto } from "../apoio/cenario";
import { terminarOQueFicouParaDepois, usarNavegador } from "./apoio/next-de-teste";
import { provedorLocal } from "./apoio/provedores-de-auth";

vi.mock("next/headers", async () => (await import("./apoio/next-de-teste")).nextHeaders);
vi.mock("next/server", async () => (await import("./apoio/next-de-teste")).nextServer);

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let banco: Awaited<ReturnType<typeof abrirBancoLocal>>;
let cenario: Cenario;
let projeto: MontagemDeProjeto;
let quantos = 0;

beforeAll(async () => {
  provedor = await provedorLocal();
  for (const [nome, valor] of Object.entries({ APP_RUNTIME: "local", APP_LOCAL_DIR: provedor.pasta, VERCEL: "", VERCEL_ENV: "" })) {
    vi.stubEnv(nome, valor);
  }
  banco = await abrirBancoLocal(provedor.pasta);
  cenario = criarCenario(criarUnitOfWork(drizzle(banco)));
});
beforeEach(async () => {
  projeto = await cenario.projeto(`RIA${(quantos += 1)}`);
  const { token } = await cenario.convidar(projeto, provedor.emailNovo(), "COORDENADOR");
  usarNavegador();
  expect((await criarContaDoConvite({ token: token!, nome: "Carla", senha: "senha de quem entrou" })).ok).toBe(true);
});
afterEach(terminarOQueFicouParaDepois);
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

const extra = (nome: string, id?: string) => ({ tipo: "EXTRA", ...(id && { id }), nome, codigos: ["A", "B"] });
const comExtras = (...extras: ReturnType<typeof extra>[]): DefinicaoInformada => ({
  ...PADRAO_INICIAL,
  campos: [...extras, ...PADRAO_INICIAL.campos],
});
const definicaoSalva = async () =>
  (await consultarConfiguracoes(projeto.coordenador.em(), projeto.id)).padrao.definicao;
const extrasSalvos = async () =>
  (await definicaoSalva()).campos.flatMap((campo) => (campo.tipo === "EXTRA" ? [[campo.id, campo.nome]] : []));
const salvar = async (versaoBase: number, definicao: DefinicaoInformada) => {
  const resultado = await definirPadrao({ projetoId: projeto.id, versaoBase, definicao });
  if (!resultado.ok) throw new Error(resultado.erro.mensagem);
  return resultado.dados;
};
/** Pela action, como a tela: um `id` que ela descartasse não chegaria ao domínio. */
const chaveDe = async (codigos: string, definicao?: DefinicaoInformada) => {
  const resultado = await testarNome({ projetoId: projeto.id, nome: `${codigos}-RIA${quantos}-ARQ-EX-PL-F001-R00`, definicao });
  if (!resultado.ok || !resultado.dados.documento) throw new Error(JSON.stringify(resultado));
  return chaveDaPrancha(resultado.dados.documento);
};

describe("padrão gravado antes dos identificadores (C43)", () => {
  beforeEach(() =>
    // Direto no banco: a aplicação já não produz campos sem `id`.
    banco.query("INSERT INTO cde.padrao_nomenclatura (projeto_id, versao, definicao) VALUES ($1, 2, $2)", [
      projeto.id,
      JSON.stringify(comExtras(extra("Bloco"), extra("Zona"))),
    ]),
  );

  it("continua legível, e salvar sem mudança não cria versão", async () => {
    expect(await extrasSalvos()).toEqual([["bloco", "Bloco"], ["zona", "Zona"]]);
    expect(await salvar(2, await definicaoSalva())).toEqual({ versao: 2, definicao: await definicaoSalva() });
  });

  it("renomear e reordenar os campos mantém a chave das pranchas, antes e depois de salvar", async () => {
    const chave = await chaveDe("A-B");
    const renomeado = comExtras(extra("Setor", "zona"), extra("Torre", "bloco"));
    expect(await chaveDe("B-A", renomeado)).toBe(chave);

    const salvo = await salvar(2, renomeado);
    expect(salvo).toEqual({ versao: 3, definicao: await definicaoSalva() });
    expect(await extrasSalvos()).toEqual([["zona", "Setor"], ["bloco", "Torre"]]);
    expect(await chaveDe("B-A")).toBe(chave);

    const { rows } = await banco.query("SELECT versao, definicao FROM cde.padrao_nomenclatura WHERE projeto_id = $1 ORDER BY 1", [projeto.id]);
    expect(rows).toEqual([
      { versao: 1, definicao: PADRAO_INICIAL },
      { versao: 2, definicao: comExtras(extra("Bloco"), extra("Zona")) },
      { versao: 3, definicao: salvo.definicao },
    ]);
  });

  it("um campo novo com o nome antigo não toma as pranchas do renomeado", async () => {
    const chave = await chaveDe("A-B");
    await salvar(2, comExtras(extra("Bloco"), extra("Zona", "zona"), extra("Torre", "bloco")));
    expect(await extrasSalvos()).toEqual([["bloco-2", "Bloco"], ["zona", "Zona"], ["bloco", "Torre"]]);
    expect(await chaveDe("B-B-A")).not.toBe(chave);
  });
});

describe("empresa e centro de custo (C53)", () => {
  const comOsDois = (empresa: string, centro: string): DefinicaoInformada => ({
    ...PADRAO_INICIAL,
    campos: [{ tipo: "EMPRESA", codigo: empresa }, { tipo: "CENTRO_DE_CUSTO", codigo: centro }, ...PADRAO_INICIAL.campos],
  });

  it("os códigos são gravados com o padrão, e corrigir um deles cria outra versão", async () => {
    expect(await salvar(1, comOsDois("ABC", "010234"))).toEqual({ versao: 2, definicao: comOsDois("ABC", "010234") });
    expect(await definicaoSalva()).toEqual(comOsDois("ABC", "010234"));
    expect((await salvar(2, comOsDois("ABC", "010234"))).versao).toBe(2);
    const chave = await chaveDe("ABC-010234");
    expect((await salvar(2, comOsDois("ABC", "555"))).versao).toBe(3);
    expect(await chaveDe("ABC-555")).toBe(chave);
  });

  it("código fora do formato é recusado no campo dele, sem criar versão", async () => {
    const resultado = await definirPadrao({ projetoId: projeto.id, versaoBase: 1, definicao: comOsDois("ABC", "12A") });
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: "INVALIDO", campo: "campos.1.codigo" } });
    expect(await definicaoSalva()).toEqual(PADRAO_INICIAL);
  });
});

describe("tipo opcional (C55)", () => {
  it("sai do padrão com a lista guardada, e volta com ela", async () => {
    const tipos = [{ codigo: "PLT", nome: "Planta" }];
    await salvar(1, { ...PADRAO_INICIAL, tipos });
    const semTipo = PADRAO_INICIAL.campos.filter(({ tipo }) => tipo !== "TIPO");
    expect(await salvar(2, { ...PADRAO_INICIAL, campos: semTipo, tipos: [] })).toMatchObject({ versao: 3, definicao: { campos: semTipo, tipos } });
    expect((await salvar(3, { ...PADRAO_INICIAL, campos: semTipo, tipos: [] })).versao).toBe(3);
    const resultado = await testarNome({ projetoId: projeto.id, nome: `RIA${quantos}-ARQ-EX-F001-R00.pdf` });
    expect(resultado).toMatchObject({ ok: true, dados: { documento: { codigo: `RIA${quantos}-ARQ-EX-F001`, tipo: null } } });
    expect(await salvar(3, { ...PADRAO_INICIAL, tipos: (await definicaoSalva()).tipos })).toMatchObject({ versao: 4, definicao: { tipos } });
  });
});

describe("campo removido e recriado em outra versão (C42)", () => {
  it("com o nome que tinha ao sair, religa as pranchas; com o nome antigo, é outro campo", async () => {
    await salvar(1, comExtras(extra("Bloco")));
    const chave = await chaveDe("A");
    await salvar(2, comExtras(extra("Torre", "bloco")));
    await salvar(3, PADRAO_INICIAL);
    await salvar(4, comExtras(extra("Bloco")));
    expect(await extrasSalvos()).toEqual([["bloco-2", "Bloco"]]);
    expect(await chaveDe("A")).not.toBe(chave);

    await salvar(5, comExtras(extra("Torre")));
    expect(await extrasSalvos()).toEqual([["bloco", "Torre"]]);
    expect(await chaveDe("A")).toBe(chave);

    await salvar(6, comExtras(extra("Torre", "bloco"), extra("Bloco")));
    await salvar(7, comExtras(extra("Bloco"), extra("Torre")));
    expect(await extrasSalvos()).toEqual([["bloco-2", "Bloco"], ["bloco", "Torre"]]);
  });

  it("vale também para o que foi gravado sem identificadores", async () => {
    // Direto no banco: a aplicação já não produz campos sem `id`.
    await banco.query("INSERT INTO cde.padrao_nomenclatura (projeto_id, versao, definicao) VALUES ($1, 2, $2)", [
      projeto.id,
      JSON.stringify(comExtras(extra("Bloco"))),
    ]);
    const chave = await chaveDe("A");
    await salvar(2, comExtras(extra("Torre", "bloco")));
    await salvar(3, PADRAO_INICIAL);
    await salvar(4, comExtras(extra("Torre")));
    expect(await extrasSalvos()).toEqual([["bloco", "Torre"]]);
    expect(await chaveDe("A")).toBe(chave);
  });

  it("o histórico de outro projeto não conta", async () => {
    const outro = await cenario.projeto(`IPE${quantos}`);
    await definirPadraoDireto(outro.coordenador.em(), { projetoId: outro.id, versaoBase: 1, definicao: comExtras(extra("Bloco")) });
    await definirPadraoDireto(outro.coordenador.em(), {
      projetoId: outro.id,
      versaoBase: 2,
      definicao: comExtras(extra("Torre", "bloco")),
    });
    for (const versao of [1, 2, 3]) await salvar(versao, { ...PADRAO_INICIAL, separador: versao % 2 ? "_" : "-" });
    await salvar(4, comExtras(extra("Torre")));
    expect(await extrasSalvos()).toEqual([["torre", "Torre"]]);
  });
});

describe("identificador enviado pelo navegador (C43)", () => {
  it("desconhecido ou repetido, é ignorado", async () => {
    await salvar(1, comExtras(extra("Bloco", "inventado")));
    expect(await extrasSalvos()).toEqual([["bloco", "Bloco"]]);
    await salvar(2, comExtras(extra("Torre", "bloco"), extra("Zona", "bloco"), extra("Setor", "\u0000")));
    expect(await extrasSalvos()).toEqual([["bloco", "Torre"], ["zona", "Zona"], ["setor", "Setor"]]);
  });
});

describe("a descrição, do salvamento à leitura (C41)", () => {
  it("nomes com descrições diferentes, ou sem ela, são o mesmo documento e a mesma revisão", async () => {
    await salvar(1, { ...PADRAO_INICIAL, campos: [...PADRAO_INICIAL.campos, { tipo: "DESCRICAO" }] });
    const ler = async (final: string) => {
      const resultado = await testarNome({ projetoId: projeto.id, nome: `RIA${quantos}-ARQ-EX-PL-F001-R01${final}.pdf` });
      return resultado.ok && resultado.dados.documento;
    };
    const documento = await ler("");
    expect(documento).toMatchObject({ codigo: `RIA${quantos}-ARQ-EX-PL-F001`, revisao: "R01", descricao: null });
    expect(await ler("-Planta baixa-térreo")).toEqual({ ...documento, descricao: "Planta baixa-térreo" });
    expect(await ler("-Planta do 1º pavimento")).toEqual({ ...documento, descricao: "Planta do 1º pavimento" });
  });
});

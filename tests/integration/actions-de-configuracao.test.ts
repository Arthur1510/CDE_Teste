import { drizzle } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as configuracoes from "@/app/(sessao)/p/[projetoId]/configuracoes/actions";
import { criarContaDoConvite, entrar } from "@/app/(conta)/actions";
import { PADRAO_INICIAL } from "@/core/domain/padrao-nomenclatura";
import { encerrarContainer } from "@/infra/container";
import { abrirBancoLocal } from "@/infra/db/conexao-local";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { criarCenario, type Cenario, type MontagemDeProjeto } from "../apoio/cenario";
import { terminarOQueFicouParaDepois, usarNavegador } from "./apoio/next-de-teste";
import { provedorLocal } from "./apoio/provedores-de-auth";
import type { Action } from "./apoio/todas-as-actions";

vi.mock("next/headers", async () => (await import("./apoio/next-de-teste")).nextHeaders);
vi.mock("next/server", async () => (await import("./apoio/next-de-teste")).nextServer);

const SENHA = "senha de quem entrou";
let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let banco: Awaited<ReturnType<typeof abrirBancoLocal>>;
let projeto: MontagemDeProjeto;
let equipeId: string;
let cenario: Cenario;

async function entrarComoAdministrador() {
  const email = provedor.emailNovo();
  await provedor.auth().criarConta({ nome: "Alice", email, senha: SENHA });
  usarNavegador();
  expect((await entrar({ email, senha: SENHA })).ok).toBe(true);
  // Depois de entrar: é a entrada que cria a conta no CDE.
  await banco.query("UPDATE cde.usuario SET admin_geral = true WHERE email = $1", [email]);
}

async function entrarComoCoordenador() {
  const { token } = await cenario.convidar(projeto, provedor.emailNovo(), "COORDENADOR");
  usarNavegador();
  expect((await criarContaDoConvite({ token: token!, nome: "Carla", senha: SENHA })).ok).toBe(true);
}

beforeAll(async () => {
  provedor = await provedorLocal();
  for (const [nome, valor] of Object.entries({ APP_RUNTIME: "local", APP_LOCAL_DIR: provedor.pasta, VERCEL: "", VERCEL_ENV: "" })) {
    vi.stubEnv(nome, valor);
  }
  banco = await abrirBancoLocal(provedor.pasta);
  cenario = criarCenario(criarUnitOfWork(drizzle(banco)));
  projeto = await cenario.projeto("RIA");
  ({ id: equipeId } = await cenario.equipe(projeto, "Estrutura", ["EST", "FUN"]));
});
afterEach(terminarOQueFicouParaDepois);
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

async function fotografar() {
  const tabelas = ["disciplina", "disciplina_fase", "estrutura_pastas", "padrao_nomenclatura", "evento", "equipe"];
  return Promise.all(
    tabelas.map(async (nome) => (await banco.query(`SELECT t::text AS linha FROM cde.${nome} t ORDER BY 1`)).rows),
  );
}

const entradas = (): [Action, Record<string, unknown>][] => {
  const { id: projetoId, disciplinas } = projeto;
  const disciplina = { projetoId, disciplinaId: disciplinas.FUN };
  const casos = [
    [configuracoes.testarNome, { projetoId, nome: "RIA-ARQ-EX-PL-F001-R00", definicao: PADRAO_INICIAL }],
    [configuracoes.definirPadrao, { projetoId, versaoBase: 1, definicao: { ...PADRAO_INICIAL, campos: [...PADRAO_INICIAL.campos, { tipo: "EXTRA", nome: "Bloco", codigos: ["A"] }] } }],
    [
      configuracoes.definirEstruturaPastas,
      {
        projetoId,
        versaoBase: 1,
        ordem: "FASE_DISCIPLINA",
        fasesDaObra: ["EXECUTIVO"],
        fasesPorDisciplina: Object.values(disciplinas).map((disciplinaId) => ({ disciplinaId, fases: ["EXECUTIVO"] })),
      },
    ],
    [
      configuracoes.alterarDisciplina,
      { ...disciplina, codigo: "FND", nome: "Fundações", equipeId, origem: { codigo: "FUN", nome: "Fundações", equipeId } },
    ],
    [configuracoes.excluirDisciplina, disciplina],
    [configuracoes.cadastrarDisciplinas, { projetoId, disciplinas: [{ codigo: "GAS", nome: "Gás", equipeId }] }],
  ] as const;
  return casos.map(([action, entrada]) => [action as Action, entrada]);
};

/** Uma cópia da entrada para cada texto dela, com `sufixo` no fim desse texto. */
function comSufixo(entrada: unknown, sufixo: string): unknown[] {
  if (typeof entrada === "string") return [entrada + sufixo];
  if (typeof entrada !== "object" || entrada === null) return [];
  return Object.entries(entrada).flatMap(([chave, valor]) =>
    comSufixo(valor, sufixo).map((alterado) =>
      Array.isArray(entrada) ? entrada.with(Number(chave), alterado) : { ...entrada, [chave]: alterado },
    ),
  );
}

describe("actions de disciplinas, padrão e pastas", () => {
  it("são as seis novas do arquivo de Configurações (C27)", () => {
    const DA_F00 = [
      "alterarEquipe", "alterarMembro", "alterarProjeto", "cancelarConvite", "convidarMembro",
      "criarEquipe", "excluirEquipe", "removerMembro", "renovarConvite",
    ];
    const novas = Object.entries(configuracoes).filter(([nome]) => !DA_F00.includes(nome));
    expect(new Set(novas.map(([, action]) => action))).toEqual(new Set(entradas().map(([action]) => action)));
  });

  it("o administrador geral que não é membro recebe NEGADO em todas, e nada é gravado (C28)", async () => {
    await entrarComoAdministrador();
    const antes = await fotografar();
    for (const [action, entrada] of entradas()) {
      expect(await action(entrada)).toMatchObject({ ok: false, erro: { codigo: "NEGADO" } });
    }
    expect(await fotografar()).toEqual(antes);
  });

  it("para quem coordena, caracteres que o banco não aceita não causam erro imprevisto", async () => {
    await entrarComoCoordenador();
    expect(await configuracoes.testarNome({ projetoId: projeto.id, nome: "x" })).toMatchObject({ ok: true });
    for (const [action, entrada] of entradas()) {
      for (const sufixo of ["\u0000", "\ud800"]) {
        const antes = await fotografar();
        for (const alterada of comSufixo(entrada, sufixo)) {
          const resultado = await action(alterada);
          expect(resultado, JSON.stringify(alterada)).toHaveProperty("ok");
          if (action !== configuracoes.testarNome) expect(resultado.ok, JSON.stringify(alterada)).toBe(false);
        }
        expect(await fotografar()).toEqual(antes);
      }
    }
  });

  it("dados malformados são INVALIDO", async () => {
    await entrarComoCoordenador();
    for (const [action, entrada] of entradas()) {
      for (const chave of Object.keys(entrada)) {
        const resultado = await action({ ...entrada, [chave]: 7.5 });
        const codigo = chave === "versaoBase" ? "CONFLITO" : "INVALIDO";
        expect(resultado, chave).toMatchObject({ ok: false, erro: { codigo } });
      }
    }
  });

  it("dados malformados por dentro também são recusados, sem erro imprevisto e sem gravar", async () => {
    await entrarComoCoordenador();
    const { id: projetoId, disciplinas } = projeto;
    const [padrao, estrutura] = [{ projetoId, versaoBase: 1 }, { projetoId, versaoBase: 1, ordem: "FASE_DISCIPLINA" }];
    const grade = Object.values(disciplinas).map((disciplinaId) => ({ disciplinaId, fases: ["EXECUTIVO"] }));
    const { campos, tipos, fases, folha } = PADRAO_INICIAL;
    const definicoes: unknown[] = [
      null,
      [],
      {},
      { ...PADRAO_INICIAL, campos: [null] },
      { ...PADRAO_INICIAL, campos: [...campos, { tipo: "EXTRA", nome: "Bloco", codigos: "A" }] },
      { ...PADRAO_INICIAL, campos: [...campos, { tipo: "EXTRA", nome: "Bloco", codigos: [1] }] },
      { ...PADRAO_INICIAL, campos: [...campos, { tipo: "EXTRA" }] },
      { ...PADRAO_INICIAL, campos: [...campos, { tipo: "__proto__", nome: "x", codigos: ["A"] }] },
      { ...PADRAO_INICIAL, separador: ["-"] },
      { ...PADRAO_INICIAL, fases: { ...fases, OBRA: "OB" } },
      { ...PADRAO_INICIAL, fases: { EXECUTIVO: "EX" } },
      { ...PADRAO_INICIAL, tipos: [...tipos, { codigo: "ZZ" }] },
      { ...PADRAO_INICIAL, folha: { ...folha, digitos: "3" } },
      { ...PADRAO_INICIAL, folha: { ...folha, digitos: Number.POSITIVE_INFINITY } },
    ];
    const lote = (...linhas: unknown[]) => ({ projetoId, disciplinas: linhas });
    const casos: [unknown, unknown][] = [
      ...definicoes.flatMap((definicao): [unknown, unknown][] => [
        [configuracoes.definirPadrao, { ...padrao, definicao }],
        [configuracoes.testarNome, { projetoId, nome: "RIA-ARQ-EX-PL-F001-R00", definicao }],
      ]),
      [configuracoes.definirPadrao, { ...padrao, versaoBase: "1", definicao: PADRAO_INICIAL }],
      [configuracoes.definirPadrao, { ...padrao, versaoBase: Number.NaN, definicao: PADRAO_INICIAL }],
      [configuracoes.definirEstruturaPastas, { ...estrutura, fasesDaObra: [], fasesPorDisciplina: grade }],
      [configuracoes.definirEstruturaPastas, { ...estrutura, fasesDaObra: ["executivo"], fasesPorDisciplina: grade }],
      [configuracoes.definirEstruturaPastas, { ...estrutura, fasesDaObra: ["EXECUTIVO"], fasesPorDisciplina: grade.slice(1) }],
      [configuracoes.definirEstruturaPastas, { ...estrutura, fasesDaObra: ["EXECUTIVO"], fasesPorDisciplina: { 0: grade[0] } }],
      [configuracoes.cadastrarDisciplinas, lote()],
      [configuracoes.cadastrarDisciplinas, lote(null)],
      [configuracoes.cadastrarDisciplinas, lote({ codigo: "GAS" })],
      [configuracoes.cadastrarDisciplinas, lote({ codigo: "gas", nome: "Gás" })],
      [configuracoes.cadastrarDisciplinas, lote({ codigo: "GÁS", nome: "Gás" })],
      [configuracoes.cadastrarDisciplinas, lote({ codigo: "GAS", nome: "Gás", equipeId: { id: equipeId } })],
      [configuracoes.cadastrarDisciplinas, lote(...Array.from({ length: 31 }, (_, i) => ({ codigo: `X${i}`, nome: "X" })))],
    ];
    const daDisciplina = { projetoId, disciplinaId: disciplinas.FUN, codigo: "FND", nome: "Fundações", equipeId };
    const daEquipe = { projetoId, equipeId, nome: "Cálculo", disciplinas: [disciplinas.EST, disciplinas.FUN] };
    casos.push(
      [configuracoes.alterarDisciplina, daDisciplina],
      [configuracoes.alterarDisciplina, { ...daDisciplina, origem: { codigo: "FUN", nome: "Fundações" } }],
      [configuracoes.alterarEquipe, daEquipe],
      [configuracoes.alterarEquipe, { ...daEquipe, origem: { nome: "Estrutura" } }],
    );
    const antes = await fotografar();
    for (const [action, entrada] of casos) {
      expect(await (action as Action)(entrada), JSON.stringify(entrada)).toMatchObject({ ok: false, erro: { codigo: "INVALIDO" } });
    }
    expect(await fotografar()).toEqual(antes);
  });
});

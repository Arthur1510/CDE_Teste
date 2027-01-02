import { randomUUID } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeEach, describe, expect, it } from "vitest";
import { DISCIPLINAS_PADRAO } from "@/core/domain/disciplina";
import { estruturaInicial } from "@/core/domain/estrutura-pastas";
import { FORMATOS_INICIAIS } from "@/core/domain/formato";
import { padraoInicial } from "@/core/domain/padrao-nomenclatura";
import { MIGRACOES } from "@/infra/db/banco";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { consultar } = usarBancoDeTeste();
const INSTANTE = "2027-01-10T12:00:00Z";

/** O nome da regra violada, ou a mensagem do trigger. */
const violada = (acao: Promise<unknown>): Promise<string> =>
  acao.then(
    () => "nenhuma",
    (erro: { constraint?: string; message: string }) => erro.constraint ?? erro.message,
  );

const novoProjeto = async (codigo: string) => {
  const id = randomUUID();
  await consultar("INSERT INTO cde.projeto (id, codigo, nome, criado_em, formatos_aceitos) VALUES ($1, $2, $2, $3, '{PDF}')", [id, codigo, INSTANTE]);
  return id;
};
const novaDisciplina = async (projetoId: string, codigo: string) => {
  const id = randomUUID();
  await consultar("INSERT INTO cde.disciplina (id, projeto_id, codigo, nome) VALUES ($1, $2, $3, $3)", [id, projetoId, codigo]);
  return id;
};
const novoPadrao = (projetoId: string, versao: number) =>
  consultar("INSERT INTO cde.padrao_nomenclatura (projeto_id, versao, definicao) VALUES ($1, $2, '{}')", [projetoId, versao]);

let ria: string;
let ipe: string;
beforeEach(async () => {
  ria = await novoProjeto("RIA");
  ipe = await novoProjeto("IPE");
});

describe("versões do padrão imutáveis (C12)", () => {
  beforeEach(() => novoPadrao(ria, 1));

  it.each([
    ["UPDATE", "UPDATE cde.padrao_nomenclatura SET versao = 2"],
    ["UPDATE sem linhas", "UPDATE cde.padrao_nomenclatura SET versao = 2 WHERE false"],
    ["DELETE", "DELETE FROM cde.padrao_nomenclatura"],
    ["TRUNCATE", "TRUNCATE cde.padrao_nomenclatura CASCADE"],
  ])("recusa %s", async (_, comando) => {
    await expect(consultar(comando)).rejects.toThrow(/padrão de nomes são imutáveis/);
    expect(await consultar("SELECT versao, definicao FROM cde.padrao_nomenclatura")).toEqual([{ versao: 1, definicao: {} }]);
  });

  it("aceita a versão seguinte, e não a mesma de novo", async () => {
    expect(await violada(novoPadrao(ria, 2))).toBe("nenhuma");
    expect(await violada(novoPadrao(ria, 2))).toBe("padrao_nomenclatura_pk");
    expect(await violada(novoPadrao(ria, 0))).toBe("padrao_versao_positiva");
  });
});

describe("fases e disciplinas coerentes (C13)", () => {
  const ligar = (projetoId: string, disciplinaId: string, fase: string) =>
    violada(
      consultar("INSERT INTO cde.disciplina_fase (projeto_id, disciplina_id, fase) VALUES ($1, $2, $3)", [projetoId, disciplinaId, fase]),
    );
  const estruturar = (fases: (string | null)[] | null, ordem = "DISCIPLINA_FASE") =>
    violada(
      consultar(
        `INSERT INTO cde.estrutura_pastas (projeto_id, versao, ordem, fases_da_obra) VALUES ($1, 1, $2, $3)
         ON CONFLICT (projeto_id) DO UPDATE SET fases_da_obra = excluded.fases_da_obra`,
        [ria, ordem, fases],
      ),
    );

  it("a fase é uma das cinco, e a disciplina, do mesmo projeto", async () => {
    const doIpe = await novaDisciplina(ipe, "ARQ");
    expect(await ligar(ria, doIpe, "EXECUTIVO")).toBe("disciplina_fase_do_projeto");
    expect(await ligar(ipe, doIpe, "OBRA")).toBe("disciplina_fase_valida");
    expect(await ligar(ipe, doIpe, "EXECUTIVO")).toBe("nenhuma");
    expect(await ligar(ipe, doIpe, "EXECUTIVO")).toBe("disciplina_fase_pk");
  });

  it("as fases saem junto com a disciplina", async () => {
    const [arq, est] = [await novaDisciplina(ria, "ARQ"), await novaDisciplina(ria, "EST")];
    await ligar(ria, arq, "LEGAL");
    await ligar(ria, est, "LEGAL");
    await consultar("DELETE FROM cde.disciplina WHERE id = $1", [arq]);
    expect(await consultar("SELECT disciplina_id FROM cde.disciplina_fase")).toEqual([{ disciplina_id: est }]);
  });

  it("a lista de fases da obra não é vazia e só tem fases válidas", async () => {
    expect(await estruturar([])).toBe("estrutura_fases_da_obra_nao_vazia");
    expect(await estruturar(["EXECUTIVO", "OBRA"])).toBe("estrutura_fases_da_obra_validas");
    expect(await estruturar([null])).toBe("estrutura_fases_da_obra_validas");
    expect(await estruturar(null)).toMatch(/null value/);
    expect(await estruturar(["EXECUTIVO"], "ESTADO")).toBe("estrutura_ordem_valida");
    expect(await estruturar(["PRE_EXECUTIVO", "EXECUTIVO"])).toBe("nenhuma");
  });

  it("o código da disciplina segue o formato do domínio", async () => {
    for (const codigo of ["A", "gas", "GÁS", "ABCDEFG", "G-S"]) {
      expect(await violada(novaDisciplina(ria, codigo)), codigo).toBe("disciplina_codigo_formato");
    }
  });
});

describe("tabelas novas fechadas à API de dados (C14)", () => {
  it("têm RLS ligada, sem políticas", async () => {
    const tabelas = await consultar(`
      SELECT c.relname AS nome, c.relrowsecurity AS rls,
        (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS politicas
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'cde' AND c.relname IN ('disciplina_fase', 'estrutura_pastas', 'padrao_nomenclatura') ORDER BY 1`);
    expect(tabelas).toEqual(
      ["disciplina_fase", "estrutura_pastas", "padrao_nomenclatura"].map((nome) => ({ nome, rls: true, politicas: 0 })),
    );
  });
});

/** Só as migrações da F00, como em um banco criado antes desta feature. */
async function migracoesDaF00(): Promise<string> {
  const pasta = await mkdtemp(join(tmpdir(), "cde-migracoes-"));
  await cp(MIGRACOES.migrationsFolder, pasta, { recursive: true });
  const caminho = join(pasta, "meta/_journal.json");
  const diario = JSON.parse(await readFile(caminho, "utf8")) as { entries: { tag: string }[] };
  const entries = diario.entries.filter(({ tag }) => tag.includes("_f00_"));
  expect(entries).toHaveLength(2);
  await writeFile(caminho, JSON.stringify({ ...diario, entries }));
  return pasta;
}

describe("migração de um banco da F00 com projetos (C15)", () => {
  const TABELAS_DA_F00 = ["usuario", "projeto", "equipe", "disciplina", "membro", "convite", "evento"];

  it("preenche padrão, estrutura e fases iguais aos iniciais do domínio, sem alterar o que havia", async () => {
    const pasta = await migracoesDaF00();
    const pglite = new PGlite();
    try {
      const banco = drizzle(pglite);
      await migrate(banco, { migrationsFolder: pasta });
      const [usuario, projetoUm, projetoDois, equipe, encerrada] = Array.from({ length: 5 }, () => randomUUID());
      await pglite.exec(`
        INSERT INTO cde.usuario (id, identidade_externa, email, nome) VALUES ('${usuario}', 'ana', 'ana@exemplo.com', 'Ana');
        INSERT INTO cde.projeto VALUES ('${projetoUm}', 'RIA', 'Ipê', '${INSTANTE}'), ('${projetoDois}', 'SOL', 'Sol', '${INSTANTE}');
        INSERT INTO cde.equipe VALUES
          ('${equipe}', '${projetoUm}', 'Estrutura', NULL), ('${encerrada}', '${projetoUm}', 'Antiga', '${INSTANTE}');
        INSERT INTO cde.membro VALUES
          ('${randomUUID()}', '${projetoUm}', '${usuario}', 'PROJETISTA', '${equipe}', '${INSTANTE}', NULL);
        INSERT INTO cde.convite VALUES
          ('${randomUUID()}', '${projetoUm}', 'bia@exemplo.com', 'LEITOR', NULL, '${"a".repeat(64)}', 'PENDENTE', '${INSTANTE}', '${INSTANTE}');
        INSERT INTO cde.evento (tipo, projeto_id, ator_usuario_id, alvo_tipo, alvo_id, ocorrido_em)
          VALUES ('PROJETO_CRIADO', '${projetoUm}', '${usuario}', 'PROJETO', '${projetoUm}', '${INSTANTE}');
      `);
      for (const projetoId of [projetoUm, projetoDois]) {
        for (const { codigo, nome } of DISCIPLINAS_PADRAO) {
          const equipeId = projetoId === projetoUm && codigo === "EST" ? equipe : null;
          await pglite.query("INSERT INTO cde.disciplina VALUES ($1, $2, $3, $4, $5)", [randomUUID(), projetoId, codigo, nome, equipeId]);
        }
      }
      const fotografar = () =>
        Promise.all(
          TABELAS_DA_F00.map(async (nome) => (await pglite.query(`SELECT t::text FROM cde.${nome} t ORDER BY 1`)).rows),
        );
      const antes = await fotografar();
      expect(antes.map((linhas) => linhas.length)).toEqual([1, 2, 2, 14, 1, 1, 1]);

      await migrate(banco, MIGRACOES);

      // O projeto ganha a coluna da F02 e a conta, a da F05, e só elas.
      const ganha: Record<string, string> = { projeto: `,"{${FORMATOS_INICIAIS.join()}}")`, usuario: ",t)" };
      const esperado = antes.map((linhas, indice) =>
        linhas.map((linha) => ({
          t: (linha as { t: string }).t.replace(/\)$/, ganha[TABELAS_DA_F00[indice]] ?? ")"),
        })),
      );
      expect(await fotografar()).toEqual(esperado);
      await criarUnitOfWork(banco).run(async ({ projetos }) => {
        for (const projetoId of [projetoUm, projetoDois]) {
          const disciplinas = await projetos.disciplinas(projetoId);
          expect(disciplinas).toHaveLength(7);
          expect(await projetos.padrao(projetoId)).toEqual(padraoInicial(projetoId));
          expect(await projetos.estrutura(projetoId)).toEqual(estruturaInicial(projetoId, disciplinas));
        }
      });
    } finally {
      await pglite.close();
      await rm(pasta, { recursive: true, force: true });
    }
  });

  async function comDisciplinas(codigos: readonly string[], conferir: (pglite: PGlite, projetoId: string) => Promise<void>) {
    const pasta = await migracoesDaF00();
    const pglite = new PGlite();
    try {
      await migrate(drizzle(pglite), { migrationsFolder: pasta });
      const projetoId = randomUUID();
      await pglite.query("INSERT INTO cde.projeto VALUES ($1, 'RIA', 'Ria', $2)", [projetoId, INSTANTE]);
      for (const codigo of codigos) {
        await pglite.query("INSERT INTO cde.disciplina VALUES ($1, $2, $3, $3, NULL)", [randomUUID(), projetoId, codigo]);
      }
      await conferir(pglite, projetoId);
    } finally {
      await pglite.close();
      await rm(pasta, { recursive: true, force: true });
    }
  }

  it("disciplinas além das 7, ou nenhuma, também recebem o que é delas", async () => {
    for (const codigos of [["ARQ", "GAS", "SPDA2"], []]) {
      await comDisciplinas(codigos, async (pglite, projetoId) => {
        const banco = drizzle(pglite);
        await migrate(banco, MIGRACOES);
        await criarUnitOfWork(banco).run(async ({ projetos }) => {
          const disciplinas = await projetos.disciplinas(projetoId);
          expect(disciplinas.map(({ codigo }) => codigo)).toEqual(codigos);
          expect(await projetos.padrao(projetoId)).toEqual(padraoInicial(projetoId));
          expect(await projetos.estrutura(projetoId)).toEqual(estruturaInicial(projetoId, disciplinas));
        });
      });
    }
  });

  it("com um código fora do formato, falha inteira, sem deixar o banco pela metade", async () => {
    await comDisciplinas(["ARQ", "gás"], async (pglite) => {
      const regra = await migrate(drizzle(pglite), MIGRACOES).then(
        () => "nenhuma",
        (erro: { constraint?: string; cause?: { constraint?: string } }) => erro.constraint ?? erro.cause?.constraint,
      );
      expect(regra).toBe("disciplina_codigo_formato");
      const { rows } = await pglite.query("SELECT tablename FROM pg_tables WHERE schemaname = 'cde' ORDER BY 1");
      expect(rows.map((linha) => (linha as { tablename: string }).tablename)).toEqual([...TABELAS_DA_F00].sort());
      expect((await pglite.query("SELECT codigo FROM cde.disciplina ORDER BY codigo")).rows).toHaveLength(2);
    });
  });
});

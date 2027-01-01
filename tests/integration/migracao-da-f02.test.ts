import { randomUUID } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { disciplinasPadrao } from "@/core/domain/disciplina";
import { estruturaInicial } from "@/core/domain/estrutura-pastas";
import { FORMATOS_INICIAIS } from "@/core/domain/formato";
import { PADRAO_INICIAL } from "@/core/domain/padrao-nomenclatura";
import { MIGRACOES } from "@/infra/db/banco";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";

const INSTANTE = "2027-01-10T12:00:00Z";
const COLUNAS_DO_PROJETO_NA_F01 = ["id", "codigo", "nome", "criado_em"];

/** Só as migrações da F00 e da F01, como em um banco criado antes desta feature. */
async function migracoesAteAF01(): Promise<string> {
  const pasta = await mkdtemp(join(tmpdir(), "cde-migracoes-"));
  await cp(MIGRACOES.migrationsFolder, pasta, { recursive: true });
  const caminho = join(pasta, "meta/_journal.json");
  const diario = JSON.parse(await readFile(caminho, "utf8")) as { entries: { tag: string }[] };
  const entries = diario.entries.filter(({ tag }) => /_f0[01]_/.test(tag));
  expect(entries).toHaveLength(4);
  await writeFile(caminho, JSON.stringify({ ...diario, entries }));
  return pasta;
}

let pasta: string;
let pglite: PGlite;

beforeEach(async () => {
  pasta = await migracoesAteAF01();
  pglite = new PGlite();
  await migrate(drizzle(pglite), { migrationsFolder: pasta });
});
afterEach(async () => {
  await pglite.close();
  await rm(pasta, { recursive: true, force: true });
});

const linhas = async (sql: string) => (await pglite.query<Record<string, unknown>>(sql)).rows;

/** Cada linha com os nomes das colunas, para que uma coluna nova ou trocada também apareça. */
async function fotografar(tabelas: readonly string[]) {
  const foto: Record<string, unknown[]> = {};
  for (const tabela of tabelas) {
    foto[tabela] = (await linhas(`SELECT to_jsonb(t) AS linha FROM cde.${tabela} t ORDER BY t::text`)).map(({ linha }) => linha);
  }
  return foto;
}

/** Três projetos em situações diferentes: recém-criado, configurado e sem nenhuma disciplina. */
async function semear() {
  const [ana, bia, novo, configurado, vazio, equipe, encerrada] = Array.from({ length: 7 }, () => randomUUID());
  await pglite.exec(`
    INSERT INTO cde.usuario VALUES
      ('${ana}', 'ana', 'ana@exemplo.com', 'Ana', '${INSTANTE}', true), ('${bia}', 'bia', 'bia@exemplo.com', 'Bia', NULL, false);
    INSERT INTO cde.projeto VALUES
      ('${novo}', 'NOVO', 'Novo', '${INSTANTE}'), ('${configurado}', 'CONF', 'Ipê', '${INSTANTE}'), ('${vazio}', 'VAZIO', 'Vazio', '${INSTANTE}');
    INSERT INTO cde.equipe VALUES
      ('${equipe}', '${configurado}', 'Estrutura', NULL), ('${encerrada}', '${configurado}', 'Antiga', '${INSTANTE}');
    INSERT INTO cde.membro VALUES
      ('${randomUUID()}', '${configurado}', '${ana}', 'COORDENADOR', NULL, '${INSTANTE}', NULL),
      ('${randomUUID()}', '${configurado}', '${bia}', 'PROJETISTA', '${equipe}', '${INSTANTE}', NULL),
      ('${randomUUID()}', '${novo}', '${bia}', 'OBRA', NULL, '${INSTANTE}', '${INSTANTE}');
    INSERT INTO cde.convite VALUES
      ('${randomUUID()}', '${novo}', 'caio@exemplo.com', 'LEITOR', NULL, '${"a".repeat(64)}', 'PENDENTE', '${INSTANTE}', '${INSTANTE}');
    INSERT INTO cde.evento (tipo, projeto_id, ator_usuario_id, alvo_tipo, alvo_id, antes, depois, ocorrido_em) VALUES
      ('PROJETO_CRIADO', '${configurado}', '${ana}', 'PROJETO', '${configurado}', NULL, '{"codigo": "CONF"}', '${INSTANTE}'),
      ('PADRAO_DEFINIDO', '${configurado}', '${ana}', 'PADRAO_NOMENCLATURA', '${configurado}', '{"versao": 1}', '{"versao": 2}', '${INSTANTE}');
  `);
  for (const projetoId of [novo, configurado]) {
    const disciplinas = disciplinasPadrao(projetoId);
    for (const { id, codigo, nome } of disciplinas) {
      const daEquipe = projetoId === configurado && codigo === "EST" ? equipe : null;
      await pglite.query("INSERT INTO cde.disciplina VALUES ($1, $2, $3, $4, $5)", [id, projetoId, codigo, nome, daEquipe]);
      for (const fase of estruturaInicial(projetoId, disciplinas).fasesPorDisciplina[id]) {
        await pglite.query("INSERT INTO cde.disciplina_fase VALUES ($1, $2, $3)", [projetoId, id, fase]);
      }
    }
  }
  for (const [projetoId, versao] of [[novo, 1], [vazio, 1], [configurado, 1], [configurado, 2]] as const) {
    const definicao = JSON.stringify({ ...PADRAO_INICIAL, separador: versao === 1 ? "-" : "_" });
    await pglite.query("INSERT INTO cde.padrao_nomenclatura VALUES ($1, $2, $3)", [projetoId, versao, definicao]);
  }
  await pglite.exec(`
    INSERT INTO cde.estrutura_pastas VALUES
      ('${novo}', 1, 'DISCIPLINA_FASE', '{EXECUTIVO}'), ('${vazio}', 1, 'DISCIPLINA_FASE', '{EXECUTIVO}'),
      ('${configurado}', 3, 'FASE_DISCIPLINA', '{PRE_EXECUTIVO,EXECUTIVO}');
  `);
  return [novo, configurado, vazio];
}

describe("migração de um banco da F01 com projetos (C25)", () => {
  it("dá os formatos iniciais a cada projeto e não altera mais nada", async () => {
    const projetos = await semear();
    const tabelas = (await linhas("SELECT tablename FROM pg_tables WHERE schemaname = 'cde' ORDER BY 1")).map(
      ({ tablename }) => String(tablename),
    );
    const antes = await fotografar(tabelas);
    expect(tabelas).toHaveLength(10);
    for (const tabela of tabelas) expect(antes[tabela], tabela).not.toEqual([]);
    expect(antes.projeto.every((linha) => Object.keys(linha as object).length === COLUNAS_DO_PROJETO_NA_F01.length)).toBe(true);

    await migrate(drizzle(pglite), MIGRACOES);

    const { projeto: depois, usuario: contas, ...resto } = await fotografar(tabelas);
    const { projeto: projetosAntes, usuario: contasAntes, ...restoAntes } = antes;
    expect(resto).toEqual(restoAntes);
    // Da F05, que roda na mesma migração.
    expect(contas).toEqual(contasAntes.map((linha) => ({ ...(linha as object), resumo_por_email: true })));
    expect(depois).toHaveLength(3);
    expect(depois).toEqual(
      projetosAntes.map((linha) => ({ ...(linha as object), formatos_aceitos: [...FORMATOS_INICIAIS] })),
    );

    await criarUnitOfWork(drizzle(pglite)).run(async (repositorios) => {
      for (const id of projetos) {
        expect((await repositorios.projetos.porId(id))?.formatosAceitos).toEqual(FORMATOS_INICIAIS);
      }
    });
  });

  it("Word e Excel entram onde a lista é a inicial, e a escolhida pela coordenação fica como está", async () => {
    const [novo, configurado] = await semear();
    const diario = JSON.parse(await readFile(join(MIGRACOES.migrationsFolder, "meta/_journal.json"), "utf8")) as {
      entries: { idx: number }[];
    };
    const antes = { ...diario, entries: diario.entries.filter(({ idx }) => idx < 7) };
    await writeFile(join(pasta, "meta/_journal.json"), JSON.stringify(antes));
    await migrate(drizzle(pglite), { migrationsFolder: pasta });
    await pglite.query("UPDATE cde.projeto SET formatos_aceitos = '{PDF,DWG}' WHERE id = $1", [configurado]);

    await migrate(drizzle(pglite), MIGRACOES);
    const de = async (id: string) => (await linhas(`SELECT formatos_aceitos FROM cde.projeto WHERE id = '${id}'`))[0].formatos_aceitos;
    expect(await de(novo)).toEqual(FORMATOS_INICIAIS);
    expect(await de(configurado)).toEqual(["PDF", "DWG"]);
  });

  it("cria as tabelas novas vazias e não deixa um valor padrão para projetos novos", async () => {
    await semear();
    await migrate(drizzle(pglite), MIGRACOES);

    for (const tabela of ["documento", "revisao", "arquivo", "envio", "pasta", "liberacao_pasta"]) {
      expect(await linhas(`SELECT * FROM cde.${tabela}`), tabela).toEqual([]);
    }
    expect(
      await linhas(`SELECT column_default, is_nullable FROM information_schema.columns
        WHERE table_schema = 'cde' AND table_name = 'projeto' AND column_name = 'formatos_aceitos'`),
    ).toEqual([{ column_default: null, is_nullable: "NO" }]);
  });

  it("também se aplica a um banco sem projetos, e repetir não muda nada", async () => {
    await migrate(drizzle(pglite), MIGRACOES);
    await migrate(drizzle(pglite), MIGRACOES);
    expect(await linhas("SELECT count(*)::int AS total FROM drizzle.__drizzle_migrations")).toEqual([{ total: 12 }]);
  });
});

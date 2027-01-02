import { randomUUID } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, beforeEach, expect, it } from "vitest";
import { MIGRACOES } from "@/infra/db/banco";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { criarCenario, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { montarEmBancoAntigo } from "./apoio/banco-antigo";

const CRIADA_EM = "2026-11-05T12:00:00+00:00";
const COMPARTILHADA_EM = "2026-11-20T09:30:00+00:00";

let pasta: string;
let pglite: PGlite;
let ria: MontagemDeProjeto;
let ana: Pessoa;

/** Só até a 0008: o banco do site publicado antes desta feature. */
beforeEach(async () => {
  pasta = await mkdtemp(join(tmpdir(), "cde-migracoes-"));
  await cp(MIGRACOES.migrationsFolder, pasta, { recursive: true });
  const caminho = join(pasta, "meta/_journal.json");
  const diario = JSON.parse(await readFile(caminho, "utf8")) as { entries: { idx: number }[] };
  const entries = diario.entries.filter(({ idx }) => idx < 9);
  expect(entries).toHaveLength(9);
  await writeFile(caminho, JSON.stringify({ ...diario, entries }));
  pglite = new PGlite();
  await migrate(drizzle(pglite), { migrationsFolder: pasta });

  // Nada do que o cenário usa mudou de forma nesta feature.
  await montarEmBancoAntigo(pglite, async () => {
    const cenario = criarCenario(criarUnitOfWork(drizzle(pglite)));
    ria = await cenario.projeto("RIA");
    const { id } = await cenario.equipe(ria, "Arquitetura", ["ARQ"]);
    ana = await cenario.membro(ria, "ana", "PROJETISTA", id);
  });
});
afterEach(async () => {
  await pglite.close();
  await rm(pasta, { recursive: true, force: true });
});

const linhas = async (sql: string, parametros: unknown[] = []) =>
  (await pglite.query<Record<string, unknown>>(sql, parametros)).rows;

/** Os comandos do site publicado, que nomeia as colunas que conhece. */
const gravarDocumento = async (chave: string) => {
  const id = randomUUID();
  await linhas(
    `INSERT INTO cde.documento (id, projeto_id, disciplina_id, fase, chave_prancha, pasta_id, criado_em)
     VALUES ($1, $2, $3, 'EXECUTIVO', $4, NULL, $5)`,
    [id, ria.id, ria.disciplinas.ARQ, chave, CRIADA_EM],
  );
  return id;
};
const salvarRevisao = (documentoId: string, id: string, numero: number, estado: string, versao = 1) =>
  linhas(
    `INSERT INTO cde.revisao (id, projeto_id, documento_id, numero, estado, versao_atual, versao_do_padrao, codigo, descricao, titulo,
       criada_em, compartilhada_em)
     VALUES ($1, $2, $3, $4, $5, $6, 1, 'RIA-ARQ-EX-PL-F001', NULL, 'Planta F001', $7, $8)
     ON CONFLICT (id) DO UPDATE SET estado = $5, versao_atual = $6, versao_do_padrao = 1, codigo = 'RIA-ARQ-EX-PL-F001',
       descricao = NULL, titulo = 'Planta F001', compartilhada_em = $8`,
    [id, ria.id, documentoId, numero, estado, versao, CRIADA_EM, estado === "WIP" ? null : COMPARTILHADA_EM],
  );
const acrescentarArquivo = (revisaoId: string, versao: number, formato: string) =>
  linhas(
    `INSERT INTO cde.arquivo (id, projeto_id, revisao_id, versao_interna, formato, tamanho, sha256, nome_original, chave_storage,
       autor_id, criado_em, o_que_mudou)
     VALUES ($1, $2, $3, $4, $5, 10, $6, 'planta', $7, $8, $9, 'Escada nova')`,
    [randomUUID(), ria.id, revisaoId, versao, formato, "a".repeat(64), `projetos/${randomUUID()}`, ana.usuario.id, CRIADA_EM],
  );
const fotografar = async (tabela: string) =>
  (await linhas(`SELECT to_jsonb(t) AS linha FROM cde.${tabela} t ORDER BY t.id`)).map(({ linha }) => linha as Record<string, unknown>);

it("mantém documentos, revisões e arquivos, e data só as publicadas, com o dia do compartilhamento (F03, C11)", async () => {
  const documentoId = await gravarDocumento("ARQ-PL-F001");
  for (const [numero, estado] of ["ARQUIVADO", "PUBLICADO", "COMPARTILHADO", "WIP"].entries()) {
    const id = randomUUID();
    await salvarRevisao(documentoId, id, numero, estado);
    await acrescentarArquivo(id, 1, "PDF");
  }
  const tabelas = ["documento", "arquivo", "revisao", "evento", "membro", "projeto"];
  const antes: Record<string, Record<string, unknown>[]> = {};
  for (const tabela of tabelas) antes[tabela] = await fotografar(tabela);
  expect([antes.documento.length, antes.revisao.length, antes.arquivo.length]).toEqual([1, 4, 4]);

  await migrate(drizzle(pglite), MIGRACOES);

  for (const tabela of tabelas.filter((nome) => nome !== "revisao")) expect(await fotografar(tabela), tabela).toEqual(antes[tabela]);
  expect(await fotografar("revisao")).toEqual(
    antes.revisao.map((linha) => ({
      ...linha,
      publicada_em: linha.estado === "PUBLICADO" ? COMPARTILHADA_EM : null,
      publicada_por: null,
      ressalvas: null,
    })),
  );
  expect(await fotografar("submissao")).toEqual([]);

  // O que a migração datou segue legível, e a publicada antiga ainda pode dar lugar a outra.
  await criarUnitOfWork(drizzle(pglite)).run(async ({ documentos }) => {
    const lidas = await documentos.semEscopo.revisoes(documentoId);
    const publicada = lidas.find(({ revisao }) => revisao.estado === "PUBLICADO")!.revisao;
    expect(publicada).toMatchObject({ publicadaEm: new Date(COMPARTILHADA_EM), publicadaPor: null, ressalvas: null });
    const documento = await documentos.criarOuBloquear({
      id: randomUUID(),
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      fase: "EXECUTIVO",
      chavePrancha: "ARQ-PL-F001",
      pastaId: null,
      criadoEm: new Date(CRIADA_EM),
    });
    await documentos.salvarRevisao(documento, { ...publicada, estado: "ARQUIVADO" });
  });
  expect(await linhas("SELECT publicada_em FROM cde.revisao WHERE numero = 1 AND estado = 'ARQUIVADO'")).toEqual([
    { publicada_em: new Date(COMPARTILHADA_EM) },
  ]);
});

it("o site publicado, que não conhece as colunas, continua enviando, trocando de revisão e retomando (F03, C12)", async () => {
  const anterior = await gravarDocumento("ARQ-PL-F001");
  const r00 = randomUUID();
  await salvarRevisao(anterior, r00, 0, "WIP");
  await acrescentarArquivo(r00, 1, "PDF");
  await migrate(drizzle(pglite), MIGRACOES);

  const estados = async (documentoId: string) =>
    linhas(
      `SELECT numero, estado, versao_atual AS versao, publicada_em, publicada_por, ressalvas
       FROM cde.revisao WHERE documento_id = $1 ORDER BY numero`,
      [documentoId],
    );
  const semPublicacao = { publicada_em: null, publicada_por: null, ressalvas: null };
  for (const [documentoId, primeira] of [
    [anterior, r00],
    [await gravarDocumento("ARQ-PL-F002"), randomUUID()],
  ]) {
    if (primeira !== r00) {
      await salvarRevisao(documentoId, primeira, 0, "WIP");
      await acrescentarArquivo(primeira, 1, "PDF");
    }
    await salvarRevisao(documentoId, primeira, 0, "WIP", 2);
    await acrescentarArquivo(primeira, 2, "PDF");
    // A R01 arquiva a R00, que depois é retomada.
    const r01 = randomUUID();
    await salvarRevisao(documentoId, primeira, 0, "ARQUIVADO", 2);
    await salvarRevisao(documentoId, r01, 1, "WIP");
    await acrescentarArquivo(r01, 1, "DWG");
    await salvarRevisao(documentoId, r01, 1, "ARQUIVADO");
    await salvarRevisao(documentoId, primeira, 0, "WIP", 2);
    expect(await estados(documentoId)).toEqual([
      { numero: 0, estado: "WIP", versao: 2, ...semPublicacao },
      { numero: 1, estado: "ARQUIVADO", versao: 1, ...semPublicacao },
    ]);
  }
  expect(await linhas("SELECT count(*)::int AS total FROM cde.arquivo")).toEqual([{ total: 6 }]);
});

import { randomUUID } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, beforeEach, expect, it } from "vitest";
import { arquivosDaVersao, numerosAceitos } from "@/core/domain/documento";
import { chaveDaPrancha } from "@/core/domain/padrao-nomenclatura";
import { conferirLote } from "@/core/use-cases/conferir-lote";
import { MIGRACOES } from "@/infra/db/banco";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { criarCenario, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { usarArmazenamento } from "../apoio/envio";
import { montarEmBancoAntigo } from "./apoio/banco-antigo";

const CRIADA_EM = "2026-11-05T12:00:00+00:00";
const { contextoDe, enviar } = usarArmazenamento();

let pasta: string;
let pglite: PGlite;
let ria: MontagemDeProjeto;
let ana: Pessoa;

/** Só até a 0007: o banco do site publicado antes desta feature. */
beforeEach(async () => {
  pasta = await mkdtemp(join(tmpdir(), "cde-migracoes-"));
  await cp(MIGRACOES.migrationsFolder, pasta, { recursive: true });
  const caminho = join(pasta, "meta/_journal.json");
  const diario = JSON.parse(await readFile(caminho, "utf8")) as { entries: { idx: number }[] };
  const entries = diario.entries.filter(({ idx }) => idx < 8);
  expect(entries).toHaveLength(8);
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

/** Com os comandos do site publicado, que nomeia as colunas e não conhece as novas. */
const gravarRevisao = async (documentoId: string, numero: number, estado: string, versao = 1) => {
  const id = randomUUID();
  await linhas(
    `INSERT INTO cde.revisao (id, projeto_id, documento_id, numero, estado, versao_atual, versao_do_padrao, codigo, descricao, titulo, criada_em)
     VALUES ($1, $2, $3, $4, $5, $6, 1, 'RIA-ARQ-EX-PL-F001', NULL, 'Planta F001', $7)`,
    [id, ria.id, documentoId, numero, estado, versao, CRIADA_EM],
  );
  return id;
};
const gravarArquivo = (revisaoId: string, versao: number, formato: string) =>
  linhas(
    `INSERT INTO cde.arquivo (id, projeto_id, revisao_id, versao_interna, formato, tamanho, sha256, nome_original, chave_storage, autor_id, criado_em)
     VALUES ($1, $2, $3, $4, $5, 10, $6, 'planta', $7, $8, $9)`,
    [randomUUID(), ria.id, revisaoId, versao, formato, "a".repeat(64), `projetos/${randomUUID()}`, ana.usuario.id, CRIADA_EM],
  );
const gravarDocumento = async (folha: string) => {
  const id = randomUUID();
  await linhas(
    `INSERT INTO cde.documento (id, projeto_id, disciplina_id, fase, chave_prancha, criado_em)
     VALUES ($1, $2, $3, 'EXECUTIVO', $4, $5)`,
    [id, ria.id, ria.disciplinas.ARQ, chaveDaPrancha({ disciplina: "ARQ", tipo: "PL", folha, extras: [] }), CRIADA_EM],
  );
  return id;
};
const fotografar = async (tabela: string) =>
  (await linhas(`SELECT to_jsonb(t) AS linha FROM cde.${tabela} t ORDER BY t.id`)).map(({ linha }) => linha as object);

it("mantém documentos, versões e arquivos, e data o que já circulou (C09)", async () => {
  const noWip = await gravarDocumento("F001");
  const r00 = await gravarRevisao(noWip, 0, "WIP", 2);
  await gravarArquivo(r00, 1, "PDF");
  await gravarArquivo(r00, 1, "DWG");
  await gravarArquivo(r00, 2, "PDF");
  const circulou = await gravarDocumento("F002");
  for (const [numero, estado] of ["ARQUIVADO", "PUBLICADO", "COMPARTILHADO", "WIP"].entries()) {
    await gravarArquivo(await gravarRevisao(circulou, numero, estado), 1, "PDF");
  }
  await linhas(
    `INSERT INTO cde.envio (id, projeto_id, autor_id, disciplina_id, fase, chave_prancha, codigo, numero, titulo, versao_do_padrao,
       formato, tamanho, sha256, md5, nome_original, situacao, valido_ate, criado_em)
     VALUES ($1, $2, $3, $4, 'EXECUTIVO', 'ARQ-PL-F003', 'RIA-ARQ-EX-PL-F003', 0, 'Planta F003', 1, 'PDF', 10, $5, $6, 'planta',
       'AGUARDANDO', $7, $7)`,
    [randomUUID(), ria.id, ana.usuario.id, ria.disciplinas.ARQ, "a".repeat(64), "b".repeat(32), CRIADA_EM],
  );
  const tabelas = ["documento", "revisao", "arquivo", "envio", "membro", "projeto"] as const;
  const antes = Object.fromEntries(await Promise.all(tabelas.map(async (tabela) => [tabela, await fotografar(tabela)] as const)));

  await migrate(drizzle(pglite), MIGRACOES);

  for (const tabela of ["documento", "membro", "projeto"]) expect(await fotografar(tabela), tabela).toEqual(antes[tabela]);
  for (const tabela of ["arquivo", "envio"]) {
    expect(await fotografar(tabela), tabela).toEqual(antes[tabela].map((linha) => ({ ...linha, o_que_mudou: null })));
  }
  expect(await fotografar("revisao")).toEqual(
    antes.revisao.map((linha) => ({
      ...linha,
      compartilhada_em: (linha as { estado: string }).estado === "WIP" ? null : CRIADA_EM,
      // Da F03, que roda na mesma migração.
      publicada_em: (linha as { estado: string }).estado === "PUBLICADO" ? CRIADA_EM : null,
      publicada_por: null,
      ressalvas: null,
    })),
  );
  expect(antes.revisao).toHaveLength(5);
});

it("um documento em “R00 v2” aceita a R00, como v3, e a R01, que arquiva a R00 (C09)", async () => {
  const documentoId = await gravarDocumento("F001");
  const r00 = await gravarRevisao(documentoId, 0, "WIP", 2);
  await gravarArquivo(r00, 1, "PDF");
  await gravarArquivo(r00, 2, "PDF");
  await migrate(drizzle(pglite), MIGRACOES);

  const nome = (final: string) => `RIA-ARQ-EX-PL-F001-${final}`;
  const conferir = () => conferirLote(contextoDe(ana), { projetoId: ria.id, arquivos: [{ nome: nome("R00.pdf"), tamanho: 10 }] });
  const [{ problemas, opcoesDeRevisao }] = await conferir();
  expect([problemas, opcoesDeRevisao?.map(({ rxx }) => rxx)]).toEqual([[], ["R00", "R01"]]);

  expect(await enviar(ana, { projetoId: ria.id, nome: nome("R00.pdf") })).toMatchObject({ documentoId, numero: 0, versaoInterna: 3 });
  expect(await enviar(ana, { projetoId: ria.id, nome: nome("R01.pdf") })).toMatchObject({ documentoId, numero: 1, versaoInterna: 1 });
  await criarUnitOfWork(drizzle(pglite)).run(async ({ documentos }) => {
    const lidas = await documentos.semEscopo.revisoes(documentoId);
    expect(lidas.map(({ revisao: { numero, estado, versaoAtual } }) => [numero, estado, versaoAtual])).toEqual([
      [1, "WIP", 1],
      [0, "ARQUIVADO", 3],
    ]);
    expect(arquivosDaVersao(lidas[1].arquivos, 2)).toHaveLength(1);
    expect(numerosAceitos(lidas.map(({ revisao }) => revisao))).toEqual([1, 2]);
  });
});

it("o site publicado, que não conhece as colunas, continua gravando em WIP depois da migração", async () => {
  await migrate(drizzle(pglite), MIGRACOES);
  const documentoId = await gravarDocumento("F001");
  const r00 = await gravarRevisao(documentoId, 0, "WIP");
  await gravarArquivo(r00, 1, "PDF");
  // O UPSERT com que ele abre a v2.
  await linhas(
    `INSERT INTO cde.revisao (id, projeto_id, documento_id, numero, estado, versao_atual, versao_do_padrao, codigo, descricao, titulo, criada_em)
     VALUES ($1, $2, $3, 0, 'WIP', 2, 1, 'RIA-ARQ-EX-PL-F001', NULL, 'Outro título', $4)
     ON CONFLICT (id) DO UPDATE SET estado = excluded.estado, versao_atual = excluded.versao_atual, titulo = excluded.titulo`,
    [r00, ria.id, documentoId, CRIADA_EM],
  );
  await gravarArquivo(r00, 2, "PDF");
  expect(await linhas("SELECT versao_atual, titulo, compartilhada_em FROM cde.revisao")).toEqual([
    { versao_atual: 2, titulo: "Outro título", compartilhada_em: null },
  ]);
  expect(await linhas("SELECT o_que_mudou FROM cde.arquivo")).toEqual([{ o_que_mudou: null }, { o_que_mudou: null }]);
});

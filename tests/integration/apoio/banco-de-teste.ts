import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { MIGRACOES } from "@/infra/db/banco";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { criarCenario } from "../../apoio/cenario";

type Linha = Record<string, unknown>;

/** Um banco em memória por arquivo, com as migrações reais, e vazio no início de cada teste. */
export function usarBancoDeTeste() {
  const pglite = new PGlite();
  const unitOfWork = criarUnitOfWork(drizzle(pglite));

  const consultar = async <T extends Linha = Linha>(sql: string, parametros: unknown[] = []): Promise<T[]> =>
    (await pglite.query<T>(sql, parametros)).rows;

  const tabelas = async () =>
    (await consultar<{ nome: string }>("SELECT format('%I.%I', schemaname, tablename) AS nome FROM pg_tables WHERE schemaname = 'cde'")).map(
      ({ nome }) => nome,
    );

  /** O conteúdo de todas as tabelas, para provar que uma ação recusada não gravou nada. */
  const fotografar = async (): Promise<Record<string, string[]>> => {
    const foto: Record<string, string[]> = {};
    for (const tabela of await tabelas()) {
      foto[tabela] = (await consultar<{ linha: string }>(`SELECT t::text AS linha FROM ${tabela} t`))
        .map(({ linha }) => linha)
        .sort();
    }
    return foto;
  };

  beforeAll(() => migrate(drizzle(pglite), MIGRACOES));
  beforeEach(async () => {
    // Sem isto, o trigger da auditoria recusaria a limpeza.
    await pglite.exec(`
      SET session_replication_role = replica;
      TRUNCATE ${(await tabelas()).join(", ")};
      SET session_replication_role = origin;
    `);
  });
  afterAll(() => pglite.close());

  return { consultar, fotografar, unitOfWork, cenario: criarCenario(unitOfWork) };
}

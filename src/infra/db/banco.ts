import { resolve } from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

/** O que PGlite e `postgres.js` têm em comum: o banco inteiro ou uma transação dele. */
export type Banco = PgDatabase<PgQueryResultHKT>;

/** Relativa à raiz do projeto: o Next.js empacota este módulo, e o endereço dele deixa de servir. */
export const MIGRACOES = { migrationsFolder: resolve("src/infra/db/migrations") };

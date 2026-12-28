import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { liberarPastaLocal, travarPastaLocal } from "../local/trava-da-pasta";
import { MIGRACOES } from "./banco";

const CHAVE = Symbol.for("cde.bancos-locais");

/**
 * Dois PGlite abertos na mesma pasta corrompem os dados. A recarga do `next dev` reavalia este módulo,
 * mas mantém `globalThis`; por isso o banco aberto fica nele, e não em uma variável do módulo.
 */
const processo = globalThis as typeof globalThis & { [CHAVE]?: Map<string, Promise<PGlite>> };
const bancosAbertos = (processo[CHAVE] ??= new Map());

const pastaDoBanco = (pastaLocal: string) => resolve(join(pastaLocal, "banco"));

async function abrirEMigrar(pastaLocal: string, pasta: string): Promise<PGlite> {
  await travarPastaLocal(pastaLocal);
  await mkdir(pasta, { recursive: true });
  const banco = await PGlite.create(pasta);
  try {
    await migrate(drizzle(banco), MIGRACOES);
    return banco;
  } catch (erro) {
    // Aberto e fora do registro, ele permitiria uma segunda abertura da mesma pasta.
    await banco.close();
    throw erro;
  }
}

/** Já com as migrações aplicadas: só um processo abre a pasta por vez, então não há outra hora de migrar. */
export function abrirBancoLocal(pastaLocal: string): Promise<PGlite> {
  const pasta = pastaDoBanco(pastaLocal);
  const aberto = bancosAbertos.get(pasta);
  if (aberto) return aberto;

  const abertura = abrirEMigrar(pastaLocal, pasta);
  bancosAbertos.set(pasta, abertura);
  abertura.catch(() => bancosAbertos.delete(pasta));
  return abertura;
}

export async function fecharBancoLocal(pastaLocal: string): Promise<void> {
  const pasta = pastaDoBanco(pastaLocal);
  await (await bancosAbertos.get(pasta))?.close();
  bancosAbertos.delete(pasta);
  // Também sem banco aberto: o arquivo de contas usa a mesma trava.
  liberarPastaLocal(pastaLocal);
}

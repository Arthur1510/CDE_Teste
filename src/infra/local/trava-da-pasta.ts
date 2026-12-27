import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const CHAVE = Symbol.for("cde.travas-locais");
const SQLITE_BUSY = 5;

/** Sobrevive à recarga do `next dev`, que reavalia este módulo no mesmo processo. */
const processo = globalThis as typeof globalThis & { [CHAVE]?: Map<string, DatabaseSync> };
const travas = (processo[CHAVE] ??= new Map());

export class PastaLocalEmUso extends Error {
  constructor(pasta: string) {
    super(
      `A pasta ${pasta} está em uso por outro processo do CDE. ` +
        "Pare o servidor (`npm run dev` ou `npm run start`) ou o script que a usa e tente de novo.",
    );
    this.name = "PastaLocalEmUso";
  }
}

/**
 * Reserva a pasta para este processo: dois ao mesmo tempo corromperiam o banco e as contas. Chamar de novo
 * não faz nada. A trava é a do SQLite sobre um arquivo, que o sistema operacional solta quando o processo
 * termina, mesmo à força; um arquivo com o número do processo ficaria para trás.
 */
export async function travarPastaLocal(pastaLocal: string): Promise<void> {
  const pasta = resolve(pastaLocal);
  if (travas.has(pasta)) return;
  await mkdir(pasta, { recursive: true });
  if (travas.has(pasta)) return;

  const arquivo = new DatabaseSync(join(pasta, "trava.sqlite"));
  try {
    arquivo.exec("BEGIN EXCLUSIVE");
  } catch (erro) {
    arquivo.close();
    throw (erro as { errcode?: number }).errcode === SQLITE_BUSY ? new PastaLocalEmUso(pasta) : erro;
  }
  travas.set(pasta, arquivo);
}

export function liberarPastaLocal(pastaLocal: string): void {
  const pasta = resolve(pastaLocal);
  travas.get(pasta)?.close();
  travas.delete(pasta);
}

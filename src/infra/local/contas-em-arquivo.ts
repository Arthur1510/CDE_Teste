import { randomBytes } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { Email } from "@/core/domain/usuario";
import { travarPastaLocal } from "./trava-da-pasta";

export interface ContaLocal {
  readonly identidade: string;
  readonly email: Email;
  readonly nome: string;
  /** Nula até a pessoa criá-la pelo link do e-mail. */
  senha: { readonly sal: string; readonly hash: string } | null;
  /** O link anterior deixa de valer quando outro é pedido. */
  codigo: { readonly hash: string; readonly expiraEm: number } | null;
  sessoes: { readonly id: string; readonly expiraEm: number }[];
}

export interface DadosDasContas {
  /** Assina os cookies de sessão. */
  readonly segredo: string;
  readonly contas: ContaLocal[];
}

const CHAVE = Symbol.for("cde.filas-de-contas");
const ERROS_PASSAGEIROS_DO_WINDOWS = new Set(["EPERM", "EACCES", "EBUSY"]);
const TENTATIVAS_DE_TROCA = 10;

/** A última operação de cada pasta. No processo, e não no módulo, por causa da recarga do `next dev`. */
const processo = globalThis as typeof globalThis & { [CHAVE]?: Map<string, Promise<unknown>> };
const filas = (processo[CHAVE] ??= new Map());

/** Um antivírus com o arquivo aberto impede a troca por alguns instantes. */
export async function trocar(origem: string, destino: string, tentativa = 1): Promise<void> {
  try {
    await rename(origem, destino);
  } catch (erro) {
    const passageiro = ERROS_PASSAGEIROS_DO_WINDOWS.has((erro as NodeJS.ErrnoException).code ?? "");
    if (!passageiro || tentativa === TENTATIVAS_DE_TROCA) throw erro;
    await new Promise((pronto) => setTimeout(pronto, 10 * tentativa));
    await trocar(origem, destino, tentativa + 1);
  }
}

/** Uma operação por vez em cada pasta: sem isso, duas alterações simultâneas perderiam uma delas. */
export class ContasEmArquivo {
  private readonly pasta: string;
  private readonly arquivo: string;

  constructor(pastaLocal: string) {
    this.pasta = resolve(pastaLocal);
    this.arquivo = join(this.pasta, "contas.json");
  }

  consultar<T>(fn: (dados: DadosDasContas) => T): Promise<T> {
    return this.naFila(async () => fn(await this.abrir()));
  }

  /** Se `fn` falhar, nada é gravado. */
  alterar<T>(fn: (dados: DadosDasContas) => T | Promise<T>): Promise<T> {
    return this.naFila(async () => {
      const dados = await this.abrir();
      const resultado = await fn(dados);
      await this.gravar(dados);
      return resultado;
    });
  }

  private naFila<T>(operacao: () => Promise<T>): Promise<T> {
    const anterior = filas.get(this.pasta) ?? Promise.resolve();
    const atual = anterior.then(operacao, operacao);
    filas.set(this.pasta, atual);
    return atual;
  }

  private async abrir(): Promise<DadosDasContas> {
    await travarPastaLocal(this.pasta);
    try {
      return JSON.parse(await readFile(this.arquivo, "utf8"));
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code !== "ENOENT") throw erro;
      const dados: DadosDasContas = { segredo: randomBytes(32).toString("base64url"), contas: [] };
      await this.gravar(dados);
      return dados;
    }
  }

  private async gravar(dados: DadosDasContas): Promise<void> {
    const provisorio = `${this.arquivo}.novo`;
    await writeFile(provisorio, JSON.stringify(dados, null, 2), { mode: 0o600, flush: true });
    await trocar(provisorio, this.arquivo);
  }
}

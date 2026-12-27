import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { abrirBancoLocal, fecharBancoLocal } from "@/infra/db/conexao-local";

let pasta: string;

beforeEach(async () => {
  pasta = await mkdtemp(join(tmpdir(), "cde-banco-"));
});

afterEach(async () => {
  await fecharBancoLocal(pasta);
  await rm(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

/** Executa um processo inteiro e o derruba sem aviso, como um servidor interrompido. */
async function executarEDerrubar(texto?: string): Promise<string[]> {
  const processo = fork("tests/integration/apoio/processo-do-banco.mts", texto ? [pasta, texto] : [pasta], {
    execArgv: ["--import", "tsx"],
  });
  const saida = once(processo, "exit");
  const anotacoes = await Promise.race([
    once(processo, "message").then(([mensagem]) => mensagem as string[]),
    saida.then(([codigo]) => {
      throw new Error(`O processo terminou antes de responder (código ${codigo}).`);
    }),
  ]);
  processo.kill("SIGKILL");
  await saida.catch(() => undefined);
  return anotacoes;
}

describe("banco do modo local (C04)", () => {
  it("mantém os dados depois que a aplicação reinicia", async () => {
    expect(await executarEDerrubar("primeira execução")).toEqual(["primeira execução"]);
    expect(await executarEDerrubar("segunda execução")).toEqual(["primeira execução", "segunda execução"]);
    expect(await executarEDerrubar()).toEqual(["primeira execução", "segunda execução"]);
  });

  it("abre uma única vez por processo, mesmo em chamadas simultâneas e com o módulo recarregado", async () => {
    const [primeiro, simultaneo] = await Promise.all([abrirBancoLocal(pasta), abrirBancoLocal(pasta)]);

    vi.resetModules();
    const recarregado = await import("@/infra/db/conexao-local");
    expect(recarregado.abrirBancoLocal).not.toBe(abrirBancoLocal);

    expect(simultaneo).toBe(primeiro);
    expect(await recarregado.abrirBancoLocal(pasta)).toBe(primeiro);
    expect(await recarregado.abrirBancoLocal(join(pasta, "..", pasta.split(/[\\/]/).at(-1)!))).toBe(primeiro);
  });

  it("tenta abrir de novo depois de uma falha", async () => {
    const ocupada = join(pasta, "ocupada");
    await writeFile(ocupada, "");
    await expect(abrirBancoLocal(ocupada)).rejects.toThrow();

    await rm(ocupada);
    const banco = await abrirBancoLocal(ocupada);
    expect((await banco.query("SELECT 1 AS um")).rows).toEqual([{ um: 1 }]);
    await fecharBancoLocal(ocupada);
  });
});

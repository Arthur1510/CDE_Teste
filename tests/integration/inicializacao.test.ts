import { spawnSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import { criarContainer, encerrarContainer, servirArquivosLocais } from "@/infra/container";
import { abrirArmazenamentoLocal } from "../apoio/envio";
import { abrirNavegador } from "./apoio/navegador";

function iniciar(variaveis: Record<string, string>, script = "validar-ambiente") {
  const ambiente = { ...process.env };
  for (const nome of ["APP_RUNTIME", "VERCEL", "VERCEL_ENV"]) delete ambiente[nome];

  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ["--import", "tsx", `tests/integration/apoio/${script}.mts`],
    { encoding: "utf8", env: { ...ambiente, ...variaveis } },
  );
  return { status, stdout, stderr };
}

describe("início do servidor (C03)", () => {
  it.each([
    ["sem APP_RUNTIME", {}],
    ["com APP_RUNTIME desconhecido", { APP_RUNTIME: "valor-inesperado" }],
    ["em modo local na Vercel", { APP_RUNTIME: "local", VERCEL: "1" }],
  ])("encerra o processo %s", (_, variaveis) => {
    const { status, stdout, stderr } = iniciar(variaveis);

    expect(status).toBe(1);
    expect(stdout).not.toContain("iniciou");
    expect(stderr).toContain("APP_RUNTIME");
    expect(stderr).not.toContain("valor-inesperado");
  });

  it("segue em modo local fora da Vercel", () => {
    expect(iniciar({ APP_RUNTIME: "local" })).toMatchObject({ status: 0, stdout: expect.stringContaining("iniciou") });
  });
});

describe("servidor de arquivos ao iniciar", () => {
  const respondeEm = (porta: number) =>
    fetch(`http://127.0.0.1:${porta}/`).then(
      () => true,
      () => false,
    );

  it("na nuvem não sobe, e a aplicação inicia sem nenhuma variável do R2, com o envio indisponível", async () => {
    const livre = await abrirArmazenamentoLocal();
    await livre.encerrar();
    for (const [nome, valor] of Object.entries({
      APP_RUNTIME: "cloud",
      DATABASE_URL: "postgresql://usuario:senha@127.0.0.1:1/postgres",
      SUPABASE_URL: "https://projeto.invalid",
      SUPABASE_SECRET_KEY: "sb_secret_de-teste",
      APP_LOCAL_PORTA_ARQUIVOS: String(livre.porta),
    })) {
      vi.stubEnv(nome, valor);
    }
    try {
      await servirArquivosLocais();
      expect(await respondeEm(livre.porta)).toBe(false);
      const { armazenamento, limitesDeArquivos } = await criarContainer(abrirNavegador().requisicao);
      expect(armazenamento).toBeNull();
      expect(limitesDeArquivos).toEqual({ tamanhoMaximo: 500 * 1024 ** 2, espacoTotal: 10 * 1000 ** 3 });
    } finally {
      await encerrarContainer();
      vi.unstubAllEnvs();
    }
  });

  it("no modo local, a porta ocupada por outro processo encerra a aplicação com a explicação", async () => {
    const outro = await abrirArmazenamentoLocal();
    try {
      const { status, stderr } = iniciar({ APP_RUNTIME: "local", APP_LOCAL_PORTA_ARQUIVOS: String(outro.porta) }, "servir-arquivos");
      expect(status).toBe(1);
      expect(stderr).toContain("APP_LOCAL_PORTA_ARQUIVOS");
      expect(stderr).not.toContain("    at ");
    } finally {
      await outro.encerrar();
    }
  });
});

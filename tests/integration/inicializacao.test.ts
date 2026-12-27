import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

function iniciar(variaveis: Record<string, string>) {
  const ambiente = { ...process.env };
  for (const nome of ["APP_RUNTIME", "VERCEL", "VERCEL_ENV"]) delete ambiente[nome];

  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ["--import", "tsx", "tests/integration/apoio/validar-ambiente.mts"],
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

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Variáveis que podem chegar ao browser. Incluir uma aqui é declarar que ela não é secreta. */
const VARIAVEIS_PUBLICAS: string[] = [];

const ESTE_ARQUIVO = "tests/estatico/repositorio.test.ts";

const ignorado = (caminho: string) => {
  const { status } = spawnSync("git", ["check-ignore", "--quiet", "--no-index", caminho]);
  if (status !== 0 && status !== 1) throw new Error(`git check-ignore falhou para ${caminho}`);
  return status === 0;
};

const arquivosDoRepositorio = () =>
  execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter((caminho) => caminho && existsSync(caminho));

describe("segredos fora do repositório e do browser (C05)", () => {
  it.each([
    ".env",
    ".env.local",
    ".env.production",
    ".env.development.local",
    ".local/banco/PG_VERSION",
    ".local/e2e/banco/PG_VERSION",
    ".local/emails/mensagem.txt",
  ])("o Git ignora %s", (caminho) => {
    expect(ignorado(caminho)).toBe(true);
  });

  it("o Git versiona só .env.example", () => {
    expect(ignorado(".env.example")).toBe(false);

    const sensiveis = arquivosDoRepositorio().filter((caminho) => /(^|\/)(\.env|\.local\/)/.test(caminho));
    expect(sensiveis).toEqual([".env.example"]);
  });

  it("toda variável NEXT_PUBLIC_ em uso está declarada como pública", () => {
    const emUso = arquivosDoRepositorio()
      .filter((caminho) => /(\.([cm]?[jt]sx?|json|ya?ml)|\.env\.example)$/.test(caminho) && caminho !== ESTE_ARQUIVO)
      .flatMap((caminho) => readFileSync(caminho, "utf8").match(/NEXT_PUBLIC_\w+/g) ?? []);

    expect([...new Set(emUso)].filter((nome) => !VARIAVEIS_PUBLICAS.includes(nome))).toEqual([]);
  });

  it(".env.example não traz valores", () => {
    const comValor = readFileSync(".env.example", "utf8")
      .split(/\r?\n/)
      .filter((linha) => /^\s*[A-Z_]+=./.test(linha));
    expect(comValor).toEqual([]);
  });

  it("nenhuma rota sob /p/[projetoId]/ usa loading.tsx (impede HTTP 200 por streaming antes de notFound)", () => {
    const loadings = arquivosDoRepositorio().filter((caminho) =>
      /^src\/app\/\(sessao\)\/p\/\[projetoId\]\/.*\/loading\.[jt]sx?$/.test(caminho),
    );
    expect(loadings).toEqual([]);
  });
});

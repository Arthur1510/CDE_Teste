import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { listarPessoas } from "@/core/use-cases/abrir-projeto";
import { entrarNaConta } from "@/core/use-cases/entrar-na-conta";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { credencialDeTeste, criarContainer, encerrarContainer, listarUsuariosDeTeste } from "@/infra/container";
import { AGORA } from "../apoio/cenario";
import { abrirNavegador } from "./apoio/navegador";
import { provedorLocal } from "./apoio/provedores-de-auth";

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
beforeAll(async () => {
  provedor = await provedorLocal();
  for (const [nome, valor] of Object.entries({ APP_RUNTIME: "local", APP_LOCAL_DIR: provedor.pasta, VERCEL: "", VERCEL_ENV: "" })) {
    vi.stubEnv(nome, valor);
  }
});
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

/** Solta a pasta antes: só um processo a usa por vez. */
async function executar(script: string, argumentos: string[] = [], ambiente: Record<string, string> = {}) {
  await encerrarContainer();
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ["--import", "tsx", `src/infra/scripts/${script}.mts`, ...argumentos],
    { encoding: "utf8", env: { ...process.env, ...ambiente } },
  );
  return { status, stdout, stderr };
}

async function entrar(email: string, senha = credencialDeTeste(email)!.senha) {
  const { auth, unitOfWork } = await criarContainer(abrirNavegador().requisicao);
  const { identidade } = await entrarNaConta({ auth, unitOfWork, agora: AGORA }, { email, senha });
  return { unitOfWork, identidade, agora: AGORA };
}

describe("db:semear", () => {
  it("cria um usuário por papel e equipe, já no projeto, e pode ser repetido", async () => {
    expect(await listarUsuariosDeTeste()).toEqual([]);
    for (let vez = 0; vez < 2; vez += 1) expect(await executar("semear")).toMatchObject({ status: 0, stderr: "" });

    const administrador = await entrar("admin@teste.local");
    const { projetos, podeCriarProjeto } = await listarMeusProjetos(administrador);
    expect([podeCriarProjeto, projetos.map(({ papel }) => papel)]).toEqual([true, [null]]);

    const { membros, equipes, convites } = await listarPessoas(administrador, projetos[0].projeto.id);
    expect(membros.map(({ papel }) => papel.valor).sort()).toEqual([
      "COORDENADOR",
      "LEITOR",
      "OBRA",
      ...Array(5).fill("PROJETISTA"),
    ]);
    expect(equipes.map(({ membrosAtivos }) => membrosAtivos)).toEqual([1, 1, 1, 1, 1]);
    expect(convites).toEqual([]);
    for (const { email } of (await listarUsuariosDeTeste())!) await expect(entrar(email)).resolves.toBeDefined();
  });

  it("é recusado no modo de nuvem", async () => {
    const nuvem = {
      APP_RUNTIME: "cloud",
      DATABASE_URL: "postgresql://usuario:senha@127.0.0.1:1/postgres",
      SUPABASE_URL: "https://projeto.invalid",
      SUPABASE_SECRET_KEY: "sb_secret_de-teste",
    };
    expect(await executar("semear", [], nuvem)).toMatchObject({
      status: 1,
      stderr: expect.stringContaining("só existem no modo local"),
    });
  });
});

describe("admin:conceder", () => {
  it("concede a quem confirmou o e-mail e recusa os demais", async () => {
    expect(await executar("conceder-administrador", ["Leitor@teste.local"])).toMatchObject({ status: 0, stderr: "" });
    expect((await listarMeusProjetos(await entrar("leitor@teste.local"))).podeCriarProjeto).toBe(true);

    // Conta que nunca passou pelo link do e-mail, como a criada pelo link de um convite.
    const email = provedor.emailNovo();
    await provedor.auth().criarConta({ nome: "Outra pessoa", email, senha: "senha de outra pessoa" });
    await entrar(email, "senha de outra pessoa");
    for (const [argumentos, motivo] of [
      [[email], "não foi confirmado"],
      [["ninguem@exemplo.com"], "Nenhuma conta"],
      [[], "Informe o e-mail"],
    ] as const) {
      const { status, stderr } = await executar("conceder-administrador", [...argumentos]);
      expect([status, stderr]).toEqual([1, expect.stringContaining(motivo)]);
      expect(stderr).not.toContain("    at ");
    }
    expect((await listarMeusProjetos(await entrar(email, "senha de outra pessoa"))).podeCriarProjeto).toBe(false);
  });
});

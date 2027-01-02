import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { lerEmail } from "@/core/domain/usuario";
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

const NUVEM = {
  APP_RUNTIME: "cloud",
  DATABASE_URL: "postgresql://usuario:senha@127.0.0.1:1/postgres",
  SUPABASE_URL: "https://projeto.invalid",
  SUPABASE_SECRET_KEY: "sb_secret_de-teste",
};

describe("e-mails ao iniciar (C37)", () => {
  const CORREIO = {
    EMAIL_SMTP_USUARIO: "valor-recusado@exemplo.com",
    EMAIL_SMTP_SENHA: "valor-recusado",
    APP_URL: "https://valor-recusado.exemplo.com",
  };
  const VAZIAS = { EMAIL_SMTP_USUARIO: "", EMAIL_SMTP_SENHA: "", APP_URL: "", CRON_SECRET: "" };

  async function noAmbiente(variaveis: Record<string, string>, conferir: () => Promise<void>) {
    for (const [nome, valor] of Object.entries({ VERCEL: "", VERCEL_ENV: "", ...VAZIAS, ...variaveis })) {
      vi.stubEnv(nome, valor);
    }
    try {
      await conferir();
    } finally {
      await encerrarContainer();
      vi.unstubAllEnvs();
    }
  }

  it.each(Object.keys(CORREIO))("com só parte das variáveis na nuvem, encerra e cita só o nome: falta %s", (variavel) => {
    const { status, stdout, stderr } = iniciar({ ...NUVEM, ...VAZIAS, ...CORREIO, [variavel]: "" });
    expect(status).toBe(1);
    expect(stdout).not.toContain("iniciou");
    expect(stderr).toContain(variavel);
    expect(stderr).not.toContain("valor-recusado");
  });

  it("com CRON_SECRET curto, encerra sem citar o valor", () => {
    const { status, stderr } = iniciar({ ...NUVEM, ...VAZIAS, CRON_SECRET: "curto-demais" });
    expect(status).toBe(1);
    expect(stderr).toContain("CRON_SECRET");
    expect(stderr).not.toContain("curto-demais");
  });

  it.each([
    ["sem nenhuma variável", VAZIAS],
    ["com todas", { ...VAZIAS, ...CORREIO }],
  ])("na nuvem, inicia %s", (_, variaveis) => {
    expect(iniciar({ ...NUVEM, ...variaveis })).toMatchObject({ status: 0, stdout: expect.stringContaining("iniciou") });
  });

  it("na nuvem, sem as variáveis, a aplicação funciona sem correio", async () => {
    await noAmbiente(NUVEM, async () => {
      expect((await criarContainer(abrirNavegador().requisicao)).correio).toBeNull();
    });
  });

  it("na nuvem, o endereço dos links vem da configuração, e não da requisição (C36)", async () => {
    await noAmbiente({ ...NUVEM, ...CORREIO, APP_URL: "https://cde.exemplo.com/" }, async () => {
      const { requisicao } = abrirNavegador({ origem: "https://forjado.invalid" });
      expect((await criarContainer(requisicao)).correio?.enderecoDoSite).toBe("https://cde.exemplo.com");
    });
  });

  it("no modo local, as mensagens vão para `emails/`, na pasta local, com ou sem as variáveis de SMTP", async () => {
    const pasta = await mkdtemp(join(tmpdir(), "cde-correio-"));
    try {
      await noAmbiente({ ...CORREIO, APP_RUNTIME: "local", APP_LOCAL_DIR: pasta, APP_URL: "http://localhost:3100" }, async () => {
        const { correio } = await criarContainer(abrirNavegador().requisicao);
        expect(correio?.enderecoDoSite).toBe("http://localhost:3100");
        await correio!.email.enviar({ para: lerEmail("ana@exemplo.com"), assunto: "Convite", texto: "Olá", html: "<p>Olá</p>" });
        const [mensagem] = await readdir(join(pasta, "emails"));
        expect(await readFile(join(pasta, "emails", mensagem), "utf8")).toBe("Para: ana@exemplo.com\nAssunto: Convite\n\nOlá\n");
      });
    } finally {
      await rm(pasta, { recursive: true, force: true });
    }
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
      ...NUVEM,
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

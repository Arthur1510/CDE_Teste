import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "node:util";
import { createTransport } from "nodemailer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lerEmail } from "@/core/domain/usuario";
import type { MensagemDeEmail } from "@/core/ports/email-gateway";
import { EmailSmtp } from "@/infra/cloud/email-smtp";
import { EmailLocal } from "@/infra/local/email-local";
import { abrirSmtpFalso } from "./apoio/smtp-falso";

// O de verdade, só observado.
vi.mock("nodemailer", async (importarOriginal) => {
  const original = await importarOriginal<typeof import("nodemailer")>();
  return { ...original, createTransport: vi.fn(original.createTransport) };
});

const ACESSO = { usuario: "sistema@exemplo.com", senha: "senha-de-aplicativo" };
const MENSAGEM: MensagemDeEmail = {
  para: lerEmail("ana@exemplo.com"),
  assunto: "Convite para o projeto",
  texto: "Abra http://localhost/convite/token-do-convite",
  html: "<p>Abra o <strong>convite</strong></p>",
};

const aoEncerrar: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const encerrar of aoEncerrar.splice(0)) await encerrar();
});

async function abrirSmtp(comportamento?: Parameters<typeof abrirSmtpFalso>[0], prazo = 10_000) {
  const servidor = await abrirSmtpFalso(comportamento);
  aoEncerrar.push(servidor.encerrar);
  return { servidor, email: new EmailSmtp(ACESSO, { host: "127.0.0.1", port: servidor.porta, secure: false, prazo }) };
}

const falhaDe = (envio: Promise<void>): Promise<Error> =>
  envio.then(
    () => {
      throw new Error("O envio deveria ter falhado.");
    },
    (erro: Error) => erro,
  );

describe("EmailSmtp (C37)", () => {
  it("entra com a senha de aplicativo e entrega texto e HTML, com o sistema como remetente", async () => {
    const { servidor, email } = await abrirSmtp();
    await email.enviar(MENSAGEM);

    expect(servidor.recebidas).toHaveLength(1);
    const [{ credencial, destinatarios, conteudo }] = servidor.recebidas;
    expect(credencial).toBe(`\0${ACESSO.usuario}\0${ACESSO.senha}`);
    expect(destinatarios).toEqual(["ana@exemplo.com"]);
    expect(conteudo).toMatch(/^From: "?CDE"? <sistema@exemplo\.com>\r$/m);
    expect(conteudo).toMatch(/^To: ana@exemplo\.com\r$/m);
    expect(conteudo).toMatch(/^Subject: Convite para o projeto\r$/m);
    expect(conteudo).toContain(MENSAGEM.texto);
    expect(conteudo).toContain(MENSAGEM.html);
    await vi.waitFor(() => expect(servidor.conexoesAbertas()).toBe(0));
  });

  it.each(["\r\n", "\n", "\r"])("quebra de linha no assunto não cria cabeçalho nem destinatário: %j", async (quebra) => {
    const { servidor, email } = await abrirSmtp();
    await email.enviar({ ...MENSAGEM, assunto: `Convite${quebra}Bcc: invasor@exemplo.com${quebra}${quebra}corpo` });

    const [{ destinatarios, conteudo }] = servidor.recebidas;
    expect(destinatarios).toEqual(["ana@exemplo.com"]);
    expect(conteudo).not.toMatch(/^(Bcc|corpo)/im);
    expect(conteudo).toMatch(/^Subject: Convite Bcc: invasor@exemplo\.com/m);
  });

  it("não entrega a outra pessoa quando o endereço tem pontuação de lista", async () => {
    for (const para of ["ana,bruno@exemplo.com", "ana;bruno@exemplo.com", "ana<bruno@exemplo.com"]) {
      const { servidor, email } = await abrirSmtp();
      await email.enviar({ ...MENSAGEM, para: lerEmail(para) }).catch(() => {});
      expect(servidor.recebidas.flatMap(({ destinatarios }) => destinatarios), para).not.toContain("bruno@exemplo.com");
    }
  });

  it.each(["AUTH", "MAIL", "RCPT", "MENSAGEM"] as const)(
    "a recusa em %s rejeita só com códigos, sem o corpo, a senha nem o destinatário, e nada vai ao log",
    async (etapa) => {
      const noLog = (["log", "info", "warn", "error", "debug"] as const).map((metodo) => vi.spyOn(console, metodo));
      const recusa = `550 recusado: ${ACESSO.senha} ${MENSAGEM.para} ${MENSAGEM.texto}`;
      const { servidor, email } = await abrirSmtp({ recusas: { [etapa]: recusa } });

      const erro = await falhaDe(email.enviar(MENSAGEM));
      expect(erro.message).toContain("550");
      expect(erro).toMatchObject({ name: "EmailNaoAceito", code: expect.stringMatching(/^E[A-Z]+, 550$/) });
      expect(inspect(erro, { depth: null, showHidden: true })).not.toMatch(
        /senha-de-aplicativo|token-do-convite|ana@exemplo\.com|recusado/,
      );
      for (const metodo of noLog) expect(metodo).not.toHaveBeenCalled();
      expect(servidor.recebidas).toEqual([]);
      await vi.waitFor(() => expect(servidor.conexoesAbertas()).toBe(0));
    },
  );

  it.each([
    { muda: true },
    { semFimEm: "SAUDACAO" },
    { semFimEm: "EHLO" },
    { semFimEm: "DATA" },
    { semFimEm: "MENSAGEM" },
  ] as const)("no prazo, desiste do servidor e fecha a conexão: %j", { timeout: 15_000 }, async (demora) => {
    const { servidor, email } = await abrirSmtp(demora, 300);
    const inicio = performance.now();
    await falhaDe(email.enviar(MENSAGEM));
    expect(performance.now() - inicio).toBeLessThan(5_000);
    await vi.waitFor(() => expect(servidor.conexoesAbertas()).toBe(0), 8_000);
  });

  it("por padrão, usa o Gmail com TLS desde o início e desiste aos 10 segundos", async () => {
    vi.mocked(createTransport).mockClear();
    const email = new EmailSmtp(ACESSO);
    expect(vi.mocked(createTransport).mock.calls).toEqual([
      [
        {
          host: "smtp.gmail.com",
          port: 465,
          secure: true,
          auth: { user: ACESSO.usuario, pass: ACESSO.senha },
          connectionTimeout: 10_000,
          greetingTimeout: 10_000,
          socketTimeout: 10_000,
        },
      ],
    ]);

    const transporte = vi.mocked(createTransport).mock.results[0].value as ReturnType<typeof createTransport>;
    const entregar = vi.spyOn(transporte, "sendMail").mockResolvedValue({} as never);
    const prazo = vi.spyOn(AbortSignal, "timeout");
    await email.enviar(MENSAGEM);
    expect(prazo.mock.calls).toEqual([[10_000]]);
    expect(entregar.mock.lastCall![0].signal).toBe(prazo.mock.results[0].value);
  });

  it("rejeita com a causa quando não há servidor", async () => {
    const { servidor, email } = await abrirSmtp();
    await servidor.encerrar();
    expect((await falhaDe(email.enviar(MENSAGEM))).message).toContain("ECONNREFUSED");
  });
});

describe("EmailLocal (C37)", () => {
  async function abrirLocal() {
    const pasta = await mkdtemp(join(tmpdir(), "cde-emails-"));
    aoEncerrar.push(() => rm(pasta, { recursive: true, force: true }));
    const mensagens = async () => {
      const nomes = (await readdir(join(pasta, "emails"))).sort();
      return Promise.all(nomes.map((nome) => readFile(join(pasta, "emails", nome), "utf8")));
    };
    return { email: new EmailLocal(pasta), mensagens };
  }

  it("grava cada mensagem em `emails/`, na ordem de envio", async () => {
    const { email, mensagens } = await abrirLocal();
    for (const assunto of ["Primeira", "Segunda", "Terceira"]) await email.enviar({ ...MENSAGEM, assunto });

    expect(await mensagens()).toEqual(
      ["Primeira", "Segunda", "Terceira"].map(
        (assunto) => `Para: ana@exemplo.com\nAssunto: ${assunto}\n\n${MENSAGEM.texto}\n`,
      ),
    );
  });

  it("quebra de linha no assunto não cria cabeçalho", async () => {
    const { email, mensagens } = await abrirLocal();
    await email.enviar({ ...MENSAGEM, assunto: "Convite\r\nPara: invasor@exemplo.com" });
    const [mensagem] = await mensagens();
    expect(mensagem.split("\n").slice(0, 3)).toEqual([
      "Para: ana@exemplo.com",
      "Assunto: Convite Para: invasor@exemplo.com",
      "",
    ]);
  });
});

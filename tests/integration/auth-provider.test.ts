import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ErroDeDominio } from "@/core/domain/erros";
import { COOKIE_DA_SESSAO } from "@/infra/local/auth-local";
import { ContasEmArquivo } from "@/infra/local/contas-em-arquivo";
import { liberarPastaLocal, PastaLocalEmUso, travarPastaLocal } from "@/infra/local/trava-da-pasta";
import { codigoDoErro } from "../apoio/cenario";
import { abrirNavegador, type Navegador } from "./apoio/navegador";
import {
  abrirSupabaseReal,
  provedorLocal,
  provedorSupabaseImitado,
  type ProvedorDeTeste,
} from "./apoio/provedores-de-auth";

const PRIMEIRA = "primeira senha";
const SEGUNDA = "segunda senha";

const erroDe = async (acao: Promise<unknown>) => {
  const erro = await acao.then(
    () => null,
    (motivo: unknown) => motivo,
  );
  return erro instanceof ErroDeDominio ? erro.dados : erro;
};

/** O mesmo contrato para todos os adapters (C34 e C38). */
function bateria(abrirProvedor: () => Promise<ProvedorDeTeste>) {
  let provedor: ProvedorDeTeste;
  beforeAll(async () => {
    provedor = await abrirProvedor();
  });
  afterAll(() => provedor.encerrar());

  const quemEsta = (navegador: Navegador) => provedor.auth(navegador).getCurrentUser();

  async function contaComSenha(senha = PRIMEIRA) {
    const email = provedor.emailNovo();
    const { identidade } = await provedor.auth().criarConta({ nome: "Ana Ribeiro", email, senha });
    return { email, identidade };
  }

  async function entrarEm(credencial: { email: Parameters<typeof provedor.codigoEnviado>[0]; senha: string }) {
    const navegador = abrirNavegador();
    await provedor.auth(navegador).entrar(credencial);
    return navegador;
  }

  it("sem sessão, ninguém está na conta", async () => {
    expect(await quemEsta(abrirNavegador())).toBeNull();
  });

  it("cadastro: a conta nasce sem senha, e o link do e-mail a cria e abre a sessão", async () => {
    const email = provedor.emailNovo();
    const navegador = abrirNavegador();
    expect(await provedor.auth(navegador).cadastrar({ nome: "Ana Ribeiro", email })).toBeUndefined();
    expect(await quemEsta(navegador)).toBeNull();
    for (const senha of ["", PRIMEIRA]) {
      expect(await codigoDoErro(provedor.auth().entrar({ email, senha }))).toBe("INVALIDO");
    }

    const codigo = await provedor.codigoEnviado(email);
    const conta = await provedor.auth(navegador).criarSenhaPorCodigo(codigo!, PRIMEIRA);
    expect(conta).toEqual({ identidade: expect.any(String), email, nome: "Ana Ribeiro" });
    expect(await quemEsta(navegador)).toEqual({ identidade: conta.identidade, email });
    expect(await provedor.auth().entrar({ email, senha: PRIMEIRA })).toEqual({ identidade: conta.identidade, email });
  });

  it("cadastrar um e-mail que já tem conta responde o mesmo, envia o link e não altera nada nela", async () => {
    const { email, identidade } = await contaComSenha();
    const dentro = await entrarEm({ email, senha: PRIMEIRA });

    expect(await provedor.auth().cadastrar({ nome: "Outro nome", email })).toBeUndefined();
    expect(await quemEsta(dentro)).toEqual({ identidade, email });
    await entrarEm({ email, senha: PRIMEIRA });

    const codigo = await provedor.codigoEnviado(email);
    expect(await provedor.auth().criarSenhaPorCodigo(codigo!, SEGUNDA)).toMatchObject({ nome: "Ana Ribeiro" });
  });

  it("recuperar responde o mesmo com e sem conta, e só envia o link se ela existir", async () => {
    const { email } = await contaComSenha();
    const semConta = provedor.emailNovo();

    expect(await provedor.auth().pedirRecuperacao(email)).toBeUndefined();
    expect(await provedor.auth().pedirRecuperacao(semConta)).toBeUndefined();
    expect(await provedor.codigoEnviado(email)).toEqual(expect.any(String));
    await entrarEm({ email, senha: PRIMEIRA });
  });

  it("criarConta não abre sessão, permite entrar e recusa conta existente, com ou sem senha", async () => {
    const navegador = abrirNavegador();
    const email = provedor.emailNovo();
    const criada = await provedor.auth(navegador).criarConta({ nome: "Ana", email, senha: PRIMEIRA });
    expect(await quemEsta(navegador)).toBeNull();
    expect(await provedor.auth().entrar({ email, senha: PRIMEIRA })).toEqual(criada);

    const semSenha = provedor.emailNovo();
    await provedor.auth().cadastrar({ nome: "Bia", email: semSenha });
    for (const existente of [email, semSenha]) {
      const repetida = provedor.auth().criarConta({ nome: "Outra", email: existente, senha: SEGUNDA });
      expect(await codigoDoErro(repetida)).toBe("CONFLITO");
      expect(await codigoDoErro(provedor.auth().entrar({ email: existente, senha: SEGUNDA }))).toBe("INVALIDO");
    }
  });

  it("entrar recusa do mesmo jeito conta inexistente, sem senha e senha errada", async () => {
    const { email } = await contaComSenha();
    const semSenha = provedor.emailNovo();
    await provedor.auth().cadastrar({ nome: "Bia", email: semSenha });

    const recusas = [];
    for (const tentado of [email, semSenha, provedor.emailNovo()]) {
      recusas.push(await erroDe(provedor.auth().entrar({ email: tentado, senha: SEGUNDA })));
    }
    expect(recusas[0]).toEqual({ codigo: "INVALIDO", mensagem: expect.any(String) });
    expect(recusas).toEqual([recusas[0], recusas[0], recusas[0]]);
  });

  it("sair encerra só esta sessão, e os cookies copiados antes também deixam de valer", async () => {
    const { email, identidade } = await contaComSenha();
    const [este, outro] = [await entrarEm({ email, senha: PRIMEIRA }), await entrarEm({ email, senha: PRIMEIRA })];
    const copiado = este.copiar();

    await provedor.auth(este).sair();
    expect([...este.cookies]).toEqual([]);
    expect(await quemEsta(este)).toBeNull();
    expect(await quemEsta(copiado)).toBeNull();
    expect(await quemEsta(outro)).toEqual({ identidade, email });
    await expect(provedor.auth(este).sair()).resolves.toBeUndefined();
  });

  it("criar a senha pelo link troca a anterior e encerra as demais sessões (C38)", async () => {
    const { email, identidade } = await contaComSenha();
    const anteriores = [await entrarEm({ email, senha: PRIMEIRA }), await entrarEm({ email, senha: PRIMEIRA })];
    await provedor.auth().pedirRecuperacao(email);

    const navegador = abrirNavegador();
    await provedor.auth(navegador).criarSenhaPorCodigo((await provedor.codigoEnviado(email))!, SEGUNDA);

    for (const anterior of anteriores) expect(await quemEsta(anterior)).toBeNull();
    expect(await quemEsta(navegador)).toEqual({ identidade, email });
    expect(await codigoDoErro(provedor.auth().entrar({ email, senha: PRIMEIRA }))).toBe("INVALIDO");
    await entrarEm({ email, senha: SEGUNDA });
  });

  it("a senha recusada não gasta o código, e o código vale uma vez (C38)", async () => {
    const email = provedor.emailNovo();
    await provedor.auth().cadastrar({ nome: "Ana", email });
    const codigo = (await provedor.codigoEnviado(email))!;
    const criar = (senha: string) => erroDe(provedor.auth().criarSenhaPorCodigo(codigo, senha));

    expect(await criar("curta")).toMatchObject({ codigo: "INVALIDO", campo: "senha" });
    expect(await criar("ç".repeat(37))).toMatchObject({ codigo: "INVALIDO", campo: "senha" });
    expect(await criar("ç".repeat(36))).toBeNull();
    expect(await criar(SEGUNDA)).toMatchObject({ codigo: "INVALIDO", campo: "codigo" });
    await entrarEm({ email, senha: "ç".repeat(36) });
  });

  it("de duas tentativas simultâneas com o mesmo código, só uma é aceita", async () => {
    const email = provedor.emailNovo();
    await provedor.auth().cadastrar({ nome: "Ana", email });
    const codigo = (await provedor.codigoEnviado(email))!;
    const senhas = [PRIMEIRA, SEGUNDA];

    const erros = await Promise.all(senhas.map((senha) => erroDe(provedor.auth().criarSenhaPorCodigo(codigo, senha))));
    expect(erros.filter((erro) => erro === null)).toHaveLength(1);
    expect(erros).toContainEqual(expect.objectContaining({ codigo: "INVALIDO", campo: "codigo" }));
    for (const [i, senha] of senhas.entries()) {
      expect(await codigoDoErro(provedor.auth().entrar({ email, senha }))).toBe(erros[i] === null ? null : "INVALIDO");
    }
  });

  it.each(["", "codigo-inventado"])("código %j é recusado", async (codigo) => {
    expect(await erroDe(provedor.auth().criarSenhaPorCodigo(codigo, PRIMEIRA))).toMatchObject({
      codigo: "INVALIDO",
      campo: "codigo",
    });
  });

  it("alterar a senha exige sessão e a senha atual, e encerra as outras sessões", async () => {
    const { email, identidade } = await contaComSenha();
    const [este, outro] = [await entrarEm({ email, senha: PRIMEIRA }), await entrarEm({ email, senha: PRIMEIRA })];
    const alterar = (navegador: Navegador, senhaAtual: string, novaSenha: string) =>
      erroDe(provedor.auth(navegador).alterarSenha({ senhaAtual, novaSenha }));

    expect(await alterar(abrirNavegador(), PRIMEIRA, SEGUNDA)).toMatchObject({ codigo: "NAO_AUTENTICADO" });
    expect(await alterar(este, "outra senha qualquer", SEGUNDA)).toMatchObject({
      codigo: "INVALIDO",
      campo: "senhaAtual",
    });
    expect(await alterar(este, PRIMEIRA, "curta")).toMatchObject({ codigo: "INVALIDO", campo: "novaSenha" });
    expect(await quemEsta(outro)).not.toBeNull();

    expect(await alterar(este, PRIMEIRA, SEGUNDA)).toBeNull();
    expect(await quemEsta(este)).toEqual({ identidade, email });
    expect(await quemEsta(outro)).toBeNull();
    expect(await codigoDoErro(provedor.auth().entrar({ email, senha: PRIMEIRA }))).toBe("INVALIDO");
    await entrarEm({ email, senha: SEGUNDA });
  });

  it("o cookie da sessão é httpOnly e lax, e secure em HTTPS", async () => {
    const { email } = await contaComSenha();
    for (const https of [false, true]) {
      const navegador = abrirNavegador({ https });
      await provedor.auth(navegador).entrar({ email, senha: PRIMEIRA });
      const gravados = navegador.gravados.filter(({ options }) => options.maxAge !== 0);
      expect(gravados.length).toBeGreaterThan(0);
      for (const { options } of gravados) {
        expect(options).toMatchObject({ httpOnly: true, sameSite: "lax", secure: https, path: "/" });
      }
    }
  });
}

describe("IAuthProvider local", () => bateria(provedorLocal));
describe("IAuthProvider do Supabase, contra um serviço imitado", () => bateria(provedorSupabaseImitado));
describe.skipIf(!abrirSupabaseReal)("IAuthProvider do Supabase real (C52)", { timeout: 120_000 }, () =>
  bateria(abrirSupabaseReal!),
);

describe("AuthLocal", () => {
  let provedor: Awaited<ReturnType<typeof provedorLocal>>;
  beforeEach(async () => {
    provedor = await provedorLocal();
  });
  afterEach(async () => {
    vi.useRealTimers();
    await provedor.encerrar();
  });
  const lerArquivo = () => readFile(join(provedor.pasta, "contas.json"), "utf8");
  const avancarHoras = (horas: number) =>
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + horas * 60 * 60 * 1000 });

  async function entrarComConta() {
    const email = provedor.emailNovo();
    await provedor.auth().criarConta({ nome: "Ana", email, senha: PRIMEIRA });
    const navegador = abrirNavegador();
    await provedor.auth(navegador).entrar({ email, senha: PRIMEIRA });
    return { email, navegador };
  }

  it("não grava senha nem código em texto aberto", async () => {
    const { email } = await entrarComConta();
    await provedor.auth().pedirRecuperacao(email);
    const arquivo = await lerArquivo();
    expect(arquivo).not.toContain(PRIMEIRA);
    expect(arquivo).not.toContain(await provedor.codigoEnviado(email));
  });

  it("o segredo da assinatura é sorteado em cada pasta, e o cookie de uma não vale na outra", async () => {
    const outro = await provedorLocal();
    try {
      const { navegador } = await entrarComConta();
      await outro.auth().getCurrentUser();
      const segredos = [provedor, outro].map(async ({ pasta }) =>
        JSON.parse(await readFile(join(pasta, "contas.json"), "utf8")).segredo,
      );
      const [um, dois] = await Promise.all(segredos);
      expect(Buffer.from(um, "base64url")).toHaveLength(32);
      expect(um).not.toBe(dois);
      expect(await outro.auth(navegador).getCurrentUser()).toBeNull();
    } finally {
      await outro.encerrar();
    }
  });

  it("recusa cookie adulterado, sem assinatura ou malformado", async () => {
    const { navegador } = await entrarComConta();
    const [id, assinatura] = navegador.cookies.get(COOKIE_DA_SESSAO)!.split(".");
    const trocada = (assinatura[0] === "A" ? "B" : "A") + assinatura.slice(1);
    for (const valor of [id, `${id}.`, `${id}.${trocada}`, `x.${assinatura}`, `${id}.${assinatura.slice(4)}`, "", "."]) {
      const falso = abrirNavegador();
      falso.cookies.set(COOKIE_DA_SESSAO, valor);
      expect(await provedor.auth(falso).getCurrentUser(), valor).toBeNull();
    }
  });

  it("o código vence em uma hora, e pedir outro invalida o anterior", async () => {
    const { email } = await entrarComConta();
    await provedor.auth().pedirRecuperacao(email);
    const primeiro = (await provedor.codigoEnviado(email))!;
    await provedor.auth().pedirRecuperacao(email);
    const segundo = (await provedor.codigoEnviado(email))!;
    const criar = (codigo: string) => codigoDoErro(provedor.auth().criarSenhaPorCodigo(codigo, SEGUNDA));

    expect(await criar(primeiro)).toBe("INVALIDO");
    avancarHoras(1);
    expect(await criar(segundo)).toBe("INVALIDO");
  });

  it("a sessão vence em 30 dias, e o proxy a renova a partir da metade", async () => {
    const { navegador } = await entrarComConta();
    const parado = navegador.copiar();
    const auth = provedor.auth(navegador);
    navegador.gravados.length = 0;
    await auth.renovarSessao();
    expect(navegador.gravados).toEqual([]);

    avancarHoras(24 * 16);
    await auth.renovarSessao();
    expect(navegador.gravados).toHaveLength(1);
    avancarHoras(24 * 20);
    expect(await provedor.auth(parado).getCurrentUser()).not.toBeNull();
    avancarHoras(24 * 11);
    expect(await auth.getCurrentUser()).toBeNull();
  });

  it("um login que já tinha conferido a senha anterior não abre sessão depois da troca", async () => {
    const { email } = await entrarComConta();
    await provedor.auth().pedirRecuperacao(email);
    const codigo = (await provedor.codigoEnviado(email))!;
    const consultar = ContasEmArquivo.prototype.consultar;
    vi.spyOn(ContasEmArquivo.prototype, "consultar").mockImplementationOnce(async function (this: ContasEmArquivo, fn) {
      const lido = await consultar.call(this, fn);
      await provedor.auth().criarSenhaPorCodigo(codigo, SEGUNDA);
      return lido;
    });

    const atrasado = abrirNavegador();
    expect(await codigoDoErro(provedor.auth(atrasado).entrar({ email, senha: PRIMEIRA }))).toBe("INVALIDO");
    expect([...atrasado.cookies]).toEqual([]);
  });

  it("alterações simultâneas não se perdem", async () => {
    const emails = Array.from({ length: 20 }, provedor.emailNovo);
    await Promise.all(emails.map((email) => provedor.auth().cadastrar({ nome: "Ana", email })));
    const { contas } = JSON.parse(await lerArquivo());
    expect(contas.map(({ email }: { email: string }) => email).sort()).toEqual([...emails].sort());
  });

  it("se a gravação falhar, o código e a senha continuam como estavam, e ninguém entra", async () => {
    const { email, navegador } = await entrarComConta();
    await provedor.auth().pedirRecuperacao(email);
    const codigo = (await provedor.codigoEnviado(email))!;
    const antes = await lerArquivo();
    const gravar = vi
      .spyOn(ContasEmArquivo.prototype as unknown as { gravar: () => Promise<void> }, "gravar")
      .mockRejectedValueOnce(new Error("disco cheio"));

    const novo = abrirNavegador();
    await expect(provedor.auth(novo).criarSenhaPorCodigo(codigo, SEGUNDA)).rejects.toThrow("disco cheio");
    gravar.mockRestore();
    expect(await lerArquivo()).toBe(antes);
    expect([...novo.cookies]).toEqual([]);
    expect(await provedor.auth(navegador).getCurrentUser()).not.toBeNull();
    await provedor.auth().criarSenhaPorCodigo(codigo, SEGUNDA);
  });
});

describe("AuthSupabase, contra um serviço imitado", () => {
  let provedor: Awaited<ReturnType<typeof provedorSupabaseImitado>>;
  const registros = vi.spyOn(console, "error").mockImplementation(() => undefined);
  beforeEach(async () => {
    provedor = await provedorSupabaseImitado();
    registros.mockClear();
  });
  afterEach(() => provedor.encerrar());
  afterAll(() => registros.mockRestore());

  it("o cadastro aberto não envia senha ao provedor nem pede que ele confirme o e-mail", async () => {
    await provedor.auth().cadastrar({ nome: "Ana", email: provedor.emailNovo() });
    const criacao = provedor.gotrue.chamadas.find(({ rota }) => rota === "POST /admin/users")!;
    expect(Object.keys(criacao.corpo).sort()).toEqual(["email", "user_metadata"]);
  });

  it.each(["over_email_send_rate_limit", "unexpected_failure"])(
    "falha no envio (%s) não aparece para quem pediu, e o registro não traz o e-mail",
    async (code) => {
      const email = provedor.emailNovo();
      await provedor.auth().cadastrar({ nome: "Ana", email });
      for (const pedir of [
        () => provedor.auth().pedirRecuperacao(email),
        () => provedor.auth().cadastrar({ nome: "Ana", email }),
      ]) {
        registros.mockClear();
        provedor.gotrue.falhar("POST /recover", 429, code);
        await expect(pedir()).resolves.toBeUndefined();
        expect(registros).toHaveBeenCalledOnce();
        expect(registros.mock.calls[0]).toEqual([expect.stringContaining(code)]);
        expect(String(registros.mock.calls[0])).not.toContain(email);
      }
    },
  );

  it("informa o IP de quem acessa em toda chamada, e não inventa um quando não o conhece", async () => {
    const email = provedor.emailNovo();
    const navegador = abrirNavegador({ ip: "203.0.113.7" });
    const auth = provedor.auth(navegador);
    await auth.cadastrar({ nome: "Ana", email });
    await auth.criarSenhaPorCodigo((await provedor.codigoEnviado(email))!, PRIMEIRA);
    await auth.entrar({ email, senha: PRIMEIRA });
    await auth.getCurrentUser();
    await auth.sair();
    for (const { rota, cabecalhos } of provedor.gotrue.chamadas) {
      expect(cabecalhos["sb-forwarded-for"], rota).toBe("203.0.113.7");
    }

    provedor.gotrue.chamadas.length = 0;
    await provedor.auth().pedirRecuperacao(email);
    expect(provedor.gotrue.chamadas[0].cabecalhos).not.toHaveProperty("sb-forwarded-for");
  });

  it("limite de tentativas vira um aviso, e provedor fora do ar não passa por sessão encerrada", async () => {
    const email = provedor.emailNovo();
    const navegador = abrirNavegador();
    await provedor.auth().criarConta({ nome: "Ana", email, senha: PRIMEIRA });
    provedor.gotrue.falhar("POST /token?grant_type=password", 429, "over_request_rate_limit");
    expect(await erroDe(provedor.auth(navegador).entrar({ email, senha: PRIMEIRA }))).toMatchObject({
      codigo: "INVALIDO",
      mensagem: expect.stringContaining("Muitas tentativas"),
    });

    await provedor.auth(navegador).entrar({ email, senha: PRIMEIRA });
    provedor.gotrue.falhar("GET /user", 503, "unexpected_failure");
    await expect(provedor.auth(navegador).getCurrentUser()).rejects.toThrow("ler a sessão");
  });

  it("repetir a senha que já valia conclui a recuperação", async () => {
    const email = provedor.emailNovo();
    await provedor.auth().criarConta({ nome: "Ana", email, senha: PRIMEIRA });
    const anterior = abrirNavegador();
    await provedor.auth(anterior).entrar({ email, senha: PRIMEIRA });
    await provedor.auth().pedirRecuperacao(email);

    await provedor.auth().criarSenhaPorCodigo((await provedor.codigoEnviado(email))!, PRIMEIRA);
    expect(await provedor.auth(anterior).getCurrentUser()).toBeNull();
  });

  it("senha que o provedor acha fraca volta no campo, e o link gasto é avisado", async () => {
    const email = provedor.emailNovo();
    await provedor.auth().cadastrar({ nome: "Ana", email });
    const navegador = abrirNavegador();
    const codigo = (await provedor.codigoEnviado(email))!;
    provedor.gotrue.falhar("PUT /user", 422, "weak_password");
    expect(await erroDe(provedor.auth(navegador).criarSenhaPorCodigo(codigo, PRIMEIRA))).toEqual({
      codigo: "INVALIDO",
      campo: "senha",
      mensagem: expect.stringMatching(/fácil de adivinhar.*link já foi usado.*Peça um novo/),
    });
    expect([...navegador.cookies]).toEqual([]);
    expect(await codigoDoErro(provedor.auth().entrar({ email, senha: PRIMEIRA }))).toBe("INVALIDO");

    await provedor.auth().pedirRecuperacao(email);
    await provedor.auth(navegador).criarSenhaPorCodigo((await provedor.codigoEnviado(email))!, PRIMEIRA);
    provedor.gotrue.falhar("PUT /user", 422, "weak_password");
    const troca = provedor.auth(navegador).alterarSenha({ senhaAtual: PRIMEIRA, novaSenha: SEGUNDA });
    expect(await erroDe(troca)).toEqual({
      codigo: "INVALIDO",
      campo: "novaSenha",
      mensagem: "Escolha uma senha mais difícil de adivinhar.",
    });
    await expect(provedor.auth().entrar({ email, senha: PRIMEIRA })).resolves.toMatchObject({ email });
  });

  it("o proxy renova a sessão vencida e manda os cabeçalhos contra cache", async () => {
    const email = provedor.emailNovo();
    await provedor.auth().criarConta({ nome: "Ana", email, senha: PRIMEIRA });
    const navegador = abrirNavegador();
    await provedor.auth(navegador).entrar({ email, senha: PRIMEIRA });
    const antes = new Map(navegador.cookies);
    const gravar = vi.spyOn(navegador.requisicao.cookies, "gravar");

    await provedor.auth(navegador).renovarSessao();
    expect(gravar).not.toHaveBeenCalled();

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 2 * 60 * 60 * 1000 });
    try {
      await provedor.auth(navegador).renovarSessao();
    } finally {
      vi.useRealTimers();
    }
    expect(new Map(navegador.cookies)).not.toEqual(antes);
    expect(gravar.mock.calls[0][1]).toMatchObject({ "Cache-Control": expect.stringContaining("no-store") });
    expect(await provedor.auth(navegador).getCurrentUser()).toMatchObject({ email });
  });
});

describe("trava da pasta local", () => {
  let pasta: string;
  beforeEach(async () => {
    pasta = await mkdtemp(join(tmpdir(), "cde-trava-"));
  });
  afterEach(async () => {
    liberarPastaLocal(pasta);
    await rm(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it("outro processo é recusado enquanto o primeiro vive, e aceito depois que ele é morto à força", async () => {
    const dono = spawn(
      process.execPath,
      ["--import", "tsx", "tests/integration/apoio/processo-do-banco.mts", pasta],
      { stdio: ["ignore", "ignore", "inherit", "ipc"] },
    );
    await once(dono, "message");
    try {
      await expect(travarPastaLocal(pasta)).rejects.toThrow(PastaLocalEmUso);

      const semear = spawn(process.execPath, ["--import", "tsx", "src/infra/scripts/semear.mts"], {
        env: { ...process.env, APP_RUNTIME: "local", APP_LOCAL_DIR: pasta },
      });
      let saida = "";
      semear.stderr.on("data", (parte) => (saida += parte));
      const [codigo] = await once(semear, "close");
      expect(codigo).toBe(1);
      expect(saida).toContain("em uso por outro processo do CDE");
      expect(saida).not.toContain("    at ");
    } finally {
      const fim = once(dono, "exit");
      dono.kill("SIGKILL");
      await fim;
    }
    await expect(travarPastaLocal(pasta)).resolves.toBeUndefined();
  });

  it("no mesmo processo, travar de novo não faz nada, nem com o módulo recarregado", async () => {
    await Promise.all([travarPastaLocal(pasta), travarPastaLocal(pasta)]);
    vi.resetModules();
    const recarregado = await import("@/infra/local/trava-da-pasta");
    expect(recarregado.travarPastaLocal).not.toBe(travarPastaLocal);
    await expect(recarregado.travarPastaLocal(pasta)).resolves.toBeUndefined();
  });
});

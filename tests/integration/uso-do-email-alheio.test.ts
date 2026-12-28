import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Email } from "@/core/domain/usuario";
import {
  confirmarConta,
  criarContaPorConvite,
  entrarNaConta,
  entrarPorConvite,
  type ContextoDeConta,
} from "@/core/use-cases/entrar-na-conta";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { AGORA, codigoDoErro } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { abrirNavegador, type Navegador } from "./apoio/navegador";
import { provedorLocal, provedorSupabaseImitado, type ProvedorDeTeste } from "./apoio/provedores-de-auth";

const { cenario, consultar, fotografar, unitOfWork } = usarBancoDeTeste();

const SENHA_DA_ANA = "a senha que a Ana escolheu";
const SENHA_DE_OUTREM = "a senha de outra pessoa";

/** Os fluxos completos, como as actions os executam (C56). O caso (c), no serviço real, fica com o C52. */
describe.each([
  ["local", provedorLocal],
  ["Supabase imitado", provedorSupabaseImitado],
])("uso do e-mail alheio, com o provedor %s (C56)", (_, abrirProvedor) => {
  let provedor: ProvedorDeTeste;
  let ana: Navegador;
  let outrem: Navegador;
  let email: Email;

  beforeAll(async () => {
    provedor = await abrirProvedor();
  });
  afterAll(() => provedor.encerrar());

  const conta = (navegador: Navegador): ContextoDeConta => ({
    auth: provedor.auth(navegador),
    unitOfWork,
    agora: AGORA,
  });

  /** Nulo se a pessoa não estiver em sessão. */
  async function projetosDe(navegador: Navegador): Promise<string[] | null> {
    const atual = await provedor.auth(navegador).getCurrentUser();
    if (!atual) return null;
    const { projetos } = await listarMeusProjetos({ unitOfWork, agora: AGORA, identidade: atual.identidade });
    return projetos.map(({ projeto }) => projeto.codigo);
  }

  const tentarEntrar = (senha: string) => codigoDoErro(entrarNaConta(conta(abrirNavegador()), { email, senha }));

  async function convidarAnaParaRia() {
    ana = abrirNavegador();
    outrem = abrirNavegador();
    email = provedor.emailNovo();
    await cenario.convidar(await cenario.projeto("RIA"), email, "OBRA");
  }

  async function anaCriaASenha() {
    const { auth } = conta(ana);
    await auth.cadastrar({ nome: "Ana", email });
    await confirmarConta(conta(ana), { codigo: (await provedor.codigoEnviado(email))!, senha: SENHA_DA_ANA });
  }

  it("(a) pelo cadastro aberto, a outra pessoa nunca entra, e a Ana recebe a conta e o projeto", async () => {
    await convidarAnaParaRia();
    await provedor.auth(outrem).cadastrar({ nome: "Outra pessoa", email });

    // Ela sabe que a conta existe, mas não tem o código nem outra forma de criar a senha (C36).
    expect(await tentarEntrar(SENHA_DE_OUTREM)).toBe("INVALIDO");
    expect(await tentarEntrar("")).toBe("INVALIDO");
    expect(await codigoDoErro(confirmarConta(conta(outrem), { codigo: "x", senha: SENHA_DE_OUTREM }))).toBe("INVALIDO");
    expect(await projetosDe(outrem)).toBeNull();
    expect(await consultar("SELECT 1 FROM cde.membro m JOIN cde.usuario u ON u.id = m.usuario_id WHERE u.email = $1", [email])).toEqual([]);

    await anaCriaASenha();

    expect(await projetosDe(ana)).toEqual(["RIA"]);
    expect(await projetosDe(outrem)).toBeNull();
    expect(await tentarEntrar(SENHA_DE_OUTREM)).toBe("INVALIDO");
    expect(await tentarEntrar(SENHA_DA_ANA)).toBeNull();
  });

  it("(b) pelo link de convite de outro projeto, a senha e as sessões da outra pessoa deixam de valer", async () => {
    await convidarAnaParaRia();
    const { token } = await cenario.convidar(await cenario.projeto("IPE"), email);
    await criarContaPorConvite(conta(outrem), { token: token!, nome: "Outra pessoa", senha: SENHA_DE_OUTREM });
    const outroAparelho = abrirNavegador();
    await entrarNaConta(conta(outroAparelho), { email, senha: SENHA_DE_OUTREM });

    // Dentro da conta, ela só alcança o projeto do link que recebeu (C35).
    expect(await projetosDe(outrem)).toEqual(["IPE"]);
    expect(await projetosDe(outroAparelho)).toEqual(["IPE"]);

    await anaCriaASenha();

    expect(await projetosDe(ana)).toEqual(["IPE", "RIA"]);
    expect(await projetosDe(outrem)).toBeNull();
    expect(await projetosDe(outroAparelho)).toBeNull();
    expect(await tentarEntrar(SENHA_DE_OUTREM)).toBe("INVALIDO");
    expect(await tentarEntrar(SENHA_DA_ANA)).toBeNull();
  });

  it("o convite da Ana não serve para criar outra conta com o e-mail já ocupado", async () => {
    await convidarAnaParaRia();
    await provedor.auth(outrem).cadastrar({ nome: "Outra pessoa", email });
    const { token } = await cenario.convidar(await cenario.projeto("IPE"), email);
    const antes = await fotografar();

    const criar = criarContaPorConvite(conta(ana), { token: token!, nome: "Ana", senha: SENHA_DA_ANA });
    expect(await codigoDoErro(criar)).toBe("CONFLITO");
    expect(await codigoDoErro(entrarPorConvite(conta(ana), { token: token!, senha: SENHA_DA_ANA }))).toBe("INVALIDO");
    expect(await fotografar()).toEqual(antes);
  });
});

describe("cadastro direto no Supabase, com senha própria (C56, caso c, imitado)", () => {
  it("a senha de quem se cadastrou não sobrevive à da Ana, mesmo que o provedor a tenha confirmado", async () => {
    const provedor = await provedorSupabaseImitado();
    try {
      const email = provedor.emailNovo();
      await cenario.convidar(await cenario.projeto("RIA"), email);
      await fetch(`${provedor.gotrue.url}/auth/v1/signup`, {
        method: "POST",
        body: JSON.stringify({ email, password: SENHA_DE_OUTREM }),
      });
      const entrar = (navegador: Navegador, senha: string) =>
        entrarNaConta({ auth: provedor.auth(navegador), unitOfWork, agora: AGORA }, { email, senha });
      expect(await codigoDoErro(entrar(abrirNavegador(), SENHA_DE_OUTREM))).toBe("INVALIDO");

      // Como se a Ana tivesse clicado no e-mail padrão do Supabase.
      provedor.gotrue.contas.get(email)!.confirmada = true;
      const outrem = abrirNavegador();
      expect((await entrar(outrem, SENHA_DE_OUTREM)).emailConfirmadoEm).toBeNull();

      const ana = provedor.auth();
      await ana.cadastrar({ nome: "Ana", email });
      const codigo = (await provedor.codigoEnviado(email))!;
      const usuario = await confirmarConta({ auth: ana, unitOfWork, agora: AGORA }, { codigo, senha: SENHA_DA_ANA });

      expect(usuario.emailConfirmadoEm).toEqual(AGORA);
      expect(await provedor.auth(outrem).getCurrentUser()).toBeNull();
      expect(await codigoDoErro(entrar(abrirNavegador(), SENHA_DE_OUTREM))).toBe("INVALIDO");
    } finally {
      await provedor.encerrar();
    }
  });
});

describe("falha no meio da criação da senha", () => {
  it.each([
    ["conferir o código", "POST /verify"],
    ["trocar a senha", "PUT /user"],
    ["encerrar as outras sessões", "POST /logout?scope=others"],
    ["abrir a sessão", "GET /user"],
  ])("ao %s, o e-mail não fica confirmado e ninguém entra no projeto", async (_, rota) => {
    const provedor = await provedorSupabaseImitado();
    try {
      const email = provedor.emailNovo();
      await cenario.convidar(await cenario.projeto("RIA"), email);
      const { token } = await cenario.convidar(await cenario.projeto("IPE"), email);
      const contexto = { unitOfWork, agora: AGORA };
      const dados = { token: token!, nome: "Outra pessoa", senha: SENHA_DE_OUTREM };
      await criarContaPorConvite({ ...contexto, auth: provedor.auth() }, dados);
      const antes = await fotografar();

      const navegador = abrirNavegador();
      const auth = provedor.auth(navegador);
      await auth.pedirRecuperacao(email);
      const codigo = (await provedor.codigoEnviado(email))!;
      provedor.gotrue.falhar(rota, 500, "unexpected_failure");

      await expect(confirmarConta({ ...contexto, auth }, { codigo, senha: SENHA_DA_ANA })).rejects.toThrow(
        /^Falha no Supabase Auth/,
      );
      expect(await fotografar()).toEqual(antes);
      expect([...navegador.cookies]).toEqual([]);
    } finally {
      await provedor.encerrar();
    }
  });

  it("a senha recusada como fraca também não confirma o e-mail nem abre a sessão", async () => {
    const provedor = await provedorSupabaseImitado();
    try {
      const email = provedor.emailNovo();
      await cenario.convidar(await cenario.projeto("RIA"), email);
      const navegador = abrirNavegador();
      const auth = provedor.auth(navegador);
      await auth.cadastrar({ nome: "Ana", email });
      const codigo = (await provedor.codigoEnviado(email))!;
      const antes = await fotografar();
      provedor.gotrue.falhar("PUT /user", 422, "weak_password");

      const criar = confirmarConta({ unitOfWork, agora: AGORA, auth }, { codigo, senha: SENHA_DA_ANA });
      expect(await codigoDoErro(criar)).toBe("INVALIDO");
      expect(await fotografar()).toEqual(antes);
      expect([...navegador.cookies]).toEqual([]);
    } finally {
      await provedor.encerrar();
    }
  });
});

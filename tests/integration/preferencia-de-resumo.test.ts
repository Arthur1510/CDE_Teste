import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/pglite";
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { criarContaDoConvite } from "@/app/(conta)/actions";
import { convidarMembro } from "@/app/(sessao)/p/[projetoId]/configuracoes/actions";
import { alterarPerfil, alterarResumoPorEmail } from "@/app/(sessao)/perfil/actions";
import PaginaDePerfil from "@/app/(sessao)/perfil/page";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { alterarPerfil as alterarNome, alterarResumoPorEmail as alterarResumo } from "@/core/use-cases/alterar-perfil";
import { consultarPerfil } from "@/core/use-cases/consultar-perfil";
import { listarAvisos } from "@/core/use-cases/listar-avisos";
import { pedirAprovacao } from "@/core/use-cases/pedir-aprovacao";
import { encerrarContainer } from "@/infra/container";
import { abrirBancoLocal } from "@/infra/db/conexao-local";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { AGORA, criarCenario, type Cenario, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { gravarDocumento } from "./apoio/documentos";
import type { Navegador } from "./apoio/navegador";
import { terminarOQueFicouParaDepois, usarNavegador } from "./apoio/next-de-teste";
import { provedorLocal } from "./apoio/provedores-de-auth";

vi.mock("next/headers", async () => (await import("./apoio/next-de-teste")).nextHeaders);
vi.mock("next/server", async () => (await import("./apoio/next-de-teste")).nextServer);
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}));

const FEITO = { ok: true, dados: undefined };

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let banco: Awaited<ReturnType<typeof abrirBancoLocal>>;
let unitOfWork: ReturnType<typeof criarUnitOfWork>;
let cenario: Cenario;
let projeto: MontagemDeProjeto;
let projetista: Pessoa;

beforeAll(async () => {
  provedor = await provedorLocal();
  for (const [nome, valor] of Object.entries({ APP_RUNTIME: "local", APP_LOCAL_DIR: provedor.pasta, VERCEL: "", VERCEL_ENV: "" })) {
    vi.stubEnv(nome, valor);
  }
  banco = await abrirBancoLocal(provedor.pasta);
  unitOfWork = criarUnitOfWork(drizzle(banco));
  cenario = criarCenario(unitOfWork);
  projeto = await cenario.projeto("RIA");
  const equipe = (await cenario.equipe(projeto, "Arquitetura", ["ARQ"])).id;
  projetista = await cenario.membro(projeto, "pedro", "PROJETISTA", equipe);
});
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

interface QuemEntrou extends Pessoa {
  readonly navegador: Navegador;
}

/** Cria a conta pelo link, sem confirmar o e-mail. */
async function entrar(nome: string, em = projeto): Promise<QuemEntrou> {
  const email = provedor.emailNovo();
  const { token } = await cenario.convidar(em, email, "COORDENADOR");
  const navegador = usarNavegador();
  expect((await criarContaDoConvite({ token: token!, nome, senha: "senha de quem entrou" })).ok).toBe(true);
  await terminarOQueFicouParaDepois();
  const usuario = (await unitOfWork.run(({ usuarios }) => usuarios.porEmail(email)))!;
  return { usuario, email, navegador, em: (agora = AGORA) => ({ unitOfWork, identidade: usuario.identidade, agora }) };
}

const gravadoDe = async ({ usuario }: Pessoa) =>
  (
    await banco.query<{ nome: string; email: string; resumo_por_email: boolean }>(
      "SELECT nome, email, resumo_por_email FROM cde.usuario WHERE id = $1",
      [usuario.id],
    )
  ).rows[0];

const todosOsUsuarios = async () => (await banco.query("SELECT * FROM cde.usuario ORDER BY id")).rows;

async function mensagensPara({ email }: Pessoa): Promise<string[]> {
  const pasta = join(provedor.pasta, "emails");
  const nomes = await readdir(pasta).catch(() => []);
  const textos = await Promise.all(nomes.sort().map((nome) => readFile(join(pasta, nome), "utf8")));
  return textos.filter((texto) => texto.startsWith(`Para: ${email}\n`));
}

async function opcaoNaPagina({ navegador }: QuemEntrou) {
  usarNavegador(navegador);
  const { prelude } = await prerender((await PaginaDePerfil()) as ReactNode);
  const html = await new Response(prelude).text();
  const [opcao] = /<input[^>]*type="checkbox"[^>]*>/.exec(html)!;
  return /\schecked\b/.test(opcao);
}

const escolher = ({ navegador }: QuemEntrou, entrada: unknown) => {
  usarNavegador(navegador);
  return alterarResumoPorEmail(entrada as { resumoPorEmail: boolean });
};

describe("a preferência do resumo (C46)", () => {
  it("nasce ligada; desligar e ligar de novo ficam gravados e aparecem em Meu perfil", async () => {
    const ana = await entrar("Ana");
    expect(await opcaoNaPagina(ana)).toBe(true);
    for (const resumoPorEmail of [false, false, true]) {
      expect(await escolher(ana, { resumoPorEmail })).toEqual(FEITO);
      expect(await gravadoDe(ana)).toEqual({ nome: "Ana", email: ana.email, resumo_por_email: resumoPorEmail });
      expect(await consultarPerfil(ana.em())).toEqual({ nome: "Ana", email: ana.email, resumoPorEmail });
      expect(await opcaoNaPagina(ana)).toBe(resumoPorEmail);
    }
  });

  it("salvar o nome não mexe na preferência, nem ao mesmo tempo que ela", async () => {
    const ana = await entrar("Ana");
    expect(await escolher(ana, { resumoPorEmail: false })).toEqual(FEITO);
    usarNavegador(ana.navegador);
    expect(await alterarPerfil({ nome: "Ana Lima" })).toEqual(FEITO);
    expect(await gravadoDe(ana)).toMatchObject({ nome: "Ana Lima", resumo_por_email: false });

    await Promise.all([alterarResumo(ana.em(), { resumoPorEmail: true }), alterarNome(ana.em(), { nome: "Ana Souza" })]);
    expect(await gravadoDe(ana)).toMatchObject({ nome: "Ana Souza", resumo_por_email: true });
    await Promise.all([alterarNome(ana.em(), { nome: "Ana Dias" }), alterarResumo(ana.em(), { resumoPorEmail: false })]);
    expect(await gravadoDe(ana)).toMatchObject({ nome: "Ana Dias", resumo_por_email: false });
  });

  it("só alcança a própria pessoa, mesmo com o identificador de outra nos dados", async () => {
    const [ana, bia] = [await entrar("Ana"), await entrar("Bia")];
    const { id, identidade } = bia.usuario;
    const daBia = { id, usuarioId: id, identidade, identidadeExterna: identidade, email: bia.email };
    const outros = async () => (await todosOsUsuarios()).filter((linha) => (linha as { id: string }).id !== ana.usuario.id);
    const antes = await outros();
    expect(await escolher(ana, { ...daBia, resumoPorEmail: false })).toEqual(FEITO);
    expect(await gravadoDe(ana)).toEqual({ nome: "Ana", email: ana.email, resumo_por_email: false });
    expect(await outros()).toEqual(antes);
  });

  it("sem sessão responde NAO_AUTENTICADO, e o que não é sim ou não, INVALIDO; nada é gravado", async () => {
    const ana = await entrar("Ana");
    const antes = await todosOsUsuarios();
    usarNavegador();
    expect(await alterarResumoPorEmail({ resumoPorEmail: false })).toMatchObject({ ok: false, erro: { codigo: "NAO_AUTENTICADO" } });
    for (const entrada of [{}, { resumoPorEmail: "false" }, { resumoPorEmail: null }, { resumoPorEmail: 0 }]) {
      expect(await escolher(ana, entrada)).toMatchObject({ ok: false, erro: { codigo: "INVALIDO", campo: "resumoPorEmail" } });
    }
    expect(await todosOsUsuarios()).toEqual(antes);
  });

  it("com o resumo desligado, a pessoa continua avisada, com a mesma lista e o mesmo contador de quem o recebe", async () => {
    const [desligou, recebe] = [await entrar("Ana"), await entrar("Bia")];
    expect(await escolher(desligou, { resumoPorEmail: false })).toEqual(FEITO);
    const { documento, revisoes } = await gravarDocumento(unitOfWork, {
      projetoId: projeto.id,
      disciplinaId: projeto.disciplinas.ARQ,
      autorId: projetista.usuario.id,
      chavePrancha: "F001",
      revisoes: [{ estado: "WIP", codigo: "RIA-F001", titulo: "Térreo" }],
    });
    await pedirAprovacao(projetista.em(), {
      projetoId: projeto.id,
      documentoId: documento.id,
      numero: revisoes[0].numero,
      versao: 1,
    });

    const vistoPor = async (pessoa: Pessoa) => ({
      naoLidos: (await abrirProjeto(pessoa.em(), { projetoId: projeto.id })).avisosNaoLidos,
      textos: (await listarAvisos(pessoa.em(), { projetoId: projeto.id, parametros: {} })).avisos.map(({ texto }) => texto),
    });
    const visto = await vistoPor(desligou);
    expect(visto).toEqual({ naoLidos: 1, textos: [expect.any(String)] });
    expect(visto).toEqual(await vistoPor(recebe));
  });

  it("o convite chega mesmo com o resumo desligado: o aviso de inclusão a quem confirmou o e-mail, e o link a quem não", async () => {
    const outro = await cenario.projeto("OUT");
    const coordenadora = await entrar("Carla", outro);
    const [confirmada, semConfirmar] = [await entrar("Ana"), await entrar("Bia")];
    await banco.query("UPDATE cde.usuario SET email_confirmado_em = now() WHERE id = $1", [confirmada.usuario.id]);
    for (const pessoa of [confirmada, semConfirmar]) {
      expect(await escolher(pessoa, { resumoPorEmail: false })).toEqual(FEITO);
      expect(await mensagensPara(pessoa)).toEqual([]);
    }

    const convidar = async ({ email }: Pessoa) => {
      usarNavegador(coordenadora.navegador);
      const resultado = await convidarMembro({ projetoId: outro.id, email, papel: "LEITOR" });
      if (!resultado.ok) throw new Error(resultado.erro.mensagem);
      return resultado.dados;
    };
    expect(await convidar(confirmada)).toMatchObject({ link: null, emailEnviado: true });
    expect(await mensagensPara(confirmada)).toEqual([expect.stringContaining("Assunto: CDE: você entrou no projeto Projeto OUT\n")]);

    const { link, emailEnviado } = await convidar(semConfirmar);
    expect({ link, emailEnviado }).toEqual({ link: expect.stringContaining("/convite/"), emailEnviado: true });
    expect(await mensagensPara(semConfirmar)).toEqual([expect.stringContaining(`${link}\n`)]);
    for (const pessoa of [confirmada, semConfirmar]) expect((await gravadoDe(pessoa)).resumo_por_email).toBe(false);
  });
});

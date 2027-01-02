import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { inspect } from "node:util";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { criarContaDoConvite, entrar } from "@/app/(conta)/actions";
import { convidarMembro, renovarConvite } from "@/app/(sessao)/p/[projetoId]/configuracoes/actions";
import { criarProjeto } from "@/app/(sessao)/projetos/actions";
import { entregarConvite } from "@/app/_servidor/link-do-convite";
import { lerRequisicao } from "@/app/_servidor/requisicao";
import type { Sessao } from "@/app/_servidor/sessao";
import type { ConviteEntregue } from "@/components/domain/LinkDoConvite";
import { formatarDataHora } from "@/components/lib/data-hora";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { lerEmail } from "@/core/domain/usuario";
import { PRAZO_DO_ENVIO_EM_MS } from "@/core/use-cases/enviar-convite";
import { EmailSmtp } from "@/infra/cloud/email-smtp";
import { criarContainer, encerrarContainer } from "@/infra/container";
import { abrirBancoLocal } from "@/infra/db/conexao-local";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { EmailLocal } from "@/infra/local/email-local";
import { criarCenario, type Cenario, type MontagemDeProjeto } from "../apoio/cenario";
import type { Navegador } from "./apoio/navegador";
import { terminarOQueFicouParaDepois, usarNavegador } from "./apoio/next-de-teste";
import { provedorLocal } from "./apoio/provedores-de-auth";

const cabecalhos = vi.hoisted(() => ({ daRequisicao: {} as Record<string, string> }));
vi.mock("next/headers", async () => ({
  ...(await import("./apoio/next-de-teste")).nextHeaders,
  headers: async () => new Headers({ host: "localhost:3000", ...cabecalhos.daRequisicao }),
}));
vi.mock("next/server", async () => (await import("./apoio/next-de-teste")).nextServer);

const SITE = "https://cde.exemplo.com.br";
const NUVEM = {
  APP_RUNTIME: "cloud",
  DATABASE_URL: "postgresql://usuario:senha@127.0.0.1:1/postgres",
  SUPABASE_URL: "https://projeto.invalid",
  SUPABASE_SECRET_KEY: "sb_secret_de-teste",
  EMAIL_SMTP_USUARIO: "sistema@exemplo.com",
  EMAIL_SMTP_SENHA: "senha-de-aplicativo",
};
const SENHA = "senha de quem entrou";
const NOME_COM_HTML = `<img src=x onerror="alert(1)"> & 'Ipê'`;

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let ambiente: Record<string, string>;
let banco: Awaited<ReturnType<typeof abrirBancoLocal>>;
let cenario: Cenario;
let projeto: MontagemDeProjeto;
let administrador: { navegador: Navegador; email: string };
let coordenador: Navegador;

beforeAll(async () => {
  provedor = await provedorLocal();
  ambiente = { APP_RUNTIME: "local", APP_LOCAL_DIR: provedor.pasta, APP_URL: SITE, VERCEL: "", VERCEL_ENV: "" };
  definirAmbiente(ambiente);
  banco = await abrirBancoLocal(provedor.pasta);
  cenario = criarCenario(criarUnitOfWork(drizzle(banco)));
  projeto = await cenario.projeto("RIA");

  const email = provedor.emailNovo();
  await provedor.auth().criarConta({ nome: "Alice", email, senha: SENHA });
  administrador = { navegador: usarNavegador(), email };
  expect((await entrar({ email, senha: SENHA })).ok).toBe(true);
  await banco.query("UPDATE cde.usuario SET admin_geral = true, email_confirmado_em = now() WHERE email = $1", [email]);

  const { token } = await cenario.convidar(projeto, provedor.emailNovo(), "COORDENADOR");
  coordenador = usarNavegador();
  expect((await criarContaDoConvite({ token: token!, nome: "Carla", senha: SENHA })).ok).toBe(true);
});
beforeEach(() => void usarNavegador(coordenador));
afterEach(async () => {
  await terminarOQueFicouParaDepois();
  vi.useRealTimers();
  vi.restoreAllMocks();
  cabecalhos.daRequisicao = {};
});
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

/** As gravadas em `.local/emails`, da mais antiga à mais nova. */
async function mensagensPara(email: string): Promise<string[]> {
  const pasta = join(provedor.pasta, "emails");
  const nomes = await readdir(pasta).catch(() => []);
  const textos = await Promise.all(nomes.sort().map((nome) => readFile(join(pasta, nome), "utf8")));
  return textos.filter((texto) => texto.startsWith(`Para: ${email}\n`));
}
const todasAsMensagens = () => readdir(join(provedor.pasta, "emails")).catch(() => []);

function exigir<T>(resultado: ResultadoDaAction<T>): T {
  if (!resultado.ok) throw new Error(resultado.erro.mensagem);
  return resultado.dados;
}

const convidar = async (email: string, papel = "OBRA") =>
  exigir(await convidarMembro({ projetoId: projeto.id, email, papel }));

const conviteDe = async (email: string) => {
  const { rows } = await banco.query<{ id: string; valido_ate: Date; situacao: string }>(
    "SELECT id, valido_ate, situacao FROM cde.convite WHERE email = $1",
    [email],
  );
  return rows[0];
};

const renovar = async (email: string) =>
  exigir(await renovarConvite({ projetoId: projeto.id, conviteId: (await conviteDe(email)).id }));

const definirAmbiente = (variaveis: Record<string, string>) => {
  for (const [nome, valor] of Object.entries(variaveis)) vi.stubEnv(nome, valor);
};

let projetosCriados = 0;
async function criarComCoordenador(emailDoCoordenador: string, nome = "Edifício Aroeira") {
  usarNavegador(administrador.navegador);
  const codigo = `AR${(projetosCriados += 1)}`;
  return { codigo, entregue: exigir(await criarProjeto({ codigo, nome, emailDoCoordenador })) };
}

const contaConfirmada = async () => (await cenario.conta(`conta-${randomUUID()}`)).email;
const tokenDe = ({ link }: ConviteEntregue) => link!.split("/").at(-1)!;
const ENDERECOS = /https?:\/\/[^\s"<]+/g;

/** As quatro formas de um convite chegar a alguém, cada uma a um endereço novo. */
const CASOS: [string, () => Promise<ConviteEntregue>][] = [
  ["convidar membro", () => convidar(provedor.emailNovo())],
  [
    "gerar novo link",
    async () => {
      const email = provedor.emailNovo();
      await cenario.convidar(projeto, email);
      return renovar(email);
    },
  ],
  ["indicar o primeiro coordenador", async () => (await criarComCoordenador(provedor.emailNovo())).entregue],
  ["incluir quem já tem conta", async () => convidar(await contaConfirmada())],
];
const COM_LINK = CASOS.slice(0, 3);

describe("o e-mail do convite (C34)", () => {
  async function conferirConvite(entregue: ConviteEntregue, esperado: { projeto: string; papel: string }, quantas = 1) {
    expect(entregue).toEqual({
      email: expect.any(String),
      link: expect.stringMatching(/^https:\/\/cde\.exemplo\.com\.br\/convite\/[\w-]{43}$/),
      validadeEmDias: 7,
      emailEnviado: true,
    });
    const mensagens = await mensagensPara(entregue.email);
    expect(mensagens).toHaveLength(quantas);
    const mensagem = mensagens.at(-1)!;
    expect(mensagem).toContain(esperado.projeto);
    expect(mensagem).toContain(`O seu papel: ${esperado.papel}.`);
    for (const parte of formatarDataHora((await conviteDe(entregue.email)).valido_ate).split(" ")) {
      expect(mensagem).toContain(parte);
    }
    expect(mensagem.match(ENDERECOS)).toEqual([entregue.link]);
  }

  it("convidar envia projeto, papel, validade e o link que está na tela", async () => {
    const entregue = await convidar(provedor.emailNovo());
    await conferirConvite(entregue, { projeto: "Projeto RIA (RIA)", papel: "Obra" });
  });

  it("gerar novo link envia o novo, que é o único a valer", async () => {
    const primeiro = await convidar(provedor.emailNovo(), "LEITOR");
    // Sem isto, as duas validades cairiam no mesmo minuto, e a do link antigo no e-mail passaria despercebida.
    await banco.query("UPDATE cde.convite SET valido_ate = valido_ate - interval '3 days' WHERE email = $1", [primeiro.email]);
    const segundo = await renovar(primeiro.email);
    expect(segundo.link).not.toBe(primeiro.link);
    await conferirConvite(segundo, { projeto: "Projeto RIA (RIA)", papel: "Leitor" }, 2);

    usarNavegador();
    expect((await criarContaDoConvite({ token: tokenDe(primeiro), nome: "Olga", senha: SENHA })).ok).toBe(false);
    expect((await criarContaDoConvite({ token: tokenDe(segundo), nome: "Olga", senha: SENHA })).ok).toBe(true);
  });

  it("indicar o primeiro coordenador o convida", async () => {
    const { codigo, entregue } = await criarComCoordenador(provedor.emailNovo());
    await conferirConvite(entregue, { projeto: `Edifício Aroeira (${codigo})`, papel: "Coordenador" });
  });

  it("quem já tem conta confirmada entra na hora e é avisado, sem token", async () => {
    const [membro, primeiroCoordenador] = [await contaConfirmada(), await contaConfirmada()];
    const entregues = [
      { entregue: await convidar(membro), nome: "Projeto RIA (RIA)", papel: "Obra", projetoId: projeto.id },
    ];
    const { codigo, entregue } = await criarComCoordenador(primeiroCoordenador);
    const { rows } = await banco.query<{ id: string }>("SELECT id FROM cde.projeto WHERE codigo = $1", [codigo]);
    entregues.push({ entregue, nome: `Edifício Aroeira (${codigo})`, papel: "Coordenador", projetoId: rows[0].id });

    for (const { entregue: dados, nome, papel, projetoId } of entregues) {
      expect(dados).toMatchObject({ link: null, emailEnviado: true });
      const [mensagem, ...outras] = await mensagensPara(dados.email);
      expect(outras).toEqual([]);
      expect(mensagem).toContain(nome);
      expect(mensagem).toContain(`O seu papel: ${papel}.`);
      expect(mensagem.match(ENDERECOS)).toEqual([`${SITE}/p/${projetoId}/documentos`]);
      expect(mensagem).not.toMatch(/\/convite\/|[\w-]{43}/);
    }
  });

  it("o administrador que se inclui não recebe aviso do que acabou de fazer", async () => {
    const { email } = administrador;
    expect((await criarComCoordenador(email)).entregue).toMatchObject({ link: null, emailEnviado: null });
    expect(await convidar(email)).toMatchObject({ link: null, emailEnviado: null });
    expect(await mensagensPara(email)).toEqual([]);
  });
});

describe("falhas (C35)", () => {
  it.each(CASOS)("se o envio falha ao %s, nada se desfaz, e a resposta diz que o e-mail não foi", async (_, convidarAlguem) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(EmailLocal.prototype, "enviar").mockRejectedValue(new Error("535"));
    const entregue = await convidarAlguem();
    expect(entregue.emailEnviado).toBe(false);
    expect(await mensagensPara(entregue.email)).toEqual([]);

    if (!entregue.link) return expect((await conviteDe(entregue.email)).situacao).toBe("ACEITO");
    usarNavegador();
    expect((await criarContaDoConvite({ token: tokenDe(entregue), nome: "Olga", senha: SENHA })).ok).toBe(true);
  });

  it.each(COM_LINK)("aos 10 segundos, %s deixa de esperar o envio", async (_, convidarAlguem) => {
    const registrado = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let falharDepois: (falha: Error) => void = () => {};
    const chamado = new Promise<void>((avisar) => {
      vi.spyOn(EmailLocal.prototype, "enviar").mockImplementation(() => {
        avisar();
        return new Promise((__, rejeitar) => (falharDepois = rejeitar));
      });
    });
    let respondeu = false;
    const resposta = convidarAlguem().finally(() => (respondeu = true));
    await chamado;

    expect(PRAZO_DO_ENVIO_EM_MS).toBe(10_000);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(respondeu).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const entregue = await resposta;
    vi.useRealTimers();
    // Uma falha tardia não pode derrubar o processo: o Vitest acusaria a rejeição sem tratamento.
    falharDepois(new Error("tarde demais"));

    expect(entregue).toMatchObject({ link: expect.stringContaining("/convite/"), emailEnviado: false });
    expect(registrado.mock.calls).toEqual([["O e-mail do convite não foi enviado (prazo esgotado)."]]);
    usarNavegador();
    expect((await criarContaDoConvite({ token: tokenDe(entregue), nome: "Olga", senha: SENHA })).ok).toBe(true);
  });

  it("se a gravação falha, mesmo só no fim da transação, nenhum e-mail sai", async () => {
    const enviar = vi.spyOn(EmailLocal.prototype, "enviar");
    const antes = await todasAsMensagens();
    const email = provedor.emailNovo();
    await cenario.convidar(projeto, email);
    await banco.exec(`
      CREATE FUNCTION cde.falhar_no_fim() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'falha'; END $$;
      CREATE CONSTRAINT TRIGGER falhar_no_fim AFTER INSERT ON cde.evento
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cde.falhar_no_fim();
    `);
    try {
      await expect(renovar(email)).rejects.toThrow(/falha/i);
      await expect(convidar(provedor.emailNovo())).rejects.toThrow(/falha/i);
      await expect(criarComCoordenador(provedor.emailNovo())).rejects.toThrow(/falha/i);
    } finally {
      await banco.exec("DROP FUNCTION cde.falhar_no_fim() CASCADE");
    }
    usarNavegador(coordenador);
    expect(await convidarMembro({ projetoId: projeto.id, email, papel: "OBRA" })).toMatchObject({
      ok: false,
      erro: { codigo: "CONFLITO" },
    });
    expect(enviar).not.toHaveBeenCalled();
    expect(await todasAsMensagens()).toEqual(antes);
  });
});

describe("links, textos e registros (C36)", () => {
  const FORJADOS: Record<string, string>[] = [
    { host: "golpe.exemplo" },
    { host: "golpe.exemplo", "x-forwarded-host": "golpe.exemplo", "x-forwarded-proto": "https" },
  ];

  it.each(CASOS)("com o cabeçalho forjado, %s continua levando ao APP_URL, no e-mail e na tela", async (_, convidarAlguem) => {
    const enviar = vi.spyOn(EmailLocal.prototype, "enviar");
    for (const forjado of FORJADOS) {
      usarNavegador(coordenador);
      cabecalhos.daRequisicao = forjado;
      const entregue = await convidarAlguem();
      const { texto, html } = enviar.mock.lastCall![0];
      const enderecos = [...texto.match(ENDERECOS)!, ...html.match(ENDERECOS)!];
      expect(enderecos.length).toBeGreaterThanOrEqual(2);
      for (const endereco of [...enderecos, entregue.link ?? SITE]) expect(new URL(endereco).origin).toBe(SITE);
      expect(texto + html).not.toContain("golpe");
    }
  });

  const entrada = () => ({
    para: lerEmail("ana@exemplo.com"),
    projeto: { id: projeto.id, codigo: "RIA", nome: "Projeto RIA" },
    papel: "OBRA" as const,
    convite: { token: "x".repeat(43), validoAte: new Date() },
    porSiMesmo: false,
  });

  it.each(FORJADOS)("na configuração de nuvem, os links também levam ao APP_URL, com %j", async (forjado) => {
    const enviar = vi.spyOn(EmailSmtp.prototype, "enviar").mockResolvedValue();
    cabecalhos.daRequisicao = forjado;
    definirAmbiente(NUVEM);
    try {
      const requisicao = await lerRequisicao();
      expect(requisicao.origem).toContain("golpe.exemplo");
      const { correio, validadeDoConviteEmDias } = await criarContainer(requisicao);
      const { link } = await entregarConvite({ correio, validadeDoConviteEmDias } as Sessao, entrada());
      const esperado = `${SITE}/convite/${"x".repeat(43)}`;
      expect(link).toBe(esperado);
      const { texto, html } = enviar.mock.lastCall![0];
      expect(texto.match(ENDERECOS)).toEqual([esperado]);
      expect(new Set(html.match(ENDERECOS))).toEqual(new Set([esperado]));
    } finally {
      await encerrarContainer();
      definirAmbiente(ambiente);
    }
  });

  it("no modo local sem APP_URL, os links levam ao endereço aberto no navegador, no e-mail e na tela", async () => {
    cabecalhos.daRequisicao = { host: "192.168.0.5:3200" };
    vi.stubEnv("APP_URL", "");
    try {
      const entregue = await convidar(provedor.emailNovo());
      expect(entregue.link).toMatch(/^http:\/\/192\.168\.0\.5:3200\/convite\/[\w-]{43}$/);
      expect((await mensagensPara(entregue.email))[0].match(ENDERECOS)).toEqual([entregue.link]);
    } finally {
      vi.stubEnv("APP_URL", SITE);
    }
  });

  it("sem e-mail configurado, nada é enviado, e o link da tela vem da requisição", async () => {
    cabecalhos.daRequisicao = { host: "cde.local:3000" };
    const enviar = vi.spyOn(EmailLocal.prototype, "enviar");
    const entregue = await entregarConvite({ correio: null, validadeDoConviteEmDias: 7 } as Sessao, entrada());
    expect(entregue).toEqual({
      email: "ana@exemplo.com",
      link: `http://cde.local:3000/convite/${"x".repeat(43)}`,
      validadeEmDias: 7,
      emailEnviado: null,
    });
    expect(enviar).not.toHaveBeenCalled();
  });

  it("nome de projeto com HTML chega como texto, no convite e no aviso de inclusão", async () => {
    const enviar = vi.spyOn(EmailLocal.prototype, "enviar");
    for (const email of [provedor.emailNovo(), await contaConfirmada()]) {
      await criarComCoordenador(email, NOME_COM_HTML);
      const { assunto, texto, html } = enviar.mock.lastCall![0];
      expect(assunto).toContain(NOME_COM_HTML);
      expect(texto).toContain(NOME_COM_HTML);
      expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;Ipê&#39;");
      expect(html).not.toContain("<img");
    }
  });

  it.each(COM_LINK)("o token não aparece em nenhum log ao %s, nem quando o erro do envio o repete", async (_, convidarAlguem) => {
    const registros: unknown[][] = [];
    for (const metodo of ["log", "info", "warn", "error", "debug", "trace", "dir"] as const) {
      vi.spyOn(console, metodo).mockImplementation((...dados: unknown[]) => void registros.push(dados));
    }
    const noLog = () => inspect(registros, { depth: null, showHidden: true });
    const comSucesso = await convidarAlguem();
    expect(comSucesso.emailEnviado).toBe(true);
    expect(registros).toEqual([]);

    vi.spyOn(EmailLocal.prototype, "enviar").mockImplementation(async (mensagem) => {
      throw Object.assign(new Error(`EAUTH 535: ${inspect(mensagem)}`), { mensagem });
    });
    usarNavegador(coordenador);
    const comFalha = await convidarAlguem();
    expect(comFalha.emailEnviado).toBe(false);
    expect(registros).toHaveLength(1);
    expect(noLog()).toContain("O e-mail do convite não foi enviado (EAUTH, 535");
    for (const { link, email } of [comSucesso, comFalha]) {
      for (const sigilo of [link!.split("/").at(-1)!, email, "/convite/"]) expect(noLog()).not.toContain(sigilo);
    }
  });
});

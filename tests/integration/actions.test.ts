import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { actionAutenticada } from "@/app/_servidor/criar-action";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { abrirProjeto, listarPessoas } from "@/core/use-cases/abrir-projeto";
import { PADRAO_INICIAL } from "@/core/domain/padrao-nomenclatura";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import type { IUnitOfWork } from "@/core/ports/unit-of-work";
import { criarContainer, encerrarContainer } from "@/infra/container";
import { ContasEmArquivo } from "@/infra/local/contas-em-arquivo";
import { SENHA_DE_TESTE } from "@/infra/local/usuarios-de-teste";
import { AGORA, criarCenario, type Cenario, type MontagemDeProjeto } from "../apoio/cenario";
import { abrirNavegador } from "./apoio/navegador";
import { terminarOQueFicouParaDepois, usarNavegador } from "./apoio/next-de-teste";
import { provedorLocal } from "./apoio/provedores-de-auth";
import { carregarTodasAsActions, type Action } from "./apoio/todas-as-actions";

vi.mock("next/headers", async () => (await import("./apoio/next-de-teste")).nextHeaders);
vi.mock("next/server", async () => (await import("./apoio/next-de-teste")).nextServer);

/** Chamadas por quem ainda não entrou. Incluir uma aqui é declarar que ela não depende de sessão. */
const PUBLICAS = [
  "app/(conta)/actions.ts#cadastrar",
  "app/(conta)/actions.ts#criarContaDoConvite",
  "app/(conta)/actions.ts#criarSenha",
  "app/(conta)/actions.ts#entrar",
  "app/(conta)/actions.ts#entrarComoUsuarioDeTeste",
  "app/(conta)/actions.ts#entrarPeloConvite",
  "app/(conta)/actions.ts#pedirRecuperacao",
];

/** Autenticadas que não recebem `projetoId`. */
const SEM_PROJETO = [
  "app/(conta)/actions.ts#aceitarConviteAberto",
  "app/(conta)/actions.ts#sair",
  "app/(sessao)/perfil/actions.ts#alterarPerfil",
  "app/(sessao)/perfil/actions.ts#alterarSenha",
  "app/(sessao)/projetos/actions.ts#criarProjeto",
];

/** Tudo existe no projeto: a entrada só falha por causa de quem a envia. */
interface Alvo {
  readonly id: string;
  readonly equipeId: string;
  readonly equipeVaziaId: string;
  readonly disciplinaDaEquipe: string;
  readonly disciplinaLivre: string;
  /** Todas as do projeto. */
  readonly disciplinas: readonly string[];
  readonly membroId: string;
  readonly conviteId: string;
}

const CONFIGURACOES = "app/(sessao)/p/[projetoId]/configuracoes/actions.ts";

/**
 * Todas as demais: uma entrada válida para o projeto recebido. Toda action nova precisa entrar em uma das
 * três listas, ou o teste falha. Na ordem em que podem ser executadas uma depois da outra.
 */
const DE_PROJETO: Record<string, (alvo: Alvo) => unknown> = {
  [`${CONFIGURACOES}#alterarProjeto`]: ({ id }) => ({ projetoId: id, nome: "Outro nome" }),
  [`${CONFIGURACOES}#criarEquipe`]: ({ id, disciplinaLivre }) => ({
    projetoId: id,
    nome: "Equipe nova",
    disciplinas: [disciplinaLivre],
  }),
  [`${CONFIGURACOES}#alterarEquipe`]: ({ id, equipeId, disciplinaDaEquipe }) => ({
    projetoId: id,
    equipeId,
    nome: "Equipe renomeada",
    disciplinas: [disciplinaDaEquipe],
    origem: { nome: "Estrutura", disciplinas: [disciplinaDaEquipe] },
  }),
  [`${CONFIGURACOES}#excluirEquipe`]: ({ id, equipeVaziaId }) => ({ projetoId: id, equipeId: equipeVaziaId }),
  [`${CONFIGURACOES}#convidarMembro`]: ({ id, equipeId }) => ({
    projetoId: id,
    email: "convite-por-action@exemplo.com",
    papel: "PROJETISTA",
    equipeId,
  }),
  [`${CONFIGURACOES}#renovarConvite`]: ({ id, conviteId }) => ({ projetoId: id, conviteId }),
  [`${CONFIGURACOES}#cancelarConvite`]: ({ id, conviteId }) => ({ projetoId: id, conviteId }),
  [`${CONFIGURACOES}#alterarMembro`]: ({ id, membroId }) => ({ projetoId: id, membroId, papel: "OBRA" }),
  [`${CONFIGURACOES}#removerMembro`]: ({ id, membroId }) => ({ projetoId: id, membroId }),
  [`${CONFIGURACOES}#definirPadrao`]: ({ id }) => ({
    projetoId: id,
    versaoBase: 1,
    definicao: { ...PADRAO_INICIAL, separador: "_" },
  }),
  [`${CONFIGURACOES}#definirEstruturaPastas`]: ({ id, disciplinas }) => ({
    projetoId: id,
    versaoBase: 1,
    ordem: "FASE_DISCIPLINA",
    fasesDaObra: ["EXECUTIVO"],
    fasesPorDisciplina: disciplinas.map((disciplinaId) => ({ disciplinaId, fases: ["EXECUTIVO"] })),
  }),
  [`${CONFIGURACOES}#cadastrarDisciplinas`]: ({ id, equipeId }) => ({
    projetoId: id,
    disciplinas: [{ codigo: "GAS", nome: "Gás", equipeId }],
  }),
  [`${CONFIGURACOES}#alterarDisciplina`]: ({ id, disciplinaDaEquipe, equipeId }) => ({
    projetoId: id,
    disciplinaId: disciplinaDaEquipe,
    codigo: "CAL",
    nome: "Cálculo",
    equipeId,
    origem: { codigo: "EST", nome: "Estrutura", equipeId },
  }),
  // A equipe continua com a que foi cadastrada acima.
  [`${CONFIGURACOES}#excluirDisciplina`]: ({ id, disciplinaDaEquipe }) => ({
    projetoId: id,
    disciplinaId: disciplinaDaEquipe,
  }),
  [`${CONFIGURACOES}#testarNome`]: ({ id }) => ({ projetoId: id, nome: "planta.pdf" }),
};

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let actions: Map<string, Action>;
let cenario: Cenario;
let unitOfWork: IUnitOfWork;

beforeAll(async () => {
  provedor = await provedorLocal();
  vi.stubEnv("APP_RUNTIME", "local");
  vi.stubEnv("APP_LOCAL_DIR", provedor.pasta);
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("VERCEL_ENV", "");
  ({ unitOfWork } = await criarContainer(abrirNavegador().requisicao));
  cenario = criarCenario(unitOfWork);
  actions = await carregarTodasAsActions();
});
afterEach(terminarOQueFicouParaDepois);
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

const chamar = async (nome: string, entrada: unknown) => {
  const resultado = await actions.get(`app/(conta)/actions.ts#${nome}`)!(entrada);
  await terminarOQueFicouParaDepois();
  return resultado;
};
const codigoDe = (resultado: ResultadoDaAction<unknown>) => (resultado.ok ? null : resultado.erro.codigo);

const SENHA = "senha de quem entrou";
async function entrarComoAlguem() {
  const email = provedor.emailNovo();
  await provedor.auth().criarConta({ nome: "Ana", email, senha: SENHA });
  const navegador = usarNavegador();
  expect(await chamar("entrar", { email, senha: SENHA })).toEqual({ ok: true, dados: { destino: "/projetos" } });
  return { email, navegador };
}

describe("todas as actions (C39)", () => {
  it("cada uma está em exatamente uma das listas deste arquivo", () => {
    expect([...PUBLICAS, ...SEM_PROJETO, ...Object.keys(DE_PROJETO)].sort()).toEqual([...actions.keys()].sort());
  });

  it("sem sessão, ou com uma sessão inválida, as que não são públicas devolvem NAO_AUTENTICADO", async () => {
    const adulterado = abrirNavegador();
    adulterado.cookies.set("cde_sessao", "x.y");
    const projeto = alvoInexistente(randomUUID());
    for (const [nome, action] of actions) {
      if (PUBLICAS.includes(nome)) continue;
      for (const navegador of [abrirNavegador(), adulterado]) {
        for (const entrada of [undefined, {}, DE_PROJETO[nome]?.(projeto)]) {
          usarNavegador(navegador);
          expect(codigoDe(await action(entrada)), nome).toBe("NAO_AUTENTICADO");
        }
      }
    }
  });

  async function respostas(action: Action, entrada: (alvo: Alvo) => unknown, alheio: Alvo) {
    const { navegador } = await entrarComoAlguem();
    const obtidas = [];
    for (const alvo of [alheio, alvoInexistente(randomUUID()), alvoInexistente("id-malformado")]) {
      usarNavegador(navegador);
      obtidas.push(await action(entrada(alvo)));
    }
    return obtidas;
  }
  const NAO_ENCONTRADO = { ok: false, erro: { codigo: "NAO_ENCONTRADO", mensagem: "Não encontrado." } };

  it("sobre projeto alheio, as de projeto respondem o mesmo que sobre um inexistente", async () => {
    const { alvo } = await montarAlvo("RIA");
    // Leitura também: nenhuma das actions de hoje é só de consulta.
    const exemplo = actionAutenticada(z.object({ projetoId: z.string() }), (dados, sessao) =>
      abrirProjeto(sessao, dados),
    ) as Action;
    expect(await respostas(exemplo, ({ id }) => ({ projetoId: id }), alvo)).toEqual(Array(3).fill(NAO_ENCONTRADO));

    for (const [nome, entrada] of Object.entries(DE_PROJETO)) {
      expect(await respostas(actions.get(nome)!, entrada, alvo), nome).toEqual(Array(3).fill(NAO_ENCONTRADO));
    }
  });
});

const alvoInexistente = (id: string): Alvo => ({
  id,
  equipeId: randomUUID(),
  equipeVaziaId: randomUUID(),
  disciplinaDaEquipe: randomUUID(),
  disciplinaLivre: randomUUID(),
  disciplinas: [randomUUID()],
  membroId: randomUUID(),
  conviteId: randomUUID(),
});

async function montarAlvo(codigo: string): Promise<{ alvo: Alvo; projeto: MontagemDeProjeto }> {
  const projeto = await cenario.projeto(codigo);
  const equipe = await cenario.equipe(projeto, "Estrutura", ["EST"]);
  const vazia = await cenario.equipe(projeto, "Vazia", ["ELE"]);
  const { membroId } = await cenario.membro(projeto, `leitor-${codigo.toLowerCase()}`);
  const { convite } = await cenario.convidar(projeto, provedor.emailNovo());
  return {
    projeto,
    alvo: {
      id: projeto.id,
      equipeId: equipe.id,
      equipeVaziaId: vazia.id,
      disciplinaDaEquipe: projeto.disciplinas.EST,
      disciplinaLivre: projeto.disciplinas.PAI,
      disciplinas: Object.values(projeto.disciplinas),
      membroId,
      conviteId: convite.id,
    },
  };
}

/** Tudo o que as actions de configuração alteram. */
const fotografar = (projeto: MontagemDeProjeto) =>
  Promise.all([abrirProjeto(projeto.coordenador.em(), { projetoId: projeto.id }), listarPessoas(projeto.coordenador.em(), projeto.id)]);

describe("actions de projeto por papel (C40)", () => {
  async function entrarComo(papel: string, projeto: MontagemDeProjeto, equipeId: string | null = null) {
    const { token } = await cenario.convidar(projeto, provedor.emailNovo(), papel, equipeId);
    const navegador = usarNavegador();
    expect(await chamar("criarContaDoConvite", { token, nome: papel, senha: SENHA })).toMatchObject({ ok: true });
    return navegador;
  }

  it.each(["PROJETISTA", "OBRA", "LEITOR"])("%s recebe NEGADO em todas, e nada é gravado", async (papel) => {
    const { alvo, projeto } = await montarAlvo(papel.slice(0, 6));
    const navegador = await entrarComo(papel, projeto, papel === "PROJETISTA" ? alvo.equipeId : null);
    const antes = await fotografar(projeto);
    for (const [nome, entrada] of Object.entries(DE_PROJETO)) {
      usarNavegador(navegador);
      expect(codigoDe(await actions.get(nome)!(entrada(alvo))), nome).toBe("NEGADO");
    }
    expect(await fotografar(projeto)).toEqual(antes);
  });

  it("as mesmas entradas, enviadas pelo coordenador, são aceitas e não devolvem dados internos", async () => {
    const { alvo, projeto } = await montarAlvo("COORD");
    const navegador = await entrarComo("COORDENADOR", projeto);
    const links = [];
    for (const [nome, entrada] of Object.entries(DE_PROJETO)) {
      usarNavegador(navegador);
      const resultado = await actions.get(nome)!(entrada(alvo));
      expect(resultado.ok, nome).toBe(true);
      if (resultado.ok && resultado.dados !== undefined) links.push(resultado.dados);
    }
    const link = {
      email: expect.any(String),
      link: expect.stringMatching(/^http:\/\/localhost:3000\/convite\/[\w-]{43}$/),
      validadeEmDias: 7,
    };
    const nomeTestado = { camposEsperados: 6, camposEncontrados: 1, campos: [], documento: null, avisos: [] };
    const padraoSalvo = { versao: 2, definicao: { ...PADRAO_INICIAL, separador: "_" } };
    const versaoDasPastas = 2;
    expect(links).toEqual([
      { email: "convite-por-action@exemplo.com", link },
      link,
      padraoSalvo,
      versaoDasPastas,
      nomeTestado,
    ]);
  });

  it("quem não é administrador recebe NEGADO ao criar projeto, e ele não é criado", async () => {
    const { projeto } = await montarAlvo("CRIAR");
    const navegador = await entrarComo("COORDENADOR", projeto);
    const criar = actions.get("app/(sessao)/projetos/actions.ts#criarProjeto")!;
    usarNavegador(navegador);
    const dados = { codigo: "NEGADO", nome: "Negado", emailDoCoordenador: "ana@exemplo.com" };
    expect(codigoDe(await criar(dados))).toBe("NEGADO");

    const { projetos } = await listarMeusProjetos((await cenario.administrador()).em());
    expect(projetos.map((item) => item.projeto.codigo)).not.toContain("NEGADO");
  });
});

/** Uma cópia da entrada para cada texto dela, com `sufixo` no fim desse texto. */
function comSufixo(entrada: unknown, sufixo: string): unknown[] {
  if (typeof entrada === "string") return [entrada + sufixo];
  if (typeof entrada !== "object" || entrada === null) return [];
  return Object.entries(entrada).flatMap(([chave, valor]) =>
    comSufixo(valor, sufixo).map((alterado) =>
      Array.isArray(entrada) ? entrada.with(Number(chave), alterado) : { ...entrada, [chave]: alterado },
    ),
  );
}

describe("caracteres que o banco não aceita", () => {
  it("em qualquer texto de qualquer action, não causam erro imprevisto", async () => {
    const { alvo } = await montarAlvo("NULO");
    const { email, navegador } = await entrarComoAlguem();
    await concederAdministrador({ unitOfWork, agora: AGORA }, email);
    const { token } = await cenario.convidar(await cenario.projeto("NULO2"), provedor.emailNovo());
    const conta: Record<string, unknown> = {
      cadastrar: { nome: "Ana", email: provedor.emailNovo() },
      criarContaDoConvite: { token, nome: "Ana", senha: SENHA },
      criarSenha: { codigo: "x", senha: SENHA },
      entrar: { email, senha: SENHA },
      entrarComoUsuarioDeTeste: { email },
      entrarPeloConvite: { token, senha: SENHA },
      pedirRecuperacao: { email },
      aceitarConviteAberto: { token },
    };
    const entradas: Record<string, unknown> = {
      ...Object.fromEntries(Object.entries(conta).map(([nome, entrada]) => [`app/(conta)/actions.ts#${nome}`, entrada])),
      ...Object.fromEntries(Object.entries(DE_PROJETO).map(([nome, entrada]) => [nome, entrada(alvo)])),
      "app/(sessao)/perfil/actions.ts#alterarPerfil": { nome: "Ana" },
      "app/(sessao)/perfil/actions.ts#alterarSenha": { senhaAtual: SENHA, novaSenha: "curta" },
      "app/(sessao)/projetos/actions.ts#criarProjeto": { codigo: "NUL3", nome: "Obra", emailDoCoordenador: email },
      "app/(conta)/actions.ts#sair": {},
    };
    expect(Object.keys(entradas).sort()).toEqual([...actions.keys()].sort());

    for (const [nome, entrada] of Object.entries(entradas)) {
      for (const sufixo of ["\u0000", "\ud800"]) {
        for (const alterada of comSufixo(entrada, sufixo)) {
          usarNavegador(navegador.copiar());
          const descricao = `${nome} ${JSON.stringify(alterada)}`;
          await expect(actions.get(nome)!(alterada), descricao).resolves.toHaveProperty("ok");
          await terminarOQueFicouParaDepois();
        }
      }
    }
  });
});

describe("actions de perfil", () => {
  it("nome e senha: o erro indica o campo, e só a senha nova passa a valer", async () => {
    const { email } = await entrarComoAlguem();
    const perfil = (nome: string, dados: unknown) => actions.get(`app/(sessao)/perfil/actions.ts#${nome}`)!(dados);
    expect(await perfil("alterarPerfil", { nome: " " })).toMatchObject({ erro: { campo: "nome" } });
    expect(await perfil("alterarPerfil", { nome: "Ana Ribeiro" })).toEqual({ ok: true, dados: undefined });

    const novaSenha = "outra senha bem longa";
    const errada = await perfil("alterarSenha", { senhaAtual: "não é esta", novaSenha });
    expect(errada).toMatchObject({ erro: { campo: "senhaAtual" } });
    expect(await perfil("alterarSenha", { senhaAtual: SENHA, novaSenha: "curta" })).toMatchObject({
      erro: { campo: "novaSenha" },
    });
    expect(await perfil("alterarSenha", { senhaAtual: SENHA, novaSenha })).toEqual({ ok: true, dados: undefined });
    usarNavegador();
    expect(codigoDe(await chamar("entrar", { email, senha: SENHA }))).toBe("INVALIDO");
    expect((await chamar("entrar", { email, senha: novaSenha })).ok).toBe(true);
  });
});

describe("actions de conta", () => {
  it("o cadastro aberto ignora uma senha enviada por fora do formulário (C36)", async () => {
    usarNavegador();
    const email = provedor.emailNovo();
    expect(await chamar("cadastrar", { nome: "Ana", email, senha: SENHA })).toEqual({ ok: true, dados: undefined });
    for (const senha of [SENHA, ""]) expect(codigoDe(await chamar("entrar", { email, senha }))).toBe("INVALIDO");
  });

  it("cadastro e recuperação respondem antes do envio e o mesmo, exista ou não a conta (C41)", async () => {
    const { email } = await entrarComoAlguem();
    const semConta = provedor.emailNovo();
    let concluidos = 0;
    const enviar = vi.spyOn(ContasEmArquivo.prototype, "alterar").mockImplementation(async () => {
      await new Promise((pronto) => setTimeout(pronto, 50));
      concluidos += 1;
      return undefined as never;
    });
    try {
      for (const alvo of [email, semConta]) {
        for (const [nome, dados] of [["cadastrar", { nome: "Ana", email: alvo }], ["pedirRecuperacao", { email: alvo }]] as const) {
          concluidos = 0;
          expect(await actions.get(`app/(conta)/actions.ts#${nome}`)!(dados)).toEqual({ ok: true, dados: undefined });
          expect(concluidos).toBe(0);
          await terminarOQueFicouParaDepois();
        }
      }
    } finally {
      enviar.mockRestore();
    }
  });

  it("dados malformados e campos inválidos voltam com o campo", async () => {
    usarNavegador();
    expect(await chamar("entrar", undefined)).toMatchObject({ ok: false, erro: { codigo: "INVALIDO" } });
    expect(await chamar("cadastrar", { nome: " ", email: "ana@exemplo.com" })).toMatchObject({ erro: { campo: "nome" } });
    expect(await chamar("cadastrar", { nome: "Ana", email: ["x"] })).toMatchObject({ erro: { campo: "email" } });
    expect(await chamar("pedirRecuperacao", { email: "ana" })).toMatchObject({ erro: { campo: "email" } });
    expect(await chamar("criarSenha", { codigo: "x", senha: "curta" })).toMatchObject({ erro: { campo: "senha" } });
    expect(await chamar("criarSenha", { codigo: "x", senha: SENHA })).toMatchObject({ erro: { campo: "codigo" } });
  });

  it("pelo link, a conta criada é a do e-mail do convite, mesmo que outro seja enviado", async () => {
    const { token, convite } = await cenario.convidar(await cenario.projeto("SOL"), provedor.emailNovo());
    const navegador = usarNavegador();
    const dados = { token, nome: "Ana", senha: SENHA, email: "intruso@exemplo.com" };
    expect(await chamar("criarContaDoConvite", dados)).toEqual({ ok: true, dados: { destino: "/projetos" } });
    expect(await provedor.auth(navegador).getCurrentUser()).toMatchObject({ email: convite.email });
    expect(codigoDe(await chamar("entrar", { email: "intruso@exemplo.com", senha: SENHA }))).toBe("INVALIDO");
  });

  it("aceitar com a conta de outro e-mail é negado (C37)", async () => {
    const { token } = await cenario.convidar(await cenario.projeto("LUA"), provedor.emailNovo());
    await entrarComoAlguem();
    expect(codigoDe(await chamar("aceitarConviteAberto", { token }))).toBe("NEGADO");
  });

  it("o cookie e o arquivo de contas não trazem a senha", async () => {
    const { navegador } = await entrarComoAlguem();
    expect(JSON.stringify([...navegador.cookies])).not.toContain(SENHA);
    expect(await readFile(join(provedor.pasta, "contas.json"), "utf8")).not.toContain(SENHA);
  });
});

describe("usuários de teste", () => {
  const EMAIL = "coordenador@teste.local";
  const entrarPeloAtalho = async (email = EMAIL) => {
    const navegador = usarNavegador();
    const resultado = await chamar("entrarComoUsuarioDeTeste", { email });
    return { resultado, navegador };
  };

  it("no modo local, o atalho só alcança os e-mails da lista", async () => {
    const criada = await provedor.auth().criarConta({ nome: "R", email: EMAIL as never, senha: SENHA_DE_TESTE });
    const { resultado, navegador } = await entrarPeloAtalho();
    expect(resultado.ok).toBe(true);
    expect(await provedor.auth(navegador).getCurrentUser()).toEqual(criada);

    const outro = await provedor.auth().criarConta({ nome: "X", email: provedor.emailNovo(), senha: SENHA_DE_TESTE });
    expect(codigoDe((await entrarPeloAtalho(outro.email)).resultado)).toBe("NEGADO");
  });

  it("no modo de nuvem, a action é recusada sem consultar nada", async () => {
    vi.stubEnv("APP_RUNTIME", "cloud");
    vi.stubEnv("DATABASE_URL", "postgresql://usuario:senha@127.0.0.1:1/postgres");
    vi.stubEnv("SUPABASE_URL", "https://projeto.invalid");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_de-teste");
    const rede = vi.spyOn(globalThis, "fetch");
    try {
      const { resultado, navegador } = await entrarPeloAtalho();
      expect(codigoDe(resultado)).toBe("NEGADO");
      expect([...navegador.cookies]).toEqual([]);
      expect(rede).not.toHaveBeenCalled();
      await encerrarContainer();
    } finally {
      rede.mockRestore();
      vi.stubEnv("APP_RUNTIME", "local");
    }
  });
});

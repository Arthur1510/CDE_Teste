import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/pglite";
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { aceitarConviteAberto, criarContaDoConvite } from "@/app/(conta)/actions";
import PaginaDeAprovacoes from "@/app/(sessao)/p/[projetoId]/aprovacoes/page";
import { marcarAvisoLido, marcarTodosOsAvisosLidos } from "@/app/(sessao)/p/[projetoId]/avisos/actions";
import PaginaDeAvisos, { generateMetadata } from "@/app/(sessao)/p/[projetoId]/avisos/page";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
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
  useSearchParams: () => new URLSearchParams(),
}));

const PAGINA_INEXISTENTE = "NEXT_HTTP_ERROR_FALLBACK;404";
const NAO_ENCONTRADO = { ok: false, erro: { codigo: "NAO_ENCONTRADO", mensagem: "Não encontrado." } };

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let banco: Awaited<ReturnType<typeof abrirBancoLocal>>;
let unitOfWork: ReturnType<typeof criarUnitOfWork>;
let cenario: Cenario;
let projeto: MontagemDeProjeto;
let ana: Pessoa;
let pranchas = 0;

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
  ana = await cenario.membro(projeto, "ana", "PROJETISTA", equipe);
});
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

interface QuemEntrou extends Pessoa {
  readonly navegador: Navegador;
  readonly membroId: string;
}

async function entrar(papel: string): Promise<QuemEntrou> {
  const email = provedor.emailNovo();
  const { token } = await cenario.convidar(projeto, email, papel);
  const navegador = usarNavegador();
  expect((await criarContaDoConvite({ token: token!, nome: papel, senha: "senha de quem entrou" })).ok).toBe(true);
  await terminarOQueFicouParaDepois();
  const usuario = (await unitOfWork.run(({ usuarios }) => usuarios.porEmail(email)))!;
  const pessoa: Pessoa = { usuario, email, em: (agora = AGORA) => ({ unitOfWork, identidade: usuario.identidade, agora }) };
  return { ...pessoa, navegador, membroId: await cenario.membroId(projeto, pessoa) };
}

/** Avisa toda a coordenação. `minutos`: depois de AGORA. */
async function pedir(titulo: string, minutos = 0) {
  pranchas += 1;
  const { documento, revisoes } = await gravarDocumento(unitOfWork, {
    projetoId: projeto.id,
    disciplinaId: projeto.disciplinas.ARQ,
    autorId: ana.usuario.id,
    chavePrancha: `F${pranchas}`,
    revisoes: [{ estado: "WIP", codigo: `RIA-F${pranchas}`, titulo }],
  });
  await pedirAprovacao(ana.em(new Date(AGORA.getTime() + minutos * 60_000)), {
    projetoId: projeto.id,
    documentoId: documento.id,
    numero: revisoes[0].numero,
    versao: 1,
  });
}

const dadosDe = (consulta: Record<string, string> = {}, projetoId = projeto.id) => ({
  params: Promise.resolve({ projetoId }),
  searchParams: Promise.resolve(consulta),
});
const digestDe = (acao: Promise<unknown>): Promise<string | undefined> =>
  acao.then(
    () => "SEM ERRO",
    (erro: { digest?: string }) => erro.digest,
  );
async function recusasDaPagina(quem: Navegador, consulta?: Record<string, string>, projetoId?: string) {
  usarNavegador(quem);
  return [
    await digestDe(generateMetadata(dadosDe(consulta, projetoId))),
    await digestDe(PaginaDeAvisos(dadosDe(consulta, projetoId))),
  ];
}
async function respostasDasActions(quem: Navegador, { grupo, ultimoId }: { grupo: string; ultimoId: string }, projetoId = projeto.id) {
  usarNavegador(quem);
  return [await marcarAvisoLido({ projetoId, grupo, ultimoId }), await marcarTodosOsAvisosLidos({ projetoId, ultimoId })];
}

async function desenhar(pagina: Promise<unknown>): Promise<string> {
  const falhas: unknown[] = [];
  const { prelude } = await prerender((await pagina) as ReactNode, { onError: (erro) => void falhas.push(erro) });
  const html = await new Response(prelude).text();
  expect(falhas).toEqual([]);
  await terminarOQueFicouParaDepois();
  return html;
}
const abrir = (quem: Navegador, consulta?: Record<string, string>) => {
  usarNavegador(quem);
  return desenhar(PaginaDeAvisos(dadosDe(consulta)));
};

const ENDERECOS: readonly Record<string, string>[] = [{}, { filtro: "todos" }, { filtro: "todos", pagina: "2" }];
const estadoDosAvisos = async () => (await banco.query("SELECT id, lida_em FROM cde.notificacao ORDER BY id")).rows;
const avisosDe = async (pessoa: Pessoa) => listarAvisos(pessoa.em(), { projetoId: projeto.id, parametros: { filtro: "todos" } });
const alvosDe = async (pessoa: Pessoa) => {
  const { avisos, ultimoId } = await avisosDe(pessoa);
  return { grupo: avisos[0].grupo, ultimoId: ultimoId! };
};
const semCodigo = (resultados: readonly ResultadoDaAction<unknown>[]) =>
  resultados.map((resultado) => (resultado.ok ? "OK" : resultado.erro.codigo));

describe("quem chega à página e às actions", () => {
  it("sem sessão, a página leva a Entrar com o endereço inteiro para voltar, e as actions dizem NAO_AUTENTICADO (C20)", async () => {
    const semSessao = usarNavegador();
    for (const projetoId of [projeto.id, randomUUID()]) {
      for (const consulta of ENDERECOS) {
        const busca = new URLSearchParams(consulta).toString();
        const voltar = encodeURIComponent(`/p/${projetoId}/avisos${busca && `?${busca}`}`);
        expect(await recusasDaPagina(semSessao, consulta, projetoId)).toEqual(
          Array(2).fill(`NEXT_REDIRECT;replace;/entrar?voltar=${voltar};307;`),
        );
      }
      expect(semCodigo(await respostasDasActions(semSessao, { grupo: "x", ultimoId: "x" }, projetoId))).toEqual(
        Array(2).fill("NAO_AUTENTICADO"),
      );
    }
  });

  it("todo membro abre a página e tem o sino, seja qual for o papel", async () => {
    for (const papel of ["COORDENADOR", "OBRA", "LEITOR"]) {
      const pessoa = await entrar(papel);
      expect(await recusasDaPagina(pessoa.navegador), papel).toEqual(Array(2).fill("SEM ERRO"));
      expect((await abrirProjeto(pessoa.em(), { projetoId: projeto.id })).avisosNaoLidos, papel).toBe(0);
    }
  });

  it("outro projeto, membro removido e administrador geral não membro: a página não existe, as actions também não, e nada é marcado (C21)", async () => {
    const coordenador = await entrar("COORDENADOR");
    const removido = await entrar("COORDENADOR");
    const administrador = await entrar("COORDENADOR");
    await concederAdministrador({ unitOfWork, agora: AGORA }, administrador.email);
    const doOutroProjeto = await entrar("COORDENADOR");
    const outro = await cenario.projeto("OUT");
    await pedir("Térreo");
    const casos = [];
    for (const pessoa of [removido, administrador, doOutroProjeto]) casos.push({ pessoa, alvos: await alvosDe(pessoa) });
    for (const { membroId } of [removido, administrador, doOutroProjeto]) {
      await removerMembro(coordenador.em(), { projetoId: projeto.id, membroId });
    }
    const { token } = await cenario.convidar(outro, doOutroProjeto.email, "COORDENADOR");
    usarNavegador(doOutroProjeto.navegador);
    expect((await aceitarConviteAberto({ token: token! })).ok).toBe(true);
    expect(await recusasDaPagina(doOutroProjeto.navegador, {}, outro.id)).toEqual(Array(2).fill("SEM ERRO"));
    const outraPessoa = await entrar("COORDENADOR");

    const antes = await estadoDosAvisos();
    const alvosAlheios = await alvosDe(coordenador);
    for (const { pessoa, alvos } of casos) {
      for (const consulta of ENDERECOS) {
        expect(await recusasDaPagina(pessoa.navegador, consulta)).toEqual(Array(2).fill(PAGINA_INEXISTENTE));
      }
      for (const alvo of [alvos, alvosAlheios, { grupo: randomUUID(), ultimoId: randomUUID() }]) {
        expect(await respostasDasActions(pessoa.navegador, alvo)).toEqual(Array(2).fill(NAO_ENCONTRADO));
      }
    }
    // Quem é membro do projeto pedido, com o aviso de outro projeto ou de outra pessoa.
    expect(await respostasDasActions(doOutroProjeto.navegador, casos[2].alvos, outro.id)).toEqual(Array(2).fill(NAO_ENCONTRADO));
    expect(await respostasDasActions(outraPessoa.navegador, alvosAlheios)).toEqual(Array(2).fill(NAO_ENCONTRADO));
    expect(await estadoDosAvisos()).toEqual(antes);
  });

  it("o administrador geral não membro abre Configurações sem sino", async () => {
    const administrador = await cenario.administrador("geral");
    const aberto = await abrirProjeto(administrador.em(), { projetoId: projeto.id, tela: "MEMBROS" });
    expect(aberto.avisosNaoLidos).toBeNull();
  });
});

describe("a página", () => {
  it("desenhar qualquer página não marca nada; abrir um aviso marca o grupo, e “Marcar todos” só até o que a página mostrou (C19)", async () => {
    const pessoa = await entrar("COORDENADOR");
    await pedir("Primeiro", 0);
    await pedir("Segundo", 40);
    const daPagina = await alvosDe(pessoa);
    await pedir("Terceiro", 80);

    const antes = await estadoDosAvisos();
    const html = await abrir(pessoa.navegador);
    for (const consulta of ENDERECOS) await abrir(pessoa.navegador, consulta);
    usarNavegador(pessoa.navegador);
    await desenhar(PaginaDeAprovacoes(dadosDe()));
    expect(await estadoDosAvisos()).toEqual(antes);
    for (const titulo of ["Primeiro", "Segundo", "Terceiro"]) expect(html).toContain(titulo);
    expect(html).toContain('aria-label="Avisos, 3 não lidos"');

    usarNavegador(pessoa.navegador);
    const { avisos, ultimoId } = await avisosDe(pessoa);
    expect(await marcarAvisoLido({ projetoId: projeto.id, grupo: avisos[2].grupo, ultimoId: ultimoId! })).toEqual({ ok: true, dados: undefined });
    const naoLidos = await abrir(pessoa.navegador);
    expect(naoLidos).not.toContain("Primeiro");
    expect(naoLidos).toContain('aria-label="Avisos, 2 não lidos"');
    expect(await abrir(pessoa.navegador, { filtro: "todos" })).toContain("Primeiro");

    usarNavegador(pessoa.navegador);
    expect(await marcarTodosOsAvisosLidos({ projetoId: projeto.id, ultimoId: daPagina.ultimoId })).toEqual({
      ok: true,
      dados: undefined,
    });
    const restante = await abrir(pessoa.navegador);
    expect(restante).toContain("Terceiro");
    expect(restante).not.toContain("Segundo");
    expect(restante).toContain('aria-label="Avisos, 1 não lido"');
  });

  it("separa quem nunca teve avisos de quem já leu todos", async () => {
    const leitor = await entrar("LEITOR");
    expect(await abrir(leitor.navegador)).toContain("Ainda não há avisos");

    const coordenador = await entrar("COORDENADOR");
    await pedir("Para ler");
    usarNavegador(coordenador.navegador);
    await marcarTodosOsAvisosLidos({ projetoId: projeto.id, ultimoId: (await alvosDe(coordenador)).ultimoId });
    const html = await abrir(coordenador.navegador);
    expect(html).toContain("Nenhum aviso não lido");
    expect(html).not.toContain("Ainda não há avisos");
    expect(html).not.toContain("Marcar todos como lidos");
    expect(html).toContain('aria-label="Avisos"');
  });
});

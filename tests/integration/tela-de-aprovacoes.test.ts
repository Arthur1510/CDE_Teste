import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/pglite";
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { criarContaDoConvite } from "@/app/(conta)/actions";
import PaginaDeAprovacoes, { generateMetadata } from "@/app/(sessao)/p/[projetoId]/aprovacoes/page";
import PaginaDoDocumento from "@/app/(sessao)/p/[projetoId]/documentos/[documentoId]/page";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
import { pedirAprovacao } from "@/core/use-cases/pedir-aprovacao";
import { encerrarContainer } from "@/infra/container";
import { abrirBancoLocal } from "@/infra/db/conexao-local";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { AGORA, criarCenario, type Cenario, type MontagemDeProjeto } from "../apoio/cenario";
import { gravarDocumento, type DocumentoGravado } from "./apoio/documentos";
import type { Navegador } from "./apoio/navegador";
import { terminarOQueFicouParaDepois, usarNavegador } from "./apoio/next-de-teste";
import { provedorLocal } from "./apoio/provedores-de-auth";

vi.mock("next/headers", async () => (await import("./apoio/next-de-teste")).nextHeaders);
vi.mock("next/server", async () => (await import("./apoio/next-de-teste")).nextServer);
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));

const NAO_ENCONTRADO = "NEXT_HTTP_ERROR_FALLBACK;404";

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let banco: Awaited<ReturnType<typeof abrirBancoLocal>>;
let unitOfWork: ReturnType<typeof criarUnitOfWork>;
let cenario: Cenario;
let projeto: MontagemDeProjeto;
let equipe: string;
let pendente: DocumentoGravado;
let compartilhada: DocumentoGravado;

beforeAll(async () => {
  provedor = await provedorLocal();
  for (const [nome, valor] of Object.entries({ APP_RUNTIME: "local", APP_LOCAL_DIR: provedor.pasta, VERCEL: "", VERCEL_ENV: "" })) {
    vi.stubEnv(nome, valor);
  }
  banco = await abrirBancoLocal(provedor.pasta);
  unitOfWork = criarUnitOfWork(drizzle(banco));
  cenario = criarCenario(unitOfWork);
  projeto = await cenario.projeto("RIA");
  equipe = (await cenario.equipe(projeto, "Arquitetura", ["ARQ"])).id;
  const ana = await cenario.membro(projeto, "ana", "PROJETISTA", equipe);
  const comum = { projetoId: projeto.id, disciplinaId: projeto.disciplinas.ARQ, autorId: ana.usuario.id };
  pendente = await gravarDocumento(unitOfWork, {
    ...comum,
    chavePrancha: "F001",
    revisoes: [{ estado: "WIP", codigo: "RIA-F001", titulo: "Planta do térreo" }],
  });
  compartilhada = await gravarDocumento(unitOfWork, {
    ...comum,
    chavePrancha: "F002",
    revisoes: [{ estado: "COMPARTILHADO", codigo: "RIA-F002", titulo: "Corte" }],
  });
  await pedirAprovacao(ana.em(), {
    projetoId: projeto.id,
    documentoId: pendente.documento.id,
    numero: pendente.revisoes[0].numero,
    versao: 1,
    oQueMudou: "Cota do eixo B",
  });
});
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

async function entrar(papel: string, equipeId: string | null = null) {
  const email = provedor.emailNovo();
  const { token } = await cenario.convidar(projeto, email, papel, equipeId);
  const navegador = usarNavegador();
  expect((await criarContaDoConvite({ token: token!, nome: papel, senha: "senha de quem entrou" })).ok).toBe(true);
  await terminarOQueFicouParaDepois();
  const usuario = (await unitOfWork.run(({ usuarios }) => usuarios.porEmail(email)))!;
  const vinculo = await unitOfWork.run(({ projetos }) => projetos.membroAtivo(projeto.id, usuario.id));
  return { navegador, email, usuario, membroId: vinculo!.id };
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
async function recusasDe(quem: Navegador, consulta?: Record<string, string>, projetoId?: string) {
  usarNavegador(quem);
  return [
    await digestDe(generateMetadata(dadosDe(consulta, projetoId))),
    await digestDe(PaginaDeAprovacoes(dadosDe(consulta, projetoId))),
  ];
}

const enderecos = (): Record<string, string>[] => [
  {},
  { aba: "publicar" },
  { item: pendente.revisoes[0].id },
  { aba: "publicar", item: compartilhada.revisoes[0].id },
];

async function abrir(consulta: Record<string, string> = {}): Promise<string> {
  const falhas: unknown[] = [];
  const { prelude } = await prerender((await PaginaDeAprovacoes(dadosDe(consulta))) as ReactNode, {
    onError: (erro) => void falhas.push(erro),
  });
  const html = await new Response(prelude).text();
  expect(falhas).toEqual([]);
  await terminarOQueFicouParaDepois();
  return html;
}

it("sem sessão, a tela e o seu título levam a Entrar, com o endereço inteiro para voltar (C24)", async () => {
  const semSessao = usarNavegador();
  for (const projetoId of [projeto.id, randomUUID()]) {
    for (const consulta of enderecos()) {
      const busca = new URLSearchParams(consulta).toString();
      const voltar = encodeURIComponent(`/p/${projetoId}/aprovacoes${busca && `?${busca}`}`);
      expect(await recusasDe(semSessao, consulta, projetoId)).toEqual(
        Array(2).fill(`NEXT_REDIRECT;replace;/entrar?voltar=${voltar};307;`),
      );
    }
  }
});

it("para quem não coordena, a tela não existe, em nenhum endereço, e o menu não a mostra (C45)", async () => {
  const administrador = await entrar("COORDENADOR");
  await concederAdministrador({ unitOfWork, agora: AGORA }, administrador.email);
  expect(await recusasDe(administrador.navegador)).toEqual(Array(2).fill("SEM ERRO"));
  await removerMembro(projeto.coordenador.em(), { projetoId: projeto.id, membroId: administrador.membroId });

  const pessoas = [
    await entrar("PROJETISTA", equipe),
    await entrar("OBRA"),
    await entrar("LEITOR"),
    administrador,
  ];
  for (const { navegador, usuario, email } of pessoas) {
    for (const consulta of enderecos()) {
      expect(await recusasDe(navegador, consulta), `${email} ${JSON.stringify(consulta)}`).toEqual(Array(2).fill(NAO_ENCONTRADO));
    }
    const contexto = { unitOfWork, identidade: usuario.identidade, agora: AGORA };
    const { menu } = await abrirProjeto(contexto, { projetoId: projeto.id });
    expect(menu.map(({ tela }) => tela)).not.toContain("APROVACOES");
  }
});

it("a coordenação recebe a fila e a mesa, e desenhá-las não registra que alguém abriu a prancha", async () => {
  const { navegador } = await entrar("COORDENADOR");
  usarNavegador(navegador);
  const eventos = async () => (await banco.query("SELECT * FROM cde.evento ORDER BY id")).rows;
  const antes = await eventos();
  const pedidos = await abrir();
  expect(pedidos).toContain("Planta do térreo");
  expect(pedidos).not.toContain("Corte");
  const naMesa = await abrir({ item: pendente.revisoes[0].id });
  for (const texto of ["Cota do eixo B", "Aprovar", "Devolver", "passam a ver a"]) expect(naMesa).toContain(texto);
  const publicar = await abrir({ aba: "publicar", item: compartilhada.revisoes[0].id });
  expect(publicar).toContain("Publicar com ressalvas");
  expect(publicar).not.toContain("Planta do térreo");
  expect(await eventos()).toEqual(antes);
});

it("um item que não existe, de outra aba ou com um endereço estranho mostra a mesma mesa vazia, sem derrubar a fila", async () => {
  const { navegador } = await entrar("COORDENADOR");
  usarNavegador(navegador);
  for (const item of [randomUUID(), "x", "\u0000", compartilhada.revisoes[0].id]) {
    const html = await abrir({ item });
    expect(html, item).toContain("Já não há o que decidir");
    expect(html, item).toContain("Planta do térreo");
  }
});

it("a página do documento só leva a decisão a quem decide", async () => {
  const enviado = async (quem: Navegador, { documento }: DocumentoGravado) => {
    usarNavegador(quem);
    const { children } = (await PaginaDoDocumento({
      params: Promise.resolve({ projetoId: projeto.id, documentoId: documento.id }),
      searchParams: Promise.resolve({}),
    })).props as { children: { props: unknown } };
    return JSON.stringify(children.props);
  };
  const { navegador: coordenador } = await entrar("COORDENADOR");
  const { navegador: projetista } = await entrar("PROJETISTA", equipe);
  for (const documento of [pendente, compartilhada]) {
    expect(await enviado(coordenador, documento)).toMatch(/"decidir":.*"passamAVer"/);
    expect(await enviado(projetista, documento)).not.toMatch(/decidir|passamAVer|conteudoProprio|maisNova/);
  }
});

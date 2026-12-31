import { drizzle } from "drizzle-orm/pglite";
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { criarContaDoConvite } from "@/app/(conta)/actions";
import PaginaDeDocumentos, { generateMetadata } from "@/app/(sessao)/p/[projetoId]/documentos/page";
import { encerrarContainer } from "@/infra/container";
import { abrirBancoLocal } from "@/infra/db/conexao-local";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { criarCenario, type MontagemDeProjeto } from "../apoio/cenario";
import { gravarDocumento, type DocumentoGravado } from "./apoio/documentos";
import { terminarOQueFicouParaDepois, usarNavegador } from "./apoio/next-de-teste";
import { provedorLocal } from "./apoio/provedores-de-auth";

vi.mock("next/headers", async () => (await import("./apoio/next-de-teste")).nextHeaders);
vi.mock("next/server", async () => (await import("./apoio/next-de-teste")).nextServer);
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => undefined }),
}));

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let banco: Awaited<ReturnType<typeof abrirBancoLocal>>;
let projeto: MontagemDeProjeto;
let publicado: DocumentoGravado;
let emWip: DocumentoGravado;

beforeAll(async () => {
  provedor = await provedorLocal();
  for (const [nome, valor] of Object.entries({ APP_RUNTIME: "local", APP_LOCAL_DIR: provedor.pasta, VERCEL: "", VERCEL_ENV: "" })) {
    vi.stubEnv(nome, valor);
  }
  banco = await abrirBancoLocal(provedor.pasta);
  const unitOfWork = criarUnitOfWork(drizzle(banco));
  const cenario = criarCenario(unitOfWork);
  projeto = await cenario.projeto("RIA");
  const comum = { projetoId: projeto.id, disciplinaId: projeto.disciplinas.ARQ, autorId: projeto.coordenador.usuario.id };
  publicado = await gravarDocumento(unitOfWork, {
    ...comum,
    chavePrancha: "F001",
    revisoes: [
      { estado: "PUBLICADO", codigo: "RIA-F001", titulo: "Planta do térreo" },
      { estado: "WIP", codigo: "RIA-F001", titulo: "Estudo secreto" },
    ],
  });
  emWip = await gravarDocumento(unitOfWork, {
    ...comum,
    chavePrancha: "F002",
    revisoes: [{ estado: "WIP", codigo: "RIA-F002", titulo: "Corte secreto" }],
  });
  const { token } = await cenario.convidar(projeto, provedor.emailNovo(), "LEITOR");
  usarNavegador();
  expect((await criarContaDoConvite({ token: token!, nome: "Lia", senha: "senha de quem entrou" })).ok).toBe(true);
  await terminarOQueFicouParaDepois();
});
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

/** O que o servidor faz para uma visita ou para a pré-carga de um link. */
async function abrir(consulta: Record<string, string> = {}): Promise<string> {
  const dados = { params: Promise.resolve({ projetoId: projeto.id }), searchParams: Promise.resolve(consulta) };
  await generateMetadata(dados);
  const falhas: unknown[] = [];
  const { prelude } = await prerender((await PaginaDeDocumentos(dados)) as ReactNode, {
    onError: (erro) => void falhas.push(erro),
  });
  const html = await new Response(prelude).text();
  expect(falhas).toEqual([]);
  await terminarOQueFicouParaDepois();
  return html;
}
const eventos = async () => (await banco.query("SELECT * FROM cde.evento ORDER BY id")).rows;

it("desenhar a lista e o inspetor não registra acesso: a pré-carga de um link não conta como visita", async () => {
  const antes = await eventos();
  expect(antes.length).toBeGreaterThan(0);
  expect(await abrir()).toContain("Planta do térreo");
  const comInspetor = await abrir({ doc: publicado.documento.id });
  expect(comInspetor).toContain("Baixar PDF");
  expect(await eventos()).toEqual(antes);
});

it("o leitor não recebe nada do WIP, e o documento oculto é igual ao que não existe (C68)", async () => {
  const consultas: Record<string, string>[] = [{}, { doc: publicado.documento.id }, { q: "corte" }];
  for (const consulta of consultas) {
    expect(await abrir(consulta)).not.toMatch(/WIP|Estudo secreto|Corte secreto|RIA-F002|Enviar arquivos/);
  }
  expect((await abrir({ estado: "WIP" })).replaceAll("WIP", "NENHUM")).toBe(await abrir({ estado: "NENHUM" }));
  const inexistente = "00000000-0000-4000-8000-000000000000";
  const oculto = await abrir({ doc: emWip.documento.id });
  expect(oculto).toContain("Este documento não existe ou você não tem acesso a ele.");
  expect(oculto.replaceAll(emWip.documento.id, inexistente)).toBe(await abrir({ doc: inexistente }));
});

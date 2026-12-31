import { drizzle } from "drizzle-orm/pglite";
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { criarContaDoConvite } from "@/app/(conta)/actions";
import PaginaDeFases, { generateMetadata as metadadosDasFases } from "@/app/(sessao)/p/[projetoId]/documentos/[documentoId]/fases/page";
import PaginaDoDocumento, { generateMetadata } from "@/app/(sessao)/p/[projetoId]/documentos/[documentoId]/page";
import PaginaDeDocumentos from "@/app/(sessao)/p/[projetoId]/documentos/page";
import { ESTADOS } from "@/core/domain/documento";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { devolverPedido } from "@/core/use-cases/decidir-pedido";
import { cancelarPedido, pedirAprovacao } from "@/core/use-cases/pedir-aprovacao";
import { encerrarContainer } from "@/infra/container";
import { abrirBancoLocal } from "@/infra/db/conexao-local";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { codigoDoErro, criarCenario, type Cenario, type MontagemDeProjeto } from "../apoio/cenario";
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

const INEXISTENTE = "00000000-0000-4000-8000-000000000000";

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let banco: Awaited<ReturnType<typeof abrirBancoLocal>>;
let cenario: Cenario;
let projeto: MontagemDeProjeto;
let publicado: DocumentoGravado;
let emWip: DocumentoGravado;
let anteprojeto: DocumentoGravado;
let leitor: Navegador;
let coordenador: Navegador;
let entrar: (papel: string, equipeId?: string, nome?: string) => Promise<Navegador>;

beforeAll(async () => {
  provedor = await provedorLocal();
  for (const [nome, valor] of Object.entries({ APP_RUNTIME: "local", APP_LOCAL_DIR: provedor.pasta, VERCEL: "", VERCEL_ENV: "" })) {
    vi.stubEnv(nome, valor);
  }
  banco = await abrirBancoLocal(provedor.pasta);
  const unitOfWork = criarUnitOfWork(drizzle(banco));
  cenario = criarCenario(unitOfWork);
  projeto = await cenario.projeto("RIA");
  const comum = { projetoId: projeto.id, disciplinaId: projeto.disciplinas.ARQ, autorId: projeto.coordenador.usuario.id };
  publicado = await gravarDocumento(unitOfWork, {
    ...comum,
    chavePrancha: "F001",
    revisoes: [
      { estado: "ARQUIVADO", codigo: "RIA-F001", titulo: "Ideia secreta" },
      { estado: "PUBLICADO", codigo: "RIA-F001", titulo: "Planta do térreo", versoes: [["PDF"], ["PDF"]] },
      { estado: "WIP", codigo: "RIA-F001", titulo: "Estudo secreto" },
    ],
  });
  anteprojeto = await gravarDocumento(unitOfWork, {
    ...comum,
    fase: "ANTEPROJETO",
    chavePrancha: "F001",
    revisoes: [{ estado: "COMPARTILHADO", codigo: "RIA-AP-F001", titulo: "Anteprojeto secreto" }],
  });
  emWip = await gravarDocumento(unitOfWork, {
    ...comum,
    chavePrancha: "F002",
    revisoes: [{ estado: "WIP", codigo: "RIA-F002", titulo: "Corte secreto" }],
  });
  entrar = async (papel, equipeId, nome = papel) => {
    const { token } = await cenario.convidar(projeto, provedor.emailNovo(), papel, equipeId);
    const navegador = usarNavegador();
    expect((await criarContaDoConvite({ token: token!, nome, senha: "senha de quem entrou" })).ok).toBe(true);
    await terminarOQueFicouParaDepois();
    return navegador;
  };
  leitor = await entrar("LEITOR");
  coordenador = await entrar("COORDENADOR");
});
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

/** O que o servidor faz para uma visita ou para a pré-carga de um link. */
async function desenhar(pagina: Promise<ReactNode>): Promise<string> {
  const falhas: unknown[] = [];
  const { prelude } = await prerender(await pagina, { onError: (erro) => void falhas.push(erro) });
  const html = await new Response(prelude).text();
  expect(falhas).toEqual([]);
  await terminarOQueFicouParaDepois();
  return html;
}
async function abrir(quem: Navegador, documentoId: string, consulta: Record<string, string> = {}) {
  usarNavegador(quem);
  const dados = { params: Promise.resolve({ projetoId: projeto.id, documentoId }), searchParams: Promise.resolve(consulta) };
  const { title } = await generateMetadata(dados);
  return { title, html: await desenhar(PaginaDoDocumento(dados)) };
}
async function abrirFases(quem: Navegador, documentoId: string) {
  usarNavegador(quem);
  const dados = { params: Promise.resolve({ projetoId: projeto.id, documentoId }), searchParams: Promise.resolve({}) };
  await metadadosDasFases(dados);
  return desenhar(PaginaDeFases(dados));
}
/** De Arquitetura, junto com o Compartilhado. */
async function liberarWip(nome: string): Promise<void> {
  await criarUnitOfWork(drizzle(banco)).run(async ({ projetos }) => {
    const { membro } = (await projetos.membrosAtivos(projeto.id)).find(({ pessoa }) => pessoa.nome === nome)!;
    await projetos.salvarLiberacao({
      id: crypto.randomUUID(),
      projetoId: projeto.id,
      disciplinaId: projeto.disciplinas.ARQ,
      fase: null,
      pastaId: null,
      para: { tipo: "MEMBRO", id: membro.id },
      estados: ["WIP", "COMPARTILHADO"],
      validoAte: null,
      liberadaPor: projeto.coordenador.usuario.id,
      criadaEm: new Date(),
      encerradaEm: null,
    });
  });
}
const eventos = async () => (await banco.query("SELECT * FROM cde.evento ORDER BY id")).rows;

it("desenhar a página e as fases não registra que a prancha foi aberta: isso é do visualizador", async () => {
  const antes = await eventos();
  expect(antes.length).toBeGreaterThan(0);
  const { title, html } = await abrir(coordenador, publicado.documento.id);
  expect(title).toBe("RIA-F001 R01 · CDE");
  expect(html).toContain("Planta do térreo");
  expect((await abrir(coordenador, publicado.documento.id, { rev: "R02", aba: "historico" })).html).toContain("Estudo secreto");
  expect(await abrirFases(coordenador, publicado.documento.id)).toContain("A obra recebe?");
  expect(await eventos()).toEqual(antes);
});

it("o leitor não recebe nada do que não vê, nem na página nem nas fases (C68)", async () => {
  const doOculto = /secret[oa]|WIP|Compartilhado|Arquivado|R00|R02|>v[12]\b|RIA-AP|Quem abriu|configuracoes\/pastas/;
  const daCoordenacao = [(await abrir(coordenador, publicado.documento.id)).html, await abrirFases(coordenador, publicado.documento.id)];
  for (const html of daCoordenacao) expect(html).toMatch(doOculto);

  const doLeitor = [(await abrir(leitor, publicado.documento.id)).html, await abrirFases(leitor, publicado.documento.id)];
  for (const html of doLeitor) {
    expect(html).toContain("Planta do térreo");
    expect(html.replace('a contagem recomeça em <span class="font-mono">R00</span>.', "").match(doOculto)).toBeNull();
    for (const { documento } of [emWip, anteprojeto]) expect(html).not.toContain(documento.id);
  }
});

it("documento oculto, revisão oculta e inexistentes dão a mesma resposta, a de não encontrado (C68)", async () => {
  const falha = async (acao: Promise<unknown>) => acao.then(() => null, (erro: unknown) => erro);
  const esperada = await falha(abrir(leitor, INEXISTENTE));
  expect(esperada).toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  const tentativas = [
    () => abrir(leitor, emWip.documento.id),
    () => abrir(leitor, anteprojeto.documento.id),
    () => abrir(leitor, publicado.documento.id, { rev: "R02" }),
    () => abrir(leitor, publicado.documento.id, { rev: "R00" }),
    () => abrir(leitor, publicado.documento.id, { rev: "R77" }),
    () => abrirFases(leitor, emWip.documento.id),
    () => abrirFases(leitor, INEXISTENTE),
  ];
  for (const tentativa of tentativas) expect(await falha(tentativa())).toEqual(esperada);
});

it("a outra equipe e quem tem a liberação de WIP não recebem nada da arquivada, das versões nem do que mudou (F02B, C18, C29)", async () => {
  const unitOfWork = criarUnitOfWork(drizzle(banco));
  const { documento } = await gravarDocumento(unitOfWork, {
    projetoId: projeto.id,
    disciplinaId: projeto.disciplinas.ARQ,
    autorId: projeto.coordenador.usuario.id,
    chavePrancha: "F003",
    revisoes: [
      { estado: "COMPARTILHADO", codigo: "RIA-F003", titulo: "Escada pronta", oQueMudou: "Anotação reservada" },
      { estado: "ARQUIVADO", compartilhadaEm: null, codigo: "RIA-F003", titulo: "Escada recusada" },
      { estado: "WIP", codigo: "RIA-F003", titulo: "Escada em estudo", versoes: [["PDF"], ["PDF"]], oQueMudou: "Anotação reservada" },
    ],
  });
  const { id: hidraulica } = await cenario.equipe(projeto, "Hidráulica", ["HID"]);
  const outraEquipe = await entrar("PROJETISTA", hidraulica, "Hugo");
  const comLiberacao = await entrar("PROJETISTA", hidraulica, "Lia");
  await liberarWip("Lia");
  const tudoPara = async (quem: Navegador) =>
    (await abrir(quem, documento.id)).html +
    (await abrir(quem, documento.id, { aba: "historico" })).html +
    (await abrirFases(quem, documento.id));

  const daArquivadaOuInterno = /recusada|R01|reservada|>v[12]\b|Retomar/;
  const daCoordenacao = await tudoPara(coordenador);
  for (const sinal of ["R01", ">v2"]) expect(daCoordenacao).toContain(sinal);
  expect((await abrir(coordenador, documento.id, { rev: "R01" })).html).toContain("Escada recusada");

  const deHugo = await tudoPara(outraEquipe);
  expect(deHugo).toContain("Escada pronta");
  expect(deHugo.match(daArquivadaOuInterno)).toBeNull();
  expect(deHugo.match(/em estudo|R02/)).toBeNull();
  const deLia = await tudoPara(comLiberacao);
  expect(deLia).toContain("R02");
  expect(deLia.match(daArquivadaOuInterno)).toBeNull();

  const falha = async (acao: Promise<unknown>) => acao.then(() => null, (erro: unknown) => erro);
  const inexistente = await falha(abrir(outraEquipe, documento.id, { rev: "R77" }));
  expect(inexistente).toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  for (const quem of [outraEquipe, comLiberacao]) expect(await falha(abrir(quem, documento.id, { rev: "R01" }))).toEqual(inexistente);
  // Também a versão atual: o número dela diria quantas existem.
  for (const versao of ["1", "2", "3"]) {
    expect(await falha(abrir(comLiberacao, documento.id, { rev: "R02", versao })), versao).toEqual(inexistente);
  }
  expect((await abrir(coordenador, documento.id, { rev: "R02", versao: "1" })).title).toBe("RIA-F003 R02 v1 · CDE");
});

it("com o pedido pendente, cancelado ou devolvido, o código das páginas de quem é de fora não muda em nada (F03, C26)", async () => {
  const projetoId = projeto.id;
  const { documento } = await gravarDocumento(criarUnitOfWork(drizzle(banco)), {
    projetoId,
    disciplinaId: projeto.disciplinas.ARQ,
    autorId: projeto.coordenador.usuario.id,
    chavePrancha: "F004",
    revisoes: [
      { estado: "PUBLICADO", codigo: "RIA-F004", titulo: "Muro" },
      { estado: "WIP", codigo: "RIA-F004", titulo: "Muro em estudo" },
    ],
  });
  const documentoId = documento.id;
  const arquitetura = await cenario.equipe(projeto, "Arquitetura", ["ARQ"]);
  const ana = await cenario.membro(projeto, "ana", "PROJETISTA", arquitetura.id);
  const daEquipe = await entrar("PROJETISTA", arquitetura.id, "Bia");
  const eletrica = await cenario.equipe(projeto, "Elétrica", ["ELE"]);
  const deFora = {
    "outra equipe": await entrar("PROJETISTA", eletrica.id, "Edu"),
    obra: await entrar("OBRA"),
    leitor,
    "com a liberação de WIP": await entrar("PROJETISTA", eletrica.id, "Nina"),
  };
  await liberarWip("Nina");

  const lista = async (quem: Navegador, consulta: Record<string, string>) => {
    usarNavegador(quem);
    return desenhar(PaginaDeDocumentos({ params: Promise.resolve({ projetoId }), searchParams: Promise.resolve(consulta) }));
  };
  /** Além do que aparece: as propriedades vão inteiras no código da página, com o histórico que ainda não foi aberto. */
  const entregueAoNavegador = async (quem: Navegador) => {
    usarNavegador(quem);
    return JSON.stringify(
      await PaginaDoDocumento({ params: Promise.resolve({ projetoId, documentoId }), searchParams: Promise.resolve({}) }),
    );
  };
  const paginasDe = async (quem: Navegador) => [
    (await abrir(quem, documentoId)).html,
    await entregueAoNavegador(quem),
    await abrirFases(quem, documentoId),
    await lista(quem, {}),
    await lista(quem, { estado: "WIP" }),
    await lista(quem, { pedido: "pendente" }),
    await lista(quem, { pedido: "devolvido", doc: documentoId }),
  ];
  const paginas: Record<string, string[]> = {};
  for (const [quem, navegador] of Object.entries(deFora)) paginas[quem] = await paginasDe(navegador);
  expect(paginas["com a liberação de WIP"].join()).toContain("Muro em estudo");
  const semPedido = await paginasDe(daEquipe);

  const pedir = () => pedirAprovacao(ana.em(), { projetoId, documentoId, numero: 1, versao: 1, oQueMudou: "Texto do pedido" });
  const conferir = async (situacao: string) => {
    for (const [quem, navegador] of Object.entries(deFora)) {
      expect(await paginasDe(navegador), `${quem}, ${situacao}`).toEqual(paginas[quem]);
    }
    // Sem isto, as páginas acima poderiam nem ler o pedido.
    expect(await paginasDe(daEquipe), situacao).not.toEqual(semPedido);
  };
  const primeiro = await pedir();
  await conferir("pendente");
  await cancelarPedido(ana.em(), { projetoId, ...primeiro });
  await conferir("cancelado");
  await devolverPedido(projeto.coordenador.em(), { projetoId, ...(await pedir()), motivo: "Falta a cota" });
  await conferir("devolvido");
});

it("cada papel recebe os estados que pode ver, e quem não é do projeto não recebe nada", async () => {
  const dados = { projetoId: projeto.id, documentoId: publicado.documento.id };
  const estados = async (papel: string, equipeId?: string) => {
    const pessoa = await cenario.membro(projeto, `pessoa-${papel.toLowerCase()}`, papel, equipeId);
    return (await abrirDocumento(pessoa.em(), dados)).estados;
  };
  expect((await abrirDocumento(projeto.coordenador.em(), dados)).estados).toEqual(ESTADOS);
  expect(await estados("OBRA")).toEqual(["PUBLICADO"]);
  expect(await estados("LEITOR")).toEqual(["PUBLICADO"]);
  const estrutura = await cenario.equipe(projeto, "Estrutura", ["EST"]);
  expect(await estados("PROJETISTA", estrutura.id)).toEqual(ESTADOS);
  const deFora = await cenario.conta("de-fora");
  expect(await codigoDoErro(abrirDocumento(deFora.em(), dados))).toBe("NAO_ENCONTRADO");
});

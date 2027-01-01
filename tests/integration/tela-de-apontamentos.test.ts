import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/pglite";
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { criarContaDoConvite } from "@/app/(conta)/actions";
import {
  abrirApontamentoAction,
  alterarStatusApontamentoAction,
  alterarVisibilidadeApontamentoAction,
  atualizarApontamentoAction,
  comentarApontamentoAction,
  criarApontamentoAction,
  listarApontamentosAction,
  prepararNovoApontamentoAction,
  reabrirApontamentoAction,
  vincularPranchaApontamentoAction,
} from "@/app/(sessao)/p/[projetoId]/apontamentos/actions";
import PaginaDeApontamentos, { generateMetadata } from "@/app/(sessao)/p/[projetoId]/apontamentos/page";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
import { criarApontamento } from "@/core/use-cases/criar-apontamento";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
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
  useRouter: () => ({ push: () => undefined, refresh: () => undefined, replace: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));

const NAO_ENCONTRADO = "NEXT_HTTP_ERROR_FALLBACK;404";

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let banco: Awaited<ReturnType<typeof abrirBancoLocal>>;
let unitOfWork: ReturnType<typeof criarUnitOfWork>;
let cenario: Cenario;
let projeto: MontagemDeProjeto;
let equipeArq: string;
let equipeEst: string;
let equipeHid: string;
let docArq: DocumentoGravado;
let apontamentoInicialId: string;

beforeAll(async () => {
  provedor = await provedorLocal();
  for (const [nome, valor] of Object.entries({
    APP_RUNTIME: "local",
    APP_LOCAL_DIR: provedor.pasta,
    VERCEL: "",
    VERCEL_ENV: "",
  })) {
    vi.stubEnv(nome, valor);
  }
  banco = await abrirBancoLocal(provedor.pasta);
  unitOfWork = criarUnitOfWork(drizzle(banco));
  cenario = criarCenario(unitOfWork);
  projeto = await cenario.projeto("APT");
  equipeArq = (await cenario.equipe(projeto, "Arquitetura", ["ARQ"])).id;
  equipeEst = (await cenario.equipe(projeto, "Estrutura", ["EST"])).id;
  equipeHid = (await cenario.equipe(projeto, "Hidráulica", ["HID"])).id;

  const ana = await cenario.membro(projeto, "ana-arq", "PROJETISTA", equipeArq);
  docArq = await gravarDocumento(unitOfWork, {
    projetoId: projeto.id,
    disciplinaId: projeto.disciplinas.ARQ,
    chavePrancha: "ARQ-01",
    autorId: ana.usuario.id,
    revisoes: [{ estado: "COMPARTILHADO", codigo: "APT-ARQ-EX-PL-001", titulo: "Planta Térreo" }],
  });

  const criado = await criarApontamento(ana.em(), {
    projetoId: projeto.id,
    disciplinaId: projeto.disciplinas.ARQ,
    titulo: "Conferir shaft na prancha",
    descricao: "Verificar alinhamento com pilar P3",
    pavimento: "Térreo",
    local: "Eixo B-3",
    prioridade: "ALTA",
    responsavelId: ana.usuario.id,
    prazo: "2027-02-20",
    visibilidade: "EQUIPES_SELECIONADAS",
    equipesVisiveisIds: [equipeEst],
  });
  apontamentoInicialId = criado.apontamentoId;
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
    await digestDe(PaginaDeApontamentos(dadosDe(consulta, projetoId))),
  ];
}

async function abrir(consulta: Record<string, string> = {}): Promise<string> {
  const falhas: unknown[] = [];
  const { prelude } = await prerender((await PaginaDeApontamentos(dadosDe(consulta))) as ReactNode, {
    onError: (erro) => void falhas.push(erro),
  });
  const html = await new Response(prelude).text();
  expect(falhas).toEqual([]);
  await terminarOQueFicouParaDepois();
  return html;
}

describe("tela /p/[projetoId]/apontamentos", () => {
  it("sem sessão, redireciona para /entrar preservando endereço completo (C30)", async () => {
    const semSessao = usarNavegador();
    const consultas: Record<string, string>[] = [{}, { visao: "kanban", disciplina: projeto.disciplinas.ARQ }];
    for (const consulta of consultas) {
      const busca = new URLSearchParams(consulta).toString();
      const voltar = encodeURIComponent(`/p/${projeto.id}/apontamentos${busca && `?${busca}`}`);
      expect(await recusasDe(semSessao, consulta)).toEqual(
        Array(2).fill(`NEXT_REDIRECT;replace;/entrar?voltar=${voltar};307;`),
      );
    }
  });

  it("OBRA, LEITOR e adminGeral não membro recebem 404 e não veem Apontamentos no menu (C31/C49)", async () => {
    const admin = await entrar("COORDENADOR");
    await concederAdministrador({ unitOfWork, agora: AGORA }, admin.email);
    expect(await recusasDe(admin.navegador)).toEqual(Array(2).fill("SEM ERRO"));
    await removerMembro(projeto.coordenador.em(), { projetoId: projeto.id, membroId: admin.membroId });

    for (const pessoa of [await entrar("OBRA"), await entrar("LEITOR"), admin]) {
      const consultas: Record<string, string>[] = [{}, { visao: "tabela" }, { apontamento: apontamentoInicialId }];
      for (const consulta of consultas) {
        expect(await recusasDe(pessoa.navegador, consulta), pessoa.email).toEqual(Array(2).fill(NAO_ENCONTRADO));
      }
      const contexto = { unitOfWork, identidade: pessoa.usuario.identidade, agora: AGORA };
      const { menu } = await abrirProjeto(contexto, { projetoId: projeto.id });
      expect(menu.map(({ tela }) => tela)).not.toContain("APONTAMENTOS");
    }
  });

  it("coordenação e equipe visível renderizam Cards, Tabela, Kanban e inspetor; equipe fora da visibilidade não vê", async () => {
    const coord = await entrar("COORDENADOR");
    usarNavegador(coord.navegador);

    const cards = await abrir();
    expect(cards).toContain("Conferir shaft na prancha");
    expect(cards).toContain("Avulso");

    const tabela = await abrir({ visao: "tabela" });
    expect(tabela).toContain("Conferir shaft na prancha");
    expect(tabela).toContain("Lista de apontamentos");

    const kanban = await abrir({ visao: "kanban" });
    expect(kanban).toContain("Quadro Kanban de apontamentos");
    expect(kanban).toContain("Conferir shaft na prancha");

    const comDetalhe = await abrir({ apontamento: apontamentoInicialId });
    expect(comDetalhe).toContain("Verificar alinhamento com pilar P3");
    expect(comDetalhe).toContain("Quem vê:");
    expect(comDetalhe).toContain("Vincular prancha");

    const inexistente = await abrir({ apontamento: randomUUID() });
    expect(inexistente).toContain("Apontamento não encontrado");
    expect(inexistente).toContain("Conferir shaft na prancha");

    // Equipe EST está marcada em EQUIPES_SELECIONADAS → vê
    const est = await entrar("PROJETISTA", equipeEst);
    usarNavegador(est.navegador);
    expect(await abrir()).toContain("Conferir shaft na prancha");

    // Equipe HID não está marcada → não vê nem na lista nem na URL direta
    const hid = await entrar("PROJETISTA", equipeHid);
    usarNavegador(hid.navegador);
    const htmlHid = await abrir({ apontamento: apontamentoInicialId });
    expect(htmlHid).not.toContain("Conferir shaft na prancha");
    expect(htmlHid).toContain("Apontamento não encontrado");
  });

  it("Server Actions de apontamentos executam o ciclo completo e atualizam contadores no menu e Meus projetos", async () => {
    const arq = await entrar("PROJETISTA", equipeArq);
    const hid = await entrar("PROJETISTA", equipeHid);

    usarNavegador(arq.navegador);
    const opcoes = await prepararNovoApontamentoAction({ projetoId: projeto.id });
    expect(opcoes.ok).toBe(true);

    const criado = await criarApontamentoAction({
      projetoId: projeto.id,
      disciplinaId: projeto.disciplinas.ARQ,
      titulo: "Compatibilizar grelha no forro",
      pavimento: "1º Pavimento",
      prioridade: "MEDIA",
      responsavelId: arq.usuario.id,
      prazo: "2027-03-01",
      visibilidade: "INTERNO",
    });
    expect(criado).toEqual({ ok: true, dados: { apontamentoId: expect.any(String) } });
    const apontamentoId = (criado as { ok: true; dados: { apontamentoId: string } }).dados.apontamentoId;

    // Contador do menu e Meus projetos refletem pendência para `arq`
    const ctxArq = { unitOfWork, identidade: arq.usuario.identidade, agora: AGORA };
    const { menu } = await abrirProjeto(ctxArq, { projetoId: projeto.id });
    expect(menu.find(({ tela }) => tela === "APONTAMENTOS")?.contagem).toBe(1);
    const meus = await listarMeusProjetos(ctxArq);
    expect(meus.projetos.find(({ projeto: p }) => p.id === projeto.id)?.apontamentosPendentes).toBe(1);

    // Equipe HID não vê enquanto INTERNO
    usarNavegador(hid.navegador);
    expect(await abrirApontamentoAction({ projetoId: projeto.id, apontamentoId })).toMatchObject({
      ok: false,
      erro: { codigo: "NAO_ENCONTRADO" },
    });

    // Equipe ARQ atualiza, libera para HID, vincula prancha, comenta, inicia, resolve, encerra e reabre
    usarNavegador(arq.navegador);
    expect(
      await atualizarApontamentoAction({
        projetoId: projeto.id,
        apontamentoId,
        local: "Hall principal",
      }),
    ).toMatchObject({ ok: true });

    expect(
      await alterarVisibilidadeApontamentoAction({
        projetoId: projeto.id,
        apontamentoId,
        visibilidade: "EQUIPES_SELECIONADAS",
        equipesVisiveisIds: [equipeHid],
      }),
    ).toMatchObject({ ok: true, dados: { visibilidade: "EQUIPES_SELECIONADAS", equipesVisiveisIds: [equipeHid] } });

    // Agora HID passa a ver e pode comentar
    usarNavegador(hid.navegador);
    const abertoPorHid = await abrirApontamentoAction({ projetoId: projeto.id, apontamentoId });
    expect(abertoPorHid.ok).toBe(true);
    expect(
      await comentarApontamentoAction({
        projetoId: projeto.id,
        apontamentoId,
        texto: "Ajustaremos a tubulação.",
      }),
    ).toMatchObject({ ok: true });

    usarNavegador(arq.navegador);
    expect(
      await vincularPranchaApontamentoAction({
        projetoId: projeto.id,
        apontamentoId,
        documentoId: docArq.documento.id,
        revisaoId: docArq.revisoes[0].id,
      }),
    ).toMatchObject({ ok: true });

    expect(
      await alterarStatusApontamentoAction({ projetoId: projeto.id, apontamentoId, acao: "INICIAR" }),
    ).toMatchObject({ ok: true, dados: { status: "EM_ANDAMENTO" } });

    expect(
      await alterarStatusApontamentoAction({
        projetoId: projeto.id,
        apontamentoId,
        acao: "RESOLVER",
        resolvidoNaRevisaoId: docArq.revisoes[0].id,
      }),
    ).toMatchObject({ ok: true, dados: { status: "RESOLVIDO" } });

    expect(
      await alterarStatusApontamentoAction({ projetoId: projeto.id, apontamentoId, acao: "ENCERRAR" }),
    ).toMatchObject({ ok: true, dados: { status: "ENCERRADO" } });

    // Depois de encerrar, pendência some do menu (contagem omitida quando 0)
    const { menu: menuApos } = await abrirProjeto(ctxArq, { projetoId: projeto.id });
    expect(menuApos.find(({ tela }) => tela === "APONTAMENTOS")?.contagem).toBeUndefined();

    expect(await reabrirApontamentoAction({ projetoId: projeto.id, apontamentoId })).toMatchObject({
      ok: true,
      dados: { status: "EM_ANDAMENTO" },
    });

    const listados = await listarApontamentosAction({
      projetoId: projeto.id,
      filtros: { disciplinaId: projeto.disciplinas.ARQ, vinculo: "COM_PRANCHA" },
    });
    expect(listados.ok).toBe(true);
    if (listados.ok) {
      expect(listados.dados.itens.some((item) => item.id === apontamentoId)).toBe(true);
    }
  });
});

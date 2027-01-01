import { drizzle } from "drizzle-orm/pglite";
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { criarContaDoConvite } from "@/app/(conta)/actions";
import { abrirApontamentoAction, criarApontamentoAction } from "@/app/(sessao)/p/[projetoId]/apontamentos/actions";
import { aprovarPedido } from "@/app/(sessao)/p/[projetoId]/aprovacoes/actions";
import PaginaDeAprovacoes from "@/app/(sessao)/p/[projetoId]/aprovacoes/page";
import { pedirAprovacao } from "@/app/(sessao)/p/[projetoId]/documentos/actions";
import PaginaDoDocumento from "@/app/(sessao)/p/[projetoId]/documentos/[documentoId]/page";
import PaginaDeDocumentos from "@/app/(sessao)/p/[projetoId]/documentos/page";
import { encerrarContainer } from "@/infra/container";
import { abrirBancoLocal } from "@/infra/db/conexao-local";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { criarCenario, type Cenario, type MontagemDeProjeto } from "../apoio/cenario";
import { gravarDocumento, type DocumentoGravado } from "./apoio/documentos";
import { terminarOQueFicouParaDepois, usarNavegador } from "./apoio/next-de-teste";
import { provedorLocal } from "./apoio/provedores-de-auth";

vi.mock("next/headers", async () => (await import("./apoio/next-de-teste")).nextHeaders);
vi.mock("next/server", async () => (await import("./apoio/next-de-teste")).nextServer);
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => undefined, refresh: () => undefined, replace: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let banco: Awaited<ReturnType<typeof abrirBancoLocal>>;
let unitOfWork: ReturnType<typeof criarUnitOfWork>;
let cenario: Cenario;
let projeto: MontagemDeProjeto;
let equipeArq: string;
let equipeEst: string;
let equipeHid: string;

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
  projeto = await cenario.projeto("F04E5");
  equipeArq = (await cenario.equipe(projeto, "Arquitetura", ["ARQ"])).id;
  equipeEst = (await cenario.equipe(projeto, "Estrutura", ["EST"])).id;
  equipeHid = (await cenario.equipe(projeto, "Hidráulica", ["HID"])).id;
});

afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

async function entrar(nome: string, papel: string, equipeId: string | null = null) {
  const email = provedor.emailNovo();
  const { token } = await cenario.convidar(projeto, email, papel, equipeId);
  const navegador = usarNavegador();
  expect((await criarContaDoConvite({ token: token!, nome, senha: "senha de quem entrou" })).ok).toBe(true);
  await terminarOQueFicouParaDepois();
  const usuario = (await unitOfWork.run(({ usuarios }) => usuarios.porEmail(email)))!;
  return { navegador, usuario };
}

async function renderizar(elemento: Promise<ReactNode>): Promise<string> {
  const falhas: unknown[] = [];
  const { prelude } = await prerender(await elemento, {
    onError: (erro) => void falhas.push(erro),
  });
  const html = await new Response(prelude).text();
  expect(falhas).toEqual([]);
  await terminarOQueFicouParaDepois();
  return html;
}

describe("Estágio 5 — Página do Documento, Inspetor e Aprovações com Apontamentos", () => {
  it("exibe aba Apontamentos na página do documento e no inspetor para projetista/coordenação, e omite para OBRA e LEITOR (C40/C49)", async () => {
    const ana = await entrar("Ana Arq", "PROJETISTA", equipeArq);
    const obra = await entrar("Bruno Obra", "OBRA");
    const leitor = await entrar("Lia Leitora", "LEITOR");

    const doc: DocumentoGravado = await gravarDocumento(unitOfWork, {
      projetoId: projeto.id,
      disciplinaId: projeto.disciplinas.ARQ,
      chavePrancha: "ARQ-DOC-01",
      autorId: ana.usuario.id,
      revisoes: [
        {
          estado: "PUBLICADO",
          codigo: "F04-ARQ-EX-PL-001",
          titulo: "Planta Pavimento Tipo",
        },
      ],
    });

    usarNavegador(ana.navegador);
    const criado = await criarApontamentoAction({
      projetoId: projeto.id,
      documentoId: doc.documento.id,
      revisaoId: doc.revisoes[0].id,
      titulo: "Ajustar largura do corredor",
      pavimento: "1º Pavimento",
      responsavelId: ana.usuario.id,
      prazo: "2027-03-15",
      visibilidade: "TODAS_EQUIPES",
      posicao: {
        tipo: "PRANCHA",
        arquivoId: doc.arquivos[0].id,
        pagina: 1,
        x: 0.35,
        y: 0.45,
      },
    });
    expect(criado.ok).toBe(true);
    const apontamentoId = criado.ok ? criado.dados.apontamentoId : "";

    // Projetista vê a aba Apontamentos e reproduz seleção via ?aba=apontamentos&apontamento=<id>
    const htmlDocProjetista = await renderizar(
      PaginaDoDocumento({
        params: Promise.resolve({ projetoId: projeto.id, documentoId: doc.documento.id }),
        searchParams: Promise.resolve({ aba: "apontamentos", apontamento: apontamentoId }),
      }),
    );
    expect(htmlDocProjetista).toContain("Apontamentos (1)");
    expect(htmlDocProjetista).toContain("Ajustar largura do corredor");

    // Projetista vê a aba Apontamentos no inspetor da tela Documentos
    const htmlInspetorProjetista = await renderizar(
      PaginaDeDocumentos({
        params: Promise.resolve({ projetoId: projeto.id }),
        searchParams: Promise.resolve({ doc: doc.documento.id }),
      }),
    );
    expect(htmlInspetorProjetista).toContain("Apontamentos (1)");

    // OBRA e LEITOR nunca veem aba Apontamentos (nem na página do documento nem no inspetor)
    for (const semAcesso of [obra, leitor]) {
      usarNavegador(semAcesso.navegador);
      const htmlDoc = await renderizar(
        PaginaDoDocumento({
          params: Promise.resolve({ projetoId: projeto.id, documentoId: doc.documento.id }),
          searchParams: Promise.resolve({ aba: "apontamentos", apontamento: apontamentoId }),
        }),
      );
      expect(htmlDoc).not.toContain("Apontamentos (");
      expect(htmlDoc).not.toContain("Ajustar largura do corredor");

      const htmlInspetor = await renderizar(
        PaginaDeDocumentos({
          params: Promise.resolve({ projetoId: projeto.id }),
          searchParams: Promise.resolve({ doc: doc.documento.id }),
        }),
      );
      expect(htmlInspetor).not.toContain("Apontamentos (");
    }
  });

  it("pedirAprovacao action agenda destinos (RESOLVER e LIBERAR_VISIBILIDADE com equipes), mesa de Aprovações exibe alertas não bloqueantes em Pedidos e Publicar, e aprovar aplica atomicamente (C45/C47)", async () => {
    const coord = await entrar("Carla Coord", "COORDENADOR");
    const ana = await entrar("Ana Arq", "PROJETISTA", equipeArq);
    const beto = await entrar("Beto Est", "PROJETISTA", equipeEst);
    const helio = await entrar("Hélio Hid", "PROJETISTA", equipeHid);

    const doc: DocumentoGravado = await gravarDocumento(unitOfWork, {
      projetoId: projeto.id,
      disciplinaId: projeto.disciplinas.ARQ,
      chavePrancha: "ARQ-DOC-02",
      autorId: ana.usuario.id,
      revisoes: [
        {
          estado: "WIP",
          codigo: "F04-ARQ-EX-PL-002",
          titulo: "Planta Cobertura",
        },
      ],
    });
    const revWip = doc.revisoes[0];

    usarNavegador(ana.navegador);
    const apResolver = await criarApontamentoAction({
      projetoId: projeto.id,
      documentoId: doc.documento.id,
      revisaoId: revWip.id,
      titulo: "Corrigir cota da platibanda",
      pavimento: "Cobertura",
      responsavelId: ana.usuario.id,
      prazo: "2027-03-20",
      visibilidade: "INTERNO",
    });
    const apLiberar = await criarApontamentoAction({
      projetoId: projeto.id,
      documentoId: doc.documento.id,
      revisaoId: revWip.id,
      titulo: "Compatibilizar viga da caixa d'água",
      pavimento: "Cobertura",
      responsavelId: ana.usuario.id,
      prazo: "2027-03-22",
      visibilidade: "INTERNO",
    });
    expect(apResolver.ok && apLiberar.ok).toBe(true);
    if (!apResolver.ok || !apLiberar.ok) return;

    const pedido = await pedirAprovacao({
      projetoId: projeto.id,
      documentoId: doc.documento.id,
      numero: revWip.numero,
      versao: 1,
      oQueMudou: "Revisão para compatibilização estrutural",
      destinos: [
        { apontamentoId: apResolver.dados.apontamentoId, destino: "RESOLVER" },
        {
          apontamentoId: apLiberar.dados.apontamentoId,
          destino: "LIBERAR_VISIBILIDADE",
          novaVisibilidade: "EQUIPES_SELECIONADAS",
          novasEquipesIds: [equipeEst],
          novoResponsavelId: beto.usuario.id,
        },
      ],
    });
    expect(pedido.ok).toBe(true);
    if (!pedido.ok) return;

    // Mesa de Aprovações (Pedidos) mostra os apontamentos em aberto com os destinos agendados e texto não bloqueante
    usarNavegador(coord.navegador);
    const htmlPedidos = await renderizar(
      PaginaDeAprovacoes({
        params: Promise.resolve({ projetoId: projeto.id }),
        searchParams: Promise.resolve({ item: revWip.id }),
      }),
    );
    expect(htmlPedidos).toContain("Apontamentos em aberto (2)");
    expect(htmlPedidos).toContain("Estes apontamentos não impedem aprovar nem publicar.");
    expect(htmlPedidos).toContain("Será marcado como resolvido nesta revisão");
    expect(htmlPedidos).toContain("Será liberado para: Estrutura");
    expect(htmlPedidos).toContain("Novo responsável: Beto Est");

    // Aprovar o pedido aplica atomicamente os destinos agendados
    const aprovacao = await aprovarPedido({
      projetoId: projeto.id,
      submissaoId: pedido.dados.submissaoId,
    });
    expect(aprovacao.ok).toBe(true);

    // Equipe Estrutura (selecionada) vê o apontamento promovido e é o novo responsável
    usarNavegador(beto.navegador);
    const abertoEst = await abrirApontamentoAction({
      projetoId: projeto.id,
      apontamentoId: apLiberar.dados.apontamentoId,
    });
    expect(abertoEst.ok).toBe(true);
    if (abertoEst.ok) {
      expect(abertoEst.dados.visibilidade).toBe("EQUIPES_SELECIONADAS");
      expect(abertoEst.dados.responsavel.id).toBe(beto.usuario.id);
    }

    // Equipe Hidráulica (não selecionada) continua sem acesso
    usarNavegador(helio.navegador);
    const abertoHid = await abrirApontamentoAction({
      projetoId: projeto.id,
      apontamentoId: apLiberar.dados.apontamentoId,
    });
    expect(abertoHid).toMatchObject({ ok: false, erro: { codigo: "NAO_ENCONTRADO" } });

    // O apontamento marcado para resolver agora aparece como RESOLVIDO
    usarNavegador(coord.navegador);
    const resolvido = await abrirApontamentoAction({
      projetoId: projeto.id,
      apontamentoId: apResolver.dados.apontamentoId,
    });
    expect(resolvido.ok).toBe(true);
    if (resolvido.ok) {
      expect(resolvido.dados.status).toBe("RESOLVIDO");
      expect(resolvido.dados.resolvidoNaRevisao?.revisaoId).toBe(revWip.id);
    }

    // Na aba Publicar, a revisão compartilhada continua mostrando o alerta não bloqueante de apontamentos em aberto (C47)
    const htmlPublicar = await renderizar(
      PaginaDeAprovacoes({
        params: Promise.resolve({ projetoId: projeto.id }),
        searchParams: Promise.resolve({ aba: "publicar", item: revWip.id }),
      }),
    );
    expect(htmlPublicar).toContain("Apontamentos em aberto (2)");
    expect(htmlPublicar).toContain("Estes apontamentos não impedem aprovar nem publicar.");
  });
});

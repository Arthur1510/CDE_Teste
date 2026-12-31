import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/pglite";
import type { ReactElement } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { criarContaDoConvite } from "@/app/(conta)/actions";
import PaginaDeDocumentos, { generateMetadata as metadadosDosDocumentos } from "@/app/(sessao)/p/[projetoId]/documentos/page";
import PaginaDeFases, { generateMetadata as metadadosDasFases } from "@/app/(sessao)/p/[projetoId]/documentos/[documentoId]/fases/page";
import PaginaDoDocumento, { generateMetadata } from "@/app/(sessao)/p/[projetoId]/documentos/[documentoId]/page";
import PaginaDeEnvio, { generateMetadata as metadadosDoEnvio } from "@/app/(sessao)/p/[projetoId]/enviar/page";
import { novaPasta } from "@/core/domain/pasta";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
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

const NAO_ENCONTRADO = "NEXT_HTTP_ERROR_FALLBACK;404";

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let unitOfWork: ReturnType<typeof criarUnitOfWork>;
let cenario: Cenario;
let ria: MontagemDeProjeto;
let prancha: DocumentoGravado;
let noLegal: DocumentoGravado;
let emPlantas: DocumentoGravado;
let doIpe: DocumentoGravado;
let entrar: (papel: string, equipeId?: string, projeto?: MontagemDeProjeto) => Promise<{ navegador: Navegador; membroId: string }>;
let equipes: Record<"arquitetura" | "estrutura", string>;
let pastaId: string;

beforeAll(async () => {
  provedor = await provedorLocal();
  for (const [nome, valor] of Object.entries({ APP_RUNTIME: "local", APP_LOCAL_DIR: provedor.pasta, VERCEL: "", VERCEL_ENV: "" })) {
    vi.stubEnv(nome, valor);
  }
  unitOfWork = criarUnitOfWork(drizzle(await abrirBancoLocal(provedor.pasta)));
  cenario = criarCenario(unitOfWork);
  ria = await cenario.projeto("RIA");
  const ipe = await cenario.projeto("IPE");
  equipes = {
    arquitetura: (await cenario.equipe(ria, "Arquitetura", ["ARQ"])).id,
    estrutura: (await cenario.equipe(ria, "Estrutura", ["EST"])).id,
  };
  const { ARQ } = ria.disciplinas;
  const comum = { projetoId: ria.id, disciplinaId: ARQ, autorId: ria.coordenador.usuario.id };
  const plantas = novaPasta({ projetoId: ria.id, disciplinaId: ARQ, fase: "EXECUTIVO", maeId: null, nome: "Plantas" }, [], AGORA);
  pastaId = plantas.id;
  await unitOfWork.run(async ({ documentos, projetos }) => {
    await documentos.salvarPasta(plantas);
    const atual = await projetos.estrutura(ria.id);
    await projetos.salvarEstrutura({
      ...atual,
      fasesPorDisciplina: { ...atual.fasesPorDisciplina, [ARQ]: ["LEGAL", "EXECUTIVO"] },
      fasesDaObra: ["EXECUTIVO"],
    });
  });
  prancha = await gravarDocumento(unitOfWork, {
    ...comum,
    chavePrancha: "F001",
    revisoes: [
      { estado: "PUBLICADO", titulo: "Planta do térreo", versoes: [["PDF"], ["PDF"]] },
      { estado: "WIP", titulo: "Estudo secreto", versoes: [["PDF"], ["PDF"]] },
    ],
  });
  noLegal = await gravarDocumento(unitOfWork, {
    ...comum,
    fase: "LEGAL",
    chavePrancha: "F001",
    revisoes: [{ estado: "PUBLICADO", titulo: "Aprovação da prefeitura" }],
  });
  emPlantas = await gravarDocumento(unitOfWork, {
    ...comum,
    chavePrancha: "F002",
    pastaId,
    revisoes: [{ estado: "WIP", titulo: "Corte em estudo", versoes: [["PDF"], ["PDF"]] }],
  });
  doIpe = await gravarDocumento(unitOfWork, {
    projetoId: ipe.id,
    disciplinaId: ipe.disciplinas.ARQ,
    autorId: ipe.coordenador.usuario.id,
    chavePrancha: "F001",
    revisoes: [{ estado: "PUBLICADO" }],
  });
  entrar = async (papel, equipeId, projeto = ria) => {
    const email = provedor.emailNovo();
    const { token } = await cenario.convidar(projeto, email, papel, equipeId ?? null);
    const navegador = usarNavegador();
    expect((await criarContaDoConvite({ token: token!, nome: papel, senha: "senha de quem entrou" })).ok).toBe(true);
    await terminarOQueFicouParaDepois();
    const usuario = await unitOfWork.run(({ usuarios }) => usuarios.porEmail(email));
    const vinculo = await unitOfWork.run(({ projetos }) => projetos.membroAtivo(projeto.id, usuario!.id));
    return { navegador, membroId: vinculo!.id, email };
  };
});
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

interface Endereco {
  readonly documentoId: string;
  readonly projetoId?: string;
  readonly consulta?: Record<string, string>;
}

const dadosDe = ({ documentoId, projetoId = ria.id, consulta = {} }: Endereco) => ({
  params: Promise.resolve({ projetoId, documentoId }),
  searchParams: Promise.resolve(consulta),
});

/** O que o servidor manda ao componente de cliente: vai inteiro no payload, mesmo o que a tela não desenha. */
const enviadoAoNavegador = async (pagina: Promise<ReactElement>): Promise<string> => {
  const { children } = (await pagina).props as { children: ReactElement };
  return JSON.stringify(children.props);
};
const pagina = async (quem: Navegador, endereco: Endereco) => {
  usarNavegador(quem);
  return enviadoAoNavegador(PaginaDoDocumento(dadosDe(endereco)));
};
const fases = async (quem: Navegador, endereco: Endereco) => {
  usarNavegador(quem);
  return enviadoAoNavegador(PaginaDeFases(dadosDe(endereco)));
};
const digestDe = (acao: Promise<unknown>): Promise<string | undefined> =>
  acao.then(
    () => "SEM ERRO",
    (erro: { digest?: string }) => erro.digest,
  );

/** As duas páginas e os seus títulos: um deles que respondesse já revelaria que o documento existe. */
async function recusasDe(quem: Navegador, endereco: Endereco): Promise<(string | undefined)[]> {
  usarNavegador(quem);
  return [
    await digestDe(generateMetadata(dadosDe(endereco))),
    await digestDe(PaginaDoDocumento(dadosDe(endereco))),
    await digestDe(metadadosDasFases(dadosDe(endereco))),
    await digestDe(PaginaDeFases(dadosDe(endereco))),
  ];
}
const TUDO_NAO_ENCONTRADO = Array(4).fill(NAO_ENCONTRADO);

describe("quem não chega à página do documento nem a Fases e estados", () => {
  it("o administrador geral que não é membro não encontra o documento publicado (C55)", async () => {
    const { navegador, membroId, email } = (await entrar("LEITOR")) as Awaited<ReturnType<typeof entrar>> & { email: string };
    await concederAdministrador({ unitOfWork, agora: AGORA }, email);
    expect(await pagina(navegador, { documentoId: prancha.documento.id })).toContain("Planta do térreo");
    await removerMembro(ria.coordenador.em(), { projetoId: ria.id, membroId });
    expect(await recusasDe(navegador, { documentoId: prancha.documento.id })).toEqual(TUDO_NAO_ENCONTRADO);
  });

  it("nem encontra Documentos ou Enviar, também com uma subpasta e um painel no endereço (C55)", async () => {
    const lugar = { disciplina: ria.disciplinas.ARQ, fase: "EXECUTIVO", pasta: pastaId };
    const recusas = async (consulta: Record<string, string>) => {
      const dados = { params: Promise.resolve({ projetoId: ria.id }), searchParams: Promise.resolve(consulta) };
      return [
        await digestDe(metadadosDosDocumentos(dados)),
        await digestDe(PaginaDeDocumentos(dados)),
        await digestDe(metadadosDoEnvio(dados)),
        await digestDe(PaginaDeEnvio(dados)),
      ];
    };
    const enderecos: Record<string, string>[] = [
      {},
      ...["acesso", "nova-subpasta", "subpasta"].map((painel) => ({ ...lugar, painel })),
      { doc: prancha.documento.id, painel: "mover" },
    ];
    const daEquipe = await entrar("PROJETISTA", equipes.arquitetura);
    const administrador = (await entrar("LEITOR")) as Awaited<ReturnType<typeof entrar>> & { email: string };
    await concederAdministrador({ unitOfWork, agora: AGORA }, administrador.email);
    await removerMembro(ria.coordenador.em(), { projetoId: ria.id, membroId: administrador.membroId });
    for (const consulta of enderecos) {
      usarNavegador(daEquipe.navegador);
      expect(await recusas(consulta)).toEqual(Array(4).fill("SEM ERRO"));
      usarNavegador(administrador.navegador);
      expect(await recusas(consulta), JSON.stringify(consulta)).toEqual(TUDO_NAO_ENCONTRADO);
    }
  });

  it("quem é de outro projeto não o abre por nenhum dos dois endereços (C53)", async () => {
    const ipe = { id: doIpe.documento.projetoId };
    const { navegador } = await entrar("LEITOR");
    for (const [projetoId, documentoId] of [
      [ria.id, doIpe.documento.id],
      [ipe.id, doIpe.documento.id],
      [ipe.id, prancha.documento.id],
      [ria.id, "x"],
      [ria.id, randomUUID()],
      ["x", prancha.documento.id],
    ]) {
      expect(await recusasDe(navegador, { projetoId, documentoId }), `${projetoId} ${documentoId}`).toEqual(TUDO_NAO_ENCONTRADO);
    }
  });

  it("sem sessão, vai para a entrada, e a resposta é a mesma para um documento que não existe", async () => {
    const semSessao = usarNavegador();
    for (const documentoId of [prancha.documento.id, emPlantas.documento.id, randomUUID()]) {
      const voltar = encodeURIComponent(`/p/${ria.id}/documentos/${documentoId}`);
      const recusas = await recusasDe(semSessao, { documentoId });
      expect(recusas).toEqual(["", "", "%2Ffases", "%2Ffases"].map((fim) => `NEXT_REDIRECT;replace;/entrar?voltar=${voltar}${fim};307;`));
    }
  });
});

describe("o que vai ao navegador de quem vê só uma parte (C54, C57, C68)", () => {
  it("a obra não encontra a publicada de uma fase que não recebe, nem a vê ao lado da que recebe", async () => {
    const { navegador } = await entrar("OBRA");
    expect(await recusasDe(navegador, { documentoId: noLegal.documento.id })).toEqual(TUDO_NAO_ENCONTRADO);
    const enviado = (await pagina(navegador, { documentoId: prancha.documento.id })) + (await fases(navegador, { documentoId: prancha.documento.id }));
    expect(enviado).toContain("Planta do térreo");
    expect(enviado).not.toContain(noLegal.documento.id);
    expect(enviado).not.toMatch(/prefeitura|secreto|WIP|R01|"versoes"|"versao":"v|"oQueMudou"|"nota"|"retomar"|"soNaAnterior"|"acessos"/);
  });

  it("o projetista de outra equipe não recebe o WIP, as versões internas nem quem baixou", async () => {
    const { navegador } = await entrar("PROJETISTA", equipes.estrutura);
    const enviado = await pagina(navegador, { documentoId: prancha.documento.id });
    expect(enviado).toContain("Planta do térreo");
    expect(enviado).not.toMatch(/secreto|WIP|R01|"versoes"|"versao":"v|"oQueMudou"|"nota"|"retomar"|"soNaAnterior"|"acessos"/);
    const [publicada, wip] = prancha.revisoes;
    const ocultos = prancha.arquivos.filter(({ revisaoId, versaoInterna }) => revisaoId === wip.id || versaoInterna < publicada.versaoAtual);
    expect(ocultos).toHaveLength(3);
    for (const { id } of ocultos) expect(enviado).not.toContain(id);
    expect(await fases(navegador, { documentoId: prancha.documento.id })).not.toMatch(/R01/);

    const daEquipe = (await entrar("PROJETISTA", equipes.arquitetura)).navegador;
    const completo = await pagina(daEquipe, { documentoId: prancha.documento.id });
    for (const { id } of ocultos) expect(completo).toContain(id);
  });

  it("quem vê o WIP por uma liberação não recebe o número da versão nem as anteriores, e o perde ao encerrar", async () => {
    const { navegador, membroId } = await entrar("LEITOR");
    const documentoId = emPlantas.documento.id;
    expect(await recusasDe(navegador, { documentoId })).toEqual(TUDO_NAO_ENCONTRADO);
    const liberacao = {
      id: randomUUID(),
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      fase: "EXECUTIVO",
      pastaId,
      para: { tipo: "MEMBRO", id: membroId },
      estados: ["WIP"],
      validoAte: null,
      liberadaPor: ria.coordenador.usuario.id,
      criadaEm: AGORA,
      encerradaEm: null,
    } as const;
    await unitOfWork.run(({ projetos }) => projetos.salvarLiberacao(liberacao));
    const enviado = await pagina(navegador, { documentoId });
    expect(enviado).toContain("Corte em estudo");
    expect(enviado).not.toMatch(/"versoes"|"versao":"v|"oQueMudou"|"nota"|"retomar"|"soNaAnterior"|\bv[12]\b/);
    expect(enviado).not.toContain(emPlantas.arquivos[0].id);
    expect(enviado).toContain(emPlantas.arquivos[1].id);
    expect(await pagina(navegador, { documentoId: prancha.documento.id })).not.toMatch(/secreto|R01/);

    await unitOfWork.run(({ projetos }) => projetos.salvarLiberacao({ ...liberacao, encerradaEm: AGORA }));
    expect(await recusasDe(navegador, { documentoId })).toEqual(TUDO_NAO_ENCONTRADO);
  });
});

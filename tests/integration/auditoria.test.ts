import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/pglite";
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { criarContaDoConvite } from "@/app/(conta)/actions";
import PaginaDeAuditoria, { generateMetadata } from "@/app/(sessao)/p/[projetoId]/auditoria/page";
import {
  chaveDefinitivaDeImagem,
  type ApontamentoDeProjeto,
  type ComentarioDeApontamento,
  type ImagemDeApontamento,
} from "@/core/domain/apontamento";
import { TIPOS_DE_EVENTO_DO_PROJETO } from "@/core/domain/auditoria";
import type { EventoAuditavel } from "@/core/domain/eventos";
import {
  acessoLiberado,
  acessoRemovido,
  apontamentoAtualizado,
  apontamentoComentado,
  apontamentoCriado,
  apontamentoImagemAnexada,
  apontamentoImagemRemovida,
  apontamentoPranchaVinculada,
  apontamentoReaberto,
  apontamentoSeguiuFase,
  apontamentoStatusAlterado,
  apontamentoVisibilidadeAlterada,
  aprovacaoPedida,
  arquivoBaixado,
  arquivoEnviado,
  conviteAceito,
  conviteCancelado,
  conviteCriado,
  conviteRenovado,
  disciplinaAlterada,
  equipeAlterada,
  equipeCriada,
  estruturaDefinida,
  formatosDefinidos,
  membroAlterado,
  padraoDefinido,
  pastaMovida,
  pastaRenomeada,
  pedidoCancelado,
  pedidoDevolvido,
  pranchaAberta,
  projetoRenomeado,
  revisaoArquivada,
  revisaoCompartilhada,
  revisaoPublicada,
  revisaoRetomada,
} from "@/core/domain/eventos";
import { PADRAO_INICIAL } from "@/core/domain/padrao-nomenclatura";
import { novaLiberacao } from "@/core/domain/liberacao-pasta";
import { novaPasta } from "@/core/domain/pasta";
import { aprovarPedido, cancelarPedido, devolverPedido, pedirAprovacao as criarSubmissao } from "@/core/domain/submissao";
import { lerEmail } from "@/core/domain/usuario";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
import { consultarAuditoria, REGISTROS_POR_PAGINA } from "@/core/use-cases/consultar-auditoria";
import { devolverPedido as devolverPedidoCaso } from "@/core/use-cases/decidir-pedido";
import { cadastrarDisciplinas, excluirDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import { criarEquipe, excluirEquipe } from "@/core/use-cases/gerenciar-equipes";
import { listarDocumentos } from "@/core/use-cases/listar-documentos";
import { listarFila } from "@/core/use-cases/listar-fila";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { pedirAprovacao } from "@/core/use-cases/pedir-aprovacao";
import { liberarAcesso, removerAcesso } from "@/core/use-cases/acesso-a-pasta";
import { moverDocumento } from "@/core/use-cases/mover-documento";
import { criarSubpasta, excluirSubpasta } from "@/core/use-cases/organizar-subpastas";
import { encerrarContainer } from "@/infra/container";
import { abrirBancoLocal } from "@/infra/db/conexao-local";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { AGORA, codigoDoErro, criarCenario, type Cenario, type MontagemDeProjeto } from "../apoio/cenario";
import { gravarDocumento } from "./apoio/documentos";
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

beforeAll(async () => {
  provedor = await provedorLocal();
  for (const [nome, valor] of Object.entries({ APP_RUNTIME: "local", APP_LOCAL_DIR: provedor.pasta, VERCEL: "", VERCEL_ENV: "" })) {
    vi.stubEnv(nome, valor);
  }
  banco = await abrirBancoLocal(provedor.pasta);
  unitOfWork = criarUnitOfWork(drizzle(banco));
  cenario = criarCenario(unitOfWork);
});

afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

describe("consultarAuditoria (C43, C44)", () => {
  it("traz todos os 34 tipos de evento com quem, ação e alvo legíveis, inclusive de pessoa que saiu e equipe/disciplina/subpasta excluída, e nenhum de outro projeto (C43)", async () => {
    const ria = await cenario.projeto("RIA");
    const outro = await cenario.projeto("OUT");

    const eqArq = await cenario.equipe(ria, "Arquitetura", ["ARQ"]);
    const eqTemporaria = await criarEquipe(ria.coordenador.em(), {
      projetoId: ria.id,
      nome: "Equipe Temporária",
      disciplinas: [ria.disciplinas.ELE],
    });
    const ana = await cenario.membro(ria, "ana-saiu", "PROJETISTA", eqArq.id);
    const bia = await cenario.membro(ria, "bia-leitora", "LEITOR");

    // Cria disciplina temporária, cria subpasta nela, libera acesso para equipe temporária e para membro que vai sair,
    // depois exclui a subpasta (soft delete), outra subpasta será apagada em cascata com a disciplina, exclui disciplina e equipe, e remove ana.
    const [discTemp] = await cadastrarDisciplinas(ria.coordenador.em(), {
      projetoId: ria.id,
      disciplinas: [{ codigo: "TMP", nome: "Temporária", equipeId: null }],
    });
    const estruturaAtual = await unitOfWork.run(({ projetos }) => projetos.estrutura(ria.id));
    await unitOfWork.run(({ projetos }) =>
      projetos.salvarEstrutura({
        ...estruturaAtual,
        fasesPorDisciplina: { ...estruturaAtual.fasesPorDisciplina, [discTemp.id]: ["EXECUTIVO"] },
      }),
    );

    const { pastaId: pastaCascataId } = await criarSubpasta(ria.coordenador.em(), {
      projetoId: ria.id,
      disciplinaId: discTemp.id,
      fase: "EXECUTIVO",
      maeId: null,
      nome: "Subpasta Cascata",
    });
    const { liberacaoId: libTempId } = await liberarAcesso(ria.coordenador.em(), {
      projetoId: ria.id,
      disciplinaId: discTemp.id,
      fase: "EXECUTIVO",
      pastaId: pastaCascataId,
      para: { tipo: "EQUIPE", id: eqTemporaria.id },
      estados: ["WIP"],
      ultimoDia: null,
    });
    const { liberacaoId: libMembroId } = await liberarAcesso(ria.coordenador.em(), {
      projetoId: ria.id,
      disciplinaId: discTemp.id,
      fase: "EXECUTIVO",
      pastaId: pastaCascataId,
      para: { tipo: "MEMBRO", id: ana.membroId },
      estados: ["WIP"],
      ultimoDia: null,
    });
    await removerAcesso(ria.coordenador.em(), { projetoId: ria.id, liberacaoId: libTempId });
    await removerAcesso(ria.coordenador.em(), { projetoId: ria.id, liberacaoId: libMembroId });

    // Exclui disciplina (apaga `pastaCascata` em cascata), exclui equipe temporária e remove ana.
    await excluirDisciplina(ria.coordenador.em(), { projetoId: ria.id, disciplinaId: discTemp.id });
    await excluirEquipe(ria.coordenador.em(), { projetoId: ria.id, equipeId: eqTemporaria.id });

    // Subpasta com soft-delete e movimentação de documento
    const { pastaId: pastaOrigemId } = await criarSubpasta(ria.coordenador.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      fase: "EXECUTIVO",
      maeId: null,
      nome: "Plantas Antigas",
    });
    const { pastaId: pastaDestinoId } = await criarSubpasta(ria.coordenador.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      fase: "EXECUTIVO",
      maeId: null,
      nome: "Plantas Novas",
    });
    const gravado = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      autorId: ana.usuario.id,
      chavePrancha: "F001",
      pastaId: pastaOrigemId,
      revisoes: [
        { estado: "ARQUIVADO", codigo: "RIA-ARQ-EX-PL-F001", titulo: "Planta baixa" },
        { estado: "COMPARTILHADO", codigo: "RIA-ARQ-EX-PL-F001", titulo: "Planta baixa" },
        { estado: "WIP", codigo: "RIA-ARQ-EX-PL-F001", titulo: "Planta baixa" },
      ],
    });
    await moverDocumento(ana.em(), { projetoId: ria.id, documentoId: gravado.documento.id, destinoId: pastaDestinoId });
    await excluirSubpasta(ria.coordenador.em(), { projetoId: ria.id, pastaId: pastaOrigemId });

    // Agora remove `ana` (ela saiu do projeto depois de agir)
    await removerMembro(ria.coordenador.em(), { projetoId: ria.id, membroId: ana.membroId });

    // Completa todos os 34 tipos de evento de projeto no banco (para cobrir 100% do catálogo).
    const porCoord = { usuarioId: ria.coordenador.usuario.id, agora: AGORA };
    const porAna = { usuarioId: ana.usuario.id, agora: AGORA };
    const projetoGravado = (await unitOfWork.run(({ projetos }) => projetos.porId(ria.id)))!;
    const disciplinas = await unitOfWork.run(({ projetos }) => projetos.disciplinas(ria.id));
    const discArq = disciplinas.find(({ id }) => id === ria.disciplinas.ARQ)!;
    const padrao = await unitOfWork.run(({ projetos }) => projetos.padrao(ria.id));
    const estrutura = await unitOfWork.run(({ projetos }) => projetos.estrutura(ria.id));
    const membroBia = (await unitOfWork.run(({ projetos }) => projetos.membroAtivo(ria.id, bia.usuario.id)))!;
    const conviteExemplo = {
      id: randomUUID(),
      projetoId: ria.id,
      email: lerEmail("convidado@exemplo.com"),
      papel: "PROJETISTA" as const,
      equipeId: eqArq.id,
      tokenHash: "a".repeat(64) as never,
      situacao: "PENDENTE" as const,
      validoAte: AGORA,
      criadoEm: AGORA,
    };
    const [r00, r01, r02] = gravado.revisoes;
    const subPedida = criarSubmissao(r02, [], { projetoId: ria.id, versao: 1, oQueMudou: "Cota do eixo A" }, porAna);
    const subCancelada = cancelarPedido(subPedida, porAna, null);
    const subDevolvida = devolverPedido(subPedida, "Falta a cota da escada", porCoord, null);
    const subAprovada = aprovarPedido(subPedida, porCoord, null);
    const revisaoPub = { ...r01, estado: "PUBLICADO" as const, publicadaEm: AGORA, publicadaPor: ria.coordenador.usuario.id, ressalvas: "Conferir shaft" };
    const pastaFake = novaPasta({ projetoId: ria.id, disciplinaId: discArq.id, fase: "EXECUTIVO", maeId: null, nome: "Cortes" }, [], AGORA);
    const libFake = novaLiberacao(
      {
        projetoId: ria.id,
        disciplinaId: discArq.id,
        fase: "EXECUTIVO",
        pastaId: pastaDestinoId,
        para: { tipo: "EQUIPE", id: eqArq.id },
        estados: ["WIP"],
        ultimoDia: null,
        liberadaPor: ria.coordenador.usuario.id,
      },
      [],
      AGORA,
    );

    const apId = randomUUID();
    const apontamentoExemplo: ApontamentoDeProjeto = {
      id: apId,
      projetoId: ria.id,
      tipo: "PROJETO",
      disciplinaId: ria.disciplinas.ARQ,
      documentoId: null,
      revisaoId: null,
      visibilidade: "INTERNO",
      equipesVisiveisIds: [],
      titulo: "Ajustar cota do hall",
      descricao: null,
      pavimento: "Térreo",
      local: null,
      prioridade: "MEDIA",
      status: "ABERTO",
      responsavelId: ana.usuario.id,
      prazo: "2027-02-01",
      posicao: null,
      documentoRelacionadoId: null,
      resolvidoNaRevisaoId: null,
      autorId: ria.coordenador.usuario.id,
      criadoEm: AGORA,
      atualizadoEm: AGORA,
    };
    const apontamentoVinculado = {
      ...apontamentoExemplo,
      documentoId: gravado.documento.id,
      revisaoId: r02.id,
    };
    const apontamentoVisivel = {
      ...apontamentoVinculado,
      visibilidade: "EQUIPES_SELECIONADAS" as const,
      equipesVisiveisIds: [eqArq.id],
      responsavelId: ria.coordenador.usuario.id,
    };
    const apontamentoResolvido = { ...apontamentoVisivel, status: "RESOLVIDO" as const };
    const apontamentoReabertoEx = { ...apontamentoResolvido, status: "EM_ANDAMENTO" as const };
    const comentarioExemplo: ComentarioDeApontamento = {
      id: randomUUID(),
      projetoId: ria.id,
      apontamentoId: apId,
      autorId: ana.usuario.id,
      texto: "Corrigido na R02",
      criadoEm: AGORA,
    };
    const imagemExemplo: ImagemDeApontamento = {
      id: randomUUID(),
      projetoId: ria.id,
      apontamentoId: apId,
      formato: "PNG",
      tamanho: 120,
      sha256: "a".repeat(64),
      nomeOriginal: "cota-hall.png",
      chaveStorage: chaveDefinitivaDeImagem({ id: randomUUID(), projetoId: ria.id }),
      autorId: ana.usuario.id,
      criadoEm: AGORA,
    };
    await unitOfWork.run(({ apontamentos }) => apontamentos.salvar(apontamentoVinculado));

    const extras: readonly EventoAuditavel[] = [
      projetoRenomeado(projetoGravado, { ...projetoGravado, nome: "Residencial Renomeado" }, porCoord),
      equipeCriada({ equipe: eqArq, disciplinasDoProjeto: disciplinas }, porCoord),
      equipeAlterada(
        { equipe: { ...eqArq, nome: "Arq" }, disciplinasDoProjeto: disciplinas },
        { equipe: eqArq, disciplinasDoProjeto: disciplinas },
        porCoord,
      ),
      conviteCriado(conviteExemplo, porCoord),
      conviteRenovado(conviteExemplo, conviteExemplo, porCoord),
      conviteCancelado(conviteExemplo, { ...conviteExemplo, situacao: "CANCELADO" }, porCoord),
      conviteAceito(conviteExemplo, { convite: { ...conviteExemplo, situacao: "ACEITO" }, membro: membroBia }, porCoord),
      membroAlterado(membroBia, { ...membroBia, papel: "OBRA", equipeId: null }, porCoord),
      disciplinaAlterada(discArq, discArq, porCoord),
      padraoDefinido(padrao, { ...padrao, versao: 2, definicao: PADRAO_INICIAL }, porCoord),
      estruturaDefinida(estrutura, { ...estrutura, versao: 2 }, disciplinas, porCoord),
      formatosDefinidos(ria.id, ["PDF"], ["PDF", "DWG"], porCoord),
      pastaRenomeada(pastaFake, { ...pastaFake, nome: "Cortes Gerais" }, porCoord),
      pastaMovida(pastaFake, { ...pastaFake, maeId: pastaDestinoId }, porCoord),
      acessoLiberado(libFake, porCoord),
      acessoRemovido(libFake, porCoord),
      arquivoEnviado({ documento: gravado.documento, revisao: r02, arquivo: gravado.arquivos[2] }, porAna),
      arquivoBaixado({ documento: gravado.documento, revisao: r02, arquivo: gravado.arquivos[2] }, porCoord),
      pranchaAberta({ documento: gravado.documento, revisao: r02, arquivo: gravado.arquivos[2] }, porCoord),
      revisaoArquivada(gravado.documento, { arquivada: r00, nova: r01, saiuDe: "COMPARTILHADO" }, porCoord),
      revisaoRetomada(gravado.documento, { retomada: r00, arquivada: r02, motivo: "Voltar revisão" }, porAna),
      aprovacaoPedida(gravado.documento, { revisao: r02, submissao: subPedida }, porAna),
      pedidoCancelado(gravado.documento, { revisao: r02, submissao: subCancelada }, porAna),
      pedidoDevolvido(gravado.documento, { revisao: r02, submissao: subDevolvida, conteudoProprio: true }, porCoord),
      revisaoCompartilhada(gravado.documento, { revisao: r02, submissao: subAprovada, conteudoProprio: false }, porCoord),
      revisaoPublicada(gravado.documento, { publicada: revisaoPub, conteudoProprio: false }, porCoord),
      apontamentoCriado(apontamentoExemplo, porCoord),
      apontamentoAtualizado(apontamentoExemplo, { ...apontamentoExemplo, pavimento: "1º Pavimento" }, porCoord),
      apontamentoPranchaVinculada(apontamentoVinculado, porCoord),
      apontamentoVisibilidadeAlterada(apontamentoVinculado, apontamentoVisivel, porCoord),
      apontamentoStatusAlterado(apontamentoVisivel, apontamentoResolvido, porAna),
      apontamentoReaberto(apontamentoResolvido, apontamentoReabertoEx, porCoord),
      apontamentoComentado(apontamentoVinculado, comentarioExemplo, porAna),
      apontamentoImagemAnexada(apontamentoVinculado, imagemExemplo, porAna),
      apontamentoImagemRemovida(apontamentoVinculado, imagemExemplo, porCoord),
      apontamentoSeguiuFase(apontamentoVinculado, { id: gravado.documento.id, fase: "EXECUTIVO" }, porAna),
    ];
    await unitOfWork.run(({ eventos }) => eventos.registrar(extras));

    // Evento em outro projeto não pode vazar
    const outroProjeto = (await unitOfWork.run(({ projetos }) => projetos.porId(outro.id)))!;
    await unitOfWork.run(({ eventos }) =>
      eventos.registrar([
        projetoRenomeado(outroProjeto, { ...outroProjeto, nome: "SEGREDO_DE_OUTRO_PROJETO" }, {
          usuarioId: outro.coordenador.usuario.id,
          agora: AGORA,
        }),
      ]),
    );

    // Confere que todos os 34 tipos existem no banco para `ria`
    const tiposGravados = new Set<string>(
      (await banco.query<{ tipo: string }>("SELECT DISTINCT tipo FROM cde.evento WHERE projeto_id = $1", [ria.id])).rows.map(
        ({ tipo }) => tipo,
      ),
    );
    expect([...tiposGravados].sort()).toEqual([...TIPOS_DE_EVENTO_DO_PROJETO].sort());

    const resultado = await consultarAuditoria(ria.coordenador.em(), {
      projetoId: ria.id,
      parametros: { periodo: "tudo" },
    });
    const todosRegistros = [...resultado.registros];
    for (let pagina = 2; todosRegistros.length < resultado.total; pagina += 1) {
      const proxima = await consultarAuditoria(ria.coordenador.em(), {
        projetoId: ria.id,
        parametros: { periodo: "tudo", pagina: String(pagina) },
      });
      todosRegistros.push(...proxima.registros);
    }

    // Lista de pessoas inclui quem já saiu do projeto (`ana`) e nenhuma pessoa de outro projeto
    expect(resultado.pessoas.map(({ id }) => id)).toContain(ana.usuario.id);
    expect(resultado.pessoas.map(({ id }) => id)).not.toContain(outro.coordenador.usuario.id);

    // Nenhum evento do outro projeto aparece
    expect(JSON.stringify(todosRegistros)).not.toContain("SEGREDO_DE_OUTRO_PROJETO");

    // Todos os registros couberam na leitura e têm quem, ação e alvo legíveis, sem UUIDs crus
    expect(resultado.total).toBeGreaterThanOrEqual(TIPOS_DE_EVENTO_DO_PROJETO.length);
    expect(todosRegistros).toHaveLength(resultado.total);
    for (const registro of todosRegistros) {
      expect(registro.quem.length).toBeGreaterThan(0);
      expect(registro.acao.length).toBeGreaterThan(0);
      expect(registro.alvo.length).toBeGreaterThan(0);
      expect(registro.alvo).not.toMatch(UUID);
    }

    // Alvos de entidades excluídas e pessoa que saiu foram resolvidos!
    const alvos = todosRegistros.map(({ alvo }) => alvo);
    expect(alvos).toContain("Temporária / Executivo / Subpasta Cascata · Equipe Temporária");
    expect(alvos.some((a) => a.includes("Temporária / Executivo / Subpasta Cascata · ") && a.includes(ana.usuario.nome))).toBe(true);
    expect(alvos).toContain("RIA-ARQ-EX-PL-F001 · Plantas Antigas → Plantas Novas");

    // Motivo da devolução e ressalvas da publicação vêm estruturados
    const devolucao = todosRegistros.find(({ acao }) => acao === "Devolveu");
    expect(devolucao?.detalhe).toEqual({ rotulo: "Motivo", texto: "Falta a cota da escada" });
    expect(devolucao?.conteudoProprio).toBe(true);

    const publicacao = todosRegistros.find(({ acao }) => acao === "Publicou com ressalvas");
    expect(publicacao?.detalhe).toEqual({ rotulo: "Ressalvas", texto: "Conferir shaft" });
  });

  it("soma filtros de pessoa, grupo e período com virada à meia-noite de Brasília e pagina sem repetir nem pular eventos do mesmo instante (C44)", async () => {
    const ria = await cenario.projeto("FIL");
    const eqArq = await cenario.equipe(ria, "Arquitetura", ["ARQ"]);
    const ana = await cenario.membro(ria, "ana-fil", "PROJETISTA", eqArq.id);
    const gravado = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      autorId: ana.usuario.id,
      chavePrancha: "F001",
      revisoes: [{ estado: "WIP", codigo: "FIL-ARQ-EX-PL-F001", titulo: "Planta" }],
    });
    const [revisao] = gravado.revisoes;
    const [arquivo] = gravado.arquivos;

    // 24/12 23:59:59.999 BRT = 25/12 02:59:59.999 UTC
    const antesDaMeiaNoite = new Date("2026-12-25T02:59:59.999Z");
    // 25/12 00:00:00.000 BRT = 25/12 03:00:00.000 UTC
    const naMeiaNoite = new Date("2026-12-25T03:00:00.000Z");

    await unitOfWork.run(({ eventos }) =>
      eventos.registrar([
        arquivoBaixado({ documento: gravado.documento, revisao, arquivo }, { usuarioId: ana.usuario.id, agora: antesDaMeiaNoite }),
        arquivoBaixado({ documento: gravado.documento, revisao, arquivo }, { usuarioId: ana.usuario.id, agora: naMeiaNoite }),
        arquivoBaixado(
          { documento: gravado.documento, revisao, arquivo },
          { usuarioId: ria.coordenador.usuario.id, agora: naMeiaNoite },
        ),
        arquivoEnviado({ documento: gravado.documento, revisao, arquivo }, { usuarioId: ana.usuario.id, agora: naMeiaNoite }),
      ]),
    );

    // Ainda é 30/12 em Brasília (23:59:59.999 BRT): últimos 7 dias começam em 24/12 00:00 BRT -> os dois downloads de Ana entram!
    const antesDeVirar = await consultarAuditoria(ria.coordenador.em(new Date("2026-12-31T02:59:59.999Z")), {
      projetoId: ria.id,
      parametros: { pessoa: ana.usuario.id, grupo: "downloads", periodo: "7" },
    });
    expect(antesDeVirar.total).toBe(2);

    // Virou para 31/12 00:00:00.000 BRT -> últimos 7 dias começam em 25/12 00:00 BRT -> só o de 25/12 entra!
    const depoisDeVirar = await consultarAuditoria(ria.coordenador.em(new Date("2026-12-31T03:00:00.000Z")), {
      projetoId: ria.id,
      parametros: { pessoa: ana.usuario.id, grupo: "downloads", periodo: "7" },
    });
    expect(depoisDeVirar.total).toBe(1);
    expect(depoisDeVirar.registros[0].quando).toEqual(naMeiaNoite);

    // Com "tudo", ambos entram novamente
    const tudo = await consultarAuditoria(ria.coordenador.em(new Date("2026-12-31T03:00:00.000Z")), {
      projetoId: ria.id,
      parametros: { pessoa: ana.usuario.id, grupo: "downloads", periodo: "tudo" },
    });
    expect(tudo.total).toBe(2);

    // Paginação estável com 115 eventos no MESMO instante
    const mesmoInstante = new Date("2026-12-31T15:00:00.000Z");
    const rajada = Array.from({ length: 115 }, () =>
      arquivoBaixado({ documento: gravado.documento, revisao, arquivo }, { usuarioId: ria.coordenador.usuario.id, agora: mesmoInstante }),
    );
    await unitOfWork.run(({ eventos }) => eventos.registrar(rajada));

    const ids: number[] = [];
    for (const pagina of ["1", "2", "3"]) {
      const lida = await consultarAuditoria(ria.coordenador.em(mesmoInstante), {
        projetoId: ria.id,
        parametros: { pessoa: ria.coordenador.usuario.id, grupo: "downloads", periodo: "7", pagina },
      });
      expect(lida.porPagina).toBe(REGISTROS_POR_PAGINA);
      expect(lida.total).toBe(116);
      ids.push(...lida.registros.map(({ id }) => id));
    }
    expect(ids).toHaveLength(116);
    expect(new Set(ids).size).toBe(116);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
  });
});

describe("tela e autorização de Auditoria (C24, C45)", () => {
  let projeto: MontagemDeProjeto;
  let equipe: string;

  beforeAll(async () => {
    projeto = await cenario.projeto("AUD");
    equipe = (await cenario.equipe(projeto, "Arquitetura", ["ARQ"])).id;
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
      await digestDe(PaginaDeAuditoria(dadosDe(consulta, projetoId))),
    ];
  }

  it("sem sessão, a tela e o título levam a Entrar com a query preservada (C24)", async () => {
    const semSessao = usarNavegador();
    for (const projetoId of [projeto.id, randomUUID()]) {
      const consultas: readonly Record<string, string>[] = [{}, { grupo: "aprovacoes", periodo: "tudo" }];
      for (const consulta of consultas) {
        const busca = new URLSearchParams(consulta).toString();
        const voltar = encodeURIComponent(`/p/${projetoId}/auditoria${busca && `?${busca}`}`);
        expect(await recusasDe(semSessao, consulta, projetoId)).toEqual(
          Array(2).fill(`NEXT_REDIRECT;replace;/entrar?voltar=${voltar};307;`),
        );
      }
    }
  });

  it("projetista, obra, leitor e admin geral não membro recebem NAO_ENCONTRADO em Auditoria e o menu não a mostra (C45)", async () => {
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
      expect(await recusasDe(navegador), email).toEqual(Array(2).fill(NAO_ENCONTRADO));
      const contexto = { unitOfWork, identidade: usuario.identidade, agora: AGORA };
      expect(await codigoDoErro(consultarAuditoria(contexto, { projetoId: projeto.id })), email).toBe("NAO_ENCONTRADO");
      const { menu } = await abrirProjeto(contexto, { projetoId: projeto.id });
      expect(menu.map(({ tela }) => tela), email).not.toContain("AUDITORIA");
      expect(menu.map(({ tela }) => tela), email).not.toContain("APROVACOES");
    }
  });

  it("a coordenação renderiza a página de Auditoria com registros", async () => {
    const { navegador } = await entrar("COORDENADOR");
    usarNavegador(navegador);
    const falhas: unknown[] = [];
    const { prelude } = await prerender((await PaginaDeAuditoria(dadosDe({ periodo: "tudo" }))) as ReactNode, {
      onError: (erro) => void falhas.push(erro),
    });
    const html = await new Response(prelude).text();
    expect(falhas).toEqual([]);
    await terminarOQueFicouParaDepois();
    expect(html).toContain("Auditoria");
    expect(html).toContain("Não pode ser editada nem excluída");
    expect(html).toContain("Criou o projeto");
  });
});

describe("listarMeusProjetos — pendências por papel (C47)", () => {
  it("conta pedidos pendentes para a coordenação, devolvidas da própria equipe para o projetista e nada para os demais", async () => {
    const ria = await cenario.projeto("MPJ");
    const eqArq = await cenario.equipe(ria, "Arquitetura", ["ARQ"]);
    const eqEst = await cenario.equipe(ria, "Estrutura", ["EST"]);
    const projArq = await cenario.membro(ria, "proj-arq", "PROJETISTA", eqArq.id);
    const projEst = await cenario.membro(ria, "proj-est", "PROJETISTA", eqEst.id);
    const obra = await cenario.membro(ria, "obra-mpj", "OBRA");
    const leitor = await cenario.membro(ria, "leitor-mpj", "LEITOR");
    const admin = await cenario.administrador();

    // 2 pedidos pendentes + 1 devolvido em ARQ
    const doc1 = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      autorId: projArq.usuario.id,
      chavePrancha: "F001",
      revisoes: [{ estado: "WIP", codigo: "MPJ-ARQ-EX-PL-F001", titulo: "Planta 1" }],
    });
    const doc2 = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      autorId: projArq.usuario.id,
      chavePrancha: "F002",
      revisoes: [{ estado: "WIP", codigo: "MPJ-ARQ-EX-PL-F002", titulo: "Planta 2" }],
    });
    const doc3 = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.EST,
      autorId: projEst.usuario.id,
      chavePrancha: "F003",
      revisoes: [{ estado: "WIP", codigo: "MPJ-EST-EX-PL-F003", titulo: "Forma 1" }],
    });

    const p1 = await pedirAprovacao(projArq.em(), { projetoId: ria.id, documentoId: doc1.documento.id, numero: 0, versao: 1 });
    await pedirAprovacao(projArq.em(), { projetoId: ria.id, documentoId: doc2.documento.id, numero: 0, versao: 1 });
    await pedirAprovacao(projEst.em(), { projetoId: ria.id, documentoId: doc3.documento.id, numero: 0, versao: 1 });
    await devolverPedidoCaso(ria.coordenador.em(), { projetoId: ria.id, submissaoId: p1.submissaoId, motivo: "Corrigir cota" });

    const pendenciaDe = async (pessoa: { readonly em: typeof ria.coordenador.em }) =>
      (await listarMeusProjetos(pessoa.em())).projetos.find(({ projeto }) => projeto.id === ria.id)?.pendencia ?? null;

    // Coordenador: 2 pedidos pendentes — coincide com listarFila
    const fila = await listarFila(ria.coordenador.em(), { projetoId: ria.id });
    expect(await pendenciaDe(ria.coordenador)).toEqual({ tipo: "PEDIDOS_PARA_DECIDIR", quantidade: fila.totais.PEDIDO });
    expect(fila.totais.PEDIDO).toBe(2);

    // Projetista de ARQ: 1 devolvida — coincide com listarDocumentos(?pedido=devolvido)
    const listaDevolvidas = await listarDocumentos(projArq.em(), { projetoId: ria.id, parametros: { pedido: "devolvido" } });
    expect(await pendenciaDe(projArq)).toEqual({ tipo: "DEVOLVIDAS_PARA_CORRIGIR", quantidade: listaDevolvidas.total });
    expect(listaDevolvidas.total).toBe(1);

    // Mesmo com liberação de WIP na disciplina ARQ, o projetista de EST não recebe contagem de devolvidas alheias
    await liberarAcesso(ria.coordenador.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      fase: null,
      pastaId: null,
      para: { tipo: "EQUIPE", id: eqEst.id },
      estados: ["WIP"],
      ultimoDia: null,
    });
    expect(await pendenciaDe(projEst)).toBeNull();
    expect(await pendenciaDe(obra)).toBeNull();
    expect(await pendenciaDe(leitor)).toBeNull();
    expect(await pendenciaDe(admin)).toBeNull();
  });
});

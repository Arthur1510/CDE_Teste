import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/pglite";
import { describe, expect, it } from "vitest";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import { naoEncontrado } from "@/core/domain/erros";
import type { Fase } from "@/core/domain/fase";
import type { SituacaoDaSubmissao, Submissao } from "@/core/domain/submissao";
import type { IUnitOfWork } from "@/core/ports/unit-of-work";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { alterarMembro } from "@/core/use-cases/alterar-membro";
import { contarPedidosADecidir } from "@/core/use-cases/contar-pedidos";
import { acessarProjeto, type Contexto } from "@/core/use-cases/contexto";
import type { PessoaAfetada } from "@/core/use-cases/informar-mudanca-de-acesso";
import { listarFila } from "@/core/use-cases/listar-fila";
import { prepararDecisao } from "@/core/use-cases/preparar-decisao";
import { publicarRevisao } from "@/core/use-cases/publicar-revisao";
import { DocumentoRepository } from "@/infra/db/repositorios/documento-repository";
import { AGORA, diasDepois, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { gravarDocumento } from "./apoio/documentos";
import { recusa, usarFluxo } from "./apoio/fluxo";

const bancoDeTeste = usarBancoDeTeste();
const { consultar, fotografar, unitOfWork, cenario } = bancoDeTeste;
const fluxo = usarFluxo(bancoDeTeste);
const { idDaRevisao, mandar, pedir, cancelar, aprovar, devolver, publicar, compartilhar, liberar } = fluxo;

const INEXISTENTE = naoEncontrado().dados;

const listar = (parametros: Record<string, string> = {}, pessoa: Pessoa = fluxo.projeto().pessoas.rafael) =>
  listarFila(pessoa.em(), { projetoId: fluxo.projeto().ria.id, parametros });
const preparar = async (documentoId: string, numero: number, pessoa: Pessoa = fluxo.projeto().pessoas.rafael) =>
  prepararDecisao(pessoa.em(), { projetoId: fluxo.projeto().ria.id, revisaoId: await idDaRevisao(documentoId, numero) });
const contagemNoMenu = async (pessoa: Pessoa, projetoId = fluxo.projeto().ria.id) =>
  (await abrirProjeto(pessoa.em(), { projetoId })).menu.find(({ tela }) => tela === "APROVACOES")?.contagem;

/** Direto no banco, com o pedido na situação dada. */
async function gravarComPedido(
  { id, coordenador, disciplinas }: MontagemDeProjeto,
  chavePrancha: string,
  { disciplina = "ARQ", situacao = "PENDENTE", pedidaEm = AGORA }: { disciplina?: string; situacao?: SituacaoDaSubmissao; pedidaEm?: Date } = {},
): Promise<string> {
  const autorId = coordenador.usuario.id;
  const { revisoes } = await gravarDocumento(unitOfWork, {
    projetoId: id,
    disciplinaId: disciplinas[disciplina],
    chavePrancha,
    autorId,
    revisoes: [{ estado: situacao === "APROVADA" ? "COMPARTILHADO" : "WIP", compartilhadaEm: situacao === "APROVADA" ? pedidaEm : null }],
  });
  const decisao = situacao === "PENDENTE" ? {} : { decididaPor: autorId, decididaEm: pedidaEm };
  const submissao: Submissao = {
    id: randomUUID(),
    projetoId: id,
    revisaoId: revisoes[0].id,
    versao: 1,
    situacao,
    oQueMudou: null,
    pedidaPor: autorId,
    pedidaEm,
    decididaPor: null,
    decididaEm: null,
    motivo: situacao === "DEVOLVIDA" ? "Rever" : null,
    ...decisao,
  };
  await unitOfWork.run(({ documentos }) => documentos.salvarSubmissao(submissao));
  return submissao.id;
}

describe("a fila (F03, C22)", () => {
  it("só os pendentes do projeto, do mais antigo ao mais novo, sem repetir nem pular, e o menu conta o mesmo", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const ipe = await cenario.projeto("IPE");
    const esperados: { id: string; pedidaEm: Date }[] = [];
    // Em grupos do mesmo instante, para a ordem depender do desempate, e gravados fora de ordem.
    for (let indice = 0; indice < 104; indice++) {
      const pedidaEm = diasDepois((indice * 7) % 4);
      const disciplina = indice % 13 === 0 ? "EST" : "ARQ";
      esperados.push({ id: await gravarComPedido(ria, `F${indice}`, { disciplina, pedidaEm }), pedidaEm });
    }
    for (const situacao of ["APROVADA", "DEVOLVIDA", "CANCELADA"] as const) await gravarComPedido(ria, situacao, { situacao });
    await gravarComPedido(ipe, "F0");
    esperados.sort((um, outro) => um.pedidaEm.getTime() - outro.pedidaEm.getTime() || (um.id < outro.id ? -1 : 1));

    const paginas = [];
    for (const pagina of ["1", "2", "3", "4"]) paginas.push(await listar({ pagina }));
    expect(paginas.map(({ itens }) => itens.length)).toEqual([50, 50, 4, 0]);
    expect(paginas.flatMap(({ itens }) => itens.map(({ pedido }) => pedido!.submissaoId))).toEqual(esperados.map(({ id }) => id));
    for (const { totais, tipo, pagina } of paginas) expect([tipo, totais, pagina]).toEqual(["PEDIDO", { PEDIDO: 104, PUBLICACAO: 1 }, expect.any(Number)]);
    expect(await contagemNoMenu(pessoas.rafael)).toBe(104);
    expect(await contagemNoMenu(ipe.coordenador, ipe.id)).toBe(1);

    const deEstrutura = await listar({ disciplina: ria.disciplinas.EST });
    expect(deEstrutura).toMatchObject({ disciplinaId: ria.disciplinas.EST, totais: { PEDIDO: 8, PUBLICACAO: 0 } });
    expect(deEstrutura.itens.map(({ disciplina }) => disciplina.codigo)).toEqual(Array(8).fill("EST"));
    // O filtro não muda o número do menu.
    expect(await contagemNoMenu(pessoas.rafael)).toBe(104);
  });

  it("cada decisão tira o item da fila e do menu; as compartilhadas vêm da mais recente à mais antiga", async () => {
    const { rafael, ana } = fluxo.projeto().pessoas;
    const folhas = ["ARQ-EX-PL-F001", "ARQ-EX-PL-F002", "ARQ-EX-PL-F003", "ARQ-EX-PL-F004"];
    const pedidos: { documentoId: string; submissaoId: string }[] = [];
    for (const [dia, folha] of folhas.entries()) {
      const documentoId = await mandar("R00.pdf", { folha });
      pedidos.push({ documentoId, submissaoId: await pedir(documentoId, 0, { contexto: ana.em(diasDepois(dia)) }) });
    }
    const naFila = async (aba = "pedidos") => (await listar({ aba })).itens.map(({ codigo }) => codigo.slice(-4));
    expect(await naFila()).toEqual(["F001", "F002", "F003", "F004"]);
    await cancelar(pedidos[1].submissaoId);
    await devolver(pedidos[2].submissaoId);
    await aprovar(pedidos[0].submissaoId, rafael.em(diasDepois(5)));
    expect(await naFila()).toEqual(["F004"]);
    expect(await contagemNoMenu(rafael)).toBe(1);
    await aprovar(pedidos[3].submissaoId, rafael.em(diasDepois(6)));
    expect([await naFila(), await contagemNoMenu(rafael)]).toEqual([[], 0]);
    expect(await naFila("publicar")).toEqual(["F004", "F001"]);
    await publicar(pedidos[3].documentoId, 0);
    expect(await naFila("publicar")).toEqual(["F001"]);
  });

  /** Decide depois que a consulta da fila escolheu os itens e antes de ela ler as revisões deles. */
  const decidindoNoMeio = (decidir: (unitOfWork: IUnitOfWork) => Promise<void>): IUnitOfWork => ({
    run: (fn) =>
      unitOfWork.run(async (repositorios) => {
        const documentos = repositorios.documentos as unknown as { visiveis: (...pedido: unknown[]) => unknown };
        const original = documentos.visiveis;
        documentos.visiveis = async (...pedido) => {
          documentos.visiveis = original;
          await decidir({ run: (outra) => outra(repositorios) });
          return original(...pedido);
        };
        const resultado = await fn(repositorios);
        expect(documentos.visiveis, "a decisão no meio não aconteceu").toBe(original);
        return resultado;
      }),
  });

  it.each<[string, string, (pedido: Record<"documentoId" | "revisaoId" | "submissaoId", string>, contexto: Contexto) => Promise<void>]>([
    ["devolvido", "pedidos", ({ submissaoId }, contexto) => devolver(submissaoId, contexto)],
    ["cancelado", "pedidos", ({ submissaoId }, { unitOfWork: mesma }) => cancelar(submissaoId, { ...fluxo.projeto().pessoas.ana.em(), unitOfWork: mesma })],
    ["aprovado", "pedidos", ({ submissaoId }, contexto) => aprovar(submissaoId, contexto)],
    ["publicado", "publicar", ({ documentoId, revisaoId }, contexto) =>
      publicarRevisao(contexto, { projetoId: fluxo.projeto().ria.id, documentoId, revisaoId, ressalvas: null })],
  ])("o que é %s por outra pessoa durante a consulta sai da aba, sem erro, e os outros itens ficam", async (_, aba, decidir) => {
    const { ria, pessoas } = fluxo.projeto();
    const pedidos: Record<"documentoId" | "revisaoId" | "submissaoId", string>[] = [];
    for (const folha of ["ARQ-EX-PL-F001", "ARQ-EX-PL-F002"]) {
      const documentoId = await mandar("R00.pdf", { folha });
      const revisaoId = await idDaRevisao(documentoId, 0);
      pedidos.push({ documentoId, revisaoId, submissaoId: await pedir(documentoId, 0) });
    }
    if (aba === "publicar") for (const { submissaoId } of pedidos) await aprovar(submissaoId);
    const contexto = pessoas.rafael.em();
    const noMeio = decidindoNoMeio((mesma) => decidir(pedidos[0], { ...contexto, unitOfWork: mesma }));
    const { itens } = await listarFila({ ...contexto, unitOfWork: noMeio }, { projetoId: ria.id, parametros: { aba } });
    expect(itens.map(({ documentoId }) => documentoId)).toEqual([pedidos[1].documentoId]);
  });

  it("um parâmetro que não vale é como se não estivesse na URL", async () => {
    await pedir(await mandar("R00.pdf"), 0);
    const semNada = await listar();
    for (const parametros of [
      { aba: "outra" },
      { disciplina: "x" },
      { disciplina: randomUUID() },
      { pagina: "0" },
      { pagina: "-1" },
      { pagina: "9".repeat(30) },
      { pagina: "1\u0000" },
      { aba: "" },
    ]) {
      expect(await listar(parametros as unknown as Record<string, string>), JSON.stringify(parametros)).toEqual(semNada);
    }
    expect(await listarFila(fluxo.projeto().pessoas.rafael.em(), { projetoId: fluxo.projeto().ria.id })).toEqual(semNada);
  });
});

describe("o que cada item mostra", () => {
  it("na fila: quem pediu, o que mudou, a devolução anterior, também de outra revisão, e a que vai para Arquivado", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const { ana, bia, rafael } = pessoas;
    const documentoId = await compartilhar("R00");
    await mandar("R01.pdf");
    const devolvido = await pedir(documentoId, 1, { oQueMudou: "Primeira", contexto: ana.em(diasDepois(1)) });
    await devolver(devolvido, rafael.em(diasDepois(2)), "Falta a cota do eixo B");
    await mandar("R02.pdf", { titulo: "Escada" });
    await mandar("R02.pdf");
    const submissaoId = await pedir(documentoId, 2, { versao: 2, oQueMudou: "Cota do eixo B", contexto: bia.em(diasDepois(3)) });
    const item = {
      documentoId,
      revisaoId: await idDaRevisao(documentoId, 2),
      codigo: "RIA-ARQ-EX-PL-F001",
      titulo: "Escada",
      rxx: "R02",
      versaoInterna: 2,
      disciplina: { id: ria.disciplinas.ARQ, codigo: "ARQ", nome: "Arquitetura" },
      fase: expect.objectContaining({ valor: "EXECUTIVO" }),
      equipe: "Arquitetura",
      compartilhadaEm: null,
      pedido: {
        submissaoId,
        situacao: "PENDENTE",
        rxx: "R02",
        versao: 2,
        oQueMudou: "Cota do eixo B",
        quemPediu: "bia",
        pedidaEm: diasDepois(3),
        quemDecidiu: null,
        decididaEm: null,
        motivo: null,
      },
      devolucaoAnterior: {
        submissaoId: devolvido,
        situacao: "DEVOLVIDA",
        rxx: "R01",
        versao: 1,
        oQueMudou: "Primeira",
        quemPediu: "ana",
        pedidaEm: diasDepois(1),
        quemDecidiu: "coord-ria",
        decididaEm: diasDepois(2),
        motivo: "Falta a cota do eixo B",
      },
      vaiParaArquivado: { rxx: "R00", estado: "COMPARTILHADO" },
      maisNova: null,
      conteudoProprio: false,
    };
    expect((await listar()).itens).toEqual([item]);
    expect(await preparar(documentoId, 2)).toEqual({
      ...item,
      arquivos: [expect.objectContaining({ formato: "PDF" })],
      valendo: { rxx: "R00", estado: "COMPARTILHADO" },
      acesso: expect.anything(),
      allowedActions: expect.objectContaining({
        aprovar: { permitida: true, motivoDoBloqueio: null },
        devolver: { permitida: true, motivoDoBloqueio: null },
        publicar: { permitida: false, motivoDoBloqueio: null },
      }),
    });
  });

  it.each([
    ["SEM_PEDIDO", "sem pedido"],
    ["PENDENTE", "esperando decisão"],
    ["DEVOLVIDO", "devolvida"],
  ])("a compartilhada avisa da R02 a caminho: %s (C49)", async (situacao) => {
    const { rafael } = fluxo.projeto().pessoas;
    const documentoId = await compartilhar("R00");
    await publicar(documentoId, 0);
    await compartilhar("R01", { doPedido: "Escada nova", dia: 1 });
    const itemDaR01 = async () => (await listar({ aba: "publicar" })).itens;
    const semNova = {
      rxx: "R01",
      compartilhadaEm: diasDepois(1),
      pedido: { situacao: "APROVADA", oQueMudou: "Escada nova", quemPediu: "ana", quemDecidiu: "coord-ria" },
      vaiParaArquivado: { rxx: "R00", estado: "PUBLICADO" },
      maisNova: null,
    };
    expect(await itemDaR01()).toMatchObject([semNova]);
    await mandar("R02.pdf");
    if (situacao !== "SEM_PEDIDO") {
      const pedido = await pedir(documentoId, 2);
      if (situacao === "DEVOLVIDO") await devolver(pedido);
    }
    const comNova = { ...semNova, maisNova: { rxx: "R02", pedido: situacao } };
    expect(await itemDaR01()).toMatchObject([comNova]);
    expect(await preparar(documentoId, 1)).toMatchObject({
      ...comNova,
      valendo: { rxx: "R00", estado: "PUBLICADO" },
      allowedActions: { publicar: { permitida: true }, aprovar: { permitida: false } },
    });
    await publicar(documentoId, 1);
    // Já não há o que decidir sobre a R01, e a R02 segue como estava.
    expect(await itemDaR01()).toEqual([]);
    expect(await preparar(documentoId, 1)).toBeNull();
    expect(await contagemNoMenu(rafael)).toBe(situacao === "PENDENTE" ? 1 : 0);
  });

  it("avisa do conteúdo próprio de quem consulta, e só do dele (C23)", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const { rafael, ana, bia } = pessoas;
    await pedir(await mandar("R00.pdf", { pessoa: bia }), 0);
    await compartilhar("R00", { folha: "ARQ-EX-PL-F002", pessoa: bia });
    for (const { membroId } of [ana, bia]) await alterarMembro(rafael.em(), { projetoId: ria.id, membroId, papel: "COORDENADOR" });
    const proprios = async (pessoa: Pessoa) => {
      const abas = await Promise.all(["pedidos", "publicar"].map((aba) => listar({ aba }, pessoa)));
      return abas.map(({ itens }) => itens.map(({ conteudoProprio }) => conteudoProprio));
    };
    expect(await proprios(rafael)).toEqual([[false], [false]]);
    expect(await proprios(ana)).toEqual([[true], [false]]);
    expect(await proprios(bia)).toEqual([[true], [true]]);
  });

  it("uma compartilhada de antes da F03, sem pedido, também está na fila de publicar", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const dados = { projetoId: ria.id, disciplinaId: ria.disciplinas.PAI, chavePrancha: "F009", autorId: pessoas.ana.usuario.id };
    await gravarDocumento(unitOfWork, { ...dados, revisoes: [{ estado: "COMPARTILHADO" }] });
    expect((await listar({ aba: "publicar" })).itens).toMatchObject([{ rxx: "R00", pedido: null, conteudoProprio: false }]);
  });
});

describe("quem passa a ver (F03, C20)", () => {
  type Vistas = Record<string, Map<string, EstadoDaRevisao>>;

  it.each<[Fase, string]>([
    ["EXECUTIVO", "EX"],
    ["ANTEPROJETO", "AP"],
  ])("em %s, é a diferença entre o que cada membro via e o que passa a ver, em cada decisão", async (fase, naFolha) => {
    const { ria, pessoas } = fluxo.projeto();
    const membros: Record<string, Pessoa> = { "coord-ria": pessoas.rafael };
    for (const [nome, pessoa] of Object.entries(pessoas)) if (nome !== "rafael") membros[nome] = pessoa;
    for (const [nome, papel, estados] of [
      ["so-wip", "LEITOR", ["WIP"]],
      ["obra-com-wip", "OBRA", ["WIP"]],
      ["leitor-com-compartilhado", "LEITOR", ["COMPARTILHADO"]],
      ["leitor-com-os-dois", "LEITOR", ["WIP", "COMPARTILHADO"]],
    ] as const) {
      const pessoa = await cenario.membro(ria, nome, papel);
      await liberar(pessoa, estados, { fase });
      membros[nome] = pessoa;
    }
    await liberar(pessoas.liberado, ["WIP"], { fase });
    const folha = `ARQ-${naFolha}-PL-F001`;
    const documentoId = await mandar("R00.pdf", { folha });

    const oQueVeem = async (): Promise<Vistas> => {
      const vistas: Vistas = {};
      for (const [nome, pessoa] of Object.entries(membros)) {
        const aberto = await abrirDocumento(pessoa.em(), { projetoId: ria.id, documentoId }).catch(() => ({ revisoes: [] }));
        vistas[nome] = new Map(aberto.revisoes.map(({ rxx, estado }) => [rxx, estado]));
      }
      return vistas;
    };
    /** Como `edu COMPARTILHADO`: quem vê a revisão em `umas` e não em `outras`. */
    const soEm = (umas: Vistas, outras: Vistas, rxx: string) =>
      Object.keys(membros)
        .filter((nome) => umas[nome].has(rxx) && !outras[nome].has(rxx))
        .map((nome) => `${nome} ${umas[nome].get(rxx)}`)
        .sort();
    const escrever = (afetados: readonly PessoaAfetada[]) => afetados.map(({ nome, estados }) => `${nome} ${estados.join()}`).sort();

    const previstas: Record<string, unknown> = {};
    const conferir = async (numero: number, decidir: () => Promise<void>) => {
      const antes = await oQueVeem();
      const { acesso, vaiParaArquivado, rxx } = (await preparar(documentoId, numero))!;
      await decidir();
      const depois = await oQueVeem();
      const previsto = [acesso.daRevisao.ganham, acesso.daRevisao.perdem].map(escrever);
      expect(previsto, rxx).toEqual([soEm(depois, antes, rxx), soEm(antes, depois, rxx)]);
      const daArquivada = acesso.daArquivada && [acesso.daArquivada.ganham, acesso.daArquivada.perdem].map(escrever);
      expect(daArquivada, rxx).toEqual(
        vaiParaArquivado && [soEm(depois, antes, vaiParaArquivado.rxx), soEm(antes, depois, vaiParaArquivado.rxx)],
      );
      previstas[`${Object.keys(previstas).length}`] = [previsto, daArquivada?.[1] ?? null];
    };
    const aprovarNumero = async (numero: number) => {
      const submissaoId = await pedir(documentoId, numero);
      await conferir(numero, () => aprovar(submissaoId));
    };
    await aprovarNumero(0);
    await mandar("R01.pdf", { folha });
    await aprovarNumero(1);
    await conferir(1, () => publicar(documentoId, 1));
    await mandar("R02.pdf", { folha });
    await aprovarNumero(2);
    await conferir(2, () => publicar(documentoId, 2));

    // Escritos à mão, para que um erro igual nos dois lados não passe.
    const ganhamAoCompartilhar = ["edu COMPARTILHADO", "leitor-com-compartilhado COMPARTILHADO"];
    const perdemAoCompartilhar = ["obra-com-wip WIP", "so-wip WIP"];
    const compartilhadaArquivada = ["edu", "leitor-com-compartilhado", "leitor-com-os-dois", "liberado"].map((nome) => `${nome} COMPARTILHADO`);
    const daObra = fase === "EXECUTIVO" ? ["obra", "obra-com-wip"] : [];
    const ganhamAoPublicar = ["leitor", ...daObra, "so-wip"].map((nome) => `${nome} PUBLICADO`);
    const publicadaArquivada = [
      "edu", "leitor", "leitor-com-compartilhado", "leitor-com-os-dois", "liberado", ...daObra, "so-wip",
    ].map((nome) => `${nome} PUBLICADO`);
    expect(Object.values(previstas)).toEqual([
      [[ganhamAoCompartilhar, perdemAoCompartilhar], null],
      [[ganhamAoCompartilhar, perdemAoCompartilhar], compartilhadaArquivada],
      [[ganhamAoPublicar, []], null],
      [[ganhamAoCompartilhar, perdemAoCompartilhar], null],
      [[ganhamAoPublicar, []], publicadaArquivada],
    ]);
  });
});

describe("a tela Aprovações é só da coordenação (F03, C45)", () => {
  it("para os demais ela não existe, exista ou não o que pedem, e o menu não a mostra nem conta", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const { ana, edu, obra, leitor, liberado, rafael } = pessoas;
    await liberar(liberado, ["WIP", "COMPARTILHADO"]);
    const pendente = await mandar("R00.pdf");
    await pedir(pendente, 0);
    const compartilhada = await compartilhar("R00", { folha: "ARQ-EX-PL-F002" });
    const revisoes = [await idDaRevisao(pendente, 0), await idDaRevisao(compartilhada, 0), randomUUID(), "x"];
    const demais = { ana, edu, obra, leitor, liberado, admin: await cenario.administrador() };
    const antes = await fotografar();
    for (const [quem, pessoa] of Object.entries(demais)) {
      for (const aba of ["pedidos", "publicar"]) expect(await recusa(listar({ aba }, pessoa)), quem).toEqual(INEXISTENTE);
      for (const revisaoId of revisoes) {
        expect(await recusa(prepararDecisao(pessoa.em(), { projetoId: ria.id, revisaoId })), quem).toEqual(INEXISTENTE);
      }
      expect(await recusa(abrirProjeto(pessoa.em(), { projetoId: ria.id, tela: "APROVACOES" })), quem).toEqual(INEXISTENTE);
      const { menu } = await abrirProjeto(pessoa.em(), { projetoId: ria.id });
      expect(JSON.stringify(menu), quem).not.toMatch(/APROVACOES|contagem/);
    }
    const { menu } = await abrirProjeto(rafael.em(), { projetoId: ria.id, tela: "APROVACOES" });
    expect(menu).toContainEqual({ tela: "APROVACOES", nome: "Aprovações", contagem: 1 });
    expect(await fotografar()).toEqual(antes);
  });

  it("a contagem não devolve número a quem não coordena, nem ao administrador geral (F03, C22)", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const { rafael, ...demais } = pessoas;
    await pedir(await mandar("R00.pdf"), 0);
    const contar = (pessoa: Pessoa) =>
      unitOfWork.run(async (repositorios) =>
        contarPedidosADecidir(repositorios, (await acessarProjeto(repositorios, pessoa.em(), ria.id)).acesso),
      );
    for (const [quem, pessoa] of Object.entries({ ...demais, admin: await cenario.administrador() })) {
      expect(await contar(pessoa), quem).toBeNull();
    }
    expect(await contar(rafael)).toBe(1);
  });

  it("a revisão inexistente, ou de outro projeto, é NAO_ENCONTRADO também para a coordenação", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const ipe = await cenario.projeto("IPE");
    const documentoId = await compartilhar("R00");
    const revisaoId = await idDaRevisao(documentoId, 0);
    for (const [pessoa, projetoId, id] of [
      [pessoas.rafael, ria.id, randomUUID()],
      [pessoas.rafael, ria.id, "x"],
      [pessoas.rafael, ipe.id, revisaoId],
      [ipe.coordenador, ipe.id, revisaoId],
    ] as const) {
      expect(await recusa(prepararDecisao(pessoa.em(), { projetoId, revisaoId: id }))).toEqual(INEXISTENTE);
    }
  });

  it("a contagem do menu é uma consulta só, e o índice da fila a atende", async () => {
    const enviadas: string[] = [];
    const semBanco = drizzle.mock({ logger: { logQuery: (consulta) => void enviadas.push(consulta) } });
    // Só o texto importa: sem banco, a execução falha depois de registrada.
    await new DocumentoRepository(semBanco).semEscopo.pedidosPendentes(randomUUID()).catch(() => undefined);
    expect(enviadas).toHaveLength(1);
    await consultar("SET enable_seqscan = off");
    // O plano genérico não conhece os parâmetros: é o pior caso para um índice parcial.
    const plano = await consultar(`EXPLAIN (GENERIC_PLAN) ${enviadas[0]}`, [randomUUID()]);
    await consultar("RESET enable_seqscan");
    expect(JSON.stringify(plano)).toContain("submissao_fila");
  });
});

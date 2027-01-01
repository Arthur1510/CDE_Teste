import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IUnitOfWork, Repositorios } from "@/core/ports/unit-of-work";
import { liberarAcesso } from "@/core/use-cases/acesso-a-pasta";
import {
  encerrarApontamento,
  iniciarApontamento,
  reabrirApontamento,
  resolverApontamento,
} from "@/core/use-cases/alterar-status-apontamento";
import { alterarVisibilidadeApontamento } from "@/core/use-cases/alterar-visibilidade-apontamento";
import { atualizarApontamento } from "@/core/use-cases/atualizar-apontamento";
import { comentarApontamento } from "@/core/use-cases/comentar-apontamento";
import { contarAvisos } from "@/core/use-cases/contar-avisos";
import { criarApontamento } from "@/core/use-cases/criar-apontamento";
import { aprovarEmLote, devolverEmLote } from "@/core/use-cases/decidir-pedido";
import { abrirPrancha, emitirDownload } from "@/core/use-cases/emitir-download";
import { excluirDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import { AVISOS_POR_PAGINA } from "@/core/use-cases/listar-avisos";
import { marcarAvisoLido, marcarTodosOsAvisosLidos } from "@/core/use-cases/marcar-avisos-lidos";
import { moverDocumento } from "@/core/use-cases/mover-documento";
import { criarSubpasta } from "@/core/use-cases/organizar-subpastas";
import { pedirAprovacao } from "@/core/use-cases/pedir-aprovacao";
import { publicarEmLote } from "@/core/use-cases/publicar-revisao";
import { NotificacaoRepository } from "@/infra/db/repositorios/notificacao-repository";
import { AGORA, diasDepois, type Pessoa } from "../apoio/cenario";
import { usarAvisos } from "./apoio/avisos";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { recusa, usarFluxo } from "./apoio/fluxo";

const banco = usarBancoDeTeste();
const { consultar, fotografar, unitOfWork, cenario } = banco;
const fluxo = usarFluxo(banco);
const { compartilhar, mandar, pedir, aprovar, devolver, publicar, idDaRevisao } = fluxo;
const { listar, abrirAviso, textos, contar, avisadosPor, arquivoDa, baixar } = usarAvisos(banco, fluxo);

const minutosDepois = (minutos: number) => new Date(AGORA.getTime() + minutos * 60_000);
const nuncaRelata = (falha: unknown) => {
  throw falha;
};
const projetoId = () => fluxo.projeto().ria.id;
const pessoas = () => fluxo.projeto().pessoas;
const folha = (numero: number, disciplina = "ARQ") => `${disciplina}-EX-PL-F${String(numero).padStart(3, "0")}`;

/** Outra coordenadora, para haver quem avisar do que o coordenador decide. */
let lia: Pessoa & { readonly membroId: string };
beforeEach(async () => {
  lia = await cenario.membro(fluxo.projeto().ria, "lia", "COORDENADOR");
});

const DE_TODOS = ["edu", "liberado", "lia"];
const aviso = (tipo: string, ...nomes: string[]) => nomes.map((nome) => `${nome} ${tipo}`);

const criar = (pessoa: Pessoa, mudanca: Partial<Parameters<typeof criarApontamento>[1]> = {}, agora = AGORA) =>
  criarApontamento(pessoa.em(agora), {
    projetoId: projetoId(),
    disciplinaId: fluxo.projeto().ria.disciplinas.ARQ,
    titulo: "Conferir cota",
    pavimento: "Térreo",
    responsavelId: pessoas().edu.usuario.id,
    prazo: "2027-02-10",
    visibilidade: "TODAS_EQUIPES",
    ...mudanca,
  }).then(({ apontamentoId }) => apontamentoId);

describe("quem cada ação avisa, pelos casos de uso (C14)", () => {
  it("pedir, devolver e aprovar", async () => {
    const { rafael, ana, bia, edu } = pessoas();
    const documentoId = await mandar("R00.pdf");
    let submissaoId = "";
    expect(await avisadosPor(async () => (submissaoId = await pedir(documentoId, 0)))).toEqual(
      aviso("PEDIDO_DE_APROVACAO", "coord-ria", "lia"),
    );
    expect(await textos(rafael)).toEqual(["ana pediu a aprovação de RIA-ARQ-EX-PL-F001-R00"]);
    expect((await listar(lia)).avisos[0].itens[0]).toMatchObject({
      codigo: "RIA-ARQ-EX-PL-F001-R00",
      detalhe: null,
      destino: { tipo: "PEDIDO", revisaoId: await idDaRevisao(documentoId, 0) },
    });

    expect(await avisadosPor(() => devolver(submissaoId))).toEqual(aviso("PEDIDO_DEVOLVIDO", "ana", "bia"));
    expect((await listar(bia)).avisos[0]).toMatchObject({
      texto: "coord-ria devolveu o pedido de RIA-ARQ-EX-PL-F001-R00",
      lido: false,
      itens: [
        {
          detalhe: { rotulo: "Motivo", texto: "Falta a cota do eixo B" },
          destino: { tipo: "REVISAO", documentoId, rxx: "R00" },
        },
      ],
    });

    const segundo = await pedir(documentoId, 0);
    expect(await avisadosPor(() => aprovar(segundo))).toEqual(
      [...aviso("PEDIDO_APROVADO", "ana", "bia"), ...aviso("REVISAO_COMPARTILHADA", ...DE_TODOS)].sort(),
    );
    expect((await textos(ana))[0]).toBe("coord-ria aprovou o pedido de RIA-ARQ-EX-PL-F001-R00");
    expect(await textos(edu)).toEqual(["RIA-ARQ-EX-PL-F001-R00 compartilhada por coord-ria"]);
  });

  it("publicar, com ressalvas, e a obra só na fase que recebe", async () => {
    const { obra, ana, leitor } = pessoas();
    const executivo = await compartilhar("R00");
    expect(await avisadosPor(() => publicar(executivo, 0, { ressalvas: "Conferir o eixo B" }))).toEqual(
      aviso("REVISAO_PUBLICADA", "ana", "bia", "edu", "leitor", "lia", "liberado", "obra"),
    );
    for (const pessoa of [obra, ana]) {
      expect((await listar(pessoa)).avisos[0]).toMatchObject({
        texto: "RIA-ARQ-EX-PL-F001-R00 publicada por coord-ria, com ressalvas",
        itens: [{ detalhe: { rotulo: "Ressalvas", texto: "Conferir o eixo B" } }],
      });
    }
    const anteprojeto = await compartilhar("R00", { folha: "ARQ-AP-PL-F001" });
    expect(await avisadosPor(() => publicar(anteprojeto, 0))).toEqual(
      aviso("REVISAO_PUBLICADA", "ana", "bia", "edu", "leitor", "lia", "liberado"),
    );
    expect(await textos(leitor)).toEqual(["2 revisões de Arquitetura publicadas por coord-ria, 1 com ressalvas"]);
  });

  it("revisão substituída, na aprovação e na publicação, para quem baixou a anterior", async () => {
    const { ana, bia, edu, obra, leitor } = pessoas();
    const documentoId = await compartilhar("R00");
    await publicar(documentoId, 0);
    for (const pessoa of [ana, edu, obra]) await baixar(pessoa, documentoId, 0);
    // Abrir a prancha na página não conta como baixar.
    await abrirPrancha(fluxo.contextoDe(leitor), { projetoId: projetoId(), arquivoId: await arquivoDa(documentoId, 0) });

    await mandar("R01.pdf");
    const submissaoId = await pedir(documentoId, 1);
    expect(await avisadosPor(() => aprovar(submissaoId))).toEqual(
      [
        ...aviso("REVISAO_SUBSTITUIDA", "ana", "edu"),
        ...aviso("PEDIDO_APROVADO", "bia"),
        ...aviso("REVISAO_COMPARTILHADA", "lia", "liberado"),
      ].sort(),
    );
    expect((await textos(ana))[0]).toBe(
      "coord-ria aprovou o pedido de RIA-ARQ-EX-PL-F001-R01, que substitui a R00 que você baixou",
    );
    // Para quem não é da equipe, o texto não fala do pedido.
    expect((await textos(edu))[0]).toBe("A R00 que você baixou foi substituída por RIA-ARQ-EX-PL-F001-R01, de coord-ria");

    expect(await avisadosPor(() => publicar(documentoId, 1, { ressalvas: "Rever a cota" }))).toEqual(
      [
        ...aviso("REVISAO_SUBSTITUIDA", "obra"),
        ...aviso("REVISAO_PUBLICADA", "ana", "bia", "edu", "leitor", "lia", "liberado"),
      ].sort(),
    );
    expect((await listar(obra)).avisos[0]).toMatchObject({
      texto: "A R00 que você baixou foi substituída por RIA-ARQ-EX-PL-F001-R01, de coord-ria, com ressalvas",
      itens: [{ detalhe: { rotulo: "Ressalvas", texto: "Rever a cota" }, destino: { tipo: "REVISAO", documentoId, rxx: "R01" } }],
    });
    expect((await textos(bia))[0]).toBe("2 revisões de Arquitetura publicadas por coord-ria, 1 com ressalvas");
  });

  it("vale a última que a pessoa baixou, também de antes dos avisos", async () => {
    const { edu, obra } = pessoas();
    const documentoId = await compartilhar("R00");
    await baixar(edu, documentoId, 0);
    await compartilhar("R01", { dia: 1 });
    await baixar(edu, documentoId, 1, diasDepois(1));
    await mandar("R02.pdf", { agora: diasDepois(2) });
    const submissaoId = await pedir(documentoId, 2, { contexto: pessoas().ana.em(diasDepois(2)) });
    // Como se a pessoa tivesse baixado antes de a tabela existir: só o evento fica.
    await consultar("DELETE FROM cde.notificacao");
    expect(await avisadosPor(() => aprovar(submissaoId, pessoas().rafael.em(diasDepois(2))))).toContain("edu REVISAO_SUBSTITUIDA");
    expect(await textos(edu, diasDepois(2))).toEqual([
      "A R01 que você baixou foi substituída por RIA-ARQ-EX-PL-F001-R02, de coord-ria",
    ]);
    expect(await textos(obra)).toEqual([]);
  });

  it("ter baixado um documento não faz da revisão de outro uma substituição", async () => {
    const { edu } = pessoas();
    const baixado = await compartilhar("R00");
    await baixar(edu, baixado, 0);
    await compartilhar("R00", { folha: folha(2) });
    const outro = await mandar("R01.pdf", { folha: folha(2) });
    const submissaoId = await pedir(outro, 1);
    expect(await avisadosPor(() => aprovar(submissaoId))).toEqual(
      [...aviso("PEDIDO_APROVADO", "ana", "bia"), ...aviso("REVISAO_COMPARTILHADA", ...DE_TODOS)].sort(),
    );
  });

  it("quem só vê por uma liberação de subpasta é avisado, também pela pasta mãe; o de outra pasta, não", async () => {
    const { rafael, ana, leitor } = pessoas();
    const { ria } = fluxo.projeto();
    const naFilha = await cenario.membro(ria, "nafilha");
    const emOutra = await cenario.membro(ria, "emoutra");
    const lugar = { projetoId: ria.id, disciplinaId: ria.disciplinas.ARQ, fase: "EXECUTIVO" };
    const pasta = async (nome: string, maeId: string | null = null) =>
      (await criarSubpasta(ana.em(), { ...lugar, maeId, nome })).pastaId;
    const mae = await pasta("Térreo");
    const filha = await pasta("Banheiros", mae);
    const outra = await pasta("Cobertura");
    for (const [{ membroId }, pastaId] of [[leitor, mae], [naFilha, filha], [emOutra, outra]] as const) {
      await liberarAcesso(rafael.em(), {
        ...lugar,
        pastaId,
        para: { tipo: "MEMBRO", id: membroId },
        estados: ["COMPARTILHADO"],
        ultimoDia: null,
      });
    }
    const documentoId = await mandar("R00.pdf");
    await moverDocumento(ana.em(), { projetoId: ria.id, documentoId, destinoId: filha });
    const submissaoId = await pedir(documentoId, 0);
    expect(await avisadosPor(() => aprovar(submissaoId))).toEqual(
      [...aviso("PEDIDO_APROVADO", "ana", "bia"), ...aviso("REVISAO_COMPARTILHADA", ...DE_TODOS, "leitor", "nafilha")].sort(),
    );
  });

  it("arquivar uma WIP por um envio não avisa", async () => {
    await mandar("R00.pdf");
    expect(await avisadosPor(() => mandar("R01.pdf"))).toEqual([]);
  });

  it("liberar acesso ao membro ou à equipe", async () => {
    const { rafael, edu, leitor } = pessoas();
    const liberar = (para: { tipo: "EQUIPE" | "MEMBRO"; id: string }, estados: string[]) => () =>
      liberarAcesso(rafael.em(), {
        projetoId: projetoId(),
        disciplinaId: fluxo.projeto().ria.disciplinas.ARQ,
        fase: null,
        pastaId: null,
        para,
        estados,
        ultimoDia: null,
      });
    expect(await avisadosPor(liberar({ tipo: "EQUIPE", id: fluxo.projeto().equipes.estrutura }, ["WIP"]))).toEqual(
      aviso("ACESSO_A_PASTA", "edu", "liberado"),
    );
    expect(await avisadosPor(liberar({ tipo: "MEMBRO", id: leitor.membroId }, ["COMPARTILHADO"]))).toEqual(
      aviso("ACESSO_A_PASTA", "leitor"),
    );
    expect(await textos(edu)).toEqual(["coord-ria liberou seu acesso a documentos de Arquitetura"]);
    // Duas liberações nunca viram um aviso só.
    await liberar({ tipo: "MEMBRO", id: edu.membroId }, ["COMPARTILHADO"])();
    expect(await contar(edu)).toBe(2);
  });

  it("cada mudança de apontamento da tabela, e só elas", async () => {
    const { ana, bia, edu, rafael, liberado } = pessoas();
    let apontamentoId = "";
    const doApontamento = () => ({ projetoId: projetoId(), apontamentoId });

    expect(await avisadosPor(async () => (apontamentoId = await criar(ana)))).toEqual(aviso("APONTAMENTO_ATRIBUIDO", "edu"));
    expect((await listar(edu)).avisos[0]).toMatchObject({
      texto: "ana atribuiu a você o apontamento “Conferir cota”",
      itens: [{ codigo: null, titulo: "Conferir cota", destino: { tipo: "APONTAMENTO", apontamentoId } }],
    });
    const mudar = (mudanca: object, quem = rafael) =>
      avisadosPor(() => atualizarApontamento(quem.em(), { ...doApontamento(), ...mudanca }));
    expect(await mudar({ titulo: "Cota", descricao: "No eixo B", pavimento: "Geral", local: "Shaft", prioridade: "ALTA" })).toEqual([]);
    expect(await mudar({ prazo: "2027-03-01" })).toEqual(aviso("PRAZO_ALTERADO", "ana", "edu"));
    expect(await mudar({ prazo: "2027-03-02", responsavelId: liberado.usuario.id })).toEqual(
      [...aviso("PRAZO_ALTERADO", "ana"), ...aviso("APONTAMENTO_ATRIBUIDO", "liberado")].sort(),
    );
    expect(await mudar({ responsavelId: edu.usuario.id })).toEqual(aviso("APONTAMENTO_ATRIBUIDO", "edu"));

    expect(await avisadosPor(() => iniciarApontamento(edu.em(), doApontamento()))).toEqual([]);
    expect(await avisadosPor(() => comentarApontamento(bia.em(), { ...doApontamento(), texto: "Vi aqui" }))).toEqual(
      aviso("APONTAMENTO_COMENTADO", "ana", "edu"),
    );
    expect(await avisadosPor(() => resolverApontamento(edu.em(), doApontamento()))).toEqual(aviso("APONTAMENTO_RESOLVIDO", "ana"));
    expect(await avisadosPor(() => reabrirApontamento(ana.em(), doApontamento()))).toEqual(aviso("APONTAMENTO_REABERTO", "edu"));
    expect(
      await avisadosPor(() =>
        alterarVisibilidadeApontamento(rafael.em(), {
          ...doApontamento(),
          visibilidade: "INTERNO",
          novoResponsavelId: bia.usuario.id,
        }),
      ),
    ).toEqual(aviso("APONTAMENTO_ATRIBUIDO", "bia"));
    expect(await avisadosPor(() => encerrarApontamento(rafael.em(), doApontamento()))).toEqual(
      aviso("APONTAMENTO_ENCERRADO", "ana", "bia"),
    );
  });
});

describe("destinos da aprovação (C15)", () => {
  it("avisa o novo responsável do apontamento liberado e o autor do resolvido", async () => {
    const { ana, bia, edu } = pessoas();
    const documentoId = await mandar("R00.pdf");
    const naRevisao = { documentoId, revisaoId: await idDaRevisao(documentoId, 0), visibilidade: "INTERNO" } as const;
    const resolver = await criar(bia, { ...naRevisao, titulo: "Resolvido", responsavelId: ana.usuario.id });
    const liberar = await criar(ana, { ...naRevisao, titulo: "Liberado", responsavelId: ana.usuario.id });
    const { submissaoId } = await pedirAprovacao(ana.em(), {
      projetoId: projetoId(),
      documentoId,
      numero: 0,
      versao: 1,
      destinos: [
        { apontamentoId: resolver, destino: "RESOLVER" },
        {
          apontamentoId: liberar,
          destino: "LIBERAR_VISIBILIDADE",
          novaVisibilidade: "EQUIPES_SELECIONADAS",
          novasEquipesIds: [fluxo.projeto().equipes.estrutura],
          novoResponsavelId: edu.usuario.id,
        },
      ],
    });
    expect(await avisadosPor(() => aprovar(submissaoId))).toEqual(
      [
        ...aviso("APONTAMENTO_ATRIBUIDO", "edu"),
        ...aviso("APONTAMENTO_RESOLVIDO", "ana", "bia"),
        ...aviso("PEDIDO_APROVADO", "ana", "bia"),
        ...aviso("REVISAO_COMPARTILHADA", ...DE_TODOS),
      ].sort(),
    );
    expect(await textos(edu)).toContain("coord-ria atribuiu a você o apontamento “Liberado”");
    expect(await textos(bia)).toContain("coord-ria resolveu o apontamento “Resolvido”");
  });
});

describe("lotes (C16)", () => {
  const comPedidos = async (folhas: readonly string[]) => {
    const pedidos = [];
    for (const nome of folhas) {
      const pessoa = nome.startsWith("EST") ? pessoas().edu : pessoas().ana;
      const documentoId = await mandar("R00.pdf", { folha: nome, pessoa });
      pedidos.push({ documentoId, submissaoId: await pedir(documentoId, 0, { contexto: pessoa.em() }) });
    }
    return pedidos;
  };
  const doze = Array.from({ length: 12 }, (_, indice) => folha(indice + 1));

  it("12 da mesma disciplina viram um aviso por pessoa; outra disciplina, outro aviso", async () => {
    const { rafael, ana, edu, obra, leitor } = pessoas();
    const pedidos = await comPedidos([...doze, folha(1, "EST")]);
    expect(await textos(rafael)).toEqual([
      "edu pediu a aprovação de RIA-EST-EX-PL-F001-R00",
      "ana pediu a aprovação de 12 revisões de Arquitetura",
    ]);

    await aprovarEmLote(
      rafael.em(minutosDepois(1)),
      { projetoId: projetoId(), submissoes: pedidos.map(({ submissaoId }) => submissaoId) },
      nuncaRelata,
    );
    for (const [pessoa, daArquitetura, daEstrutura] of [
      [edu, "12 revisões de Arquitetura compartilhadas por coord-ria", "coord-ria aprovou o pedido de RIA-EST-EX-PL-F001-R00"],
      [ana, "coord-ria aprovou 12 pedidos de Arquitetura", "RIA-EST-EX-PL-F001-R00 compartilhada por coord-ria"],
      [lia, "12 revisões de Arquitetura compartilhadas por coord-ria", "RIA-EST-EX-PL-F001-R00 compartilhada por coord-ria"],
    ] as const) {
      expect(await textos(pessoa, minutosDepois(1))).toEqual([daEstrutura, daArquitetura]);
      expect((await listar(pessoa)).avisos[1].itens).toHaveLength(12);
      expect(await contar(pessoa)).toBe(2);
    }
    expect(await contar(obra)).toBe(0);

    const itens = [];
    for (const { documentoId } of pedidos) itens.push({ documentoId, revisaoId: await idDaRevisao(documentoId, 0) });
    await publicarEmLote(rafael.em(minutosDepois(2)), { projetoId: projetoId(), itens }, nuncaRelata);
    for (const pessoa of [obra, leitor]) {
      expect(await textos(pessoa)).toEqual([
        "RIA-EST-EX-PL-F001-R00 publicada por coord-ria",
        "12 revisões de Arquitetura publicadas por coord-ria",
      ]);
    }
  });

  it("no mesmo horário, os itens seguem o código; os grupos e o corte da leitura, a ordem de gravação", async () => {
    const { rafael, ana } = pessoas();
    const segundosDepois = (segundos: number) => new Date(AGORA.getTime() + segundos * 1_000);
    const pedirEm = async (numero: number, segundos: number) => {
      const documentoId = await mandar("R00.pdf", { folha: folha(numero) });
      return pedir(documentoId, 0, { contexto: ana.em(segundosDepois(segundos)) });
    };
    // O primeiro minuto depois de AGORA vai até os 59 segundos: o de 60 já mostra outro horário.
    for (const [numero, segundos] of [[2, 0], [10, 1], [1, 30], [4, 60], [3, 61]]) await pedirEm(numero, segundos);
    const { avisos, ultimoId } = await listar(rafael);
    expect(avisos).toHaveLength(1);
    expect(avisos[0].itens.map(({ codigo }) => codigo)).toEqual([3, 4, 1, 2, 10].map((numero) => `RIA-${folha(numero)}-R00`));
    expect(avisos[0].ocorridoEm).toEqual(segundosDepois(61));
    const [ultimo] = await consultar<{ id: string }>(
      `SELECT n.id FROM cde.notificacao n JOIN cde.membro m ON m.id = n.membro_id
       WHERE m.usuario_id = $1 ORDER BY n.ordem DESC LIMIT 1`,
      [rafael.usuario.id],
    );
    expect(ultimoId).toBe(ultimo.id);
  });

  it("um item recusado no lote não gera aviso", async () => {
    const { rafael, edu } = pessoas();
    const [um, cancelado, outro] = await comPedidos([folha(1), folha(2), folha(3)]);
    await fluxo.cancelar(cancelado.submissaoId);
    const submissoes = [um, cancelado, outro].map(({ submissaoId }) => submissaoId);
    await aprovarEmLote(rafael.em(), { projetoId: projetoId(), submissoes }, nuncaRelata);
    const [avisoDoLote] = (await listar(edu)).avisos;
    expect(avisoDoLote.itens.map(({ codigo }) => codigo)).toEqual(["RIA-ARQ-EX-PL-F001-R00", "RIA-ARQ-EX-PL-F003-R00"]);
  });

  it("devolver em lote também é um aviso só, com os motivos", async () => {
    const { rafael, ana } = pessoas();
    const pedidos = await comPedidos([folha(1), folha(2)]);
    const submissoes = pedidos.map(({ submissaoId }) => submissaoId);
    await devolverEmLote(rafael.em(), { projetoId: projetoId(), submissoes, motivo: "Falta a cota" }, nuncaRelata);
    const [devolvidos] = (await listar(ana)).avisos;
    expect(devolvidos.texto).toBe("coord-ria devolveu 2 pedidos de Arquitetura");
    expect(devolvidos.itens.map(({ detalhe }) => detalhe?.texto)).toEqual(["Falta a cota", "Falta a cota"]);
  });
});

describe("grupos gravados (C08)", () => {
  it("aos 30 minutos do início, ou depois de lido, o próximo abre outro aviso", async () => {
    const { bia, ana } = pessoas();
    const apontamentoId = await criar(ana, { responsavelId: ana.usuario.id });
    const comentar = (minutos: number) =>
      comentarApontamento(bia.em(minutosDepois(minutos)), { projetoId: projetoId(), apontamentoId, texto: "Oi" });
    await comentar(0);
    await comentar(20);
    await comentar(29);
    await comentar(30);
    expect(await textos(ana)).toEqual([
      "bia comentou no apontamento “Conferir cota”",
      "3 comentários no apontamento “Conferir cota”, de bia",
    ]);
    await abrirAviso(ana, await listar(ana), { agora: minutosDepois(31) });
    await comentar(32);
    expect((await listar(ana)).avisos.map(({ lido, itens }) => [lido, itens.length])).toEqual([
      [false, 1],
      [true, 1],
      [false, 3],
    ]);
  });
});

describe("na mesma transação (C13)", () => {
  it("se a gravação dos avisos falhar, a ação e o evento não ficam", async () => {
    const { rafael, ana } = pessoas();
    const documentoId = await mandar("R00.pdf");
    const submissaoId = await pedir(documentoId, 0);
    const apontamentoId = await criar(ana);
    const antes = await fotografar();
    const quebrado: IUnitOfWork = {
      run: (fn) =>
        unitOfWork.run((repositorios) => {
          const avisos = Object.create(repositorios.avisos, {
            criar: { value: () => Promise.reject(new Error("caiu: relation cde.notificacao")) },
          }) as Repositorios["avisos"];
          return fn({ ...repositorios, avisos });
        }),
    };
    const contexto = { ...rafael.em(), unitOfWork: quebrado };
    await expect(aprovar(submissaoId, contexto)).rejects.toThrow("caiu");
    await expect(
      comentarApontamento(contexto, { projetoId: projetoId(), apontamentoId, texto: "Oi" }),
    ).rejects.toThrow("caiu");
    expect(await fotografar()).toEqual(antes);
  });

  it("recusada pelo banco, também não ficam", async () => {
    const { rafael } = pessoas();
    const documentoId = await mandar("R00.pdf");
    const submissaoId = await pedir(documentoId, 0);
    await consultar("ALTER TABLE cde.notificacao ADD CONSTRAINT recusa CHECK (tipo <> 'REVISAO_COMPARTILHADA') NOT VALID");
    try {
      const antes = await fotografar();
      await expect(aprovar(submissaoId, rafael.em())).rejects.toThrow();
      expect(await fotografar()).toEqual(antes);
    } finally {
      await consultar("ALTER TABLE cde.notificacao DROP CONSTRAINT recusa");
    }
  });
});

describe("baixar e abrir a prancha (C17)", () => {
  /** Conta as chamadas a tudo o que os avisos leem ou gravam, também em `semEscopo`. */
  function espiar() {
    const chamadas: string[] = [];
    const espiado: IUnitOfWork = {
      run: (fn) =>
        unitOfWork.run((repositorios) => {
          const anotar = <T extends object>(de: string, alvo: T): T =>
            new Proxy(alvo, {
              get(origem, nome) {
                const valor = Reflect.get(origem, nome, origem) as unknown;
                if (typeof valor === "object" && valor !== null) return anotar(`${de}.${String(nome)}`, valor);
                if (typeof valor !== "function") return valor;
                return (...argumentos: unknown[]) => {
                  chamadas.push(`${de}.${String(nome)}`);
                  return valor.apply(origem, argumentos) as unknown;
                };
              },
            });
          return fn({
            ...repositorios,
            avisos: anotar("avisos", repositorios.avisos),
            eventos: anotar("eventos", repositorios.eventos),
            projetos: anotar("projetos", repositorios.projetos),
            documentos: anotar("documentos", repositorios.documentos),
            apontamentos: anotar("apontamentos", repositorios.apontamentos),
          });
        }),
    };
    return { chamadas, espiado };
  }

  it("só gravam o evento: nenhuma consulta nem gravação de avisos", async () => {
    const { leitor, rafael } = pessoas();
    const documentoId = await compartilhar("R00");
    await publicar(documentoId, 0);
    const arquivoId = await arquivoDa(documentoId, 0);
    const criarDeVerdade = vi.spyOn(NotificacaoRepository.prototype, "criar");
    try {
      for (const entregar of [emitirDownload, abrirPrancha]) {
        const { chamadas, espiado } = espiar();
        await entregar({ ...fluxo.contextoDe(leitor), unitOfWork: espiado }, { projetoId: projetoId(), arquivoId });
        expect(chamadas).toContain("eventos.registrar");
        // Antes do registro, o próprio download lê o escopo e o arquivo. Depois, nada mais é lido.
        expect(chamadas.slice(chamadas.indexOf("eventos.registrar") + 1)).toEqual([]);
        expect(chamadas.filter((nome) => /^(avisos|apontamentos)\./.test(nome))).toEqual([]);
        expect(chamadas).not.toContain("documentos.semEscopo.documento");
        expect(chamadas).not.toContain("eventos.ultimasRevisoesBaixadas");
        expect(chamadas).not.toContain("projetos.membrosAtivos");
      }
      expect(criarDeVerdade).not.toHaveBeenCalled();

      // A mesma espia enxerga as ações que avisam.
      const { chamadas, espiado } = espiar();
      await comentarApontamento(
        { ...rafael.em(), unitOfWork: espiado },
        { projetoId: projetoId(), apontamentoId: await criar(pessoas().ana), texto: "Oi" },
      );
      const doRegistroEmDiante = () => chamadas.slice(chamadas.lastIndexOf("eventos.registrar"));
      const dosAvisos = ["projetos.membrosAtivos", "avisos.gruposRecentes", "avisos.criar"];
      expect(doRegistroEmDiante()).toEqual(expect.arrayContaining([...dosAvisos, "apontamentos.semEscopo.porIds"]));
      const submissaoId = await pedir(await mandar("R00.pdf", { folha: folha(2) }), 0);
      await aprovar(submissaoId, { ...rafael.em(), unitOfWork: espiado });
      expect(doRegistroEmDiante()).toEqual(expect.arrayContaining([...dosAvisos, "documentos.semEscopo.documento"]));
    } finally {
      criarDeVerdade.mockRestore();
    }
  });
});

describe("lista e contador (C18)", () => {
  it("vem do grupo mais novo ao mais antigo, sem repetir nem pular, e o contador é o total de não lidos", async () => {
    const { ana, bia } = pessoas();
    const TOTAL = AVISOS_POR_PAGINA * 2 + 3;
    const titulos: string[] = [];
    for (let indice = 0; indice < TOTAL; indice += 1) {
      // De três em três no mesmo instante, para a data empatar.
      const agora = minutosDepois(Math.floor(indice / 3));
      const titulo = `Item ${indice}`;
      const apontamentoId = await criar(ana, { titulo, responsavelId: ana.usuario.id }, agora);
      await comentarApontamento(bia.em(agora), { projetoId: projetoId(), apontamentoId, texto: "Oi" });
      titulos.unshift(titulo);
    }
    const lidos: string[] = [];
    for (const pagina of [1, 2, 3]) {
      const { avisos, total, porPagina, pagina: devolvida } = await listar(ana, { filtro: "nao-lidos", pagina });
      expect([total, porPagina, devolvida]).toEqual([TOTAL, AVISOS_POR_PAGINA, pagina]);
      lidos.push(...avisos.map(({ itens }) => itens[0].titulo!));
    }
    expect(lidos).toEqual(titulos);
    expect(await contar(ana)).toBe(TOTAL);
    expect((await listar(ana, { pagina: 4 })).avisos).toEqual([]);

    await abrirAviso(ana, await listar(ana));
    expect(await contar(ana)).toBe(TOTAL - 1);
    expect(await listar(ana, { filtro: "nao-lidos" })).toMatchObject({ total: TOTAL - 1, naoLidos: TOTAL - 1 });
    expect(await listar(ana)).toMatchObject({ total: TOTAL, naoLidos: TOTAL - 1 });
  });

  it("um grupo antigo que recebe um fato novo volta ao topo", async () => {
    const { ana, bia } = pessoas();
    const primeiro = await criar(ana, { titulo: "Primeiro", responsavelId: ana.usuario.id });
    const segundo = await criar(ana, { titulo: "Segundo", responsavelId: ana.usuario.id });
    const comentar = (apontamentoId: string, minutos: number) =>
      comentarApontamento(bia.em(minutosDepois(minutos)), { projetoId: projetoId(), apontamentoId, texto: "Oi" });
    await comentar(primeiro, 0);
    await comentar(segundo, 5);
    await comentar(primeiro, 10);
    expect(await textos(ana)).toEqual([
      "2 comentários no apontamento “Primeiro”, de bia",
      "bia comentou no apontamento “Segundo”",
    ]);
    expect((await listar(ana)).avisos[0].ocorridoEm).toEqual(minutosDepois(10));
  });

  it("sem nada a ler, o contador não monta o escopo", async () => {
    const { obra } = pessoas();
    const disciplinas = vi.fn();
    const total = await unitOfWork.run(async (repositorios) => {
      const membro = await repositorios.projetos.membroAtivo(projetoId(), obra.usuario.id);
      const projetos = Object.create(repositorios.projetos, { disciplinas: { value: disciplinas } }) as Repositorios["projetos"];
      return contarAvisos({ ...repositorios, projetos }, obra.em(), { usuario: obra.usuario, projetoId: projetoId(), membro });
    });
    expect(total).toBe(0);
    expect(disciplinas).not.toHaveBeenCalled();
  });
});

describe("leitura (C19)", () => {
  const lidas = () =>
    consultar<{ nome: string; lida_em: Date | null }>(
      `SELECT u.nome, n.lida_em FROM cde.notificacao n JOIN cde.membro m ON m.id = n.membro_id
       JOIN cde.usuario u ON u.id = m.usuario_id ORDER BY n.ordem`,
    );

  it("abrir um aviso marca os itens do grupo que a página mostrava, só da pessoa; repetir não muda a data", async () => {
    const { edu } = pessoas();
    await compartilhar("R00");
    await compartilhar("R00", { folha: folha(2) });
    const carregada = await listar(edu);
    expect(carregada.avisos[0].itens).toHaveLength(2);
    await abrirAviso(edu, carregada, { agora: minutosDepois(1) });
    const depois = await lidas();
    expect(depois.filter(({ lida_em }) => lida_em !== null)).toEqual([
      { nome: "edu", lida_em: minutosDepois(1) },
      { nome: "edu", lida_em: minutosDepois(1) },
    ]);
    await abrirAviso(edu, carregada, { agora: minutosDepois(2) });
    expect(await lidas()).toEqual(depois);
    expect(await contar(edu)).toBe(0);
    expect((await listar(edu)).avisos.map(({ lido }) => lido)).toEqual([true]);
  });

  it("abrir não alcança o item que chegou ao grupo depois de a página carregar, e o contador continua a contá-lo", async () => {
    const { edu } = pessoas();
    await compartilhar("R00");
    const carregada = await listar(edu, { filtro: "nao-lidos" });
    await compartilhar("R00", { folha: folha(2) });
    await abrirAviso(edu, carregada, { agora: minutosDepois(1) });
    const agora = await listar(edu, { filtro: "nao-lidos" });
    expect(agora.avisos.map(({ grupo, lido, itens }) => [grupo, lido, itens.map((item) => [item.codigo, item.lido])])).toEqual([
      [carregada.avisos[0].grupo, false, [[`RIA-${folha(1)}-R00`, true], [`RIA-${folha(2)}-R00`, false]]],
    ]);
    expect(await contar(edu)).toBe(1);

    await abrirAviso(edu, agora, { agora: minutosDepois(2) });
    expect(await contar(edu)).toBe(0);
    expect((await lidas()).filter(({ nome }) => nome === "edu").map(({ lida_em }) => lida_em)).toEqual([
      minutosDepois(1),
      minutosDepois(2),
    ]);
  });

  it("abrir não marca o item do grupo que a pessoa deixou de ver, e um corte que ela deixou de ver ainda vale", async () => {
    const { rafael, ana, edu } = pessoas();
    const primeiro = await criar(ana, { titulo: "Primeiro" });
    const segundo = await criar(ana, { titulo: "Segundo" });
    const ocultar = (apontamentoId: string) =>
      alterarVisibilidadeApontamento(rafael.em(), {
        projetoId: projetoId(),
        apontamentoId,
        visibilidade: "INTERNO",
        novoResponsavelId: ana.usuario.id,
      });
    const leituras = () =>
      consultar("SELECT apontamento_id AS de, lida_em FROM cde.notificacao WHERE membro_id = $1 ORDER BY ordem", [edu.membroId]);
    const carregada = await listar(edu);
    expect(carregada.avisos.map(({ itens }) => itens.length)).toEqual([2]);
    await ocultar(primeiro);
    await abrirAviso(edu, carregada, { agora: minutosDepois(1) });
    const depois = [
      { de: primeiro, lida_em: null },
      { de: segundo, lida_em: minutosDepois(1) },
    ];
    expect(await leituras()).toEqual(depois);

    // O corte é o do segundo, que agora também sumiu: continua a separar o que chegou depois.
    await criar(ana, { titulo: "Terceiro" }, minutosDepois(2));
    await ocultar(segundo);
    const visivel = await listar(edu, { agora: minutosDepois(2) });
    expect(visivel.avisos).toHaveLength(1);
    const abrir = (ultimoId: string) =>
      recusa(marcarAvisoLido(edu.em(), { projetoId: projetoId(), grupo: visivel.avisos[0].grupo, ultimoId }));
    const marcarTodos = (ultimoId: string) => recusa(marcarTodosOsAvisosLidos(edu.em(), { projetoId: projetoId(), ultimoId }));
    const inexistente = { codigo: "NAO_ENCONTRADO", mensagem: "Não encontrado." };
    // Até o corte, nada do grupo novo.
    expect(await abrir(carregada.ultimoId!)).toEqual(inexistente);
    expect(await marcarTodos(carregada.ultimoId!)).toBe("SEM ERRO");
    for (const marcar of [abrir, marcarTodos]) expect(await marcar(randomUUID())).toEqual(inexistente);
    expect((await leituras()).slice(0, 2)).toEqual(depois);
    expect(await contar(edu, minutosDepois(2))).toBe(1);
  });

  it.each(["abrir", "“Marcar todos”"])(
    "%s alcança o que a página mostrava, mesmo se o mais novo era um pedido que outro coordenador já decidiu",
    async (ato) => {
      await compartilhar("R00");
      const submissaoId = await pedir(await mandar("R00.pdf", { folha: folha(2) }), 0);
      const { avisos, ultimoId } = await listar(lia);
      expect(avisos.map(({ texto }) => texto)).toEqual([
        "ana pediu a aprovação de RIA-ARQ-EX-PL-F002-R00",
        "RIA-ARQ-EX-PL-F001-R00 compartilhada por coord-ria",
      ]);
      // O pedido some, e a aprovação entra no grupo que já estava na tela.
      await aprovar(submissaoId);

      const leiturasDaLia = () =>
        consultar("SELECT tipo, lida_em FROM cde.notificacao WHERE membro_id = $1 ORDER BY ordem", [lia.membroId]);
      const marcar = (agora: Date) => {
        const corte = { projetoId: projetoId(), ultimoId: ultimoId! };
        return ato === "abrir"
          ? marcarAvisoLido(lia.em(agora), { ...corte, grupo: avisos[1].grupo })
          : marcarTodosOsAvisosLidos(lia.em(agora), corte);
      };
      for (const minutos of [1, 2]) {
        await marcar(minutosDepois(minutos));
        expect(await leiturasDaLia()).toEqual([
          { tipo: "PEDIDO_DE_APROVACAO", lida_em: null },
          { tipo: "REVISAO_COMPARTILHADA", lida_em: minutosDepois(1) },
          { tipo: "PEDIDO_DE_APROVACAO", lida_em: null },
          { tipo: "REVISAO_COMPARTILHADA", lida_em: null },
        ]);
      }
      expect((await lidas()).filter(({ nome, lida_em }) => nome !== "lia" && lida_em !== null)).toEqual([]);
      expect(await contar(lia)).toBe(1);
    },
  );

  it("“Marcar todos” não alcança o que chegou depois de a página carregar, nem no mesmo grupo ou com data anterior", async () => {
    const { ana, bia, edu } = pessoas();
    await compartilhar("R00", { dia: 1 });
    const carregada = await listar(edu, { filtro: "nao-lidos", agora: diasDepois(1) });
    // Entra no grupo que já estava na tela.
    await compartilhar("R00", { folha: folha(2), dia: 1 });
    // Ocorreu antes e foi gravado depois, como o fim de um lote.
    await criar(ana, {}, AGORA);
    await marcarTodosOsAvisosLidos(edu.em(diasDepois(1)), { projetoId: projetoId(), ultimoId: carregada.ultimoId! });
    const { avisos } = await listar(edu, { agora: diasDepois(1) });
    expect(avisos.map(({ lido, itens }) => [lido, itens.map((item) => [item.codigo, item.lido])])).toEqual([
      [false, [[`RIA-${folha(1)}-R00`, true], [`RIA-${folha(2)}-R00`, false]]],
      [false, [[null, false]]],
    ]);
    expect((await lidas()).filter(({ nome, lida_em }) => nome !== "edu" && lida_em !== null)).toEqual([]);

    // Um grupo lido em parte já não recebe itens.
    await compartilhar("R00", { folha: folha(3), dia: 1 });
    expect(await contar(edu, diasDepois(1))).toBe(3);
    const { ultimoId } = await listar(edu, { agora: diasDepois(1) });
    await marcarTodosOsAvisosLidos(edu.em(diasDepois(1)), { projetoId: projetoId(), ultimoId: ultimoId! });
    expect(await contar(edu, diasDepois(1))).toBe(0);
    expect(await contar(bia, diasDepois(1))).toBeGreaterThan(0);
  });
});

describe("o que “Marcar todos” não toca (C19)", () => {
  it("nem a data do que já estava lido, nem o que a pessoa deixou de ver", async () => {
    const { rafael, ana, edu } = pessoas();
    const lido = await criar(ana, { titulo: "Lido" });
    await abrirAviso(edu, await listar(edu), { agora: minutosDepois(1) });
    const oculto = await criar(ana, { titulo: "Oculto" }, minutosDepois(2));
    await alterarVisibilidadeApontamento(rafael.em(minutosDepois(3)), {
      projetoId: projetoId(),
      apontamentoId: oculto,
      visibilidade: "INTERNO",
      novoResponsavelId: ana.usuario.id,
    });
    const novo = await criar(ana, { titulo: "Novo" }, minutosDepois(40));
    const { ultimoId } = await listar(edu, { agora: minutosDepois(41) });
    await marcarTodosOsAvisosLidos(edu.em(minutosDepois(42)), { projetoId: projetoId(), ultimoId: ultimoId! });
    expect(
      await consultar("SELECT apontamento_id AS de, lida_em FROM cde.notificacao WHERE membro_id = $1 ORDER BY ordem", [
        edu.membroId,
      ]),
    ).toEqual([
      { de: lido, lida_em: minutosDepois(1) },
      { de: oculto, lida_em: null },
      { de: novo, lida_em: minutosDepois(42) },
    ]);
  });
});

describe("excluir uma disciplina com liberações avisadas (C12)", () => {
  it("funciona, e os avisos somem junto", async () => {
    const { rafael, edu } = pessoas();
    const { disciplinas } = fluxo.projeto().ria;
    const liberar = (disciplina: string) =>
      liberarAcesso(rafael.em(), {
        projetoId: projetoId(),
        disciplinaId: disciplinas[disciplina],
        fase: null,
        pastaId: null,
        para: { tipo: "MEMBRO", id: edu.membroId },
        estados: ["WIP"],
        ultimoDia: null,
      });
    await liberar("HID");
    await liberar("ARQ");
    expect(await contar(edu)).toBe(2);
    await excluirDisciplina(rafael.em(), { projetoId: projetoId(), disciplinaId: disciplinas.HID });
    expect(await textos(edu)).toEqual(["coord-ria liberou seu acesso a documentos de Arquitetura"]);
    expect(await contar(edu)).toBe(1);
    expect(await consultar("SELECT disciplina_id FROM cde.notificacao")).toEqual([{ disciplina_id: disciplinas.ARQ }]);
  });
});

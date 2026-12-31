import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { ESTADOS } from "@/core/domain/documento";
import { ErroDeDominio, naoEncontrado } from "@/core/domain/erros";
import type { IUnitOfWork, Repositorios } from "@/core/ports/unit-of-work";
import { abrirDocumento, abrirVersao } from "@/core/use-cases/abrir-documento";
import { conferirLote } from "@/core/use-cases/conferir-lote";
import { confirmarEnvio } from "@/core/use-cases/confirmar-envio";
import { abrirPrancha, emitirDownload } from "@/core/use-cases/emitir-download";
import { alterarDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import { listarDocumentos } from "@/core/use-cases/listar-documentos";
import { moverDocumento } from "@/core/use-cases/mover-documento";
import { obterHistorico } from "@/core/use-cases/obter-historico";
import { criarSubpasta } from "@/core/use-cases/organizar-subpastas";
import { retomarRevisao } from "@/core/use-cases/retomar-revisao";
import { AGORA, codigoDoErro, diasDepois, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { arquivoCom, usarArmazenamento } from "../apoio/envio";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { consultar, fotografar, unitOfWork, cenario } = usarBancoDeTeste();
const { contextoDe, transferido, confirmar, enviar } = usarArmazenamento();

const INEXISTENTE = naoEncontrado().dados;
const nomeDe = (final: string, folha = "F001") => `RIA-ARQ-EX-PL-${folha}-${final}`;

let ria: MontagemDeProjeto;
let ana: Pessoa & { membroId: string };
let edu: Pessoa & { membroId: string };
let obra: Pessoa;
let leitor: Pessoa;
let liberado: Pessoa & { membroId: string };
let equipes: Record<"arquitetura" | "estrutura", string>;

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  equipes = {
    arquitetura: (await cenario.equipe(ria, "Arquitetura", ["ARQ", "PAI"])).id,
    estrutura: (await cenario.equipe(ria, "Estrutura", ["EST"])).id,
  };
  ana = await cenario.membro(ria, "ana", "PROJETISTA", equipes.arquitetura);
  edu = await cenario.membro(ria, "edu", "PROJETISTA", equipes.estrutura);
  obra = await cenario.membro(ria, "obra", "OBRA");
  leitor = await cenario.membro(ria, "leitor", "LEITOR");
  liberado = await cenario.membro(ria, "liberado", "PROJETISTA", equipes.estrutura);
});

const recusa = async (acao: Promise<unknown>) =>
  acao.then(
    () => "SEM ERRO",
    (erro: unknown) => (erro instanceof ErroDeDominio ? erro.dados : erro),
  );

type OutrosDados = Omit<Parameters<typeof enviar>[1], "projetoId" | "nome">;
const mandar = (final: string, outros: OutrosDados = {}) => enviar(ana, { projetoId: ria.id, nome: nomeDe(final), ...outros });
const preparar = (final: string, outros: OutrosDados = {}) => transferido(ana, { projetoId: ria.id, nome: nomeDe(final), ...outros });

const abrir = (pessoa: Pessoa, documentoId: string) => abrirDocumento(pessoa.em(), { projetoId: ria.id, documentoId });
const historico = (pessoa: Pessoa, documentoId: string) => obterHistorico(pessoa.em(), { projetoId: ria.id, documentoId });
const listar = (pessoa: Pessoa, parametros: Record<string, string> = {}) =>
  listarDocumentos(pessoa.em(), { projetoId: ria.id, parametros });
const revisaoDe = async (documentoId: string, rxx: string, pessoa: Pessoa = ana) =>
  (await abrir(pessoa, documentoId)).revisoes.find((revisao) => revisao.rxx === rxx)!;
const retomar = async (documentoId: string, rxx: string, { motivo, agora = diasDepois(1) }: { motivo?: string; agora?: Date } = {}) =>
  retomarRevisao(ana.em(agora), {
    projetoId: ria.id,
    documentoId,
    revisaoId: (await revisaoDe(documentoId, rxx)).id,
    motivo,
  });

/** Como `R01 WIP v2`. */
const estados = async (documentoId: string) =>
  (
    await consultar("SELECT numero, estado, versao_atual AS versao FROM cde.revisao WHERE documento_id = $1 ORDER BY numero", [
      documentoId,
    ])
  ).map(({ numero, estado, versao }) => `R0${numero} ${estado} v${versao}`);
/** Como `R01 v2 PDF`. */
const arquivos = async (documentoId: string) =>
  (
    await consultar(
      `SELECT r.numero, a.versao_interna AS versao, a.formato FROM cde.arquivo a JOIN cde.revisao r ON r.id = a.revisao_id
       WHERE r.documento_id = $1 ORDER BY r.numero, a.versao_interna, a.formato`,
      [documentoId],
    )
  ).map(({ numero, versao, formato }) => `R0${numero} v${versao} ${formato}`);
const eventos = (tipo: string) =>
  consultar(
    `SELECT projeto_id, ator_usuario_id AS quem, alvo_tipo, alvo_id, antes, depois, ocorrido_em AS quando
     FROM cde.evento WHERE tipo = $1 ORDER BY id`,
    [tipo],
  );

/** Como a F03 fará: a que já estava no estado vai para Arquivado. */
async function mudarEstado(documentoId: string, numero: number, estado: "COMPARTILHADO" | "PUBLICADO") {
  await consultar("UPDATE cde.revisao SET estado = 'ARQUIVADO' WHERE documento_id = $1 AND estado = $2", [documentoId, estado]);
  await consultar(
    `UPDATE cde.revisao SET estado = $3, compartilhada_em = coalesce(compartilhada_em, $4),
       publicada_em = coalesce(publicada_em, CASE WHEN $3 = 'PUBLICADO' THEN $4 END)
     WHERE documento_id = $1 AND numero = $2`,
    [documentoId, numero, estado, AGORA],
  );
}

const liberarWip = () =>
  unitOfWork.run(({ projetos }) =>
    projetos.salvarLiberacao({
      id: randomUUID(),
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      fase: null,
      pastaId: null,
      para: { tipo: "MEMBRO", id: liberado.membroId },
      estados: ["WIP", "COMPARTILHADO"],
      validoAte: null,
      liberadaPor: ria.coordenador.usuario.id,
      criadaEm: AGORA,
      encerradaEm: null,
    }),
  );

const cair = () => {
  throw new Error("caiu");
};
/** O evento é a última gravação da transação: falhar nele deixa todas as outras já feitas. */
const caindoNoEvento: IUnitOfWork = {
  run: (fn) =>
    unitOfWork.run((repositorios) =>
      fn({ ...repositorios, eventos: { ...repositorios.eventos, registrar: async () => cair() } } satisfies Repositorios),
    ),
};

describe("nova versão ou nova revisão (C11)", () => {
  it("a R01 entra em WIP com o seu arquivo, e a R00 vai para Arquivado como estava, com um evento", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R00.dwg");
    await mandar("R00.pdf");
    const antes = await revisaoDe(documentoId, "R00");
    const enviado = await mandar("R01.pdf", { agora: diasDepois(1) });
    expect(enviado).toMatchObject({ documentoId, numero: 1, versaoInterna: 1 });

    expect(await estados(documentoId)).toEqual(["R00 ARQUIVADO v2", "R01 WIP v1"]);
    expect(await arquivos(documentoId)).toEqual(["R00 v1 DWG", "R00 v1 PDF", "R00 v2 PDF", "R01 v1 PDF"]);
    const [r01, r00] = (await abrir(ana, documentoId)).revisoes;
    const permitida = { permitida: true, motivoDoBloqueio: null };
    const mudou = {
      estado: "ARQUIVADO",
      vigencia: "SUBSTITUIDA",
      situacaoDoPedido: null,
      allowedActions: { ...antes.allowedActions, retomar: permitida, pedirAprovacao: { ...permitida, permitida: false } },
    };
    expect(r00).toEqual({ ...antes, ...mudou });
    // Nada é herdado: o DWG continua só na R00.
    expect(r01.arquivos.map(({ formato }) => formato)).toEqual(["PDF"]);
    expect(r01.soNaAnterior).toEqual([{ formato: "DWG", numero: 0, rxx: "R00" }]);

    expect(await eventos("REVISAO_ARQUIVADA")).toEqual([
      {
        projeto_id: ria.id,
        quem: ana.usuario.id,
        alvo_tipo: "DOCUMENTO",
        alvo_id: documentoId,
        antes: null,
        depois: {
          revisaoId: r00.id,
          codigo: "RIA-ARQ-EX-PL-F001",
          numero: 0,
          substituidaPor: { revisaoId: r01.id, codigo: "RIA-ARQ-EX-PL-F001", numero: 1 },
        },
        quando: diasDepois(1),
      },
    ]);
    expect(await eventos("ARQUIVO_ENVIADO")).toHaveLength(4);
  });

  it("se a gravação falha, nada muda, e repetir conclui com um só arquivamento", async () => {
    const { documentoId } = await mandar("R00.pdf");
    const iniciado = await preparar("R01.pdf");
    const antes = await fotografar();
    await expect(confirmarEnvio({ ...contextoDe(ana), unitOfWork: caindoNoEvento }, iniciado)).rejects.toThrow("caiu");
    expect(await fotografar()).toEqual(antes);
    expect(await estados(documentoId)).toEqual(["R00 WIP v1"]);

    const primeiro = await confirmar(ana, iniciado);
    expect(await confirmar(ana, iniciado)).toEqual(primeiro);
    expect(await estados(documentoId)).toEqual(["R00 ARQUIVADO v1", "R01 WIP v1"]);
    expect(await eventos("REVISAO_ARQUIVADA")).toHaveLength(1);
  });

  it("completar a revisão em WIP não arquiva nada, e a compartilhada e a publicada seguem valendo", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mudarEstado(documentoId, 0, "PUBLICADO");
    await mandar("R01.pdf");
    await mudarEstado(documentoId, 1, "COMPARTILHADO");
    await mandar("R02.pdf");
    await mandar("R02.dwg");
    expect(await eventos("REVISAO_ARQUIVADA")).toEqual([]);
    await mandar("R03.pdf");
    expect(await estados(documentoId)).toEqual(["R00 PUBLICADO v1", "R01 COMPARTILHADO v1", "R02 ARQUIVADO v1", "R03 WIP v1"]);
    expect(await eventos("REVISAO_ARQUIVADA")).toMatchObject([{ depois: { numero: 2, substituidaPor: { numero: 3 } } }]);
  });

  it("PDF e DWG alterados formam uma só v2 (C02)", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R00.dwg");
    expect(await mandar("R00.pdf")).toMatchObject({ versaoInterna: 2 });
    expect(await mandar("R00.dwg")).toMatchObject({ versaoInterna: 2 });
    expect(await arquivos(documentoId)).toEqual(["R00 v1 DWG", "R00 v1 PDF", "R00 v2 DWG", "R00 v2 PDF"]);
    expect(await estados(documentoId)).toEqual(["R00 WIP v2"]);
  });

  it("o RXX é conferido de novo ao confirmar: o que deixou de valer é recusado sem gravar arquivo", async () => {
    const { documentoId } = await mandar("R00.pdf");
    const daR00 = await preparar("R00.pdf");
    await mandar("R01.pdf");
    const gravados = await arquivos(documentoId);
    expect(await recusa(confirmar(ana, daR00))).toMatchObject({
      codigo: "CONFLITO",
      mensagem: expect.stringContaining("Use R01 ou R02"),
    });
    expect(await arquivos(documentoId)).toEqual(gravados);
    expect(await estados(documentoId)).toEqual(["R00 ARQUIVADO v1", "R01 WIP v1"]);
  });

  it("a conferência diz os dois RXX e o efeito de cada um, por formato (C05)", async () => {
    await mandar("R00.pdf");
    await mandar("R00.dwg");
    await mandar("R00.pdf");
    const conferir = async (final: string) =>
      (await conferirLote(contextoDe(ana), { projetoId: ria.id, arquivos: [{ nome: nomeDe(final), tamanho: 1 }] }))[0];
    const novaRevisao = { rxx: "R01", efeito: { tipo: "NOVA_REVISAO", arquivada: "R00" } };
    expect(await conferir("R00.pdf")).toMatchObject({
      problemas: [],
      opcoesDeRevisao: [{ rxx: "R00", efeito: { tipo: "NOVA_VERSAO", versao: 3 } }, novaRevisao],
    });
    // O DWG da v2 é o herdado da v1: o novo o troca nela.
    expect((await conferir("R01.dwg")).opcoesDeRevisao).toEqual([
      { rxx: "R00", efeito: { tipo: "COMPLETA_VERSAO", versao: 2 } },
      novaRevisao,
    ]);
    expect((await conferir("R02.pdf")).problemas).toEqual([
      { campo: "REVISAO", mensagem: expect.stringContaining("Use R00 ou R01") },
    ]);
    // De quem não é da equipe, a linha não diz nada sobre o documento.
    const [deEdu] = await conferirLote(contextoDe(edu), { projetoId: ria.id, arquivos: [{ nome: nomeDe("R02.pdf"), tamanho: 1 }] });
    expect([deEdu.opcoesDeRevisao, deEdu.revisaoEsperada]).toEqual([null, null]);
    expect(deEdu.problemas.map(({ campo }) => campo)).toEqual(["DISCIPLINA"]);
  });
});

describe("arquivo idêntico (C12)", () => {
  it("é recusado se vale na versão atual da WIP, enviado nela ou herdado, e diz onde está", async () => {
    await mandar("R00.pdf", { conteudo: "a" });
    await mandar("R00.dwg", { conteudo: "d" });
    await mandar("R00.pdf", { conteudo: "b" });
    const igual = (rxx: string) => ({ codigo: "CONFLITO", mensagem: `Este arquivo é igual ao que já está na ${rxx}.` });
    expect(await recusa(mandar("R00.pdf", { conteudo: "b" }))).toEqual(igual("R00 v2"));
    expect(await recusa(mandar("R00.dwg", { conteudo: "d" }))).toEqual(igual("R00 v2"));
    // O da v1 já foi substituído.
    await expect(mandar("R00.pdf", { conteudo: "a" })).resolves.toMatchObject({ versaoInterna: 3 });
  });

  it.each([["pdf", "dwg"], ["dwg", "pdf"]])("em uma revisão nova, o formato que não mudou é aceito, em qualquer ordem: %s e %s", async (...ordem) => {
    const { documentoId } = await mandar("R00.pdf", { conteudo: "a" });
    await mandar("R00.dwg", { conteudo: "d" });
    const conteudo: Record<string, string> = { pdf: "b", dwg: "d" };
    for (const formato of ordem) await mandar(`R01.${formato}`, { conteudo: conteudo[formato] });
    expect(await estados(documentoId)).toEqual(["R00 ARQUIVADO v1", "R01 WIP v1"]);
    expect((await revisaoDe(documentoId, "R01")).arquivos.map(({ formato }) => formato)).toEqual(["PDF", "DWG"]);
  });
});

describe("retomar (C16)", () => {
  it("troca as duas de estado, com um evento e o motivo, e vale na consulta seguinte", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R00.pdf");
    await mandar("R01.pdf");
    const [r00, r01] = [await revisaoDe(documentoId, "R00"), await revisaoDe(documentoId, "R01")];
    const antes = await arquivos(documentoId);
    await retomar(documentoId, "R00", { motivo: "  A R01  saiu sem a escada  " });

    expect(await estados(documentoId)).toEqual(["R00 WIP v2", "R01 ARQUIVADO v1"]);
    expect(await arquivos(documentoId)).toEqual(antes);
    expect((await listar(ana)).linhas).toMatchObject([{ rxx: "R00", estado: "WIP", versaoInterna: 2 }]);
    const reaberta = await revisaoDe(documentoId, "R00");
    expect([reaberta.id, reaberta.versoesInternas]).toEqual([r00.id, r00.versoesInternas]);

    const da = ({ id, numero }: typeof r00) => ({ revisaoId: id, codigo: "RIA-ARQ-EX-PL-F001", numero });
    expect(await eventos("REVISAO_RETOMADA")).toEqual([
      {
        projeto_id: ria.id,
        quem: ana.usuario.id,
        alvo_tipo: "DOCUMENTO",
        alvo_id: documentoId,
        antes: null,
        depois: { ...da(r00), arquivada: da(r01), motivo: "A R01 saiu sem a escada" },
        quando: diasDepois(1),
      },
    ]);
    // A troca é um fato só.
    expect(await eventos("REVISAO_ARQUIVADA")).toHaveLength(1);
    const [fato] = (await historico(ria.coordenador, documentoId)).eventos;
    expect(fato).toEqual({
      tipo: "REVISAO_RETOMADA",
      quem: "ana",
      quando: diasDepois(1),
      rxx: "R00",
      arquivada: "R01",
      motivo: "A R01 saiu sem a escada",
    });
  });

  it("a que saiu também volta, e a próxima revisão usa o maior RXX + 1", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R01.pdf");
    await retomar(documentoId, "R00");
    await retomar(documentoId, "R01");
    expect(await estados(documentoId)).toEqual(["R00 ARQUIVADO v1", "R01 WIP v1"]);
    await retomar(documentoId, "R00");
    expect(await recusa(mandar("R01.pdf"))).toMatchObject({ mensagem: expect.stringContaining("Use R00 ou R02") });
    expect(await mandar("R00.pdf")).toMatchObject({ numero: 0, versaoInterna: 2 });
    await mandar("R02.pdf");
    expect(await estados(documentoId)).toEqual(["R00 ARQUIVADO v2", "R01 ARQUIVADO v1", "R02 WIP v1"]);
    expect((await eventos("REVISAO_RETOMADA")).map(({ depois }) => (depois as { motivo: unknown }).motivo)).toEqual([null, null, null]);
  });

  it("um envio sem título mantém o da retomada, e não o da que foi arquivada", async () => {
    const { documentoId } = await mandar("R00.pdf", { titulo: "Planta antiga" });
    await mandar("R01.pdf", { titulo: "Planta com escada nova" });
    await retomar(documentoId, "R00");
    const arquivosDoLote = ["R00.dwg", "R02.pdf"].map((final) => ({ nome: nomeDe(final), tamanho: 1 }));
    for (const arquivo of arquivosDoLote) {
      const [conferida] = await conferirLote(contextoDe(ana), { projetoId: ria.id, arquivos: [arquivo] });
      expect(conferida.titulo, arquivo.nome).toBe("Planta antiga");
    }
    await mandar("R00.dwg");
    await mandar("R02.pdf");
    const gravadas = await consultar("SELECT numero, titulo, descricao FROM cde.revisao WHERE documento_id = $1 ORDER BY numero", [
      documentoId,
    ]);
    expect(gravadas).toEqual([
      { numero: 0, titulo: "Planta antiga", descricao: "Planta antiga" },
      { numero: 1, titulo: "Planta com escada nova", descricao: "Planta com escada nova" },
      { numero: 2, titulo: "Planta antiga", descricao: "Planta antiga" },
    ]);
  });

  it("um envio iniciado antes da retomada e confirmado depois não leva o título da que foi arquivada", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R01.pdf", { titulo: "Planta com escada nova" });
    const daR02 = await preparar("R02.pdf");
    await retomar(documentoId, "R00");
    await confirmar(ana, daR02);
    expect(await consultar("SELECT titulo, descricao FROM cde.revisao WHERE numero = 2")).toEqual([
      { titulo: "Planta F001", descricao: null },
    ]);
  });

  it("sem nenhuma em WIP, só a retomada muda", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mudarEstado(documentoId, 0, "PUBLICADO");
    await mandar("R01.pdf");
    await mandar("R02.pdf");
    // Só a F03 deixará um documento sem WIP com uma arquivada mais nova que a compartilhada.
    await consultar("UPDATE cde.revisao SET estado = 'ARQUIVADO' WHERE documento_id = $1 AND estado = 'WIP'", [documentoId]);
    await retomar(documentoId, "R01");
    expect(await estados(documentoId)).toEqual(["R00 PUBLICADO v1", "R01 WIP v1", "R02 ARQUIVADO v1"]);
    expect(await eventos("REVISAO_RETOMADA")).toMatchObject([{ depois: { numero: 1, arquivada: null } }]);
  });

  it("não volta a que já circulou nem uma anterior a ela; a mais nova, sim (C07)", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R01.pdf");
    await mandar("R02.pdf");
    await mandar("R03.pdf");
    // A R01 circulou e foi substituída: o limite é ela, embora hoje esteja arquivada como as outras.
    await consultar("UPDATE cde.revisao SET compartilhada_em = criada_em WHERE documento_id = $1 AND numero = 1", [documentoId]);
    const antes = await fotografar();
    for (const rxx of ["R00", "R01"]) {
      expect(await recusa(retomar(documentoId, rxx)), rxx).toEqual({
        codigo: "CONFLITO",
        mensagem: "A R01 já foi compartilhada: nem ela nem as anteriores voltam. Envie a R04.",
      });
    }
    expect(await recusa(retomar(documentoId, "R03"))).toMatchObject({ codigo: "CONFLITO", mensagem: expect.stringContaining("Arquivado") });
    expect(await fotografar()).toEqual(antes);
    await retomar(documentoId, "R02");
    expect(await estados(documentoId)).toEqual(["R00 ARQUIVADO v1", "R01 ARQUIVADO v1", "R02 WIP v1", "R03 ARQUIVADO v1"]);
  });

  it("motivo longo ou com caracteres proibidos é recusado no campo, e uma falha ao gravar desfaz a troca", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R01.pdf");
    const antes = await fotografar();
    for (const motivo of ["a".repeat(201), "a\u0000"]) {
      expect(await recusa(retomar(documentoId, "R00", { motivo }))).toMatchObject({ codigo: "INVALIDO", campo: "motivo" });
    }
    const { id: revisaoId } = await revisaoDe(documentoId, "R00");
    const dados = { projetoId: ria.id, documentoId, revisaoId };
    await expect(retomarRevisao({ ...ana.em(), unitOfWork: caindoNoEvento }, dados)).rejects.toThrow("caiu");
    expect(await fotografar()).toEqual(antes);
    await expect(retomar(documentoId, "R00", { motivo: "a".repeat(200) })).resolves.toBeUndefined();
  });
});

describe("quem retoma (C17, C20)", () => {
  it("quem vê e não é da equipe recebe NEGADO; quem não vê, o mesmo de uma inexistente; nada é gravado", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R01.pdf");
    await liberarWip();
    const [r00, r01] = [await revisaoDe(documentoId, "R00"), await revisaoDe(documentoId, "R01")];
    const deFora = [await cenario.administrador(), await cenario.conta("estranho")];
    const antes = await fotografar();
    const NEGADO = { codigo: "NEGADO", mensagem: "Só os projetistas da equipe da disciplina retomam uma revisão dela." };
    const tentar = (pessoa: Pessoa, revisaoId: string) =>
      recusa(retomarRevisao(pessoa.em(), { projetoId: ria.id, documentoId, revisaoId }));
    for (const id of [r00.id, r01.id]) expect(await tentar(ria.coordenador, id)).toEqual(NEGADO);
    // A liberação mostra a WIP, e só ela.
    expect(await tentar(liberado, r01.id)).toEqual(NEGADO);
    for (const pessoa of [liberado, edu, obra, leitor, ...deFora]) {
      const daArquivada = await tentar(pessoa, r00.id);
      expect(daArquivada).toEqual(INEXISTENTE);
      expect(await tentar(pessoa, randomUUID())).toEqual(daArquivada);
    }
    expect(await fotografar()).toEqual(antes);
  });

  it("a action de retomar é oferecida exatamente nas revisões em que o servidor a aceita", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mudarEstado(documentoId, 0, "COMPARTILHADO");
    await mandar("R01.pdf");
    await mudarEstado(documentoId, 1, "COMPARTILHADO");
    for (const rxx of ["R02", "R03", "R04"]) await mandar(`${rxx}.pdf`);
    await liberarWip();

    let aceitas = 0;
    for (const pessoa of [ana, ria.coordenador, edu, liberado]) {
      for (const { id: revisaoId, rxx, allowedActions } of (await abrir(pessoa, documentoId)).revisoes) {
        const antes = await consultar("SELECT id, estado FROM cde.revisao");
        const codigo = await codigoDoErro(retomarRevisao(pessoa.em(), { projetoId: ria.id, documentoId, revisaoId }));
        const quem = `${pessoa.usuario.nome} ${rxx}`;
        expect(allowedActions.retomar, quem).toEqual({ permitida: codigo === null, motivoDoBloqueio: null });
        if (codigo !== null) continue;
        aceitas += 1;
        expect([pessoa, ["R02", "R03"].includes(rxx)], quem).toEqual([ana, true]);
        await consultar("UPDATE cde.revisao SET estado = 'ARQUIVADO' WHERE documento_id = $1 AND estado = 'WIP'", [documentoId]);
        for (const { id, estado } of antes) await consultar("UPDATE cde.revisao SET estado = $2 WHERE id = $1", [id, estado]);
      }
    }
    expect(aceitas).toBe(2);
  });

  it("trocar a equipe da disciplina passa as arquivadas, as versões e a retomada à nova (C06)", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R01.pdf");
    const origem = { codigo: "ARQ", nome: "Arquitetura", equipeId: equipes.arquitetura };
    await alterarDisciplina(ria.coordenador.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      ...origem,
      equipeId: equipes.estrutura,
      origem,
    });
    expect(await codigoDoErro(abrir(ana, documentoId))).toBe("NAO_ENCONTRADO");
    const { revisoes } = await abrir(edu, documentoId);
    expect(revisoes.map(({ rxx, versoesInternas }) => [rxx, versoesInternas?.length])).toEqual([["R01", 1], ["R00", 1]]);
    await retomarRevisao(edu.em(), { projetoId: ria.id, documentoId, revisaoId: revisoes[1].id });
    expect(await estados(documentoId)).toEqual(["R00 WIP v1", "R01 ARQUIVADO v1"]);
  });
});

/** Tudo o que uma pessoa recebe sobre os documentos, inteiro. */
async function tudoDe(pessoa: Pessoa, documentoId: string) {
  const parametros: Record<string, string>[] = [
    {},
    ...ESTADOS.map((estado) => ({ estado })),
    { q: "estudo" },
    { fase: "EXECUTIVO" },
    { disciplina: ria.disciplinas.ARQ },
  ];
  const listas = [];
  for (const cada of parametros) listas.push(await listar(pessoa, cada));
  const [pagina, fatos] = [abrir(pessoa, documentoId), historico(pessoa, documentoId)];
  return { listas, pagina: await pagina.catch(() => null), fatos: await fatos.catch(() => null) };
}

describe("arquivadas e versões não dão sinal a quem não as vê (C18)", () => {
  it("baixar ou abrir um arquivo de arquivada que nunca circulou é o mesmo que um inexistente", async () => {
    const { arquivoId } = await mandar("R00.pdf");
    await mandar("R01.pdf");
    const totalDeBaixados = async () => (await eventos("ARQUIVO_BAIXADO")).length;
    for (const [quem, pessoa] of Object.entries({ edu, obra, leitor, liberado })) {
      for (const entregar of [emitirDownload, abrirPrancha]) {
        for (const pedido of [arquivoId, randomUUID()]) {
          const resposta = recusa(entregar(contextoDe(pessoa), { projetoId: ria.id, arquivoId: pedido }));
          expect(await resposta, quem).toEqual(INEXISTENTE);
        }
      }
    }
    expect(await totalDeBaixados()).toBe(0);
    await emitirDownload(contextoDe(ana), { projetoId: ria.id, arquivoId });
    expect(await totalDeBaixados()).toBe(1);
  });

  it("enviar versão, arquivar e retomar não muda nenhuma resposta de outra equipe, obra e leitor", async () => {
    const { documentoId } = await mandar("R00.pdf", { titulo: "Planta pronta" });
    await mudarEstado(documentoId, 0, "PUBLICADO");
    // A outra equipe vê também a compartilhada.
    await mandar("R01.pdf", { titulo: "Planta revista" });
    await mudarEstado(documentoId, 1, "COMPARTILHADO");
    const deFora = { edu, obra, leitor };
    const fotos = async () => {
      const cada: Record<string, unknown> = {};
      for (const [nome, pessoa] of Object.entries(deFora)) cada[nome] = await tudoDe(pessoa, documentoId);
      return cada;
    };
    const antes = await fotos();
    expect(JSON.stringify(antes.edu)).toContain("Planta revista");

    const oQueMudou = "Estudo da escada";
    await mandar("R02.pdf", { titulo: "Estudo 1", oQueMudou, agora: diasDepois(1) });
    expect(await fotos()).toEqual(antes);
    await mandar("R02.pdf", { titulo: "Estudo 2", oQueMudou, agora: diasDepois(2) });
    expect(await fotos()).toEqual(antes);
    await mandar("R03.pdf", { titulo: "Estudo 3", oQueMudou, agora: diasDepois(3) });
    expect(await fotos()).toEqual(antes);
    await retomar(documentoId, "R02", { motivo: "A escada volta", agora: diasDepois(4) });
    expect(await fotos()).toEqual(antes);
    // A mesma sequência aparece para a equipe.
    const { fatos } = await tudoDe(ana, documentoId);
    expect(fatos?.eventos.map(({ tipo }) => tipo)).toEqual([
      "REVISAO_RETOMADA",
      "REVISAO_ARQUIVADA",
      "ARQUIVO_ENVIADO",
      "ARQUIVO_ENVIADO",
      "ARQUIVO_ENVIADO",
      "ARQUIVO_ENVIADO",
      "ARQUIVO_ENVIADO",
    ]);
  });

  it("uma mudança de pasta entre duas versões não aparece a quem só conhece o último envio", async () => {
    await liberarWip();
    const { documentoId } = await mandar("R00.pdf");
    const lugar = { projetoId: ria.id, disciplinaId: ria.disciplinas.ARQ, fase: "EXECUTIVO", maeId: null } as const;
    await criarSubpasta(ana.em(diasDepois(1)), { ...lugar, nome: "Plantas" });
    const [{ id }] = await consultar("SELECT id FROM cde.pasta");
    const mover = (destinoId: string | null, dia: number) =>
      moverDocumento(ana.em(diasDepois(dia)), { projetoId: ria.id, documentoId, destinoId });
    await mover(id as string, 2);
    await mandar("R00.pdf", { agora: diasDepois(3) });
    await mover(null, 4);
    const fatos = async (pessoa: Pessoa) => (await historico(pessoa, documentoId)).eventos.map(({ tipo, quando }) => [tipo, quando]);
    const depoisDoEnvio = [
      ["DOCUMENTO_MOVIDO", diasDepois(4)],
      ["ARQUIVO_ENVIADO", diasDepois(3)],
    ];
    expect(await fatos(liberado)).toEqual(depoisDoEnvio);
    await mudarEstado(documentoId, 0, "PUBLICADO");
    for (const [quem, pessoa] of Object.entries({ edu, obra, leitor })) expect(await fatos(pessoa), quem).toEqual(depoisDoEnvio);
    expect(await fatos(ana)).toEqual([...depoisDoEnvio, ["DOCUMENTO_MOVIDO", diasDepois(2)], ["ARQUIVO_ENVIADO", AGORA]]);
  });

  it("a lista ordena pela data do último arquivo recebido, e não pela do primeiro", async () => {
    await mandar("R00.pdf");
    await enviar(ana, { projetoId: ria.id, nome: nomeDe("R00.pdf", "F002"), agora: diasDepois(1) });
    const folhas = async () => (await listar(ana, { ordem: "DATA", sentido: "DECRESCENTE" })).linhas.map(({ codigo }) => codigo.slice(-4));
    expect(await folhas()).toEqual(["F002", "F001"]);
    await mandar("R00.pdf", { agora: diasDepois(2) });
    expect(await folhas()).toEqual(["F001", "F002"]);
  });

  it("o nome do arquivo e as datas não denunciam a escolha da revisão nem um envio anterior", async () => {
    await liberarWip();
    const { documentoId } = await mandar("R00.pdf");
    // Quem envia trocou a revisão na tela, sem renomear o arquivo.
    await mandar("R00.pdf", { correcoes: { REVISAO: "R01" }, agora: diasDepois(1) });
    await mandar("R01.pdf", { agora: diasDepois(5) });
    const aberta = async (pessoa: Pessoa) => (await abrir(pessoa, documentoId)).revisoes[0];
    const conferir = async (pessoa: Pessoa, quem: string) => {
      const { rxx, arquivos: atuais, atualizadaEm } = await aberta(pessoa);
      expect([rxx, atuais.map(({ nomeOriginal }) => nomeOriginal)], quem).toEqual(["R01", [nomeDe("R01.pdf")]]);
      const { eventos: fatos } = await historico(pessoa, documentoId);
      const [linha] = (await listar(pessoa)).linhas;
      expect([atualizadaEm, linha.atualizadaEm, ...fatos.map(({ quando }) => quando)], quem).toEqual(Array(3).fill(diasDepois(5)));
    };
    await conferir(liberado, "liberado");
    await mudarEstado(documentoId, 1, "PUBLICADO");
    for (const [quem, pessoa] of Object.entries({ edu, obra, leitor })) await conferir(pessoa, quem);

    // A equipe confere o que enviou, com o nome que o arquivo tinha.
    const nomes = (await aberta(ana)).versoesInternas!.map(({ arquivos: dela }) => dela[0].nomeOriginal);
    expect(nomes).toEqual([nomeDe("R01.pdf"), nomeDe("R00.pdf")]);
  });

  it("quem tem a liberação de WIP vê só a atual: a que foi arquivada some, com os arquivos e os fatos dela", async () => {
    await liberarWip();
    const { documentoId, arquivoId: antigo } = await mandar("R00.pdf", { titulo: "Estudo velho", oQueMudou: "Escada nova" });
    const { arquivoId } = await mandar("R00.pdf", { titulo: "Estudo velho", oQueMudou: "Escada maior" });
    expect(await abrir(liberado, documentoId)).toMatchObject({ revisoes: [{ rxx: "R00", versoesInternas: null }] });
    const [r00] = (await abrir(ana, documentoId)).revisoes;
    await mandar("R01.pdf", { titulo: "Outro estudo" });

    const entregas = (id: string) => [emitirDownload, abrirPrancha].map((entregar) => entregar(contextoDe(liberado), { projetoId: ria.id, arquivoId: id }));
    for (const id of [antigo, arquivoId]) {
      for (const entrega of entregas(id)) expect(await recusa(entrega)).toEqual(INEXISTENTE);
    }
    const recebido = await tudoDe(liberado, documentoId);
    expect(recebido.pagina?.revisoes.map(({ rxx }) => rxx)).toEqual(["R01"]);
    expect(recebido.fatos).toMatchObject({ eventos: [{ tipo: "ARQUIVO_ENVIADO", rxx: "R01", versaoInterna: null, oQueMudou: null }], acessos: null });
    const [todos, , , , arquivado] = recebido.listas;
    expect([todos.total, todos.contagem.porEstado.ARQUIVADO, arquivado.total]).toEqual([1, 0, 0]);
    expect(todos.linhas).toMatchObject([{ rxx: "R01", versaoInterna: null, outrosEstados: [] }]);

    const sinais = [r00.id, antigo, arquivoId, "Estudo velho", "Escada", "R00", "REVISAO_ARQUIVADA", "REVISAO_RETOMADA"];
    expect(sinais.filter((sinal) => JSON.stringify(recebido).includes(sinal))).toEqual([]);
    const daEquipe = JSON.stringify(await tudoDe(ana, documentoId));
    expect(sinais.filter((sinal) => !daEquipe.includes(sinal))).toEqual(["REVISAO_RETOMADA"]);

    await retomar(documentoId, "R00", { motivo: "A escada volta" });
    const depois = await tudoDe(liberado, documentoId);
    expect(depois.pagina?.revisoes.map(({ rxx }) => rxx)).toEqual(["R00"]);
    expect(JSON.stringify(depois)).not.toMatch(/R01|Outro estudo|REVISAO_|volta|Escada/);
  });

  it("as mesmas revisões em outra fase também não aparecem", async () => {
    const { documentoId: doExecutivo } = await mandar("R00.pdf");
    await mudarEstado(doExecutivo, 0, "PUBLICADO");
    const noAnteprojeto = (final: string) => enviar(ana, { projetoId: ria.id, nome: `RIA-ARQ-AP-PL-F001-${final}` });
    const { documentoId } = await noAnteprojeto("R00.pdf");
    await noAnteprojeto("R01.pdf");
    const fase = async (pessoa: Pessoa) =>
      (await abrir(pessoa, doExecutivo)).fases.find((uma) => uma.fase.valor === "ANTEPROJETO")!.documento;
    expect(await fase(edu)).toBeNull();
    await liberarWip();
    expect(await fase(liberado)).toEqual({ documentoId, revisoes: [{ numero: 1, rxx: "R01", estado: "WIP" }] });
    expect((await fase(ria.coordenador))?.revisoes.map(({ rxx }) => rxx)).toEqual(["R01", "R00"]);
  });
});

it("a compartilhada que foi substituída deixa de existir para a outra equipe, que abre a atual (C19)", async () => {
  const { documentoId, arquivoId: daR00 } = await mandar("R00.pdf");
  await mudarEstado(documentoId, 0, "COMPARTILHADO");
  const { arquivoId: daR01 } = await mandar("R01.pdf");
  const baixar = (arquivoId: string) => emitirDownload(contextoDe(edu), { projetoId: ria.id, arquivoId });
  const aberta = async (rxx: string) => abrirVersao(await abrir(edu, documentoId), { rxx })?.revisao.rxx ?? null;
  expect([await aberta("R00"), await aberta("R01")]).toEqual(["R00", null]);
  await expect(baixar(daR00)).resolves.toMatchObject({ url: expect.any(String) });

  await mudarEstado(documentoId, 1, "COMPARTILHADO");
  expect([await aberta("R00"), await aberta("R01")]).toEqual([null, "R01"]);
  expect(await recusa(baixar(daR00))).toEqual(INEXISTENTE);
  expect(await recusa(baixar(randomUUID()))).toEqual(INEXISTENTE);
  await expect(baixar(daR01)).resolves.toMatchObject({ url: expect.any(String) });
  const { linhas } = await listar(edu);
  expect(linhas).toMatchObject([{ rxx: "R01", vigencia: "VIGENTE", outrosEstados: [] }]);
});

describe("o que as telas recebem", () => {
  it("cada versão com a data, os arquivos e o que mudou; abrir uma delas traz os arquivos daquela", async () => {
    await mandar("R00.pdf");
    const { documentoId } = await mandar("R00.dwg", { agora: diasDepois(1) });
    const { arquivoId } = await mandar("R00.pdf", { agora: diasDepois(2), oQueMudou: "Escada nova" });
    await mandar("R00.dwg", { agora: diasDepois(3), oQueMudou: "Escada nova" });
    const { arquivoId: ifc } = await mandar("R00.ifc", { agora: diasDepois(4), oQueMudou: "Modelo" });

    const aberto = await abrir(ana, documentoId);
    const [{ versoesInternas }] = aberto.revisoes;
    expect(versoesInternas).toMatchObject([
      { numero: 2, atual: true, criadaEm: diasDepois(2), oQueMudou: ["Escada nova", "Modelo"] },
      { numero: 1, atual: false, criadaEm: AGORA, oQueMudou: [] },
    ]);
    const formatos = (versao: ReturnType<typeof abrirVersao>) => versao?.arquivos.map(({ formato }) => formato);
    expect(abrirVersao(aberto, {})).toMatchObject({ revisao: { rxx: "R00" }, versao: { numero: 2, atual: true } });
    expect(abrirVersao(aberto, {})!.arquivos.map(({ id }) => id)).toEqual(expect.arrayContaining([arquivoId, ifc]));
    const antiga = abrirVersao(aberto, { rxx: "R00", versao: 1 });
    expect([antiga?.versao?.atual, formatos(antiga)]).toEqual([false, ["PDF", "DWG"]]);
    expect(antiga?.arquivos.map(({ id }) => id)).not.toContain(arquivoId);
    for (const versao of [0, 3, 1.5]) expect(abrirVersao(aberto, { rxx: "R00", versao })).toBeNull();
    expect(abrirVersao(aberto, { rxx: "R01" })).toBeNull();

    // Quem não vê as versões recebe o mesmo por qualquer número, exista ela ou não.
    await mudarEstado(documentoId, 0, "PUBLICADO");
    const doLeitor = await abrir(leitor, documentoId);
    expect(abrirVersao(doLeitor, { rxx: "R00" })).toMatchObject({ versao: null, revisao: { rxx: "R00" } });
    for (const versao of [1, 2, 3]) expect(abrirVersao(doLeitor, { rxx: "R00", versao })).toBeNull();
    expect((await listar(leitor)).linhas).toMatchObject([{ versaoInterna: null }]);
    expect((await listar(ria.coordenador)).linhas).toMatchObject([{ versaoInterna: 2 }]);
  });

  it("“DWG: na R00” só para quem vê a R00", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R00.dwg");
    await mudarEstado(documentoId, 0, "COMPARTILHADO");
    await mandar("R01.pdf");
    await liberarWip();
    const daR00 = [{ formato: "DWG", numero: 0, rxx: "R00" }];
    const na = async (pessoa: Pessoa) => (await abrir(pessoa, documentoId)).revisoes[0].soNaAnterior;
    for (const pessoa of [ana, ria.coordenador, liberado]) expect(await na(pessoa)).toEqual(daR00);

    await mudarEstado(documentoId, 1, "COMPARTILHADO");
    for (const pessoa of [ana, ria.coordenador]) expect(await na(pessoa)).toEqual(daR00);
    for (const pessoa of [liberado, edu]) expect(await na(pessoa)).toEqual([]);
  });
});

describe("o que mudou (C29)", () => {
  it("é gravado limpo com o arquivo e no evento, e lido só pela equipe e pela coordenação, também depois de compartilhada", async () => {
    await mandar("R00.pdf");
    const { documentoId, arquivoId } = await mandar("R00.pdf", { oQueMudou: "  Escada   deslocada " });
    const texto = "Escada deslocada";
    expect(await consultar("SELECT o_que_mudou AS texto FROM cde.arquivo ORDER BY versao_interna")).toEqual([{ texto: null }, { texto }]);
    const enviados = await eventos("ARQUIVO_ENVIADO");
    expect(enviados.map(({ depois }) => (depois as { oQueMudou?: string }).oQueMudou)).toEqual([undefined, texto]);
    await liberarWip();
    const quem = { edu, obra, leitor, liberado };

    for (const estado of [null, "COMPARTILHADO", "PUBLICADO"] as const) {
      if (estado) await mudarEstado(documentoId, 0, estado);
      for (const pessoa of [ana, ria.coordenador]) {
        const [{ versoesInternas }] = (await abrir(pessoa, documentoId)).revisoes;
        expect(versoesInternas?.map(({ oQueMudou }) => oQueMudou)).toEqual([[texto], []]);
        expect((await historico(pessoa, documentoId)).eventos).toMatchObject([{ oQueMudou: texto }, { oQueMudou: null }]);
      }
      for (const [nome, pessoa] of Object.entries(quem)) {
        const recebido = JSON.stringify([
          await tudoDe(pessoa, documentoId),
          await emitirDownload(contextoDe(pessoa), { projetoId: ria.id, arquivoId }).catch(() => null),
        ]);
        expect(recebido, `${nome}, ${estado}`).not.toContain("deslocada");
      }
    }
    // Sem isto, a busca acima passaria com respostas vazias.
    expect((await abrir(leitor, documentoId)).revisoes[0].arquivos[0].id).toBe(arquivoId);
  });

  it("vazio é nulo, 200 caracteres cabem, e 201 ou um caractere proibido são recusados sem reservar nada", async () => {
    await mandar("R00.pdf");
    await mandar("R00.pdf", { oQueMudou: "   " });
    await mandar("R00.pdf", { oQueMudou: "a".repeat(200) });
    expect(await consultar("SELECT o_que_mudou AS texto FROM cde.arquivo ORDER BY versao_interna")).toEqual([
      { texto: null },
      { texto: null },
      { texto: "a".repeat(200) },
    ]);
    const antes = await fotografar();
    for (const oQueMudou of ["a".repeat(201), "a\u0000"]) {
      expect(await recusa(preparar("R00.pdf", { oQueMudou }))).toMatchObject({ codigo: "INVALIDO", campo: "O_QUE_MUDOU" });
      const [linha] = await conferirLote(contextoDe(ana), {
        projetoId: ria.id,
        arquivos: [{ ...arquivoCom(nomeDe("R00.pdf")), oQueMudou }],
      });
      expect(linha.problemas.map(({ campo }) => campo)).toEqual(["O_QUE_MUDOU"]);
    }
    expect(await fotografar()).toEqual(antes);
  });
});

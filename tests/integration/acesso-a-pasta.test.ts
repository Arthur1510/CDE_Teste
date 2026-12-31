import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import { ErroDeDominio, naoEncontrado } from "@/core/domain/erros";
import type { Fase } from "@/core/domain/fase";
import type { Formato } from "@/core/domain/formato";
import type { DestinatarioDaLiberacao } from "@/core/domain/liberacao-pasta";
import type { IStorageGateway } from "@/core/ports/storage-gateway";
import type { IUnitOfWork, Repositorios } from "@/core/ports/unit-of-work";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { consultarAcesso, liberarAcesso, removerAcesso } from "@/core/use-cases/acesso-a-pasta";
import { alterarMembro, removerMembro } from "@/core/use-cases/alterar-membro";
import { alterarPerfil } from "@/core/use-cases/alterar-perfil";
import { conferirLote } from "@/core/use-cases/conferir-lote";
import { emitirDownload } from "@/core/use-cases/emitir-download";
import { excluirEquipe } from "@/core/use-cases/gerenciar-equipes";
import { iniciarEnvio } from "@/core/use-cases/iniciar-envio";
import { listarDocumentos, type PastaDeDocumentos } from "@/core/use-cases/listar-documentos";
import { moverDocumento } from "@/core/use-cases/mover-documento";
import { obterHistorico } from "@/core/use-cases/obter-historico";
import { criarSubpasta, excluirSubpasta, moverSubpasta, renomearSubpasta } from "@/core/use-cases/organizar-subpastas";
import { diasDepois, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { arquivoCom, LIMITES } from "../apoio/envio";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { gravarDocumento, type DocumentoGravado } from "./apoio/documentos";

const { consultar, fotografar, unitOfWork, cenario } = usarBancoDeTeste();

const INEXISTENTE = naoEncontrado().dados;
/** 12 de janeiro de 2027, ao meio-dia em UTC. */
const HOJE = diasDepois(2);

type Membro = Pessoa & { membroId: string };
let ria: MontagemDeProjeto;
let ana: Membro;
let edu: Membro;
let eva: Membro;
let obra: Membro;
let leitor: Membro;
let equipes: Record<"arquitetura" | "estrutura", string>;
/** `terreo` está dentro de `plantas`; todas em Arquitetura, no executivo. */
let pastas: Record<"plantas" | "terreo" | "cortes", string>;

const criar = async (nome: string, maeId: string | null = null, disciplina = "ARQ", fase: Fase = "EXECUTIVO") =>
  (
    await criarSubpasta(ria.coordenador.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas[disciplina],
      fase,
      maeId,
      nome,
    })
  ).pastaId;

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  equipes = {
    arquitetura: (await cenario.equipe(ria, "Arquitetura", ["ARQ"])).id,
    estrutura: (await cenario.equipe(ria, "Estrutura", ["EST"])).id,
  };
  ana = await cenario.membro(ria, "ana", "PROJETISTA", equipes.arquitetura);
  edu = await cenario.membro(ria, "edu", "PROJETISTA", equipes.estrutura);
  eva = await cenario.membro(ria, "eva", "PROJETISTA", equipes.estrutura);
  obra = await cenario.membro(ria, "obra", "OBRA");
  leitor = await cenario.membro(ria, "leitor", "LEITOR");
  const plantas = await criar("Plantas");
  pastas = { plantas, terreo: await criar("Térreo", plantas), cortes: await criar("Cortes") };
});

interface Onde {
  readonly disciplina?: string;
  readonly fase?: string | null;
  readonly pastaId?: string | null;
}
const lugar = ({ disciplina = "ARQ", fase = "EXECUTIVO", pastaId = null }: Onde = {}) => ({
  projetoId: ria.id,
  disciplinaId: ria.disciplinas[disciplina],
  fase,
  pastaId,
});
const NA_DISCIPLINA: Onde = { fase: null };
const emPlantas = (): Onde => ({ pastaId: pastas.plantas });

const daEquipe = (id: string): DestinatarioDaLiberacao => ({ tipo: "EQUIPE", id });
const doMembro = ({ membroId }: Membro): DestinatarioDaLiberacao => ({ tipo: "MEMBRO", id: membroId });

interface Pedido extends Onde {
  readonly para?: DestinatarioDaLiberacao;
  readonly estados?: readonly string[];
  readonly ultimoDia?: string | null;
  readonly por?: Pessoa;
  readonly agora?: Date;
}
const liberar = async ({ para = daEquipe(equipes.estrutura), estados = ["WIP"], ultimoDia = null, por = ria.coordenador, agora = HOJE, ...onde }: Pedido = {}) =>
  (await liberarAcesso(por.em(agora), { ...lugar(onde), para, estados, ultimoDia })).liberacaoId;
const remover = (liberacaoId: string, por: Pessoa = ria.coordenador, agora = HOJE) =>
  removerAcesso(por.em(agora), { projetoId: ria.id, liberacaoId });
const consultarEm = (onde: Onde = {}, agora = HOJE, por: Pessoa = ria.coordenador) =>
  consultarAcesso(por.em(agora), lugar(onde));

const recusa = async (acao: Promise<unknown>) =>
  acao.then(
    () => "SEM ERRO",
    (erro: unknown) => (erro instanceof ErroDeDominio ? erro.dados : erro),
  );

const gravar = (chavePrancha: string, pastaId: string | null = null, mudanca: { disciplina?: string; fase?: Fase; estados?: EstadoDaRevisao[] } = {}) =>
  gravarDocumento(unitOfWork, {
    projetoId: ria.id,
    disciplinaId: ria.disciplinas[mudanca.disciplina ?? "ARQ"],
    fase: mudanca.fase,
    chavePrancha,
    pastaId,
    autorId: ana.usuario.id,
    revisoes: (mudanca.estados ?? ["WIP"]).map((estado) => ({
      estado,
      titulo: `Prancha ${chavePrancha}`,
      versoes: [["PDF"], ["PDF"]] as Formato[][],
    })),
  });

const armazenamento = { createDownloadUrl: async (chave: string) => `https://arquivos.invalid/${chave}` } as unknown as IStorageGateway;
const comArquivos = (pessoa: Pessoa, agora = HOJE) => ({ ...pessoa.em(agora), armazenamento, limitesDeArquivos: LIMITES });

const contarNaArvore = (arvore: readonly PastaDeDocumentos[]): number =>
  arvore.reduce((soma, { contagem }) => soma + contagem.todos, 0);

/** Por onde a pessoa alcança um documento. Todos os caminhos têm de concordar. */
async function alcanca(pessoa: Pessoa, { documento, arquivos }: DocumentoGravado, agora = HOJE): Promise<boolean> {
  const contexto = pessoa.em(agora);
  const dados = { projetoId: ria.id, documentoId: documento.id };
  const naLista = async (parametros: Record<string, string>) =>
    (await listarDocumentos(contexto, { projetoId: ria.id, parametros })).linhas.some(
      ({ documentoId }) => documentoId === documento.id,
    );
  const seResponde = async (acao: Promise<unknown>) => {
    const resposta = await recusa(acao);
    if (resposta !== "SEM ERRO") expect(resposta).toEqual(INEXISTENTE);
    return resposta === "SEM ERRO";
  };
  const doLugar = { disciplina: documento.disciplinaId, fase: documento.fase, ...(documento.pastaId && { pasta: documento.pastaId }) };
  const { arvore } = await listarDocumentos(contexto, { projetoId: ria.id });
  const daDisciplina = arvore.filter(({ lugar: { disciplinaId } }) => disciplinaId === documento.disciplinaId);
  const caminhos = {
    lista: await naLista({}),
    pastaDeEstado: await naLista({ estado: "WIP" }),
    arvore: contarNaArvore(daDisciplina) > 0,
    pasta: await naLista(doLugar),
    busca: await naLista({ q: `Prancha ${documento.chavePrancha}` }),
    abrir: await seResponde(abrirDocumento(contexto, dados)),
    historico: await seResponde(obterHistorico(contexto, dados)),
    baixar: await seResponde(emitirDownload(comArquivos(pessoa, agora), { projetoId: ria.id, arquivoId: arquivos.at(-1)!.id })),
  };
  const respostas = Object.values(caminhos);
  expect(new Set(respostas).size, JSON.stringify(caminhos)).toBe(1);
  return respostas[0];
}

async function eventosDe<T>(acao: () => Promise<T>) {
  const [{ ultimo }] = await consultar<{ ultimo: number }>("SELECT coalesce(max(id), 0)::int AS ultimo FROM cde.evento");
  const resposta = await acao();
  const eventos = await consultar(
    `SELECT tipo, projeto_id AS projeto, ator_usuario_id AS quem, alvo_tipo, alvo_id, antes, depois, ocorrido_em AS quando
     FROM cde.evento WHERE id > $1 ORDER BY id`,
    [ultimo],
  );
  return { resposta, eventos };
}
const liberacaoGravada = async (id: string) => (await consultar("SELECT * FROM cde.liberacao_pasta WHERE id = $1", [id]))[0];

describe("liberar e remover (C60)", () => {
  it("cada um grava a mudança e um evento, e remover não apaga", async () => {
    const liberada = await eventosDe(() =>
      liberarAcesso(ria.coordenador.em(HOJE), {
        ...lugar(emPlantas()),
        para: daEquipe(equipes.estrutura),
        estados: ["COMPARTILHADO", "WIP"],
        ultimoDia: "2027-01-15",
      }),
    );
    expect(liberada.resposta).toEqual({ liberacaoId: expect.any(String) });
    const id = liberada.resposta.liberacaoId;
    const dados = {
      disciplinaId: ria.disciplinas.ARQ,
      fase: "EXECUTIVO",
      pastaId: pastas.plantas,
      para: { tipo: "EQUIPE", id: equipes.estrutura },
      estados: ["WIP", "COMPARTILHADO"],
      validoAte: "2027-01-16T03:00:00.000Z",
    };
    const evento = {
      projeto: ria.id,
      quem: ria.coordenador.usuario.id,
      alvo_tipo: "LIBERACAO_PASTA",
      alvo_id: id,
      quando: HOJE,
    };
    expect(liberada.eventos).toEqual([{ ...evento, tipo: "ACESSO_LIBERADO", antes: null, depois: dados }]);
    const gravada = {
      id,
      projeto_id: ria.id,
      disciplina_id: ria.disciplinas.ARQ,
      fase: "EXECUTIVO",
      pasta_id: pastas.plantas,
      equipe_id: equipes.estrutura,
      membro_id: null,
      estados: ["WIP", "COMPARTILHADO"],
      valido_ate: new Date("2027-01-16T03:00:00Z"),
      liberada_por: ria.coordenador.usuario.id,
      criada_em: HOJE,
      encerrada_em: null,
    };
    expect(await liberacaoGravada(id)).toEqual(gravada);

    const removida = await eventosDe(() => remover(id, ria.coordenador, diasDepois(3)));
    expect(removida.resposta).toBeUndefined();
    expect(removida.eventos).toEqual([
      { ...evento, tipo: "ACESSO_REMOVIDO", antes: dados, depois: null, quando: diasDepois(3) },
    ]);
    expect(await liberacaoGravada(id)).toEqual({ ...gravada, encerrada_em: diasDepois(3) });
  });

  it("valem na consulta seguinte, por todos os caminhos, para uma equipe e para uma pessoa", async () => {
    const documento = await gravar("F001", pastas.plantas);
    const quemVe = async () => {
      const alcancam = [];
      for (const [nome, pessoa] of Object.entries({ edu, eva, obra, leitor })) {
        if (await alcanca(pessoa, documento)) alcancam.push(nome);
      }
      return alcancam;
    };
    expect(await quemVe()).toEqual([]);
    const paraEquipe = await liberar(emPlantas());
    expect(await quemVe()).toEqual(["edu", "eva"]);
    const paraObra = await liberar({ ...emPlantas(), para: doMembro(obra) });
    expect(await quemVe()).toEqual(["edu", "eva", "obra"]);
    await remover(paraEquipe);
    expect(await quemVe()).toEqual(["obra"]);
    await remover(paraObra);
    expect(await quemVe()).toEqual([]);
  });

  it("alcança o lugar escolhido e o que está dentro dele, e nada ao lado; a consulta diz o mesmo", async () => {
    const [doEst, noAnteprojeto] = [await criar("De EST", null, "EST"), await criar("Do anteprojeto", null, "ARQ", "ANTEPROJETO")];
    const documentos: Record<string, readonly [Onde, DocumentoGravado]> = {
      solto: [{}, await gravar("F001")],
      plantas: [emPlantas(), await gravar("F002", pastas.plantas)],
      terreo: [{ pastaId: pastas.terreo }, await gravar("F003", pastas.terreo)],
      cortes: [{ pastaId: pastas.cortes }, await gravar("F004", pastas.cortes)],
      outraFase: [
        { fase: "ANTEPROJETO", pastaId: noAnteprojeto },
        await gravar("F005", noAnteprojeto, { fase: "ANTEPROJETO" }),
      ],
      outraDisciplina: [{ disciplina: "EST", pastaId: doEst }, await gravar("E001", doEst, { disciplina: "EST" })],
    };
    for (const [onde, esperados] of [
      [NA_DISCIPLINA, ["solto", "plantas", "terreo", "cortes", "outraFase"]],
      [{}, ["solto", "plantas", "terreo", "cortes"]],
      [emPlantas(), ["plantas", "terreo"]],
      [{ pastaId: pastas.terreo }, ["terreo"]],
    ] as const) {
      const id = await liberar({ ...onde, para: doMembro(leitor) });
      const alcancados = [];
      const informados = [];
      for (const [nome, [dele, { documento }]] of Object.entries(documentos)) {
        const aberto = await recusa(abrirDocumento(leitor.em(HOJE), { projetoId: ria.id, documentoId: documento.id }));
        if (aberto === "SEM ERRO") alcancados.push(nome);
        if ((await consultarEm(dele)).liberacoes.some((liberacao) => liberacao.id === id)) informados.push(nome);
      }
      expect(alcancados).toEqual(esperados);
      expect(informados).toEqual(esperados);
      await remover(id);
    }
  });

  it("soma só os estados escolhidos ao que o papel já mostra", async () => {
    const documento = await gravar("F001", pastas.plantas, { estados: ["ARQUIVADO", "PUBLICADO", "COMPARTILHADO", "WIP"] });
    const estados = async (pessoa: Pessoa) =>
      (await abrirDocumento(pessoa.em(HOJE), { projetoId: ria.id, documentoId: documento.documento.id })).revisoes.map(
        ({ estado }) => estado,
      );
    expect(await estados(leitor)).toEqual(["PUBLICADO"]);
    await liberar({ ...emPlantas(), para: doMembro(leitor), estados: ["COMPARTILHADO"] });
    expect(await estados(leitor)).toEqual(["COMPARTILHADO", "PUBLICADO"]);
    await liberar({ ...emPlantas(), para: doMembro(leitor), estados: ["WIP"] });
    expect(await estados(leitor)).toEqual(["WIP", "COMPARTILHADO", "PUBLICADO"]);
    expect(await estados(obra)).toEqual(["PUBLICADO"]);
  });

  it("vale até o fim do último dia em Brasília; vencida, continua na lista até ser removida", async () => {
    const documento = await gravar("F001", pastas.plantas);
    const id = await liberar({ ...emPlantas(), ultimoDia: "2027-01-15" });
    const [ultimoInstante, depois] = [new Date("2027-01-16T02:59:59.999Z"), new Date("2027-01-16T03:00:00.000Z")];
    const naLista = async (agora: Date) =>
      (await consultarEm(emPlantas(), agora)).liberacoes.map((liberacao) => [
        liberacao.id,
        liberacao.ultimoDia,
        liberacao.situacao,
        liberacao.allowedActions.remover.permitida,
      ]);
    expect([await alcanca(edu, documento, ultimoInstante), await naLista(ultimoInstante)]).toEqual([
      true,
      [[id, "2027-01-15", "VALIDA", true]],
    ]);
    expect([await alcanca(edu, documento, depois), await naLista(depois)]).toEqual([
      false,
      [[id, "2027-01-15", "VENCIDA", true]],
    ]);
    const { eventos } = await eventosDe(() => remover(id, ria.coordenador, depois));
    expect(eventos).toMatchObject([{ tipo: "ACESSO_REMOVIDO", alvo_id: id }]);
    expect(await naLista(depois)).toEqual([]);
  });

  it("se o registro do evento falhar, nada fica gravado", async () => {
    const id = await liberar(emPlantas());
    const caindo: IUnitOfWork = {
      run: (fn) =>
        unitOfWork.run((repositorios) =>
          fn({
            ...repositorios,
            eventos: { ...repositorios.eventos, registrar: () => Promise.reject(new Error("caiu")) },
          } satisfies Repositorios),
        ),
    };
    const contexto = { ...ria.coordenador.em(HOJE), unitOfWork: caindo };
    const antes = await fotografar();
    const nova = { ...lugar(), para: doMembro(leitor), estados: ["WIP"], ultimoDia: null };
    await expect(liberarAcesso(contexto, nova)).rejects.toThrow("caiu");
    await expect(removerAcesso(contexto, { projetoId: ria.id, liberacaoId: id })).rejects.toThrow("caiu");
    expect(await fotografar()).toEqual(antes);
  });
});

describe("quem sai, muda de equipe ou perde a equipe (C60)", () => {
  it("removido e convidado de novo, não recupera a liberação, e ela não reaparece para a coordenação", async () => {
    const documento = await gravar("F001", pastas.plantas);
    await liberar({ ...emPlantas(), para: doMembro(leitor) });
    expect(await alcanca(leitor, documento)).toBe(true);

    await removerMembro(ria.coordenador.em(HOJE), { projetoId: ria.id, membroId: leitor.membroId });
    expect((await consultarEm(emPlantas())).liberacoes).toEqual([]);

    await cenario.convidar(ria, leitor.email, "LEITOR", null, HOJE);
    const devolta = await cenario.membroId(ria, leitor);
    expect(devolta).not.toBe(leitor.membroId);
    expect(await alcanca(leitor, documento)).toBe(false);
    const { liberacoes, destinatarios } = await consultarEm(emPlantas());
    expect(liberacoes).toEqual([]);
    expect(destinatarios.filter(({ nome }) => nome === "leitor").map(({ id }) => id)).toEqual([devolta]);

    // A antiga não impede uma nova.
    await liberar({ ...emPlantas(), para: { tipo: "MEMBRO", id: devolta } });
    expect(await alcanca(leitor, documento)).toBe(true);
  });

  it("trocar de equipe perde a da antiga e ganha a da nova", async () => {
    const documento = await gravar("F001", pastas.plantas, { disciplina: "ARQ" });
    const doHidraulico = (await cenario.equipe(ria, "Hidráulica", ["HID"])).id;
    await liberar(emPlantas());
    const passarPara = (equipeId: string) =>
      alterarMembro(ria.coordenador.em(HOJE), { projetoId: ria.id, membroId: edu.membroId, papel: "PROJETISTA", equipeId });
    await passarPara(doHidraulico);
    expect([await alcanca(edu, documento), await alcanca(eva, documento)]).toEqual([false, true]);
    await passarPara(equipes.estrutura);
    expect(await alcanca(edu, documento)).toBe(true);
  });

  it("a de uma equipe excluída some da consulta, não alcança ninguém e não passa a uma nova de mesmo nome", async () => {
    const documento = await gravar("F001", pastas.plantas);
    const provisoria = (await cenario.equipe(ria, "Provisória", ["ELE"])).id;
    const id = await liberar({ ...emPlantas(), para: daEquipe(provisoria) });
    await excluirEquipe(ria.coordenador.em(HOJE), { projetoId: ria.id, equipeId: provisoria });

    const { liberacoes, destinatarios } = await consultarEm(emPlantas());
    expect(liberacoes).toEqual([]);
    expect(destinatarios.map(({ id: possivel }) => possivel)).not.toContain(provisoria);
    expect(await recusa(liberar({ para: daEquipe(provisoria) }))).toEqual(INEXISTENTE);

    const nova = (await cenario.equipe(ria, "Provisória", ["ELE"])).id;
    const fabio = await cenario.membro(ria, "fabio", "PROJETISTA", nova);
    expect(await alcanca(fabio, documento)).toBe(false);
    // Quem estava com o painel aberto ainda pode removê-la.
    await remover(id);
    expect(await liberacaoGravada(id)).toMatchObject({ encerrada_em: HOJE });
  });
});

describe("a liberação só deixa ver e baixar (C60)", () => {
  it("não dá direito a enviar, organizar, mover, liberar nem ver versões internas", async () => {
    const { documento, arquivos } = await gravar("F001", pastas.plantas);
    await liberar({ ...NA_DISCIPLINA, estados: ["WIP", "COMPARTILHADO"] });
    await liberar({ ...NA_DISCIPLINA, para: doMembro(leitor), estados: ["WIP", "COMPARTILHADO"] });
    const antes = await fotografar();
    const comum = { projetoId: ria.id };
    const nome = "RIA-ARQ-EX-PL-F001-R00.pdf";

    for (const pessoa of [edu, leitor]) {
      const contexto = pessoa.em(HOJE);
      const pasta = { ...comum, pastaId: pastas.plantas };
      for (const acao of [
        iniciarEnvio(comArquivos(pessoa), { ...comum, arquivo: arquivoCom(nome) }),
        criarSubpasta(contexto, { ...comum, disciplinaId: ria.disciplinas.ARQ, fase: "EXECUTIVO", maeId: null, nome: "Nova" }),
        renomearSubpasta(contexto, { ...pasta, nome: "Outra" }),
        moverSubpasta(contexto, { ...pasta, destinoId: null }),
        excluirSubpasta(contexto, pasta),
        moverDocumento(contexto, { ...comum, documentoId: documento.id, destinoId: null }),
        liberar({ por: pessoa }),
        consultarEm({}, HOJE, pessoa),
      ]) {
        expect(await recusa(acao)).toMatchObject({ codigo: "NEGADO" });
      }
      const aberto = await abrirDocumento(contexto, { ...comum, documentoId: documento.id });
      expect(aberto.revisoes).toMatchObject([{ estado: "WIP", versoesInternas: null }]);
      const [versaoAnterior, atual] = arquivos;
      expect(aberto.revisoes[0].arquivos.map(({ id }) => id)).toEqual([atual.id]);
      expect(await recusa(emitirDownload(comArquivos(pessoa), { ...comum, arquivoId: versaoAnterior.id }))).toEqual(INEXISTENTE);
      const { linhas, allowedActions } = await listarDocumentos(contexto, comum);
      expect(linhas).toMatchObject([
        { allowedActions: { enviarRevisao: { permitida: false }, mover: { permitida: false } } },
      ]);
      // Edu envia, mas só da própria disciplina.
      expect(allowedActions.enviar.permitida).toBe(pessoa === edu);
    }
    const conferidas = await conferirLote(comArquivos(edu), { ...comum, arquivos: [{ nome, tamanho: 1 }] });
    expect(JSON.stringify(conferidas)).toContain("é de outra equipe");
    expect(await fotografar()).toEqual(antes);
  });
});

describe("o que é recusado", () => {
  it("lugar, destinatário, estados e prazo que não valem, sem gravar nada", async () => {
    const ipe = await cenario.projeto("IPE");
    const doIpe = {
      equipe: (await cenario.equipe(ipe, "Estrutura", ["EST"])).id,
      membro: await cenario.membroId(ipe, ipe.coordenador),
      pasta: (
        await criarSubpasta(ipe.coordenador.em(), {
          projetoId: ipe.id,
          disciplinaId: ipe.disciplinas.ARQ,
          fase: "EXECUTIVO",
          maeId: null,
          nome: "Do IPE",
        })
      ).pastaId,
    };
    const excluida = await criar("Excluída");
    await excluirSubpasta(ria.coordenador.em(), { projetoId: ria.id, pastaId: excluida });
    const [doEst, noAnteprojeto] = [await criar("De EST", null, "EST"), await criar("Do anteprojeto", null, "ARQ", "ANTEPROJETO")];
    const saiu = await cenario.membro(ria, "saiu");
    await removerMembro(ria.coordenador.em(), { projetoId: ria.id, membroId: saiu.membroId });
    const antes = await fotografar();

    const lugares: [Onde, string, string?][] = [
      // Desmarcada nas disciplinas novas.
      [{ fase: "LEGAL" }, "INVALIDO", "fase"],
      [{ fase: "OUTRA" }, "INVALIDO", "fase"],
      [{ fase: "" }, "INVALIDO", "fase"],
      [{ pastaId: doEst }, "INVALIDO", "pastaId"],
      [{ pastaId: noAnteprojeto }, "INVALIDO", "pastaId"],
      [{ fase: null, pastaId: pastas.plantas }, "INVALIDO", "pastaId"],
      ...[excluida, doIpe.pasta, randomUUID(), "x", "", `${pastas.plantas}\u0000`].map(
        (pastaId): [Onde, string] => [{ pastaId }, "NAO_ENCONTRADO"],
      ),
      [{ disciplina: "NENHUMA" }, "NAO_ENCONTRADO"],
    ];
    const recusado = (codigo: string, campo?: string) =>
      codigo === "NAO_ENCONTRADO" ? INEXISTENTE : { codigo, mensagem: expect.any(String), campo };
    for (const [onde, codigo, campo] of lugares) {
      for (const acao of [liberar(onde), consultarEm(onde)]) {
        expect(await recusa(acao), JSON.stringify(onde)).toEqual(recusado(codigo, campo));
      }
    }
    const daIpe = { ...lugar(), disciplinaId: ipe.disciplinas.ARQ };
    expect(await recusa(consultarAcesso(ria.coordenador.em(HOJE), daIpe))).toEqual(INEXISTENTE);
    for (const para of [
      daEquipe(doIpe.equipe),
      daEquipe(randomUUID()),
      daEquipe(leitor.membroId),
      daEquipe("x\u0000"),
      { tipo: "MEMBRO", id: doIpe.membro },
      { tipo: "MEMBRO", id: equipes.estrutura },
      // O da conta, e não o do vínculo.
      { tipo: "MEMBRO", id: leitor.usuario.id },
      doMembro(saiu),
    ] as const) {
      expect(await recusa(liberar({ para }))).toEqual(INEXISTENTE);
    }
    for (const estados of [[], ["PUBLICADO"], ["WIP", "ARQUIVADO"]]) {
      expect(await recusa(liberar({ estados }))).toEqual(recusado("INVALIDO", "estados"));
    }
    for (const ultimoDia of ["2027-01-11", "", "2027-02-30", "x"]) {
      expect(await recusa(liberar({ ultimoDia }))).toEqual(recusado("INVALIDO", "ultimoDia"));
    }
    expect(await fotografar()).toEqual(antes);
  });

  it("a repetida é CONFLITO; outro estado, lugar ou destinatário não é repetição", async () => {
    const id = await liberar({ ...emPlantas(), ultimoDia: "2027-01-15" });
    const antes = await fotografar();
    for (const ultimoDia of ["2027-01-15", null]) {
      expect(await recusa(liberar({ ...emPlantas(), ultimoDia }))).toEqual({
        codigo: "CONFLITO",
        campo: "para",
        mensagem: expect.stringMatching(/remova a atual/),
      });
    }
    expect(await fotografar()).toEqual(antes);

    await liberar({ ...emPlantas(), estados: ["COMPARTILHADO"] });
    await liberar({ ...emPlantas(), para: doMembro(edu) });
    await liberar({ pastaId: pastas.terreo });
    // Depois de removida ou de vencida, pode ser feita de novo.
    await remover(id);
    const comPrazo = await liberar({ ...emPlantas(), ultimoDia: "2027-01-15" });
    const nova = await liberar({ ...emPlantas(), agora: new Date("2027-01-16T03:00:00Z") });
    expect(nova).not.toBe(comPrazo);
  });

  it("remover: a já encerrada, a de outro projeto e a que não existe são iguais", async () => {
    const id = await liberar(emPlantas());
    await remover(id);
    const naExcluida = await liberar({ pastaId: pastas.cortes });
    await excluirSubpasta(ria.coordenador.em(HOJE), { projetoId: ria.id, pastaId: pastas.cortes });
    const ipe = await cenario.projeto("IPE");
    const paraIpe = { ...lugar(), projetoId: ipe.id, disciplinaId: ipe.disciplinas.ARQ };
    const { liberacaoId: doIpe } = await liberarAcesso(ipe.coordenador.em(HOJE), {
      ...paraIpe,
      para: { tipo: "MEMBRO", id: await cenario.membroId(ipe, ipe.coordenador) },
      estados: ["WIP"],
      ultimoDia: null,
    });
    const antes = await fotografar();
    for (const liberacaoId of [id, naExcluida, doIpe, randomUUID(), "x", "", "\u0000"]) {
      expect(await recusa(remover(liberacaoId)), liberacaoId).toEqual(INEXISTENTE);
    }
    expect(await fotografar()).toEqual(antes);
  });
});

describe("consultar", () => {
  const TUDO = ["WIP", "COMPARTILHADO", "PUBLICADO", "ARQUIVADO"];
  const SEM_WIP_NEM_ARQUIVADO = ["COMPARTILHADO", "PUBLICADO"];

  it("devolve exatamente o que a tela mostra, com a origem das herdadas e sem dado interno", async () => {
    const naPasta = await liberar({ ...emPlantas(), ultimoDia: "2027-01-15" });
    const naFase = await liberar({ para: doMembro(edu), estados: ["COMPARTILHADO"] });
    const naDisciplina = await liberar({ ...NA_DISCIPLINA, para: doMembro(leitor), estados: ["WIP", "COMPARTILHADO"] });
    const noTerreo = await liberar({ pastaId: pastas.terreo, para: doMembro(obra) });
    await liberar({ pastaId: pastas.cortes });
    const antes = await fotografar();

    const equipe = (id: string, nome: string) => ({ tipo: "EQUIPE", id, nome, papel: null, equipe: null, email: null });
    const pessoa = (id: string, nome: string, papel: string, daEquipeDe: string | null = null) => ({
      tipo: "MEMBRO",
      id,
      nome,
      papel,
      equipe: daEquipeDe,
      email: null,
    });
    const estrutura = equipe(equipes.estrutura, "Estrutura");
    const umLeitor = pessoa(leitor.membroId, "leitor", "Leitor");
    const umEdu = pessoa(edu.membroId, "edu", "Projetista", "Estrutura");
    const umaObra = pessoa(obra.membroId, "obra", "Obra");
    const allowedActions = { remover: { permitida: true, motivoDoBloqueio: null } };
    const comum = { ultimoDia: null, situacao: "VALIDA", allowedActions };
    const daDisciplina = { ...comum, id: naDisciplina, para: umLeitor, estados: ["WIP", "COMPARTILHADO"] };
    const daFase = { ...comum, id: naFase, para: umEdu, estados: ["COMPARTILHADO"] };
    const daPasta = { ...comum, id: naPasta, para: estrutura, estados: ["WIP"], ultimoDia: "2027-01-15" };
    const peloPapel = [
      { quem: "COORDENACAO", equipe: null, estados: TUDO, soNasFases: null },
      { quem: "EQUIPE", equipe: "Arquitetura", estados: TUDO, soNasFases: null },
      { quem: "OUTRAS_EQUIPES", equipe: null, estados: SEM_WIP_NEM_ARQUIVADO, soNasFases: null },
      { quem: "LEITORES", equipe: null, estados: ["PUBLICADO"], soNasFases: null },
    ];
    const daObra = { quem: "OBRA", equipe: null, estados: ["PUBLICADO"], soNasFases: null };
    const daDisciplinaHerdada = { ...daDisciplina, herdadaDe: { nivel: "DISCIPLINA", nome: "Arquitetura" } };
    const daFaseHerdada = { ...daFase, herdadaDe: { nivel: "FASE", nome: "Executivo" } };

    const { destinatarios, ...noFundo } = await consultarEm({ pastaId: pastas.terreo });
    expect(destinatarios).toEqual([
      equipe(equipes.arquitetura, "Arquitetura"),
      estrutura,
      pessoa(ana.membroId, "ana", "Projetista", "Arquitetura"),
      pessoa(await cenario.membroId(ria, ria.coordenador), "coord-ria", "Coordenador"),
      umEdu,
      pessoa(eva.membroId, "eva", "Projetista", "Estrutura"),
      umLeitor,
      umaObra,
    ]);
    const herdadas = noFundo.liberacoes.slice(1).toSorted((uma, outra) => uma.id.localeCompare(outra.id));
    expect({ ...noFundo, liberacoes: [noFundo.liberacoes[0], ...herdadas] }).toEqual({
      peloPapel: [...peloPapel, daObra],
      liberacoes: [
        { ...comum, id: noTerreo, para: umaObra, estados: ["WIP"], herdadaDe: null },
        ...[daDisciplinaHerdada, daFaseHerdada, { ...daPasta, herdadaDe: { nivel: "SUBPASTA", nome: "Plantas" } }].toSorted(
          (uma, outra) => uma.id.localeCompare(outra.id),
        ),
      ],
    });

    const naTelaDaDisciplina = await consultarEm(NA_DISCIPLINA);
    expect(naTelaDaDisciplina.liberacoes).toEqual([{ ...daDisciplina, herdadaDe: null }]);
    expect(naTelaDaDisciplina.peloPapel).toEqual([...peloPapel, { ...daObra, soNasFases: ["Executivo"] }]);
    const noAnteprojeto = await consultarEm({ fase: "ANTEPROJETO" });
    expect(noAnteprojeto.liberacoes).toEqual([daDisciplinaHerdada]);
    expect(noAnteprojeto.peloPapel).toEqual([...peloPapel, { ...daObra, estados: [] }]);
    const semEquipe = await consultarEm({ disciplina: "PAI" });
    expect(semEquipe.peloPapel.map(({ quem }) => quem)).toEqual(["COORDENACAO", "OUTRAS_EQUIPES", "LEITORES", "OBRA"]);

    const texto = JSON.stringify([destinatarios, noFundo, naTelaDaDisciplina]);
    const internos = [ana, edu, leitor, ria.coordenador].map(({ usuario }) => usuario.id);
    expect([...internos, "@", "liberadaPor", "criadaEm"].filter((sinal) => texto.includes(sinal))).toEqual([]);
    expect(await fotografar()).toEqual(antes);
  });

  it("o que diz de cada papel é o que uma pessoa dele vê de fato", async () => {
    const DE: Record<string, Pessoa> = { COORDENACAO: ria.coordenador, EQUIPE: ana, OUTRAS_EQUIPES: edu, LEITORES: leitor, OBRA: obra };
    const estados: EstadoDaRevisao[] = ["ARQUIVADO", "PUBLICADO", "COMPARTILHADO", "WIP"];
    for (const [fase, pastaId] of [["EXECUTIVO", pastas.plantas], ["ANTEPROJETO", null]] as const) {
      const { documento } = await gravar("F001", pastaId, { fase, estados });
      for (const { quem, estados: informados } of (await consultarEm({ fase, pastaId })).peloPapel) {
        const aberto = await abrirDocumento(DE[quem].em(HOJE), { projetoId: ria.id, documentoId: documento.id }).catch(() => null);
        expect(aberto?.revisoes.map(({ estado }) => estado) ?? [], `${quem}, ${fase}`).toEqual(informados);
      }
    }
  });

  it("o e-mail só aparece para distinguir quem tem o mesmo nome, papel e equipe", async () => {
    const chamar = (pessoa: Pessoa, nome: string) => alterarPerfil(pessoa.em(), { nome });
    await chamar(edu, "João Lima");
    await chamar(eva, "joão  LIMA");
    await chamar(ana, "João Lima");
    await chamar(leitor, "João Lima");
    const { destinatarios } = await consultarEm();
    const porId = Object.fromEntries(destinatarios.map(({ id, email }) => [id, email]));
    expect([edu, eva, ana, leitor, obra].map(({ membroId }) => porId[membroId])).toEqual([edu.email, eva.email, null, null, null]);
  });
});

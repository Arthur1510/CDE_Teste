import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { ESTADOS, type EstadoDaRevisao } from "@/core/domain/documento";
import { ErroDeDominio, naoEncontrado } from "@/core/domain/erros";
import type { Fase } from "@/core/domain/fase";
import type { LiberacaoPasta } from "@/core/domain/liberacao-pasta";
import type { IUnitOfWork, Repositorios } from "@/core/ports/unit-of-work";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import type { PessoaAfetada } from "@/core/use-cases/informar-mudanca-de-acesso";
import { listarDocumentos, type PastaDeDocumentos } from "@/core/use-cases/listar-documentos";
import { moverDocumento } from "@/core/use-cases/mover-documento";
import { criarSubpasta, excluirSubpasta, moverSubpasta, renomearSubpasta } from "@/core/use-cases/organizar-subpastas";
import { AGORA, diasDepois, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { gravarDocumento, type DocumentoAGravar } from "./apoio/documentos";

const { consultar, fotografar, unitOfWork, cenario } = usarBancoDeTeste();

const INEXISTENTE = naoEncontrado().dados;
const NINGUEM = { ganham: [], perdem: [] };
/** As mudanças acontecem depois do preparo, para que a data gravada seja a delas. */
const HOJE = diasDepois(2);

type Membro = Pessoa & { membroId: string };
let ria: MontagemDeProjeto;
let ana: Membro;
let edu: Membro;
let eva: Membro;
let obra: Membro;
let leitor: Membro;
let equipes: Record<"arquitetura" | "estrutura", string>;
let todos: Record<string, Pessoa>;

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
  todos = { "coord-ria": ria.coordenador, ana, edu, eva, obra, leitor };
});

interface Lugar {
  readonly disciplina?: string;
  readonly fase?: Fase;
  readonly maeId?: string | null;
}

const criar = async (nome: string, { disciplina = "ARQ", fase = "EXECUTIVO", maeId = null }: Lugar = {}, pessoa: Pessoa = ria.coordenador) =>
  (await criarSubpasta(pessoa.em(HOJE), { projetoId: ria.id, disciplinaId: ria.disciplinas[disciplina], fase, maeId, nome })).pastaId;
const renomear = (pessoa: Pessoa, pastaId: string, nome: string) =>
  renomearSubpasta(pessoa.em(HOJE), { projetoId: ria.id, pastaId, nome });
const moverPasta = (pessoa: Pessoa, pastaId: string, destinoId: string | null) =>
  moverSubpasta(pessoa.em(HOJE), { projetoId: ria.id, pastaId, destinoId });
const excluir = (pessoa: Pessoa, pastaId: string) => excluirSubpasta(pessoa.em(HOJE), { projetoId: ria.id, pastaId });
const mover = (pessoa: Pessoa, documentoId: string, destinoId: string | null) =>
  moverDocumento(pessoa.em(HOJE), { projetoId: ria.id, documentoId, destinoId });

/** De Arquitetura, no executivo. */
const gravar = async (dados: Partial<DocumentoAGravar> & Pick<DocumentoAGravar, "chavePrancha" | "revisoes">) =>
  (
    await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      autorId: ana.usuario.id,
      ...dados,
    })
  ).documento.id;

const EQUIPE_ESTRUTURA = () => ({ tipo: "EQUIPE", id: equipes.estrutura }) as const;
const para = ({ membroId }: Membro) => ({ tipo: "MEMBRO", id: membroId }) as const;

async function liberar(mudanca: Partial<LiberacaoPasta>): Promise<string> {
  const id = randomUUID();
  await unitOfWork.run(({ projetos }) =>
    projetos.salvarLiberacao({
      id,
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      fase: "EXECUTIVO",
      pastaId: null,
      para: EQUIPE_ESTRUTURA(),
      estados: ["WIP"],
      validoAte: null,
      liberadaPor: ria.coordenador.usuario.id,
      criadaEm: AGORA,
      encerradaEm: null,
      ...mudanca,
    }),
  );
  return id;
}

const recusa = async (acao: Promise<unknown>) =>
  acao.then(
    () => "SEM ERRO",
    (erro: unknown) => (erro instanceof ErroDeDominio ? erro.dados : erro),
  );

const eventosDesde = (ultimo: number) =>
  consultar<{ id: number }>(
    `SELECT id, tipo, projeto_id AS projeto, ator_usuario_id AS quem, alvo_tipo, alvo_id, antes, depois, ocorrido_em AS quando
     FROM cde.evento WHERE id > $1 ORDER BY id`,
    [ultimo],
  );
async function eventosDe<T>(acao: () => Promise<T>) {
  const [{ ultimo }] = await consultar<{ ultimo: number }>("SELECT coalesce(max(id), 0)::int AS ultimo FROM cde.evento");
  const resposta = await acao();
  const eventos = (await eventosDesde(ultimo)).map((evento) => ({ ...evento, id: undefined }));
  return { resposta, eventos };
}
const eventoDaPasta = (tipo: string, id: string, antes: unknown, depois: unknown, quem: Pessoa = ana) => ({
  id: undefined,
  tipo,
  projeto: ria.id,
  quem: quem.usuario.id,
  alvo_tipo: "PASTA",
  alvo_id: id,
  antes,
  depois,
  quando: HOJE,
});
const pastaGravada = async (id: string) =>
  (await consultar("SELECT nome, mae_id, excluida_em FROM cde.pasta WHERE id = $1", [id]))[0];

describe("cada mudança em uma subpasta grava um evento (C58)", () => {
  const dados = (nome: string, maeId: string | null = null) => ({
    disciplinaId: ria.disciplinas.ARQ,
    fase: "EXECUTIVO",
    maeId,
    nome,
  });

  it("criar, na fase e dentro de outra, e responder só o `id`", async () => {
    const { resposta, eventos } = await eventosDe(() =>
      criarSubpasta(ana.em(HOJE), { projetoId: ria.id, ...dados("  Plantas  baixas ") }),
    );
    expect(resposta).toEqual({ pastaId: expect.any(String) });
    expect(eventos).toEqual([eventoDaPasta("PASTA_CRIADA", resposta.pastaId, null, dados("Plantas baixas"))]);
    expect(await pastaGravada(resposta.pastaId)).toEqual({ nome: "Plantas baixas", mae_id: null, excluida_em: null });

    const dentro = await eventosDe(() => criar("Térreo", { maeId: resposta.pastaId }, ana));
    expect(dentro.eventos).toEqual([
      eventoDaPasta("PASTA_CRIADA", dentro.resposta, null, dados("Térreo", resposta.pastaId)),
    ]);
    expect(await pastaGravada(dentro.resposta)).toMatchObject({ mae_id: resposta.pastaId });
  });

  it("renomear", async () => {
    const id = await criar("Plantas");
    const { resposta, eventos } = await eventosDe(() => renomear(ana, id, " Cortes "));
    expect(resposta).toBeUndefined();
    expect(eventos).toEqual([eventoDaPasta("PASTA_RENOMEADA", id, dados("Plantas"), dados("Cortes"))]);
    expect(await pastaGravada(id)).toEqual({ nome: "Cortes", mae_id: null, excluida_em: null });
  });

  it("mover", async () => {
    const [plantas, torre] = [await criar("Plantas"), await criar("Torre")];
    const dentro = await eventosDe(() => moverPasta(ana, plantas, torre));
    expect(dentro.eventos).toEqual([eventoDaPasta("PASTA_MOVIDA", plantas, dados("Plantas"), dados("Plantas", torre))]);
    expect(await pastaGravada(plantas)).toEqual({ nome: "Plantas", mae_id: torre, excluida_em: null });

    const fora = await eventosDe(() => moverPasta(ana, plantas, null));
    expect(fora.eventos).toEqual([eventoDaPasta("PASTA_MOVIDA", plantas, dados("Plantas", torre), dados("Plantas"))]);
    expect(await pastaGravada(plantas)).toMatchObject({ mae_id: null });
  });

  it("excluir encerra as liberações dela, vencidas inclusive, e nenhuma outra, em um só evento", async () => {
    const [plantas, cortes] = [await criar("Plantas"), await criar("Cortes")];
    const dela = [
      await liberar({ pastaId: plantas }),
      await liberar({ pastaId: plantas, para: para(leitor), validoAte: AGORA }),
    ];
    const antiga = await liberar({ pastaId: plantas, para: para(obra), encerradaEm: AGORA });
    const outras = [await liberar({ pastaId: cortes }), await liberar({}), await liberar({ fase: null })];

    const { resposta, eventos } = await eventosDe(() => excluir(ana, plantas));
    expect(resposta).toBeUndefined();
    expect(eventos).toHaveLength(1);
    const { antes, ...evento } = eventos[0] as unknown as { antes: { liberacoesEncerradas: string[] } };
    expect({ ...evento, antes: null }).toEqual(eventoDaPasta("PASTA_EXCLUIDA", plantas, null, null));
    expect(antes).toEqual({ ...dados("Plantas"), liberacoesEncerradas: expect.any(Array) });
    expect(antes.liberacoesEncerradas.toSorted()).toEqual(dela.toSorted());

    expect(await pastaGravada(plantas)).toEqual({ nome: "Plantas", mae_id: null, excluida_em: HOJE });
    const encerradas = await consultar<{ id: string; quando: Date }>(
      "SELECT id, encerrada_em AS quando FROM cde.liberacao_pasta WHERE encerrada_em IS NOT NULL",
    );
    expect(new Map(encerradas.map(({ id, quando }) => [id, quando]))).toEqual(
      new Map([...dela.map((id) => [id, HOJE] as const), [antiga, AGORA]]),
    );
    const abertas = await unitOfWork.run(({ projetos }) => projetos.liberacoes(ria.id));
    expect(abertas.map(({ id }) => id).toSorted()).toEqual(outras.toSorted());
  });

  it("sem mudança efetiva, nada é gravado", async () => {
    const torre = await criar("Torre");
    const plantas = await criar("Plantas", { maeId: torre });
    const documentoId = await gravar({ chavePrancha: "F001", pastaId: plantas, revisoes: [{ estado: "WIP" }] });
    const antes = await fotografar();
    await renomear(ana, plantas, " Plantas ");
    expect(await moverPasta(ana, plantas, torre)).toEqual(NINGUEM);
    expect(await moverPasta(ana, torre, null)).toEqual(NINGUEM);
    expect(await mover(ana, documentoId, plantas)).toEqual(NINGUEM);
    expect(await fotografar()).toEqual(antes);
  });

  it("se o registro do evento falhar, nada fica gravado", async () => {
    const [plantas, torre] = [await criar("Plantas"), await criar("Torre")];
    await liberar({ pastaId: plantas });
    const documentoId = await gravar({ chavePrancha: "F001", revisoes: [{ estado: "WIP" }] });
    const caindo: IUnitOfWork = {
      run: (fn) =>
        unitOfWork.run((repositorios) =>
          fn({
            ...repositorios,
            eventos: { ...repositorios.eventos, registrar: () => Promise.reject(new Error("caiu")) },
          } satisfies Repositorios),
        ),
    };
    const contexto = { ...ana.em(HOJE), unitOfWork: caindo };
    const antes = await fotografar();
    for (const acao of [
      () => criarSubpasta(contexto, { projetoId: ria.id, ...dados("Nova") }),
      () => renomearSubpasta(contexto, { projetoId: ria.id, pastaId: plantas, nome: "Outra" }),
      () => moverSubpasta(contexto, { projetoId: ria.id, pastaId: plantas, destinoId: torre }),
      () => excluirSubpasta(contexto, { projetoId: ria.id, pastaId: plantas }),
      () => moverDocumento(contexto, { projetoId: ria.id, documentoId, destinoId: plantas }),
    ]) {
      await expect(acao()).rejects.toThrow("caiu");
    }
    expect(await fotografar()).toEqual(antes);
  });
});

describe("o que impede a mudança", () => {
  it("só se exclui sem subpastas e sem documentos, contando os que ninguém vê", async () => {
    const mae = await criar("Mãe");
    const filha = await criar("Filha", { maeId: mae });
    const comDocumento = await criar("Com documento");
    const comOculto = await criar("Com oculto");
    await gravar({ chavePrancha: "F001", pastaId: comDocumento, revisoes: [{ estado: "ARQUIVADO" }] });
    // Sem nenhuma revisão, ele não aparece para ninguém, nem para a coordenação.
    await gravar({ chavePrancha: "F002", pastaId: comOculto, revisoes: [] });
    await liberar({ pastaId: comOculto });

    const antes = await fotografar();
    for (const [pastaId, motivo] of [[mae, /subpastas/], [comDocumento, /documentos/], [comOculto, /documentos/]] as const) {
      for (const pessoa of [ana, ria.coordenador]) {
        expect(await recusa(excluir(pessoa, pastaId))).toEqual({
          codigo: "CONFLITO",
          mensagem: expect.stringMatching(motivo),
        });
      }
    }
    expect(await fotografar()).toEqual(antes);

    await excluir(ana, filha);
    await excluir(ana, mae);
    expect(await pastaGravada(mae)).toMatchObject({ excluida_em: HOJE });
    // O nome fica livre, e a excluída é inexistente para tudo.
    await criar("Mãe");
    for (const acao of [excluir(ana, mae), renomear(ana, mae, "X"), moverPasta(ana, mae, null), criar("X", { maeId: mae }, ana)]) {
      expect(await recusa(acao)).toEqual(INEXISTENTE);
    }
  });

  it("nome repetido, nível demais, entrar em si mesma e fase não prevista", async () => {
    const plantas = await criar("Plantas");
    const cortes = await criar("Cortes");
    const niveis = [plantas];
    for (const nome of ["2", "3", "4", "5"]) niveis.push(await criar(nome, { maeId: niveis.at(-1) }));
    const documentoId = await gravar({ chavePrancha: "F001", revisoes: [{ estado: "WIP" }] });
    const [doEst, doAnteprojeto] = [
      await criar("De EST", { disciplina: "EST" }),
      await criar("De anteprojeto", { fase: "ANTEPROJETO" }),
    ];

    const antes = await fotografar();
    const coordenador = ria.coordenador;
    for (const [acao, codigo, campo] of [
      [criar("PLANTAS"), "CONFLITO", "nome"],
      [renomear(coordenador, cortes, "plantas"), "CONFLITO", "nome"],
      [renomear(coordenador, cortes, " "), "INVALIDO", "nome"],
      [criar("6", { maeId: niveis[4] }), "INVALIDO", undefined],
      [moverPasta(coordenador, cortes, niveis[4]), "INVALIDO", "destino"],
      [moverPasta(coordenador, plantas, niveis[2]), "INVALIDO", "destino"],
      // Desmarcada nas disciplinas novas.
      [criar("Legal", { fase: "LEGAL" }), "INVALIDO", "fase"],
      [criar("Nenhuma", { fase: "OUTRA" as Fase }), "INVALIDO", "fase"],
      // Quem coordena vê todas: a recusa pode dizer o motivo.
      [moverPasta(coordenador, plantas, doEst), "INVALIDO", "destino"],
      [moverPasta(coordenador, plantas, doAnteprojeto), "INVALIDO", "destino"],
      [mover(coordenador, documentoId, doEst), "INVALIDO", "destino"],
      [mover(coordenador, documentoId, doAnteprojeto), "INVALIDO", "destino"],
    ] as const) {
      expect(await recusa(acao)).toEqual({ codigo, mensagem: expect.any(String), ...(campo && { campo }) });
    }
    expect(await fotografar()).toEqual(antes);
  });

  it("o destino que a pessoa não vê é inexistente, e o que ela vê em outra disciplina é recusado com o motivo", async () => {
    const [plantas, vazia] = [await criar("Plantas"), await criar("Vazia", { disciplina: "EST" })];
    const comPublicado = await criar("Fundações", { disciplina: "EST" });
    await gravar({
      chavePrancha: "EST-1",
      disciplinaId: ria.disciplinas.EST,
      pastaId: comPublicado,
      revisoes: [{ estado: "PUBLICADO" }],
    });
    const documentoId = await gravar({ chavePrancha: "F001", revisoes: [{ estado: "WIP" }] });
    const antes = await fotografar();
    for (const destinoId of [vazia, randomUUID(), "x", ""]) {
      expect(await recusa(mover(ana, documentoId, destinoId))).toEqual(INEXISTENTE);
      expect(await recusa(moverPasta(ana, plantas, destinoId))).toEqual(INEXISTENTE);
      expect(await recusa(criar("Nova", { maeId: destinoId }, ana))).toEqual(INEXISTENTE);
    }
    for (const acao of [mover(ana, documentoId, comPublicado), moverPasta(ana, plantas, comPublicado)]) {
      expect(await recusa(acao)).toMatchObject({ codigo: "INVALIDO", campo: "destino" });
    }
    expect(await fotografar()).toEqual(antes);
  });
});

describe("o que a lista oferece em cada lugar", () => {
  const listar = (pessoa: Pessoa, parametros: Record<string, string> = {}) =>
    listarDocumentos(pessoa.em(HOJE), { projetoId: ria.id, parametros });
  const emOrdem = (pastas: readonly PastaDeDocumentos[]): PastaDeDocumentos[] =>
    pastas.flatMap((pasta) => [pasta, ...emOrdem(pasta.pastas)]);
  /** Como `criarSubpasta, renomear, excluir: motivo`. As que não aparecem ficam de fora. */
  const oferecidas = ({ allowedActions }: PastaDeDocumentos) =>
    Object.entries(allowedActions)
      .filter(([, { permitida }]) => permitida)
      .map(([acao, { motivoDoBloqueio }]) => (motivoDoBloqueio ? `${acao}: ${motivoDoBloqueio}` : acao))
      .join(", ");
  const doLugar = async (pessoa: Pessoa, lugar: PastaDeDocumentos["lugar"]) =>
    oferecidas(
      emOrdem((await listar(pessoa)).arvore).find(
        (pasta) =>
          pasta.lugar.disciplinaId === lugar.disciplinaId &&
          pasta.lugar.fase === lugar.fase &&
          pasta.lugar.pastaId === lugar.pastaId,
      )!,
    );

  it("a equipe organiza, a coordenação também libera, e o bloqueio traz o motivo", async () => {
    const [vazia, soltos, comArquivada] = [await criar("Vazia"), await criar("Soltos"), await criar("Arquivadas")];
    const niveis = [await criar("1")];
    for (const nome of ["2", "3", "4", "5"]) niveis.push(await criar(nome, { maeId: niveis.at(-1) }));
    await gravar({ chavePrancha: "F001", pastaId: soltos, revisoes: [{ estado: "WIP" }] });
    // Não aparece em "Todos os documentos", mas ocupa a pasta.
    await gravar({ chavePrancha: "F002", pastaId: comArquivada, revisoes: [{ estado: "ARQUIVADO" }] });

    const disciplinaId = ria.disciplinas.ARQ;
    const naFase = { disciplinaId, fase: "EXECUTIVO" } as const;
    const OCUPADA = "Mova os documentos para outro lugar antes de excluir.";
    for (const [lugar, esperadas] of [
      [{ disciplinaId }, ""],
      [naFase, "criarSubpasta"],
      [{ ...naFase, pastaId: vazia }, "criarSubpasta, renomear, mover, excluir"],
      [{ ...naFase, pastaId: soltos }, `criarSubpasta, renomear, mover, excluir: ${OCUPADA}`],
      [{ ...naFase, pastaId: comArquivada }, `criarSubpasta, renomear, mover, excluir: ${OCUPADA}`],
      [{ ...naFase, pastaId: niveis[0] }, "criarSubpasta, renomear, mover, excluir: Mova ou exclua as subpastas antes de excluir."],
      [{ ...naFase, pastaId: niveis[4] }, "criarSubpasta: As subpastas vão até 5 níveis., renomear, mover, excluir"],
    ] as const) {
      expect(await doLugar(ana, lugar)).toBe(esperadas);
      expect(await doLugar(ria.coordenador, lugar)).toBe(esperadas ? `${esperadas}, liberarAcesso` : "liberarAcesso");
    }
    expect(await recusa(excluir(ana, comArquivada))).toMatchObject({ codigo: "CONFLITO", mensagem: OCUPADA });
  });

  it("quem não organiza não recebe ação, motivo nem sinal de subpasta vazia ou oculta", async () => {
    const [comPublicado, oculta, vazia] = [await criar("Plantas"), await criar("Oculta"), await criar("Reservada")];
    let dentro = comPublicado;
    for (const nome of ["Secreta 2", "Secreta 3", "Secreta 4", "Secreta 5"]) dentro = await criar(nome, { maeId: dentro });
    await gravar({ chavePrancha: "F001", pastaId: comPublicado, revisoes: [{ estado: "PUBLICADO" }] });
    await gravar({ chavePrancha: "F002", pastaId: oculta, revisoes: [{ estado: "WIP" }] });
    await liberar({ pastaId: vazia, para: para(leitor) });
    for (const pessoa of [edu, obra, leitor]) {
      const consultas: Record<string, string>[] = [{}, { pasta: comPublicado }, { pasta: oculta }, { pasta: vazia }];
      for (const parametros of consultas) {
        const resposta = await listar(pessoa, parametros);
        const daArquitetura = emOrdem(resposta.arvore).filter(({ lugar }) => lugar.disciplinaId === ria.disciplinas.ARQ);
        expect(daArquitetura.map(({ nome }) => nome), pessoa.email).toEqual(["Arquitetura", "Executivo", "Plantas"]);
        for (const { allowedActions } of daArquitetura) {
          for (const estado of Object.values(allowedActions)) expect(estado).toEqual({ permitida: false, motivoDoBloqueio: null });
        }
        expect(resposta.destinosDaAberta).toEqual([]);
        expect(JSON.stringify(resposta)).not.toMatch(/Oculta|Reservada|Secreta|níveis|excluir\./);
        expect(JSON.stringify(resposta)).not.toContain(oculta);
        expect(JSON.stringify(resposta)).not.toContain(vazia);
      }
      expect(await listar(pessoa, { pasta: vazia })).toEqual(await listar(pessoa, { pasta: randomUUID() }));
    }
  });

  it("uma fase que reúne disciplinas não oferece nada; dentro dela, cada disciplina, sim", async () => {
    await unitOfWork.run(async ({ projetos }) =>
      projetos.salvarEstrutura({ ...(await projetos.estrutura(ria.id)), ordem: "FASE_DISCIPLINA" }),
    );
    const { arvore } = await listar(ria.coordenador);
    const executivo = arvore.find(({ chave }) => chave === "EXECUTIVO")!;
    expect(executivo.allowedActions).toEqual({});
    expect(executivo.pastas.map(oferecidas)).toEqual(executivo.pastas.map(() => "criarSubpasta, liberarAcesso"));
  });

  it("os destinos da subpasta aberta são exatamente os que o servidor aceita", async () => {
    const plantas = await criar("Plantas");
    const terreo = await criar("Térreo", { maeId: plantas });
    const cortes = await criar("Cortes");
    const homonima = await criar("Térreo", { maeId: cortes });
    const outras = [await criar("De EST", { disciplina: "EST" }), await criar("Do anteprojeto", { fase: "ANTEPROJETO" })];
    const vazia = await criar("Vazia");

    for (const pessoa of [ana, ria.coordenador]) {
      const { destinosDaAberta } = await listar(pessoa, { pasta: terreo });
      expect(new Set(destinosDaAberta)).toEqual(new Set([null, vazia, homonima]));
    }
    for (const recusado of [cortes, terreo, ...outras]) {
      expect(await recusa(moverPasta(ria.coordenador, terreo, recusado))).toMatchObject({ campo: "destino" });
    }
    for (const destino of [vazia, null, homonima]) await moverPasta(ana, terreo, destino);
    expect((await listar(ana, { disciplina: ria.disciplinas.ARQ, fase: "EXECUTIVO" })).destinosDaAberta).toEqual([]);
  });
});

/** O que cada pessoa vê de fato, pela tela do documento: `id` e estado de cada revisão. */
async function fotografarAcessos(documentos: readonly string[]) {
  const vistos: Record<string, Map<string, EstadoDaRevisao>> = {};
  for (const [nome, pessoa] of Object.entries(todos)) {
    vistos[nome] = new Map();
    for (const documentoId of documentos) {
      const aberto = await abrirDocumento(pessoa.em(HOJE), { projetoId: ria.id, documentoId }).catch((erro: unknown) => {
        if (erro instanceof ErroDeDominio && erro.codigo === "NAO_ENCONTRADO") return null;
        throw erro;
      });
      for (const { id, estado } of aberto?.revisoes ?? []) vistos[nome].set(id, estado);
    }
  }
  return vistos;
}
type Acessos = Awaited<ReturnType<typeof fotografarAcessos>>;

const EQUIPE_DE: Record<string, string | null> = { ana: "Arquitetura", edu: "Estrutura", eva: "Estrutura" };
/** Quem vê em `uns` o que não via em `outros`. */
const soEm = (uns: Acessos, outros: Acessos): PessoaAfetada[] =>
  Object.keys(uns)
    .toSorted()
    .flatMap((nome) => {
      const estados = ESTADOS.filter((estado) =>
        [...uns[nome]].some(([id, dela]) => dela === estado && !outros[nome].has(id)),
      );
      return estados.length > 0 ? [{ nome, equipe: EQUIPE_DE[nome] ?? null, estados }] : [];
    });

/** Compara a resposta com o que as consultas passam a mostrar a cada pessoa, sem nenhuma função de quem calcula. */
async function moverConferindo(documentos: readonly string[], acao: () => Promise<unknown>) {
  const antes = await fotografarAcessos(documentos);
  const resposta = await acao();
  const depois = await fotografarAcessos(documentos);
  expect(resposta).toEqual({ ganham: soEm(depois, antes), perdem: soEm(antes, depois) });
  return resposta;
}

const TODOS_OS_ESTADOS = ESTADOS.toReversed().map((estado) => ({ estado, versoes: [["PDF"], ["DWG"]] as const }));

describe("mover (C59)", () => {
  const pessoa = (nome: string, estados: readonly EstadoDaRevisao[]): PessoaAfetada => ({
    nome,
    equipe: EQUIPE_DE[nome] ?? null,
    estados,
  });

  it("leva o documento com todas as revisões: só o lugar muda, com um evento", async () => {
    const plantas = await criar("Plantas");
    const documentoId = await gravar({ chavePrancha: "F001", revisoes: TODOS_OS_ESTADOS });
    const outro = await gravar({ chavePrancha: "F002", revisoes: [{ estado: "WIP" }] });
    const antes = await fotografar();
    const linhaDe = (id: string) => consultar("SELECT * FROM cde.documento WHERE id = $1", [id]);
    const [[documento], [intocado]] = [await linhaDe(documentoId), await linhaDe(outro)];

    const { resposta, eventos } = await eventosDe(() => mover(ana, documentoId, plantas));
    expect(resposta).toEqual(NINGUEM);
    expect(eventos).toEqual([
      {
        ...eventoDaPasta("DOCUMENTO_MOVIDO", documentoId, { pastaId: null }, { pastaId: plantas }),
        alvo_tipo: "DOCUMENTO",
      },
    ]);
    expect(await linhaDe(documentoId)).toEqual([{ ...documento, pasta_id: plantas }]);
    expect(await linhaDe(outro)).toEqual([intocado]);
    const depois = await fotografar();
    const sem = (foto: Record<string, string[]>) => ({ ...foto, "cde.documento": null, "cde.evento": null });
    expect(sem(depois)).toEqual(sem(antes));

    const aberto = await abrirDocumento(ana.em(HOJE), { projetoId: ria.id, documentoId });
    expect(aberto.pastaId).toBe(plantas);
    expect(aberto.revisoes.map(({ estado }) => estado)).toEqual(ESTADOS);
  });

  it("leva a subpasta com o que está dentro: documentos e revisões ficam como estavam", async () => {
    const [plantas, torre] = [await criar("Plantas"), await criar("Torre")];
    const terreo = await criar("Térreo", { maeId: plantas });
    await gravar({ chavePrancha: "F001", pastaId: terreo, revisoes: TODOS_OS_ESTADOS });
    await gravar({ chavePrancha: "F002", pastaId: plantas, revisoes: [{ estado: "WIP" }] });
    const antes = await fotografar();
    await moverPasta(ana, plantas, torre);
    const depois = await fotografar();
    const sem = (foto: Record<string, string[]>) => ({ ...foto, "cde.pasta": null, "cde.evento": null });
    expect(sem(depois)).toEqual(sem(antes));
    expect(await pastaGravada(terreo)).toMatchObject({ mae_id: plantas });
  });

  it("documento: diz exatamente quem ganhou e quem perdeu, ida e volta, só com nome, equipe e estados", async () => {
    const [plantas, cortes] = [await criar("Plantas"), await criar("Cortes")];
    const terreo = await criar("Térreo", { maeId: plantas });
    const documentoId = await gravar({ chavePrancha: "F001", revisoes: TODOS_OS_ESTADOS });
    // Edu está nas duas: pela equipe em Plantas e sozinho em Cortes.
    await liberar({ pastaId: plantas });
    await liberar({ pastaId: plantas, para: para(leitor), estados: ["COMPARTILHADO"] });
    await liberar({ pastaId: plantas, para: para(ana), estados: ["WIP", "COMPARTILHADO"] });
    await liberar({ pastaId: cortes, para: para(edu), estados: ["WIP", "COMPARTILHADO"] });
    await liberar({ pastaId: cortes, para: para(leitor) });
    await liberar({ pastaId: cortes, para: para(obra), estados: ["WIP"], validoAte: HOJE });
    await liberar({ pastaId: cortes, para: para(obra), estados: ["COMPARTILHADO"], encerradaEm: AGORA });
    const levar = (destinoId: string | null) =>
      moverConferindo([documentoId], () => mover(ana, documentoId, destinoId));

    expect(await levar(terreo)).toEqual({
      ganham: [pessoa("edu", ["WIP"]), pessoa("eva", ["WIP"]), pessoa("leitor", ["COMPARTILHADO"])],
      perdem: [],
    });
    expect(await levar(plantas)).toEqual(NINGUEM);
    expect(await levar(cortes)).toEqual({
      ganham: [pessoa("leitor", ["WIP"])],
      perdem: [pessoa("eva", ["WIP"]), pessoa("leitor", ["COMPARTILHADO"])],
    });
    expect(await levar(null)).toEqual({
      ganham: [],
      perdem: [pessoa("edu", ["WIP"]), pessoa("leitor", ["WIP"])],
    });
  });

  it("subpasta: conta todos os documentos levados, inclusive os das de dentro, e a liberação que vai junto", async () => {
    const [plantas, torre] = [await criar("Plantas"), await criar("Torre")];
    const meio = await criar("Meio", { maeId: plantas });
    const fundo = await criar("Fundo", { maeId: meio });
    const documentos = [
      await gravar({ chavePrancha: "F001", pastaId: meio, revisoes: [{ estado: "PUBLICADO" }] }),
      await gravar({ chavePrancha: "F002", pastaId: fundo, revisoes: [{ estado: "PUBLICADO" }, { estado: "WIP" }] }),
      await gravar({ chavePrancha: "F003", pastaId: fundo, revisoes: [{ estado: "COMPARTILHADO" }] }),
      // Fora do que é levado: não pode contar.
      await gravar({ chavePrancha: "F004", pastaId: plantas, revisoes: [{ estado: "WIP" }] }),
      await gravar({ chavePrancha: "F005", pastaId: torre, revisoes: [{ estado: "WIP" }] }),
    ];
    await liberar({ pastaId: plantas });
    await liberar({ pastaId: fundo, para: para(eva) });
    await liberar({ pastaId: torre, para: para(leitor), estados: ["WIP", "COMPARTILHADO"] });
    const levar = (destinoId: string | null) =>
      moverConferindo(documentos, () => moverPasta(ria.coordenador, meio, destinoId));

    expect(await levar(torre)).toEqual({
      ganham: [pessoa("leitor", ["WIP", "COMPARTILHADO"])],
      perdem: [pessoa("edu", ["WIP"])],
    });
    expect(await levar(plantas)).toEqual({
      ganham: [pessoa("edu", ["WIP"])],
      perdem: [pessoa("leitor", ["WIP", "COMPARTILHADO"])],
    });
  });

  it("dentro do alcance da mesma liberação, ou sem documentos, ninguém ganha nem perde", async () => {
    const [plantas, torre] = [await criar("Plantas"), await criar("Torre")];
    const vazia = await criar("Vazia");
    const documentoId = await gravar({ chavePrancha: "F001", pastaId: plantas, revisoes: [{ estado: "WIP" }] });
    await liberar({ pastaId: torre, para: para(leitor) });
    expect(await moverPasta(ana, vazia, torre)).toEqual(NINGUEM);
    await liberar({ fase: null, para: para(leitor) });
    await liberar({});
    expect(await moverConferindo([documentoId], () => mover(ana, documentoId, null))).toEqual(NINGUEM);
    expect(await moverConferindo([documentoId], () => mover(ana, documentoId, torre))).toEqual(NINGUEM);
  });

  it("quem saiu do projeto não aparece, mesmo com a liberação em aberto", async () => {
    const plantas = await criar("Plantas");
    await liberar({ pastaId: plantas, para: para(leitor) });
    await liberar({ pastaId: plantas });
    await removerMembro(ria.coordenador.em(), { projetoId: ria.id, membroId: leitor.membroId });
    const documentoId = await gravar({ chavePrancha: "F001", revisoes: [{ estado: "WIP" }] });
    expect(await mover(ana, documentoId, plantas)).toEqual({
      ganham: [pessoa("edu", ["WIP"]), pessoa("eva", ["WIP"])],
      perdem: [],
    });
  });
});

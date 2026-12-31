import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { ErroDeDominio } from "@/core/domain/erros";
import type { IUnitOfWork } from "@/core/ports/unit-of-work";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { aprovarPedido, devolverPedido } from "@/core/use-cases/decidir-pedido";
import { listarDocumentos } from "@/core/use-cases/listar-documentos";
import { obterHistorico, type FatoDoDocumento } from "@/core/use-cases/obter-historico";
import { cancelarPedido, pedirAprovacao } from "@/core/use-cases/pedir-aprovacao";
import { publicarRevisao } from "@/core/use-cases/publicar-revisao";
import { retomarRevisao } from "@/core/use-cases/retomar-revisao";
import { diasDepois, type Pessoa } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { recusa, usarFluxo } from "./apoio/fluxo";

const bancoDeTeste = usarBancoDeTeste();
const { consultar, fotografar, unitOfWork, cenario } = bancoDeTeste;
const fluxo = usarFluxo(bancoDeTeste);
const { mandar, transferido, pedir, cancelar, aprovar, devolver, publicar, compartilhar, liberar } = fluxo;

const doProjeto = () => ({ projetoId: fluxo.projeto().ria.id });
const listar = (pessoa: Pessoa, parametros: Record<string, string> = {}) => listarDocumentos(pessoa.em(), { ...doProjeto(), parametros });
const abrir = (pessoa: Pessoa, documentoId: string) => abrirDocumento(pessoa.em(), { ...doProjeto(), documentoId });
/** Nulo só se o documento não existe para a pessoa. Qualquer outro erro derruba o teste. */
const abrirSeVe = (pessoa: Pessoa, documentoId: string) =>
  abrir(pessoa, documentoId).catch((erro: unknown) => {
    if (erro instanceof ErroDeDominio && erro.codigo === "NAO_ENCONTRADO") return null;
    throw erro;
  });
const historico = (pessoa: Pessoa, documentoId: string) => obterHistorico(pessoa.em(), { ...doProjeto(), documentoId });

/** Os de fora da equipe, com as liberações que mais se aproximam do WIP. */
let deFora: Record<"edu" | "obra" | "leitor" | "liberado" | "leitor com WIP" | "leitor com os dois", Pessoa>;
beforeEach(async () => {
  const { ria, pessoas } = fluxo.projeto();
  const { edu, obra, leitor, liberado } = pessoas;
  const comWip = await cenario.membro(ria, "com-wip");
  const comOsDois = await cenario.membro(ria, "com-os-dois");
  await liberar(liberado, ["WIP"]);
  await liberar(comWip, ["WIP"]);
  await liberar(comOsDois, ["WIP", "COMPARTILHADO"]);
  deFora = { edu, obra, leitor, liberado, "leitor com WIP": comWip, "leitor com os dois": comOsDois };
});

describe("quem é de fora não percebe o pedido (F03, C26)", () => {
  const FILTROS = ["pendente", "devolvido", "sem", "x"];

  it("sem pedido, pendente, cancelado ou devolvido: a mesma resposta em lista, filtro, árvore, contagem, busca, página e histórico", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const completo = await compartilhar("R00", { titulo: "Térreo" });
    await publicar(completo, 0);
    await compartilhar("R01");
    await mandar("R02.pdf", { titulo: "Escada" });
    const soWip = await mandar("R00.pdf", { folha: "ARQ-EX-PL-F002", titulo: "Escada", oQueMudou: "Anotação" });

    const consultas: Record<string, string>[] = [
      ...["", "WIP", "COMPARTILHADO"].flatMap((estado) => ["", ...FILTROS].map((pedido) => ({ estado, pedido }))),
      { q: "Escada" },
      { q: "Escada", pedido: "pendente" },
      { q: "decisão" },
      { disciplina: ria.disciplinas.ARQ, fase: "EXECUTIVO", pedido: "sem" },
    ];
    const respostas = async (pessoa: Pessoa) => ({
      listas: await Promise.all(consultas.map((parametros) => listar(pessoa, parametros))),
      documentos: await Promise.all(
        [completo, soWip].flatMap((documentoId) => [recusaOuDados(abrir(pessoa, documentoId)), recusaOuDados(historico(pessoa, documentoId))]),
      ),
    });
    const deTodos = async () => {
      const cada: Record<string, unknown> = {};
      for (const [quem, pessoa] of Object.entries({ ...deFora, ana: pessoas.ana })) cada[quem] = await respostas(pessoa);
      return cada;
    };
    const alvos = [[completo, 2], [soWip, 0]] as const;
    const pedirTudo = async (dia: number) => {
      const ids = [];
      for (const [documentoId, numero] of alvos) {
        ids.push(await pedir(documentoId, numero, { oQueMudou: "Espera a decisão", contexto: pessoas.ana.em(diasDepois(dia)) }));
      }
      return ids;
    };

    const { ana: semPedidoDaAna, ...semPedido } = await deTodos();
    const conferir = async (situacao: string) => {
      const { ana, ...outros } = await deTodos();
      for (const quem of Object.keys(semPedido)) expect(outros[quem], `${quem}, ${situacao}`).toEqual(semPedido[quem]);
      // Sem isto, as consultas acima poderiam nem trazer os documentos.
      expect(ana, situacao).not.toEqual(semPedidoDaAna);
    };
    const primeiros = await pedirTudo(1);
    await conferir("pendente");
    for (const id of primeiros) await cancelar(id);
    await conferir("cancelado");
    for (const id of await pedirTudo(2)) await devolver(id);
    await conferir("devolvido");
    await pedirTudo(3);
    await conferir("pendente de novo");
    expect(JSON.stringify(semPedido.liberado)).toContain("Escada");
  });

  const recusaOuDados = async (acao: Promise<unknown>) =>
    acao.catch((erro: unknown) => {
      if (erro instanceof ErroDeDominio) return erro.dados;
      throw erro;
    });

  it("o filtro traz a cada um só os pedidos que pode ver, com o total, e quem não vê nenhum é como se não o pedisse", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const { ana, edu, rafael } = pessoas;
    const daEstrutura = { folha: "EST-EX-PL-F009", pessoa: edu };
    await pedir(await mandar("R00.pdf", daEstrutura), 0, { contexto: edu.em() });
    // Com a R00 compartilhada, quem filtra vê a R01, que é a do pedido.
    const pendente = await compartilhar("R00");
    await mandar("R01.pdf");
    await pedir(pendente, 1);
    await devolver(await pedir(await mandar("R00.pdf", { folha: "ARQ-EX-PL-F002" }), 0));
    const corrigido = await mandar("R00.pdf", { folha: "ARQ-EX-PL-F003" });
    await devolver(await pedir(corrigido, 0));
    await mandar("R00.pdf", { folha: "ARQ-EX-PL-F003" });
    await cancelar(await pedir(await mandar("R00.pdf", { folha: "ARQ-EX-PL-F004" }), 0));
    await mandar("R00.pdf", { folha: "PAI-EX-PL-F005" });
    await compartilhar("R00", { folha: "ARQ-EX-PL-F006" });

    const filtrar = async (pessoa: Pessoa, pedido: string, outros: Record<string, string> = {}) => {
      const { linhas, total } = await listar(pessoa, { pedido, ...outros });
      expect(total).toBe(linhas.length);
      return linhas.map(({ codigo, rxx, pedido: situacao }) => `${codigo.slice(4, 7)} ${codigo.slice(-4)} ${rxx} ${situacao}`);
    };
    const daArquitetura = {
      pendente: ["ARQ F001 R01 PENDENTE"],
      devolvido: ["ARQ F002 R00 DEVOLVIDO"],
      sem: ["ARQ F003 R00 SEM_PEDIDO", "ARQ F004 R00 SEM_PEDIDO", "PAI F005 R00 SEM_PEDIDO"],
    };
    for (const [pedido, esperadas] of Object.entries(daArquitetura)) {
      expect(await filtrar(ana, pedido)).toEqual(esperadas);
      expect(await filtrar(rafael, pedido)).toEqual([...esperadas, ...(pedido === "pendente" ? ["EST F009 R00 PENDENTE"] : [])]);
      expect(await filtrar(edu, pedido)).toEqual(pedido === "pendente" ? ["EST F009 R00 PENDENTE"] : []);
      expect(await filtrar(deFora.liberado, pedido)).toEqual(pedido === "pendente" ? ["EST F009 R00 PENDENTE"] : []);
    }
    expect(await filtrar(ana, "pendente", { estado: "WIP" })).toEqual(daArquitetura.pendente);
    expect(await filtrar(ana, "pendente", { estado: "COMPARTILHADO" })).toEqual([]);
    expect(await filtrar(ana, "sem", { q: "f004" })).toEqual(["ARQ F004 R00 SEM_PEDIDO"]);
    expect(await filtrar(ana, "sem", { disciplina: ria.disciplinas.PAI })).toEqual(["PAI F005 R00 SEM_PEDIDO"]);

    expect(await listar(ana, { pedido: "pendente" })).toMatchObject({ filtraPorPedido: true, pedido: "PENDENTE" });
    expect(await listar(ana, { pedido: "PENDENTE" })).toEqual(await listar(ana));
    for (const quem of ["obra", "leitor", "leitor com WIP", "leitor com os dois"] as const) {
      const semFiltro = await listar(deFora[quem]);
      expect(semFiltro).toMatchObject({ filtraPorPedido: false, pedido: null });
      for (const pedido of FILTROS) expect(await listar(deFora[quem], { pedido }), `${quem}, ${pedido}`).toEqual(semFiltro);
    }
  });

  it("na lista, o pedido, o envio bloqueado e as ressalvas; quem é de fora recebe só as ressalvas", async () => {
    const { ana, bia, rafael } = fluxo.projeto().pessoas;
    const documentoId = await compartilhar("R00");
    await publicar(documentoId, 0, { ressalvas: "Conferir o shaft" });
    await mandar("R01.pdf");
    await pedir(documentoId, 1);
    const motivoDoBloqueio = "A R01 espera a decisão da coordenação. Cancele o pedido para enviar outro arquivo.";
    for (const pessoa of [ana, bia]) {
      const [linha] = (await listar(pessoa)).linhas;
      expect(linha).toMatchObject({ rxx: "R00", pedido: "PENDENTE", comRessalvas: true, wipMaisNovo: "R01" });
      expect(linha.allowedActions.enviarRevisao).toEqual({ permitida: true, motivoDoBloqueio });
      expect((await abrir(pessoa, documentoId)).allowedActions.enviarRevisao).toEqual({ permitida: true, motivoDoBloqueio });
    }
    // A coordenação vê o pedido, mas não envia: não há bloqueio a explicar.
    const [daCoordenacao] = (await listar(rafael)).linhas;
    expect([daCoordenacao.pedido, daCoordenacao.allowedActions.enviarRevisao.motivoDoBloqueio]).toEqual(["PENDENTE", null]);
    for (const [quem, pessoa] of Object.entries(deFora)) {
      const [linha] = (await listar(pessoa)).linhas;
      expect([linha.pedido, linha.comRessalvas], quem).toEqual([null, true]);
      expect(JSON.stringify([linha, await abrir(pessoa, documentoId)]), quem).not.toContain("espera a decisão");
    }
  });
});

describe("quem lê cada texto (F03, C30)", () => {
  const TEXTOS = {
    anotacao: "Anotação do arquivo",
    devolvido: "Texto do pedido devolvido",
    motivo: "Motivo da devolução",
    aprovado: "Texto do pedido aprovado",
    ressalvas: "Ressalvas da publicação",
  } as const;
  type Texto = keyof typeof TEXTOS;

  it("o do pedido, só depois de aprovado; as ressalvas, todos; a anotação e o motivo, só a equipe e a coordenação", async () => {
    const { ana, bia, rafael } = fluxo.projeto().pessoas;
    const documentoId = await mandar("R00.pdf", { oQueMudou: TEXTOS.anotacao });
    const daEquipe = { ana, bia, rafael };
    const lidos = async (pessoa: Pessoa): Promise<Texto[] | null> => {
      const aberto = await abrirSeVe(pessoa, documentoId);
      if (!aberto) return null;
      const tudo = JSON.stringify([await listar(pessoa), aberto, await historico(pessoa, documentoId)]);
      return (Object.keys(TEXTOS) as Texto[]).filter((texto) => tudo.includes(TEXTOS[texto]));
    };
    const conferir = async (momento: string, internos: Texto[], porFora: Record<keyof typeof deFora, Texto[] | null>) => {
      for (const [quem, pessoa] of Object.entries(daEquipe)) expect(await lidos(pessoa), `${momento}: ${quem}`).toEqual(internos);
      for (const [quem, pessoa] of Object.entries(deFora)) {
        expect(await lidos(pessoa), `${momento}: ${quem}`).toEqual(porFora[quem as keyof typeof deFora]);
      }
    };
    const soQuemVeOWip = { edu: null, obra: null, leitor: null, liberado: [], "leitor com WIP": [], "leitor com os dois": [] };

    const devolvido = await pedir(documentoId, 0, { oQueMudou: TEXTOS.devolvido });
    await conferir("pendente", ["anotacao", "devolvido"], soQuemVeOWip);
    await devolver(devolvido, rafael.em(), TEXTOS.motivo);
    await conferir("devolvido", ["anotacao", "devolvido", "motivo"], soQuemVeOWip);
    const aprovado = await pedir(documentoId, 0, { oQueMudou: TEXTOS.aprovado, contexto: ana.em(diasDepois(1)) });
    await conferir("pendente de novo", ["anotacao", "devolvido", "motivo", "aprovado"], soQuemVeOWip);
    await aprovar(aprovado);
    await conferir("compartilhado", ["anotacao", "devolvido", "motivo", "aprovado"], {
      edu: ["aprovado"],
      obra: null,
      leitor: null,
      liberado: ["aprovado"],
      "leitor com WIP": null,
      "leitor com os dois": ["aprovado"],
    });
    await publicar(documentoId, 0, { ressalvas: TEXTOS.ressalvas });
    const publicos: Texto[] = ["aprovado", "ressalvas"];
    const todos = Object.fromEntries(Object.keys(deFora).map((quem) => [quem, publicos])) as Record<keyof typeof deFora, Texto[]>;
    await conferir("publicado", Object.keys(TEXTOS) as Texto[], todos);

    // Arquivada, a revisão leva os textos dela: só a equipe e a coordenação ainda os leem.
    await compartilhar("R01");
    await publicar(documentoId, 1);
    const nenhum = Object.fromEntries(Object.keys(deFora).map((quem) => [quem, []])) as unknown as typeof todos;
    await conferir("arquivado", Object.keys(TEXTOS) as Texto[], nenhum);
  });

  it("na página, o texto aprovado e as ressalvas vêm na revisão; o pedido inteiro, só à equipe e à coordenação", async () => {
    const { ana, rafael } = fluxo.projeto().pessoas;
    const documentoId = await compartilhar("R00", { doPedido: "Escada\nnova" });
    await publicar(documentoId, 0, { ressalvas: "Conferir o shaft" });
    const publicos = { textoDoPedido: "Escada\nnova", ressalvas: "Conferir o shaft", situacaoDoPedido: null };
    for (const pessoa of Object.values(deFora)) expect((await abrir(pessoa, documentoId)).revisoes).toMatchObject([{ ...publicos, pedidos: null }]);
    const pedido = { situacao: "APROVADA", rxx: "R00", versao: 1, quemPediu: "ana", quemDecidiu: "coord-ria", motivo: null };
    for (const pessoa of [ana, rafael]) expect((await abrir(pessoa, documentoId)).revisoes).toMatchObject([{ ...publicos, pedidos: [pedido] }]);
  });
});

describe("o histórico do fluxo (F03, C31)", () => {
  it("cada um recebe só os fatos que pode conhecer, e a versão e o conteúdo próprio ficam com a equipe e a coordenação", async () => {
    const { ana, bia, rafael } = fluxo.projeto().pessoas;
    const documentoId = await mandar("R00.pdf");
    const dia = (numero: number) => diasDepois(numero);
    await cancelar(await pedir(documentoId, 0, { oQueMudou: "Um", contexto: ana.em(dia(1)) }), bia.em(dia(2)));
    await devolver(await pedir(documentoId, 0, { contexto: ana.em(dia(3)) }), rafael.em(dia(4)), "Rever");
    await aprovar(await pedir(documentoId, 0, { oQueMudou: "Três", contexto: ana.em(dia(5)) }), rafael.em(dia(6)));
    await publicar(documentoId, 0, { ressalvas: "Shaft", contexto: rafael.em(dia(7)) });
    await mandar("R01.pdf", { agora: dia(8) });
    await aprovar(await pedir(documentoId, 1, { contexto: ana.em(dia(9)) }), rafael.em(dia(10)));
    await mandar("R02.pdf", { agora: dia(11) });
    await aprovar(await pedir(documentoId, 2, { contexto: ana.em(dia(12)) }), rafael.em(dia(13)));

    const semEnvios = async (pessoa: Pessoa) =>
      (await historico(pessoa, documentoId)).eventos.filter(({ tipo }) => tipo !== "ARQUIVO_ENVIADO").toReversed();
    const daVersao = { versaoInterna: 1 };
    const fato = (quem: string, quando: number, tipo: FatoDoDocumento["tipo"], dados: object) => ({ tipo, quem, quando: dia(quando), ...dados });
    const internos = [
      fato("ana", 1, "APROVACAO_PEDIDA", { rxx: "R00", ...daVersao, oQueMudou: "Um" }),
      fato("bia", 2, "PEDIDO_CANCELADO", { rxx: "R00", ...daVersao }),
      fato("ana", 3, "APROVACAO_PEDIDA", { rxx: "R00", ...daVersao, oQueMudou: null }),
      fato("coord-ria", 4, "PEDIDO_DEVOLVIDO", { rxx: "R00", ...daVersao, motivo: "Rever", conteudoProprio: false }),
      fato("ana", 5, "APROVACAO_PEDIDA", { rxx: "R00", ...daVersao, oQueMudou: "Três" }),
      fato("coord-ria", 6, "REVISAO_COMPARTILHADA", { rxx: "R00", ...daVersao, conteudoProprio: false }),
      fato("coord-ria", 7, "REVISAO_PUBLICADA", { rxx: "R00", ressalvas: "Shaft", conteudoProprio: false }),
      fato("ana", 9, "APROVACAO_PEDIDA", { rxx: "R01", ...daVersao, oQueMudou: null }),
      fato("coord-ria", 10, "REVISAO_COMPARTILHADA", { rxx: "R01", ...daVersao, conteudoProprio: false }),
      fato("ana", 12, "APROVACAO_PEDIDA", { rxx: "R02", ...daVersao, oQueMudou: null }),
      fato("coord-ria", 13, "REVISAO_COMPARTILHADA", { rxx: "R02", ...daVersao, conteudoProprio: false }),
      fato("coord-ria", 13, "REVISAO_ARQUIVADA", { rxx: "R01", substituidaPor: "R02", saiuDe: "COMPARTILHADO" }),
    ];
    for (const pessoa of [ana, bia, rafael]) expect(await semEnvios(pessoa)).toEqual(internos);

    const semVersao = { versaoInterna: null, conteudoProprio: null };
    const publicou = fato("coord-ria", 7, "REVISAO_PUBLICADA", { rxx: "R00", ressalvas: "Shaft", conteudoProprio: null });
    const compartilhou = (quando: number, rxx: string) => fato("coord-ria", quando, "REVISAO_COMPARTILHADA", { rxx, ...semVersao });
    // Sem a R01: arquivada, ela deixou de existir para as outras equipes.
    const alcancam = [compartilhou(6, "R00"), publicou, compartilhou(13, "R02")];
    for (const quem of ["edu", "liberado", "leitor com os dois"] as const) expect(await semEnvios(deFora[quem]), quem).toEqual(alcancam);
    for (const quem of ["obra", "leitor", "leitor com WIP"] as const) expect(await semEnvios(deFora[quem]), quem).toEqual([publicou]);

    await publicar(documentoId, 2, { contexto: rafael.em(dia(14)) });
    expect((await semEnvios(ana)).at(-1)).toEqual(
      fato("coord-ria", 14, "REVISAO_ARQUIVADA", { rxx: "R00", substituidaPor: "R02", saiuDe: "PUBLICADO" }),
    );
    const ultima = fato("coord-ria", 14, "REVISAO_PUBLICADA", { rxx: "R02", ressalvas: null, conteudoProprio: null });
    expect(await semEnvios(deFora.leitor)).toEqual([ultima]);
    expect(await semEnvios(deFora.edu)).toEqual([compartilhou(13, "R02"), ultima]);
  });

  it("diz a quem é da equipe quando a decisão foi sobre conteúdo próprio", async () => {
    const { rafael } = fluxo.projeto().pessoas;
    const documentoId = await compartilhar("R00");
    await consultar("ALTER TABLE cde.evento DISABLE TRIGGER USER");
    await consultar(`UPDATE cde.evento SET depois = jsonb_set(depois::jsonb, '{conteudoProprio}', 'true') WHERE tipo = 'REVISAO_COMPARTILHADA'`);
    await consultar("ALTER TABLE cde.evento ENABLE TRIGGER USER");
    const compartilhou = async (pessoa: Pessoa) =>
      (await historico(pessoa, documentoId)).eventos.find(({ tipo }) => tipo === "REVISAO_COMPARTILHADA");
    expect(await compartilhou(rafael)).toMatchObject({ conteudoProprio: true });
    expect(await compartilhou(deFora.edu)).toMatchObject({ conteudoProprio: null });
  });
});

describe("as ações oferecidas são as que o servidor aceita (F03, C31)", () => {
  class Desfeito extends Error {}
  /** Conclui a ação inteira e a desfaz no fim. */
  const semGravar: IUnitOfWork = {
    run: (fn) =>
      unitOfWork.run(async (repositorios) => {
        await fn(repositorios);
        throw new Desfeito();
      }),
  };
  const aceita = async (acao: Promise<unknown>) =>
    acao.then(
      () => Promise.reject(new Error("A ação não foi desfeita.")),
      (erro: unknown) => {
        if (erro instanceof Desfeito) return true;
        if (erro instanceof ErroDeDominio) return false;
        throw erro;
      },
    );

  it("em cada revisão, para cada pessoa, com pedidos nas quatro situações", async () => {
    const { pessoas } = fluxo.projeto();
    const comTudo = await compartilhar("R00");
    await publicar(comTudo, 0);
    await compartilhar("R01");
    await mandar("R02.pdf");
    await mandar("R03.pdf");
    await pedir(comTudo, 3);
    const folhas = ["ARQ-EX-PL-F002", "ARQ-EX-PL-F003", "ARQ-EX-PL-F004"];
    const [devolvido, cancelado, semPedido] = await Promise.all(folhas.map((folha) => mandar("R00.pdf", { folha })));
    await mandar("R01.pdf", { folha: folhas[2] });
    await devolver(await pedir(devolvido, 0));
    await cancelar(await pedir(cancelado, 0));

    const oferecidas = new Map<string, number>();
    const antes = await fotografar();
    for (const [quem, pessoa] of Object.entries({ ...pessoas, ...deFora })) {
      const contexto = { ...pessoa.em(), unitOfWork: semGravar };
      for (const documentoId of [comTudo, devolvido, cancelado, semPedido]) {
        const aberto = await abrirSeVe(pessoa, documentoId);
        for (const { id: revisaoId, numero, rxx, estado, allowedActions } of aberto?.revisoes ?? []) {
          const [ultimo] = await consultar<{ id: string }>(
            "SELECT id FROM cde.submissao WHERE revisao_id = $1 ORDER BY pedida_em DESC, id DESC LIMIT 1",
            [revisaoId],
          );
          const doPedido = { ...doProjeto(), submissaoId: ultimo?.id ?? randomUUID() };
          const daRevisao = { ...doProjeto(), documentoId, revisaoId };
          const acoes = {
            pedirAprovacao: pedirAprovacao(contexto, { ...doProjeto(), documentoId, numero, versao: 1, oQueMudou: "x" }),
            cancelarPedido: cancelarPedido(contexto, doPedido),
            aprovar: aprovarPedido(contexto, doPedido),
            devolver: devolverPedido(contexto, { ...doPedido, motivo: "x" }),
            publicar: publicarRevisao(contexto, { ...daRevisao, ressalvas: null }),
            retomar: retomarRevisao(contexto, daRevisao),
          };
          for (const [nome, acao] of Object.entries(acoes)) {
            const { permitida, motivoDoBloqueio } = allowedActions[nome as keyof typeof acoes];
            const oferecida = permitida && motivoDoBloqueio === null;
            // Quem pediu e repete o pedido pendente recebe o mesmo resultado, e por isso a ação não precisa aparecer.
            const repetido = nome === "pedirAprovacao" && quem === "ana" && ultimo && estado === "WIP" && documentoId === comTudo;
            expect(await aceita(acao), `${quem}, ${rxx} ${estado}: ${nome}`).toBe(oferecida || Boolean(repetido));
            if (oferecida) oferecidas.set(nome, (oferecidas.get(nome) ?? 0) + 1);
          }
        }
      }
    }
    expect(await fotografar()).toEqual(antes);
    // Duas pessoas na equipe e uma na coordenação.
    expect(Object.fromEntries(oferecidas)).toEqual({ cancelarPedido: 2, pedirAprovacao: 6, retomar: 2, aprovar: 1, devolver: 1, publicar: 1 });
  });

  it("com o pedido pendente, retomar e enviar aparecem bloqueados, com o mesmo motivo que o servidor dá", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const { ana, rafael } = pessoas;
    const documentoId = await mandar("R00.pdf");
    await mandar("R01.pdf");
    await pedir(documentoId, 1);
    const { allowedActions, revisoes } = await abrir(ana, documentoId);
    const [, r00] = revisoes;
    const recusado = await recusa(retomarRevisao(ana.em(), { ...doProjeto(), documentoId, revisaoId: r00.id }));
    expect(r00.allowedActions.retomar).toEqual({ permitida: true, motivoDoBloqueio: (recusado as { mensagem: string }).mensagem });
    const envio = await recusa(transferido(ana, { projetoId: ria.id, nome: "RIA-ARQ-EX-PL-F001-R01.dwg" }));
    expect(allowedActions.enviarRevisao).toEqual({ permitida: true, motivoDoBloqueio: (envio as { mensagem: string }).mensagem });
    const daCoordenacao = await abrir(rafael, documentoId);
    expect(daCoordenacao.revisoes[1].allowedActions.retomar).toEqual({ permitida: false, motivoDoBloqueio: null });
    expect(daCoordenacao.allowedActions.enviarRevisao).toEqual({ permitida: false, motivoDoBloqueio: null });
  });
});

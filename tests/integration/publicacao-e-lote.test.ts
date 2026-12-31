import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import { naoEncontrado } from "@/core/domain/erros";
import type { Fase } from "@/core/domain/fase";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { alterarMembro, removerMembro } from "@/core/use-cases/alterar-membro";
import { aprovarEmLote, devolverEmLote } from "@/core/use-cases/decidir-pedido";
import { publicarEmLote, publicarRevisao } from "@/core/use-cases/publicar-revisao";
import { codigoDoErro, diasDepois, type Pessoa } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { caindoNoEvento, conflito, recusa, usarFluxo } from "./apoio/fluxo";

const bancoDeTeste = usarBancoDeTeste();
const { consultar, fotografar, unitOfWork, cenario } = bancoDeTeste;
const fluxo = usarFluxo(bancoDeTeste);
const { idDaRevisao, mandar, pedir, cancelar, aprovar, devolver, publicar, compartilhar, liberar, estados, eventos } = fluxo;

const INEXISTENTE = naoEncontrado().dados;
const CODIGO = "RIA-ARQ-EX-PL-F001";
const nuncaRelata = (falha: unknown) => {
  throw falha;
};

const revisoesDe = (documentoId: string) =>
  consultar("SELECT * FROM cde.revisao WHERE documento_id = $1 ORDER BY numero", [documentoId]);
const submissao = async (id: string) => (await consultar("SELECT * FROM cde.submissao WHERE id = $1", [id]))[0];
/** Os estados que a pessoa vê, como `R01 PUBLICADO`, do mais novo ao mais antigo. */
const vistasPor = async (pessoa: Pessoa, documentoId: string) => {
  const dados = { projetoId: fluxo.projeto().ria.id, documentoId };
  const aberto = await abrirDocumento(pessoa.em(), dados).catch(() => null);
  return aberto?.revisoes.map(({ rxx, estado }) => `${rxx} ${estado}`) ?? null;
};

describe("publicar grava a mudança com o seu evento, e o arquivamento, o dele (F03, C15)", () => {
  const PUBLICACAO = ["REVISAO_PUBLICADA", "REVISAO_ARQUIVADA"] as const;

  it("a primeira, com ressalvas, não arquiva nada; a segunda, sem, arquiva a publicada", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const documentoId = await compartilhar("R00");
    const [compartilhada] = await revisoesDe(documentoId);
    await publicar(documentoId, 0, { ressalvas: " Conferir\r\no shaft ", contexto: pessoas.rafael.em(diasDepois(1)) });
    const publicada = {
      ...compartilhada,
      estado: "PUBLICADO",
      publicada_em: diasDepois(1),
      publicada_por: pessoas.rafael.usuario.id,
      ressalvas: "Conferir\no shaft",
    };
    expect(await revisoesDe(documentoId)).toEqual([publicada]);
    const da = ({ id, codigo, numero }: Record<string, unknown>) => ({ revisaoId: id, codigo, numero });
    const fato = (tipo: string, depois: object, quando: Date) => ({
      tipo,
      projeto_id: ria.id,
      quem: pessoas.rafael.usuario.id,
      alvo_tipo: "DOCUMENTO",
      alvo_id: documentoId,
      antes: null,
      depois,
      quando,
    });
    const primeira = { ...da(compartilhada), ressalvas: "Conferir\no shaft", conteudoProprio: false };
    expect(await eventos(...PUBLICACAO)).toEqual([fato("REVISAO_PUBLICADA", primeira, diasDepois(1))]);

    await compartilhar("R01");
    const [, segunda] = await revisoesDe(documentoId);
    await publicar(documentoId, 1, { contexto: pessoas.rafael.em(diasDepois(2)) });
    expect(await revisoesDe(documentoId)).toEqual([
      // Os dados da publicação dela seguem gravados.
      { ...publicada, estado: "ARQUIVADO" },
      {
        ...segunda,
        estado: "PUBLICADO",
        publicada_em: diasDepois(2),
        publicada_por: pessoas.rafael.usuario.id,
        ressalvas: null,
      },
    ]);
    expect((await eventos(...PUBLICACAO)).slice(1)).toEqual([
      fato("REVISAO_PUBLICADA", { ...da(segunda), ressalvas: null, conteudoProprio: false }, diasDepois(2)),
      fato("REVISAO_ARQUIVADA", { ...da(publicada), substituidaPor: da(segunda), saiuDe: "PUBLICADO" }, diasDepois(2)),
    ]);
    expect(segunda.codigo).toBe(CODIGO);
  });

  it("se a gravação falha, nada muda, e repetir conclui", async () => {
    const { rafael } = fluxo.projeto().pessoas;
    const documentoId = await compartilhar("R00");
    await publicar(documentoId, 0);
    await compartilhar("R01");
    const antes = await fotografar();
    const contexto = { ...rafael.em(), unitOfWork: caindoNoEvento(unitOfWork) };
    await expect(publicar(documentoId, 1, { contexto })).rejects.toThrow("caiu");
    expect(await fotografar()).toEqual(antes);
    await publicar(documentoId, 1);
    expect(await estados(documentoId)).toEqual(["R00 ARQUIVADO", "R01 PUBLICADO"]);
  });

  it("registra o conteúdo próprio de quem pediu a aprovação ou enviou o arquivo (F03, C23)", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const { rafael, ana, bia, edu } = pessoas;
    // A bia enviou, e a ana pediu.
    const documentoId = await mandar("R00.pdf", { pessoa: bia });
    await aprovar(await pedir(documentoId, 0));
    const deAmbas = await mandar("R00.pdf", { folha: "ARQ-EX-PL-F002", pessoa: bia });
    await aprovar(await pedir(deAmbas, 0));
    const deOutra = await compartilhar("R00", { folha: "EST-EX-PL-F003", pessoa: edu });
    for (const { membroId } of [ana, bia]) {
      await alterarMembro(rafael.em(), { projetoId: ria.id, membroId, papel: "COORDENADOR" });
    }
    await publicar(documentoId, 0, { contexto: ana.em() });
    await publicar(deAmbas, 0, { contexto: bia.em() });
    await publicar(deOutra, 0, { contexto: ana.em() });
    const proprios = (await eventos("REVISAO_PUBLICADA")).map(({ depois }) => (depois as { conteudoProprio: boolean }).conteudoProprio);
    expect(proprios).toEqual([true, true, false]);
  });
});

describe("o que se publica", () => {
  it("só a compartilhada; a já publicada diz quem foi, também se a pessoa saiu do projeto", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const documentoId = await mandar("R00.pdf");
    const so = (rxx: string) => conflito(`Só uma revisão compartilhada pode ser publicada, e a ${rxx} não está em Compartilhado.`);
    expect(await recusa(publicar(documentoId, 0))).toEqual(so("R00"));
    await aprovar(await pedir(documentoId, 0));
    const carla = await cenario.membro(ria, "carla", "COORDENADOR");
    await publicar(documentoId, 0, { contexto: carla.em() });
    await removerMembro(pessoas.rafael.em(), { projetoId: ria.id, membroId: carla.membroId });
    const antes = await fotografar();
    expect(await recusa(publicar(documentoId, 0, { ressalvas: "Outra" }))).toEqual(conflito("Já publicada por carla."));
    expect(await fotografar()).toEqual(antes);
    await compartilhar("R01");
    await publicar(documentoId, 1);
    expect(await recusa(publicar(documentoId, 0))).toEqual(so("R00"));
  });

  it("ressalvas em branco, longas ou com caractere proibido são INVALIDO no campo, e nada muda", async () => {
    const documentoId = await compartilhar("R00");
    const antes = await fotografar();
    for (const ressalvas of ["", " \n ", "a".repeat(1001), "a\u0000"]) {
      expect(await recusa(publicar(documentoId, 0, { ressalvas }))).toMatchObject({ codigo: "INVALIDO", campo: "ressalvas" });
    }
    expect(await fotografar()).toEqual(antes);
  });
});

describe("quem passa a ver com a aprovação e com a publicação (F03, C19)", () => {
  it.each<[Fase, string, boolean]>([
    ["EXECUTIVO", "EX", true],
    ["ANTEPROJETO", "AP", false],
  ])("em %s, da R00 publicada à R02 compartilhada", async (_, fase, obraRecebe) => {
    const { edu, obra, leitor } = fluxo.projeto().pessoas;
    const envio = { folha: `ARQ-${fase}-PL-F001` };
    const documentoId = await compartilhar("R00", envio);
    const veem = async () => [await vistasPor(edu, documentoId), await vistasPor(leitor, documentoId), await vistasPor(obra, documentoId)];
    const daObra = (vistas: string[] | null) => (obraRecebe ? vistas : null);
    expect(await veem()).toEqual([["R00 COMPARTILHADO"], null, null]);
    await publicar(documentoId, 0);
    const soAR00 = ["R00 PUBLICADO"];
    expect(await veem()).toEqual([soAR00, soAR00, daObra(soAR00)]);

    await compartilhar("R01", envio);
    expect(await veem()).toEqual([["R01 COMPARTILHADO", "R00 PUBLICADO"], soAR00, daObra(soAR00)]);
    await mandar("R02.pdf", envio);
    const pedido = await pedir(documentoId, 2);
    // Pedir não mostra nada a ninguém.
    expect(await veem()).toEqual([["R01 COMPARTILHADO", "R00 PUBLICADO"], soAR00, daObra(soAR00)]);
    await aprovar(pedido);
    expect(await veem()).toEqual([["R02 COMPARTILHADO", "R00 PUBLICADO"], soAR00, daObra(soAR00)]);

    await publicar(documentoId, 2);
    const soAR02 = ["R02 PUBLICADO"];
    expect(await veem()).toEqual([soAR02, soAR02, daObra(soAR02)]);
  });
});

describe("publicar com uma revisão mais nova a caminho (F03, C49)", () => {
  it.each(["SEM_PEDIDO", "PENDENTE", "DEVOLVIDO"])(
    "com a R02 em WIP e o pedido %s, publicar a R01 não muda a R02, que é compartilhada depois",
    async (situacao) => {
      const documentoId = await compartilhar("R00");
      await publicar(documentoId, 0);
      await compartilhar("R01");
      await mandar("R02.pdf");
      const primeiro = situacao === "SEM_PEDIDO" ? null : await pedir(documentoId, 2);
      if (situacao === "DEVOLVIDO") await devolver(primeiro!);
      const daR02 = async () => [(await revisoesDe(documentoId))[2], primeiro && (await submissao(primeiro))];
      const antes = await daR02();
      await publicar(documentoId, 1);
      expect(await daR02()).toEqual(antes);
      expect(await estados(documentoId)).toEqual(["R00 ARQUIVADO", "R01 PUBLICADO", "R02 WIP"]);

      const { ana } = fluxo.projeto().pessoas;
      const aDecidir = situacao === "PENDENTE" ? primeiro! : await pedir(documentoId, 2, { contexto: ana.em(diasDepois(1)) });
      await aprovar(aDecidir);
      expect(await estados(documentoId)).toEqual(["R00 ARQUIVADO", "R01 PUBLICADO", "R02 COMPARTILHADO"]);
    },
  );
});

describe("quem publica (F03, C25)", () => {
  const PUBLICAR = { codigo: "NEGADO", mensagem: "Só a coordenação publica uma revisão." };

  it.each<[EstadoDaRevisao, readonly string[]]>([
    ["WIP", ["ana", "liberado"]],
    ["COMPARTILHADO", ["ana", "edu", "liberado"]],
    ["PUBLICADO", ["ana", "edu", "obra", "leitor", "liberado"]],
    ["ARQUIVADO", ["ana"]],
  ])("em %s, quem vê a revisão recebe NEGADO; quem não a vê, o mesmo de uma inexistente; nada é gravado", async (estado, veem) => {
    const { ria, pessoas } = fluxo.projeto();
    const { rafael, ana, edu, obra, leitor, liberado } = pessoas;
    await liberar(liberado, ["WIP", "COMPARTILHADO"]);
    const documentoId = await mandar("R00.pdf");
    if (estado !== "WIP") await aprovar(await pedir(documentoId, 0));
    if (estado === "PUBLICADO" || estado === "ARQUIVADO") await publicar(documentoId, 0);
    if (estado === "ARQUIVADO") {
      await compartilhar("R01");
      await publicar(documentoId, 1);
    }
    const revisaoId = await idDaRevisao(documentoId, 0);
    const ipe = await cenario.projeto("IPE");
    const antes = await fotografar();
    const outros = { admin: await cenario.administrador(), estranho: await cenario.conta("estranho") };
    const comAsContas = await fotografar();
    for (const [quem, pessoa] of Object.entries({ ana, edu, obra, leitor, liberado, ...outros })) {
      // Uma ressalva inválida não muda a resposta: a permissão vem antes.
      for (const ressalvas of [null, ""]) {
        const dados = { projetoId: ria.id, documentoId, revisaoId, ressalvas };
        expect(await recusa(publicarRevisao(pessoa.em(), dados)), quem).toEqual(veem.includes(quem) ? PUBLICAR : INEXISTENTE);
      }
    }
    for (const deFora of [ipe.coordenador, rafael]) {
      const dados = { projetoId: ipe.id, documentoId, revisaoId, ressalvas: null };
      expect(await recusa(publicarRevisao(deFora.em(), dados))).toEqual(INEXISTENTE);
    }
    expect(await fotografar()).toEqual(comAsContas);
    expect(antes["cde.revisao"]).toEqual(comAsContas["cde.revisao"]);
  });

  it("um documento ou uma revisão que não existe, ou de outro documento, é NAO_ENCONTRADO também para a coordenação", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const documentoId = await compartilhar("R00");
    const outro = await compartilhar("R00", { folha: "ARQ-EX-PL-F002" });
    const revisaoId = await idDaRevisao(documentoId, 0);
    const antes = await fotografar();
    for (const [doDocumento, daRevisao] of [
      [randomUUID(), revisaoId],
      ["x", revisaoId],
      [documentoId, randomUUID()],
      [documentoId, "x"],
      [outro, revisaoId],
    ]) {
      const dados = { projetoId: ria.id, documentoId: doDocumento, revisaoId: daRevisao, ressalvas: null };
      expect(await recusa(publicarRevisao(pessoas.rafael.em(), dados))).toEqual(INEXISTENTE);
    }
    expect(await fotografar()).toEqual(antes);
  });
});

describe("decisões em lote (F03, C21)", () => {
  const folha = (numero: number) => `ARQ-EX-PL-F00${numero}`;
  const comPedidos = async (quantidade: number) => {
    const criados = [];
    for (let numero = 1; numero <= quantidade; numero++) {
      const documentoId = await mandar("R00.pdf", { folha: folha(numero) });
      criados.push({ documentoId, submissaoId: await pedir(documentoId, 0) });
    }
    return criados;
  };
  const doProjeto = () => ({ projetoId: fluxo.projeto().ria.id });
  const itemDe = async (documentoId: string) => ({ documentoId, revisaoId: await idDaRevisao(documentoId, 0) });

  it("aprovar: os válidos passam, e os outros voltam com o motivo, na ordem pedida", async () => {
    const { rafael } = fluxo.projeto().pessoas;
    const [a, b, c, d] = await comPedidos(4);
    await cancelar(b.submissaoId);
    await devolver(c.submissaoId);
    const inexistente = randomUUID();
    const submissoes = [a.submissaoId, b.submissaoId, inexistente, c.submissaoId, "x", d.submissaoId];
    expect(await aprovarEmLote(rafael.em(), { ...doProjeto(), submissoes }, nuncaRelata)).toEqual([
      { id: a.submissaoId, motivo: null },
      { id: b.submissaoId, motivo: "Pedido já cancelado por ana." },
      { id: inexistente, motivo: "Não encontrado." },
      { id: c.submissaoId, motivo: "Já devolvida por coord-ria." },
      { id: "x", motivo: "Não encontrado." },
      { id: d.submissaoId, motivo: null },
    ]);
    const todos = await Promise.all([a, b, c, d].map(({ documentoId }) => estados(documentoId)));
    expect(todos).toEqual([["R00 COMPARTILHADO"], ["R00 WIP"], ["R00 WIP"], ["R00 COMPARTILHADO"]]);
    expect(await eventos("REVISAO_COMPARTILHADA")).toHaveLength(2);
  });

  it("devolver: um motivo para todos, conferido antes de qualquer um", async () => {
    const { rafael } = fluxo.projeto().pessoas;
    const [a, b] = await comPedidos(2);
    const submissoes = [a.submissaoId, b.submissaoId];
    const antes = await fotografar();
    for (const motivo of ["", " \n", "a".repeat(1001)]) {
      const invalido = devolverEmLote(rafael.em(), { ...doProjeto(), submissoes, motivo }, nuncaRelata);
      expect(await recusa(invalido)).toMatchObject({ codigo: "INVALIDO", campo: "motivo" });
    }
    expect(await fotografar()).toEqual(antes);
    const devolvidos = await devolverEmLote(rafael.em(), { ...doProjeto(), submissoes, motivo: " Falta a cota " }, nuncaRelata);
    expect(devolvidos).toEqual(submissoes.map((id) => ({ id, motivo: null })));
    for (const id of submissoes) expect(await submissao(id)).toMatchObject({ situacao: "DEVOLVIDA", motivo: "Falta a cota" });
  });

  it("publicar: sem ressalvas, com o arquivamento de cada um", async () => {
    const { rafael } = fluxo.projeto().pessoas;
    const primeira = await compartilhar("R00");
    await publicar(primeira, 0, { ressalvas: "Provisória" });
    await compartilhar("R01");
    const segunda = await compartilhar("R00", { folha: folha(2) });
    const emWip = await mandar("R00.pdf", { folha: folha(3) });
    const itens = [
      { documentoId: primeira, revisaoId: await idDaRevisao(primeira, 1) },
      await itemDe(emWip),
      await itemDe(segunda),
    ];
    expect(await publicarEmLote(rafael.em(), { ...doProjeto(), itens }, nuncaRelata)).toEqual([
      { id: itens[0].revisaoId, motivo: null },
      { id: itens[1].revisaoId, motivo: "Só uma revisão compartilhada pode ser publicada, e a R00 não está em Compartilhado." },
      { id: itens[2].revisaoId, motivo: null },
    ]);
    expect(await estados(primeira)).toEqual(["R00 ARQUIVADO", "R01 PUBLICADO"]);
    expect(await estados(segunda)).toEqual(["R00 PUBLICADO"]);
    expect((await revisoesDe(segunda))[0].ressalvas).toBeNull();
  });

  it("uma falha imprevista em um item não para os outros, não grava nada dele e não conta o que houve por dentro", async () => {
    const { rafael } = fluxo.projeto().pessoas;
    const pedidos = await comPedidos(3);
    const submissoes = pedidos.map(({ submissaoId }) => submissaoId);
    const relatar = vi.fn();
    const contexto = { ...rafael.em(), unitOfWork: caindoNoEvento(unitOfWork, (chamada) => chamada === 2) };
    expect(await aprovarEmLote(contexto, { ...doProjeto(), submissoes }, relatar)).toEqual([
      { id: submissoes[0], motivo: null },
      { id: submissoes[1], motivo: "Não foi possível concluir. Tente de novo." },
      { id: submissoes[2], motivo: null },
    ]);
    expect(relatar.mock.calls).toEqual([[expect.objectContaining({ message: expect.stringContaining("caiu") })]]);
    expect(await estados(pedidos[1].documentoId)).toEqual(["R00 WIP"]);
    expect(await submissao(submissoes[1])).toMatchObject({ situacao: "PENDENTE", decidida_por: null });
    expect(await eventos("REVISAO_COMPARTILHADA")).toHaveLength(2);
    // Repetir conclui o que faltou.
    expect(await aprovarEmLote(rafael.em(), { ...doProjeto(), submissoes: [submissoes[1]] }, nuncaRelata)).toEqual([
      { id: submissoes[1], motivo: null },
    ]);
  });

  it("vazio ou com mais de 50 é INVALIDO, nada muda, e um repetido conta uma vez só", async () => {
    const { rafael } = fluxo.projeto().pessoas;
    const [{ submissaoId, documentoId }] = await comPedidos(1);
    const publicavel = await itemDe(documentoId);
    const antes = await fotografar();
    const comTodos = (quantidade: number) => [
      aprovarEmLote(rafael.em(), { ...doProjeto(), submissoes: Array(quantidade).fill(submissaoId) }, nuncaRelata),
      devolverEmLote(rafael.em(), { ...doProjeto(), submissoes: Array(quantidade).fill(submissaoId), motivo: "x" }, nuncaRelata),
      publicarEmLote(rafael.em(), { ...doProjeto(), itens: Array(quantidade).fill(publicavel) }, nuncaRelata),
    ];
    for (const lote of comTodos(0)) {
      expect(await recusa(lote)).toEqual({ codigo: "INVALIDO", mensagem: "Selecione ao menos um item.", campo: "itens" });
    }
    for (const lote of comTodos(51)) {
      expect(await recusa(lote)).toEqual({ codigo: "INVALIDO", mensagem: "Decida até 50 itens de cada vez.", campo: "itens" });
    }
    expect(await fotografar()).toEqual(antes);
    const cinquenta = { ...doProjeto(), submissoes: Array(50).fill(submissaoId) };
    expect(await aprovarEmLote(rafael.em(), cinquenta, nuncaRelata)).toEqual([{ id: submissaoId, motivo: null }]);
  });

  it("quem não é da coordenação recebe a mesma recusa, exista o item ou não; quem não é do projeto, NAO_ENCONTRADO (C25)", async () => {
    const { ria, pessoas } = fluxo.projeto();
    const { ana, edu, obra, leitor } = pessoas;
    const [{ submissaoId, documentoId }] = await comPedidos(1);
    const item = await itemDe(documentoId);
    const deFora = { admin: await cenario.administrador(), estranho: await cenario.conta("estranho") };
    const antes = await fotografar();
    const lotes = (pessoa: Pessoa, submissoes: string[], itens: { documentoId: string; revisaoId: string }[]) => [
      aprovarEmLote(pessoa.em(), { projetoId: ria.id, submissoes }, nuncaRelata),
      devolverEmLote(pessoa.em(), { projetoId: ria.id, submissoes, motivo: "" }, nuncaRelata),
      publicarEmLote(pessoa.em(), { projetoId: ria.id, itens }, nuncaRelata),
    ];
    for (const [submissoes, itens] of [
      [[submissaoId], [item]],
      [[randomUUID()], [{ documentoId: randomUUID(), revisaoId: randomUUID() }]],
      [[], []],
    ]) {
      for (const [quem, pessoa] of Object.entries({ ana, edu, obra, leitor })) {
        for (const lote of lotes(pessoa, submissoes as string[], itens as (typeof item)[])) {
          expect(await codigoDoErro(lote), quem).toBe("NEGADO");
        }
      }
      for (const [quem, pessoa] of Object.entries(deFora)) {
        for (const lote of lotes(pessoa, submissoes as string[], itens as (typeof item)[])) {
          expect(await recusa(lote), quem).toEqual(INEXISTENTE);
        }
      }
    }
    expect(await fotografar()).toEqual(antes);
  });
});

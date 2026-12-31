import { describe, expect, it } from "vitest";
import { ErroDeDominio } from "@/core/domain/erros";
import { alterarMembro } from "@/core/use-cases/alterar-membro";
import { aprovarPedido, devolverPedido } from "@/core/use-cases/decidir-pedido";
import { cancelarPedido, pedirAprovacao } from "@/core/use-cases/pedir-aprovacao";
import { publicarRevisao } from "@/core/use-cases/publicar-revisao";
import type { Pessoa } from "../apoio/cenario";
import { usarArmazenamento } from "../apoio/envio";
import { usarServidorDeTeste } from "./apoio/servidor";

const { banco, cenario, disputarProjeto } = usarServidorDeTeste();
const { transferido, confirmar, enviar } = usarArmazenamento();

/** "OK" ou o motivo da recusa; qualquer outro erro, como um deadlock, aparece inteiro. */
const desfechos = (resultados: PromiseSettledResult<unknown>[]) =>
  resultados.map((resultado) => {
    if (resultado.status === "fulfilled") return "OK";
    const { reason } = resultado;
    return reason instanceof ErroDeDominio ? `${reason.codigo}: ${reason.message}` : `INESPERADO: ${String(reason)}`;
  });

const DECISOES = ["REVISAO_COMPARTILHADA", "PEDIDO_DEVOLVIDO", "PEDIDO_CANCELADO", "REVISAO_PUBLICADA", "REVISAO_ARQUIVADA"];

/** Com a `R00` em `WIP`, em PDF, e dois coordenadores, Rafael e Clara. */
async function montar(codigo: string) {
  const projeto = await cenario.projeto(codigo);
  const projetoId = projeto.id;
  const equipe = await cenario.equipe(projeto, "Arquitetura", ["ARQ"]);
  const ana = await cenario.membro(projeto, `${codigo.toLowerCase()}-ana`, "PROJETISTA", equipe.id);
  const rafael = projeto.coordenador;
  const clara = await cenario.membro(projeto, `${codigo.toLowerCase()}-clara`, "COORDENADOR");
  const nome = (final: string) => `${codigo}-ARQ-EX-PL-F001-${final}`;
  const { documentoId } = await enviar(ana, { projetoId, nome: nome("R00.pdf") });
  const [{ id: revisaoId }] = await banco<{ id: string }[]>`SELECT id FROM cde.revisao WHERE documento_id = ${documentoId}`;

  const pedir = () => pedirAprovacao(ana.em(), { projetoId, documentoId, numero: 0, versao: 1 });
  return {
    ana,
    rafael,
    clara,
    pedir,
    aprovar: (quem: Pessoa, submissaoId: string) => aprovarPedido(quem.em(), { projetoId, submissaoId }),
    devolver: (quem: Pessoa, submissaoId: string) => devolverPedido(quem.em(), { projetoId, submissaoId, motivo: "Rever" }),
    cancelar: (submissaoId: string) => cancelarPedido(ana.em(), { projetoId, submissaoId }),
    /** Rafael tira a coordenação de Clara. */
    rebaixarClara: (papel: "PROJETISTA" | "LEITOR") =>
      alterarMembro(rafael.em(), {
        projetoId,
        membroId: clara.membroId,
        papel,
        equipeId: papel === "PROJETISTA" ? equipe.id : null,
      }),
    publicar: (quem: Pessoa) => publicarRevisao(quem.em(), { projetoId, documentoId, revisaoId, ressalvas: null }),
    preparar: async (final: string) => {
      const envio = await transferido(ana, { projetoId, nome: nome(final) });
      return () => confirmar(ana, envio);
    },
    juntas: async (...acoes: (() => Promise<unknown>)[]) => desfechos(await disputarProjeto(projetoId, acoes)),
    /** Como `R01 WIP v2`. */
    revisoes: async () =>
      (
        await banco`SELECT numero, estado, versao_atual AS versao FROM cde.revisao WHERE documento_id = ${documentoId} ORDER BY numero`
      ).map(({ numero, estado, versao }) => `R0${numero} ${estado} v${versao}`),
    pedidos: async () =>
      (await banco`SELECT situacao, decidida_por AS quem FROM cde.submissao WHERE projeto_id = ${projetoId}`).map(
        ({ situacao, quem }) => ({ situacao, quem }),
      ),
    /** As mudanças de estado e as decisões gravadas, com quem as fez. */
    decisoes: async () =>
      (await banco`SELECT tipo, ator_usuario_id AS quem FROM cde.evento WHERE projeto_id = ${projetoId} ORDER BY id`)
        .filter(({ tipo }) => DECISOES.includes(tipo))
        .map(({ tipo, quem }) => ({ tipo, quem })),
  };
}
type Montagem = Awaited<ReturnType<typeof montar>>;

describe("duas decisões ao mesmo tempo sobre o mesmo pedido (F03, C27)", () => {
  type Decidir = (montagem: Montagem, submissaoId: string) => Promise<unknown>;
  interface Decisao {
    readonly decidir: Decidir;
    readonly quem: (montagem: Montagem) => Pessoa;
    readonly situacao: string;
    readonly evento: string;
    readonly estado: string;
    readonly recusa: string;
  }
  const APROVADA = { situacao: "APROVADA", evento: "REVISAO_COMPARTILHADA", estado: "COMPARTILHADO", recusa: "Já aprovada" };
  const RAFAEL_APROVA: Decisao = { ...APROVADA, quem: ({ rafael }) => rafael, decidir: (m, id) => m.aprovar(m.rafael, id) };
  const CLARA_APROVA: Decisao = { ...APROVADA, quem: ({ clara }) => clara, decidir: (m, id) => m.aprovar(m.clara, id) };
  const CLARA_DEVOLVE: Decisao = {
    quem: ({ clara }) => clara,
    decidir: (m, id) => m.devolver(m.clara, id),
    situacao: "DEVOLVIDA",
    evento: "PEDIDO_DEVOLVIDO",
    estado: "WIP",
    recusa: "Já devolvida",
  };
  const ANA_CANCELA: Decisao = {
    quem: ({ ana }) => ana,
    decidir: (m, id) => m.cancelar(id),
    situacao: "CANCELADA",
    evento: "PEDIDO_CANCELADO",
    estado: "WIP",
    recusa: "Pedido já cancelado",
  };

  it.each([
    ["DECA", "duas aprovações", RAFAEL_APROVA, CLARA_APROVA],
    ["DECB", "aprovar antes de devolver", RAFAEL_APROVA, CLARA_DEVOLVE],
    ["DECC", "devolver antes de aprovar", CLARA_DEVOLVE, RAFAEL_APROVA],
    ["DECD", "aprovar antes de cancelar", RAFAEL_APROVA, ANA_CANCELA],
    ["DECE", "cancelar antes de aprovar", ANA_CANCELA, RAFAEL_APROVA],
  ])("%s, %s: a primeira vale, e a outra recebe CONFLITO com o nome de quem decidiu", async (codigo, _, primeira, segunda) => {
    const montagem = await montar(codigo);
    const { submissaoId } = await montagem.pedir();
    const quem = primeira.quem(montagem).usuario;
    expect(
      await montagem.juntas(
        () => primeira.decidir(montagem, submissaoId),
        () => segunda.decidir(montagem, submissaoId),
      ),
    ).toEqual(["OK", `CONFLITO: ${primeira.recusa} por ${quem.nome}.`]);
    expect(await montagem.pedidos()).toEqual([{ situacao: primeira.situacao, quem: quem.id }]);
    expect(await montagem.revisoes()).toEqual([`R00 ${primeira.estado} v1`]);
    expect(await montagem.decisoes()).toEqual([{ tipo: primeira.evento, quem: quem.id }]);
  });
});

describe("quem deixa de coordenar enquanto espera a trava (F03, C27)", () => {
  it.each([
    ["PAPA", "PROJETISTA", "NEGADO: Só a coordenação aprova ou devolve um pedido."],
    // Fora da equipe, Clara deixa também de ver a revisão em WIP.
    ["PAPB", "LEITOR", "NAO_ENCONTRADO: Não encontrado."],
  ] as const)("%s: já como %s, não aprova nem devolve, e o pedido segue pendente", async (codigo, papel, recusa) => {
    const montagem = await montar(codigo);
    const { submissaoId } = await montagem.pedir();
    expect(
      await montagem.juntas(
        () => montagem.rebaixarClara(papel),
        () => montagem.aprovar(montagem.clara, submissaoId),
        () => montagem.devolver(montagem.clara, submissaoId),
      ),
    ).toEqual(["OK", recusa, recusa]);
    expect(await montagem.pedidos()).toEqual([{ situacao: "PENDENTE", quem: null }]);
    expect(await montagem.revisoes()).toEqual(["R00 WIP v1"]);
    expect(await montagem.decisoes()).toEqual([]);
  });
});

describe("pedir aprovação ao mesmo tempo que um envio do mesmo documento (F03, C28)", () => {
  const CONGELADA = "CONFLITO: A R00 espera a decisão da coordenação. Cancele o pedido para enviar outro arquivo.";

  it.each([
    ["ENVA", "uma versão nova", "R00.pdf", /^CONFLITO: A R00 mudou, e a versão atual é a v2/, ["R00 WIP v2"]],
    ["ENVB", "uma revisão nova", "R01.pdf", /^CONFLITO: .*a R00 não está em WIP/, ["R00 ARQUIVADO v1", "R01 WIP v1"]],
  ])("%s, %s antes: o arquivo entra, e o pedido do que a pessoa via é recusado", async (codigo, _, final, recusa, revisoes) => {
    const montagem = await montar(codigo);
    const confirmarEste = await montagem.preparar(final);
    expect(await montagem.juntas(confirmarEste, montagem.pedir)).toEqual(["OK", expect.stringMatching(recusa)]);
    expect(await montagem.revisoes()).toEqual(revisoes);
    expect(await montagem.pedidos()).toEqual([]);
  });

  it.each([
    ["ENVC", "uma versão nova", "R00.pdf"],
    ["ENVD", "outro formato da mesma versão", "R00.dwg"],
    ["ENVE", "uma revisão nova", "R01.pdf"],
  ])("%s, %s depois: o pedido vale, e o arquivo é recusado", async (codigo, _, final) => {
    const montagem = await montar(codigo);
    const confirmarEste = await montagem.preparar(final);
    expect(await montagem.juntas(montagem.pedir, confirmarEste)).toEqual(["OK", CONGELADA]);
    expect(await montagem.revisoes()).toEqual(["R00 WIP v1"]);
    expect(await montagem.pedidos()).toEqual([{ situacao: "PENDENTE", quem: null }]);
  });
});

it("duas publicações ao mesmo tempo da mesma revisão: uma publicação, um evento, e a outra recebe CONFLITO (F03, C29)", async () => {
  const montagem = await montar("PUBL");
  const { rafael, clara } = montagem;
  const { submissaoId } = await montagem.pedir();
  await montagem.aprovar(clara, submissaoId);
  expect(await montagem.juntas(() => montagem.publicar(rafael), () => montagem.publicar(clara))).toEqual([
    "OK",
    `CONFLITO: Já publicada por ${rafael.usuario.nome}.`,
  ]);
  expect(await montagem.revisoes()).toEqual(["R00 PUBLICADO v1"]);
  expect(await montagem.decisoes()).toEqual([
    { tipo: "REVISAO_COMPARTILHADA", quem: clara.usuario.id },
    { tipo: "REVISAO_PUBLICADA", quem: rafael.usuario.id },
  ]);
});

import { describe, expect, it } from "vitest";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import type { ApontamentoNoDocumento, DocumentoDaPessoa, RevisaoAberta } from "@/core/use-cases/abrir-documento";
import { mostrarFluxo } from "./pedido";

const EM = new Date("2026-03-10T15:00:00Z");
const NEGADA = { permitida: false, motivoDoBloqueio: null };
const PERMITIDA = { permitida: true, motivoDoBloqueio: null };
const BLOQUEADA = { permitida: true, motivoDoBloqueio: "A R01 espera a decisão da coordenação." };
const SEM_ACOES: RevisaoAberta["allowedActions"] = {
  retomar: NEGADA,
  pedirAprovacao: NEGADA,
  cancelarPedido: NEGADA,
  aprovar: NEGADA,
  devolver: NEGADA,
  publicar: NEGADA,
};
const versao = (numero: number, atual: boolean) => ({ numero, atual, criadaEm: EM, oQueMudou: [], arquivos: [] });
const revisao = (numero: number, estado: EstadoDaRevisao, mudancas: Partial<RevisaoAberta> = {}): RevisaoAberta => ({
  id: `r${numero}`,
  numero,
  rxx: `R0${numero}`,
  estado,
  codigo: "RIA-ARQ-EX-PL-F001",
  titulo: "Térreo",
  atualizadaEm: EM,
  vigencia: null,
  arquivos: [],
  versoesInternas: null,
  soNaAnterior: [],
  ressalvas: null,
  textoDoPedido: null,
  situacaoDoPedido: null,
  pedidos: null,
  allowedActions: SEM_ACOES,
  ...mudancas,
});
const pedido = (mudancas: Partial<NonNullable<RevisaoAberta["pedidos"]>[number]> = {}) => ({
  submissaoId: "s1",
  situacao: "PENDENTE" as const,
  rxx: "R01",
  versao: 2,
  oQueMudou: "Cota\nda escada",
  motivo: null,
  quemPediu: "Pedro",
  pedidaEm: EM,
  quemDecidiu: null,
  decididaEm: null,
  ...mudancas,
});
const daEquipe = { versoesInternas: [versao(2, true), versao(1, false)], pedidos: [], situacaoDoPedido: "SEM_PEDIDO" } as const;
const PUBLICADA = revisao(0, "PUBLICADO");

const mostrar = (
  revisoes: readonly RevisaoAberta[],
  naTela: Parameters<typeof mostrarFluxo>[2],
  enviarRevisao: DocumentoDaPessoa["allowedActions"]["enviarRevisao"] = NEGADA,
) => mostrarFluxo("p", { revisoes, allowedActions: { enviarRevisao, mover: NEGADA } }, naTela);

describe("o fluxo de aprovação na tela (F03)", () => {
  it("quem não pode nada nem sabe de pedidos não recebe nem os campos", () => {
    expect(mostrar([revisao(1, "WIP"), PUBLICADA], { rxx: "R01" })).toEqual({});
  });

  it("pedir leva a versão que está na tela, e não existe em uma anterior (C35)", () => {
    const wip = revisao(1, "WIP", { ...daEquipe, allowedActions: { ...SEM_ACOES, pedirAprovacao: PERMITIDA } });
    expect(mostrar([wip, PUBLICADA], { rxx: "R01" }, PERMITIDA)).toEqual({
      pedir: { rotulo: "Pedir aprovação", rxx: "R01", versao: "v2", dados: { numero: 1, versao: 2 } },
      enviar: { estado: PERMITIDA, endereco: "/p/p/enviar" },
    });
    expect(mostrar([wip, PUBLICADA], { rxx: "R00" }).pedir!.rotulo).toBe("Pedir aprovação da R01");
    expect(mostrar([wip, PUBLICADA], { rxx: "R01", emVersaoAnterior: true })).toEqual({});
  });

  it("o pendente diz quem pediu, com o texto, o cancelamento e o motivo do envio bloqueado (C35)", () => {
    const pendente = revisao(1, "WIP", {
      ...daEquipe,
      situacaoDoPedido: "PENDENTE",
      pedidos: [pedido()],
      allowedActions: { ...SEM_ACOES, cancelarPedido: PERMITIDA },
    });
    const fluxo = {
      pedido: {
        situacao: "PENDENTE",
        rxx: "R01",
        versao: "v2",
        quem: "Pedro",
        quando: expect.stringContaining("10/03/2026"),
        oQueMudou: "Cota\nda escada",
      },
      cancelar: { submissaoId: "s1", rxx: "R01" },
      enviar: { estado: BLOQUEADA, endereco: "/p/p/enviar" },
    };
    expect(mostrar([pendente, PUBLICADA], { rxx: "R01" }, BLOQUEADA)).toEqual(fluxo);
    // Também com outra revisão na tela: é a do pedido que bloqueia o envio.
    expect(mostrar([pendente, PUBLICADA], { rxx: "R00" }, BLOQUEADA)).toEqual(fluxo);
    const daCoordenacao = { ...pendente, allowedActions: { ...SEM_ACOES, aprovar: PERMITIDA, devolver: PERMITIDA } };
    expect(Object.keys(mostrar([daCoordenacao], { rxx: "R01" }))).toEqual(["pedido"]);
  });

  it("a devolvida diz quem devolveu e o motivo; com uma versão nova, deixa de dizer (C36)", () => {
    const devolvido = pedido({ situacao: "DEVOLVIDA", quemDecidiu: "Carla", decididaEm: EM, motivo: "Falta a \u202Ecota" });
    const devolvida = revisao(1, "WIP", { ...daEquipe, situacaoDoPedido: "DEVOLVIDO", pedidos: [devolvido] });
    expect(mostrar([devolvida], { rxx: "R01" }).pedido).toMatchObject({
      situacao: "DEVOLVIDO",
      quem: "Carla",
      motivo: "Falta a \uFFFDcota",
    });
    expect(mostrar([{ ...devolvida, situacaoDoPedido: "SEM_PEDIDO" }], { rxx: "R01" })).toEqual({});
  });

  it("as ressalvas e o texto aprovado são os da revisão na tela, para todos os que a veem (C34, C38)", () => {
    const publicada = { ...PUBLICADA, ressalvas: "Conferir\no shaft", textoDoPedido: "Escada nova" };
    expect(mostrar([revisao(1, "COMPARTILHADO"), publicada], { rxx: "R00" })).toEqual({
      ressalvas: "Conferir\no shaft",
      oQueMudou: "Escada nova",
    });
    expect(mostrar([revisao(1, "COMPARTILHADO"), publicada], { rxx: "R01" })).toEqual({});
  });

  it("inclui em pedir apenas apontamentos em aberto de origem ou fase seguinte (F04, C45)", () => {
    const wip = revisao(1, "WIP", { ...daEquipe, allowedActions: { ...SEM_ACOES, pedirAprovacao: PERMITIDA } });
    const semAcoesApont = Object.fromEntries(
      [
        "editar",
        "vincularPrancha",
        "editarPosicao",
        "anexarImagem",
        "removerImagem",
        "gerirVisibilidade",
        "iniciar",
        "resolver",
        "encerrar",
        "reabrir",
        "comentar",
      ].map((k) => [k, NEGADA]),
    ) as ApontamentoNoDocumento["allowedActions"];
    const base: ApontamentoNoDocumento = {
      id: "ap1",
      disciplinaId: "arq",
      documentoId: "d1",
      revisaoId: "r1",
      revisaoOrigemRxx: "R01",
      documentoOrigemCodigo: "RIA-ARQ-EX-PL-F001",
      relacao: "ORIGEM",
      visibilidade: "INTERNO",
      equipesVisiveis: [],
      titulo: "Interno aberto",
      pavimento: "Térreo",
      local: null,
      prioridade: "MEDIA",
      status: "ABERTO",
      prazo: "2027-02-20",
      estaEmAberto: true,
      estaVencido: false,
      responsavel: { id: "u1", nome: "Ana" },
      autor: { id: "u1", nome: "Ana" },
      posicao: null,
      totalComentarios: 0,
      totalImagens: 0,
      allowedActions: semAcoesApont,
    };
    const fluxo = mostrarFluxo(
      "p",
      {
        revisoes: [wip, PUBLICADA],
        allowedActions: { enviarRevisao: NEGADA, mover: NEGADA },
        disciplina: { id: "arq", codigo: "ARQ", nome: "Arquitetura", equipeId: "eq-arq" },
        equipe: "Arquitetura",
        apontamentos: [
          base,
          { ...base, id: "ap2", titulo: "Já resolvido", status: "RESOLVIDO", visibilidade: "TODAS_EQUIPES" },
          { ...base, id: "ap3", titulo: "Encerrado", status: "ENCERRADO", estaEmAberto: false },
          { ...base, id: "ap4", titulo: "Relacionado", relacao: "RELACIONADO" },
          { ...base, id: "ap5", titulo: "Da fase anterior", relacao: "FASE_SEGUINTE", visibilidade: "TODAS_EQUIPES" },
        ],
      },
      { rxx: "R01" },
    );
    expect(fluxo.pedir?.apontamentosEmAberto).toMatchObject([
      { id: "ap1", podeResolver: true, podeLiberar: true, equipeDaDisciplinaId: "eq-arq" },
      { id: "ap2", podeResolver: false, podeLiberar: false },
      { id: "ap5", podeResolver: true, podeLiberar: false },
    ]);
  });
});

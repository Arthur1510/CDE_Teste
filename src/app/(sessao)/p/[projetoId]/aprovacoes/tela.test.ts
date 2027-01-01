import { describe, expect, it } from "vitest";
import { descreverFase } from "@/core/domain/fase";
import type { FilaListada } from "@/core/use-cases/listar-fila";
import type { ItemDaFila, PedidoExibido } from "@/core/use-cases/mostrar-decisao";
import type { DecisaoPreparada } from "@/core/use-cases/preparar-decisao";
import {
  descreverArquivamento,
  descreverDestinoAgendado,
  descreverMaisNova,
  descreverQuemPassaAVer,
  mostrarDecisao,
} from "./decisao";
import { enderecoDasAprovacoes } from "./endereco";
import { montarTela } from "./tela";

const AGORA = new Date("2026-12-31T12:00:00Z");
const EM = new Date("2026-12-29T12:00:00Z");
const PODE = { permitida: true, motivoDoBloqueio: null };
const NAO_PODE = { permitida: false, motivoDoBloqueio: null };
const DISCIPLINA = { id: "arq", codigo: "ARQ", nome: "Arquitetura" };

const pedido = (mudancas: Partial<PedidoExibido> = {}): PedidoExibido => ({
  submissaoId: "s1",
  situacao: "PENDENTE",
  rxx: "R01",
  versao: 2,
  oQueMudou: "Cota da escada",
  motivo: null,
  quemPediu: "Pedro",
  pedidaEm: EM,
  quemDecidiu: null,
  decididaEm: null,
  ...mudancas,
});
const item = (revisaoId: string, mudancas: Partial<ItemDaFila> = {}): ItemDaFila => ({
  documentoId: `doc-${revisaoId}`,
  revisaoId,
  codigo: "RIA-ARQ-EX-PL-F001",
  titulo: "Térreo",
  rxx: "R01",
  versaoInterna: 2,
  disciplina: DISCIPLINA,
  fase: descreverFase("EXECUTIVO"),
  equipe: "Arquitetura",
  compartilhadaEm: null,
  pedido: pedido(),
  devolucaoAnterior: null,
  vaiParaArquivado: null,
  maisNova: null,
  conteudoProprio: false,
  ...mudancas,
});
const compartilhada = (revisaoId: string, mudancas: Partial<ItemDaFila> = {}) =>
  item(revisaoId, {
    compartilhadaEm: EM,
    pedido: pedido({ situacao: "APROVADA", quemDecidiu: "Carla", decididaEm: EM }),
    ...mudancas,
  });
const preparar = (deQue: ItemDaFila, mudancas: Partial<DecisaoPreparada> = {}): DecisaoPreparada => ({
  ...deQue,
  arquivos: [],
  valendo: null,
  acesso: { daRevisao: { ganham: [], perdem: [] }, daArquivada: null },
  allowedActions: { pedirAprovacao: NAO_PODE, cancelarPedido: NAO_PODE, aprovar: PODE, devolver: PODE, publicar: NAO_PODE },
  ...mudancas,
});
const fila = (mudancas: Partial<FilaListada> = {}): FilaListada => ({
  tipo: "PEDIDO",
  disciplinas: [DISCIPLINA],
  disciplinaId: null,
  totais: { PEDIDO: 2, PUBLICACAO: 1 },
  pagina: 1,
  porPagina: 50,
  itens: [item("a"), item("b")],
  allowedActions: { aprovar: PODE, devolver: PODE, publicar: PODE },
  ...mudancas,
});
const montar = (listada: FilaListada, naUrl: string | null = null, preparada: DecisaoPreparada | null = null) =>
  montarTela({ projetoId: "p", fila: listada, item: naUrl, preparada, agora: AGORA });

describe("o endereço de Aprovações", () => {
  it("guarda aba, disciplina, página e item, e omite o que está no padrão", () => {
    expect(enderecoDasAprovacoes("p")).toBe("/p/p/aprovacoes");
    expect(enderecoDasAprovacoes("p", { tipo: "PUBLICACAO", disciplinaId: "arq", pagina: 2, item: "a" })).toBe(
      "/p/p/aprovacoes?aba=publicar&disciplina=arq&pagina=2&item=a",
    );
  });
});

describe("a tela Aprovações", () => {
  it("as abas trazem os totais, mantêm a disciplina e largam o item e a página", () => {
    const { abas } = montar(fila({ disciplinaId: "arq", pagina: 2 }), "a");
    expect(abas).toEqual([
      { nome: "Pedidos (2)", endereco: "/p/p/aprovacoes?disciplina=arq", atual: true },
      { nome: "Publicar (1)", endereco: "/p/p/aprovacoes?aba=publicar&disciplina=arq", atual: false },
    ]);
  });

  it("o pedido diz quem pediu e há quanto tempo; a compartilhada, só quando", () => {
    const [doPedido] = montar(fila()).itens;
    expect(doPedido).toMatchObject({ submissaoId: "s1", versao: "v2", quem: "Pedro", quando: "29/12/2026 09:00", haQuanto: "há 2 dias" });
    const [daCompartilhada] = montar(fila({ tipo: "PUBLICACAO", itens: [compartilhada("a")] })).itens;
    for (const campo of ["submissaoId", "versao", "quem"]) expect(daCompartilhada).not.toHaveProperty(campo);
  });

  it("vazia, diz se nada espera, se é o filtro ou se a página não existe", () => {
    const vazia = { itens: [], totais: { PEDIDO: 0, PUBLICACAO: 0 } };
    expect(montar(fila()).vazio).toBeNull();
    expect(montar(fila(vazia)).vazio).toEqual({ motivo: "NADA" });
    expect(montar(fila({ ...vazia, disciplinaId: "arq" })).vazio).toEqual({
      motivo: "FILTRO",
      disciplina: "ARQ · Arquitetura",
      limpar: "/p/p/aprovacoes",
    });
    expect(montar(fila({ itens: [], pagina: 3 })).vazio).toEqual({ motivo: "PAGINA", primeira: "/p/p/aprovacoes" });
  });

  it("as páginas mantêm a aba e o filtro", () => {
    const { paginas } = montar(fila({ disciplinaId: "arq", pagina: 2, totais: { PEDIDO: 102, PUBLICACAO: 0 } }));
    expect(paginas).toEqual({
      resumo: "51 a 52 de 102 pedidos",
      anterior: "/p/p/aprovacoes?disciplina=arq",
      proxima: "/p/p/aprovacoes?disciplina=arq&pagina=3",
    });
    expect(montar(fila({ totais: { PEDIDO: 1, PUBLICACAO: 0 } })).paginas.resumo).toBe("1 pedido");
  });

  it("depois de decidir, abre o próximo; do único de uma página, volta à anterior", () => {
    expect(montar(fila(), "a").proximo).toBe("/p/p/aprovacoes?item=b");
    expect(montar(fila({ itens: [item("a")] }), "a").proximo).toBe("/p/p/aprovacoes");
    expect(montar(fila({ itens: [item("a")], pagina: 3 }), "a").proximo).toBe("/p/p/aprovacoes?pagina=2");
  });
});

describe("a mesa", () => {
  it("traz quem pediu, o que mudou, a devolução anterior e a que vale hoje, com link", () => {
    const devolucaoAnterior = pedido({ situacao: "DEVOLVIDA", versao: 1, motivo: "Falta a cota", quemDecidiu: "Rafael", decididaEm: EM });
    const { mesa } = montar(fila(), "a", preparar(item("a", { devolucaoAnterior }), { valendo: { rxx: "R00", estado: "PUBLICADO" } }));
    expect(mesa).toMatchObject({
      estado: "WIP",
      pedida: { quem: "Pedro", quando: "29/12/2026 09:00" },
      oQueMudou: "Cota da escada",
      devolucao: { rxx: "R01", versao: "v1", quem: "Rafael", motivo: "Falta a cota" },
      valendo: { rxx: "R00", estado: "PUBLICADO", endereco: "/p/p/documentos/doc-a?rev=R00" },
      enderecoDoDocumento: "/p/p/documentos/doc-a?rev=R01",
    });
    expect(mesa).not.toHaveProperty("pdf");
    expect(mesa).not.toHaveProperty("compartilhada");
  });

  it("de um item da outra aba, já não há o que decidir aqui", () => {
    expect(montar(fila(), "a", preparar(compartilhada("a"))).mesa).toBeNull();
    expect(montar(fila({ tipo: "PUBLICACAO", itens: [] }), "a", preparar(item("a"))).mesa).toBeNull();
    expect(montar(fila({ tipo: "PUBLICACAO", itens: [] }), "a", preparar(compartilhada("a"))).mesa).toMatchObject({
      estado: "COMPARTILHADO",
      compartilhada: { quem: "Carla", quando: "29/12/2026 09:00" },
    });
  });
});

describe("a decisão", () => {
  const pessoa = (nome: string, equipe: string | null) => ({ nome, equipe, estados: ["COMPARTILHADO" as const] });
  const decisao = mostrarDecisao(
    preparar(item("a", { vaiParaArquivado: { rxx: "R00", estado: "COMPARTILHADO" } }), {
      acesso: {
        daRevisao: { ganham: [pessoa("Ana", "Estrutura"), pessoa("Bia", null), pessoa("Caio", "Elétrica"), pessoa("Davi", "Estrutura")], perdem: [] },
        daArquivada: { ganham: [], perdem: [pessoa("Ana", "Estrutura")] },
      },
    }),
  );

  it("agrupa quem passa a ver por equipe, e por último quem não é de nenhuma", () => {
    expect(decisao.passamAVer).toEqual([
      { equipe: "Elétrica", pessoas: ["Caio"] },
      { equipe: "Estrutura", pessoas: ["Ana", "Davi"] },
      { pessoas: ["Bia"] },
    ]);
    expect(descreverQuemPassaAVer(decisao)).toBe(
      "4 pessoas passam a ver a R01: equipe Elétrica, equipe Estrutura e 1 fora das equipes.",
    );
    expect(descreverQuemPassaAVer({ rxx: "R01", passamAVer: [] })).toBe("Ninguém mais passa a ver a R01.");
  });

  it("diz o que vai para Arquivado e quem deixa de ver", () => {
    expect(descreverArquivamento(decisao)).toBe("A R00 vai para Arquivado, e 1 pessoa deixa de vê-la.");
    expect(descreverArquivamento({})).toBeNull();
  });

  it("o aviso da mais nova muda com a situação do pedido dela", () => {
    expect(descreverMaisNova({ rxx: "R02", pedido: "SEM_PEDIDO" }, "R01")).toBe(
      "A R02, mais nova, está em WIP. Publicar a R01 não muda nada nela.",
    );
    expect(descreverMaisNova({ rxx: "R02", pedido: "PENDENTE" }, "R01")).toContain("espera a sua decisão");
    expect(descreverMaisNova({ rxx: "R02", pedido: "DEVOLVIDO" }, "R01")).toContain("foi devolvida");
  });

  it("formata apontamentos em aberto e destinos agendados sem bloquear a decisão (F04, C45/C47)", () => {
    expect(descreverDestinoAgendado({ destino: "RESOLVER" })).toBe("Será marcado como resolvido nesta revisão");
    expect(
      descreverDestinoAgendado({
        destino: "LIBERAR_VISIBILIDADE",
        novaVisibilidade: "TODAS_EQUIPES",
        novasEquipes: [],
        novoResponsavel: null,
      }),
    ).toBe("Será liberado para todas as equipes");
    expect(
      descreverDestinoAgendado({
        destino: "LIBERAR_VISIBILIDADE",
        novaVisibilidade: "EQUIPES_SELECIONADAS",
        novasEquipes: [
          { id: "e1", nome: "Arquitetura" },
          { id: "e2", nome: "Estrutura" },
        ],
        novoResponsavel: { id: "u2", nome: "Carla" },
      }),
    ).toBe("Será liberado para: Arquitetura, Estrutura · Novo responsável: Carla");

    const comApontamentos = item("a", {
      apontamentosEmAberto: [
        {
          id: "ap1",
          titulo: "Ajustar pilar",
          status: "ABERTO",
          prioridade: "ALTA",
          visibilidade: "INTERNO",
          pavimento: "Térreo",
          prazo: "2027-02-10",
          estaVencido: true,
          responsavelNome: "Pedro",
          destinoAgendado: { destino: "RESOLVER" },
        },
      ],
    });
    const telaComApont = montar(fila({ itens: [comApontamentos] }), "a", preparar(comApontamentos));
    expect(telaComApont.itens[0].apontamentosEmAberto).toBe(1);
    expect(telaComApont.mesa?.decisao.apontamentosEmAberto).toEqual([
      {
        id: "ap1",
        titulo: "Ajustar pilar",
        status: "ABERTO",
        visibilidade: "INTERNO",
        pavimento: "Térreo",
        prazoFormatado: "10/02/2027",
        estaVencido: true,
        responsavelNome: "Pedro",
        destinoAgendadoTexto: "Será marcado como resolvido nesta revisão",
      },
    ]);
  });
});

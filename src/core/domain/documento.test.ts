import { describe, expect, it } from "vitest";
import {
  arquivarWip,
  arquivosDaVersao,
  compartilharRevisao,
  conferirArquivoDiferente,
  destinoDoArquivo,
  formatosNaAnterior,
  motivoDoCongelamento,
  motivoParaNaoRetomar,
  numerosAceitos,
  problemaDaAnotacao,
  publicarRevisao,
  retomarRevisao,
  revisaoExibida,
  revisaoVigente,
  descricaoAnterior,
  tituloExibido,
  versaoDoProximoArquivo,
  vigenciaDaRevisao,
  wipMaisNovo,
  type EstadoDaRevisao,
  type PedidoDaRevisao,
  type Revisao,
} from "./documento";
import type { Formato } from "./formato";

const rev = (numero: number, estado: EstadoDaRevisao) => ({ numero, estado });

describe("RXX aceito (F02B, C01)", () => {
  it("é só o 0 sem documento", () => {
    expect(numerosAceitos([])).toEqual([0]);
  });

  it("com revisão em WIP, é o dela ou o maior + 1, em qualquer ordem", () => {
    expect(numerosAceitos([rev(0, "WIP")])).toEqual([0, 1]);
    expect(numerosAceitos([rev(2, "WIP"), rev(0, "PUBLICADO"), rev(1, "COMPARTILHADO")])).toEqual([2, 3]);
    expect(numerosAceitos([rev(0, "ARQUIVADO"), rev(1, "COMPARTILHADO"), rev(2, "WIP")])).toEqual([2, 3]);
  });

  it("depois de uma retomada, o maior é o da arquivada: um número nunca é reutilizado", () => {
    expect(numerosAceitos([rev(3, "ARQUIVADO"), rev(1, "WIP"), rev(2, "ARQUIVADO"), rev(0, "PUBLICADO")])).toEqual([1, 4]);
  });

  it.each<EstadoDaRevisao>(["COMPARTILHADO", "PUBLICADO", "ARQUIVADO"])("é só o maior + 1 sem WIP: %s", (estado) => {
    expect(numerosAceitos([rev(0, estado)])).toEqual([1]);
    expect(numerosAceitos([rev(9, estado), rev(3, "ARQUIVADO"), rev(10, "COMPARTILHADO")])).toEqual([11]);
  });
});

const arquivo = (formato: Formato, versaoInterna: number, sha256 = `${formato}${versaoInterna}`) => ({
  formato,
  versaoInterna,
  sha256,
});

describe("versão interna (C02)", () => {
  it("a primeira versão recebe todos os formatos ainda ausentes", () => {
    expect(versaoDoProximoArquivo(1, [], "PDF")).toBe(1);
    expect(versaoDoProximoArquivo(1, [arquivo("PDF", 1)], "DWG")).toBe(1);
  });

  it("formato já enviado na atual abre a próxima, que herda os demais", () => {
    const v1 = [arquivo("PDF", 1), arquivo("DWG", 1)];
    expect(versaoDoProximoArquivo(1, v1, "PDF")).toBe(2);

    const v2 = [...v1, arquivo("PDF", 2)];
    expect(arquivosDaVersao(v2, 1)).toEqual(v1);
    expect(arquivosDaVersao(v2, 2)).toEqual([arquivo("PDF", 2), arquivo("DWG", 1)]);
  });

  it("o formato apenas herdado é trocado na versão atual, e o que nunca veio entra nela", () => {
    const v2 = [arquivo("PDF", 1), arquivo("DWG", 1), arquivo("PDF", 2)];
    expect(versaoDoProximoArquivo(2, v2, "DWG")).toBe(2);
    expect(versaoDoProximoArquivo(2, v2, "IFC")).toBe(2);
    expect(versaoDoProximoArquivo(2, v2, "PDF")).toBe(3);
  });

  it.each<[Formato, Formato]>([["PDF", "DWG"], ["DWG", "PDF"]])(
    "%s e %s alterados formam uma só v2, com os dois novos",
    (primeiro, segundo) => {
      const v1 = [arquivo("PDF", 1), arquivo("DWG", 1)];
      expect(versaoDoProximoArquivo(1, v1, primeiro)).toBe(2);
      const comUm = [...v1, arquivo(primeiro, 2)];
      expect(versaoDoProximoArquivo(2, comUm, segundo)).toBe(2);
      const v2 = [...comUm, arquivo(segundo, 2)];
      expect(arquivosDaVersao(v2, 2)).toEqual([arquivo("PDF", 2), arquivo("DWG", 2)]);
      expect(versaoDoProximoArquivo(2, v2, primeiro)).toBe(3);
    },
  );

  it("a herança traz o arquivo mais novo de cada formato, em qualquer ordem", () => {
    const todos = [arquivo("PDF", 3), arquivo("DWG", 2), arquivo("PDF", 1), arquivo("DWG", 1), arquivo("PDF", 2)];
    expect(arquivosDaVersao(todos, 3)).toEqual([arquivo("PDF", 3), arquivo("DWG", 2)]);
    expect(arquivosDaVersao(todos, 2)).toEqual([arquivo("PDF", 2), arquivo("DWG", 2)]);
    expect(arquivosDaVersao(todos, 0)).toEqual([]);
  });

  it("recusa só o arquivo igual ao do mesmo formato na versão atual", () => {
    const revisao = { numero: 1, versaoAtual: 2 };
    const arquivos = [arquivo("PDF", 1, "a"), arquivo("PDF", 2, "b"), arquivo("DWG", 1, "c")];
    const conferir = (formato: Formato, sha256: string) =>
      conferirArquivoDiferente(revisao, arquivos, { formato, sha256 });
    for (const [formato, sha256] of [["PDF", "b"], ["DWG", "c"]] as const) {
      expect(() => conferir(formato, sha256)).toThrow(
        expect.objectContaining({ codigo: "CONFLITO", message: "Este arquivo é igual ao que já está na R01 v2." }),
      );
    }
    for (const [formato, sha256] of [["PDF", "a"], ["DWG", "b"], ["IFC", "b"]] as const) {
      expect(() => conferir(formato, sha256)).not.toThrow();
    }
  });
});

interface Recebida extends Pick<Revisao, "numero" | "estado" | "versaoAtual"> {
  readonly arquivos: readonly ReturnType<typeof arquivo>[];
  readonly submissoes: readonly PedidoDaRevisao[];
}
const recebida = (
  numero: number,
  estado: EstadoDaRevisao,
  arquivos: Recebida["arquivos"] = [arquivo("PDF", 1, `R0${numero}`)],
  submissoes: Recebida["submissoes"] = [],
): Recebida => ({
  numero,
  estado,
  versaoAtual: Math.max(...arquivos.map(({ versaoInterna }) => versaoInterna)),
  arquivos,
  submissoes,
});

describe("onde o arquivo entra (F02B, C03)", () => {
  const emWip = recebida(2, "WIP", [arquivo("PDF", 1), arquivo("DWG", 1), arquivo("PDF", 2)]);
  const revisoes = [recebida(0, "PUBLICADO"), emWip, recebida(1, "COMPARTILHADO")];

  it("com o RXX da WIP, completa a versão atual ou abre a próxima, sem arquivar nada", () => {
    expect(destinoDoArquivo(revisoes, 2, "PDF")).toEqual({ naWip: emWip, versao: 3, aArquivar: null });
    expect(destinoDoArquivo(revisoes, 2, "DWG")).toEqual({ naWip: emWip, versao: 2, aArquivar: null });
  });

  it("com o próximo, cria a revisão na v1 e arquiva só a que estava em WIP", () => {
    expect(destinoDoArquivo(revisoes, 3, "PDF")).toEqual({ naWip: null, versao: 1, aArquivar: emWip });
    const semWip = revisoes.filter((revisao) => revisao !== emWip);
    expect(destinoDoArquivo(semWip, 2, "PDF")).toEqual({ naWip: null, versao: 1, aArquivar: null });
    expect(destinoDoArquivo([], 0, "PDF")).toEqual({ naWip: null, versao: 1, aArquivar: null });
  });
});

describe("versão encerrada pela devolução (F03, C07)", () => {
  const v1 = [arquivo("PDF", 1), arquivo("DWG", 1)];
  const comPedidos = (arquivos: Recebida["arquivos"], ...submissoes: PedidoDaRevisao[]) =>
    recebida(1, "WIP", arquivos, submissoes);
  const versaoDo = (formato: Formato, wip: Recebida) => destinoDoArquivo([recebida(0, "PUBLICADO"), wip], 1, formato).versao;

  it.each<Formato>(["PDF", "DWG", "IFC"])("o próximo %s abre outra, e ela herda os demais", (formato) => {
    const devolvida = comPedidos(v1, { situacao: "DEVOLVIDA", versao: 1 });
    expect(destinoDoArquivo([devolvida], 1, formato)).toEqual({ naWip: devolvida, versao: 2, aArquivar: null });
    const naV2 = arquivosDaVersao([...v1, arquivo(formato, 2)], 2);
    expect(naV2).toHaveLength(formato === "IFC" ? 3 : 2);
    expect(naV2).toEqual(expect.arrayContaining([arquivo(formato, 2), ...v1.filter((um) => um.formato !== formato)]));
  });

  it("a versão aberta depois recebe os outros formatos, como na F02B", () => {
    const corrigida = comPedidos([...v1, arquivo("PDF", 2)], { situacao: "DEVOLVIDA", versao: 1 });
    expect(versaoDo("DWG", corrigida)).toBe(2);
    expect(versaoDo("PDF", corrigida)).toBe(3);
  });

  it("depois de um cancelamento, só abre outra se o formato já foi enviado nela", () => {
    const cancelada = comPedidos([arquivo("PDF", 1)], { situacao: "CANCELADA", versao: 1 });
    expect(versaoDo("DWG", cancelada)).toBe(1);
    expect(versaoDo("PDF", cancelada)).toBe(2);
  });

  it("cancelar um pedido feito depois da devolução não reabre a versão avaliada", () => {
    const pedidos = [{ situacao: "CANCELADA", versao: 1 }, { situacao: "DEVOLVIDA", versao: 1 }] as const;
    expect(versaoDo("DWG", comPedidos([arquivo("PDF", 1)], ...pedidos))).toBe(2);
  });

  it("a revisão seguinte continua começando na v1", () => {
    const devolvida = comPedidos(v1, { situacao: "DEVOLVIDA", versao: 1 });
    expect(destinoDoArquivo([devolvida], 2, "PDF")).toEqual({ naWip: null, versao: 1, aArquivar: devolvida });
  });
});

describe("motivo do congelamento (F03, C06)", () => {
  const pedido = (situacao: PedidoDaRevisao["situacao"]) => [{ situacao, versao: 1 }];
  const anterior = { numero: 0, submissoes: pedido("APROVADA") };

  it("diz qual revisão espera e como sair, conforme o que se tentou", () => {
    const revisoes = [anterior, { numero: 1, submissoes: [...pedido("DEVOLVIDA"), ...pedido("PENDENTE")] }];
    expect(motivoDoCongelamento(revisoes, "ENVIAR")).toBe(
      "A R01 espera a decisão da coordenação. Cancele o pedido para enviar outro arquivo.",
    );
    expect(motivoDoCongelamento(revisoes, "RETOMAR")).toBe(
      "A R01 espera a decisão da coordenação. Cancele o pedido para retomar uma revisão.",
    );
  });

  it.each<PedidoDaRevisao["situacao"]>(["APROVADA", "DEVOLVIDA", "CANCELADA"])("pedido em %s não congela", (situacao) => {
    expect(motivoDoCongelamento([anterior, { numero: 1, submissoes: pedido(situacao) }], "ENVIAR")).toBeNull();
    expect(motivoDoCongelamento([], "ENVIAR")).toBeNull();
  });
});

const JA = new Date("2027-01-10T12:00:00Z");
const completa = (numero: number, estado: EstadoDaRevisao, compartilhadaEm: Date | null = null): Revisao => ({
  id: `r${numero}`,
  documentoId: "d1",
  numero,
  estado,
  versaoAtual: numero + 1,
  versaoDoPadrao: 1,
  codigo: "RIA-ARQ-EX-PL-F001",
  descricao: null,
  titulo: "Planta F001",
  criadaEm: JA,
  compartilhadaEm,
  publicadaEm: null,
  publicadaPor: null,
  ressalvas: null,
});

describe("arquivar e retomar (F02B, C03 e C07)", () => {
  it("arquivar a WIP só muda o estado", () => {
    const wip = completa(1, "WIP");
    expect(arquivarWip(wip)).toEqual({ ...wip, estado: "ARQUIVADO" });
  });

  it("vale para arquivada maior que todas as já compartilhadas, inclusive as que foram arquivadas depois", () => {
    const revisoes = [
      completa(0, "PUBLICADO", JA),
      completa(1, "ARQUIVADO"),
      completa(2, "ARQUIVADO", JA),
      completa(3, "ARQUIVADO"),
      completa(4, "ARQUIVADO"),
      completa(5, "WIP"),
    ];
    const motivos = revisoes.map((revisao) => motivoParaNaoRetomar(revisao, revisoes));
    const substituida = "A R02 já foi compartilhada: nem ela nem as anteriores voltam. Envie a R06.";
    expect(motivos).toEqual([
      "Só uma revisão arquivada pode ser retomada, e a R00 não está em Arquivado.",
      substituida,
      substituida,
      null,
      null,
      "Só uma revisão arquivada pode ser retomada, e a R05 não está em Arquivado.",
    ]);
  });

  it("a retomada e a que estava em WIP trocam de estado, e só isso muda", () => {
    const [arquivada, publicada, wip] = [completa(1, "ARQUIVADO"), completa(0, "PUBLICADO", JA), completa(2, "WIP")];
    const troca = retomarRevisao(arquivada, [wip, arquivada, publicada]);
    expect(troca).toEqual({ retomada: { ...arquivada, estado: "WIP" }, arquivada: { ...wip, estado: "ARQUIVADO" } });
    // E a arquivada agora também pode voltar.
    expect(motivoParaNaoRetomar(troca.arquivada!, [troca.arquivada!, troca.retomada, publicada])).toBeNull();
  });

  it("sem WIP, nada é arquivado; fora do limite, é CONFLITO com o motivo", () => {
    const [compartilhada, arquivada] = [completa(1, "COMPARTILHADO", JA), completa(2, "ARQUIVADO")];
    expect(retomarRevisao(arquivada, [arquivada, compartilhada])).toEqual({
      retomada: { ...arquivada, estado: "WIP" },
      arquivada: null,
    });
    const antiga = completa(0, "ARQUIVADO");
    expect(() => retomarRevisao(antiga, [arquivada, compartilhada, antiga])).toThrow(
      expect.objectContaining({ codigo: "CONFLITO", message: expect.stringContaining("A R01 já foi compartilhada") }),
    );
  });
});

describe("compartilhar (F03, C01)", () => {
  const AGORA = new Date("2027-02-01T12:00:00Z");
  const [publicada, compartilhada] = [completa(0, "PUBLICADO", JA), completa(1, "COMPARTILHADO", JA)];
  const [antiga, wip] = [completa(2, "ARQUIVADO"), completa(3, "WIP")];

  it("a WIP passa a compartilhada, com a data, e só a compartilhada anterior é arquivada", () => {
    expect(compartilharRevisao(wip, [antiga, publicada, wip, compartilhada], AGORA)).toEqual({
      compartilhada: { ...wip, estado: "COMPARTILHADO", compartilhadaEm: AGORA },
      arquivada: { ...compartilhada, estado: "ARQUIVADO" },
    });
  });

  it("sem compartilhada anterior, nada é arquivado: a publicada não muda", () => {
    expect(compartilharRevisao(wip, [publicada, antiga, wip], AGORA).arquivada).toBeNull();
  });

  it.each<EstadoDaRevisao>(["COMPARTILHADO", "PUBLICADO", "ARQUIVADO"])("fora do WIP é CONFLITO: %s", (estado) => {
    const outra = completa(1, estado, JA);
    expect(() => compartilharRevisao(outra, [outra], AGORA)).toThrow(
      expect.objectContaining({
        codigo: "CONFLITO",
        message: "Só uma revisão em WIP pode ser compartilhada, e a R01 não está em WIP.",
      }),
    );
  });
});

describe("publicar (F03, C02)", () => {
  const POR = { usuarioId: "rafael", agora: new Date("2027-02-01T12:00:00Z") };
  const [publicada, compartilhada] = [completa(0, "PUBLICADO", JA), completa(1, "COMPARTILHADO", JA)];
  const [antiga, wip] = [completa(2, "ARQUIVADO"), completa(3, "WIP")];
  const publicar = (revisao: Revisao, revisoes: readonly Revisao[], ressalvas: string | null = null) =>
    publicarRevisao(revisao, revisoes, { ressalvas, quemPublicou: "Rafael Nogueira" }, POR);
  const erro = (codigo: string, mensagem: string) => expect.objectContaining({ codigo, message: mensagem });

  it("a compartilhada passa a publicada, com o mesmo RXX, e só a publicada anterior é arquivada", () => {
    expect(publicar(compartilhada, [wip, antiga, compartilhada, publicada])).toEqual({
      publicada: {
        ...compartilhada,
        estado: "PUBLICADO",
        publicadaEm: POR.agora,
        publicadaPor: "rafael",
        ressalvas: null,
      },
      arquivada: { ...publicada, estado: "ARQUIVADO" },
    });
    expect(publicar(compartilhada, [antiga, wip, compartilhada]).arquivada).toBeNull();
  });

  it("WIP, arquivada ou já publicada é CONFLITO; na última, com quem publicou", () => {
    for (const revisao of [wip, antiga]) {
      expect(() => publicar(revisao, [revisao])).toThrow(
        erro("CONFLITO", `Só uma revisão compartilhada pode ser publicada, e a R0${revisao.numero} não está em Compartilhado.`),
      );
    }
    expect(() => publicar(publicada, [publicada], "")).toThrow(erro("CONFLITO", "Já publicada por Rafael Nogueira."));
  });

  it("ressalvas são opcionais; se pedidas, não podem estar em branco (C08)", () => {
    const comRessalvas = (texto: string) => publicar(compartilhada, [compartilhada], texto).publicada.ressalvas;
    expect(comRessalvas(" Conferir\r\no shaft ")).toBe("Conferir\no shaft");
    expect(comRessalvas("x".repeat(1000))).toHaveLength(1000);
    for (const texto of ["", " \n ", "\u200b", "x".repeat(1001), "a\u000bb", "a\u0000"]) {
      expect(() => comRessalvas(texto)).toThrow(expect.objectContaining({ codigo: "INVALIDO", campo: "ressalvas" }));
    }
  });
});

it("nas ressalvas, a tabulação vira espaço (F03, C08)", () => {
  const compartilhada = completa(1, "COMPARTILHADO", JA);
  const dados = { ressalvas: "Eixo B\tcota\n\tselo", quemPublicou: null };
  const { publicada } = publicarRevisao(compartilhada, [compartilhada], dados, { usuarioId: "rafael", agora: JA });
  expect(publicada.ressalvas).toBe("Eixo B cota\n selo");
});

describe("formatos que só estão em uma revisão anterior", () => {
  const revisao = (numero: number, ...formatos: Formato[]) => ({ numero, arquivos: formatos.map((formato) => ({ formato })) });

  it("aponta, para cada um que falta, a anterior mais próxima que o tem, na ordem do catálogo", () => {
    const revisoes = [revisao(0, "IFC", "DWG", "PDF"), revisao(3, "RVT"), revisao(1, "DWG"), revisao(2, "PDF")];
    expect(formatosNaAnterior(revisoes[3], revisoes)).toEqual([
      { formato: "DWG", numero: 1 },
      { formato: "IFC", numero: 0 },
    ]);
    expect(formatosNaAnterior(revisoes[0], revisoes)).toEqual([]);
  });
});

describe("anotação de trabalho (F02B, C29)", () => {
  it("aceita vazia e até 200 caracteres", () => {
    for (const texto of ["", "Cota da escada", "x".repeat(200)]) expect(problemaDaAnotacao(texto)).toBeNull();
    expect(problemaDaAnotacao("x".repeat(201))).toBe("Texto com 201 caracteres. Use até 200.");
    expect(problemaDaAnotacao("a\u0000")).toBe("Texto com caracteres invisíveis que não podem ser usados. Digite-o de novo.");
  });
});

describe("título exibido (C04)", () => {
  const nome = { tipo: "Planta", folha: "F001", anterior: null };

  it("é a descrição do nome; sem ela, a digitada", () => {
    expect(tituloExibido({ ...nome, descricao: "Térreo", digitado: "Outro" })).toBe("Térreo");
    expect(tituloExibido({ ...nome, descricao: null, digitado: "Outro" })).toBe("Outro");
  });

  it("sem nenhuma, é tipo e folha, ou só a folha se o padrão não tiver tipo", () => {
    expect(tituloExibido({ ...nome, descricao: null, digitado: null })).toBe("Planta F001");
    expect(tituloExibido({ ...nome, tipo: null, folha: "001", descricao: null, digitado: null })).toBe("001");
  });

  it("sem descrição nem título digitado, fica o anterior", () => {
    const anterior = "Pavimento térreo";
    expect(tituloExibido({ ...nome, descricao: null, digitado: null, anterior })).toBe(anterior);
    expect(tituloExibido({ ...nome, descricao: null, digitado: "Outro", anterior })).toBe("Outro");
    expect(tituloExibido({ ...nome, descricao: "Do nome", digitado: null, anterior })).toBe("Do nome");
  });

  it("o anterior é o da revisão mais nova que tem um, em qualquer ordem", () => {
    expect(descricaoAnterior([])).toBeNull();
    expect(descricaoAnterior([{ ...rev(0, "WIP"), descricao: null }])).toBeNull();
    const revisoes = [
      { ...rev(0, "PUBLICADO"), descricao: "A" },
      { ...rev(2, "WIP"), descricao: null },
      { ...rev(1, "COMPARTILHADO"), descricao: "B" },
    ];
    expect(descricaoAnterior(revisoes)).toBe("B");
    expect(descricaoAnterior(revisoes.toReversed())).toBe("B");
  });

  it("depois de uma retomada, o da arquivada não passa às outras, mesmo que a retomada não tenha um (F02B)", () => {
    const arquivada = { ...rev(1, "ARQUIVADO"), descricao: "B" };
    expect(descricaoAnterior([{ ...rev(0, "WIP"), descricao: "A" }, arquivada])).toBe("A");
    expect(descricaoAnterior([{ ...rev(0, "WIP"), descricao: null }, arquivada])).toBeNull();
    // Só arquivadas: não há outra de onde tirá-lo.
    expect(descricaoAnterior([{ ...rev(0, "ARQUIVADO"), descricao: "A" }, arquivada])).toBe("B");
  });
});

describe("revisão vigente e exibida (C12)", () => {
  /** Quem decide o que cada um vê é a visibilidade; aqui, só o resultado dela importa. */
  const VISTOS_POR = {
    obra: ["PUBLICADO"],
    projetista: ["COMPARTILHADO", "PUBLICADO"],
    coordenador: ["WIP", "COMPARTILHADO", "PUBLICADO", "ARQUIVADO"],
  } satisfies Record<string, EstadoDaRevisao[]>;
  const visiveis = (quem: keyof typeof VISTOS_POR, revisoes: ReturnType<typeof rev>[]) =>
    revisoes.filter(({ estado }) => VISTOS_POR[quem].some((visto) => visto === estado));

  const R00_PUBLICADA = rev(0, "PUBLICADO");
  const R01_COMPARTILHADA = rev(1, "COMPARTILHADO");
  const R02_EM_WIP = rev(2, "WIP");
  const TODAS = [R02_EM_WIP, R00_PUBLICADA, R01_COMPARTILHADA];

  it("para R00 publicada e R01 compartilhada, a obra vê a R00, e o projetista, a R01", () => {
    expect(revisaoVigente(visiveis("obra", TODAS))).toBe(R00_PUBLICADA);
    expect(revisaoVigente(visiveis("projetista", TODAS))).toBe(R01_COMPARTILHADA);
    expect(revisaoVigente(visiveis("coordenador", TODAS))).toBe(R01_COMPARTILHADA);
  });

  it("é a de maior RXX, ainda que a publicada seja a mais nova", () => {
    expect(revisaoVigente([rev(10, "PUBLICADO"), rev(9, "COMPARTILHADO")])).toEqual(rev(10, "PUBLICADO"));
  });

  it("WIP e arquivada nunca são vigentes", () => {
    expect(revisaoVigente([R02_EM_WIP, rev(3, "ARQUIVADO")])).toBeNull();
    expect(revisaoVigente([])).toBeNull();
  });

  it("em Todos, exibe a vigente; sem ela, a WIP", () => {
    expect(revisaoExibida(TODAS)).toBe(R01_COMPARTILHADA);
    expect(revisaoExibida([R02_EM_WIP])).toBe(R02_EM_WIP);
    expect(revisaoExibida([])).toBeNull();
  });

  it("em uma pasta de estado, exibe a daquele estado; em Arquivado, a de maior RXX", () => {
    const comArquivadas = [rev(0, "ARQUIVADO"), rev(2, "ARQUIVADO"), rev(1, "ARQUIVADO"), rev(3, "PUBLICADO"), rev(4, "WIP")];
    expect(revisaoExibida(comArquivadas, "ARQUIVADO")).toEqual(rev(2, "ARQUIVADO"));
    expect(revisaoExibida(comArquivadas, "PUBLICADO")).toEqual(rev(3, "PUBLICADO"));
    expect(revisaoExibida(comArquivadas, "WIP")).toEqual(rev(4, "WIP"));
    expect(revisaoExibida(comArquivadas, "COMPARTILHADO")).toBeNull();
  });

  it("avisa do WIP mais novo que a revisão exibida, só se ele for visível", () => {
    expect(wipMaisNovo(TODAS, R01_COMPARTILHADA)).toBe(R02_EM_WIP);
    expect(wipMaisNovo(visiveis("projetista", TODAS), R01_COMPARTILHADA)).toBeNull();
    expect(wipMaisNovo(TODAS, R02_EM_WIP)).toBeNull();
  });

  it("o selo depende de quem olha, e WIP não tem selo", () => {
    expect(vigenciaDaRevisao(R00_PUBLICADA, visiveis("obra", TODAS))).toBe("VIGENTE");
    expect(vigenciaDaRevisao(R00_PUBLICADA, visiveis("projetista", TODAS))).toBe("SUBSTITUIDA");
    expect(vigenciaDaRevisao(R01_COMPARTILHADA, visiveis("projetista", TODAS))).toBe("VIGENTE");
    expect(vigenciaDaRevisao(R02_EM_WIP, TODAS)).toBeNull();
    expect(vigenciaDaRevisao(R02_EM_WIP, [R02_EM_WIP])).toBeNull();
  });

  it("uma arquivada mais nova que a vigente não foi substituída por ela: não tem selo (F02B)", () => {
    const [vigente, retomada, arquivada] = [rev(1, "COMPARTILHADO"), rev(2, "WIP"), rev(3, "ARQUIVADO")];
    const todas = [arquivada, retomada, vigente, rev(0, "ARQUIVADO")];
    expect(todas.map((uma) => vigenciaDaRevisao(uma, todas))).toEqual([null, null, "VIGENTE", "SUBSTITUIDA"]);
  });
});

import { describe, expect, it } from "vitest";
import {
  arquivosDaVersao,
  conferirArquivoDiferente,
  numeroEsperado,
  revisaoExibida,
  revisaoVigente,
  descricaoAnterior,
  tituloExibido,
  versaoDoProximoArquivo,
  vigenciaDaRevisao,
  wipMaisNovo,
  type EstadoDaRevisao,
} from "./documento";
import type { Formato } from "./formato";

const rev = (numero: number, estado: EstadoDaRevisao) => ({ numero, estado });

describe("RXX esperado (C01)", () => {
  it("é 0 sem documento", () => {
    expect(numeroEsperado([])).toBe(0);
  });

  it("é o mesmo enquanto houver revisão em WIP, em qualquer ordem", () => {
    expect(numeroEsperado([rev(0, "WIP")])).toBe(0);
    expect(numeroEsperado([rev(2, "WIP"), rev(0, "PUBLICADO"), rev(1, "COMPARTILHADO")])).toBe(2);
    expect(numeroEsperado([rev(0, "ARQUIVADO"), rev(1, "COMPARTILHADO"), rev(2, "WIP")])).toBe(2);
  });

  it.each<EstadoDaRevisao>(["COMPARTILHADO", "PUBLICADO", "ARQUIVADO"])("é o maior + 1 sem WIP: %s", (estado) => {
    expect(numeroEsperado([rev(0, estado)])).toBe(1);
    expect(numeroEsperado([rev(9, estado), rev(3, "ARQUIVADO"), rev(10, "COMPARTILHADO")])).toBe(11);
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

  it("formato já presente abre a próxima, que herda os demais", () => {
    const v1 = [arquivo("PDF", 1), arquivo("DWG", 1)];
    expect(versaoDoProximoArquivo(1, v1, "PDF")).toBe(2);

    const v2 = [...v1, arquivo("PDF", 2)];
    expect(arquivosDaVersao(v2, 1)).toEqual(v1);
    expect(arquivosDaVersao(v2, 2)).toEqual([arquivo("PDF", 2), arquivo("DWG", 1)]);
  });

  it("o formato herdado conta como presente, e o que nunca veio entra na versão atual", () => {
    const v2 = [arquivo("PDF", 1), arquivo("DWG", 1), arquivo("PDF", 2)];
    expect(versaoDoProximoArquivo(2, v2, "DWG")).toBe(3);
    expect(versaoDoProximoArquivo(2, v2, "IFC")).toBe(2);
  });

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
    expect(descricaoAnterior([{ numero: 0, descricao: null }])).toBeNull();
    const revisoes = [{ numero: 0, descricao: "A" }, { numero: 2, descricao: null }, { numero: 1, descricao: "B" }];
    expect(descricaoAnterior(revisoes)).toBe("B");
    expect(descricaoAnterior(revisoes.toReversed())).toBe("B");
  });
});

describe("revisão vigente e exibida (C12)", () => {
  /** Quem decide o que cada um vê é a visibilidade; aqui, só o resultado dela importa. */
  const VISTOS_POR = {
    obra: ["PUBLICADO"],
    projetista: ["COMPARTILHADO", "PUBLICADO", "ARQUIVADO"],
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
});

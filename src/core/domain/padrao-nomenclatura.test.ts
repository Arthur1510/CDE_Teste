import { describe, expect, it } from "vitest";
import {
  chaveDaPrancha,
  identificarDefinicao,
  exemploDeNome,
  lerDefinicao,
  lerNomeDeArquivo,
  mesmaDefinicao,
  PADRAO_INICIAL,
  padraoInicial,
  proximaVersao,
  type CampoDoPadrao,
  type DefinicaoDoPadrao,
  type DefinicaoInformada,
} from "./padrao-nomenclatura";

const DISCIPLINAS = [
  { codigo: "ARQ", nome: "Arquitetura" },
  { codigo: "EST", nome: "Estrutura" },
];

const ler = (nome: string, definicao: DefinicaoDoPadrao = PADRAO_INICIAL) =>
  lerNomeDeArquivo(nome, { definicao, codigoDaObra: "RIA", disciplinas: DISCIPLINAS });

const problemas = (nome: string, definicao?: DefinicaoDoPadrao) =>
  Object.fromEntries(ler(nome, definicao).campos.flatMap(({ nome: campo, problema }) => (problema ? [[campo, problema]] : [])));

const BLOCO: CampoDoPadrao = { tipo: "EXTRA", id: "bloco", nome: "Bloco", codigos: ["A", "B"] };
const COM_BLOCO: DefinicaoDoPadrao = {
  ...PADRAO_INICIAL,
  campos: [PADRAO_INICIAL.campos[0], BLOCO, ...PADRAO_INICIAL.campos.slice(1)],
};

describe("leitura de um nome no padrão inicial (C05)", () => {
  it.each([
    "RIA-ARQ-EX-PL-F001-R00.pdf",
    "ria-arq-ex-pl-f001-r00.pdf",
    "RIA-ARQ-EX-PL-F001-R00",
    "  ria-arq-ex-pl-f001-r00.DWG ",
  ])("%s resulta no documento e na revisão", (nome) => {
    const { documento, campos } = ler(nome);
    expect(documento).toEqual({
      codigo: "RIA-ARQ-EX-PL-F001",
      revisao: "R00",
      disciplina: "ARQ",
      fase: "EXECUTIVO",
      tipo: "PL",
      folha: "F001",
      extras: [],
      descricao: null,
    });
    expect(campos.map(({ nome: campo, valor, significado }) => [campo, valor, significado])).toEqual([
      ["Obra", "RIA", null],
      ["Disciplina", "ARQ", "Arquitetura"],
      ["Fase", "EX", "Executivo"],
      ["Tipo", "PL", "Planta"],
      ["Folha", "F001", null],
      ["Revisão", "R00", null],
    ]);
  });
});

describe("nomes com problema (C06)", () => {
  it("devolve todos os erros, cada um no seu campo", () => {
    const nome = "IPE-ARQT-XX-PZ-001-00.pdf";
    expect(ler(nome).documento).toBeNull();
    expect(ler(nome).campos).toHaveLength(6);
    expect(problemas(nome)).toEqual({
      Obra: "Obra “IPE” não é a deste projeto. Use RIA.",
      Disciplina: "Disciplina “ARQT” não existe neste projeto. Escolha um código da lista: ARQ ou EST.",
      Fase: "Fase “XX” não existe no padrão. Use EP, AP, LG, PE ou EX.",
      Tipo: "Tipo “PZ” não existe no padrão. Use PL, CT, FA, DT, MD, LM ou MO.",
      Folha: "Folha “001” está fora do formato. Use F e 3 dígitos, como F001.",
      Revisão: "Revisão “00” está fora do formato. Use R e 2 dígitos, como R00.",
    });
  });

  it("aponta só o campo errado e mantém os demais válidos", () => {
    expect(Object.keys(problemas("RIA-ARQ-EX-PL-F01-R00"))).toEqual(["Folha"]);
    expect(Object.keys(problemas("RIA-ARQ-EX-PL-F001-R1"))).toEqual(["Revisão"]);
    expect(problemas("RIA--EX-PL-F001-R00")).toEqual({
      Disciplina: "Disciplina em branco. Escolha um código da lista: ARQ ou EST.",
    });
  });

  it.each([
    ["RIA-ARQ-EX-PL-F001.pdf", 5],
    ["RIA-ARQ-EX-PL-F001-R00-final.pdf", 7],
    ["planta.pdf", 1],
    ["", 0],
    [".pdf", 0],
  ])("em %j, informa a quantidade esperada e a encontrada", (nome, camposEncontrados) => {
    expect(ler(nome)).toEqual({ camposEsperados: 6, camposEncontrados, campos: [], documento: null });
  });

  it("não confunde letras parecidas com as do código", () => {
    expect(Object.keys(problemas("rıa-ARQ-EX-PL-F001-R00"))).toEqual(["Obra"]);
    expect(Object.keys(problemas("RIA-ARQ-EX-PL-F٠٠١-R00"))).toEqual(["Folha"]);
  });
});

describe("padrão alterado (C07)", () => {
  it("respeita ordem, separador, códigos de fase, formato da folha e campos extras", () => {
    const definicao = lerDefinicao({
      campos: [{ tipo: "FASE" }, { tipo: "REVISAO" }, BLOCO, { tipo: "OBRA" }, { tipo: "FOLHA" }, { tipo: "DISCIPLINA" }, { tipo: "TIPO" }],
      separador: "_",
      fases: { ...PADRAO_INICIAL.fases, EXECUTIVO: "PEX" },
      tipos: [{ codigo: "PLT", nome: "Planta" }],
      folha: { prefixo: "", digitos: 4 },
    });
    expect(ler("pex_r07_b_ria_0012_est_plt.dwg", definicao).documento).toEqual({
      codigo: "PEX_B_RIA_0012_EST_PLT",
      revisao: "R07",
      disciplina: "EST",
      fase: "EXECUTIVO",
      tipo: "PLT",
      folha: "0012",
      extras: [{ id: "bloco", nome: "Bloco", codigo: "B" }],
      descricao: null,
    });
    expect(problemas("EX_R07_C_RIA_F012_EST_PL", definicao)).toEqual({
      Fase: "Fase “EX” não existe no padrão. Use EP, AP, LG, PE ou PEX.",
      Bloco: "Bloco “C” não existe no padrão. Use A ou B.",
      Folha: "Folha “F012” está fora do formato. Use 4 dígitos, como 0001.",
      Tipo: "Tipo “PL” não existe no padrão. Use PLT.",
    });
    expect(ler("PEX-R07-B-RIA-0012-EST-PLT", definicao)).toMatchObject({ camposEsperados: 7, camposEncontrados: 1 });
  });

  it("o exemplo do padrão é sempre um nome válido nele", () => {
    expect(exemploDeNome(PADRAO_INICIAL, { obra: "RIA", disciplina: "ARQ" })).toBe("RIA-ARQ-EX-PL-F001-R00");
    const exemplo = exemploDeNome({ ...COM_BLOCO, separador: "_" }, { obra: "RIA", disciplina: "EST" });
    expect(exemplo).toBe("RIA_A_EST_EX_PL_F001_R00");
    expect(ler(exemplo, { ...COM_BLOCO, separador: "_" }).documento).not.toBeNull();
  });
});

describe("a mesma prancha entre fases (C08)", () => {
  const chave = (nome: string, definicao: DefinicaoDoPadrao) => chaveDaPrancha(ler(nome, definicao).documento!);

  it("é reconhecida por disciplina, tipo, folha e campos extras, sem fase nem revisão", () => {
    const executivo = chave("RIA-A-ARQ-EX-PL-F001-R00", COM_BLOCO);
    expect(chave("RIA-A-ARQ-AP-PL-F001-R03", COM_BLOCO)).toBe(executivo);
    for (const outra of [
      "RIA-B-ARQ-EX-PL-F001-R00",
      "RIA-A-EST-EX-PL-F001-R00",
      "RIA-A-ARQ-EX-CT-F001-R00",
      "RIA-A-ARQ-EX-PL-F002-R00",
    ]) {
      expect(chave(outra, COM_BLOCO), outra).not.toBe(executivo);
    }
  });

  it("não depende da ordem dos campos", () => {
    const zona: CampoDoPadrao = { tipo: "EXTRA", id: "zona", nome: "Zona", codigos: ["A", "B"] };
    const blocoEZona = { ...PADRAO_INICIAL, campos: [BLOCO, zona, ...PADRAO_INICIAL.campos] };
    const zonaEBloco = { ...PADRAO_INICIAL, campos: [zona, BLOCO, ...PADRAO_INICIAL.campos] };
    expect(chave("A-B-RIA-ARQ-EX-PL-F001-R00", blocoEZona)).toBe(chave("B-A-RIA-ARQ-EX-PL-F001-R00", zonaEBloco));
    expect(chave("A-B-RIA-ARQ-EX-PL-F001-R00", blocoEZona)).not.toBe(chave("A-B-RIA-ARQ-EX-PL-F001-R00", zonaEBloco));
  });
});

describe("regras do padrão (C04)", () => {
  const recusado = (mudanca: Partial<DefinicaoInformada>) => {
    try {
      lerDefinicao({ ...PADRAO_INICIAL, ...mudanca });
      return null;
    } catch (erro) {
      const { codigo, campo } = erro as { codigo: string; campo?: string };
      return [codigo, campo];
    }
  };
  const extra = (nome: string, codigos: string[] = ["A"]) => ({ tipo: "EXTRA", nome, codigos });
  const comExtras = (...extras: object[]) => ({ campos: [...PADRAO_INICIAL.campos, ...extras] as DefinicaoInformada["campos"] });

  it("o inicial é válido e é o combinado com o projeto", () => {
    expect(lerDefinicao(PADRAO_INICIAL)).toEqual(PADRAO_INICIAL);
    expect(padraoInicial("p1")).toEqual({ projetoId: "p1", versao: 1, definicao: PADRAO_INICIAL });
  });

  it("exige os cinco campos obrigatórios, uma vez cada, e o tipo no máximo uma", () => {
    for (const { tipo } of PADRAO_INICIAL.campos) {
      const semEle = recusado({ campos: PADRAO_INICIAL.campos.filter((campo) => campo.tipo !== tipo) });
      expect(semEle, tipo).toEqual(tipo === "TIPO" ? null : ["INVALIDO", "campos"]);
      expect(recusado(comExtras({ tipo })), tipo).toEqual(["INVALIDO", "campos"]);
    }
    expect(recusado(comExtras({ tipo: "PAVIMENTO" }))).toEqual(["INVALIDO", "campos"]);
    expect(recusado({ campos: PADRAO_INICIAL.campos.toReversed() })).toBeNull();
  });

  it("aceita até 3 extras, com nome próprio e lista não vazia", () => {
    expect(recusado(comExtras(extra("Bloco"), extra("Zona"), extra("Pavimento")))).toBeNull();
    expect(recusado(comExtras(extra("A"), extra("B"), extra("C"), extra("D")))).toEqual(["INVALIDO", "campos"]);
    expect(recusado(comExtras(extra("Bloco", [])))).toEqual(["INVALIDO", "campos.6.codigos"]);
    expect(recusado(comExtras(extra(" ")))).toEqual(["INVALIDO", "campos.6.nome"]);
    expect(recusado(comExtras(extra("Bloco"), extra("bloco")))).toEqual(["INVALIDO", "campos.7.nome"]);
    expect(recusado(comExtras(extra("Fase")))).toEqual(["INVALIDO", "campos.6.nome"]);
  });

  it.each(["A-B", "A_B", "pl", "ÇA", "", "ABCDEFG", "P L", "PL\n"])("recusa o código %j em qualquer lista", (codigo) => {
    expect(recusado({ tipos: [{ codigo, nome: "Planta" }] })).toEqual(["INVALIDO", "tipos.0.codigo"]);
    expect(recusado({ fases: { ...PADRAO_INICIAL.fases, LEGAL: codigo } })).toEqual(["INVALIDO", "fases.LEGAL"]);
    expect(recusado(comExtras(extra("Bloco", ["A", codigo])))).toEqual(["INVALIDO", "campos.6.codigos"]);
  });

  it("recusa código repetido na mesma lista, mas não entre listas", () => {
    const planta = { codigo: "PL", nome: "Planta" };
    expect(recusado({ tipos: [planta, { codigo: "PL", nome: "Outra" }] })).toEqual(["INVALIDO", "tipos.1.codigo"]);
    expect(recusado({ fases: { ...PADRAO_INICIAL.fases, EXECUTIVO: "AP" } })).toEqual(["INVALIDO", "fases.EXECUTIVO"]);
    expect(recusado(comExtras(extra("Bloco", ["A", "A"])))).toEqual(["INVALIDO", "campos.6.codigos"]);
    expect(recusado({ tipos: [planta], fases: { ...PADRAO_INICIAL.fases, EXECUTIVO: "PL" } })).toBeNull();
  });

  it("recusa separador, tipos, fases e folha fora do previsto", () => {
    for (const separador of [".", " ", "", "--"]) expect(recusado({ separador })).toEqual(["INVALIDO", "separador"]);
    expect(recusado({ tipos: [] })).toEqual(["INVALIDO", "tipos"]);
    expect(recusado({ tipos: [{ codigo: "PL", nome: "" }] })).toEqual(["INVALIDO", "tipos.0.nome"]);
    expect(recusado({ fases: {} })).toEqual(["INVALIDO", "fases.ESTUDO_PRELIMINAR"]);
    for (const prefixo of ["ABC", "f", "1", "-"]) {
      expect(recusado({ folha: { prefixo, digitos: 3 } })).toEqual(["INVALIDO", "folha.prefixo"]);
    }
    for (const digitos of [1, 5, 2.5, Number.NaN]) {
      expect(recusado({ folha: { prefixo: "F", digitos } })).toEqual(["INVALIDO", "folha.digitos"]);
    }
  });
});

/** O padrão inicial com a descrição na posição indicada: 6 é o fim. */
const comDescricao = (posicao = 6, separador: DefinicaoDoPadrao["separador"] = "-"): DefinicaoDoPadrao => ({
  ...PADRAO_INICIAL,
  separador,
  campos: PADRAO_INICIAL.campos.toSpliced(posicao, 0, { tipo: "DESCRICAO" }),
});
/** Um nome no padrão de `comDescricao`. Sem `descricao`, o campo falta. */
const nomeCom = (descricao: string | null, posicao = 6, separador = "-", revisao = "R00") => {
  const codigos = ["RIA", "ARQ", "EX", "PL", "F001", revisao];
  return (descricao === null ? codigos : codigos.toSpliced(posicao, 0, descricao)).join(separador);
};
const POSICOES = [0, 1, 3, 5, 6];

describe("campo Descrição no padrão (C39)", () => {
  const campos = (...tipos: string[]) => ({ ...PADRAO_INICIAL, campos: tipos.map((tipo) => ({ tipo })) });
  const obrigatorios = PADRAO_INICIAL.campos.map(({ tipo }) => tipo);

  it("não vem no padrão inicial, entra em qualquer posição e pode sair", () => {
    expect(obrigatorios).not.toContain("DESCRICAO");
    for (const posicao of POSICOES) {
      const definicao = comDescricao(posicao);
      expect(lerDefinicao(definicao)).toEqual(definicao);
      expect(mesmaDefinicao(definicao, PADRAO_INICIAL)).toBe(false);
    }
    const atual = { projetoId: "p1", versao: 2, definicao: comDescricao() };
    expect(proximaVersao(atual, PADRAO_INICIAL, 2, [])?.definicao).toEqual(PADRAO_INICIAL);
  });

  it("aparece no máximo uma vez, e nada além do tipo é guardado", () => {
    expect(() => lerDefinicao(campos(...obrigatorios, "DESCRICAO", "DESCRICAO"))).toThrow(
      expect.objectContaining({ codigo: "INVALIDO", campo: "campos" }),
    );
    const enviado = { tipo: "DESCRICAO", id: "x", nome: "Título", codigos: ["A"] };
    expect(lerDefinicao({ ...PADRAO_INICIAL, campos: [...PADRAO_INICIAL.campos, enviado] })).toEqual(comDescricao());
  });

  it("o nome Descrição é reservado, qualquer que seja a forma de escrevê-lo", () => {
    for (const nome of ["Descrição", "DESCRIÇÃO", "descric\u0327a\u0303o"]) {
      const extra = { tipo: "EXTRA", nome, codigos: ["A"] };
      expect(() => lerDefinicao({ ...PADRAO_INICIAL, campos: [...PADRAO_INICIAL.campos, extra] }), nome).toThrow(
        expect.objectContaining({
          codigo: "INVALIDO",
          campo: "campos.6.nome",
          message: `${nome} é um nome reservado do padrão. Dê outro nome a este campo.`,
        }),
      );
    }
  });

  it("o exemplo a inclui e continua sendo um nome válido", () => {
    for (const posicao of POSICOES) {
      for (const separador of ["-", "_"] as const) {
        const definicao = comDescricao(posicao, separador);
        const exemplo = exemploDeNome(definicao, { obra: "RIA", disciplina: "ARQ" });
        expect(ler(exemplo, definicao).documento, exemplo).toMatchObject({ descricao: expect.stringMatching(/\S/) });
      }
    }
  });
});

describe("leitura da descrição (C40)", () => {
  const descricaoDe = (nome: string, definicao: DefinicaoDoPadrao) => ler(nome, definicao).documento?.descricao;

  it.each(POSICOES)("na posição %i, fica como foi escrita, com o separador dentro, e pode faltar", (posicao) => {
    for (const separador of ["-", "_"] as const) {
      const definicao = comDescricao(posicao, separador);
      for (const descricao of ["Planta baixa térreo", `Área${separador}técnica${separador}${separador}Nível 2`, "A.1", "PL"]) {
        const nome = nomeCom(descricao, posicao, separador);
        expect(descricaoDe(`${nome}.pdf`, definicao), nome).toBe(descricao);
      }
      expect(descricaoDe(nomeCom(null, posicao, separador), definicao)).toBeNull();
    }
  });

  it("os demais campos continuam sem diferenciar maiúsculas", () => {
    expect(ler("ria-arq-ex-pl-f001-r02-Corte aa.PDF", comDescricao()).documento).toMatchObject({
      codigo: "RIA-ARQ-EX-PL-F001",
      revisao: "R02",
      descricao: "Corte aa",
    });
  });

  it.each(["", "   ", "\u200b", "\u3164 \u00a0"])("em branco (%j) equivale a ausente", (branco) => {
    for (const posicao of POSICOES) {
      const lido = ler(nomeCom(branco, posicao), comDescricao(posicao));
      expect(lido.documento).toMatchObject({ codigo: "RIA-ARQ-EX-PL-F001", descricao: null });
    }
  });

  it("espaços são limpos, e os acentos ficam em uma só forma", () => {
    expect(descricaoDe(nomeCom("  Planta \t te\u0301rreo "), comDescricao())).toBe("Planta t\u00e9rreo");
  });

  it("longa demais ou com caractere proibido, o problema é dela, e os outros campos seguem válidos", () => {
    for (const posicao of POSICOES) {
      const definicao = comDescricao(posicao);
      expect(descricaoDe(nomeCom("x".repeat(120), posicao), definicao)).toBe("x".repeat(120));
      expect(problemas(nomeCom("x".repeat(121), posicao), definicao)).toEqual({
        Descrição: "Descrição com 121 caracteres. Use até 120.",
      });
      for (const proibido of ["Planta\u0000", "\u0000", "Planta\u001b[31m", "Planta\ud83d"]) {
        const nome = nomeCom(proibido, posicao);
        expect(ler(nome, definicao).documento).toBeNull();
        expect(Object.keys(problemas(nome, definicao))).toEqual(["Descrição"]);
      }
    }
  });

  it("com campos de menos, informa o mínimo, sem contar a descrição", () => {
    expect(ler("RIA-ARQ-EX-PL-F001.pdf", comDescricao())).toEqual({
      camposEsperados: 6,
      camposEncontrados: 5,
      campos: [],
      documento: null,
    });
    expect(ler("", comDescricao())).toMatchObject({ camposEsperados: 6, camposEncontrados: 0, campos: [] });
  });

  it("um campo esquecido não é tomado pela descrição", () => {
    expect(Object.keys(problemas("RIA-ARQ-EX-PL-F001-Planta baixa", comDescricao()))).toEqual(["Revisão"]);
  });
});

describe("a descrição não identifica nada (C41)", () => {
  it.each(POSICOES)("na posição %i, mudar ou tirar a descrição mantém documento, revisão e prancha", (posicao) => {
    const definicao = comDescricao(posicao);
    const identidade = (descricao: string | null, revisao = "R00") => {
      const documento = ler(nomeCom(descricao, posicao, "-", revisao), definicao).documento!;
      return [documento.codigo, documento.revisao, chaveDaPrancha(documento)];
    };
    const [codigo, , prancha] = identidade(null);
    expect(codigo).toBe("RIA-ARQ-EX-PL-F001");
    for (const descricao of ["Planta baixa", "Planta-baixa-térreo", "PLANTA BAIXA"]) {
      expect(identidade(descricao)).toEqual([codigo, "R00", prancha]);
      expect(identidade(descricao, "R01")).toEqual([codigo, "R01", prancha]);
    }
  });
});

describe("identificador dos campos extras (C42)", () => {
  const extra = (nome: string, id?: string) => ({ tipo: "EXTRA", id, nome, codigos: ["A", "B"] });
  const comExtras = (...extras: ReturnType<typeof extra>[]): DefinicaoInformada => ({
    ...PADRAO_INICIAL,
    campos: [...extras, ...PADRAO_INICIAL.campos],
  });
  const idsDe = ({ campos }: DefinicaoDoPadrao) => campos.flatMap((campo) => (campo.tipo === "EXTRA" ? [campo.id] : []));
  const salvo = lerDefinicao(comExtras(extra("Bloco")));

  it("vem do nome, na forma usada para comparar", () => {
    expect(idsDe(salvo)).toEqual(["bloco"]);
    expect(idsDe(lerDefinicao(comExtras(extra(" ÁREA  Te\u0301cnica "))))).toEqual(["área técnica"]);
  });

  it("renomear mantém o id e a chave da prancha, e conta como mudança", () => {
    const renomeado = lerDefinicao(comExtras(extra("Torre", "bloco")), [salvo]);
    expect(idsDe(renomeado)).toEqual(["bloco"]);
    expect(mesmaDefinicao(salvo, renomeado)).toBe(false);
    const chave = (definicao: DefinicaoDoPadrao) => chaveDaPrancha(ler("A-RIA-ARQ-EX-PL-F001-R00", definicao).documento!);
    expect(chave(renomeado)).toBe(chave(salvo));
    expect(chave(lerDefinicao(comExtras(extra("Torre")), [salvo]))).not.toBe(chave(salvo));
  });

  it("dois padrões que só diferem no id não são o mesmo", () => {
    expect(mesmaDefinicao(salvo, { ...salvo, campos: salvo.campos.with(0, { ...BLOCO, id: "torre" }) })).toBe(false);
  });

  it("um campo novo não recebe o id de um renomeado, em qualquer ordem", () => {
    expect(idsDe(lerDefinicao(comExtras(extra("Torre", "bloco"), extra("Bloco")), [salvo]))).toEqual(["bloco", "bloco-2"]);
    expect(idsDe(lerDefinicao(comExtras(extra("Bloco"), extra("Torre", "bloco")), [salvo]))).toEqual(["bloco-2", "bloco"]);
  });

  it("removido e recriado com o mesmo nome, volta a ter o mesmo id", () => {
    const sem = lerDefinicao(PADRAO_INICIAL, [salvo]);
    expect(idsDe(sem)).toEqual([]);
    expect(lerDefinicao(comExtras(extra("BLOCO")), [salvo, sem])).toMatchObject({ campos: [{ id: "bloco" }, ...PADRAO_INICIAL.campos] });
    expect(idsDe(lerDefinicao(comExtras(extra("Bloco")), [salvo]))).toEqual(["bloco"]);
  });

  /** Salva uma versão depois da outra, a partir do padrão inicial, e devolve os ids da última. */
  const idsDepoisDe = (...versoes: ReturnType<typeof extra>[][]) =>
    idsDe(
      versoes.reduce<DefinicaoDoPadrao[]>(
        (historico, extras) => [...historico, lerDefinicao(comExtras(...extras), historico)],
        [PADRAO_INICIAL],
      ).at(-1)!,
    );
  const RENOMEADO = [[extra("Bloco")], [extra("Torre", "bloco")]];

  it("renomeado, removido e recriado com o último nome, volta a ter o mesmo id", () => {
    expect(idsDepoisDe(...RENOMEADO, [], [extra("Torre")])).toEqual(["bloco"]);
    expect(idsDepoisDe(...RENOMEADO, [], [], [extra("Zona")], [extra("Zona", "zona"), extra("TORRE")])).toEqual(["zona", "bloco"]);
    expect(idsDepoisDe(...RENOMEADO, [extra("Torre")])).toEqual(["bloco"]);
  });

  it("dois campos removidos e recriados em um só salvamento não trocam de id", () => {
    const comOsDois = [...RENOMEADO, [extra("Torre", "bloco"), extra("Bloco")]];
    expect(idsDepoisDe(...comOsDois)).toEqual(["bloco", "bloco-2"]);
    expect(idsDepoisDe(...comOsDois, [extra("Bloco"), extra("Torre")])).toEqual(["bloco-2", "bloco"]);
    expect(idsDepoisDe(...comOsDois, [extra("Bloco")])).toEqual(["bloco-2"]);
  });

  it("criado com um nome que o outro já não tinha ao sair, é novo", () => {
    expect(idsDepoisDe(...RENOMEADO, [], [extra("Bloco")])).toEqual(["bloco-2"]);
    expect(idsDepoisDe(...RENOMEADO, [extra("Bloco")])).toEqual(["bloco-2"]);
    expect(idsDepoisDe(...RENOMEADO, [extra("Bloco")], [extra("Setor", "bloco-2")], [extra("Bloco")])).toEqual(["bloco-3"]);
  });

  it("um campo realmente novo recebe um id que nenhuma versão usou", () => {
    expect(idsDepoisDe(...RENOMEADO, [extra("Torre", "bloco"), extra("Zona")])).toEqual(["bloco", "zona"]);
    expect(idsDepoisDe([extra("Bloco 2")], [extra("Bloco")])).toEqual(["bloco"]);
    // O nome de um campo pode coincidir com o identificador gerado para outro.
    expect(idsDepoisDe(...RENOMEADO, [extra("Bloco")], [extra("Setor", "bloco-2")], [extra("Bloco-2")])).toEqual(["bloco-2-2"]);
  });

  it("se dois campos saíram com o mesmo nome, volta o que saiu por último", () => {
    const versoes = [...RENOMEADO, [extra("Setor")], [extra("Torre", "setor")], []];
    expect(idsDepoisDe(...versoes, [extra("Torre")])).toEqual(["setor"]);
  });

  it("o id informado tem preferência sobre o nome, e vale só o da versão atual", () => {
    expect(idsDepoisDe(...RENOMEADO, [extra("Torre"), extra("Setor", "bloco")])).toEqual(["torre", "bloco"]);
    expect(idsDepoisDe(...RENOMEADO, [], [extra("Zona", "bloco")])).toEqual(["zona"]);
  });

  it("um id desconhecido ou repetido é ignorado", () => {
    expect(idsDe(lerDefinicao(comExtras(extra("Bloco", "zona")), [salvo]))).toEqual(["bloco"]);
    expect(idsDe(lerDefinicao(comExtras(extra("Bloco", "zona"))))).toEqual(["bloco"]);
    expect(idsDe(lerDefinicao(comExtras(extra("Torre", "bloco"), extra("Zona", "bloco")), [salvo]))).toEqual(["bloco", "zona"]);
  });

  it("completa uma definição gravada sem id como se ela fosse nova, e não altera a que já tem (C43)", () => {
    const { campos } = comExtras(extra("Bloco"), extra("Zona"));
    const gravada = { ...PADRAO_INICIAL, campos } as Parameters<typeof identificarDefinicao>[0];
    expect(idsDe(identificarDefinicao(gravada))).toEqual(["bloco", "zona"]);
    const renomeado = lerDefinicao(comExtras(extra("Torre", "bloco"), extra("Bloco")), [salvo]);
    expect(identificarDefinicao(renomeado)).toEqual(renomeado);
  });
});

describe("limites e repetições (C44)", () => {
  const erroDe = (mudanca: Partial<DefinicaoInformada>) => {
    try {
      lerDefinicao({ ...PADRAO_INICIAL, ...mudanca });
      return null;
    } catch (erro) {
      const { codigo, campo } = erro as { codigo?: string; campo?: string };
      return [codigo, campo];
    }
  };
  const codigos = (quantidade: number) => Array.from({ length: quantidade }, (_, indice) => `C${indice}`);
  const comCodigos = (lista: readonly string[]) => ({
    campos: [...PADRAO_INICIAL.campos, { tipo: "EXTRA", nome: "Bloco", codigos: lista }],
  });
  /** Falha se alguém ler um item. */
  const intocavel = (quantidade: number) =>
    new Proxy(new Array<never>(quantidade), {
      get: (lista, chave) => {
        if (chave !== "length") throw new Error("A lista foi percorrida.");
        return lista.length;
      },
    });

  it("aceita 100 tipos e 100 códigos por campo extra, e recusa mais que isso sem percorrer a lista", () => {
    expect(erroDe({ tipos: codigos(100).map((codigo) => ({ codigo, nome: "Tipo" })) })).toBeNull();
    expect(erroDe(comCodigos(codigos(100)))).toBeNull();
    expect(erroDe({ tipos: intocavel(101) })).toEqual(["INVALIDO", "tipos"]);
    expect(erroDe(comCodigos(intocavel(101)))).toEqual(["INVALIDO", "campos.6.codigos"]);
  });

  it.each([
    ["maiúsculas", "Área", "ÁREA"],
    ["caractere invisível", "Bloco", "Blo\u200bco"],
    ["forma de acentuação", "Área", "A\u0301rea"],
    ["letras de largura inteira", "Bloco", "\uff22loco"],
    ["invisível entre espaços", "Bloco A", "Bloco \u2060 A"],
  ])("nomes que só diferem por %s são repetidos", (_, um, outro) => {
    const campos = [um, outro].map((nome) => ({ tipo: "EXTRA", nome, codigos: ["A"] }));
    expect(erroDe({ campos: [...PADRAO_INICIAL.campos, ...campos] })).toEqual(["INVALIDO", "campos.7.nome"]);
  });
});

describe("extensão do arquivo (C45)", () => {
  it.each(["pdf", "DWG", "7z", "mp3", "p7m"])("ignora .%s", (extensao) => {
    expect(ler(`RIA-ARQ-EX-PL-F001-R00.${extensao}`).documento).toMatchObject({ revisao: "R00" });
  });

  it.each(["R00.2", "R00.rev 2", "R00.", "R00.çpdf", "R00.p_f", "R00.pdf.2"])("%s é recusado no campo Revisão", (final) => {
    expect(Object.keys(problemas(`RIA-ARQ-EX-PL-F001-${final}`))).toEqual(["Revisão"]);
  });

  it("só a última sai", () => {
    expect(Object.keys(problemas("RIA-ARQ-EX-PL-F001-R00.dwg.pdf"))).toEqual(["Revisão"]);
    expect(ler("RIA-ARQ-EX-PL-F001-R00-Planta v1.2.pdf", comDescricao()).documento?.descricao).toBe("Planta v1.2");
  });
});

describe("versões do padrão", () => {
  const atual = padraoInicial("p1");

  it("mudar cria a versão seguinte, e não mudar não cria nenhuma", () => {
    const depois = proximaVersao(atual, { ...PADRAO_INICIAL, separador: "_" }, 1, []);
    expect(depois).toEqual({ projetoId: "p1", versao: 2, definicao: { ...PADRAO_INICIAL, separador: "_" } });
    expect(proximaVersao(atual, PADRAO_INICIAL, 1, [])).toBeNull();
  });

  it("a comparação não depende da ordem em que o banco devolve as chaves", () => {
    const { folha, tipos, fases, separador, campos } = PADRAO_INICIAL;
    const reordenada = { folha: { digitos: folha.digitos, prefixo: folha.prefixo }, tipos, fases, separador, campos };
    expect(mesmaDefinicao(PADRAO_INICIAL, reordenada)).toBe(true);
  });

  it.each([0, 2])("partir da versão %i, que não é a atual, é CONFLITO", (versaoBase) => {
    expect(() => proximaVersao(atual, PADRAO_INICIAL, versaoBase, [])).toThrow(
      expect.objectContaining({ codigo: "CONFLITO", message: expect.stringContaining("Outra pessoa mudou") }),
    );
  });
});

describe("empresa e centro de custo (C50 a C52)", () => {
  const EMPRESA: CampoDoPadrao = { tipo: "EMPRESA", codigo: "ABC" };
  const CENTRO: CampoDoPadrao = { tipo: "CENTRO_DE_CUSTO", codigo: "010234" };
  const com = (...campos: CampoDoPadrao[]): DefinicaoDoPadrao => ({ ...PADRAO_INICIAL, campos });
  const COM_OS_DOIS = com(EMPRESA, CENTRO, ...PADRAO_INICIAL.campos);
  const recusa = (campos: DefinicaoInformada["campos"]) => {
    try {
      lerDefinicao({ ...PADRAO_INICIAL, campos });
      return null;
    } catch (erro) {
      const { codigo, campo } = erro as { codigo: string; campo?: string };
      return [codigo, campo];
    }
  };

  it("são opcionais, entram uma só vez e em qualquer posição (C50)", () => {
    expect(PADRAO_INICIAL.campos.map(({ tipo }) => tipo)).not.toContain("EMPRESA");
    for (const definicao of [COM_OS_DOIS, com(CENTRO, ...PADRAO_INICIAL.campos), com(...PADRAO_INICIAL.campos, EMPRESA)]) {
      expect(lerDefinicao(definicao)).toEqual(definicao);
    }
    for (const campo of [EMPRESA, CENTRO]) {
      expect(recusa([campo, campo, ...PADRAO_INICIAL.campos])).toEqual(["INVALIDO", "campos"]);
    }
  });

  it.each([
    ["EMPRESA", ["A", "ABCDEFGHIJK", "abc", "A-B", "ÇA", "", "AB\n"]],
    ["CENTRO_DE_CUSTO", ["1234567890123", "12A", "1-2", "1.2", "", "١٢"]],
  ])("%s recusa código fora do formato, no campo dele (C50)", (tipo, codigos) => {
    for (const codigo of [...codigos, undefined]) {
      expect(recusa([...PADRAO_INICIAL.campos, { tipo, codigo }]), codigo).toEqual(["INVALIDO", "campos.6.codigo"]);
    }
  });

  it("mudar o código é uma mudança do padrão, e os nomes são reservados (C50)", () => {
    expect(mesmaDefinicao(COM_OS_DOIS, com({ ...EMPRESA, codigo: "XYZ" }, CENTRO, ...PADRAO_INICIAL.campos))).toBe(false);
    for (const nome of ["empresa", "Centro de Custo"]) {
      expect(recusa([...PADRAO_INICIAL.campos, { tipo: "EXTRA", nome, codigos: ["A"] }])).toEqual(["INVALIDO", "campos.6.nome"]);
    }
  });

  it("o nome precisa trazer exatamente os códigos do projeto, com os zeros à esquerda (C51)", () => {
    expect(ler("abc-010234-ria-arq-ex-pl-f001-r00.pdf", COM_OS_DOIS).documento).toMatchObject({
      codigo: "ABC-010234-RIA-ARQ-EX-PL-F001",
      revisao: "R00",
    });
    expect(problemas("XYZ-10234-RIA-ARQ-EX-PL-F001-R00", COM_OS_DOIS)).toEqual({
      Empresa: "Empresa “XYZ” não é a deste projeto. Use ABC.",
      "Centro de custo": "Centro de custo “10234” não é o deste projeto. Use 010234.",
    });
    expect(problemas("--RIA-ARQ-EX-PL-F001-R00", COM_OS_DOIS)).toEqual({
      Empresa: "Empresa em branco. Use ABC.",
      "Centro de custo": "Centro de custo em branco. Use 010234.",
    });
    expect(ler("RIA-ARQ-EX-PL-F001-R00", COM_OS_DOIS)).toMatchObject({ camposEsperados: 8, camposEncontrados: 6, documento: null });
  });

  it("convivem com a descrição e com campos extras, e o exemplo é um nome válido (C51)", () => {
    const definicao = com(EMPRESA, { tipo: "DESCRICAO" }, CENTRO, BLOCO, ...PADRAO_INICIAL.campos);
    const exemplo = exemploDeNome(definicao, { obra: "RIA", disciplina: "ARQ" });
    expect(exemplo).toBe("ABC-Planta baixa-010234-A-RIA-ARQ-EX-PL-F001-R00");
    expect(ler(exemplo, definicao).documento).toMatchObject({ descricao: "Planta baixa", codigo: "ABC-010234-A-RIA-ARQ-EX-PL-F001" });
  });

  it("incluir, corrigir ou tirar os dois mantém a chave da prancha (C52)", () => {
    const chave = (nome: string, definicao: DefinicaoDoPadrao) => chaveDaPrancha(ler(nome, definicao).documento!);
    const sem = chave("RIA-ARQ-EX-PL-F001-R00", PADRAO_INICIAL);
    expect(chave("ABC-010234-RIA-ARQ-EX-PL-F001-R01", COM_OS_DOIS)).toBe(sem);
    const corrigido = com(EMPRESA, { ...CENTRO, codigo: "555" }, ...PADRAO_INICIAL.campos);
    expect(chave("ABC-555-RIA-ARQ-AP-PL-F001-R00", corrigido)).toBe(sem);
  });
});

describe("tipo opcional (C55 e C56)", () => {
  const camposSemTipo = PADRAO_INICIAL.campos.filter(({ tipo }) => tipo !== "TIPO");
  const SEM_TIPO: DefinicaoDoPadrao = { ...PADRAO_INICIAL, campos: camposSemTipo };
  const meusTipos = [{ codigo: "PLT", nome: "Planta" }];

  it("vem no padrão inicial; sem ele, o nome é lido e o exemplo é válido (C55)", () => {
    expect(PADRAO_INICIAL.campos.map(({ tipo }) => tipo)).toEqual(["OBRA", "DISCIPLINA", "FASE", "TIPO", "FOLHA", "REVISAO"]);
    expect(ler("ria-arq-ex-f001-r00.pdf", SEM_TIPO).documento).toMatchObject({ codigo: "RIA-ARQ-EX-F001", revisao: "R00", tipo: null });
    expect(exemploDeNome(SEM_TIPO, { obra: "RIA", disciplina: "ARQ" })).toBe("RIA-ARQ-EX-F001-R00");
    expect(ler("RIA-ARQ-EX-PL-F001-R00", SEM_TIPO)).toMatchObject({ camposEsperados: 5, camposEncontrados: 6, documento: null });
  });

  it("ao sair, a lista salva permanece, ainda que a enviada tenha erro, e volta com o campo (C55)", () => {
    const comMeusTipos = { ...PADRAO_INICIAL, tipos: meusTipos };
    for (const tipos of [[], [{ codigo: "??", nome: "" }], PADRAO_INICIAL.tipos]) {
      expect(lerDefinicao({ ...SEM_TIPO, tipos }, [PADRAO_INICIAL, comMeusTipos]).tipos).toEqual(meusTipos);
    }
    expect(() => lerDefinicao({ ...PADRAO_INICIAL, tipos: [] }, [comMeusTipos])).toThrow(expect.objectContaining({ campo: "tipos" }));
  });

  it("sem ele, disciplina, folha e extras formam a chave, que volta a ser a de antes se ele voltar (C56)", () => {
    const chave = (nome: string, definicao: DefinicaoDoPadrao) => chaveDaPrancha(ler(nome, definicao).documento!);
    const semTipo = chave("RIA-ARQ-EX-F001-R00", SEM_TIPO);
    expect(chave("RIA-ARQ-AP-F001-R02", SEM_TIPO)).toBe(semTipo);
    expect(chave("RIA-ARQ-EX-F002-R00", SEM_TIPO)).not.toBe(semTipo);
    expect(chave("RIA-EST-EX-F001-R00", SEM_TIPO)).not.toBe(semTipo);
    expect(chave("RIA-ARQ-EX-PL-F001-R00", PADRAO_INICIAL)).not.toBe(semTipo);
    const comBloco = lerDefinicao({ ...SEM_TIPO, campos: [...camposSemTipo, { tipo: "EXTRA", nome: "Bloco", codigos: ["A", "B"] }] });
    expect(chave("RIA-ARQ-EX-F001-R00-A", comBloco)).not.toBe(chave("RIA-ARQ-EX-F001-R00-B", comBloco));
    const deVolta = lerDefinicao(PADRAO_INICIAL, [PADRAO_INICIAL, SEM_TIPO]);
    expect(chave("RIA-ARQ-EX-PL-F001-R00", deVolta)).toBe(chave("RIA-ARQ-EX-PL-F001-R00", PADRAO_INICIAL));
  });
});

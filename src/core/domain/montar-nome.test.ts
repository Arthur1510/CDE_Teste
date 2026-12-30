import { describe, expect, it } from "vitest";
import {
  chaveDoCampo,
  conferirCampos,
  lerDefinicao,
  lerNomeDeArquivo,
  montarNome,
  PADRAO_INICIAL,
  type CampoDoPadrao,
  type DefinicaoDoPadrao,
  type LeituraDoNome,
  type ValoresDosCampos,
} from "./padrao-nomenclatura";

const DISCIPLINAS = [
  { codigo: "ARQ", nome: "Arquitetura" },
  { codigo: "E2", nome: "Estrutura" },
];
const contexto = (definicao: DefinicaoDoPadrao) => ({ definicao, codigoDaObra: "RIA", disciplinas: DISCIPLINAS });

const OBRIGATORIOS: CampoDoPadrao[] = [
  { tipo: "OBRA" },
  { tipo: "DISCIPLINA" },
  { tipo: "FASE" },
  { tipo: "FOLHA" },
  { tipo: "REVISAO" },
];
const TIPO: CampoDoPadrao = { tipo: "TIPO" };
const DESCRICAO: CampoDoPadrao = { tipo: "DESCRICAO" };
const EMPRESA: CampoDoPadrao = { tipo: "EMPRESA", codigo: "ABC10" };
const CENTRO: CampoDoPadrao = { tipo: "CENTRO_DE_CUSTO", codigo: "010234" };
const EXTRAS: CampoDoPadrao[] = [
  { tipo: "EXTRA", id: "bloco", nome: "Bloco", codigos: ["A", "B"] },
  { tipo: "EXTRA", id: "zona norte", nome: "Zona norte", codigos: ["1", "A"] },
  { tipo: "EXTRA", id: "setor", nome: "Setor", codigos: ["PDF"] },
];

const VALORES: ValoresDosCampos = {
  OBRA: "RIA",
  DISCIPLINA: "E2",
  FASE: "PE",
  TIPO: "CT",
  REVISAO: "R07",
  EMPRESA: "ABC10",
  CENTRO_DE_CUSTO: "010234",
  "EXTRA:bloco": "B",
  "EXTRA:zona norte": "A",
  "EXTRA:setor": "PDF",
};

const FOLHAS = [
  { prefixo: "F", digitos: 3, valor: "F012" },
  { prefixo: "", digitos: 2, valor: "07" },
  { prefixo: "PR", digitos: 4, valor: "PR0001" },
];

const subconjuntos = <T>(itens: readonly T[]): T[][] =>
  itens.reduce<T[][]>((todos, item) => [...todos, ...todos.map((parte) => [...parte, item])], [[]]);

/** A ordem dada, a inversa, e cada campo levado ao começo: assim, todos passam pelas duas pontas e pelo meio. */
const ordens = (campos: readonly CampoDoPadrao[]) => [
  campos.toReversed(),
  ...campos.map((_, inicio) => [...campos.slice(inicio), ...campos.slice(0, inicio)]),
];

const padroes = (["-", "_"] as const).flatMap((separador) =>
  subconjuntos([TIPO, DESCRICAO, EMPRESA, CENTRO, ...EXTRAS]).flatMap((opcionais, indice) =>
    ordens([...OBRIGATORIOS, ...opcionais]).map((campos) => {
      const { valor, ...folha } = FOLHAS[indice % FOLHAS.length];
      const valores: ValoresDosCampos = { ...VALORES, FOLHA: valor };
      return { valores, definicao: { ...PADRAO_INICIAL, separador, campos, folha } };
    }),
  ),
);

const DESCRICOES = [
  "",
  "Planta baixa térreo",
  "Planta-baixa_térreo",
  "-_ início e fim _-",
  "--",
  "__",
  "PL",
  "R01",
  "Planta v1.A",
  "Corte.pdf",
  "Planta.",
  ".dwg",
  "1.2",
];

const valoresLidos = ({ campos }: LeituraDoNome, definicao: DefinicaoDoPadrao) =>
  Object.fromEntries(campos.map(({ valor }, indice) => [chaveDoCampo(definicao.campos[indice]), valor]));

describe("montar um nome e lê-lo de volta (C05)", () => {
  it("todos os padrões testados são válidos", () => {
    expect(padroes.length).toBeGreaterThan(2000);
    for (const { definicao } of padroes) expect(lerDefinicao(definicao, [definicao])).toEqual(definicao);
  });

  it("devolve os mesmos campos, com qualquer combinação, ordem, separador e descrição", () => {
    for (const { definicao, valores } of padroes) {
      const temDescricao = definicao.campos.includes(DESCRICAO);
      for (const descricao of temDescricao ? DESCRICOES : [""]) {
        const esperados = Object.fromEntries(
          definicao.campos.map((campo) => [
            chaveDoCampo(campo),
            campo === DESCRICAO ? descricao : valores[chaveDoCampo(campo)],
          ]),
        );
        const nome = montarNome(definicao, esperados, "pdf");
        const lido = lerNomeDeArquivo(nome, contexto(definicao));
        if (lido.documento === null) expect.fail(`${nome}: ${JSON.stringify(lido)}`);
        expect(valoresLidos(lido, definicao), nome).toEqual(esperados);
        expect(lido.documento.descricao, nome).toBe(descricao || null);
      }
    }
  });

  it("a extensão é sempre escrita: sem ela, o fim da descrição seria lido como extensão", () => {
    const definicao = { ...PADRAO_INICIAL, campos: [...PADRAO_INICIAL.campos, DESCRICAO] };
    const nome = montarNome(definicao, { ...VALORES, FOLHA: "F001", DESCRICAO: "Planta v1.A" }, "dwg");
    expect(nome).toBe("RIA-E2-PE-CT-F001-R07-Planta v1.A.dwg");
  });

  it("escreve os campos na forma em que seriam lidos e omite a descrição em branco", () => {
    const definicao = { ...PADRAO_INICIAL, campos: [DESCRICAO, ...PADRAO_INICIAL.campos] };
    const digitados = { OBRA: "ria", DISCIPLINA: "arq", FASE: "ex", TIPO: "pl", FOLHA: "f001", REVISAO: "r00" };
    expect(montarNome(definicao, { ...digitados, DESCRICAO: "  Te\u0301rreo   baixo " }, "pdf")).toBe(
      "T\u00e9rreo baixo-RIA-ARQ-EX-PL-F001-R00.pdf",
    );
    for (const descricao of ["", "  ", "\u200b"]) {
      expect(montarNome(definicao, { ...digitados, DESCRICAO: descricao }, "pdf")).toBe("RIA-ARQ-EX-PL-F001-R00.pdf");
    }
  });
});

describe("conferir campos corrigidos, sem passar pelo nome (C05)", () => {
  const COM_DESCRICAO = { ...PADRAO_INICIAL, campos: [...PADRAO_INICIAL.campos, DESCRICAO] };
  const valores = { ...VALORES, FOLHA: "F001", DESCRICAO: "Corte AA" };

  it("dá o mesmo resultado que ler o nome montado", () => {
    const { campos, documento } = lerNomeDeArquivo(montarNome(COM_DESCRICAO, valores, "pdf"), contexto(COM_DESCRICAO));
    expect(conferirCampos(valores, contexto(COM_DESCRICAO))).toEqual({ campos, documento });
    expect(documento).toMatchObject({ codigo: "RIA-E2-PE-CT-F001", revisao: "R07", descricao: "Corte AA" });
  });

  it("um separador digitado em um campo é problema dele, e não desloca os outros", () => {
    const { campos, documento } = conferirCampos({ ...valores, FOLHA: "F001-R00" }, contexto(COM_DESCRICAO));
    expect(documento).toBeNull();
    expect(campos.filter(({ problema }) => problema).map(({ nome }) => nome)).toEqual(["Folha"]);
  });

  it("campo ausente fica em branco, com problema, salvo a descrição", () => {
    const { campos } = conferirCampos({}, contexto(COM_DESCRICAO));
    expect(campos.map(({ valor }) => valor)).toEqual(["", "", "", "", "", "", ""]);
    expect(campos.filter(({ problema }) => problema === null).map(({ nome }) => nome)).toEqual(["Descrição"]);
  });
});

import { describe, expect, it } from "vitest";
import { ErroDeDominio } from "./erros";
import {
  encerrarLiberacao,
  novaLiberacao,
  situacaoDaLiberacao,
  ultimoDiaDaLiberacao,
  type LiberacaoPasta,
} from "./liberacao-pasta";

const AGORA = new Date("2027-01-10T12:00:00Z");
const EQUIPE = { tipo: "EQUIPE", id: "eq-est" } as const;

const DADOS = {
  projetoId: "p1",
  disciplinaId: "arq",
  fase: "EXECUTIVO",
  pastaId: "plantas",
  para: EQUIPE,
  estados: ["WIP"],
  ultimoDia: null,
  liberadaPor: "rafael",
} as const;
type Dados = Parameters<typeof novaLiberacao>[0];

const liberar = (mudanca: Partial<Dados> = {}, existentes: readonly LiberacaoPasta[] = [], agora = AGORA) =>
  novaLiberacao({ ...DADOS, ...mudanca }, existentes, agora);
const recusaDe = (acao: () => unknown) => {
  try {
    acao();
  } catch (erro) {
    if (erro instanceof ErroDeDominio) return [erro.codigo, erro.campo];
    throw erro;
  }
  return null;
};

describe("nova liberação (C60)", () => {
  it("guarda só o que foi pedido, em aberto", () => {
    expect(liberar()).toEqual({
      id: expect.any(String),
      projetoId: "p1",
      disciplinaId: "arq",
      fase: "EXECUTIVO",
      pastaId: "plantas",
      para: EQUIPE,
      estados: ["WIP"],
      validoAte: null,
      liberadaPor: "rafael",
      criadaEm: AGORA,
      encerradaEm: null,
    });
    expect(liberar().id).not.toBe(liberar().id);
  });

  it("os estados saem em ordem e sem repetir, e ao menos um é preciso", () => {
    expect(liberar({ estados: ["COMPARTILHADO", "WIP", "COMPARTILHADO"] }).estados).toEqual(["WIP", "COMPARTILHADO"]);
    for (const estados of [[], ["PUBLICADO"], ["WIP", "ARQUIVADO"], ["wip"], [""], ["WIP\u0000"]]) {
      expect(recusaDe(() => liberar({ estados })), estados.join()).toEqual(["INVALIDO", "estados"]);
    }
  });

  it("vale até o fim do último dia, em Brasília", () => {
    const liberacao = liberar({ ultimoDia: "2027-01-15" });
    const situacaoEm = (instante: string) => situacaoDaLiberacao(liberacao, new Date(instante));
    expect(situacaoEm("2027-01-16T02:59:59.999Z")).toBe("VALIDA");
    expect(situacaoEm("2027-01-16T03:00:00.000Z")).toBe("VENCIDA");
    expect(ultimoDiaDaLiberacao(liberacao)).toBe("2027-01-15");
    expect(ultimoDiaDaLiberacao(liberar())).toBeNull();
  });

  it("aceita hoje, conforme o dia de Brasília, e recusa ontem", () => {
    // Já é dia 11 em UTC, mas ainda dia 10 no Brasil.
    const noite = new Date("2027-01-11T01:00:00Z");
    expect(situacaoDaLiberacao(liberar({ ultimoDia: "2027-01-10" }, [], noite), noite)).toBe("VALIDA");
    expect(recusaDe(() => liberar({ ultimoDia: "2027-01-09" }, [], noite))).toEqual(["INVALIDO", "ultimoDia"]);
    expect(recusaDe(() => liberar({ ultimoDia: "2027-01-10" }, [], new Date("2027-01-11T03:00:00Z")))).toEqual([
      "INVALIDO",
      "ultimoDia",
    ]);
  });

  it("data em branco ou malformada é recusada: nunca vira uma liberação sem prazo", () => {
    for (const ultimoDia of ["", " ", "2027-02-30", "15/01/2027", "x"]) {
      expect(recusaDe(() => liberar({ ultimoDia })), ultimoDia).toEqual(["INVALIDO", "ultimoDia"]);
    }
  });
});

describe("repetição", () => {
  const atual = liberar({ ultimoDia: "2027-01-15" });

  it("com um estado em comum, na mesma pasta e para a mesma pessoa ou equipe, é recusada, com qualquer prazo", () => {
    for (const mudanca of [{ ultimoDia: "2027-01-15" }, {}, { ultimoDia: "2027-01-11" }, { estados: ["COMPARTILHADO", "WIP"] }]) {
      expect(recusaDe(() => liberar(mudanca, [atual]))).toEqual(["CONFLITO", "para"]);
    }
  });

  it("o motivo não diz que é igual: basta um dos estados já estar liberado", () => {
    expect(() => liberar({ estados: ["COMPARTILHADO", "WIP"] }, [atual])).toThrow(
      "Esta equipe já tem uma liberação nesta pasta para um dos estados escolhidos. Para mudar, remova a atual antes.",
    );
  });

  it("não é repetição: outro estado, lugar, destinatário, ou uma que já não vale", () => {
    for (const mudanca of [
      { estados: ["COMPARTILHADO"] },
      { pastaId: "cortes" },
      { pastaId: null },
      { pastaId: null, fase: null },
      { disciplinaId: "est" },
      { para: { tipo: "EQUIPE", id: "eq-arq" } },
      { para: { tipo: "MEMBRO", id: "eq-est" } },
    ] as const) {
      expect(recusaDe(() => liberar(mudanca, [atual])), JSON.stringify(mudanca)).toBeNull();
    }
    expect(recusaDe(() => liberar({}, [encerrarLiberacao(atual, AGORA)]))).toBeNull();
    expect(recusaDe(() => liberar({}, [atual], new Date("2027-01-16T03:00:00Z")))).toBeNull();
  });
});

it("encerrar guarda quando, também na vencida, e só uma vez", () => {
  const vencida = { ...liberar(), validoAte: AGORA };
  const encerrada = encerrarLiberacao(vencida, AGORA);
  expect(encerrada).toEqual({ ...vencida, encerradaEm: AGORA });
  expect(recusaDe(() => encerrarLiberacao(encerrada, AGORA))).toEqual(["NAO_ENCONTRADO", undefined]);
});

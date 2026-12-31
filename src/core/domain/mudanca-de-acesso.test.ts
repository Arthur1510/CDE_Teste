import { describe, expect, it } from "vitest";
import type { Disciplina } from "./disciplina";
import type { EstadoDaRevisao } from "./documento";
import type { Fase } from "./fase";
import type { LiberacaoPasta } from "./liberacao-pasta";
import { novoMembro, type Funcao, type Membro } from "./membro";
import { mudancaDeAcesso, type DocumentoNoLugar, type SituacaoDoAcesso } from "./mudanca-de-acesso";
import { moverPasta, type Pasta } from "./pasta";
import type { DadosDaVisibilidade } from "./visibilidade";

const AGORA = new Date("2027-01-10T12:00:00Z");
const ANTES = new Date(AGORA.getTime() - 1);

const disciplina = (id: string, equipeId: string | null): Pick<Disciplina, "id" | "equipeId"> => ({ id, equipeId });

const pasta = (id: string, maeId: string | null = null): Pasta => ({
  id,
  projetoId: "p1",
  disciplinaId: "arq",
  fase: "EXECUTIVO",
  maeId,
  nome: id,
  criadaEm: AGORA,
  excluidaEm: null,
});
/** plantas > terreo, com cortes e torre ao lado. */
const PASTAS = [pasta("plantas"), pasta("terreo", "plantas"), pasta("cortes"), pasta("torre")];

const membro = (id: string, funcao: Funcao): Membro => ({
  ...novoMembro({ projetoId: "p1", usuarioId: `u-${id}`, funcao }, AGORA),
  id,
});
const COORDENADOR = membro("coordenador", { papel: "COORDENADOR", equipeId: null });
const DA_EQUIPE = membro("ana", { papel: "PROJETISTA", equipeId: "eq-arq" });
const DE_OUTRA = membro("edu", { papel: "PROJETISTA", equipeId: "eq-est" });
const COLEGA = membro("eva", { papel: "PROJETISTA", equipeId: "eq-est" });
const OBRA = membro("obra", { papel: "OBRA", equipeId: null });
const LEITOR = membro("leitor", { papel: "LEITOR", equipeId: null });
const MEMBROS = [COORDENADOR, DA_EQUIPE, DE_OUTRA, COLEGA, OBRA, LEITOR];

const EQUIPE_EST = { tipo: "EQUIPE", id: "eq-est" } as const;
const doMembro = ({ id }: Membro) => ({ tipo: "MEMBRO", id }) as const;

let proxima = 0;
const liberacao = (mudanca: Partial<LiberacaoPasta>): LiberacaoPasta => ({
  id: `lib-${(proxima += 1)}`,
  projetoId: "p1",
  disciplinaId: "arq",
  fase: "EXECUTIVO",
  pastaId: null,
  para: EQUIPE_EST,
  estados: ["WIP"],
  validoAte: null,
  liberadaPor: "u-coordenador",
  criadaEm: AGORA,
  encerradaEm: null,
  ...mudanca,
});

const dadosCom = (liberacoes: readonly LiberacaoPasta[], pastas: readonly Pasta[] = PASTAS): DadosDaVisibilidade => ({
  disciplinasDoProjeto: [disciplina("arq", "eq-arq"), disciplina("est", "eq-est")],
  fasesDaObra: ["EXECUTIVO"],
  liberacoes,
  pastas,
});

const documentoEm = (
  pastaId: string | null,
  estados: readonly EstadoDaRevisao[] = ["WIP"],
  { id = "doc", fase = "EXECUTIVO" }: { id?: string; fase?: Fase } = {},
): DocumentoNoLugar => ({
  documento: { projetoId: "p1", disciplinaId: "arq", fase, pastaId },
  revisoes: estados.map((estado, numero) => ({ id: `${id}-${numero}`, estado })),
});

const conferir = (antes: SituacaoDoAcesso, depois: SituacaoDoAcesso, membros: readonly Membro[] = MEMBROS) => {
  const legivel = (mudou: ReturnType<typeof mudancaDeAcesso>["ganham"]) =>
    Object.fromEntries(mudou.map(({ membro: { id }, estados }) => [id, estados]));
  const { ganham, perdem } = mudancaDeAcesso(membros, antes, depois, AGORA);
  return { ganham: legivel(ganham), perdem: legivel(perdem) };
};

/** O documento muda de lugar, e nada mais. */
const moverDe = (
  de: string | null,
  para: string | null,
  liberacoes: readonly LiberacaoPasta[],
  estados: readonly EstadoDaRevisao[] = ["WIP"],
  membros = MEMBROS,
) => {
  const dados = dadosCom(liberacoes);
  return conferir(
    { dados, documentos: [documentoEm(de, estados)] },
    { dados, documentos: [documentoEm(para, estados)] },
    membros,
  );
};
const NINGUEM = { ganham: {}, perdem: {} };

describe("quem ganha e quem perde acesso (C59)", () => {
  it("sem liberação, mover não muda o acesso de ninguém", () => {
    expect(moverDe(null, "plantas", [], ["ARQUIVADO", "PUBLICADO", "COMPARTILHADO", "WIP"])).toEqual(NINGUEM);
  });

  it("entrar em uma pasta liberada dá acesso a toda a equipe; sair dela o tira", () => {
    const liberadas = [liberacao({ pastaId: "plantas" })];
    const daEquipe = { edu: ["WIP"], eva: ["WIP"] };
    expect(moverDe(null, "plantas", liberadas)).toEqual({ ganham: daEquipe, perdem: {} });
    expect(moverDe("cortes", "terreo", liberadas)).toEqual({ ganham: daEquipe, perdem: {} });
    expect(moverDe("terreo", "cortes", liberadas)).toEqual({ ganham: {}, perdem: daEquipe });
    expect(moverDe("plantas", null, liberadas)).toEqual({ ganham: {}, perdem: daEquipe });
  });

  it("mover dentro do que a liberação alcança não muda nada: pasta-mãe, fase ou disciplina", () => {
    expect(moverDe("plantas", "terreo", [liberacao({ pastaId: "plantas" })])).toEqual(NINGUEM);
    expect(moverDe(null, "cortes", [liberacao({})])).toEqual(NINGUEM);
    expect(moverDe("cortes", null, [liberacao({ fase: null })])).toEqual(NINGUEM);
    expect(moverDe(null, "plantas", [liberacao({ pastaId: "plantas" }), liberacao({ fase: null })])).toEqual(NINGUEM);
  });

  it("de uma pasta liberada para outra: quem está nas duas fica como estava", () => {
    const liberadas = [
      liberacao({ pastaId: "plantas" }),
      liberacao({ pastaId: "cortes", para: doMembro(DE_OUTRA) }),
      liberacao({ pastaId: "cortes", para: doMembro(OBRA) }),
    ];
    expect(moverDe("plantas", "cortes", liberadas)).toEqual({ ganham: { obra: ["WIP"] }, perdem: { eva: ["WIP"] } });
  });

  it("alcançada pela equipe e individualmente, a pessoa aparece uma vez, com os estados somados", () => {
    const liberadas = [
      liberacao({ pastaId: "plantas" }),
      liberacao({ pastaId: "plantas", para: doMembro(DE_OUTRA), estados: ["WIP", "COMPARTILHADO"] }),
      liberacao({ pastaId: "plantas", para: doMembro(LEITOR), estados: ["COMPARTILHADO"] }),
      liberacao({ pastaId: "plantas", para: doMembro(LEITOR), estados: ["WIP"] }),
    ];
    const { ganham } = mudancaDeAcesso(
      MEMBROS,
      { dados: dadosCom(liberadas), documentos: [documentoEm(null, ["COMPARTILHADO", "WIP"])] },
      { dados: dadosCom(liberadas), documentos: [documentoEm("plantas", ["COMPARTILHADO", "WIP"])] },
      AGORA,
    );
    expect(ganham).toEqual([
      // O compartilhado, o projetista já via pelo papel.
      { membro: DE_OUTRA, estados: ["WIP"] },
      { membro: COLEGA, estados: ["WIP"] },
      { membro: LEITOR, estados: ["WIP", "COMPARTILHADO"] },
    ]);
  });

  it("WIP e compartilhado são separados: a mesma pessoa pode ganhar um e perder o outro", () => {
    const liberadas = [
      liberacao({ pastaId: "plantas", para: doMembro(LEITOR), estados: ["COMPARTILHADO"] }),
      liberacao({ pastaId: "cortes", para: doMembro(LEITOR), estados: ["WIP"] }),
    ];
    expect(moverDe("plantas", "cortes", liberadas, ["COMPARTILHADO", "WIP"])).toEqual({
      ganham: { leitor: ["WIP"] },
      perdem: { leitor: ["COMPARTILHADO"] },
    });
  });

  it("só conta o estado que alguma revisão tem", () => {
    const liberadas = [liberacao({ pastaId: "plantas", para: doMembro(LEITOR), estados: ["WIP", "COMPARTILHADO"] })];
    expect(moverDe(null, "plantas", liberadas, ["PUBLICADO"])).toEqual(NINGUEM);
    expect(moverDe(null, "plantas", liberadas, ["PUBLICADO", "COMPARTILHADO"])).toEqual({
      ganham: { leitor: ["COMPARTILHADO"] },
      perdem: {},
    });
  });

  it("a arquivada fica sempre com a equipe e a coordenação: não entra no que a liberação dá ou tira (F02B)", () => {
    const liberadas = [liberacao({ pastaId: "plantas", estados: ["WIP", "COMPARTILHADO"] })];
    const daEquipe = { edu: ["WIP"], eva: ["WIP"] };
    expect(moverDe(null, "plantas", liberadas, ["ARQUIVADO", "WIP"])).toEqual({ ganham: daEquipe, perdem: {} });
    expect(moverDe("plantas", null, liberadas, ["ARQUIVADO", "WIP"])).toEqual({ ganham: {}, perdem: daEquipe });
    expect(moverDe(null, "plantas", liberadas, ["ARQUIVADO"])).toEqual(NINGUEM);
  });

  it.each<[string, Partial<LiberacaoPasta>, boolean]>([
    ["vencida neste instante", { validoAte: AGORA }, false],
    ["vencida antes", { validoAte: ANTES }, false],
    ["encerrada", { encerradaEm: ANTES }, false],
    ["ainda no prazo", { validoAte: new Date(AGORA.getTime() + 1) }, true],
  ])("liberação %s", (_, mudanca, vale) => {
    const daEquipe = { edu: ["WIP"], eva: ["WIP"] };
    const liberadas = [liberacao({ pastaId: "plantas", ...mudanca })];
    expect(moverDe(null, "plantas", liberadas)).toEqual({ ganham: vale ? daEquipe : {}, perdem: {} });
    expect(moverDe("plantas", null, liberadas)).toEqual({ ganham: {}, perdem: vale ? daEquipe : {} });
  });

  it("quem já via pelo papel e quem saiu do projeto não aparecem", () => {
    const liberadas = [COORDENADOR, DA_EQUIPE, LEITOR].map((pessoa) =>
      liberacao({ pastaId: "plantas", para: doMembro(pessoa) }),
    );
    const saiu = { ...LEITOR, encerradoEm: ANTES };
    expect(moverDe(null, "plantas", liberadas, ["WIP"], [COORDENADOR, DA_EQUIPE, saiu])).toEqual(NINGUEM);
    expect(moverDe(null, "plantas", liberadas)).toEqual({ ganham: { leitor: ["WIP"] }, perdem: {} });
  });

  describe("mover uma subpasta", () => {
    const moverTerreo = (
      destino: string | null,
      liberacoes: readonly LiberacaoPasta[],
      documentos: readonly DocumentoNoLugar[],
    ) => {
      const terreo = PASTAS.find(({ id }) => id === "terreo")!;
      const movida = moverPasta(terreo, destino, PASTAS);
      const depois = PASTAS.map((outra) => (outra.id === movida.id ? movida : outra));
      return conferir(
        { dados: dadosCom(liberacoes), documentos },
        { dados: dadosCom(liberacoes, depois), documentos },
      );
    };

    it("sai do alcance da mãe antiga e entra no da nova, mas leva a liberação dela mesma", () => {
      const liberadas = [
        liberacao({ pastaId: "plantas" }),
        liberacao({ pastaId: "torre", para: doMembro(OBRA) }),
        liberacao({ pastaId: "terreo", para: doMembro(COLEGA) }),
      ];
      expect(moverTerreo("torre", liberadas, [documentoEm("terreo")])).toEqual({
        ganham: { obra: ["WIP"] },
        perdem: { edu: ["WIP"] },
      });
    });

    it("sem documentos, não muda o acesso de ninguém", () => {
      expect(moverTerreo("torre", [liberacao({ pastaId: "plantas" })], [])).toEqual(NINGUEM);
      expect(moverTerreo("torre", [liberacao({ pastaId: "plantas" })], [documentoEm("terreo", [])])).toEqual(NINGUEM);
    });

    it("soma o que muda em todos os documentos levados", () => {
      const liberadas = [
        liberacao({ pastaId: "torre", para: doMembro(LEITOR), estados: ["WIP", "COMPARTILHADO"] }),
      ];
      const levados = [
        documentoEm("terreo", ["PUBLICADO"], { id: "a" }),
        documentoEm("terreo", ["WIP"], { id: "b" }),
        documentoEm("terreo", ["COMPARTILHADO"], { id: "c" }),
      ];
      expect(moverTerreo("torre", liberadas, levados)).toEqual({
        ganham: { leitor: ["WIP", "COMPARTILHADO"] },
        perdem: {},
      });
    });
  });

  it("também compara liberações diferentes, com os documentos no mesmo lugar", () => {
    const documentos = [documentoEm("terreo")];
    const [sem, com] = [dadosCom([]), dadosCom([liberacao({ pastaId: "plantas" })])];
    const daEquipe = { edu: ["WIP"], eva: ["WIP"] };
    expect(conferir({ dados: sem, documentos }, { dados: com, documentos })).toEqual({ ganham: daEquipe, perdem: {} });
    expect(conferir({ dados: com, documentos }, { dados: sem, documentos })).toEqual({ ganham: {}, perdem: daEquipe });
  });
});

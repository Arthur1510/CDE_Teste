import { describe, expect, it } from "vitest";
import { editarDisciplina, type Disciplina } from "./disciplina";
import { ESTADOS, revisaoVigente, type Documento, type EstadoDaRevisao } from "./documento";
import { FASES, type Fase } from "./fase";
import { situacaoDaLiberacao, type LiberacaoPasta } from "./liberacao-pasta";
import { novoMembro, type Funcao, type Membro } from "./membro";
import type { Pasta } from "./pasta";
import { disciplinasQueEnvia, podeEnviar, podeVerVersoesInternas, vinculoAtivo, type AcessoAoProjeto } from "./policies";
import {
  acessoPeloPapel,
  escopoDeVisibilidade,
  estadosAlcancados,
  liberacoesDoLugar,
  podeVer,
  revisoesVisiveis,
  type DadosDaVisibilidade,
  type Lugar,
  type QuemPeloPapel,
} from "./visibilidade";

const AGORA = new Date("2027-01-10T12:00:00Z");
const UM_MS = 1;
const depoisDe = (ms: number) => new Date(AGORA.getTime() + ms);

const disciplina = (id: string, equipeId: string | null): Disciplina => ({
  id,
  projetoId: "p1",
  codigo: id.toUpperCase(),
  nome: id,
  equipeId,
});
const EST = disciplina("est", "eq-est");
const ARQ = disciplina("arq", "eq-arq");
const PAI = disciplina("pai", null);
const DISCIPLINAS = [EST, ARQ, PAI];

const FUNCOES = {
  COORDENADOR: { papel: "COORDENADOR", equipeId: null },
  PROJETISTA: { papel: "PROJETISTA", equipeId: "eq-est" },
  OBRA: { papel: "OBRA", equipeId: null },
  LEITOR: { papel: "LEITOR", equipeId: null },
} satisfies Record<string, Funcao>;
type Quem = keyof typeof FUNCOES;

const membroDe = (funcao: Funcao, id = "m-eu"): Membro => ({
  ...novoMembro({ projetoId: "p1", usuarioId: "eu", funcao }, AGORA),
  id,
});
const acessoDe = (membro: Membro | null, adminGeral = false): AcessoAoProjeto => ({
  usuario: { id: "eu", adminGeral },
  projetoId: "p1",
  membro,
});

const pasta = (id: string, maeId: string | null, mudanca: Partial<Pasta> = {}): Pasta => ({
  id,
  projetoId: "p1",
  disciplinaId: "arq",
  fase: "EXECUTIVO",
  maeId,
  nome: id,
  criadaEm: AGORA,
  excluidaEm: null,
  ...mudanca,
});
/** plantas > terreo > sala, e cortes ao lado. */
const PASTAS = [pasta("sala", "terreo"), pasta("terreo", "plantas"), pasta("plantas", null), pasta("cortes", null)];

const DADOS: DadosDaVisibilidade = {
  disciplinasDoProjeto: DISCIPLINAS,
  fasesDaObra: ["PRE_EXECUTIVO", "EXECUTIVO"],
  liberacoes: [],
  pastas: PASTAS,
};

type Local = Pick<Documento, "projetoId" | "disciplinaId" | "fase" | "pastaId">;
const local = (disciplinaId: string, fase: Fase = "EXECUTIVO", pastaId: string | null = null): Local => ({
  projetoId: "p1",
  disciplinaId,
  fase,
  pastaId,
});

/** Os estados visíveis naquele lugar. */
const estadosVistos = (membro: Membro, onde: Local, dados: Partial<DadosDaVisibilidade> = {}, agora = AGORA) => {
  const escopo = escopoDeVisibilidade(membro, { ...DADOS, ...dados }, agora);
  return ESTADOS.filter((estado) => podeVer(escopo, onde, { estado }));
};

const NADA: readonly EstadoDaRevisao[] = [];
const TUDO = ["WIP", "COMPARTILHADO", "PUBLICADO", "ARQUIVADO"] as const;
/** O que as outras equipes veem: nem o WIP, nem as arquivadas. */
const CIRCULA = ["COMPARTILHADO", "PUBLICADO"] as const;
const PUBLICADO = ["PUBLICADO"] as const;

/** A tabela "Visibilidade" da spec. A obra recebe o pré-executivo e o executivo. */
const FASES_RECEBIDAS: readonly Fase[] = ["PRE_EXECUTIVO", "EXECUTIVO"];
const FASES_NAO_RECEBIDAS: readonly Fase[] = ["ESTUDO_PRELIMINAR", "ANTEPROJETO", "LEGAL"];
const MATRIZ: readonly {
  quem: Quem;
  onde: "equipe própria" | "outra equipe" | "sem equipe";
  recebida: readonly EstadoDaRevisao[];
  naoRecebida: readonly EstadoDaRevisao[];
}[] = [
  { quem: "COORDENADOR", onde: "equipe própria", recebida: TUDO, naoRecebida: TUDO },
  { quem: "COORDENADOR", onde: "outra equipe", recebida: TUDO, naoRecebida: TUDO },
  { quem: "COORDENADOR", onde: "sem equipe", recebida: TUDO, naoRecebida: TUDO },
  { quem: "PROJETISTA", onde: "equipe própria", recebida: TUDO, naoRecebida: TUDO },
  { quem: "PROJETISTA", onde: "outra equipe", recebida: CIRCULA, naoRecebida: CIRCULA },
  { quem: "PROJETISTA", onde: "sem equipe", recebida: CIRCULA, naoRecebida: CIRCULA },
  { quem: "OBRA", onde: "equipe própria", recebida: PUBLICADO, naoRecebida: NADA },
  { quem: "OBRA", onde: "outra equipe", recebida: PUBLICADO, naoRecebida: NADA },
  { quem: "OBRA", onde: "sem equipe", recebida: PUBLICADO, naoRecebida: NADA },
  { quem: "LEITOR", onde: "equipe própria", recebida: PUBLICADO, naoRecebida: PUBLICADO },
  { quem: "LEITOR", onde: "outra equipe", recebida: PUBLICADO, naoRecebida: PUBLICADO },
  { quem: "LEITOR", onde: "sem equipe", recebida: PUBLICADO, naoRecebida: PUBLICADO },
];
const DISCIPLINA_DE = { "equipe própria": "est", "outra equipe": "arq", "sem equipe": "pai" } as const;

describe("matriz de visibilidade (C10)", () => {
  it("as duas listas cobrem todas as fases", () => {
    expect([...FASES_NAO_RECEBIDAS, ...FASES_RECEBIDAS].toSorted()).toEqual([...FASES].toSorted());
  });

  it.each(
    MATRIZ.flatMap(({ quem, onde, recebida, naoRecebida }) =>
      [false, true].flatMap((admin) => [
        ...FASES_RECEBIDAS.map((fase) => ({ quem, onde, admin, fase, esperado: recebida })),
        ...FASES_NAO_RECEBIDAS.map((fase) => ({ quem, onde, admin, fase, esperado: naoRecebida })),
      ]),
    ),
  )("$quem, $onde, $fase, administrador: $admin → $esperado", ({ quem, onde, admin, fase, esperado }) => {
    const membro = vinculoAtivo(acessoDe(membroDe(FUNCOES[quem]), admin));
    for (const pastaId of [null, "plantas"]) {
      expect(estadosVistos(membro!, local(DISCIPLINA_DE[onde], fase, pastaId))).toEqual(esperado);
    }
  });

  it("administrador geral que não é membro não tem vínculo de onde tirar um escopo", () => {
    expect(vinculoAtivo(acessoDe(null, true))).toBeNull();
  });

  it.each(["COORDENADOR", "PROJETISTA", "OBRA", "LEITOR"] as const)(
    "%s não vê outro projeto, nem o seu depois que o vínculo termina",
    (quem) => {
      const membro = membroDe(FUNCOES[quem]);
      expect(estadosVistos(membro, { ...local("est"), projetoId: "p2" })).toEqual(NADA);
      const encerrado = { ...membro, encerradoEm: AGORA };
      const daPessoa = [liberacao({ para: { tipo: "MEMBRO", id: "m-eu" } })];
      expect(escopoDeVisibilidade(encerrado, { ...DADOS, liberacoes: daPessoa }, AGORA).regras).toEqual([]);
    },
  );

  it("nenhuma regra e lista vazia não mostram nada", () => {
    expect(podeVer({ projetoId: "p1", regras: [] }, local("est"), { estado: "PUBLICADO" })).toBe(false);
    expect(escopoDeVisibilidade(membroDe(FUNCOES.OBRA), { ...DADOS, fasesDaObra: [] }, AGORA).regras).toEqual([]);

    const completa = { estados: ESTADOS, disciplinas: "TODAS", fases: "TODAS", pastas: "TODAS" } as const;
    const vazias = [{ estados: [] }, { disciplinas: [] }, { fases: [] }, { pastas: [] }];
    expect(podeVer({ projetoId: "p1", regras: [completa] }, local("est"), { estado: "WIP" })).toBe(true);
    for (const vazia of vazias) {
      const escopo = { projetoId: "p1", regras: [{ ...completa, ...vazia }] };
      expect(podeVer(escopo, local("est", "EXECUTIVO", "plantas"), { estado: "WIP" })).toBe(false);
    }
  });

  it("o escopo é só dados, com as subpastas da liberação já expandidas", () => {
    const liberacoes = [liberacao({ fase: "EXECUTIVO", pastaId: "plantas" })];
    const escopo = escopoDeVisibilidade(membroDe(FUNCOES.PROJETISTA), { ...DADOS, liberacoes }, AGORA);
    expect(JSON.parse(JSON.stringify(escopo))).toEqual(escopo);
    expect(escopo).toEqual({
      projetoId: "p1",
      regras: [
        { estados: ["COMPARTILHADO", "PUBLICADO"], disciplinas: "TODAS", fases: "TODAS", pastas: "TODAS" },
        { estados: ["WIP", "ARQUIVADO"], disciplinas: ["est"], fases: "TODAS", pastas: "TODAS" },
        { estados: ["WIP"], disciplinas: ["arq"], fases: ["EXECUTIVO"], pastas: ["plantas", "terreo", "sala"] },
      ],
    });
  });

  it("a obra tem como vigente a R00 publicada, e o projetista, a R01 compartilhada (C12)", () => {
    const revisoes = [
      { numero: 0, estado: "PUBLICADO" },
      { numero: 1, estado: "COMPARTILHADO" },
      { numero: 2, estado: "WIP" },
    ] as const;
    const vigentePara = (quem: Quem) =>
      revisaoVigente(revisoesVisiveis(escopoDeVisibilidade(membroDe(FUNCOES[quem]), DADOS, AGORA), local("arq"), revisoes));
    expect(vigentePara("OBRA")?.numero).toBe(0);
    expect(vigentePara("PROJETISTA")?.numero).toBe(1);
  });
});

function liberacao(mudanca: Partial<LiberacaoPasta> = {}): LiberacaoPasta {
  return {
    id: "lib",
    projetoId: "p1",
    disciplinaId: "arq",
    fase: null,
    pastaId: null,
    para: { tipo: "EQUIPE", id: "eq-est" },
    estados: ["WIP"],
    validoAte: null,
    liberadaPor: "rafael",
    criadaEm: AGORA,
    encerradaEm: null,
    ...mudanca,
  };
}

describe("liberação de pasta (C11)", () => {
  const projetista = membroDe(FUNCOES.PROJETISTA);
  const leitor = membroDe(FUNCOES.LEITOR);
  const obra = membroDe(FUNCOES.OBRA);
  const paraMim = { para: { tipo: "MEMBRO", id: "m-eu" } } as const;

  it.each<[LiberacaoPasta["estados"], readonly EstadoDaRevisao[]]>([
    [["WIP"], ["WIP", "PUBLICADO"]],
    [["COMPARTILHADO"], ["COMPARTILHADO", "PUBLICADO"]],
    [["WIP", "COMPARTILHADO"], ["WIP", "COMPARTILHADO", "PUBLICADO"]],
    [[], ["PUBLICADO"]],
  ])("%j soma só esses estados ao que o papel já mostra", (estados, esperado) => {
    const liberacoes = [liberacao({ ...paraMim, estados })];
    expect(estadosVistos(leitor, local("arq"), { liberacoes })).toEqual(esperado);
    expect(estadosVistos(leitor, local("est"), { liberacoes })).toEqual(["PUBLICADO"]);
  });

  const EM_CADA_LUGAR = {
    solto: local("arq"),
    plantas: local("arq", "EXECUTIVO", "plantas"),
    terreo: local("arq", "EXECUTIVO", "terreo"),
    sala: local("arq", "EXECUTIVO", "sala"),
    cortes: local("arq", "EXECUTIVO", "cortes"),
    outraFase: local("arq", "LEGAL"),
    outraDisciplina: local("pai"),
  };
  it.each<[string, Partial<LiberacaoPasta>, readonly (keyof typeof EM_CADA_LUGAR)[]]>([
    ["a disciplina", {}, ["solto", "plantas", "terreo", "sala", "cortes", "outraFase"]],
    ["a fase", { fase: "EXECUTIVO" }, ["solto", "plantas", "terreo", "sala", "cortes"]],
    ["a pasta", { fase: "EXECUTIVO", pastaId: "plantas" }, ["plantas", "terreo", "sala"]],
    ["a do meio", { fase: "EXECUTIVO", pastaId: "terreo" }, ["terreo", "sala"]],
    ["a última", { fase: "EXECUTIVO", pastaId: "sala" }, ["sala"]],
    ["pasta inexistente", { fase: "EXECUTIVO", pastaId: "nenhuma" }, []],
  ])("em %s, alcança o que está dentro, e nada ao lado", (_, alvo, esperados) => {
    const liberacoes = [liberacao(alvo)];
    const comWip = Object.entries(EM_CADA_LUGAR).filter(([, onde]) => estadosVistos(projetista, onde, { liberacoes }).includes("WIP"));
    expect(comWip.map(([nome]) => nome)).toEqual(esperados);
  });

  it("pasta excluída não é alcançada", () => {
    const pastas = [pasta("plantas", null, { excluidaEm: AGORA })];
    const liberacoes = [liberacao({ fase: "EXECUTIVO", pastaId: "plantas" })];
    expect(estadosVistos(projetista, local("arq", "EXECUTIVO", "plantas"), { liberacoes, pastas })).toEqual(CIRCULA);
  });

  it.each<[string, Partial<LiberacaoPasta>, "VALIDA" | "VENCIDA" | "ENCERRADA"]>([
    ["sem prazo", {}, "VALIDA"],
    ["um instante antes de vencer", { validoAte: depoisDe(UM_MS) }, "VALIDA"],
    ["no instante exato do vencimento", { validoAte: AGORA }, "VENCIDA"],
    ["um instante depois de vencer", { validoAte: depoisDe(-UM_MS) }, "VENCIDA"],
    ["com data inválida", { validoAte: new Date("x") }, "VENCIDA"],
    ["encerrada", { encerradaEm: AGORA }, "ENCERRADA"],
    ["encerrada antes do prazo", { validoAte: depoisDe(UM_MS), encerradaEm: AGORA }, "ENCERRADA"],
  ])("%s", (_, mudanca, situacao) => {
    const liberacoes = [liberacao(mudanca)];
    expect(situacaoDaLiberacao(liberacoes[0], AGORA)).toBe(situacao);
    const comWip = ["WIP", ...CIRCULA];
    expect(estadosVistos(projetista, local("arq"), { liberacoes })).toEqual(situacao === "VALIDA" ? comWip : CIRCULA);
  });

  it("`agora` inválido também conta como vencida", () => {
    const liberacoes = [liberacao({ validoAte: depoisDe(UM_MS) })];
    expect(estadosVistos(projetista, local("arq"), { liberacoes }, new Date("x"))).toEqual(CIRCULA);
  });

  it("de outra equipe, de outra pessoa ou de outro projeto não soma nada", () => {
    for (const mudanca of [
      { para: { tipo: "EQUIPE", id: "eq-arq" } },
      { para: { tipo: "MEMBRO", id: "m-outro" } },
      // O mesmo `id`, mas do outro tipo.
      { para: { tipo: "MEMBRO", id: "eq-est" } },
      { para: { tipo: "EQUIPE", id: "m-eu" } },
      { projetoId: "p2" },
    ] as const) {
      expect(estadosVistos(projetista, local("arq"), { liberacoes: [liberacao(mudanca)] })).toEqual(CIRCULA);
    }
    for (const semEquipe of [obra, leitor]) {
      expect(estadosVistos(semEquipe, local("arq"), { liberacoes: [liberacao()] })).toEqual(PUBLICADO);
    }
  });

  it("à obra, vale também em fase que ela não recebe, sem abrir o publicado dela", () => {
    const liberacoes = [liberacao({ ...paraMim, estados: ["COMPARTILHADO"], fase: "LEGAL" })];
    expect(estadosVistos(obra, local("arq", "LEGAL"), { liberacoes })).toEqual(["COMPARTILHADO"]);
    expect(estadosVistos(obra, local("arq", "ANTEPROJETO"), { liberacoes })).toEqual(NADA);
  });

  it("várias se somam, e a vencida não atrapalha a válida", () => {
    const liberacoes = [
      liberacao({ ...paraMim, validoAte: AGORA }),
      liberacao({ ...paraMim, estados: ["COMPARTILHADO"] }),
      liberacao({ ...paraMim, disciplinaId: "pai" }),
    ];
    expect(estadosVistos(leitor, local("arq"), { liberacoes })).toEqual(["COMPARTILHADO", "PUBLICADO"]);
    expect(estadosVistos(leitor, local("pai"), { liberacoes })).toEqual(["WIP", "PUBLICADO"]);
  });
});

describe("arquivadas (F02B, C06)", () => {
  const veArquivada = (membro: Membro, onde: Local, dados?: Partial<DadosDaVisibilidade>) =>
    estadosVistos(membro, onde, dados).includes("ARQUIVADO");

  it("só a coordenação e a equipe da disciplina as veem, em todas as fases e subpastas", () => {
    for (const fase of FASES) {
      for (const pastaId of [null, "plantas"]) {
        const quemVe = (["COORDENADOR", "PROJETISTA", "OBRA", "LEITOR"] as const).map((quem) =>
          ["est", "arq", "pai"].map((id) => veArquivada(membroDe(FUNCOES[quem]), local(id, fase, pastaId))),
        );
        expect(quemVe, fase).toEqual([[true, true, true], [true, false, false], [false, false, false], [false, false, false]]);
      }
    }
  });

  it("nenhuma liberação as alcança, com qualquer estado e em qualquer nível", () => {
    const niveis = [{}, { fase: "EXECUTIVO" }, { fase: "EXECUTIVO", pastaId: "plantas" }] as const;
    for (const funcao of [FUNCOES.PROJETISTA, FUNCOES.OBRA, FUNCOES.LEITOR]) {
      for (const nivel of niveis) {
        const liberacoes = [
          liberacao({ ...nivel, para: { tipo: "MEMBRO", id: "m-eu" }, estados: ["WIP", "COMPARTILHADO"] }),
        ];
        const onde = local("arq", "EXECUTIVO", "plantas");
        expect(estadosVistos(membroDe(funcao), onde, { liberacoes })).toEqual(["WIP", ...CIRCULA]);
      }
    }
  });

  it("trocar a equipe da disciplina as passa à nova", () => {
    const [antiga, nova] = ["eq-est", "eq-arq"].map((equipeId) => membroDe({ papel: "PROJETISTA", equipeId }));
    const vemCom = (equipeId: string | null) => {
      const disciplinasDoProjeto = [{ ...EST, equipeId }, ARQ, PAI];
      return [antiga, nova].map((membro) => veArquivada(membro, local("est"), { disciplinasDoProjeto }));
    };
    expect([vemCom("eq-est"), vemCom("eq-arq"), vemCom(null)]).toEqual([[true, false], [false, true], [false, false]]);
  });
});

describe("troca da equipe da disciplina (C14)", () => {
  const antiga = membroDe({ papel: "PROJETISTA", equipeId: "eq-est" });
  const nova = membroDe({ papel: "PROJETISTA", equipeId: "eq-arq" });
  const coordenador = membroDe(FUNCOES.COORDENADOR);
  const FUN = disciplina("fun", "eq-est");
  const divisao = {
    disciplinasDoProjeto: [FUN, ...DISCIPLINAS],
    equipesDoProjeto: ["eq-est", "eq-arq"].map((id) => ({ id, projetoId: "p1", nome: id })),
  };
  const passarPara = (equipeId: string | null) => editarDisciplina(FUN, { codigo: "FUN", nome: "fun", equipeId }, divisao, true);
  const alcanceDe = (membro: Membro, atual: Disciplina, liberacoes: readonly LiberacaoPasta[] = []) => ({
    wip: estadosVistos(membro, local("fun"), { disciplinasDoProjeto: [atual, ...DISCIPLINAS], liberacoes }).includes("WIP"),
    versoes: podeVerVersoesInternas(acessoDe(membro), atual),
    envia: podeEnviar(acessoDe(membro), atual),
  });
  const TEM_TUDO = { wip: true, versoes: true, envia: true };
  const NAO_TEM = { wip: false, versoes: false, envia: false };

  it("a nova equipe assume o WIP, e a antiga deixa de vê-lo", () => {
    expect([alcanceDe(antiga, FUN), alcanceDe(nova, FUN)]).toEqual([TEM_TUDO, NAO_TEM]);
    const trocada = passarPara("eq-arq");
    expect([alcanceDe(antiga, trocada), alcanceDe(nova, trocada)]).toEqual([NAO_TEM, TEM_TUDO]);
  });

  it("sem equipe, só a coordenação e as liberações alcançam o WIP, e ninguém envia", () => {
    const livre = passarPara(null);
    expect([alcanceDe(antiga, livre), alcanceDe(nova, livre)]).toEqual([NAO_TEM, NAO_TEM]);
    expect(alcanceDe(coordenador, livre)).toEqual({ wip: true, versoes: true, envia: false });
    const liberacoes = [liberacao({ disciplinaId: "fun" })];
    expect(alcanceDe(antiga, livre, liberacoes)).toEqual({ wip: true, versoes: false, envia: false });
  });
});

describe("estados que a pessoa pode ver no projeto", () => {
  const alcancados = (membro: Membro, dados: Partial<DadosDaVisibilidade> = {}) =>
    estadosAlcancados(escopoDeVisibilidade(membro, { ...DADOS, ...dados }, AGORA));

  it("saem das regras, e não dos documentos que existem", () => {
    expect(alcancados(membroDe(FUNCOES.COORDENADOR))).toEqual(TUDO);
    expect(alcancados(membroDe(FUNCOES.PROJETISTA))).toEqual(TUDO);
    expect(alcancados(membroDe(FUNCOES.OBRA))).toEqual(PUBLICADO);
    expect(alcancados(membroDe(FUNCOES.LEITOR))).toEqual(PUBLICADO);
  });

  it("projetista de uma equipe sem disciplinas não alcança o WIP, e quem saiu não alcança nada", () => {
    expect(alcancados(membroDe({ papel: "PROJETISTA", equipeId: "eq-nova" }))).toEqual(CIRCULA);
    expect(alcancados({ ...membroDe(FUNCOES.COORDENADOR), encerradoEm: AGORA })).toEqual(NADA);
  });
});

describe("versões internas (C15)", () => {
  it.each<[string, Funcao, boolean, boolean, boolean]>([
    ["COORDENADOR", FUNCOES.COORDENADOR, true, true, true],
    ["PROJETISTA", FUNCOES.PROJETISTA, true, false, false],
    ["OBRA", FUNCOES.OBRA, false, false, false],
    ["LEITOR", FUNCOES.LEITOR, false, false, false],
  ])("%s: própria, alheia e sem equipe, com ou sem a marca de administrador", (_, funcao, propria, alheia, semEquipe) => {
    for (const admin of [false, true]) {
      const acesso = acessoDe(membroDe(funcao), admin);
      expect([EST, ARQ, PAI].map((d) => podeVerVersoesInternas(acesso, d))).toEqual([propria, alheia, semEquipe]);
    }
    expect(podeVerVersoesInternas(acessoDe(null, true), EST)).toBe(false);
  });

  it("quem vê o WIP por liberação não as vê, nem passa a enviar", () => {
    const projetista = membroDe(FUNCOES.PROJETISTA);
    expect(estadosVistos(projetista, local("arq"), { liberacoes: [liberacao()] })).toContain("WIP");
    expect(podeVerVersoesInternas(acessoDe(projetista), ARQ)).toBe(false);
    expect(disciplinasQueEnvia(acessoDe(projetista), DISCIPLINAS)).toEqual(new Set(["est"]));
  });
});

describe("quem vê um lugar pelo papel (C60)", () => {
  const ROTULOS = { COORDENACAO: "coord", EQUIPE: "equipe", OUTRAS_EQUIPES: "outras", LEITORES: "leitor", OBRA: "obra" };
  const resumo = (lugar: Lugar, dados: Partial<DadosDaVisibilidade> = {}, previstas: readonly Fase[] = FASES) =>
    acessoPeloPapel(lugar, previstas, { ...DADOS, ...dados }).map(({ quem, estados, soNasFases }) => [
      ROTULOS[quem],
      estados,
      soNasFases,
    ]);

  it("em uma fase que a obra recebe, em uma que não recebe e em uma subpasta", () => {
    const comuns = [["coord", TUDO, null], ["equipe", TUDO, null], ["outras", CIRCULA, null], ["leitor", PUBLICADO, null]];
    for (const pastaId of [null, "plantas"]) {
      const naFase = (fase: Fase) => resumo({ disciplinaId: "arq", fase, pastaId });
      expect(naFase("EXECUTIVO")).toEqual([...comuns, ["obra", PUBLICADO, null]]);
      expect(naFase("LEGAL")).toEqual([...comuns, ["obra", NADA, null]]);
    }
  });

  it("na disciplina inteira, diz em quais das fases previstas a obra vê", () => {
    const obra = (previstas: readonly Fase[]) =>
      resumo({ disciplinaId: "arq", fase: null, pastaId: null }, {}, previstas).find(([quem]) => quem === "obra");
    expect(obra(["LEGAL", "PRE_EXECUTIVO", "EXECUTIVO"])).toEqual(["obra", PUBLICADO, ["PRE_EXECUTIVO", "EXECUTIVO"]]);
    expect(obra(["EXECUTIVO"])).toEqual(["obra", PUBLICADO, null]);
    expect(obra(["LEGAL"])).toEqual(["obra", NADA, null]);
  });

  it("sem equipe na disciplina, essa linha não existe; as liberações não entram", () => {
    const liberacoes = [liberacao({ disciplinaId: "pai" })];
    const quem = resumo({ disciplinaId: "pai", fase: "EXECUTIVO", pastaId: null }, { liberacoes });
    expect(quem).toEqual([["coord", TUDO, null], ["outras", CIRCULA, null], ["leitor", PUBLICADO, null], ["obra", PUBLICADO, null]]);
  });

  it("é sempre o mesmo que as consultas mostram a quem tem aquele papel", () => {
    const MEMBROS: Record<QuemPeloPapel, (equipeId: string | null) => Membro> = {
      COORDENACAO: () => membroDe(FUNCOES.COORDENADOR),
      EQUIPE: (equipeId) => membroDe({ papel: "PROJETISTA", equipeId: equipeId! }),
      OUTRAS_EQUIPES: () => membroDe({ papel: "PROJETISTA", equipeId: "eq-outra" }),
      LEITORES: () => membroDe(FUNCOES.LEITOR),
      OBRA: () => membroDe(FUNCOES.OBRA),
    };
    for (const { id: disciplinaId, equipeId } of DISCIPLINAS) {
      for (const fase of [null, ...FASES]) {
        for (const pastaId of fase === null ? [null] : [null, "plantas", "sala"]) {
          for (const { quem, estados, soNasFases } of acessoPeloPapel({ disciplinaId, fase, pastaId }, FASES, DADOS)) {
            for (const cada of fase === null ? FASES : [fase]) {
              const vistos = estadosVistos(MEMBROS[quem](equipeId), local(disciplinaId, cada, pastaId));
              const informados = soNasFases === null || soNasFases.includes(cada) ? estados : NADA;
              expect(vistos, `${quem} em ${disciplinaId}, ${cada}`).toEqual(informados);
            }
          }
        }
      }
    }
  });
});

describe("liberações que valem em um lugar (C60)", () => {
  const LIBERACOES = [
    liberacao({ id: "disciplina" }),
    liberacao({ id: "fase", fase: "EXECUTIVO" }),
    liberacao({ id: "plantas", fase: "EXECUTIVO", pastaId: "plantas" }),
    liberacao({ id: "terreo", fase: "EXECUTIVO", pastaId: "terreo" }),
    liberacao({ id: "cortes", fase: "EXECUTIVO", pastaId: "cortes" }),
    liberacao({ id: "legal", fase: "LEGAL" }),
    liberacao({ id: "outra", disciplinaId: "est" }),
    liberacao({ id: "excluida", fase: "EXECUTIVO", pastaId: "nenhuma" }),
  ];
  const idsEm = (lugar: Lugar) => liberacoesDoLugar(LIBERACOES, lugar, PASTAS).map(({ id }) => id);

  it.each<[string, Lugar, string[]]>([
    ["disciplina", { disciplinaId: "arq", fase: null, pastaId: null }, ["disciplina"]],
    ["fase", { disciplinaId: "arq", fase: "EXECUTIVO", pastaId: null }, ["disciplina", "fase"]],
    ["subpasta", { disciplinaId: "arq", fase: "EXECUTIVO", pastaId: "plantas" }, ["disciplina", "fase", "plantas"]],
    ["a do fundo", { disciplinaId: "arq", fase: "EXECUTIVO", pastaId: "sala" }, ["disciplina", "fase", "plantas", "terreo"]],
    ["outra fase", { disciplinaId: "arq", fase: "LEGAL", pastaId: null }, ["disciplina", "legal"]],
    ["outra disciplina", { disciplinaId: "pai", fase: "EXECUTIVO", pastaId: null }, []],
  ])("%s: as dela e as dos níveis acima, nunca as de dentro nem as do lado", (_, lugar, esperadas) => {
    expect(idsEm(lugar)).toEqual(esperadas);
  });

  it("são exatamente as que mostram ao destinatário um documento dali", () => {
    const projetista = membroDe(FUNCOES.PROJETISTA);
    for (const pastaId of [null, "plantas", "terreo", "sala", "cortes"]) {
      const comEfeito = LIBERACOES.filter((uma) =>
        estadosVistos(projetista, local("arq", "EXECUTIVO", pastaId), { liberacoes: [uma] }).includes("WIP"),
      );
      expect(idsEm({ disciplinaId: "arq", fase: "EXECUTIVO", pastaId })).toEqual(comEfeito.map(({ id }) => id));
    }
  });
});

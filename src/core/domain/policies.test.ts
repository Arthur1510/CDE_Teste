import { beforeAll, describe, expect, it } from "vitest";
import { aceitarConvite, cancelarConvite, novoConvite, type Convite } from "./convite";
import { novoMembro, type Funcao, type Membro } from "./membro";
import { abasDeConfiguracoes, exigirAba, menuExibido } from "./menu";
import {
  allowedActionsDaEquipe,
  allowedActionsDoConvite,
  allowedActionsDoMembro,
  allowedActionsDoProjeto,
  exigirAbrirProjeto,
  exigirCriarProjeto,
  exigirGerirPessoas,
  exigirVerAvisos,
  exigirVerDocumentos,
  podeAbrirProjeto,
  podeCriarProjeto,
  podeGerirPessoas,
  podeVerAvisos,
  podeVerDocumentos,
  type AcessoAoProjeto,
  type EstadoDaAcao,
} from "./policies";
import { lerEmail } from "./usuario";

const AGORA = new Date("2027-01-10T12:00:00Z");
const VENCIDO = new Date("2027-01-20T12:00:00Z");

const FUNCOES = {
  COORDENADOR: { papel: "COORDENADOR", equipeId: null },
  PROJETISTA: { papel: "PROJETISTA", equipeId: "eq-est" },
  OBRA: { papel: "OBRA", equipeId: null },
  LEITOR: { papel: "LEITOR", equipeId: null },
} satisfies Record<string, Funcao>;

type Vinculo = keyof typeof FUNCOES | null;

const vincular = (usuarioId: string, vinculo: keyof typeof FUNCOES, projetoId = "p1"): Membro =>
  novoMembro({ projetoId, usuarioId, funcao: FUNCOES[vinculo] }, AGORA);

const acessoDe = (vinculo: Vinculo, adminGeral = false): AcessoAoProjeto => ({
  usuario: { id: "eu", adminGeral },
  projetoId: "p1",
  membro: vinculo && vincular("eu", vinculo),
});

const codigoDe = (fn: () => void): string => {
  try {
    fn();
    return "OK";
  } catch (erro) {
    return (erro as { codigo: string }).codigo;
  }
};

const SIM: EstadoDaAcao = { permitida: true, motivoDoBloqueio: null };
const NAO: EstadoDaAcao = { permitida: false, motivoDoBloqueio: null };

const MATRIZ: {
  quem: string;
  vinculo: Vinculo;
  admin: boolean;
  criarProjeto: string;
  abrirProjeto: string;
  gerirPessoas: string;
  verDocumentos: string;
  acoesDeGestao: EstadoDaAcao;
}[] = [
  { quem: "COORDENADOR", vinculo: "COORDENADOR", admin: false, criarProjeto: "NEGADO", abrirProjeto: "OK", gerirPessoas: "OK", verDocumentos: "OK", acoesDeGestao: SIM },
  { quem: "PROJETISTA", vinculo: "PROJETISTA", admin: false, criarProjeto: "NEGADO", abrirProjeto: "OK", gerirPessoas: "NEGADO", verDocumentos: "OK", acoesDeGestao: NAO },
  { quem: "OBRA", vinculo: "OBRA", admin: false, criarProjeto: "NEGADO", abrirProjeto: "OK", gerirPessoas: "NEGADO", verDocumentos: "OK", acoesDeGestao: NAO },
  { quem: "LEITOR", vinculo: "LEITOR", admin: false, criarProjeto: "NEGADO", abrirProjeto: "OK", gerirPessoas: "NEGADO", verDocumentos: "OK", acoesDeGestao: NAO },
  { quem: "não membro", vinculo: null, admin: false, criarProjeto: "NEGADO", abrirProjeto: "NAO_ENCONTRADO", gerirPessoas: "NAO_ENCONTRADO", verDocumentos: "NAO_ENCONTRADO", acoesDeGestao: NAO },
  { quem: "administrador não membro", vinculo: null, admin: true, criarProjeto: "OK", abrirProjeto: "OK", gerirPessoas: "OK", verDocumentos: "NAO_ENCONTRADO", acoesDeGestao: SIM },
  { quem: "administrador COORDENADOR", vinculo: "COORDENADOR", admin: true, criarProjeto: "OK", abrirProjeto: "OK", gerirPessoas: "OK", verDocumentos: "OK", acoesDeGestao: SIM },
  { quem: "administrador PROJETISTA", vinculo: "PROJETISTA", admin: true, criarProjeto: "OK", abrirProjeto: "OK", gerirPessoas: "OK", verDocumentos: "OK", acoesDeGestao: SIM },
  { quem: "administrador OBRA", vinculo: "OBRA", admin: true, criarProjeto: "OK", abrirProjeto: "OK", gerirPessoas: "OK", verDocumentos: "OK", acoesDeGestao: SIM },
  { quem: "administrador LEITOR", vinculo: "LEITOR", admin: true, criarProjeto: "OK", abrirProjeto: "OK", gerirPessoas: "OK", verDocumentos: "OK", acoesDeGestao: SIM },
];

let convite: Convite;
beforeAll(async () => {
  const email = lerEmail("ana@estrutura.com");
  ({ convite } = await novoConvite(
    { projetoId: "p1", email, funcao: FUNCOES.PROJETISTA, validadeEmDias: 7 },
    AGORA,
  ));
});

describe.each(MATRIZ)("matriz de permissões (C12): $quem", (linha) => {
  const acesso = acessoDe(linha.vinculo, linha.admin);

  it("abre, gere, cria e vê documentos só no que lhe cabe", () => {
    expect({
      criarProjeto: codigoDe(() => exigirCriarProjeto(acesso.usuario)),
      abrirProjeto: codigoDe(() => exigirAbrirProjeto(acesso)),
      gerirPessoas: codigoDe(() => exigirGerirPessoas(acesso)),
      verDocumentos: codigoDe(() => exigirVerDocumentos(acesso)),
    }).toEqual({
      criarProjeto: linha.criarProjeto,
      abrirProjeto: linha.abrirProjeto,
      gerirPessoas: linha.gerirPessoas,
      verDocumentos: linha.verDocumentos,
    });
  });

  it("as perguntas `pode*` concordam com as exigências", () => {
    expect(podeCriarProjeto(acesso.usuario)).toBe(linha.criarProjeto === "OK");
    expect(podeAbrirProjeto(acesso)).toBe(linha.abrirProjeto === "OK");
    expect(podeGerirPessoas(acesso)).toBe(linha.gerirPessoas === "OK");
    expect(podeVerDocumentos(acesso)).toBe(linha.verDocumentos === "OK");
    expect(podeVerAvisos(acesso)).toBe(linha.vinculo !== null);
    expect(codigoDe(() => exigirVerAvisos(acesso))).toBe(linha.vinculo ? "OK" : "NAO_ENCONTRADO");
  });

  it("recebe as ações de projeto, equipe, membro e convite", () => {
    const { acoesDeGestao } = linha;
    const projetista = vincular("ana", "PROJETISTA");
    const obra = vincular("bruno", "OBRA");

    expect(allowedActionsDoProjeto(acesso)).toEqual({
      renomear: acoesDeGestao,
      criarEquipe: acoesDeGestao,
      convidar: acoesDeGestao,
    });
    expect(allowedActionsDaEquipe(acesso, { membrosAtivos: 0, convitesPendentes: 0 })).toEqual({
      alterar: acoesDeGestao,
      excluir: acoesDeGestao,
    });
    expect(allowedActionsDoMembro(acesso, projetista, [projetista])).toEqual({
      alterarPapel: acoesDeGestao,
      alterarEquipe: acoesDeGestao,
      remover: acoesDeGestao,
    });
    expect(allowedActionsDoMembro(acesso, obra, [obra])).toEqual({
      alterarPapel: acoesDeGestao,
      alterarEquipe: NAO,
      remover: acoesDeGestao,
    });
    expect(allowedActionsDoConvite(acesso, convite, AGORA)).toEqual({
      renovar: acoesDeGestao,
      cancelar: acoesDeGestao,
    });
  });
});

describe("vínculo que não vale (C12)", () => {
  it.each([
    ["encerrado", { ...vincular("eu", "COORDENADOR"), encerradoEm: AGORA }],
    ["de outro projeto", vincular("eu", "COORDENADOR", "p2")],
    ["de outra pessoa", vincular("outro", "COORDENADOR")],
  ])("%s equivale a não ser membro", (_, membro) => {
    const acesso: AcessoAoProjeto = { usuario: { id: "eu", adminGeral: false }, projetoId: "p1", membro };

    expect(codigoDe(() => exigirAbrirProjeto(acesso))).toBe("NAO_ENCONTRADO");
    expect(codigoDe(() => exigirGerirPessoas(acesso))).toBe("NAO_ENCONTRADO");
    expect(codigoDe(() => exigirVerDocumentos(acesso))).toBe("NAO_ENCONTRADO");
    expect(menuExibido(acesso)).toEqual([]);
  });
});

describe("ações bloqueadas no momento", () => {
  const coordenador = acessoDe("COORDENADOR");
  const leitor = acessoDe("LEITOR");

  it("o único coordenador aparece bloqueado, com o motivo; com dois, não", () => {
    const rafael = vincular("rafael", "COORDENADOR");
    const bia = vincular("bia", "COORDENADOR");
    const bloqueada = { permitida: true, motivoDoBloqueio: expect.stringContaining("ao menos um coordenador") };

    expect(allowedActionsDoMembro(coordenador, rafael, [rafael])).toEqual({
      alterarPapel: bloqueada,
      alterarEquipe: NAO,
      remover: bloqueada,
    });
    expect(allowedActionsDoMembro(coordenador, rafael, [rafael, bia])).toEqual({
      alterarPapel: SIM,
      alterarEquipe: NAO,
      remover: SIM,
    });
    expect(allowedActionsDoMembro(leitor, rafael, [rafael]).alterarPapel).toEqual(NAO);
  });

  it("equipe com membros ou convites não pode ser excluída, e o motivo diz o que fazer", () => {
    expect(allowedActionsDaEquipe(coordenador, { membrosAtivos: 2, convitesPendentes: 0 }).excluir).toEqual({
      permitida: true,
      motivoDoBloqueio: expect.stringContaining("membros"),
    });
    expect(allowedActionsDaEquipe(coordenador, { membrosAtivos: 0, convitesPendentes: 1 }).excluir).toEqual({
      permitida: true,
      motivoDoBloqueio: expect.stringContaining("convites"),
    });
  });

  it("convite vencido ainda pode ser renovado; aceito ou cancelado, não", () => {
    const aceito = aceitarConvite(convite, { id: "ana", email: convite.email }, AGORA).convite;

    expect(allowedActionsDoConvite(coordenador, convite, VENCIDO)).toEqual({ renovar: SIM, cancelar: SIM });
    expect(allowedActionsDoConvite(coordenador, aceito, AGORA)).toEqual({ renovar: NAO, cancelar: NAO });
    expect(allowedActionsDoConvite(coordenador, cancelarConvite(convite), AGORA)).toEqual({ renovar: NAO, cancelar: NAO });
  });
});

describe("abas de Configurações", () => {
  const TODAS = [
    "PROJETO",
    "DISCIPLINAS",
    "EQUIPES",
    "MEMBROS",
    "PERMISSOES",
    "NOMENCLATURA",
    "PASTAS",
  ] as const;

  it.each<[string, Vinculo, boolean, readonly string[]]>([
    ["COORDENADOR", "COORDENADOR", false, TODAS],
    ["PROJETISTA", "PROJETISTA", false, []],
    ["OBRA", "OBRA", false, []],
    ["LEITOR", "LEITOR", false, []],
    ["não membro", null, false, []],
    ["administrador não membro", null, true, ["PROJETO", "EQUIPES", "MEMBROS"]],
    ["administrador COORDENADOR", "COORDENADOR", true, TODAS],
    ["administrador LEITOR", "LEITOR", true, ["PROJETO", "EQUIPES", "MEMBROS"]],
  ])("%s", (_, vinculo, admin, abas) => {
    const acesso = acessoDe(vinculo, admin);

    expect(abasDeConfiguracoes(acesso)).toEqual(abas);
    for (const aba of TODAS) {
      expect(codigoDe(() => exigirAba(acesso, aba))).toBe(abas.includes(aba) ? "OK" : "NAO_ENCONTRADO");
    }
  });
});

import { describe, expect, it } from "vitest";
import type { ApontamentoDeProjeto, StatusDoApontamento } from "./apontamento";
import type { Disciplina } from "./disciplina";
import type { EstadoDaRevisao } from "./documento";
import { novoMembro, type Funcao, type Membro } from "./membro";
import {
  allowedActionsDoApontamento,
  allowedActionsDosApontamentos,
  exigirComentarApontamento,
  exigirCriarApontamento,
  exigirEditarApontamento,
  exigirEncerrarApontamento,
  exigirGerirVisibilidade,
  exigirReabrirApontamento,
  exigirTratarApontamento,
  exigirVerApontamentos,
  MOTIVO_VISIBILIDADE_EM_WIP,
  podeComentarApontamento,
  podeCriarApontamento,
  podeEditarApontamento,
  podeEncerrarApontamento,
  podeGerirVisibilidade,
  podeReabrirApontamento,
  podeTratarApontamento,
  podeVerApontamentos,
  podeVerVersoesInternas,
  type AcessoAoProjeto,
  type EstadoDaAcao,
} from "./policies";
import {
  escopoDeApontamentos,
  escopoDeVisibilidade,
  podeVerApontamento,
  podeVerPosicaoNaPrancha,
  type DadosDaVisibilidade,
} from "./visibilidade";

const AGORA = new Date("2027-01-15T12:00:00Z");

const ARQ: Disciplina = { id: "d-arq", projetoId: "p1", codigo: "ARQ", nome: "Arquitetura", equipeId: "eq-arq" };
const EST: Disciplina = { id: "d-est", projetoId: "p1", codigo: "EST", nome: "Estrutura", equipeId: "eq-est" };
const HID: Disciplina = { id: "d-hid", projetoId: "p1", codigo: "HID", nome: "Hidrossanitário", equipeId: "eq-hid" };
const DISCIPLINAS = [ARQ, EST, HID];

const membro = (
  usuarioId: string,
  funcao: Funcao,
  mudancas: Partial<Pick<Membro, "id" | "projetoId" | "encerradoEm">> = {},
): Membro => ({
  ...novoMembro({ projetoId: "p1", usuarioId, funcao }, AGORA),
  ...mudancas,
});

const acesso = (m: Membro | null, usuarioId = m?.usuarioId ?? "u-estranho", adminGeral = false): AcessoAoProjeto => ({
  usuario: { id: usuarioId, adminGeral },
  projetoId: "p1",
  membro: m,
});

const COORD = membro("u-coord", { papel: "COORDENADOR", equipeId: null });
const PROJ_ARQ = membro("u-arq", { papel: "PROJETISTA", equipeId: "eq-arq" });
const PROJ_EST = membro("u-est", { papel: "PROJETISTA", equipeId: "eq-est" });
const PROJ_HID = membro("u-hid", { papel: "PROJETISTA", equipeId: "eq-hid" });
const OBRA = membro("u-obra", { papel: "OBRA", equipeId: null });
const LEITOR = membro("u-leitor", { papel: "LEITOR", equipeId: null });

const apontamento = (
  mudancas: Partial<ApontamentoDeProjeto> = {},
): Pick<
  ApontamentoDeProjeto,
  "projetoId" | "tipo" | "disciplinaId" | "visibilidade" | "equipesVisiveisIds" | "status" | "autorId" | "responsavelId" | "documentoId"
> => ({
  projetoId: "p1",
  tipo: "PROJETO",
  disciplinaId: "d-arq",
  visibilidade: "TODAS_EQUIPES",
  equipesVisiveisIds: [],
  status: "ABERTO",
  autorId: "u-autor",
  responsavelId: "u-resp",
  documentoId: "doc-1",
  ...mudancas,
});

const SIM: EstadoDaAcao = { permitida: true, motivoDoBloqueio: null };
const NAO: EstadoDaAcao = { permitida: false, motivoDoBloqueio: null };

const codigoDe = (fn: () => void): string => {
  try {
    fn();
    return "OK";
  } catch (erro) {
    return (erro as { codigo: string }).codigo;
  }
};

describe("escopoDeApontamentos e podeVerApontamento (F04, C10)", () => {
  const interno = apontamento({ visibilidade: "INTERNO" });
  const selecionadasEst = apontamento({ visibilidade: "EQUIPES_SELECIONADAS", equipesVisiveisIds: ["eq-est"] });
  const todas = apontamento({ visibilidade: "TODAS_EQUIPES" });
  const outroProjeto = apontamento({ projetoId: "p2", visibilidade: "TODAS_EQUIPES" });
  const rfi = { projetoId: "p1", tipo: "RFI" as const };

  it("COORDENADOR vê todos os apontamentos PROJETO do projeto (nunca outro projeto)", () => {
    const escopo = escopoDeApontamentos(COORD, DISCIPLINAS);
    expect(escopo).toEqual({ projetoId: "p1", acesso: "TODOS_PROJETO" });
    expect(podeVerApontamento(escopo, interno)).toBe(true);
    expect(podeVerApontamento(escopo, selecionadasEst)).toBe(true);
    expect(podeVerApontamento(escopo, todas)).toBe(true);
    expect(podeVerApontamento(escopo, outroProjeto)).toBe(false);
    expect(podeVerApontamento(escopo, rfi)).toBe(false);
  });

  it("PROJETISTA vê os da própria disciplina em qualquer modo, EQUIPES_SELECIONADAS com sua equipe e TODAS_EQUIPES", () => {
    const escopoArq = escopoDeApontamentos(PROJ_ARQ, DISCIPLINAS);
    expect(podeVerApontamento(escopoArq, interno)).toBe(true);
    expect(podeVerApontamento(escopoArq, selecionadasEst)).toBe(true);
    expect(podeVerApontamento(escopoArq, todas)).toBe(true);

    const escopoEst = escopoDeApontamentos(PROJ_EST, DISCIPLINAS);
    expect(podeVerApontamento(escopoEst, interno)).toBe(false);
    expect(podeVerApontamento(escopoEst, selecionadasEst)).toBe(true);
    expect(podeVerApontamento(escopoEst, todas)).toBe(true);

    const escopoHid = escopoDeApontamentos(PROJ_HID, DISCIPLINAS);
    expect(podeVerApontamento(escopoHid, interno)).toBe(false);
    expect(podeVerApontamento(escopoHid, selecionadasEst)).toBe(false);
    expect(podeVerApontamento(escopoHid, todas)).toBe(true);
  });

  it("OBRA, LEITOR e membro encerrado não veem nenhum apontamento PROJETO", () => {
    for (const m of [OBRA, LEITOR, { ...COORD, encerradoEm: AGORA }, { ...PROJ_ARQ, encerradoEm: AGORA }]) {
      const escopo = escopoDeApontamentos(m, DISCIPLINAS);
      expect(escopo.acesso).toBe("NENHUM");
      expect(podeVerApontamento(escopo, interno)).toBe(false);
      expect(podeVerApontamento(escopo, selecionadasEst)).toBe(false);
      expect(podeVerApontamento(escopo, todas)).toBe(false);
    }
  });

  it("trocar a equipe da disciplina transfere imediatamente a visibilidade", () => {
    const disciplinasTrocadas = [{ ...ARQ, equipeId: "eq-est" }, EST, HID];
    expect(podeVerApontamento(escopoDeApontamentos(PROJ_EST, disciplinasTrocadas), interno)).toBe(true);
    expect(podeVerApontamento(escopoDeApontamentos(PROJ_ARQ, disciplinasTrocadas), interno)).toBe(false);
  });
});

describe("podeVerPosicaoNaPrancha (F04, C11)", () => {
  const DADOS_DOC: DadosDaVisibilidade = {
    disciplinasDoProjeto: DISCIPLINAS,
    fasesDaObra: ["EXECUTIVO"],
    liberacoes: [],
    pastas: [],
  };
  const LOCAL_ARQ = { projetoId: "p1", disciplinaId: "d-arq", fase: "EXECUTIVO" as const, pastaId: null };

  it("retorna falso quando não há prancha (origem nula)", () => {
    const escopoCoord = escopoDeVisibilidade(COORD, DADOS_DOC, AGORA);
    expect(podeVerPosicaoNaPrancha(escopoCoord, true, null)).toBe(false);
  });

  it("retorna falso quando o usuário não vê a revisão de origem (ex.: arquivada para outra equipe)", () => {
    const escopoEst = escopoDeVisibilidade(PROJ_EST, DADOS_DOC, AGORA);
    const escopoArq = escopoDeVisibilidade(PROJ_ARQ, DADOS_DOC, AGORA);
    const origemArquivada = {
      documento: LOCAL_ARQ,
      revisao: { estado: "ARQUIVADO" as const, versaoAtual: 1 },
      arquivo: { versaoInterna: 1 },
    };

    expect(podeVerPosicaoNaPrancha(escopoEst, podeVerVersoesInternas(acesso(PROJ_EST), ARQ), origemArquivada)).toBe(
      false,
    );
    expect(podeVerPosicaoNaPrancha(escopoArq, podeVerVersoesInternas(acesso(PROJ_ARQ), ARQ), origemArquivada)).toBe(
      true,
    );
  });

  it("retorna falso para arquivo de versão interna anterior quando o usuário não podeVerVersoesInternas", () => {
    const escopoEst = escopoDeVisibilidade(PROJ_EST, DADOS_DOC, AGORA);
    const escopoArq = escopoDeVisibilidade(PROJ_ARQ, DADOS_DOC, AGORA);
    const escopoCoord = escopoDeVisibilidade(COORD, DADOS_DOC, AGORA);

    const origemVersaoAnterior = {
      documento: LOCAL_ARQ,
      revisao: { estado: "COMPARTILHADO" as const, versaoAtual: 2 },
      arquivo: { versaoInterna: 1 },
    };
    const origemVersaoAtual = {
      documento: LOCAL_ARQ,
      revisao: { estado: "COMPARTILHADO" as const, versaoAtual: 2 },
      arquivo: { versaoInterna: 2 },
    };

    // Outra equipe: vê a versão atual, mas não versão interna anterior
    expect(podeVerPosicaoNaPrancha(escopoEst, podeVerVersoesInternas(acesso(PROJ_EST), ARQ), origemVersaoAtual)).toBe(
      true,
    );
    expect(
      podeVerPosicaoNaPrancha(escopoEst, podeVerVersoesInternas(acesso(PROJ_EST), ARQ), origemVersaoAnterior),
    ).toBe(false);

    // Equipe da disciplina e coordenação veem também versão interna anterior
    expect(
      podeVerPosicaoNaPrancha(escopoArq, podeVerVersoesInternas(acesso(PROJ_ARQ), ARQ), origemVersaoAnterior),
    ).toBe(true);
    expect(
      podeVerPosicaoNaPrancha(escopoCoord, podeVerVersoesInternas(acesso(COORD), ARQ), origemVersaoAnterior),
    ).toBe(true);
  });
});

describe("policies.ts e allowedActions de apontamentos (F04, C12)", () => {
  it("podeVerApontamentos / exigirVerApontamentos e allowedActionsDosApontamentos", () => {
    for (const [m, admin, esperado] of [
      [COORD, false, true],
      [PROJ_ARQ, false, true],
      [OBRA, false, false],
      [LEITOR, false, false],
      [null, false, false],
      [null, true, false], // adminGeral não membro nunca vê apontamentos!
      [{ ...COORD, encerradoEm: AGORA }, false, false],
    ] as const) {
      const ac = acesso(m, m?.usuarioId ?? "u-x", admin);
      expect(podeVerApontamentos(ac)).toBe(esperado);
      expect(codigoDe(() => exigirVerApontamentos(ac))).toBe(esperado ? "OK" : "NAO_ENCONTRADO");
      expect(allowedActionsDosApontamentos(ac)).toEqual({ criar: esperado ? SIM : NAO });
    }
  });

  it("podeCriarApontamento: em WIP só equipe ou coordenação; em ARQUIVADO ninguém; em COMPARTILHADO/PUBLICADO/avulso qualquer projetista ou coordenador", () => {
    for (const estado of [null, "COMPARTILHADO", "PUBLICADO"] as const) {
      expect(podeCriarApontamento(acesso(COORD), ARQ, estado)).toBe(true);
      expect(podeCriarApontamento(acesso(PROJ_ARQ), ARQ, estado)).toBe(true);
      expect(podeCriarApontamento(acesso(PROJ_EST), ARQ, estado)).toBe(true);
      expect(podeCriarApontamento(acesso(OBRA), ARQ, estado)).toBe(false);
      expect(podeCriarApontamento(acesso(LEITOR), ARQ, estado)).toBe(false);
    }

    // WIP: só equipe da disciplina ou coordenação (outra equipe recebe NEGADO)
    expect(podeCriarApontamento(acesso(COORD), ARQ, "WIP")).toBe(true);
    expect(podeCriarApontamento(acesso(PROJ_ARQ), ARQ, "WIP")).toBe(true);
    expect(podeCriarApontamento(acesso(PROJ_EST), ARQ, "WIP")).toBe(false);
    expect(codigoDe(() => exigirCriarApontamento(acesso(PROJ_EST), ARQ, "WIP"))).toBe("NEGADO");
    expect(codigoDe(() => exigirCriarApontamento(acesso(OBRA), ARQ, "WIP"))).toBe("NAO_ENCONTRADO");

    // ARQUIVADO: bloqueado para todos
    expect(podeCriarApontamento(acesso(COORD), ARQ, "ARQUIVADO")).toBe(false);
    expect(podeCriarApontamento(acesso(PROJ_ARQ), ARQ, "ARQUIVADO")).toBe(false);
  });

  it("allowedActionsDoApontamento para cada perfil em ABERTO (com prancha e avulso)", () => {
    const autor = membro("u-autor", { papel: "PROJETISTA", equipeId: "eq-est" });
    const responsavel = membro("u-resp", { papel: "PROJETISTA", equipeId: "eq-est" });
    const convidado = membro("u-convidado", { papel: "PROJETISTA", equipeId: "eq-hid" });

    const apComPrancha = apontamento({ status: "ABERTO", documentoId: "doc-1" });
    const apAvulso = apontamento({ status: "ABERTO", documentoId: null });

    // Coordenação: tudo permitido (exceto reabrir em ABERTO; vincularPrancha só em avulso)
    expect(allowedActionsDoApontamento(acesso(COORD), apComPrancha, ARQ, "COMPARTILHADO")).toEqual({
      editar: SIM,
      vincularPrancha: NAO,
      editarPosicao: SIM,
      anexarImagem: SIM,
      removerImagem: SIM,
      gerirVisibilidade: SIM,
      iniciar: SIM,
      resolver: SIM,
      encerrar: SIM,
      reabrir: NAO,
      comentar: SIM,
    });
    expect(allowedActionsDoApontamento(acesso(COORD), apAvulso, ARQ, null)).toMatchObject({
      vincularPrancha: SIM,
      editarPosicao: NAO,
    });

    // Equipe da disciplina (não autor nem responsável): edita, gere visibilidade, inicia/resolve, comenta; NÃO encerra
    expect(allowedActionsDoApontamento(acesso(PROJ_ARQ), apComPrancha, ARQ, "COMPARTILHADO")).toEqual({
      editar: SIM,
      vincularPrancha: NAO,
      editarPosicao: SIM,
      anexarImagem: SIM,
      removerImagem: SIM,
      gerirVisibilidade: SIM,
      iniciar: SIM,
      resolver: SIM,
      encerrar: NAO,
      reabrir: NAO,
      comentar: SIM,
    });

    // Autor (de outra equipe, não responsável): edita, encerra, comenta; NÃO gere visibilidade, NÃO inicia/resolve
    expect(allowedActionsDoApontamento(acesso(autor), apComPrancha, ARQ, "COMPARTILHADO")).toEqual({
      editar: SIM,
      vincularPrancha: NAO,
      editarPosicao: SIM,
      anexarImagem: SIM,
      removerImagem: SIM,
      gerirVisibilidade: NAO,
      iniciar: NAO,
      resolver: NAO,
      encerrar: SIM,
      reabrir: NAO,
      comentar: SIM,
    });

    // Responsável (de outra equipe, não autor): edita, inicia/resolve, comenta; NÃO gere visibilidade, NÃO encerra
    expect(allowedActionsDoApontamento(acesso(responsavel), apComPrancha, ARQ, "COMPARTILHADO")).toEqual({
      editar: SIM,
      vincularPrancha: NAO,
      editarPosicao: SIM,
      anexarImagem: SIM,
      removerImagem: SIM,
      gerirVisibilidade: NAO,
      iniciar: SIM,
      resolver: SIM,
      encerrar: NAO,
      reabrir: NAO,
      comentar: SIM,
    });

    // Projetista convidado (vê, mas não é autor, responsável nem equipe da disciplina): só pode comentar
    expect(allowedActionsDoApontamento(acesso(convidado), apComPrancha, ARQ, "COMPARTILHADO")).toEqual({
      editar: NAO,
      vincularPrancha: NAO,
      editarPosicao: NAO,
      anexarImagem: NAO,
      removerImagem: NAO,
      gerirVisibilidade: NAO,
      iniciar: NAO,
      resolver: NAO,
      encerrar: NAO,
      reabrir: NAO,
      comentar: SIM,
    });

    // As exigências correspondentes negam ações ao convidado
    expect(codigoDe(() => exigirEditarApontamento(acesso(convidado), apComPrancha, ARQ))).toBe("NEGADO");
    expect(codigoDe(() => exigirGerirVisibilidade(acesso(convidado), apComPrancha, ARQ))).toBe("NEGADO");
    expect(codigoDe(() => exigirTratarApontamento(acesso(convidado), apComPrancha, ARQ))).toBe("NEGADO");
    expect(codigoDe(() => exigirEncerrarApontamento(acesso(convidado), apComPrancha))).toBe("NEGADO");
    expect(codigoDe(() => exigirReabrirApontamento(acesso(convidado), apComPrancha, ARQ))).toBe("NEGADO");
    expect(codigoDe(() => exigirComentarApontamento(acesso(convidado), apComPrancha))).toBe("OK");
  });

  it("gerirVisibilidade fica bloqueado em revisão WIP e desabilitado em ENCERRADO", () => {
    const apWip = apontamento({ status: "ABERTO", visibilidade: "INTERNO" });
    expect(podeGerirVisibilidade(acesso(PROJ_ARQ), apWip, ARQ, "WIP")).toBe(false);
    expect(podeGerirVisibilidade(acesso(COORD), apWip, ARQ, "WIP")).toBe(false);
    expect(allowedActionsDoApontamento(acesso(PROJ_ARQ), apWip, ARQ, "WIP").gerirVisibilidade).toEqual({
      permitida: true,
      motivoDoBloqueio: MOTIVO_VISIBILIDADE_EM_WIP,
    });
    expect(allowedActionsDoApontamento(acesso(PROJ_EST), apWip, ARQ, "WIP").gerirVisibilidade).toEqual(NAO);
  });

  it("regras de status: EM_ANDAMENTO, RESOLVIDO e ENCERRADO", () => {
    const autor = membro("u-autor", { papel: "PROJETISTA", equipeId: "eq-est" });
    const responsavel = membro("u-resp", { papel: "PROJETISTA", equipeId: "eq-est" });
    const convidado = membro("u-convidado", { papel: "PROJETISTA", equipeId: "eq-hid" });

    const emAndamento = apontamento({ status: "EM_ANDAMENTO" });
    expect(allowedActionsDoApontamento(acesso(COORD), emAndamento, ARQ, "COMPARTILHADO")).toMatchObject({
      iniciar: NAO,
      resolver: SIM,
      encerrar: SIM,
      reabrir: NAO,
    });

    const resolvido = apontamento({ status: "RESOLVIDO" });
    expect(podeTratarApontamento(acesso(COORD), resolvido, ARQ)).toBe(false);
    expect(podeReabrirApontamento(acesso(autor), resolvido, ARQ)).toBe(true);
    expect(podeReabrirApontamento(acesso(responsavel), resolvido, ARQ)).toBe(true);
    expect(podeReabrirApontamento(acesso(PROJ_ARQ), resolvido, ARQ)).toBe(true);
    expect(podeReabrirApontamento(acesso(COORD), resolvido, ARQ)).toBe(true);
    expect(podeReabrirApontamento(acesso(convidado), resolvido, ARQ)).toBe(false);
    expect(podeEncerrarApontamento(acesso(autor), resolvido)).toBe(true);
    expect(podeEncerrarApontamento(acesso(responsavel), resolvido)).toBe(false);

    const encerrado = apontamento({ status: "ENCERRADO" });
    expect(podeEditarApontamento(acesso(COORD), encerrado, ARQ)).toBe(false);
    expect(podeGerirVisibilidade(acesso(COORD), encerrado, ARQ, "COMPARTILHADO")).toBe(false);
    expect(podeEncerrarApontamento(acesso(COORD), encerrado)).toBe(false);
    expect(podeComentarApontamento(acesso(COORD), encerrado)).toBe(false);
    expect(allowedActionsDoApontamento(acesso(COORD), encerrado, ARQ, "COMPARTILHADO")).toEqual({
      editar: NAO,
      vincularPrancha: NAO,
      editarPosicao: NAO,
      anexarImagem: NAO,
      removerImagem: NAO,
      gerirVisibilidade: NAO,
      iniciar: NAO,
      resolver: NAO,
      encerrar: NAO,
      reabrir: SIM,
      comentar: NAO,
    });
    expect(allowedActionsDoApontamento(acesso(convidado), encerrado, ARQ, "COMPARTILHADO").reabrir).toEqual(NAO);
  });

  it("estados de revisão não alteram acesso de OBRA/LEITOR", () => {
    const statuses: readonly StatusDoApontamento[] = ["ABERTO", "EM_ANDAMENTO", "RESOLVIDO", "ENCERRADO"];
    const estados: readonly (EstadoDaRevisao | null)[] = [null, "WIP", "COMPARTILHADO", "PUBLICADO", "ARQUIVADO"];
    for (const status of statuses) {
      for (const estado of estados) {
        const ap = apontamento({ status });
        for (const m of [OBRA, LEITOR]) {
          const acoes = allowedActionsDoApontamento(acesso(m), ap, ARQ, estado);
          expect(Object.values(acoes).every((a) => !a.permitida)).toBe(true);
        }
      }
    }
  });
});

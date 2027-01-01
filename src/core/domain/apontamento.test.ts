import { describe, expect, it } from "vitest";
import {
  alterarVisibilidadeDoApontamento,
  atualizarApontamentoDeProjeto,
  chaveDefinitivaDeImagem,
  chaveDoPendenteDeImagem,
  descreverStatusDoApontamento,
  encerrarApontamento,
  estaEmAberto,
  estaVencido,
  formatoDeImagemDaExtensao,
  formatoDeImagemDoMime,
  iniciarApontamento,
  lerPosicaoNaPrancha,
  LIMITE_DE_IMAGENS_POR_APONTAMENTO,
  normalizarVisibilidade,
  novaImagemDeApontamento,
  novoApontamentoDeProjeto,
  novoComentarioDeApontamento,
  novoEnvioDeImagem,
  PAVIMENTOS_PADRAO,
  pavimentosSugeridos,
  reabrirApontamento,
  resolverApontamento,
  vincularPranchaAoApontamento,
  type ApontamentoDeProjeto,
  type ArquivoDaRevisaoParaPosicao,
  type DadosNovoApontamento,
  type PosicaoNaPrancha,
  type StatusDoApontamento,
} from "./apontamento";
import type { Disciplina } from "./disciplina";
import type { EstadoDaRevisao } from "./documento";
import {
  apontamentoAtualizado,
  apontamentoComentado,
  apontamentoCriado,
  apontamentoImagemAnexada,
  apontamentoImagemRemovida,
  apontamentoPranchaVinculada,
  apontamentoReaberto,
  apontamentoSeguiuFase,
  apontamentoStatusAlterado,
  apontamentoVisibilidadeAlterada,
} from "./eventos";
import { fasesAnteriores, type Fase } from "./fase";
import { novoMembro, type Funcao, type Membro } from "./membro";
import { validarDestinosNoPedido } from "./submissao";

const AGORA = new Date("2027-01-15T15:00:00Z"); // 12:00 Brasília
const DEPOIS = new Date("2027-01-16T15:00:00Z");
const POR = { usuarioId: "u-ana", agora: AGORA };

const ARQ: Disciplina = { id: "d-arq", projetoId: "p1", codigo: "ARQ", nome: "Arquitetura", equipeId: "eq-arq" };
const EST: Disciplina = { id: "d-est", projetoId: "p1", codigo: "EST", nome: "Estrutura", equipeId: "eq-est" };
const EQUIPES_DO_PROJETO = new Set(["eq-arq", "eq-est", "eq-hid"]);

const membro = (
  usuarioId: string,
  funcao: Funcao,
  mudancas: Partial<Pick<Membro, "id" | "projetoId" | "encerradoEm">> = {},
): Membro => ({
  ...novoMembro({ projetoId: "p1", usuarioId, funcao }, AGORA),
  ...mudancas,
});

const COORD = membro("u-coord", { papel: "COORDENADOR", equipeId: null });
const PROJ_ARQ = membro("u-ana", { papel: "PROJETISTA", equipeId: "eq-arq" });
const PROJ_EST = membro("u-bruno", { papel: "PROJETISTA", equipeId: "eq-est" });
const PROJ_HID = membro("u-carla", { papel: "PROJETISTA", equipeId: "eq-hid" });
const OBRA = membro("u-obra", { papel: "OBRA", equipeId: null });
const LEITOR = membro("u-leitor", { papel: "LEITOR", equipeId: null });

const DOC_ARQ = { id: "doc-arq-1", projetoId: "p1", disciplinaId: "d-arq" };
const DOC_ARQ_2 = { id: "doc-arq-2", projetoId: "p1", disciplinaId: "d-arq" };
const DOC_EST = { id: "doc-est-1", projetoId: "p1", disciplinaId: "d-est" };

const revisao = (estado: EstadoDaRevisao, id = "rev-1", documentoId = DOC_ARQ.id) => ({ id, documentoId, estado });

const PDF_REV1: ArquivoDaRevisaoParaPosicao = { id: "arq-pdf-1", revisaoId: "rev-1", formato: "PDF" };
const DWG_REV1: ArquivoDaRevisaoParaPosicao = { id: "arq-dwg-1", revisaoId: "rev-1", formato: "DWG" };
const PDF_REV2: ArquivoDaRevisaoParaPosicao = { id: "arq-pdf-2", revisaoId: "rev-2", formato: "PDF" };

const POSICAO_VALIDA: PosicaoNaPrancha = { tipo: "PRANCHA", arquivoId: "arq-pdf-1", pagina: 1, x: 0.25, y: 0.75 };

const erro = (codigo: string, campo?: string) =>
  expect.objectContaining({ codigo, ...(campo ? { campo } : {}) });

const criar = (mudancas: Partial<DadosNovoApontamento> = {}): ApontamentoDeProjeto =>
  novoApontamentoDeProjeto(
    {
      projetoId: "p1",
      disciplina: ARQ,
      documento: DOC_ARQ,
      revisao: revisao("COMPARTILHADO"),
      arquivosDaRevisao: [PDF_REV1, DWG_REV1],
      titulo: "Shaft fora de cota",
      pavimento: "Térreo",
      prazo: "2027-01-20",
      responsavel: PROJ_ARQ,
      criador: PROJ_ARQ,
      equipesDoProjetoIds: EQUIPES_DO_PROJETO,
      ...mudancas,
    },
    POR,
  );

describe("criação por estado da revisão e visibilidade (F04, C01)", () => {
  it("revisão WIP exige visibilidade INTERNO e recusa qualquer outra com CONFLITO", () => {
    const interno = criar({ revisao: revisao("WIP") });
    expect(interno.visibilidade).toBe("INTERNO");
    expect(interno.equipesVisiveisIds).toEqual([]);

    const explicito = criar({ revisao: revisao("WIP"), visibilidade: "INTERNO" });
    expect(explicito.visibilidade).toBe("INTERNO");

    expect(() => criar({ revisao: revisao("WIP"), visibilidade: "TODAS_EQUIPES" })).toThrow(erro("CONFLITO", "visibilidade"));
    expect(() =>
      criar({ revisao: revisao("WIP"), visibilidade: "EQUIPES_SELECIONADAS", equipesVisiveisIds: ["eq-est"] }),
    ).toThrow(erro("CONFLITO", "visibilidade"));
    expect(() =>
      criar({ revisao: revisao("WIP"), visibilidade: "EQUIPES_SELECIONADAS", equipesVisiveisIds: [] }),
    ).toThrow(erro("CONFLITO", "visibilidade"));
  });

  it("COMPARTILHADO, PUBLICADO e avulso aceitam os 3 modos e assumem TODAS_EQUIPES por padrão", () => {
    for (const contexto of [
      { documento: DOC_ARQ, revisao: revisao("COMPARTILHADO") },
      { documento: DOC_ARQ, revisao: revisao("PUBLICADO") },
      { documento: null, revisao: null },
    ]) {
      expect(criar(contexto).visibilidade).toBe("TODAS_EQUIPES");
      expect(criar({ ...contexto, visibilidade: "INTERNO" }).visibilidade).toBe("INTERNO");
      const selecionadas = criar({
        ...contexto,
        visibilidade: "EQUIPES_SELECIONADAS",
        equipesVisiveisIds: ["eq-est", "eq-arq"],
      });
      expect(selecionadas.visibilidade).toBe("EQUIPES_SELECIONADAS");
      expect(selecionadas.equipesVisiveisIds).toEqual(["eq-est"]);
    }
  });

  it("revisão ARQUIVADO recusa criação com CONFLITO", () => {
    expect(() => criar({ revisao: revisao("ARQUIVADO") })).toThrow(erro("CONFLITO", "revisaoId"));
  });
});

describe("avulso vs com prancha (F04, C02)", () => {
  it("avulso exige disciplinaId e recusa posicao com INVALIDO", () => {
    const avulso = criar({ documento: null, revisao: null });
    expect(avulso.documentoId).toBeNull();
    expect(avulso.revisaoId).toBeNull();
    expect(avulso.disciplinaId).toBe("d-arq");
    expect(avulso.posicao).toBeNull();

    expect(() => criar({ disciplina: null, documento: null, revisao: null })).toThrow(erro("INVALIDO", "disciplinaId"));
    expect(() =>
      criar({ disciplina: { ...ARQ, projetoId: "p2" }, documento: null, revisao: null }),
    ).toThrow(erro("INVALIDO", "disciplinaId"));
    expect(() =>
      criar({ documento: null, revisao: null, posicao: POSICAO_VALIDA }),
    ).toThrow(erro("INVALIDO", "posicao"));
  });

  it("com prancha exige par documento + revisão e disciplinaId igual à do documento", () => {
    expect(() => criar({ documento: DOC_ARQ, revisao: null })).toThrow(erro("INVALIDO", "revisaoId"));
    expect(() => criar({ documento: null, revisao: revisao("COMPARTILHADO") })).toThrow(erro("INVALIDO", "revisaoId"));
    expect(() =>
      criar({ documento: DOC_ARQ, revisao: revisao("COMPARTILHADO", "rev-x", "doc-outro") }),
    ).toThrow(erro("INVALIDO", "revisaoId"));
    expect(() => criar({ disciplina: EST, documento: DOC_ARQ, revisao: revisao("COMPARTILHADO") })).toThrow(
      erro("INVALIDO", "disciplinaId"),
    );

    const comPrancha = criar({ documento: DOC_ARQ, revisao: revisao("COMPARTILHADO"), posicao: POSICAO_VALIDA });
    expect(comPrancha.documentoId).toBe(DOC_ARQ.id);
    expect(comPrancha.revisaoId).toBe("rev-1");
    expect(comPrancha.disciplinaId).toBe(DOC_ARQ.disciplinaId);
    expect(comPrancha.posicao).toEqual(POSICAO_VALIDA);
  });

  it("documento relacionado não pode ser o mesmo documento principal", () => {
    expect(() => criar({ documentoRelacionadoId: DOC_ARQ.id })).toThrow(erro("INVALIDO", "documentoRelacionadoId"));
    expect(criar({ documentoRelacionadoId: DOC_ARQ_2.id }).documentoRelacionadoId).toBe(DOC_ARQ_2.id);
  });
});

describe("campos obrigatórios, opcionais e limites (F04, C03)", () => {
  it("prioridade assume MEDIA por padrão e recusa valor inválido", () => {
    expect(criar().prioridade).toBe("MEDIA");
    expect(criar({ prioridade: "ALTA" }).prioridade).toBe("ALTA");
    expect(criar({ prioridade: "BAIXA" }).prioridade).toBe("BAIXA");
    expect(() => criar({ prioridade: "URGENTE" as never })).toThrow(erro("INVALIDO", "prioridade"));
  });

  it("recusa titulo, pavimento, responsavelId e prazo em branco ou inválidos", () => {
    for (const vazio of ["", "   ", "\u200b", "x".repeat(121), "abc\u0000def"]) {
      expect(() => criar({ titulo: vazio })).toThrow(erro("INVALIDO", "titulo"));
      expect(() => criar({ pavimento: vazio })).toThrow(erro("INVALIDO", "pavimento"));
    }
    expect(() => criar({ responsavel: null })).toThrow(erro("INVALIDO", "responsavelId"));

    for (const prazoInvalido of ["", "2027-02-30", "2027-13-01", "20/01/2027", "abc"]) {
      expect(() => criar({ prazo: prazoInvalido })).toThrow(erro("INVALIDO", "prazo"));
    }
  });

  it("valida descricao (até 1.000 chars) e local (até 120 chars)", () => {
    expect(criar({ descricao: "  ", local: "  " })).toMatchObject({ descricao: null, local: null });
    expect(criar({ descricao: "Linha 1\r\nLinha 2", local: "  Shaft  cozinha " })).toMatchObject({
      descricao: "Linha 1\nLinha 2",
      local: "Shaft cozinha",
    });
    expect(() => criar({ descricao: "a".repeat(1001) })).toThrow(erro("INVALIDO", "descricao"));
    expect(() => criar({ descricao: "a\u0000b" })).toThrow(erro("INVALIDO", "descricao"));
    expect(() => criar({ local: "a".repeat(121) })).toThrow(erro("INVALIDO", "local"));
    expect(() => criar({ local: "a\u0007b" })).toThrow(erro("INVALIDO", "local"));
  });
});

describe("PosicaoNaPrancha (F04, C04)", () => {
  it("aceita pagina inteiro >= 1 e x, y em [0, 1] em PDF da revisão de origem", () => {
    expect(lerPosicaoNaPrancha({ tipo: "PRANCHA", arquivoId: "arq-pdf-1", pagina: 1, x: 0, y: 1 }, "rev-1", [PDF_REV1])).toEqual({
      tipo: "PRANCHA",
      arquivoId: "arq-pdf-1",
      pagina: 1,
      x: 0,
      y: 1,
    });
    expect(lerPosicaoNaPrancha({ tipo: "PRANCHA", arquivoId: "arq-pdf-1", pagina: 3, x: 1, y: 0 }, "rev-1", [PDF_REV1])).toEqual({
      tipo: "PRANCHA",
      arquivoId: "arq-pdf-1",
      pagina: 3,
      x: 1,
      y: 0,
    });
  });

  it("recusa pagina <= 0 ou não inteira, coordenadas fora de [0, 1] ou não finitas", () => {
    for (const invalida of [
      { ...POSICAO_VALIDA, pagina: 0 },
      { ...POSICAO_VALIDA, pagina: -1 },
      { ...POSICAO_VALIDA, pagina: 1.5 },
      { ...POSICAO_VALIDA, x: -0.01 },
      { ...POSICAO_VALIDA, x: 1.01 },
      { ...POSICAO_VALIDA, x: Number.NaN },
      { ...POSICAO_VALIDA, y: -0.001 },
      { ...POSICAO_VALIDA, y: 1.1 },
      { ...POSICAO_VALIDA, y: Number.POSITIVE_INFINITY },
    ]) {
      expect(() => lerPosicaoNaPrancha(invalida, "rev-1", [PDF_REV1])).toThrow(erro("INVALIDO", "posicao"));
    }
  });

  it("recusa arquivo que não seja PDF ou que não pertença à revisão de origem", () => {
    expect(() => lerPosicaoNaPrancha({ ...POSICAO_VALIDA, arquivoId: "arq-dwg-1" }, "rev-1", [PDF_REV1, DWG_REV1])).toThrow(
      erro("INVALIDO", "posicao"),
    );
    expect(() => lerPosicaoNaPrancha({ ...POSICAO_VALIDA, arquivoId: "arq-pdf-2" }, "rev-1", [PDF_REV1, PDF_REV2])).toThrow(
      erro("CONFLITO", "posicao"),
    );
    expect(() => lerPosicaoNaPrancha(POSICAO_VALIDA, "rev-1", [])).toThrow(erro("CONFLITO", "posicao"));
  });
});

describe("estaEmAberto e estaVencido com dia de Brasília (F04, C05)", () => {
  it.each<[StatusDoApontamento, boolean]>([
    ["ABERTO", true],
    ["EM_ANDAMENTO", true],
    ["RESOLVIDO", true],
    ["ENCERRADO", false],
  ])("estaEmAberto(%s) = %s", (status, esperado) => {
    expect(estaEmAberto({ status })).toBe(esperado);
  });

  it("estaVencido usa dia de Brasília (UTC-3) e só é verdadeiro para ABERTO e EM_ANDAMENTO", () => {
    // 2027-01-21T02:59:59Z ainda é 2027-01-20 23:59:59 em Brasília → NÃO venceu prazo 2027-01-20
    const antesDaMeiaNoite = new Date("2027-01-21T02:59:59Z");
    // 2027-01-21T03:00:00Z já é 2027-01-21 00:00:00 em Brasília → VENCEU prazo 2027-01-20
    const aposMeiaNoite = new Date("2027-01-21T03:00:00Z");

    expect(estaVencido({ status: "ABERTO", prazo: "2027-01-20" }, antesDaMeiaNoite)).toBe(false);
    expect(estaVencido({ status: "ABERTO", prazo: "2027-01-20" }, aposMeiaNoite)).toBe(true);
    expect(estaVencido({ status: "EM_ANDAMENTO", prazo: "2027-01-20" }, aposMeiaNoite)).toBe(true);
    expect(estaVencido({ status: "RESOLVIDO", prazo: "2027-01-20" }, aposMeiaNoite)).toBe(false);
    expect(estaVencido({ status: "ENCERRADO", prazo: "2027-01-20" }, aposMeiaNoite)).toBe(false);
  });
});

describe("transições de status e reabertura (F04, C06)", () => {
  it("segue a matriz válida e limpa resolvidoNaRevisaoId ao reabrir", () => {
    const aberto = criar();
    const andando = iniciarApontamento(aberto, DEPOIS);
    expect(andando.status).toBe("EM_ANDAMENTO");

    const resolvido = resolverApontamento(andando, DEPOIS, { id: "rev-2", documentoId: DOC_ARQ.id });
    expect(resolvido.status).toBe("RESOLVIDO");
    expect(resolvido.resolvidoNaRevisaoId).toBe("rev-2");

    const reabertoDoResolvido = reabrirApontamento(resolvido, DEPOIS);
    expect(reabertoDoResolvido.status).toBe("EM_ANDAMENTO");
    expect(reabertoDoResolvido.resolvidoNaRevisaoId).toBeNull();

    // Também resolve direto de ABERTO e encerra de ABERTO / EM_ANDAMENTO / RESOLVIDO
    const resolvidoDireto = resolverApontamento(aberto, DEPOIS);
    expect(resolvidoDireto.status).toBe("RESOLVIDO");
    expect(encerrarApontamento(aberto, DEPOIS).status).toBe("ENCERRADO");
    expect(encerrarApontamento(andando, DEPOIS).status).toBe("ENCERRADO");
    const encerrado = encerrarApontamento(resolvido, DEPOIS);
    expect(encerrado.status).toBe("ENCERRADO");

    const reabertoDoEncerrado = reabrirApontamento(encerrado, DEPOIS);
    expect(reabertoDoEncerrado.status).toBe("EM_ANDAMENTO");
    expect(reabertoDoEncerrado.resolvidoNaRevisaoId).toBeNull();
  });

  it("recusa transições inválidas com CONFLITO", () => {
    const aberto = criar();
    const andando = iniciarApontamento(aberto, DEPOIS);
    const resolvido = resolverApontamento(andando, DEPOIS);
    const encerrado = encerrarApontamento(resolvido, DEPOIS);

    expect(() => iniciarApontamento(andando, DEPOIS)).toThrow(erro("CONFLITO"));
    expect(() => iniciarApontamento(resolvido, DEPOIS)).toThrow(erro("CONFLITO"));
    expect(() => iniciarApontamento(encerrado, DEPOIS)).toThrow(erro("CONFLITO"));

    expect(() => resolverApontamento(resolvido, DEPOIS)).toThrow(erro("CONFLITO"));
    expect(() => resolverApontamento(encerrado, DEPOIS)).toThrow(erro("CONFLITO"));
    expect(() => resolverApontamento(aberto, DEPOIS, { id: "rev-est", documentoId: DOC_EST.id })).toThrow(
      erro("CONFLITO"),
    );

    expect(() => encerrarApontamento(encerrado, DEPOIS)).toThrow(erro("CONFLITO"));

    expect(() => reabrirApontamento(aberto, DEPOIS)).toThrow(erro("CONFLITO"));
    expect(() => reabrirApontamento(andando, DEPOIS)).toThrow(erro("CONFLITO"));
  });

  it("bloqueia edição e comentário em apontamento encerrado", () => {
    const encerrado = encerrarApontamento(criar(), DEPOIS);
    expect(() => atualizarApontamentoDeProjeto(encerrado, ARQ, { titulo: "Outro" }, DEPOIS)).toThrow(erro("CONFLITO"));
    expect(() => novoComentarioDeApontamento(encerrado, "Comentário", POR)).toThrow(erro("CONFLITO"));
  });

  it("RFI exibe RESOLVIDO como Respondido (ADR-010)", () => {
    expect(descreverStatusDoApontamento("RESOLVIDO", "PROJETO").nome).toBe("Resolvido");
    expect(descreverStatusDoApontamento("RESOLVIDO", "RFI").nome).toBe("Respondido");
  });
});

describe("gestão de visibilidade por equipes (F04, C07)", () => {
  it("normaliza EQUIPES_SELECIONADAS sem outras equipes além da disciplina para INTERNO", () => {
    expect(normalizarVisibilidade("EQUIPES_SELECIONADAS", [], "eq-arq")).toEqual({
      visibilidade: "INTERNO",
      equipesVisiveisIds: [],
    });
    expect(normalizarVisibilidade("EQUIPES_SELECIONADAS", ["eq-arq"], "eq-arq")).toEqual({
      visibilidade: "INTERNO",
      equipesVisiveisIds: [],
    });
    expect(normalizarVisibilidade("EQUIPES_SELECIONADAS", ["eq-arq", "eq-est", "eq-est"], "eq-arq")).toEqual({
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: ["eq-est"],
    });
  });

  it("recusa alterar visibilidade para fora de INTERNO enquanto a revisão estiver em WIP", () => {
    const emWip = criar({ revisao: revisao("WIP") });
    expect(() =>
      alterarVisibilidadeDoApontamento(
        emWip,
        ARQ,
        {
          visibilidade: "TODAS_EQUIPES",
          estadoDaRevisaoDeOrigem: "WIP",
          responsavelAtual: PROJ_ARQ,
        },
        DEPOIS,
      ),
    ).toThrow(erro("CONFLITO", "visibilidade"));

    expect(() =>
      alterarVisibilidadeDoApontamento(
        emWip,
        ARQ,
        {
          visibilidade: "EQUIPES_SELECIONADAS",
          equipesVisiveisIds: ["eq-est"],
          estadoDaRevisaoDeOrigem: "WIP",
          responsavelAtual: PROJ_ARQ,
        },
        DEPOIS,
      ),
    ).toThrow(erro("CONFLITO", "visibilidade"));
  });

  it("recusa remover equipe do responsável atual sem informar novo responsável (CONFLITO), e permite quando reatribui", () => {
    const compartilhado = criar({
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: ["eq-est", "eq-hid"],
      responsavel: PROJ_EST,
    });

    // Remover eq-est mantendo PROJ_EST → CONFLITO
    expect(() =>
      alterarVisibilidadeDoApontamento(
        compartilhado,
        ARQ,
        {
          visibilidade: "EQUIPES_SELECIONADAS",
          equipesVisiveisIds: ["eq-hid"],
          equipesDoProjetoIds: EQUIPES_DO_PROJETO,
          estadoDaRevisaoDeOrigem: "COMPARTILHADO",
          responsavelAtual: PROJ_EST,
        },
        DEPOIS,
      ),
    ).toThrow(erro("CONFLITO", "responsavelId"));

    // Remover todas as equipes (volta para INTERNO) mantendo PROJ_EST → CONFLITO
    expect(() =>
      alterarVisibilidadeDoApontamento(
        compartilhado,
        ARQ,
        {
          visibilidade: "INTERNO",
          estadoDaRevisaoDeOrigem: "COMPARTILHADO",
          responsavelAtual: PROJ_EST,
        },
        DEPOIS,
      ),
    ).toThrow(erro("CONFLITO", "responsavelId"));

    // Remover eq-est reatribuindo para PROJ_HID (que está na nova visibilidade) → OK
    const atualizado = alterarVisibilidadeDoApontamento(
      compartilhado,
      ARQ,
      {
        visibilidade: "EQUIPES_SELECIONADAS",
        equipesVisiveisIds: ["eq-hid"],
        equipesDoProjetoIds: EQUIPES_DO_PROJETO,
        estadoDaRevisaoDeOrigem: "COMPARTILHADO",
        responsavelAtual: PROJ_EST,
        novoResponsavel: PROJ_HID,
      },
      DEPOIS,
    );
    expect(atualizado.visibilidade).toBe("EQUIPES_SELECIONADAS");
    expect(atualizado.equipesVisiveisIds).toEqual(["eq-hid"]);
    expect(atualizado.responsavelId).toBe(PROJ_HID.usuarioId);

    // Remover todas as equipes mantendo PROJ_ARQ (equipe da disciplina) → normaliza para INTERNO
    const interno = alterarVisibilidadeDoApontamento(
      atualizado,
      ARQ,
      {
        visibilidade: "EQUIPES_SELECIONADAS",
        equipesVisiveisIds: [],
        equipesDoProjetoIds: EQUIPES_DO_PROJETO,
        estadoDaRevisaoDeOrigem: "COMPARTILHADO",
        responsavelAtual: PROJ_HID,
        novoResponsavel: PROJ_ARQ,
      },
      DEPOIS,
    );
    expect(interno.visibilidade).toBe("INTERNO");
    expect(interno.equipesVisiveisIds).toEqual([]);
  });
});

describe("vínculo posterior de prancha em apontamento avulso (F04, C08)", () => {
  it("vincula prancha da mesma disciplina (com pino opcional) em avulso e impede trocar depois", () => {
    const avulso = criar({ documento: null, revisao: null, visibilidade: "TODAS_EQUIPES" });
    const vinculado = vincularPranchaAoApontamento(
      avulso,
      {
        documento: DOC_ARQ,
        revisao: revisao("COMPARTILHADO"),
        posicao: POSICAO_VALIDA,
        arquivosDaRevisao: [PDF_REV1],
      },
      DEPOIS,
    );
    expect(vinculado.documentoId).toBe(DOC_ARQ.id);
    expect(vinculado.revisaoId).toBe("rev-1");
    expect(vinculado.posicao).toEqual(POSICAO_VALIDA);

    // Tentar trocar a prancha principal já vinculada → CONFLITO
    expect(() =>
      vincularPranchaAoApontamento(
        vinculado,
        { documento: DOC_ARQ_2, revisao: revisao("COMPARTILHADO", "rev-2", DOC_ARQ_2.id) },
        DEPOIS,
      ),
    ).toThrow(erro("CONFLITO"));
  });

  it("exige mesma disciplinaId, revisão não ARQUIVADO e (se WIP) apontamento INTERNO", () => {
    const avulsoPublico = criar({ documento: null, revisao: null, visibilidade: "TODAS_EQUIPES" });
    const avulsoSelecionadas = criar({
      documento: null,
      revisao: null,
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: ["eq-est"],
    });
    const avulsoInterno = criar({ documento: null, revisao: null, visibilidade: "INTERNO" });

    // Disciplina diferente → CONFLITO
    expect(() =>
      vincularPranchaAoApontamento(
        avulsoInterno,
        { documento: DOC_EST, revisao: revisao("COMPARTILHADO", "rev-e", DOC_EST.id) },
        DEPOIS,
      ),
    ).toThrow(erro("CONFLITO", "documentoId"));

    // Revisão arquivada → CONFLITO
    expect(() =>
      vincularPranchaAoApontamento(
        avulsoInterno,
        { documento: DOC_ARQ, revisao: revisao("ARQUIVADO") },
        DEPOIS,
      ),
    ).toThrow(erro("CONFLITO", "revisaoId"));

    // Revisão WIP em apontamento visível a outras equipes → CONFLITO
    expect(() =>
      vincularPranchaAoApontamento(avulsoPublico, { documento: DOC_ARQ, revisao: revisao("WIP") }, DEPOIS),
    ).toThrow(erro("CONFLITO"));
    expect(() =>
      vincularPranchaAoApontamento(avulsoSelecionadas, { documento: DOC_ARQ, revisao: revisao("WIP") }, DEPOIS),
    ).toThrow(erro("CONFLITO"));

    // Revisão WIP em apontamento INTERNO → OK
    const vinculadoWip = vincularPranchaAoApontamento(
      avulsoInterno,
      { documento: DOC_ARQ, revisao: revisao("WIP") },
      DEPOIS,
    );
    expect(vinculadoWip.revisaoId).toBe("rev-1");
  });
});

describe("validação de responsável e criador de outra disciplina (F04, C09)", () => {
  it("aceita COORDENADOR ou PROJETISTA ativo que enxerga o apontamento; recusa OBRA, LEITOR, encerrado ou fora da visibilidade", () => {
    expect(criar({ responsavel: COORD }).responsavelId).toBe(COORD.usuarioId);
    expect(criar({ responsavel: PROJ_EST, visibilidade: "TODAS_EQUIPES" }).responsavelId).toBe(PROJ_EST.usuarioId);
    expect(
      criar({ responsavel: PROJ_EST, visibilidade: "EQUIPES_SELECIONADAS", equipesVisiveisIds: ["eq-est"] })
        .responsavelId,
    ).toBe(PROJ_EST.usuarioId);

    // OBRA, LEITOR, membro encerrado e membro de outro projeto → INVALIDO
    expect(() => criar({ responsavel: OBRA })).toThrow(erro("INVALIDO", "responsavelId"));
    expect(() => criar({ responsavel: LEITOR })).toThrow(erro("INVALIDO", "responsavelId"));
    expect(() => criar({ responsavel: { ...PROJ_ARQ, encerradoEm: AGORA } })).toThrow(
      erro("INVALIDO", "responsavelId"),
    );
    expect(() => criar({ responsavel: { ...PROJ_ARQ, projetoId: "p2" } })).toThrow(erro("INVALIDO", "responsavelId"));

    // Projetista de equipe que não vê o apontamento → INVALIDO
    expect(() => criar({ visibilidade: "INTERNO", responsavel: PROJ_EST })).toThrow(erro("INVALIDO", "responsavelId"));
    expect(() =>
      criar({ visibilidade: "EQUIPES_SELECIONADAS", equipesVisiveisIds: ["eq-hid"], responsavel: PROJ_EST }),
    ).toThrow(erro("INVALIDO", "responsavelId"));
  });

  it("projetista de outra disciplina não pode criar apontamento cuja visibilidade exclua a própria equipe", () => {
    // PROJ_EST criando na disciplina ARQ como INTERNO → INVALIDO
    expect(() => criar({ criador: PROJ_EST, visibilidade: "INTERNO", responsavel: PROJ_ARQ })).toThrow(
      erro("INVALIDO", "visibilidade"),
    );
    // PROJ_EST criando na disciplina ARQ selecionando apenas eq-hid → INVALIDO
    expect(() =>
      criar({
        criador: PROJ_EST,
        visibilidade: "EQUIPES_SELECIONADAS",
        equipesVisiveisIds: ["eq-hid"],
        responsavel: PROJ_ARQ,
      }),
    ).toThrow(erro("INVALIDO", "visibilidade"));

    // Incluindo eq-est ou TODAS_EQUIPES → OK
    expect(
      criar({
        criador: PROJ_EST,
        visibilidade: "EQUIPES_SELECIONADAS",
        equipesVisiveisIds: ["eq-est"],
        responsavel: PROJ_ARQ,
      }).equipesVisiveisIds,
    ).toEqual(["eq-est"]);
    expect(criar({ criador: PROJ_EST, visibilidade: "TODAS_EQUIPES", responsavel: PROJ_ARQ }).visibilidade).toBe(
      "TODAS_EQUIPES",
    );
  });
});

describe("fasesAnteriores (F04, C13)", () => {
  it.each<[Fase, readonly Fase[]]>([
    ["ESTUDO_PRELIMINAR", []],
    ["ANTEPROJETO", ["ESTUDO_PRELIMINAR"]],
    ["LEGAL", ["ANTEPROJETO", "ESTUDO_PRELIMINAR"]],
    ["PRE_EXECUTIVO", ["LEGAL", "ANTEPROJETO", "ESTUDO_PRELIMINAR"]],
    ["EXECUTIVO", ["PRE_EXECUTIVO", "LEGAL", "ANTEPROJETO", "ESTUDO_PRELIMINAR"]],
  ])("fasesAnteriores(%s) retorna na ordem da mais próxima à mais distante", (fase, esperadas) => {
    expect(fasesAnteriores(fase)).toEqual(esperadas);
  });
});

describe("imagens, pavimentos, destinos no pedido e construtores de eventos (F04)", () => {
  it("gera chaves de storage, valida formato, tamanho e limite de 10 imagens", () => {
    const aberto = criar();
    const envio = novoEnvioDeImagem(
      {
        apontamento: aberto,
        nomeOriginal: "corte.png",
        formato: formatoDeImagemDaExtensao("PNG"),
        tamanho: 1024,
        sha256: "a".repeat(64),
        md5: "b".repeat(32),
        imagensAtivas: 0,
        tamanhoMaximo: 10 * 1024 * 1024,
      },
      POR,
    );
    expect(chaveDoPendenteDeImagem(envio)).toBe(`pendentes/imagens/${envio.id}`);
    expect(chaveDefinitivaDeImagem(envio)).toBe(`projetos/p1/imagens/${envio.id}`);
    expect(novaImagemDeApontamento(envio, DEPOIS).chaveStorage).toBe(`projetos/p1/imagens/${envio.id}`);

    expect(formatoDeImagemDoMime("image/jpeg")).toBe("JPEG");
    expect(formatoDeImagemDoMime("image/webp")).toBe("WEBP");
    expect(formatoDeImagemDoMime("application/pdf")).toBeNull();

    expect(() =>
      novoEnvioDeImagem(
        {
          apontamento: aberto,
          nomeOriginal: "foto.png",
          formato: "PNG",
          tamanho: 1024,
          sha256: "a".repeat(64),
          md5: "b".repeat(32),
          imagensAtivas: LIMITE_DE_IMAGENS_POR_APONTAMENTO,
          tamanhoMaximo: 10 * 1024 * 1024,
        },
        POR,
      ),
    ).toThrow(erro("CONFLITO"));

    expect(() =>
      novoEnvioDeImagem(
        {
          apontamento: encerrarApontamento(aberto, DEPOIS),
          nomeOriginal: "foto.png",
          formato: "PNG",
          tamanho: 1024,
          sha256: "a".repeat(64),
          md5: "b".repeat(32),
          imagensAtivas: 0,
          tamanhoMaximo: 10 * 1024 * 1024,
        },
        POR,
      ),
    ).toThrow(erro("CONFLITO"));
  });

  it("pavimentosSugeridos mantém padrão primeiro e acrescenta usados sem duplicar", () => {
    const sugeridos = pavimentosSugeridos(["térreo", "Mezanino", "Ático", "mezanino", "  "]);
    expect(sugeridos.slice(0, PAVIMENTOS_PADRAO.length)).toEqual([...PAVIMENTOS_PADRAO]);
    expect(sugeridos.slice(PAVIMENTOS_PADRAO.length)).toEqual(["Ático", "Mezanino"]);
  });

  it("validarDestinosNoPedido valida RESOLVER e LIBERAR_VISIBILIDADE com equipes e responsável", () => {
    const contexto = {
      projetoId: "p1",
      equipeDaDisciplinaId: "eq-arq",
      apontamentosEmAberto: [
        { id: "ap-1", status: "ABERTO" as const, visibilidade: "INTERNO" as const },
        { id: "ap-2", status: "EM_ANDAMENTO" as const, visibilidade: "INTERNO" as const },
        { id: "ap-3", status: "RESOLVIDO" as const, visibilidade: "TODAS_EQUIPES" as const },
      ],
      equipesDoProjetoIds: EQUIPES_DO_PROJETO,
      membrosAtivosPorUsuarioId: new Map([
        [COORD.usuarioId, COORD],
        [PROJ_ARQ.usuarioId, PROJ_ARQ],
        [PROJ_EST.usuarioId, PROJ_EST],
        [PROJ_HID.usuarioId, PROJ_HID],
      ]),
    };

    const validados = validarDestinosNoPedido(
      [
        { apontamentoId: "ap-1", destino: "RESOLVER" },
        {
          apontamentoId: "ap-2",
          destino: "LIBERAR_VISIBILIDADE",
          novaVisibilidade: "EQUIPES_SELECIONADAS",
          novasEquipesIds: ["eq-arq", "eq-est"],
          novoResponsavelId: PROJ_EST.usuarioId,
        },
      ],
      contexto,
    );
    expect(validados).toEqual([
      { apontamentoId: "ap-1", destino: "RESOLVER" },
      {
        apontamentoId: "ap-2",
        destino: "LIBERAR_VISIBILIDADE",
        novaVisibilidade: "EQUIPES_SELECIONADAS",
        novasEquipesIds: ["eq-est"],
        novoResponsavelId: PROJ_EST.usuarioId,
      },
    ]);

    // Duplicado → INVALIDO
    expect(() =>
      validarDestinosNoPedido(
        [
          { apontamentoId: "ap-1", destino: "RESOLVER" },
          { apontamentoId: "ap-1", destino: "RESOLVER" },
        ],
        contexto,
      ),
    ).toThrow(erro("INVALIDO", "destinos"));

    // Já resolvido marcado para RESOLVER → CONFLITO
    expect(() => validarDestinosNoPedido([{ apontamentoId: "ap-3", destino: "RESOLVER" }], contexto)).toThrow(
      erro("CONFLITO", "destinos"),
    );

    // Já visível marcado para LIBERAR_VISIBILIDADE → CONFLITO
    expect(() =>
      validarDestinosNoPedido(
        [
          {
            apontamentoId: "ap-3",
            destino: "LIBERAR_VISIBILIDADE",
            novaVisibilidade: "TODAS_EQUIPES",
            novasEquipesIds: [],
            novoResponsavelId: null,
          },
        ],
        contexto,
      ),
    ).toThrow(erro("CONFLITO", "destinos"));

    // EQUIPES_SELECIONADAS sem outra equipe → INVALIDO
    expect(() =>
      validarDestinosNoPedido(
        [
          {
            apontamentoId: "ap-2",
            destino: "LIBERAR_VISIBILIDADE",
            novaVisibilidade: "EQUIPES_SELECIONADAS",
            novasEquipesIds: ["eq-arq"],
            novoResponsavelId: null,
          },
        ],
        contexto,
      ),
    ).toThrow(erro("INVALIDO", "destinos"));

    // Responsável fora das equipes liberadas → INVALIDO
    expect(() =>
      validarDestinosNoPedido(
        [
          {
            apontamentoId: "ap-2",
            destino: "LIBERAR_VISIBILIDADE",
            novaVisibilidade: "EQUIPES_SELECIONADAS",
            novasEquipesIds: ["eq-est"],
            novoResponsavelId: PROJ_HID.usuarioId,
          },
        ],
        contexto,
      ),
    ).toThrow(erro("INVALIDO", "responsavelId"));
  });

  it("construtores de EventoDeApontamento produzem os 10 tipos esperados", () => {
    const base = criar({ documento: null, revisao: null, visibilidade: "INTERNO" });
    const editado = atualizarApontamentoDeProjeto(base, ARQ, { titulo: "Shaft corrigido" }, DEPOIS);
    const vinculado = vincularPranchaAoApontamento(
      editado,
      { documento: DOC_ARQ, revisao: revisao("COMPARTILHADO"), posicao: POSICAO_VALIDA, arquivosDaRevisao: [PDF_REV1] },
      DEPOIS,
    ) as ApontamentoDeProjeto & { documentoId: string; revisaoId: string };
    const vis = alterarVisibilidadeDoApontamento(
      vinculado,
      ARQ,
      { visibilidade: "TODAS_EQUIPES", estadoDaRevisaoDeOrigem: "COMPARTILHADO", responsavelAtual: PROJ_ARQ },
      DEPOIS,
    );
    const resolvido = resolverApontamento(vis, DEPOIS);
    const reaberto = reabrirApontamento(resolvido, DEPOIS);
    const comentario = novoComentarioDeApontamento(reaberto, "Conferido.", POR);
    const envio = novoEnvioDeImagem(
      {
        apontamento: reaberto,
        nomeOriginal: "print.png",
        formato: "PNG",
        tamanho: 512,
        sha256: "a".repeat(64),
        md5: "b".repeat(32),
        imagensAtivas: 0,
        tamanhoMaximo: 1024 * 1024,
      },
      POR,
    );
    const imagem = novaImagemDeApontamento(envio, DEPOIS);

    const eventos = [
      apontamentoCriado(base, POR),
      apontamentoAtualizado(base, editado, POR),
      apontamentoPranchaVinculada(vinculado, POR),
      apontamentoVisibilidadeAlterada(vinculado, vis, POR),
      apontamentoStatusAlterado(vis, resolvido, POR),
      apontamentoReaberto(resolvido, reaberto, POR),
      apontamentoComentado(reaberto, comentario, POR),
      apontamentoImagemAnexada(reaberto, imagem, POR),
      apontamentoImagemRemovida(reaberto, imagem, POR),
      apontamentoSeguiuFase(vinculado, { id: "doc-exec", fase: "EXECUTIVO" }, POR),
    ];

    expect(eventos.map((e) => e.tipo)).toEqual([
      "APONTAMENTO_CRIADO",
      "APONTAMENTO_ATUALIZADO",
      "APONTAMENTO_PRANCHA_VINCULADA",
      "APONTAMENTO_VISIBILIDADE_ALTERADA",
      "APONTAMENTO_STATUS_ALTERADO",
      "APONTAMENTO_REABERTO",
      "APONTAMENTO_COMENTADO",
      "APONTAMENTO_IMAGEM_ANEXADA",
      "APONTAMENTO_IMAGEM_REMOVIDA",
      "APONTAMENTO_SEGUIU_FASE",
    ]);
  });
});

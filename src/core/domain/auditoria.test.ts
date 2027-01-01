import { describe, expect, it } from "vitest";
import {
  DESCRICOES_DE_EVENTO,
  GRUPOS_DA_AUDITORIA,
  OPCOES_DE_GRUPO,
  OPCOES_DE_PERIODO,
  PERIODO_PADRAO_DA_AUDITORIA,
  TIPOS_DE_EVENTO_DO_PROJETO,
  descreverEventoDeAuditoria,
  desdeDoPeriodo,
  idsParaAuditoria,
  lerGrupoDaUrl,
  lerPeriodoDaUrl,
  tiposDoGrupo,
  type EventoDoProjeto,
  type NomesParaAuditoria,
  type TipoDeEventoDoProjeto,
} from "./auditoria";
import { PADRAO_INICIAL } from "./padrao-nomenclatura";

const AGORA = new Date("2026-12-31T15:00:00Z");
const ATOR = { tipo: "USUARIO" as const, usuarioId: "u-coord" };

const NOMES: NomesParaAuditoria = {
  usuarios: new Map([["u-ana", "Ana Paula"]]),
  membros: new Map([["m-bia", "Bia Obra"]]),
  equipes: new Map([["eq-arq", "Arquitetura"], ["eq-est", "Estrutura"]]),
  disciplinas: new Map([["d-arq", { codigo: "ARQ", nome: "Arquitetura" }]]),
  pastas: new Map([["pa-plantas", "Plantas"], ["pa-cortes", "Cortes"]]),
  documentos: new Map([["doc-1", "RIA-ARQ-EX-PL-F001"], ["doc-2", "RIA-ARQ-PR-PL-F001"]]),
  apontamentos: new Map([["ap-1", "Shaft desalinhado"]]),
};

const base = <T extends TipoDeEventoDoProjeto, A extends string>(tipo: T, alvoTipo: A, alvoId = "alvo-1") => ({
  tipo,
  projetoId: "p-1",
  ator: ATOR,
  alvo: { tipo: alvoTipo, id: alvoId },
  ocorridoEm: AGORA,
});

const DADOS_CONVITE = {
  email: "ana@exemplo.com",
  papel: "PROJETISTA" as const,
  equipeId: "eq-arq",
  situacao: "PENDENTE" as const,
  validoAte: AGORA,
};
const DADOS_PASTA = { disciplinaId: "d-arq", fase: "EXECUTIVO" as const, maeId: null, nome: "Plantas" };
const DADOS_ARQUIVO = {
  revisaoId: "rev-1",
  codigo: "RIA-ARQ-EX-PL-F001",
  numero: 2,
  arquivoId: "arq-1",
  versaoInterna: 3,
  formato: "PDF" as const,
};
const DADOS_PEDIDO = {
  revisaoId: "rev-1",
  codigo: "RIA-ARQ-EX-PL-F001",
  numero: 2,
  submissaoId: "sub-1",
  versao: 2,
};
const DADOS_LIBERACAO = {
  disciplinaId: "d-arq",
  fase: "EXECUTIVO" as const,
  pastaId: "pa-plantas",
  para: { tipo: "EQUIPE" as const, id: "eq-est" },
  estados: ["WIP" as const],
  validoAte: null,
};

/** Um exemplo de cada tipo de evento de projeto, garantindo cobertura exaustiva. */
const EXEMPLOS: { readonly [T in TipoDeEventoDoProjeto]: Extract<EventoDoProjeto, { tipo: T }> } = {
  PROJETO_CRIADO: {
    ...base("PROJETO_CRIADO", "PROJETO", "p-1"),
    antes: null,
    depois: { codigo: "RIA", nome: "Residencial Ipê Amarelo", coordenador: { forma: "MEMBRO", membroId: "m-1", usuarioId: "u-coord" } },
  },
  PROJETO_RENOMEADO: {
    ...base("PROJETO_RENOMEADO", "PROJETO", "p-1"),
    antes: { nome: "Ipê" },
    depois: { nome: "Residencial Ipê Amarelo" },
  },
  DISCIPLINA_CRIADA: {
    ...base("DISCIPLINA_CRIADA", "DISCIPLINA", "d-arq"),
    antes: null,
    depois: { codigo: "ARQ", nome: "Arquitetura", equipeId: "eq-arq" },
  },
  DISCIPLINA_ALTERADA: {
    ...base("DISCIPLINA_ALTERADA", "DISCIPLINA", "d-arq"),
    antes: { codigo: "ARQ", nome: "Arquitetura", equipeId: null },
    depois: { codigo: "ARQ", nome: "Arquitetura", equipeId: "eq-arq" },
  },
  DISCIPLINA_EXCLUIDA: {
    ...base("DISCIPLINA_EXCLUIDA", "DISCIPLINA", "d-arq"),
    antes: { codigo: "PAI", nome: "Paisagismo", equipeId: null },
    depois: null,
  },
  PADRAO_DEFINIDO: {
    ...base("PADRAO_DEFINIDO", "PADRAO_NOMENCLATURA", "p-1"),
    antes: { versao: 1, definicao: PADRAO_INICIAL },
    depois: { versao: 2, definicao: PADRAO_INICIAL },
  },
  ESTRUTURA_DEFINIDA: {
    ...base("ESTRUTURA_DEFINIDA", "ESTRUTURA_PASTAS", "p-1"),
    antes: { versao: 1, ordem: "DISCIPLINA_FASE", fasesDaObra: ["EXECUTIVO"], fasesPorDisciplina: { ARQ: ["EXECUTIVO"] } },
    depois: { versao: 2, ordem: "FASE_DISCIPLINA", fasesDaObra: ["EXECUTIVO"], fasesPorDisciplina: { ARQ: ["EXECUTIVO"] } },
  },
  FORMATOS_DEFINIDOS: {
    ...base("FORMATOS_DEFINIDOS", "PROJETO", "p-1"),
    antes: { formatosAceitos: ["PDF"] },
    depois: { formatosAceitos: ["PDF", "DWG"] },
  },
  EQUIPE_CRIADA: {
    ...base("EQUIPE_CRIADA", "EQUIPE", "eq-arq"),
    antes: null,
    depois: { nome: "Arquitetura", disciplinas: ["ARQ"] },
  },
  EQUIPE_ALTERADA: {
    ...base("EQUIPE_ALTERADA", "EQUIPE", "eq-arq"),
    antes: { nome: "Arq", disciplinas: ["ARQ"] },
    depois: { nome: "Arquitetura", disciplinas: ["ARQ"] },
  },
  EQUIPE_EXCLUIDA: {
    ...base("EQUIPE_EXCLUIDA", "EQUIPE", "eq-arq"),
    antes: { nome: "Arquitetura", disciplinas: [] },
    depois: null,
  },
  CONVITE_CRIADO: { ...base("CONVITE_CRIADO", "CONVITE"), antes: null, depois: DADOS_CONVITE },
  CONVITE_RENOVADO: { ...base("CONVITE_RENOVADO", "CONVITE"), antes: DADOS_CONVITE, depois: DADOS_CONVITE },
  CONVITE_CANCELADO: { ...base("CONVITE_CANCELADO", "CONVITE"), antes: DADOS_CONVITE, depois: { ...DADOS_CONVITE, situacao: "CANCELADO" } },
  CONVITE_ACEITO: { ...base("CONVITE_ACEITO", "CONVITE"), antes: DADOS_CONVITE, depois: { ...DADOS_CONVITE, situacao: "ACEITO", membroId: "m-1" } },
  MEMBRO_ALTERADO: {
    ...base("MEMBRO_ALTERADO", "MEMBRO", "m-1"),
    antes: { usuarioId: "u-ana", papel: "LEITOR", equipeId: null },
    depois: { usuarioId: "u-ana", papel: "PROJETISTA", equipeId: "eq-arq" },
  },
  MEMBRO_REMOVIDO: {
    ...base("MEMBRO_REMOVIDO", "MEMBRO", "m-1"),
    antes: { usuarioId: "u-ana", papel: "PROJETISTA", equipeId: "eq-arq" },
    depois: null,
  },
  PASTA_CRIADA: { ...base("PASTA_CRIADA", "PASTA", "pa-plantas"), antes: null, depois: DADOS_PASTA },
  PASTA_RENOMEADA: {
    ...base("PASTA_RENOMEADA", "PASTA", "pa-plantas"),
    antes: DADOS_PASTA,
    depois: { ...DADOS_PASTA, nome: "Plantas baixas" },
  },
  PASTA_MOVIDA: { ...base("PASTA_MOVIDA", "PASTA", "pa-plantas"), antes: DADOS_PASTA, depois: { ...DADOS_PASTA, maeId: "pa-cortes" } },
  PASTA_EXCLUIDA: { ...base("PASTA_EXCLUIDA", "PASTA", "pa-plantas"), antes: DADOS_PASTA, depois: null },
  ACESSO_LIBERADO: { ...base("ACESSO_LIBERADO", "LIBERACAO_PASTA"), antes: null, depois: DADOS_LIBERACAO },
  ACESSO_REMOVIDO: {
    ...base("ACESSO_REMOVIDO", "LIBERACAO_PASTA"),
    antes: { ...DADOS_LIBERACAO, para: { tipo: "MEMBRO", id: "m-bia" } },
    depois: null,
  },
  ARQUIVO_ENVIADO: {
    ...base("ARQUIVO_ENVIADO", "DOCUMENTO", "doc-1"),
    antes: null,
    depois: {
      ...DADOS_ARQUIVO,
      tamanho: 1024,
      sha256: "a".repeat(64),
      nomeOriginal: "RIA-ARQ-EX-PL-F001-R02.pdf",
      titulo: "Planta baixa",
      versaoDoPadrao: 1,
      oQueMudou: "Ajuste nas cotas",
    },
  },
  DOCUMENTO_MOVIDO: {
    ...base("DOCUMENTO_MOVIDO", "DOCUMENTO", "doc-1"),
    antes: { pastaId: "pa-plantas" },
    depois: { pastaId: "pa-cortes" },
  },
  REVISAO_ARQUIVADA: {
    ...base("REVISAO_ARQUIVADA", "DOCUMENTO", "doc-1"),
    antes: null,
    depois: {
      revisaoId: "rev-0",
      codigo: "RIA-ARQ-EX-PL-F001",
      numero: 0,
      substituidaPor: { revisaoId: "rev-1", codigo: "RIA-ARQ-EX-PL-F001", numero: 1 },
      saiuDe: "COMPARTILHADO",
    },
  },
  REVISAO_RETOMADA: {
    ...base("REVISAO_RETOMADA", "DOCUMENTO", "doc-1"),
    antes: null,
    depois: {
      revisaoId: "rev-0",
      codigo: "RIA-ARQ-EX-PL-F001",
      numero: 0,
      arquivada: { revisaoId: "rev-1", codigo: "RIA-ARQ-EX-PL-F001", numero: 1 },
      motivo: "Faltou a escada",
    },
  },
  ARQUIVO_BAIXADO: { ...base("ARQUIVO_BAIXADO", "DOCUMENTO", "doc-1"), antes: null, depois: DADOS_ARQUIVO },
  PRANCHA_ABERTA: { ...base("PRANCHA_ABERTA", "DOCUMENTO", "doc-1"), antes: null, depois: DADOS_ARQUIVO },
  APROVACAO_PEDIDA: {
    ...base("APROVACAO_PEDIDA", "DOCUMENTO", "doc-1"),
    antes: null,
    depois: { ...DADOS_PEDIDO, oQueMudou: "Revisão do eixo B" },
  },
  PEDIDO_CANCELADO: { ...base("PEDIDO_CANCELADO", "DOCUMENTO", "doc-1"), antes: null, depois: DADOS_PEDIDO },
  PEDIDO_DEVOLVIDO: {
    ...base("PEDIDO_DEVOLVIDO", "DOCUMENTO", "doc-1"),
    antes: null,
    depois: { ...DADOS_PEDIDO, motivo: "Falta a cota da escada", conteudoProprio: true },
  },
  REVISAO_COMPARTILHADA: {
    ...base("REVISAO_COMPARTILHADA", "DOCUMENTO", "doc-1"),
    antes: null,
    depois: { ...DADOS_PEDIDO, conteudoProprio: false },
  },
  REVISAO_PUBLICADA: {
    ...base("REVISAO_PUBLICADA", "DOCUMENTO", "doc-1"),
    antes: null,
    depois: {
      revisaoId: "rev-1",
      codigo: "RIA-ARQ-EX-PL-F001",
      numero: 2,
      ressalvas: "Conferir shaft na obra",
      conteudoProprio: false,
    },
  },
  APONTAMENTO_CRIADO: {
    ...base("APONTAMENTO_CRIADO", "APONTAMENTO", "ap-1"),
    antes: null,
    depois: {
      disciplinaId: "d-arq",
      documentoId: "doc-1",
      revisaoId: "rev-1",
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: ["eq-est"],
      titulo: "Shaft desalinhado",
      pavimento: "Térreo",
      prioridade: "ALTA",
      responsavelId: "u-ana",
      prazo: "2027-01-20",
      documentoRelacionadoId: null,
    },
  },
  APONTAMENTO_ATUALIZADO: {
    ...base("APONTAMENTO_ATUALIZADO", "APONTAMENTO", "ap-1"),
    antes: {
      titulo: "Shaft desalinhado",
      descricao: null,
      pavimento: "Térreo",
      local: null,
      prioridade: "MEDIA",
      responsavelId: "u-ana",
      prazo: "2027-01-20",
      documentoRelacionadoId: null,
      temPosicao: false,
    },
    depois: {
      titulo: "Shaft desalinhado",
      descricao: "Conferir cota no eixo B",
      pavimento: "Térreo",
      local: "Cozinha",
      prioridade: "ALTA",
      responsavelId: "u-ana",
      prazo: "2027-01-22",
      documentoRelacionadoId: null,
      temPosicao: true,
    },
  },
  APONTAMENTO_PRANCHA_VINCULADA: {
    ...base("APONTAMENTO_PRANCHA_VINCULADA", "APONTAMENTO", "ap-1"),
    antes: null,
    depois: {
      titulo: "Shaft desalinhado",
      documentoId: "doc-1",
      revisaoId: "rev-1",
      temPosicao: true,
    },
  },
  APONTAMENTO_VISIBILIDADE_ALTERADA: {
    ...base("APONTAMENTO_VISIBILIDADE_ALTERADA", "APONTAMENTO", "ap-1"),
    antes: {
      titulo: "Shaft desalinhado",
      visibilidade: "INTERNO",
      equipesVisiveisIds: [],
      responsavelId: "u-coord",
    },
    depois: {
      titulo: "Shaft desalinhado",
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: ["eq-est"],
      responsavelId: "u-ana",
    },
  },
  APONTAMENTO_STATUS_ALTERADO: {
    ...base("APONTAMENTO_STATUS_ALTERADO", "APONTAMENTO", "ap-1"),
    antes: { titulo: "Shaft desalinhado", status: "ABERTO", resolvidoNaRevisaoId: null },
    depois: { titulo: "Shaft desalinhado", status: "RESOLVIDO", resolvidoNaRevisaoId: "rev-1" },
  },
  APONTAMENTO_REABERTO: {
    ...base("APONTAMENTO_REABERTO", "APONTAMENTO", "ap-1"),
    antes: { titulo: "Shaft desalinhado", status: "ENCERRADO", resolvidoNaRevisaoId: null },
    depois: { titulo: "Shaft desalinhado", status: "EM_ANDAMENTO", resolvidoNaRevisaoId: null },
  },
  APONTAMENTO_COMENTADO: {
    ...base("APONTAMENTO_COMENTADO", "APONTAMENTO", "ap-1"),
    antes: null,
    depois: { titulo: "Shaft desalinhado", comentarioId: "com-1", texto: "Verificado no corte AA." },
  },
  APONTAMENTO_IMAGEM_ANEXADA: {
    ...base("APONTAMENTO_IMAGEM_ANEXADA", "APONTAMENTO", "ap-1"),
    antes: null,
    depois: { titulo: "Shaft desalinhado", imagemId: "img-1", formato: "PNG", tamanho: 2048, nomeOriginal: "corte.png" },
  },
  APONTAMENTO_IMAGEM_REMOVIDA: {
    ...base("APONTAMENTO_IMAGEM_REMOVIDA", "APONTAMENTO", "ap-1"),
    antes: { titulo: "Shaft desalinhado", imagemId: "img-1", formato: "PNG", tamanho: 2048, nomeOriginal: "corte.png" },
    depois: null,
  },
  APONTAMENTO_SEGUIU_FASE: {
    ...base("APONTAMENTO_SEGUIU_FASE", "APONTAMENTO", "ap-1"),
    antes: null,
    depois: {
      titulo: "Shaft desalinhado",
      documentoOrigemId: "doc-2",
      revisaoOrigemId: "rev-0",
      documentoDestinoId: "doc-1",
      faseDestino: "EXECUTIVO",
    },
  },
};

describe("grupos e descrições exaustivas da auditoria", () => {
  it("os sete grupos particionam exatamente todos os tipos de evento do projeto (inclui APONTAMENTOS - F04 C14)", () => {
    expect(GRUPOS_DA_AUDITORIA).toHaveLength(7);
    expect(OPCOES_DE_GRUPO.map(({ nome }) => nome)).toEqual([
      "Documentos",
      "Aprovações",
      "Apontamentos",
      "Downloads e aberturas",
      "Pastas e acessos",
      "Pessoas",
      "Configuração",
    ]);

    expect(tiposDoGrupo("APONTAMENTOS").toSorted()).toEqual([
      "APONTAMENTO_ATUALIZADO",
      "APONTAMENTO_COMENTADO",
      "APONTAMENTO_CRIADO",
      "APONTAMENTO_IMAGEM_ANEXADA",
      "APONTAMENTO_IMAGEM_REMOVIDA",
      "APONTAMENTO_PRANCHA_VINCULADA",
      "APONTAMENTO_REABERTO",
      "APONTAMENTO_SEGUIU_FASE",
      "APONTAMENTO_STATUS_ALTERADO",
      "APONTAMENTO_VISIBILIDADE_ALTERADA",
    ]);

    const reunidos = GRUPOS_DA_AUDITORIA.flatMap((grupo) => tiposDoGrupo(grupo));
    expect(new Set(reunidos).size).toBe(reunidos.length);
    expect([...reunidos].sort()).toEqual([...TIPOS_DE_EVENTO_DO_PROJETO].sort());
    expect(Object.keys(DESCRICOES_DE_EVENTO).sort()).toEqual(Object.keys(EXEMPLOS).sort());
  });

  it("todo tipo de evento produz ação e alvo legíveis sem expor IDs crus", () => {
    for (const evento of Object.values(EXEMPLOS)) {
      const descrito = descreverEventoDeAuditoria(evento, NOMES);
      expect(descrito.acao.trim().length, evento.tipo).toBeGreaterThan(0);
      expect(descrito.alvo.trim().length, evento.tipo).toBeGreaterThan(0);
      expect(descrito.alvo, evento.tipo).not.toMatch(
        /\b(u-ana|m-bia|eq-arq|eq-est|d-arq|pa-plantas|pa-cortes|doc-1|doc-2|ap-1)\b/,
      );
    }
  });

  it("expõe motivo da devolução, ressalvas da publicação e conteúdo próprio de forma estruturada", () => {
    const devolucao = descreverEventoDeAuditoria(EXEMPLOS.PEDIDO_DEVOLVIDO, NOMES);
    expect(devolucao).toEqual({
      grupo: "APROVACOES",
      acao: "Devolveu",
      alvo: "RIA-ARQ-EX-PL-F001-R02 (v2)",
      alvoEmCodigo: true,
      detalhe: { rotulo: "Motivo", texto: "Falta a cota da escada" },
      conteudoProprio: true,
    });

    const publicacaoComRessalvas = descreverEventoDeAuditoria(EXEMPLOS.REVISAO_PUBLICADA, NOMES);
    expect(publicacaoComRessalvas).toEqual({
      grupo: "APROVACOES",
      acao: "Publicou com ressalvas",
      alvo: "RIA-ARQ-EX-PL-F001-R02",
      alvoEmCodigo: true,
      detalhe: { rotulo: "Ressalvas", texto: "Conferir shaft na obra" },
    });

    const publicacaoSemRessalvas = descreverEventoDeAuditoria(
      { ...EXEMPLOS.REVISAO_PUBLICADA, depois: { ...EXEMPLOS.REVISAO_PUBLICADA.depois, ressalvas: null } },
      NOMES,
    );
    expect(publicacaoSemRessalvas.acao).toBe("Publicou");
    expect(publicacaoSemRessalvas.detalhe).toBeUndefined();
  });

  it("resolve alvos a partir dos IDs coletados por idsParaAuditoria", () => {
    const ids = idsParaAuditoria(Object.values(EXEMPLOS));
    expect(ids.usuarios).toEqual(["u-ana"]);
    expect(ids.membros).toEqual(["m-bia"]);
    expect(ids.equipes.toSorted()).toEqual(["eq-arq", "eq-est"]);
    expect(ids.disciplinas).toEqual(["d-arq"]);
    expect(ids.pastas.toSorted()).toEqual(["pa-cortes", "pa-plantas"]);
    expect(ids.documentos).toEqual(["doc-1"]);
    expect(ids.apontamentos).toEqual(["ap-1"]);

    expect(descreverEventoDeAuditoria(EXEMPLOS.APONTAMENTO_VISIBILIDADE_ALTERADA, NOMES)).toEqual({
      grupo: "APONTAMENTOS",
      acao: "Alterou visibilidade do apontamento",
      alvo: "Shaft desalinhado · Interno → Equipes escolhidas (Estrutura)",
      detalhe: { rotulo: "Responsável", texto: "Ana Paula" },
    });
    expect(descreverEventoDeAuditoria(EXEMPLOS.APONTAMENTO_COMENTADO, NOMES)).toEqual({
      grupo: "APONTAMENTOS",
      acao: "Comentou no apontamento",
      alvo: "Shaft desalinhado",
      detalhe: { rotulo: "Comentário", texto: "Verificado no corte AA." },
    });

    expect(descreverEventoDeAuditoria(EXEMPLOS.ACESSO_LIBERADO, NOMES).alvo).toBe(
      "Arquitetura / Executivo / Plantas · Equipe Estrutura",
    );
    expect(descreverEventoDeAuditoria(EXEMPLOS.ACESSO_REMOVIDO, NOMES).alvo).toBe(
      "Arquitetura / Executivo / Plantas · Bia Obra",
    );
    expect(descreverEventoDeAuditoria(EXEMPLOS.DOCUMENTO_MOVIDO, NOMES).alvo).toBe(
      "RIA-ARQ-EX-PL-F001 · Plantas → Cortes",
    );
    expect(descreverEventoDeAuditoria(EXEMPLOS.MEMBRO_REMOVIDO, NOMES).alvo).toBe("Ana Paula · Projetista · Arquitetura");
  });
});

describe("filtros e períodos da auditoria", () => {
  it("começa em 30 dias e aceita 7, 30, 90 e tudo pela URL", () => {
    expect(PERIODO_PADRAO_DA_AUDITORIA).toBe(30);
    expect(OPCOES_DE_PERIODO.map(({ valor }) => valor)).toEqual([7, 30, 90, "TUDO"]);
    expect(lerPeriodoDaUrl(undefined)).toBe(30);
    expect(lerPeriodoDaUrl("invalido")).toBe(30);
    expect(lerPeriodoDaUrl("7")).toBe(7);
    expect(lerPeriodoDaUrl("30")).toBe(30);
    expect(lerPeriodoDaUrl("90")).toBe(90);
    expect(lerPeriodoDaUrl("tudo")).toBe("TUDO");
  });

  it("lê os 6 grupos pela URL e ignora valores inválidos", () => {
    for (const { slug, valor } of OPCOES_DE_GRUPO) expect(lerGrupoDaUrl(slug)).toBe(valor);
    expect(lerGrupoDaUrl(undefined)).toBeNull();
    expect(lerGrupoDaUrl("outro")).toBeNull();
  });

  it("vira o dia à meia-noite de Brasília", () => {
    expect(desdeDoPeriodo(new Date("2026-12-31T02:59:59.999Z"), 7)?.toISOString()).toBe("2026-12-24T03:00:00.000Z");
    expect(desdeDoPeriodo(new Date("2026-12-31T03:00:00.000Z"), 7)?.toISOString()).toBe("2026-12-25T03:00:00.000Z");
    expect(desdeDoPeriodo(new Date("2026-12-31T03:00:00.000Z"), 30)?.toISOString()).toBe("2026-12-02T03:00:00.000Z");
    expect(desdeDoPeriodo(new Date("2026-12-31T03:00:00.000Z"), 90)?.toISOString()).toBe("2026-10-03T03:00:00.000Z");
    expect(desdeDoPeriodo(new Date("2026-12-31T03:00:00.000Z"), "TUDO")).toBeNull();
  });
});

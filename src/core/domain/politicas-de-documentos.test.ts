import { describe, expect, it } from "vitest";
import type { Disciplina } from "./disciplina";
import type { Arquivo, Documento, EstadoDaRevisao, Revisao, RevisaoPublicada } from "./documento";
import {
  acessoLiberado,
  acessoRemovido,
  aprovacaoPedida,
  arquivoBaixado,
  arquivoEnviado,
  documentoMovido,
  formatosDefinidos,
  pastaCriada,
  pastaExcluida,
  pastaMovida,
  pastaRenomeada,
  pedidoCancelado,
  pedidoDevolvido,
  pranchaAberta,
  revisaoArquivada,
  revisaoCompartilhada,
  revisaoPublicada,
  revisaoRetomada,
  type EventoDeDocumento,
  type EventoDeFluxo,
  type EventoDeRevisao,
} from "./eventos";
import type { LiberacaoPasta } from "./liberacao-pasta";
import { novoMembro, type Papel } from "./membro";
import type { Pasta } from "./pasta";
import {
  allowedActionsDosFormatos,
  allowedActionsDaDisciplina,
  allowedActionsDaLiberacao,
  allowedActionsDaPasta,
  allowedActionsDaRevisao,
  allowedActionsDoDocumento,
  allowedActionsDaFila,
  allowedActionsDoFluxo,
  allowedActionsDoNivelGeral,
  allowedActionsDosDocumentos,
  disciplinasQueEnvia,
  exigirDecidir,
  exigirEnviar,
  exigirLiberarAcesso,
  exigirOrganizarPasta,
  exigirPedirAprovacao,
  exigirPublicar,
  exigirRetomarRevisao,
  exigirVerAprovacoes,
  exigirVerAuditoria,
  podeDecidir,
  podeEnviar,
  podeLiberarAcesso,
  podeOrganizarPasta,
  podePedirAprovacao,
  podePublicar,
  podeRetomarRevisao,
  podeVerAprovacoes,
  podeVerAuditoria,
  type AcessoAoProjeto,
  type EstadoDaAcao,
} from "./policies";
import type { SituacaoDoPedido, Submissao } from "./submissao";

const AGORA = new Date("2027-01-10T12:00:00Z");
const disciplina = (id: string, equipeId: string | null, projetoId = "p1"): Disciplina => ({
  id,
  projetoId,
  codigo: id.toUpperCase(),
  nome: id,
  equipeId,
});
const PROPRIA = disciplina("est", "eq-est");
const ALHEIA = disciplina("arq", "eq-arq");
const SEM_EQUIPE = disciplina("pai", null);
const DE_OUTRO_PROJETO = disciplina("est2", "eq-est", "p2");

const acessoDe = (papel: Papel | null, adminGeral = false, encerradoEm: Date | null = null): AcessoAoProjeto => ({
  usuario: { id: "eu", adminGeral },
  projetoId: "p1",
  membro: papel && {
    ...novoMembro(
      {
        projetoId: "p1",
        usuarioId: "eu",
        funcao: papel === "PROJETISTA" ? { papel, equipeId: "eq-est" } : { papel, equipeId: null },
      },
      AGORA,
    ),
    encerradoEm,
  },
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
const bloqueada = (motivo: RegExp) => ({ permitida: true, motivoDoBloqueio: expect.stringMatching(motivo) });
const estado = (pode: boolean) => (pode ? SIM : NAO);

const PASTA: Pasta = {
  id: "plantas",
  projetoId: "p1",
  disciplinaId: "est",
  fase: "EXECUTIVO",
  maeId: null,
  nome: "Plantas",
  criadaEm: AGORA,
  excluidaEm: null,
};
const VAZIA = { documentos: 0, subpastas: 0 };

type Resultado = "OK" | "NEGADO" | "NAO_ENCONTRADO";
/** Em cada lista: disciplina da própria equipe, de outra e sem equipe. */
const MATRIZ: readonly {
  quem: string;
  papel: Papel | null;
  enviar: readonly Resultado[];
  organizar: readonly Resultado[];
  liberar: Resultado;
}[] = [
  { quem: "COORDENADOR", papel: "COORDENADOR", enviar: ["NEGADO", "NEGADO", "NEGADO"], organizar: ["OK", "OK", "OK"], liberar: "OK" },
  { quem: "PROJETISTA", papel: "PROJETISTA", enviar: ["OK", "NEGADO", "NEGADO"], organizar: ["OK", "NEGADO", "NEGADO"], liberar: "NEGADO" },
  { quem: "OBRA", papel: "OBRA", enviar: ["NEGADO", "NEGADO", "NEGADO"], organizar: ["NEGADO", "NEGADO", "NEGADO"], liberar: "NEGADO" },
  { quem: "LEITOR", papel: "LEITOR", enviar: ["NEGADO", "NEGADO", "NEGADO"], organizar: ["NEGADO", "NEGADO", "NEGADO"], liberar: "NEGADO" },
  { quem: "não membro", papel: null, enviar: ["NAO_ENCONTRADO", "NAO_ENCONTRADO", "NAO_ENCONTRADO"], organizar: ["NAO_ENCONTRADO", "NAO_ENCONTRADO", "NAO_ENCONTRADO"], liberar: "NAO_ENCONTRADO" },
];

describe.each(MATRIZ.flatMap((linha) => [false, true].map((admin) => ({ ...linha, admin }))))(
  "enviar, organizar e liberar (C18): $quem, administrador: $admin",
  ({ papel, admin, enviar, organizar, liberar }) => {
    const acesso = acessoDe(papel, admin);
    const alvos = [PROPRIA, ALHEIA, SEM_EQUIPE];

    it("as exigências e as perguntas concordam com a tabela", () => {
      expect(alvos.map((alvo) => codigoDe(() => exigirEnviar(acesso, alvo)))).toEqual(enviar);
      expect(alvos.map((alvo) => codigoDe(() => exigirOrganizarPasta(acesso, alvo)))).toEqual(organizar);
      expect(codigoDe(() => exigirLiberarAcesso(acesso))).toBe(liberar);
      expect(alvos.map((alvo) => podeEnviar(acesso, alvo))).toEqual(enviar.map((resultado) => resultado === "OK"));
      expect(alvos.map((alvo) => podeOrganizarPasta(acesso, alvo))).toEqual(organizar.map((resultado) => resultado === "OK"));
      expect(podeLiberarAcesso(acesso)).toBe(liberar === "OK");
    });

    it("as ações chegam prontas à tela", () => {
      const libera = estado(liberar === "OK");
      alvos.forEach((alvo, indice) => {
        const envia = estado(enviar[indice] === "OK");
        const organiza = estado(organizar[indice] === "OK");
        expect(allowedActionsDoDocumento(acesso, alvo)).toEqual({ enviarRevisao: envia, mover: organiza });
        expect(allowedActionsDoNivelGeral(acesso, alvo, "EXECUTIVO")).toEqual({ criarSubpasta: organiza, liberarAcesso: libera });
        expect(allowedActionsDoNivelGeral(acesso, alvo, null)).toEqual({ criarSubpasta: NAO, liberarAcesso: libera });
        expect(allowedActionsDaPasta(acesso, alvo, { pasta: PASTA, pastas: [PASTA], ocupacao: VAZIA })).toEqual({
          criarSubpasta: organiza,
          renomear: organiza,
          mover: organiza,
          excluir: organiza,
          liberarAcesso: libera,
        });
      });
      expect(allowedActionsDosDocumentos(acesso, alvos)).toEqual({ enviar: estado(enviar[0] === "OK") });
      expect(allowedActionsDaLiberacao(acesso, { encerradaEm: null })).toEqual({ remover: libera });
      expect(allowedActionsDaLiberacao(acesso, { encerradaEm: AGORA })).toEqual({ remover: NAO });
    });
  },
);

describe("retomar uma revisão (F02B, C08)", () => {
  it.each<[string, Papel | null, readonly Resultado[]]>([
    ["COORDENADOR", "COORDENADOR", ["NEGADO", "NEGADO", "NEGADO"]],
    ["PROJETISTA", "PROJETISTA", ["OK", "NEGADO", "NEGADO"]],
    ["OBRA", "OBRA", ["NEGADO", "NEGADO", "NEGADO"]],
    ["LEITOR", "LEITOR", ["NEGADO", "NEGADO", "NEGADO"]],
    ["não membro", null, ["NAO_ENCONTRADO", "NAO_ENCONTRADO", "NAO_ENCONTRADO"]],
  ])("%s: na disciplina da própria equipe, de outra e sem equipe", (_, papel, esperado) => {
    const alvos = [PROPRIA, ALHEIA, SEM_EQUIPE];
    for (const admin of [false, true]) {
      const acesso = acessoDe(papel, admin);
      const pode = esperado.map((resultado) => resultado === "OK");
      expect(alvos.map((alvo) => codigoDe(() => exigirRetomarRevisao(acesso, alvo)))).toEqual(esperado);
      expect(alvos.map((alvo) => podeRetomarRevisao(acesso, alvo))).toEqual(pode);
      expect(alvos.map((alvo) => allowedActionsDaRevisao(acesso, alvo, null))).toEqual(
        pode.map((permitida) => ({ retomar: estado(permitida) })),
      );
    }
    expect(podeRetomarRevisao(acessoDe(papel), DE_OUTRO_PROJETO)).toBe(false);
    expect(podeRetomarRevisao(acessoDe(papel, false, AGORA), PROPRIA)).toBe(false);
  });

  it("onde a regra não a aceitaria, a ação não aparece nem para a equipe (F02B, C20)", () => {
    expect(allowedActionsDaRevisao(acessoDe("PROJETISTA"), PROPRIA, "A R02 já foi compartilhada")).toEqual({ retomar: NAO });
  });
});

/** `pedir`: na disciplina da própria equipe, de outra e sem equipe. */
const DO_FLUXO: readonly {
  quem: string;
  papel: Papel | null;
  pedir: readonly Resultado[];
  decidir: Resultado;
  auditoria: Resultado;
}[] = [
  { quem: "COORDENADOR", papel: "COORDENADOR", pedir: ["NEGADO", "NEGADO", "NEGADO"], decidir: "OK", auditoria: "OK" },
  { quem: "PROJETISTA", papel: "PROJETISTA", pedir: ["OK", "NEGADO", "NEGADO"], decidir: "NEGADO", auditoria: "NAO_ENCONTRADO" },
  { quem: "OBRA", papel: "OBRA", pedir: ["NEGADO", "NEGADO", "NEGADO"], decidir: "NEGADO", auditoria: "NAO_ENCONTRADO" },
  { quem: "LEITOR", papel: "LEITOR", pedir: ["NEGADO", "NEGADO", "NEGADO"], decidir: "NEGADO", auditoria: "NAO_ENCONTRADO" },
  { quem: "não membro", papel: null, pedir: ["NAO_ENCONTRADO", "NAO_ENCONTRADO", "NAO_ENCONTRADO"], decidir: "NAO_ENCONTRADO", auditoria: "NAO_ENCONTRADO" },
];

describe.each(DO_FLUXO.flatMap((linha) => [false, true].map((admin) => ({ ...linha, admin }))))(
  "pedir, decidir, publicar e ver a auditoria (F03, C09): $quem, administrador: $admin",
  ({ papel, admin, pedir, decidir, auditoria }) => {
    const acesso = acessoDe(papel, admin);
    const alvos = [PROPRIA, ALHEIA, SEM_EQUIPE];

    it("as exigências e as perguntas concordam com a tabela", () => {
      expect(alvos.map((alvo) => codigoDe(() => exigirPedirAprovacao(acesso, alvo)))).toEqual(pedir);
      expect(alvos.map((alvo) => podePedirAprovacao(acesso, alvo))).toEqual(pedir.map((resultado) => resultado === "OK"));
      expect([exigirDecidir, exigirPublicar].map((exigir) => codigoDe(() => exigir(acesso)))).toEqual([decidir, decidir]);
      expect([podeDecidir(acesso), podePublicar(acesso)]).toEqual([decidir === "OK", decidir === "OK"]);
      expect(codigoDe(() => exigirVerAuditoria(acesso))).toBe(auditoria);
      expect(podeVerAuditoria(acesso)).toBe(auditoria === "OK");
      // As duas telas são da mesma gente, e para os demais não existem.
      expect(codigoDe(() => exigirVerAprovacoes(acesso))).toBe(auditoria);
      expect(podeVerAprovacoes(acesso)).toBe(auditoria === "OK");
      const emLote = estado(decidir === "OK");
      expect(allowedActionsDaFila(acesso)).toEqual({ aprovar: emLote, devolver: emLote, publicar: emLote });
    });

    it("cada ação só chega à tela no momento em que o servidor a aceitaria", () => {
      const MOMENTOS: readonly [EstadoDaRevisao, SituacaoDoPedido | null, readonly string[]][] = [
        ["WIP", "SEM_PEDIDO", ["pedirAprovacao"]],
        ["WIP", "DEVOLVIDO", ["pedirAprovacao"]],
        ["WIP", "PENDENTE", ["cancelarPedido", "aprovar", "devolver"]],
        ["COMPARTILHADO", null, ["publicar"]],
        ["PUBLICADO", null, []],
        ["ARQUIVADO", null, []],
      ];
      alvos.forEach((alvo, indice) => {
        const pede = pedir[indice] === "OK";
        const decide = decidir === "OK";
        for (const [estadoAtual, pedido, noMomento] of MOMENTOS) {
          const oferece = (nome: string, pode: boolean) => estado(pode && noMomento.includes(nome));
          expect(allowedActionsDoFluxo(acesso, alvo, { estado: estadoAtual, pedido }), `${estadoAtual} ${pedido}`).toEqual({
            pedirAprovacao: oferece("pedirAprovacao", pede),
            cancelarPedido: oferece("cancelarPedido", pede),
            aprovar: oferece("aprovar", decide),
            devolver: oferece("devolver", decide),
            publicar: oferece("publicar", decide),
          });
        }
      });
    });
  },
);

describe("limites do fluxo (F03)", () => {
  it("vínculo encerrado e disciplina de outro projeto não permitem nada (C09)", () => {
    for (const admin of [false, true]) {
      const [projetista, coordenador] = [acessoDe("PROJETISTA", admin, AGORA), acessoDe("COORDENADOR", admin, AGORA)];
      expect(podePedirAprovacao(projetista, PROPRIA)).toBe(false);
      expect(podeDecidir(coordenador) || podePublicar(coordenador) || podeVerAuditoria(coordenador)).toBe(false);
    }
    expect(podePedirAprovacao(acessoDe("PROJETISTA"), DE_OUTRO_PROJETO)).toBe(false);
  });

  it("com pedido pendente, enviar e retomar aparecem bloqueados com o motivo, só para a equipe", () => {
    const motivo = "A R01 espera a decisão da coordenação.";
    const congelada = { permitida: true, motivoDoBloqueio: motivo };
    const projetista = acessoDe("PROJETISTA");
    expect(allowedActionsDoDocumento(projetista, PROPRIA, motivo)).toEqual({ enviarRevisao: congelada, mover: SIM });
    expect(allowedActionsDaRevisao(projetista, PROPRIA, null, motivo)).toEqual({ retomar: congelada });
    expect(allowedActionsDaRevisao(projetista, PROPRIA, "A R02 já foi compartilhada", motivo)).toEqual({ retomar: NAO });
    const demais = [[projetista, ALHEIA], [acessoDe("COORDENADOR"), PROPRIA], [acessoDe("LEITOR"), PROPRIA]] as const;
    for (const [acesso, alvo] of demais) {
      expect(allowedActionsDoDocumento(acesso, alvo, motivo).enviarRevisao).toEqual(NAO);
      expect(allowedActionsDaRevisao(acesso, alvo, null, motivo)).toEqual({ retomar: NAO });
    }
  });
});

describe("limites do vínculo e bloqueios do momento (C18)", () => {
  it("a conferência do lote recebe só as disciplinas da equipe, deste projeto", () => {
    const todas = [PROPRIA, ALHEIA, SEM_EQUIPE, DE_OUTRO_PROJETO];
    expect(disciplinasQueEnvia(acessoDe("PROJETISTA"), todas)).toEqual(new Set(["est"]));
    expect(disciplinasQueEnvia(acessoDe("COORDENADOR"), todas)).toEqual(new Set());
    expect(podeOrganizarPasta(acessoDe("COORDENADOR"), DE_OUTRO_PROJETO)).toBe(false);
  });

  it.each(["PROJETISTA", "COORDENADOR"] as const)("%s com o vínculo encerrado não faz nada", (papel) => {
    const acesso = acessoDe(papel, false, AGORA);
    expect(podeEnviar(acesso, PROPRIA) || podeOrganizarPasta(acesso, PROPRIA) || podeLiberarAcesso(acesso)).toBe(false);
  });

  it("pasta ocupada ou no último nível traz o motivo, só para quem organiza", () => {
    const pastas = [1, 2, 3, 4, 5].map((n) => ({ ...PASTA, id: `n${n}`, maeId: n === 1 ? null : `n${n - 1}` }));
    const situacao = { pasta: pastas[4], pastas, ocupacao: { documentos: 3, subpastas: 0 } };
    expect(allowedActionsDaPasta(acessoDe("PROJETISTA"), PROPRIA, situacao)).toMatchObject({
      criarSubpasta: bloqueada(/5 níveis/),
      excluir: bloqueada(/documentos/),
      renomear: SIM,
    });
    expect(allowedActionsDaPasta(acessoDe("PROJETISTA"), ALHEIA, situacao)).toMatchObject({ criarSubpasta: NAO, excluir: NAO });
  });

  it("disciplina com documentos aparece com a exclusão bloqueada, e o resto livre (C17)", () => {
    const divisao = { disciplinasDoProjeto: [PROPRIA], equipesDoProjeto: [] };
    expect(allowedActionsDaDisciplina(acessoDe("COORDENADOR"), PROPRIA, divisao, true)).toEqual({
      alterar: SIM,
      trocarEquipe: SIM,
      excluir: bloqueada(/documentos/),
    });
    expect(allowedActionsDaDisciplina(acessoDe("LEITOR"), PROPRIA, divisao, true).excluir).toEqual(NAO);
  });
});

describe("eventos de documento", () => {
  const POR = { usuarioId: "ana", agora: AGORA };
  const COMUM = { projetoId: "p1", ator: { tipo: "USUARIO", usuarioId: "ana" }, ocorridoEm: AGORA };
  const documento: Documento = {
    id: "doc",
    projetoId: "p1",
    disciplinaId: "est",
    fase: "EXECUTIVO",
    chavePrancha: "chave",
    pastaId: null,
    criadoEm: AGORA,
  };
  const revisao: Revisao = {
    id: "rev",
    documentoId: "doc",
    numero: 1,
    estado: "WIP",
    versaoAtual: 2,
    versaoDoPadrao: 3,
    codigo: "RIA-EST-EX-PL-F001",
    descricao: null,
    titulo: "Planta F001",
    criadaEm: AGORA,
    compartilhadaEm: null,
    publicadaEm: null,
    publicadaPor: null,
    ressalvas: null,
  };
  const arquivo: Arquivo = {
    id: "arq",
    revisaoId: "rev",
    versaoInterna: 2,
    formato: "PDF",
    tamanho: 10,
    sha256: "abc",
    nomeOriginal: "planta.pdf",
    chaveStorage: "projetos/p1/envio",
    autorId: "ana",
    criadoEm: AGORA,
    oQueMudou: null,
  };
  const doArquivo = { revisaoId: "rev", codigo: "RIA-EST-EX-PL-F001", numero: 1, arquivoId: "arq", versaoInterna: 2, formato: "PDF" };
  const alvo = { tipo: "DOCUMENTO", id: "doc" };

  it("arquivo enviado, baixado e prancha aberta, sem a chave do storage", () => {
    const item = { documento, revisao, arquivo };
    const eventos = [arquivoEnviado(item, POR), arquivoBaixado(item, POR), pranchaAberta(item, POR)];
    expect(eventos).toEqual([
      {
        ...COMUM,
        tipo: "ARQUIVO_ENVIADO",
        alvo,
        antes: null,
        depois: { ...doArquivo, titulo: "Planta F001", versaoDoPadrao: 3, tamanho: 10, sha256: "abc", nomeOriginal: "planta.pdf" },
      },
      { ...COMUM, tipo: "ARQUIVO_BAIXADO", alvo, antes: null, depois: doArquivo },
      { ...COMUM, tipo: "PRANCHA_ABERTA", alvo, antes: null, depois: doArquivo },
    ]);
    expect(JSON.stringify(eventos)).not.toContain(arquivo.chaveStorage);
  });

  it("o que mudou só vai no evento do envio, e só se houver (F02B, C29)", () => {
    const item = { documento, revisao, arquivo: { ...arquivo, oQueMudou: "Cota da escada" } };
    expect(arquivoEnviado(item, POR).depois).toMatchObject({ oQueMudou: "Cota da escada" });
    expect(arquivoEnviado({ documento, revisao, arquivo }, POR).depois).not.toHaveProperty("oQueMudou");
    expect(JSON.stringify([arquivoBaixado(item, POR), pranchaAberta(item, POR)])).not.toContain("Cota");
  });

  it("revisão arquivada por outra e revisão retomada, com a que saiu do WIP e o motivo (F02B, C11 e C16)", () => {
    const outra = { ...revisao, id: "rev2", numero: 2 };
    const [r01, r02] = [revisao, outra].map(({ id, codigo, numero }) => ({ revisaoId: id, codigo, numero }));
    expect(revisaoArquivada(documento, { arquivada: revisao, nova: outra }, POR)).toEqual({
      ...COMUM,
      tipo: "REVISAO_ARQUIVADA",
      alvo,
      antes: null,
      depois: { ...r01, substituidaPor: r02 },
    });
    const retomada = (troca: Parameters<typeof revisaoRetomada>[1]) => revisaoRetomada(documento, troca, POR);
    expect(retomada({ retomada: revisao, arquivada: outra, motivo: "Cliente preferiu" })).toEqual({
      ...COMUM,
      tipo: "REVISAO_RETOMADA",
      alvo,
      antes: null,
      depois: { ...r01, arquivada: r02, motivo: "Cliente preferiu" },
    });
    expect(retomada({ retomada: revisao, arquivada: null, motivo: null }).depois).toMatchObject({ arquivada: null, motivo: null });
  });

  it("compartilhada ou publicada que deu lugar a outra: o evento diz de onde ela saiu (F03, C01 e C02)", () => {
    const outra = { ...revisao, id: "rev2", numero: 2 };
    for (const saiuDe of ["COMPARTILHADO", "PUBLICADO"] as const) {
      const evento = revisaoArquivada(documento, { arquivada: revisao, nova: outra, saiuDe }, POR);
      expect(evento).toMatchObject({ tipo: "REVISAO_ARQUIVADA", depois: { numero: 1, substituidaPor: { numero: 2 }, saiuDe } });
    }
    expect(revisaoArquivada(documento, { arquivada: revisao, nova: outra }, POR).depois).not.toHaveProperty("saiuDe");
  });

  it("aprovação pedida, pedido cancelado e devolvido, revisão compartilhada e publicada (F03)", () => {
    const submissao: Submissao = {
      id: "sub",
      projetoId: "p1",
      revisaoId: "rev",
      versao: 2,
      situacao: "PENDENTE",
      oQueMudou: "Cota da escada",
      pedidaPor: "ana",
      pedidaEm: AGORA,
      decididaPor: null,
      decididaEm: null,
      motivo: null,
    };
    const publicada: RevisaoPublicada = {
      ...revisao,
      estado: "PUBLICADO",
      publicadaEm: AGORA,
      publicadaPor: "ana",
      ressalvas: "Conferir o shaft",
    };
    const daRevisao = { revisaoId: "rev", codigo: "RIA-EST-EX-PL-F001", numero: 1 };
    const doPedido = { ...daRevisao, submissaoId: "sub", versao: 2 };
    const comum = { ...COMUM, alvo, antes: null };
    const pedido = { revisao, submissao };
    const devolvido = { revisao, submissao: { ...submissao, situacao: "DEVOLVIDA", motivo: "Falta a cota" } } as const;
    expect([
      aprovacaoPedida(documento, pedido, POR),
      pedidoCancelado(documento, pedido, POR),
      pedidoDevolvido(documento, { ...devolvido, conteudoProprio: false }, POR),
      revisaoCompartilhada(documento, { ...pedido, conteudoProprio: true }, POR),
      revisaoPublicada(documento, { publicada, conteudoProprio: true }, POR),
    ]).toEqual([
      { ...comum, tipo: "APROVACAO_PEDIDA", depois: { ...doPedido, oQueMudou: "Cota da escada" } },
      { ...comum, tipo: "PEDIDO_CANCELADO", depois: doPedido },
      { ...comum, tipo: "PEDIDO_DEVOLVIDO", depois: { ...doPedido, motivo: "Falta a cota", conteudoProprio: false } },
      { ...comum, tipo: "REVISAO_COMPARTILHADA", depois: { ...doPedido, conteudoProprio: true } },
      { ...comum, tipo: "REVISAO_PUBLICADA", depois: { ...daRevisao, ressalvas: "Conferir o shaft", conteudoProprio: true } },
    ]);
  });

  it("documento movido", () => {
    expect(documentoMovido(documento, { ...documento, pastaId: "plantas" }, POR)).toEqual({
      ...COMUM,
      tipo: "DOCUMENTO_MOVIDO",
      alvo,
      antes: { pastaId: null },
      depois: { pastaId: "plantas" },
    });
  });

  it("pasta criada, renomeada, movida e excluída", () => {
    const dados = { disciplinaId: "est", fase: "EXECUTIVO", maeId: null, nome: "Plantas" };
    const comum = { ...COMUM, alvo: { tipo: "PASTA", id: "plantas" } };
    expect([
      pastaCriada(PASTA, POR),
      pastaRenomeada(PASTA, { ...PASTA, nome: "Cortes" }, POR),
      pastaMovida(PASTA, { ...PASTA, maeId: "torre" }, POR),
      pastaExcluida(PASTA, POR),
    ]).toEqual([
      { ...comum, tipo: "PASTA_CRIADA", antes: null, depois: dados },
      { ...comum, tipo: "PASTA_RENOMEADA", antes: dados, depois: { ...dados, nome: "Cortes" } },
      { ...comum, tipo: "PASTA_MOVIDA", antes: dados, depois: { ...dados, maeId: "torre" } },
      { ...comum, tipo: "PASTA_EXCLUIDA", antes: dados, depois: null },
    ]);
  });

  it("a exclusão diz quais liberações encerrou junto, só se houver alguma", () => {
    expect(pastaExcluida(PASTA, POR, ["lib-1", "lib-2"])).toMatchObject({
      tipo: "PASTA_EXCLUIDA",
      antes: { nome: "Plantas", liberacoesEncerradas: ["lib-1", "lib-2"] },
      depois: null,
    });
    expect(pastaExcluida(PASTA, POR, []).antes).not.toHaveProperty("liberacoesEncerradas");
  });

  it("acesso liberado e removido", () => {
    const dados = {
      disciplinaId: "est",
      fase: "EXECUTIVO",
      pastaId: "plantas",
      para: { tipo: "EQUIPE", id: "eq-arq" },
      estados: ["WIP"],
      validoAte: AGORA,
    } as const;
    const liberacao: LiberacaoPasta = { ...dados, id: "lib", projetoId: "p1", liberadaPor: "ana", criadaEm: AGORA, encerradaEm: null };
    const comum = { ...COMUM, alvo: { tipo: "LIBERACAO_PASTA", id: "lib" } };
    expect(acessoLiberado(liberacao, POR)).toEqual({ ...comum, tipo: "ACESSO_LIBERADO", antes: null, depois: dados });
    expect(acessoRemovido(liberacao, POR)).toEqual({ ...comum, tipo: "ACESSO_REMOVIDO", antes: dados, depois: null });
  });

  it("formatos definidos", () => {
    expect(formatosDefinidos("p1", ["PDF", "DWG"], ["PDF"], POR)).toEqual({
      ...COMUM,
      tipo: "FORMATOS_DEFINIDOS",
      alvo: { tipo: "PROJETO", id: "p1" },
      antes: { formatosAceitos: ["PDF", "DWG"] },
      depois: { formatosAceitos: ["PDF"] },
    });
  });

  it("a união cobre exatamente a lista da F02", () => {
    const TIPOS: Record<EventoDeDocumento["tipo"], true> = {
      ARQUIVO_ENVIADO: true,
      ARQUIVO_BAIXADO: true,
      PRANCHA_ABERTA: true,
      DOCUMENTO_MOVIDO: true,
      PASTA_CRIADA: true,
      PASTA_RENOMEADA: true,
      PASTA_MOVIDA: true,
      PASTA_EXCLUIDA: true,
      ACESSO_LIBERADO: true,
      ACESSO_REMOVIDO: true,
      FORMATOS_DEFINIDOS: true,
    };
    expect(Object.keys(TIPOS)).toHaveLength(11);
    const DA_F02B: Record<EventoDeRevisao["tipo"], true> = { REVISAO_ARQUIVADA: true, REVISAO_RETOMADA: true };
    expect(Object.keys(DA_F02B)).toHaveLength(2);
    const DA_F03: Record<EventoDeFluxo["tipo"], true> = {
      APROVACAO_PEDIDA: true,
      PEDIDO_CANCELADO: true,
      PEDIDO_DEVOLVIDO: true,
      REVISAO_COMPARTILHADA: true,
      REVISAO_PUBLICADA: true,
    };
    expect(Object.keys(DA_F03)).toHaveLength(5);
  });
});

describe("quem define os formatos aceitos (C43)", () => {
  it.each<[string, AcessoAoProjeto, boolean]>([
    ["coordenador", acessoDe("COORDENADOR"), true],
    ["projetista", acessoDe("PROJETISTA"), false],
    ["obra", acessoDe("OBRA"), false],
    ["leitor", acessoDe("LEITOR"), false],
    ["administrador geral que não é membro", acessoDe(null, true), false],
    ["administrador geral que coordena", acessoDe("COORDENADOR", true), true],
    ["coordenador que saiu", acessoDe("COORDENADOR", false, new Date()), false],
  ])("%s: %s", (_, acesso, permitida) => {
    expect(allowedActionsDosFormatos(acesso)).toEqual({ definirFormatos: { permitida, motivoDoBloqueio: null } });
  });
});

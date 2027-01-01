import { describe, expect, it } from "vitest";
import type { ApontamentoDeProjeto } from "./apontamento";
import {
  agruparAvisos,
  assuntoDoEvento,
  avisosDoEvento,
  escopoDeAvisos,
  JANELA_DO_GRUPO_EM_MINUTOS,
  textoDoAviso,
  TIPOS_DE_AVISO,
  type AvisoDevido,
  type DadosDoEvento,
  type FatoDoAviso,
  type GrupoDeAvisos,
  type TipoDeAviso,
} from "./aviso";
import type { Disciplina } from "./disciplina";
import type { Documento, Revisao, RevisaoPublicada } from "./documento";
import {
  acessoLiberado,
  acessoRemovido,
  apontamentoAtualizado,
  apontamentoComentado,
  apontamentoCriado,
  apontamentoImagemAnexada,
  apontamentoPranchaVinculada,
  apontamentoReaberto,
  apontamentoSeguiuFase,
  apontamentoStatusAlterado,
  apontamentoVisibilidadeAlterada,
  aprovacaoPedida,
  arquivoBaixado,
  documentoMovido,
  pedidoCancelado,
  pedidoDevolvido,
  pranchaAberta,
  revisaoArquivada,
  revisaoCompartilhada,
  revisaoPublicada,
  revisaoRetomada,
  type EventoAuditavel,
} from "./eventos";
import type { Fase } from "./fase";
import type { LiberacaoPasta } from "./liberacao-pasta";
import type { Funcao, Membro } from "./membro";
import type { Submissao } from "./submissao";

const AGORA = new Date("2027-01-10T12:00:00Z");
const minutosDepois = (minutos: number) => new Date(AGORA.getTime() + minutos * 60_000);
const por = (usuarioId: string) => ({ usuarioId, agora: AGORA });

const disciplina = (id: string, equipeId: string | null): Disciplina => ({
  id,
  projetoId: "p1",
  codigo: id.toUpperCase(),
  nome: id,
  equipeId,
});
const DISCIPLINAS = [disciplina("arq", "eq-arq"), disciplina("est", "eq-est"), disciplina("pai", null)];

const membro = (usuarioId: string, funcao: Funcao, mudanca: Partial<Pick<Membro, "encerradoEm">> = {}): Membro => ({
  id: `m-${usuarioId}`,
  projetoId: "p1",
  usuarioId,
  ...funcao,
  desde: AGORA,
  encerradoEm: null,
  ...mudanca,
});
const COORDENADOR: Funcao = { papel: "COORDENADOR", equipeId: null };
const DA_ARQ: Funcao = { papel: "PROJETISTA", equipeId: "eq-arq" };
const DA_EST: Funcao = { papel: "PROJETISTA", equipeId: "eq-est" };

/** Rafael e Lia coordenam; Ana e Bia são de Arquitetura; Edu e Davi, de Estrutura. */
const MEMBROS = [
  membro("rafael", COORDENADOR),
  membro("lia", COORDENADOR),
  membro("ana", DA_ARQ),
  membro("bia", DA_ARQ),
  membro("edu", DA_EST),
  membro("davi", DA_EST),
  membro("obra", { papel: "OBRA", equipeId: null }),
  membro("leitor", { papel: "LEITOR", equipeId: null }),
];

const documento = (fase: Fase = "EXECUTIVO", disciplinaId = "arq"): Documento => ({
  id: "doc",
  projetoId: "p1",
  disciplinaId,
  fase,
  chavePrancha: "RIA-ARQ-EX-PL-F001",
  pastaId: null,
  criadoEm: AGORA,
});
const revisao = (numero: number, mudanca: Partial<Revisao> = {}): Revisao => ({
  id: `r${numero}`,
  documentoId: "doc",
  numero,
  estado: "WIP",
  versaoAtual: 1,
  versaoDoPadrao: 1,
  codigo: "RIA-ARQ-EX-PL-F001",
  descricao: null,
  titulo: "Planta",
  criadaEm: AGORA,
  compartilhadaEm: null,
  publicadaEm: null,
  publicadaPor: null,
  ressalvas: null,
  ...mudanca,
});
const submissao = (mudanca: Partial<Submissao> = {}): Submissao => ({
  id: "s1",
  projetoId: "p1",
  revisaoId: "r2",
  versao: 1,
  situacao: "PENDENTE",
  oQueMudou: null,
  pedidaPor: "ana",
  pedidaEm: AGORA,
  decididaPor: null,
  decididaEm: null,
  motivo: null,
  ...mudanca,
});
const apontamento = (mudanca: Partial<ApontamentoDeProjeto> = {}): ApontamentoDeProjeto => ({
  id: "a1",
  projetoId: "p1",
  tipo: "PROJETO",
  disciplinaId: "arq",
  documentoId: null,
  revisaoId: null,
  visibilidade: "TODAS_EQUIPES",
  equipesVisiveisIds: [],
  titulo: "Cota",
  descricao: null,
  pavimento: "Térreo",
  local: null,
  prioridade: "MEDIA",
  status: "ABERTO",
  responsavelId: "edu",
  prazo: "2027-02-10",
  posicao: null,
  documentoRelacionadoId: null,
  resolvidoNaRevisaoId: null,
  autorId: "ana",
  criadoEm: AGORA,
  atualizadoEm: AGORA,
  ...mudanca,
});
const liberacao = (mudanca: Partial<LiberacaoPasta> = {}): LiberacaoPasta => ({
  id: "lib",
  projetoId: "p1",
  disciplinaId: "arq",
  fase: null,
  pastaId: null,
  para: { tipo: "MEMBRO", id: "m-edu" },
  estados: ["WIP"],
  validoAte: null,
  liberadaPor: "rafael",
  criadaEm: AGORA,
  encerradaEm: null,
  ...mudanca,
});

const dados = (mudanca: Partial<DadosDoEvento> = {}): DadosDoEvento => ({
  membros: MEMBROS,
  visibilidade: {
    disciplinasDoProjeto: DISCIPLINAS,
    fasesDaObra: ["PRE_EXECUTIVO", "EXECUTIVO"],
    liberacoes: [],
    pastas: [],
  },
  documento: documento(),
  apontamento: null,
  ultimasBaixadas: new Map(),
  ...mudanca,
});
const comLiberacao = (liberada: LiberacaoPasta) =>
  dados({ visibilidade: { ...dados().visibilidade, liberacoes: [liberada] } });
const baixaram = (numeros: Record<string, number>) =>
  new Map(Object.entries(numeros).map(([quem, numero]) => [quem, { revisaoId: `r${numero}`, numero }]));

/** Como `{ edu: "REVISAO_COMPARTILHADA" }`. Falha se alguém aparecer duas vezes. */
function quemRecebe(evento: EventoAuditavel, lidos: DadosDoEvento = dados()): Record<string, TipoDeAviso> {
  const avisos = avisosDoEvento(evento, lidos);
  expect(new Set(avisos.map(({ membroId }) => membroId)).size).toBe(avisos.length);
  return Object.fromEntries(avisos.map(({ membroId, tipo }) => [membroId.slice(2), tipo]));
}

const PEDIDA = aprovacaoPedida(documento(), { revisao: revisao(2), submissao: submissao() }, por("ana"));
const DEVOLVIDO = pedidoDevolvido(
  documento(),
  { revisao: revisao(2), submissao: submissao({ situacao: "DEVOLVIDA", motivo: "Falta a cota" }), conteudoProprio: false },
  por("rafael"),
);
const compartilhada = (numero = 2, quem = "rafael") =>
  revisaoCompartilhada(
    documento(),
    { revisao: revisao(numero, { estado: "COMPARTILHADO" }), submissao: submissao({ situacao: "APROVADA" }), conteudoProprio: false },
    por(quem),
  );
const publicada = (numero = 2, fase: Fase = "EXECUTIVO", quem = "rafael") =>
  revisaoPublicada(
    documento(fase),
    {
      publicada: revisao(numero, { estado: "PUBLICADO", publicadaEm: AGORA, publicadaPor: quem }) as RevisaoPublicada,
      conteudoProprio: false,
    },
    por(quem),
  );
const arquivo = {
  documento: documento(),
  revisao: revisao(2),
  arquivo: {
    id: "arquivo",
    revisaoId: "r2",
    versaoInterna: 1,
    formato: "PDF" as const,
    tamanho: 1,
    sha256: "",
    nomeOriginal: "a.pdf",
    chaveStorage: "a",
    autorId: "ana",
    criadoEm: AGORA,
    oQueMudou: null,
  },
};

/** Os que avisam alguém em ao menos uma situação. Um tipo a mais ou a menos na união impede a compilação. */
const AVISA: Record<EventoAuditavel["tipo"], boolean> = {
  PROJETO_CRIADO: false,
  PROJETO_RENOMEADO: false,
  EQUIPE_CRIADA: false,
  EQUIPE_ALTERADA: false,
  EQUIPE_EXCLUIDA: false,
  CONVITE_CRIADO: false,
  CONVITE_RENOVADO: false,
  CONVITE_CANCELADO: false,
  CONVITE_ACEITO: false,
  MEMBRO_ALTERADO: false,
  MEMBRO_REMOVIDO: false,
  ADMINISTRADOR_CONCEDIDO: false,
  DISCIPLINA_CRIADA: false,
  DISCIPLINA_ALTERADA: false,
  DISCIPLINA_EXCLUIDA: false,
  PADRAO_DEFINIDO: false,
  ESTRUTURA_DEFINIDA: false,
  ARQUIVO_ENVIADO: false,
  ARQUIVO_BAIXADO: false,
  PRANCHA_ABERTA: false,
  DOCUMENTO_MOVIDO: false,
  PASTA_CRIADA: false,
  PASTA_RENOMEADA: false,
  PASTA_MOVIDA: false,
  PASTA_EXCLUIDA: false,
  ACESSO_LIBERADO: true,
  ACESSO_REMOVIDO: false,
  FORMATOS_DEFINIDOS: false,
  REVISAO_ARQUIVADA: false,
  REVISAO_RETOMADA: false,
  APROVACAO_PEDIDA: true,
  PEDIDO_CANCELADO: false,
  PEDIDO_DEVOLVIDO: true,
  REVISAO_COMPARTILHADA: true,
  REVISAO_PUBLICADA: true,
  APONTAMENTO_CRIADO: true,
  APONTAMENTO_ATUALIZADO: true,
  APONTAMENTO_PRANCHA_VINCULADA: false,
  APONTAMENTO_VISIBILIDADE_ALTERADA: true,
  APONTAMENTO_STATUS_ALTERADO: true,
  APONTAMENTO_REABERTO: true,
  APONTAMENTO_COMENTADO: true,
  APONTAMENTO_IMAGEM_ANEXADA: false,
  APONTAMENTO_IMAGEM_REMOVIDA: false,
  APONTAMENTO_SEGUIU_FASE: false,
};

describe("quem recebe cada aviso (C01)", () => {
  it("pedido de aprovação vai para os coordenadores", () => {
    expect(quemRecebe(PEDIDA)).toEqual({ rafael: "PEDIDO_DE_APROVACAO", lia: "PEDIDO_DE_APROVACAO" });
  });

  it("compartilhada: a equipe recebe a aprovação, e os demais que a veem, a revisão nova", () => {
    expect(quemRecebe(compartilhada())).toEqual({
      lia: "REVISAO_COMPARTILHADA",
      ana: "PEDIDO_APROVADO",
      bia: "PEDIDO_APROVADO",
      edu: "REVISAO_COMPARTILHADA",
      davi: "REVISAO_COMPARTILHADA",
    });
  });

  it("a liberação de compartilhados alcança quem não os veria pelo papel", () => {
    const liberada = liberacao({ para: { tipo: "MEMBRO", id: "m-obra" }, estados: ["COMPARTILHADO"] });
    expect(quemRecebe(compartilhada(), comLiberacao(liberada))).toMatchObject({ obra: "REVISAO_COMPARTILHADA" });
  });

  it("devolução vai só para a equipe da disciplina", () => {
    expect(quemRecebe(DEVOLVIDO)).toEqual({ ana: "PEDIDO_DEVOLVIDO", bia: "PEDIDO_DEVOLVIDO" });
  });

  it("em disciplina sem equipe, aprovação e devolução não têm equipe a avisar", () => {
    const semEquipe = dados({ documento: documento("EXECUTIVO", "pai") });
    expect(quemRecebe(DEVOLVIDO, semEquipe)).toEqual({});
    expect(Object.values(quemRecebe(compartilhada(), semEquipe))).not.toContain("PEDIDO_APROVADO");
  });

  it("publicada vai para todos os que a veem, também a equipe; a obra, só na fase que recebe", () => {
    const todos = {
      lia: "REVISAO_PUBLICADA",
      ana: "REVISAO_PUBLICADA",
      bia: "REVISAO_PUBLICADA",
      edu: "REVISAO_PUBLICADA",
      davi: "REVISAO_PUBLICADA",
      leitor: "REVISAO_PUBLICADA",
    };
    expect(quemRecebe(publicada())).toEqual({ ...todos, obra: "REVISAO_PUBLICADA" });
    expect(quemRecebe(publicada(2, "LEGAL"), dados({ documento: documento("LEGAL") }))).toEqual(todos);
  });

  it("acesso liberado vai para o membro, ou para toda a equipe que recebeu", () => {
    const paraMembro = liberacao();
    expect(quemRecebe(acessoLiberado(paraMembro, por("rafael")), comLiberacao(paraMembro))).toEqual({
      edu: "ACESSO_A_PASTA",
    });
    const paraEquipe = liberacao({ para: { tipo: "EQUIPE", id: "eq-est" } });
    expect(quemRecebe(acessoLiberado(paraEquipe, por("rafael")), comLiberacao(paraEquipe))).toEqual({
      edu: "ACESSO_A_PASTA",
      davi: "ACESSO_A_PASTA",
    });
  });

  it.each([
    ["criado", apontamentoCriado(apontamento(), por("ana"))],
    ["editado", apontamentoAtualizado(apontamento({ responsavelId: "bia" }), apontamento(), por("ana"))],
    ["com a visibilidade alterada", apontamentoVisibilidadeAlterada(apontamento({ responsavelId: "bia" }), apontamento(), por("ana"))],
  ])("apontamento %s avisa o novo responsável", (_, evento) => {
    expect(quemRecebe(evento, dados({ apontamento: apontamento() }))).toEqual({ edu: "APONTAMENTO_ATRIBUIDO" });
  });

  it("sem mudar o responsável, editar ou alterar a visibilidade não atribui a ninguém", () => {
    const lidos = dados({ apontamento: apontamento() });
    expect(quemRecebe(apontamentoAtualizado(apontamento(), apontamento(), por("rafael")), lidos)).toEqual({});
    expect(quemRecebe(apontamentoVisibilidadeAlterada(apontamento(), apontamento(), por("rafael")), lidos)).toEqual({});
  });

  it("cada tipo de evento tem uma regra, e os que não avisam dizem isso sem precisar ler nada", () => {
    const semRegra = Object.entries(AVISA).filter(([, avisa]) => !avisa);
    for (const [tipo] of semRegra) {
      // Nenhuma dessas regras olha o conteúdo: bastaria uma ler `depois` para isto falhar.
      const evento = { tipo, get depois() { throw new Error(`${tipo} leu o evento`); } } as unknown as EventoAuditavel;
      expect(assuntoDoEvento(evento), tipo).toBeNull();
      expect(avisosDoEvento(evento, dados()), tipo).toEqual([]);
    }
  });

  it("os demais eventos do documento e das pastas não avisam ninguém", () => {
    const eventos = [
      pedidoCancelado(documento(), { revisao: revisao(2), submissao: submissao({ situacao: "CANCELADA" }) }, por("ana")),
      arquivoBaixado(arquivo, por("edu")),
      pranchaAberta(arquivo, por("edu")),
      documentoMovido(documento(), documento(), por("ana")),
      acessoRemovido(liberacao(), por("rafael")),
      revisaoRetomada(documento(), { retomada: revisao(1), arquivada: null, motivo: null } as never, por("ana")),
    ];
    for (const evento of eventos) expect(quemRecebe(evento), evento.tipo).toEqual({});
  });

  it("todo aviso leva os alvos de que precisa", () => {
    const [pedido] = avisosDoEvento(PEDIDA, dados());
    expect(pedido).toEqual({
      projetoId: "p1",
      membroId: "m-rafael",
      tipo: "PEDIDO_DE_APROVACAO",
      atorUsuarioId: "ana",
      ocorridoEm: AGORA,
      disciplinaId: "arq",
      documentoId: "doc",
      revisaoId: "r2",
      submissaoId: "s1",
      apontamentoId: null,
      liberacaoId: null,
      revisaoBaixadaId: null,
    });
    const substituida = avisosDoEvento(compartilhada(), dados({ ultimasBaixadas: baixaram({ edu: 1 }) })).find(
      ({ tipo }) => tipo === "REVISAO_SUBSTITUIDA",
    );
    expect(substituida).toMatchObject({ documentoId: "doc", revisaoId: "r2", submissaoId: "s1", revisaoBaixadaId: "r1" });
    const [comentario] = avisosDoEvento(
      apontamentoComentado(apontamento(), { id: "c" } as never, por("ana")),
      dados({ apontamento: apontamento() }),
    );
    expect(comentario).toMatchObject({ disciplinaId: "arq", apontamentoId: "a1", documentoId: null });
    const [acesso] = avisosDoEvento(acessoLiberado(liberacao(), por("rafael")), comLiberacao(liberacao()));
    expect(acesso).toMatchObject({ disciplinaId: "arq", liberacaoId: "lib", documentoId: null });
  });
});

describe("quem fez a ação fica de fora (C02)", () => {
  it("coordenador que pede, aprova, devolve ou publica não recebe o próprio aviso", () => {
    expect(quemRecebe({ ...PEDIDA, ator: { tipo: "USUARIO", usuarioId: "rafael" } } as EventoAuditavel)).toEqual({
      lia: "PEDIDO_DE_APROVACAO",
    });
    for (const evento of [compartilhada(), publicada()]) {
      expect(quemRecebe(evento, dados({ ultimasBaixadas: baixaram({ rafael: 1 }) }))).not.toHaveProperty("rafael");
    }
  });

  it("quem é da equipe e decide, por já coordenar, não é avisado", () => {
    for (const evento of [compartilhada(2, "ana"), { ...DEVOLVIDO, ator: { tipo: "USUARIO", usuarioId: "ana" } } as EventoAuditavel]) {
      expect(quemRecebe(evento)).toHaveProperty("bia");
      expect(quemRecebe(evento)).not.toHaveProperty("ana");
    }
  });

  it("autor e responsável que comentam, mudam ou se atribuem o apontamento não são avisados", () => {
    const lidos = dados({ apontamento: apontamento({ responsavelId: "ana" }) });
    expect(quemRecebe(apontamentoCriado(apontamento({ responsavelId: "ana" }), por("ana")), lidos)).toEqual({});
    expect(quemRecebe(apontamentoComentado(apontamento(), { id: "c" } as never, por("ana")), lidos)).toEqual({});
    expect(
      quemRecebe(apontamentoComentado(apontamento(), { id: "c" } as never, por("edu")), dados({ apontamento: apontamento() })),
    ).toEqual({ ana: "APONTAMENTO_COMENTADO" });
  });

  it("quem libera o acesso para a própria equipe ou para si não é avisado", () => {
    const liberada = liberacao({ para: { tipo: "MEMBRO", id: "m-rafael" } });
    expect(quemRecebe(acessoLiberado(liberada, por("rafael")), comLiberacao(liberada))).toEqual({});
  });
});

describe("um aviso por pessoa, na ordem da tabela (C03)", () => {
  it("o novo responsável com prazo alterado recebe só a atribuição; o autor, o prazo", () => {
    const depois = apontamento({ prazo: "2027-03-01" });
    const evento = apontamentoAtualizado(apontamento({ responsavelId: "bia" }), depois, por("rafael"));
    expect(quemRecebe(evento, dados({ apontamento: depois }))).toEqual({
      edu: "APONTAMENTO_ATRIBUIDO",
      ana: "PRAZO_ALTERADO",
    });
  });

  it("para a equipe, a revisão substituída vale mais que a aprovação", () => {
    expect(quemRecebe(compartilhada(), dados({ ultimasBaixadas: baixaram({ ana: 1 }) }))).toMatchObject({
      ana: "REVISAO_SUBSTITUIDA",
      bia: "PEDIDO_APROVADO",
    });
  });

  it("quem é autor e responsável recebe um só", () => {
    const meu = apontamento({ responsavelId: "ana" });
    const evento = apontamentoComentado(meu, { id: "c" } as never, por("rafael"));
    expect(quemRecebe(evento, dados({ apontamento: meu }))).toEqual({ ana: "APONTAMENTO_COMENTADO" });
  });
});

describe("revisão substituída (C04, C05)", () => {
  it("aprovada a R02, só quem baixou uma anterior e a vê recebe; os demais, o aviso comum", () => {
    const recebidos = quemRecebe(
      compartilhada(),
      dados({ ultimasBaixadas: baixaram({ edu: 1, davi: 2, lia: 0, obra: 1, leitor: 1 }) }),
    );
    expect(recebidos).toMatchObject({
      edu: "REVISAO_SUBSTITUIDA",
      lia: "REVISAO_SUBSTITUIDA",
      davi: "REVISAO_COMPARTILHADA",
      bia: "PEDIDO_APROVADO",
    });
    expect(recebidos).not.toHaveProperty("obra");
    expect(recebidos).not.toHaveProperty("leitor");
  });

  it("publicada a R02, a obra que baixou a R00 recebe só em fase que recebe", () => {
    const ultimasBaixadas = baixaram({ obra: 0, leitor: 1 });
    expect(quemRecebe(publicada(), dados({ ultimasBaixadas }))).toMatchObject({
      obra: "REVISAO_SUBSTITUIDA",
      leitor: "REVISAO_SUBSTITUIDA",
    });
    const noLegal = quemRecebe(publicada(2, "LEGAL"), dados({ ultimasBaixadas, documento: documento("LEGAL") }));
    expect(noLegal).not.toHaveProperty("obra");
    expect(noLegal).toMatchObject({ leitor: "REVISAO_SUBSTITUIDA" });
  });

  it("publicada a R02, quem já a via compartilhada recebe o aviso comum, mesmo tendo baixado a R01", () => {
    const ultimasBaixadas = baixaram({ edu: 1, ana: 1, lia: 1 });
    expect(quemRecebe(publicada(), dados({ ultimasBaixadas }))).toMatchObject({
      edu: "REVISAO_PUBLICADA",
      ana: "REVISAO_PUBLICADA",
      lia: "REVISAO_PUBLICADA",
    });
  });

  it("a obra com liberação de compartilhados já via a R02: recebe o aviso comum na publicação", () => {
    const liberada = liberacao({ para: { tipo: "MEMBRO", id: "m-obra" }, estados: ["COMPARTILHADO"] });
    const lidos = { ...comLiberacao(liberada), ultimasBaixadas: baixaram({ obra: 0 }) };
    expect(quemRecebe(publicada(), lidos)).toMatchObject({ obra: "REVISAO_PUBLICADA" });
  });

  it("quem baixou a própria revisão nova, ou outra mais nova, não teve nada substituído", () => {
    const ultimasBaixadas = baixaram({ obra: 2, leitor: 3 });
    expect(quemRecebe(publicada(), dados({ ultimasBaixadas }))).toMatchObject({
      obra: "REVISAO_PUBLICADA",
      leitor: "REVISAO_PUBLICADA",
    });
  });
});

describe("WIP arquivada por um envio (C06)", () => {
  it("não avisa ninguém, nem quem a baixou", () => {
    const evento = revisaoArquivada(
      documento(),
      { arquivada: revisao(1, { estado: "ARQUIVADO" }), nova: revisao(2) } as never,
      por("ana"),
    );
    expect(assuntoDoEvento(evento)).toBeNull();
    expect(quemRecebe(evento, dados({ ultimasBaixadas: baixaram({ bia: 1, edu: 1, rafael: 1 }) }))).toEqual({});
  });
});

describe("apontamentos (C07)", () => {
  const atual = apontamento();
  const com = (mudanca: Partial<ApontamentoDeProjeto>) => dados({ apontamento: apontamento(mudanca) });
  const status = (para: ApontamentoDeProjeto["status"]) =>
    apontamentoStatusAlterado(atual, apontamento({ status: para }), por("rafael"));

  it.each([
    ["comentário", apontamentoComentado(atual, { id: "c" } as never, por("rafael")), "APONTAMENTO_COMENTADO"],
    ["prazo alterado", apontamentoAtualizado(atual, apontamento({ prazo: "2027-03-01" }), por("rafael")), "PRAZO_ALTERADO"],
    ["resolução", status("RESOLVIDO"), "APONTAMENTO_RESOLVIDO"],
    ["encerramento", status("ENCERRADO"), "APONTAMENTO_ENCERRADO"],
    ["reabertura", apontamentoReaberto(apontamento({ status: "RESOLVIDO" }), atual, por("rafael")), "APONTAMENTO_REABERTO"],
  ])("%s avisa o autor e o responsável", (_, evento, tipo) => {
    expect(quemRecebe(evento, com({}))).toEqual({ ana: tipo, edu: tipo });
  });

  it("iniciar, e editar o que não é responsável nem prazo, não avisa e nem precisa ler nada", () => {
    const editado = apontamento({
      titulo: "Outro",
      descricao: "Detalhe",
      local: "Shaft",
      pavimento: "Geral",
      prioridade: "ALTA",
      documentoRelacionadoId: "outro",
    });
    const naPrancha = { ...atual, documentoId: "doc", revisaoId: "r2" };
    const eventos = [
      status("EM_ANDAMENTO"),
      status("ABERTO"),
      apontamentoAtualizado(atual, editado, por("rafael")),
      apontamentoImagemAnexada(atual, { id: "i" } as never, por("rafael")),
      apontamentoPranchaVinculada(naPrancha, por("rafael")),
      apontamentoSeguiuFase(naPrancha, documento(), por("rafael")),
    ];
    for (const evento of eventos) {
      expect(assuntoDoEvento(evento), evento.tipo).toBeNull();
      expect(quemRecebe(evento, com({})), evento.tipo).toEqual({});
    }
  });

  it("quem deixou de ver o apontamento, ou saiu do projeto, fica de fora", () => {
    const evento = apontamentoComentado(atual, { id: "c" } as never, por("rafael"));
    expect(quemRecebe(evento, com({ visibilidade: "INTERNO" }))).toEqual({ ana: "APONTAMENTO_COMENTADO" });
    expect(quemRecebe(evento, com({ autorId: "obra" }))).toEqual({ edu: "APONTAMENTO_COMENTADO" });
    const semEdu = MEMBROS.map((quem) => (quem.usuarioId === "edu" ? { ...quem, encerradoEm: AGORA } : quem));
    expect(quemRecebe(evento, { ...com({}), membros: semEdu })).toEqual({ ana: "APONTAMENTO_COMENTADO" });
  });

  it("a liberação da pasta não faz ver um apontamento interno", () => {
    const evento = apontamentoCriado(apontamento({ visibilidade: "INTERNO" }), por("ana"));
    const lidos = { ...comLiberacao(liberacao()), apontamento: apontamento({ visibilidade: "INTERNO" }) };
    expect(quemRecebe(evento, lidos)).toEqual({});
  });
});

describe("grupos (C08)", () => {
  const devido = (mudanca: Partial<AvisoDevido> = {}): AvisoDevido => ({
    projetoId: "p1",
    membroId: "m-edu",
    tipo: "REVISAO_COMPARTILHADA",
    atorUsuarioId: "rafael",
    ocorridoEm: AGORA,
    disciplinaId: "arq",
    documentoId: "doc",
    revisaoId: "r2",
    submissaoId: null,
    apontamentoId: null,
    liberacaoId: null,
    revisaoBaixadaId: null,
    ...mudanca,
  });
  const aberto = (mudanca: Partial<GrupoDeAvisos> = {}): GrupoDeAvisos => ({
    grupo: "g1",
    membroId: "m-edu",
    tipo: "REVISAO_COMPARTILHADA",
    atorUsuarioId: "rafael",
    disciplinaId: "arq",
    apontamentoId: null,
    iniciadoEm: AGORA,
    lido: false,
    ...mudanca,
  });
  const grupoDe = (aviso: AvisoDevido, existentes: GrupoDeAvisos[]) => agruparAvisos([aviso], existentes)[0].grupo;

  it("a janela tem 30 minutos desde o início: entra um instante antes, e não aos 30 exatos", () => {
    expect(JANELA_DO_GRUPO_EM_MINUTOS).toBe(30);
    const quase = new Date(minutosDepois(30).getTime() - 1);
    expect(grupoDe(devido({ ocorridoEm: quase }), [aberto()])).toBe("g1");
    expect(grupoDe(devido({ ocorridoEm: minutosDepois(30) }), [aberto()])).not.toBe("g1");
  });

  it("um grupo que começou depois só recebe o fato se os dois estão na mesma janela", () => {
    expect(grupoDe(devido(), [aberto({ iniciadoEm: minutosDepois(1) })])).toBe("g1");
    expect(grupoDe(devido(), [aberto({ iniciadoEm: minutosDepois(30) })])).not.toBe("g1");
  });

  it.each([
    ["lido", {}, { lido: true }],
    ["de outro tipo", {}, { tipo: "REVISAO_PUBLICADA" }],
    ["de outro autor", {}, { atorUsuarioId: "lia" }],
    ["de outra disciplina", {}, { disciplinaId: "est" }],
    ["de outra pessoa", {}, { membroId: "m-davi" }],
    ["de atribuições de outro autor", { tipo: "APONTAMENTO_ATRIBUIDO", apontamentoId: "a1" }, { tipo: "APONTAMENTO_ATRIBUIDO", apontamentoId: "a1", atorUsuarioId: "lia" }],
    ["de comentários de outro apontamento", { tipo: "APONTAMENTO_COMENTADO", apontamentoId: "a1" }, { tipo: "APONTAMENTO_COMENTADO", apontamentoId: "a2" }],
  ] satisfies [string, Partial<AvisoDevido>, Partial<GrupoDeAvisos>][])("não entra em grupo %s", (_, aviso, grupo) => {
    expect(grupoDe(devido(aviso), [aberto(grupo)])).not.toBe("g1");
  });

  it("atribuições agrupam por autor e disciplina; os demais, por apontamento, com qualquer autor", () => {
    const atribuicao = { tipo: "APONTAMENTO_ATRIBUIDO" as const };
    expect(grupoDe(devido({ ...atribuicao, apontamentoId: "a2" }), [aberto({ ...atribuicao, apontamentoId: "a1" })])).toBe("g1");
    const comentario = { tipo: "APONTAMENTO_COMENTADO" as const, apontamentoId: "a1" };
    expect(grupoDe(devido({ ...comentario, atorUsuarioId: "lia" }), [aberto(comentario)])).toBe("g1");
  });

  it("acesso a pasta nunca agrupa", () => {
    const acesso = { tipo: "ACESSO_A_PASTA" as const, liberacaoId: "lib" };
    const [um, outro] = agruparAvisos([devido(acesso), devido(acesso)], [aberto(acesso)]);
    expect(new Set([um.grupo, outro.grupo, "g1"]).size).toBe(3);
  });

  it("fatos gravados juntos entram no mesmo grupo, um por pessoa", () => {
    const grupos = agruparAvisos(
      [devido(), devido({ revisaoId: "r3" }), devido({ membroId: "m-davi" }), devido({ disciplinaId: "est" })],
      [],
    ).map(({ grupo }) => grupo);
    expect(grupos[1]).toBe(grupos[0]);
    expect(new Set(grupos).size).toBe(3);
  });
});

describe("textos (C09)", () => {
  const fato = (mudanca: Partial<FatoDoAviso> = {}): FatoDoAviso => ({
    quem: "Ana",
    revisao: "RIA-ARQ-EX-PL-F001-R02",
    baixada: null,
    pedidoAprovado: false,
    comRessalvas: false,
    apontamento: null,
    lugar: null,
    ...mudanca,
  });
  const texto = (tipo: TipoDeAviso, ...fatos: Partial<FatoDoAviso>[]) =>
    textoDoAviso({ tipo, disciplina: "Arquitetura", fatos: fatos.map(fato) });

  it.each([
    ["PEDIDO_DE_APROVACAO", "Ana pediu a aprovação de RIA-ARQ-EX-PL-F001-R02", "Ana pediu a aprovação de 2 revisões de Arquitetura"],
    ["PEDIDO_APROVADO", "Ana aprovou o pedido de RIA-ARQ-EX-PL-F001-R02", "Ana aprovou 2 pedidos de Arquitetura"],
    ["PEDIDO_DEVOLVIDO", "Ana devolveu o pedido de RIA-ARQ-EX-PL-F001-R02", "Ana devolveu 2 pedidos de Arquitetura"],
    ["REVISAO_COMPARTILHADA", "RIA-ARQ-EX-PL-F001-R02 compartilhada por Ana", "2 revisões de Arquitetura compartilhadas por Ana"],
    ["REVISAO_PUBLICADA", "RIA-ARQ-EX-PL-F001-R02 publicada por Ana", "2 revisões de Arquitetura publicadas por Ana"],
  ] satisfies [TipoDeAviso, string, string][])("%s", (tipo, um, dois) => {
    expect(texto(tipo, {})).toBe(um);
    expect(texto(tipo, {}, {})).toBe(dois);
  });

  it("revisão substituída diz qual foi baixada e, para a equipe, também a aprovação", () => {
    expect(texto("REVISAO_SUBSTITUIDA", { baixada: "R01" })).toBe(
      "A R01 que você baixou foi substituída por RIA-ARQ-EX-PL-F001-R02, de Ana",
    );
    expect(texto("REVISAO_SUBSTITUIDA", { baixada: "R01", pedidoAprovado: true })).toBe(
      "Ana aprovou o pedido de RIA-ARQ-EX-PL-F001-R02, que substitui a R01 que você baixou",
    );
    expect(texto("REVISAO_SUBSTITUIDA", { baixada: "R01" }, { baixada: "R00" })).toBe(
      "2 revisões de Arquitetura que você baixou foram substituídas por Ana",
    );
    expect(texto("REVISAO_SUBSTITUIDA", { baixada: "R01", pedidoAprovado: true }, { baixada: "R00", pedidoAprovado: true })).toBe(
      "2 revisões de Arquitetura que você baixou foram substituídas por Ana, com 2 pedidos aprovados",
    );
    expect(texto("REVISAO_SUBSTITUIDA", { baixada: "R01", pedidoAprovado: true }, { baixada: "R00" })).toBe(
      "2 revisões de Arquitetura que você baixou foram substituídas por Ana, com 1 pedido aprovado",
    );
  });

  it("indica as ressalvas da publicação", () => {
    expect(texto("REVISAO_PUBLICADA", { comRessalvas: true })).toBe("RIA-ARQ-EX-PL-F001-R02 publicada por Ana, com ressalvas");
    expect(texto("REVISAO_PUBLICADA", { comRessalvas: true }, {}, {})).toBe(
      "3 revisões de Arquitetura publicadas por Ana, 1 com ressalvas",
    );
    expect(texto("REVISAO_SUBSTITUIDA", { baixada: "R00", comRessalvas: true })).toBe(
      "A R00 que você baixou foi substituída por RIA-ARQ-EX-PL-F001-R02, de Ana, com ressalvas",
    );
    expect(texto("REVISAO_SUBSTITUIDA", { baixada: "R00", comRessalvas: true }, { baixada: "R01" })).toBe(
      "2 revisões de Arquitetura que você baixou foram substituídas por Ana, 1 com ressalvas",
    );
  });

  it("acesso a pasta cita a fase e a subpasta, se puder", () => {
    expect(texto("ACESSO_A_PASTA", {})).toBe("Ana liberou seu acesso a documentos de Arquitetura");
    expect(texto("ACESSO_A_PASTA", { lugar: { fase: "EXECUTIVO", pasta: null } })).toBe(
      "Ana liberou seu acesso a documentos de Arquitetura, em Executivo",
    );
    expect(texto("ACESSO_A_PASTA", { lugar: { fase: "EXECUTIVO", pasta: "Plantas" } })).toBe(
      "Ana liberou seu acesso a documentos de Arquitetura, em Executivo / Plantas",
    );
  });

  it.each([
    ["APONTAMENTO_ATRIBUIDO", "Ana atribuiu a você o apontamento “Cota”", "2 apontamentos de Arquitetura atribuídos a você por Ana"],
    ["PRAZO_ALTERADO", "Ana alterou o prazo do apontamento “Cota”", "Prazo do apontamento “Cota” alterado 2 vezes por Ana"],
    ["APONTAMENTO_COMENTADO", "Ana comentou no apontamento “Cota”", "2 comentários no apontamento “Cota”, de Ana"],
    ["APONTAMENTO_REABERTO", "Ana reabriu o apontamento “Cota”", "Apontamento “Cota” reaberto 2 vezes por Ana"],
    ["APONTAMENTO_RESOLVIDO", "Ana resolveu o apontamento “Cota”", "Apontamento “Cota” resolvido 2 vezes por Ana"],
    ["APONTAMENTO_ENCERRADO", "Ana encerrou o apontamento “Cota”", "Apontamento “Cota” encerrado 2 vezes por Ana"],
  ] satisfies [TipoDeAviso, string, string][])("%s", (tipo, um, dois) => {
    expect(texto(tipo, { apontamento: "Cota" })).toBe(um);
    expect(texto(tipo, { apontamento: "Cota" }, { apontamento: "Cota" })).toBe(dois);
  });

  it("comentários de mais de uma pessoa citam todas, sem repetir", () => {
    expect(
      texto("APONTAMENTO_COMENTADO", { apontamento: "Cota" }, { apontamento: "Cota", quem: "Edu" }, { apontamento: "Cota" }),
    ).toBe("3 comentários no apontamento “Cota”, de Ana e Edu");
  });

  it("todo tipo tem texto", () => {
    for (const tipo of TIPOS_DE_AVISO) {
      for (const fatos of [[{}], [{}, {}]]) expect(texto(tipo, ...fatos), tipo).toMatch(/Ana/);
    }
  });
});

describe("o que a pessoa ainda pode ver", () => {
  const escopo = (quem: Membro, liberacoes: LiberacaoPasta[] = [], adminGeral = false) =>
    escopoDeAvisos(
      { usuario: { id: quem.usuarioId, adminGeral }, projetoId: "p1", membro: quem },
      { ...dados().visibilidade, liberacoes },
      AGORA,
    );
  const [rafael, , ana, , edu, , obra] = MEMBROS;

  it("só quem coordena recebe pedidos; versões internas, também a equipe", () => {
    expect(escopo(rafael)).toMatchObject({ decide: true, comVersoesInternas: ["arq", "est", "pai"] });
    expect(escopo(ana)).toMatchObject({ decide: false, comVersoesInternas: ["arq"], daEquipe: ["arq"] });
    expect(escopo(obra, [], true)).toMatchObject({ decide: false, comVersoesInternas: [], daEquipe: [] });
  });

  it("só as liberações válidas e dirigidas à pessoa, hoje", () => {
    const liberacoes = [
      liberacao({ id: "minha" }),
      liberacao({ id: "da-equipe", para: { tipo: "EQUIPE", id: "eq-est" } }),
      liberacao({ id: "de-outro", para: { tipo: "MEMBRO", id: "m-davi" } }),
      liberacao({ id: "vencida", validoAte: AGORA }),
      liberacao({ id: "encerrada", encerradaEm: AGORA }),
    ];
    expect(escopo(edu, liberacoes).liberacoes).toEqual(["minha", "da-equipe"]);
  });
});

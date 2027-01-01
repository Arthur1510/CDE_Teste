import type { ApontamentoDeProjeto, StatusDoApontamento } from "./apontamento";
import type { EstadoDaRevisao } from "./documento";
import type { EventoAuditavel } from "./eventos";
import { descreverFase, type Fase } from "./fase";
import { liberacaoParaOMembro, situacaoDaLiberacao } from "./liberacao-pasta";
import type { Membro } from "./membro";
import { podeDecidir, podeEnviar, podeVerVersoesInternas, vinculoAtivo, type AcessoAoProjeto } from "./policies";
import {
  escopoDeApontamentos,
  escopoDeVisibilidade,
  podeVer,
  podeVerApontamento,
  type DadosDaVisibilidade,
  type EscopoDeApontamentos,
  type EscopoDeVisibilidade,
  type LocalDoDocumento,
} from "./visibilidade";

export const TIPOS_DE_AVISO = [
  "PEDIDO_DE_APROVACAO",
  "REVISAO_SUBSTITUIDA",
  "PEDIDO_APROVADO",
  "REVISAO_COMPARTILHADA",
  "PEDIDO_DEVOLVIDO",
  "REVISAO_PUBLICADA",
  "ACESSO_A_PASTA",
  "APONTAMENTO_ATRIBUIDO",
  "PRAZO_ALTERADO",
  "APONTAMENTO_COMENTADO",
  "APONTAMENTO_REABERTO",
  "APONTAMENTO_RESOLVIDO",
  "APONTAMENTO_ENCERRADO",
] as const;
export type TipoDeAviso = (typeof TIPOS_DE_AVISO)[number];

/** Só referências: código, título e motivo são lidos na hora, com o escopo de quem olha. */
export interface AlvosDoAviso {
  readonly disciplinaId: string;
  readonly documentoId: string | null;
  readonly revisaoId: string | null;
  /** Na revisão substituída, diz que ela foi compartilhada, e não publicada. */
  readonly submissaoId: string | null;
  readonly apontamentoId: string | null;
  readonly liberacaoId: string | null;
  readonly revisaoBaixadaId: string | null;
}

export interface AvisoDevido extends AlvosDoAviso {
  readonly projetoId: string;
  readonly membroId: string;
  readonly tipo: TipoDeAviso;
  readonly atorUsuarioId: string;
  readonly ocorridoEm: Date;
}

export interface RevisaoBaixada {
  readonly revisaoId: string;
  readonly numero: number;
}

/** Como ficou depois da ação. */
export interface DadosDoEvento {
  readonly membros: readonly Membro[];
  readonly visibilidade: DadosDaVisibilidade;
  /** O do evento, se ele é sobre um documento. */
  readonly documento: LocalDoDocumento | null;
  /** O do evento, se ele é sobre um apontamento. */
  readonly apontamento: ApontamentoDeProjeto | null;
  /** Por `usuarioId`, a última revisão do documento que cada pessoa baixou. */
  readonly ultimasBaixadas: ReadonlyMap<string, RevisaoBaixada>;
}

interface Candidato {
  readonly membro: Membro;
  readonly acesso: AcessoAoProjeto;
  readonly escopo: EscopoDeVisibilidade;
}

/** Uma linha da tabela "Quem é avisado" da spec. */
interface Linha {
  readonly tipo: TipoDeAviso;
  readonly para: (candidato: Candidato, dados: DadosDoEvento) => boolean;
  readonly comBaixada?: true;
}

type AssuntoDoEvento =
  | {
      readonly tipo: "REVISAO";
      readonly documentoId: string;
      readonly revisaoId: string;
      readonly submissaoId: string | null;
      /** O estado em que a ação deixou a revisão. */
      readonly estado: EstadoDaRevisao;
    }
  | { readonly tipo: "APONTAMENTO"; readonly apontamentoId: string }
  | { readonly tipo: "LIBERACAO"; readonly liberacaoId: string; readonly disciplinaId: string };

interface RegraDoEvento {
  readonly assunto: AssuntoDoEvento;
  /** Em ordem de prioridade: cada pessoa recebe só a primeira que servir. */
  readonly linhas: readonly Linha[];
}

const daEquipe: Linha["para"] = ({ acesso }, { documento, visibilidade }) => {
  const disciplina = visibilidade.disciplinasDoProjeto.find(({ id }) => id === documento?.disciplinaId);
  return disciplina !== undefined && podeEnviar(acesso, { ...disciplina, projetoId: acesso.projetoId });
};

const coordenacao: Linha["para"] = ({ acesso }) => podeDecidir(acesso);

const todos: Linha["para"] = () => true;

const autorOuResponsavel: Linha["para"] = ({ membro }, { apontamento }) =>
  apontamento !== null && [apontamento.autorId, apontamento.responsavelId].includes(membro.usuarioId);

const pessoa =
  (usuarioId: string): Linha["para"] =>
  ({ membro }) =>
    membro.usuarioId === usuarioId;

/** `antes`: o estado de que a revisão saiu. Quem já a via nele já tinha sido avisado dela. */
const substituiABaixada =
  (numero: number, antes: EstadoDaRevisao): Linha["para"] =>
  ({ membro, escopo }, { documento, ultimasBaixadas }) => {
    const baixada = ultimasBaixadas.get(membro.usuarioId);
    if (!baixada || baixada.numero >= numero || documento === null) return false;
    // Em WIP, ela não valia para ninguém, nem para a equipe que a via.
    return antes === "WIP" || !podeVer(escopo, documento, { estado: antes });
  };

const doPedido = (
  evento: Extract<EventoAuditavel, { readonly depois: { readonly submissaoId: string } }>,
  estado: EstadoDaRevisao,
): AssuntoDoEvento => ({
  tipo: "REVISAO",
  documentoId: evento.alvo.id,
  revisaoId: evento.depois.revisaoId,
  submissaoId: evento.depois.submissaoId,
  estado,
});

const doApontamento = (
  evento: Extract<EventoAuditavel, { readonly alvo: { readonly tipo: "APONTAMENTO" } }>,
  linhas: readonly Linha[],
): RegraDoEvento | null =>
  linhas.length === 0 ? null : { assunto: { tipo: "APONTAMENTO", apontamentoId: evento.alvo.id }, linhas };

type MudancaDeResponsavel = { readonly responsavelId: string };
const atribuicao = (antes: MudancaDeResponsavel | null, depois: MudancaDeResponsavel): Linha[] =>
  antes?.responsavelId === depois.responsavelId
    ? []
    : [{ tipo: "APONTAMENTO_ATRIBUIDO", para: pessoa(depois.responsavelId) }];

const AVISO_DO_STATUS: Readonly<Partial<Record<StatusDoApontamento, TipoDeAviso>>> = {
  RESOLVIDO: "APONTAMENTO_RESOLVIDO",
  ENCERRADO: "APONTAMENTO_ENCERRADO",
};

type Regra<T extends EventoAuditavel["tipo"]> = (
  evento: Extract<EventoAuditavel, { readonly tipo: T }>,
) => RegraDoEvento | null;

/** A tabela da spec. Nula: o evento nunca avisa ninguém. Um tipo de evento sem regra não compila. */
const REGRAS: { readonly [T in EventoAuditavel["tipo"]]: Regra<T> | null } = {
  APROVACAO_PEDIDA: (evento) => ({
    assunto: doPedido(evento, "WIP"),
    linhas: [{ tipo: "PEDIDO_DE_APROVACAO", para: coordenacao }],
  }),
  REVISAO_COMPARTILHADA: (evento) => ({
    assunto: doPedido(evento, "COMPARTILHADO"),
    linhas: [
      { tipo: "REVISAO_SUBSTITUIDA", para: substituiABaixada(evento.depois.numero, "WIP"), comBaixada: true },
      { tipo: "PEDIDO_APROVADO", para: daEquipe },
      { tipo: "REVISAO_COMPARTILHADA", para: todos },
    ],
  }),
  PEDIDO_DEVOLVIDO: (evento) => ({
    assunto: doPedido(evento, "WIP"),
    linhas: [{ tipo: "PEDIDO_DEVOLVIDO", para: daEquipe }],
  }),
  REVISAO_PUBLICADA: ({ alvo, depois }) => ({
    assunto: {
      tipo: "REVISAO",
      documentoId: alvo.id,
      revisaoId: depois.revisaoId,
      submissaoId: null,
      estado: "PUBLICADO",
    },
    linhas: [
      { tipo: "REVISAO_SUBSTITUIDA", para: substituiABaixada(depois.numero, "COMPARTILHADO"), comBaixada: true },
      { tipo: "REVISAO_PUBLICADA", para: todos },
    ],
  }),
  ACESSO_LIBERADO: ({ alvo, depois }) => ({
    assunto: { tipo: "LIBERACAO", liberacaoId: alvo.id, disciplinaId: depois.disciplinaId },
    linhas: [
      {
        tipo: "ACESSO_A_PASTA",
        para: ({ membro }) => depois.para.id === (depois.para.tipo === "EQUIPE" ? membro.equipeId : membro.id),
      },
    ],
  }),
  APONTAMENTO_CRIADO: (evento) => doApontamento(evento, atribuicao(null, evento.depois)),
  APONTAMENTO_ATUALIZADO: (evento) =>
    doApontamento(evento, [
      ...atribuicao(evento.antes, evento.depois),
      ...(evento.antes.prazo === evento.depois.prazo
        ? []
        : [{ tipo: "PRAZO_ALTERADO" as const, para: autorOuResponsavel }]),
    ]),
  APONTAMENTO_VISIBILIDADE_ALTERADA: (evento) => doApontamento(evento, atribuicao(evento.antes, evento.depois)),
  APONTAMENTO_STATUS_ALTERADO: (evento) => {
    const tipo = AVISO_DO_STATUS[evento.depois.status];
    return doApontamento(evento, tipo ? [{ tipo, para: autorOuResponsavel }] : []);
  },
  APONTAMENTO_REABERTO: (evento) =>
    doApontamento(evento, [{ tipo: "APONTAMENTO_REABERTO", para: autorOuResponsavel }]),
  APONTAMENTO_COMENTADO: (evento) =>
    doApontamento(evento, [{ tipo: "APONTAMENTO_COMENTADO", para: autorOuResponsavel }]),

  PROJETO_CRIADO: null,
  PROJETO_RENOMEADO: null,
  EQUIPE_CRIADA: null,
  EQUIPE_ALTERADA: null,
  EQUIPE_EXCLUIDA: null,
  CONVITE_CRIADO: null,
  CONVITE_RENOVADO: null,
  CONVITE_CANCELADO: null,
  CONVITE_ACEITO: null,
  MEMBRO_ALTERADO: null,
  MEMBRO_REMOVIDO: null,
  ADMINISTRADOR_CONCEDIDO: null,
  DISCIPLINA_CRIADA: null,
  DISCIPLINA_ALTERADA: null,
  DISCIPLINA_EXCLUIDA: null,
  PADRAO_DEFINIDO: null,
  ESTRUTURA_DEFINIDA: null,
  ARQUIVO_ENVIADO: null,
  ARQUIVO_BAIXADO: null,
  PRANCHA_ABERTA: null,
  DOCUMENTO_MOVIDO: null,
  PASTA_CRIADA: null,
  PASTA_RENOMEADA: null,
  PASTA_MOVIDA: null,
  PASTA_EXCLUIDA: null,
  ACESSO_REMOVIDO: null,
  FORMATOS_DEFINIDOS: null,
  REVISAO_ARQUIVADA: null,
  REVISAO_RETOMADA: null,
  PEDIDO_CANCELADO: null,
  APONTAMENTO_PRANCHA_VINCULADA: null,
  APONTAMENTO_IMAGEM_ANEXADA: null,
  APONTAMENTO_IMAGEM_REMOVIDA: null,
  APONTAMENTO_SEGUIU_FASE: null,
};

function regraDoEvento(evento: EventoAuditavel): RegraDoEvento | null {
  const regra = REGRAS[evento.tipo] as Regra<typeof evento.tipo> | null;
  return regra && regra(evento);
}

/** O que é preciso ler para saber quem avisar. Nulo: ninguém. */
export const assuntoDoEvento = (evento: EventoAuditavel): AssuntoDoEvento | null =>
  regraDoEvento(evento)?.assunto ?? null;

function podeVerOAssunto({ membro, escopo }: Candidato, assunto: AssuntoDoEvento, dados: DadosDoEvento): boolean {
  switch (assunto.tipo) {
    case "REVISAO":
      return dados.documento !== null && podeVer(escopo, dados.documento, assunto);
    case "APONTAMENTO":
      return (
        dados.apontamento !== null &&
        podeVerApontamento(escopoDeApontamentos(membro, dados.visibilidade.disciplinasDoProjeto), dados.apontamento)
      );
    case "LIBERACAO":
      return true;
  }
}

const SEM_ALVOS = {
  documentoId: null,
  revisaoId: null,
  submissaoId: null,
  apontamentoId: null,
  liberacaoId: null,
  revisaoBaixadaId: null,
} as const;

function alvosDo(assunto: AssuntoDoEvento, { documento, apontamento }: DadosDoEvento): AlvosDoAviso {
  switch (assunto.tipo) {
    case "REVISAO": {
      const { documentoId, revisaoId, submissaoId } = assunto;
      return { ...SEM_ALVOS, disciplinaId: documento!.disciplinaId, documentoId, revisaoId, submissaoId };
    }
    case "APONTAMENTO":
      return { ...SEM_ALVOS, disciplinaId: apontamento!.disciplinaId, apontamentoId: assunto.apontamentoId };
    case "LIBERACAO":
      return { ...SEM_ALVOS, disciplinaId: assunto.disciplinaId, liberacaoId: assunto.liberacaoId };
  }
}

/** No máximo um por pessoa, nunca para quem fez a ação nem para quem não pode ver o item depois dela. */
export function avisosDoEvento(evento: EventoAuditavel, dados: DadosDoEvento): AvisoDevido[] {
  const regra = regraDoEvento(evento);
  if (!regra || evento.projetoId === null) return [];
  const { projetoId, ator, ocorridoEm } = evento;
  const { assunto, linhas } = regra;

  return dados.membros.flatMap((membro): AvisoDevido[] => {
    if (membro.encerradoEm !== null || membro.usuarioId === ator.usuarioId) return [];
    const candidato: Candidato = {
      membro,
      acesso: { usuario: { id: membro.usuarioId, adminGeral: false }, projetoId, membro },
      escopo: escopoDeVisibilidade(membro, dados.visibilidade, ocorridoEm),
    };
    if (!podeVerOAssunto(candidato, assunto, dados)) return [];
    const linha = linhas.find(({ para }) => para(candidato, dados));
    if (!linha) return [];
    return [
      {
        projetoId,
        membroId: membro.id,
        tipo: linha.tipo,
        atorUsuarioId: ator.usuarioId,
        ocorridoEm,
        ...alvosDo(assunto, dados),
        ...(linha.comBaixada && { revisaoBaixadaId: dados.ultimasBaixadas.get(membro.usuarioId)!.revisaoId }),
      },
    ];
  });
}

export const JANELA_DO_GRUPO_EM_MINUTOS = 30;
const JANELA_DO_GRUPO = JANELA_DO_GRUPO_EM_MINUTOS * 60_000;

/** Um fato só entra em grupo com algum aviso entre estes instantes, sem incluí-los. */
export const janelaDoGrupo = (ocorridoEm: Date): { readonly de: Date; readonly ate: Date } => ({
  de: new Date(ocorridoEm.getTime() - JANELA_DO_GRUPO),
  ate: new Date(ocorridoEm.getTime() + JANELA_DO_GRUPO),
});

export interface GrupoDeAvisos extends Pick<
  AvisoDevido,
  "membroId" | "tipo" | "atorUsuarioId" | "disciplinaId" | "apontamentoId"
> {
  readonly grupo: string;
  readonly iniciadoEm: Date;
  /** Se ao menos um aviso dele já foi lido. */
  readonly lido: boolean;
}

export interface AvisoAgrupado extends AvisoDevido {
  readonly grupo: string;
}

type DadosDaChave = Omit<GrupoDeAvisos, "grupo" | "iniciadoEm" | "lido">;

const POR_AUTOR_E_DISCIPLINA = ({ atorUsuarioId, disciplinaId }: DadosDaChave) => `${atorUsuarioId} ${disciplinaId}`;
const POR_APONTAMENTO = ({ apontamentoId }: DadosDaChave) => `${apontamentoId}`;

/** Nula: cada fato é um aviso à parte. */
const CHAVES: Readonly<Record<TipoDeAviso, ((aviso: DadosDaChave) => string) | null>> = {
  PEDIDO_DE_APROVACAO: POR_AUTOR_E_DISCIPLINA,
  REVISAO_SUBSTITUIDA: POR_AUTOR_E_DISCIPLINA,
  PEDIDO_APROVADO: POR_AUTOR_E_DISCIPLINA,
  REVISAO_COMPARTILHADA: POR_AUTOR_E_DISCIPLINA,
  PEDIDO_DEVOLVIDO: POR_AUTOR_E_DISCIPLINA,
  REVISAO_PUBLICADA: POR_AUTOR_E_DISCIPLINA,
  ACESSO_A_PASTA: null,
  APONTAMENTO_ATRIBUIDO: POR_AUTOR_E_DISCIPLINA,
  PRAZO_ALTERADO: POR_APONTAMENTO,
  APONTAMENTO_COMENTADO: POR_APONTAMENTO,
  APONTAMENTO_REABERTO: POR_APONTAMENTO,
  APONTAMENTO_RESOLVIDO: POR_APONTAMENTO,
  APONTAMENTO_ENCERRADO: POR_APONTAMENTO,
};

const chaveDoGrupo = (aviso: DadosDaChave): string | null => {
  const chave = CHAVES[aviso.tipo];
  return chave && `${aviso.membroId} ${aviso.tipo} ${chave(aviso)}`;
};

// Nos dois sentidos: a requisição que começou antes pode gravar depois, por esperar a trava do projeto.
const naMesmaJanela = (um: Date, outro: Date) => Math.abs(um.getTime() - outro.getTime()) < JANELA_DO_GRUPO;

/** `existentes`: os gravados das mesmas pessoas com algum aviso não lido em `janelaDoGrupo`. */
export function agruparAvisos(
  avisos: readonly AvisoDevido[],
  existentes: readonly GrupoDeAvisos[],
): AvisoAgrupado[] {
  const abertos = existentes
    .filter(({ lido }) => !lido)
    .map(({ grupo, iniciadoEm, ...dados }) => ({ grupo, iniciadoEm, chave: chaveDoGrupo(dados) }));
  return avisos.map((aviso) => {
    const chave = chaveDoGrupo(aviso);
    const aberto = abertos.find(
      (grupo) => chave !== null && grupo.chave === chave && naMesmaJanela(aviso.ocorridoEm, grupo.iniciadoEm),
    );
    if (aberto) return { ...aviso, grupo: aberto.grupo };
    const grupo = crypto.randomUUID();
    abertos.push({ grupo, iniciadoEm: aviso.ocorridoEm, chave });
    return { ...aviso, grupo };
  });
}

/** Só dados, para o repositório traduzir para SQL (ADR-004). O que cada pessoa ainda pode ver dos seus avisos. */
export interface EscopoDeAvisos {
  readonly membroId: string;
  readonly documentos: EscopoDeVisibilidade;
  readonly apontamentos: EscopoDeApontamentos;
  /** Pedidos esperando decisão. */
  readonly decide: boolean;
  /** Disciplinas em que a pessoa `podeVerVersoesInternas`: aprovações e devoluções. */
  readonly comVersoesInternas: readonly string[];
  /** Disciplinas da equipe dela: só ali a revisão substituída diz também que o pedido foi aprovado. */
  readonly daEquipe: readonly string[];
  /** As que ainda valem para ela. */
  readonly liberacoes: readonly string[];
}

/** Só para quem tem vínculo ativo: os avisos são do vínculo, e não da conta. */
export function escopoDeAvisos(acesso: AcessoAoProjeto, dados: DadosDaVisibilidade, agora: Date): EscopoDeAvisos {
  const membro = vinculoAtivo(acesso)!;
  const { projetoId } = acesso;
  const disciplinas = dados.disciplinasDoProjeto.map(({ id, equipeId }) => ({ id, equipeId, projetoId }));
  const idsDas = (pode: typeof podeEnviar) =>
    disciplinas.filter((disciplina) => pode(acesso, disciplina)).map(({ id }) => id);
  return {
    membroId: membro.id,
    documentos: escopoDeVisibilidade(membro, dados, agora),
    apontamentos: escopoDeApontamentos(membro, dados.disciplinasDoProjeto),
    decide: podeDecidir(acesso),
    comVersoesInternas: idsDas(podeVerVersoesInternas),
    daEquipe: idsDas(podeEnviar),
    liberacoes: dados.liberacoes
      .filter(
        (liberacao) => liberacaoParaOMembro(liberacao, membro) && situacaoDaLiberacao(liberacao, agora) === "VALIDA",
      )
      .map(({ id }) => id),
  };
}

/** Um item do aviso, já sem o que a pessoa não pode ver. */
export interface FatoDoAviso {
  readonly quem: string;
  /** Como `RIA-ARQ-EX-PL-F001-R02`. */
  readonly revisao: string | null;
  /** Como `R01`. */
  readonly baixada: string | null;
  readonly pedidoAprovado: boolean;
  readonly comRessalvas: boolean;
  /** O título. */
  readonly apontamento: string | null;
  /** Nulo: só a disciplina. */
  readonly lugar: { readonly fase: Fase; readonly pasta: string | null } | null;
}

interface TextoDoTipo {
  readonly um: (fato: FatoDoAviso, dados: { readonly disciplina: string }) => string;
  readonly varios: (dados: {
    readonly total: number;
    readonly disciplina: string;
    readonly quem: string;
    readonly fatos: readonly FatoDoAviso[];
  }) => string;
}

const EM_LISTA = new Intl.ListFormat("pt-BR", { type: "conjunction" });

const quantos = (fatos: readonly FatoDoAviso[], marca: "comRessalvas" | "pedidoAprovado") =>
  fatos.filter((fato) => fato[marca]).length;

const ressalvasDe = (fatos: readonly FatoDoAviso[]) => {
  const total = quantos(fatos, "comRessalvas");
  return total === 0 ? "" : `, ${total} com ressalvas`;
};
const comRessalvas = (fato: FatoDoAviso) => (fato.comRessalvas ? ", com ressalvas" : "");

const aprovadosDe = (fatos: readonly FatoDoAviso[]) => {
  const total = quantos(fatos, "pedidoAprovado");
  if (total === 0) return "";
  return total === 1 ? ", com 1 pedido aprovado" : `, com ${total} pedidos aprovados`;
};

const noApontamento = (fatos: readonly FatoDoAviso[]) => `“${fatos[0].apontamento}”`;

const TEXTOS: Readonly<Record<TipoDeAviso, TextoDoTipo>> = {
  PEDIDO_DE_APROVACAO: {
    um: ({ quem, revisao }) => `${quem} pediu a aprovação de ${revisao}`,
    varios: ({ quem, total, disciplina }) => `${quem} pediu a aprovação de ${total} revisões de ${disciplina}`,
  },
  REVISAO_SUBSTITUIDA: {
    um: (fato) =>
      fato.pedidoAprovado
        ? `${fato.quem} aprovou o pedido de ${fato.revisao}, que substitui a ${fato.baixada} que você baixou`
        : `A ${fato.baixada} que você baixou foi substituída por ${fato.revisao}, de ${fato.quem}${comRessalvas(fato)}`,
    varios: ({ quem, total, disciplina, fatos }) =>
      `${total} revisões de ${disciplina} que você baixou foram substituídas por ${quem}${aprovadosDe(fatos)}${ressalvasDe(fatos)}`,
  },
  PEDIDO_APROVADO: {
    um: ({ quem, revisao }) => `${quem} aprovou o pedido de ${revisao}`,
    varios: ({ quem, total, disciplina }) => `${quem} aprovou ${total} pedidos de ${disciplina}`,
  },
  REVISAO_COMPARTILHADA: {
    um: ({ quem, revisao }) => `${revisao} compartilhada por ${quem}`,
    varios: ({ quem, total, disciplina }) => `${total} revisões de ${disciplina} compartilhadas por ${quem}`,
  },
  PEDIDO_DEVOLVIDO: {
    um: ({ quem, revisao }) => `${quem} devolveu o pedido de ${revisao}`,
    varios: ({ quem, total, disciplina }) => `${quem} devolveu ${total} pedidos de ${disciplina}`,
  },
  REVISAO_PUBLICADA: {
    um: (fato) => `${fato.revisao} publicada por ${fato.quem}${comRessalvas(fato)}`,
    varios: ({ quem, total, disciplina, fatos }) =>
      `${total} revisões de ${disciplina} publicadas por ${quem}${ressalvasDe(fatos)}`,
  },
  ACESSO_A_PASTA: {
    um: ({ quem, lugar }, { disciplina }) => {
      const onde = lugar && [descreverFase(lugar.fase).nome, ...(lugar.pasta === null ? [] : [lugar.pasta])].join(" / ");
      return `${quem} liberou seu acesso a documentos de ${disciplina}${onde ? `, em ${onde}` : ""}`;
    },
    varios: ({ quem, total, disciplina }) => `${quem} liberou ${total} acessos a documentos de ${disciplina}`,
  },
  APONTAMENTO_ATRIBUIDO: {
    um: ({ quem, apontamento }) => `${quem} atribuiu a você o apontamento “${apontamento}”`,
    varios: ({ quem, total, disciplina }) => `${total} apontamentos de ${disciplina} atribuídos a você por ${quem}`,
  },
  PRAZO_ALTERADO: {
    um: ({ quem, apontamento }) => `${quem} alterou o prazo do apontamento “${apontamento}”`,
    varios: ({ quem, total, fatos }) => `Prazo do apontamento ${noApontamento(fatos)} alterado ${total} vezes por ${quem}`,
  },
  APONTAMENTO_COMENTADO: {
    um: ({ quem, apontamento }) => `${quem} comentou no apontamento “${apontamento}”`,
    varios: ({ quem, total, fatos }) => `${total} comentários no apontamento ${noApontamento(fatos)}, de ${quem}`,
  },
  APONTAMENTO_REABERTO: {
    um: ({ quem, apontamento }) => `${quem} reabriu o apontamento “${apontamento}”`,
    varios: ({ quem, total, fatos }) => `Apontamento ${noApontamento(fatos)} reaberto ${total} vezes por ${quem}`,
  },
  APONTAMENTO_RESOLVIDO: {
    um: ({ quem, apontamento }) => `${quem} resolveu o apontamento “${apontamento}”`,
    varios: ({ quem, total, fatos }) => `Apontamento ${noApontamento(fatos)} resolvido ${total} vezes por ${quem}`,
  },
  APONTAMENTO_ENCERRADO: {
    um: ({ quem, apontamento }) => `${quem} encerrou o apontamento “${apontamento}”`,
    varios: ({ quem, total, fatos }) => `Apontamento ${noApontamento(fatos)} encerrado ${total} vezes por ${quem}`,
  },
};

/** `fatos`: os itens do grupo que a pessoa ainda vê, ao menos um. */
export function textoDoAviso({
  tipo,
  disciplina,
  fatos,
}: {
  readonly tipo: TipoDeAviso;
  /** O nome. */
  readonly disciplina: string;
  readonly fatos: readonly FatoDoAviso[];
}): string {
  if (fatos.length === 1) return TEXTOS[tipo].um(fatos[0], { disciplina });
  const quem = EM_LISTA.format(new Set(fatos.map((fato) => fato.quem)));
  return TEXTOS[tipo].varios({ total: fatos.length, disciplina, quem, fatos });
}

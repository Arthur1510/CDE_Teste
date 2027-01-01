import {
  descreverStatusDoApontamento,
  descreverVisibilidadeDoApontamento,
  type VisibilidadeDoApontamento,
} from "./apontamento";
import { inicioDoPeriodo } from "./dia";
import type { EventoAuditavel } from "./eventos";
import { descreverFase, type Fase } from "./fase";
import { descreverFormato, type Formato } from "./formato";
import { descreverPapel, type Funcao } from "./membro";
import { codigoDaRevisao } from "./padrao-nomenclatura";

/** Todo evento auditável que pertence a um projeto. */
export type EventoDoProjeto = Extract<EventoAuditavel, { readonly projetoId: string }>;
export type TipoDeEventoDoProjeto = EventoDoProjeto["tipo"];

export const GRUPOS_DA_AUDITORIA = [
  "DOCUMENTOS",
  "APROVACOES",
  "APONTAMENTOS",
  "DOWNLOADS_E_ABERTURAS",
  "PASTAS_E_ACESSOS",
  "PESSOAS",
  "CONFIGURACAO",
] as const;
export type GrupoDaAuditoria = (typeof GRUPOS_DA_AUDITORIA)[number];

export interface DescricaoDoGrupo {
  readonly valor: GrupoDaAuditoria;
  readonly nome: string;
  /** Como aparece em `?grupo=` na URL. */
  readonly slug: string;
}

const DESCRICOES_DE_GRUPO: Readonly<Record<GrupoDaAuditoria, Omit<DescricaoDoGrupo, "valor">>> = {
  DOCUMENTOS: { nome: "Documentos", slug: "documentos" },
  APROVACOES: { nome: "Aprovações", slug: "aprovacoes" },
  APONTAMENTOS: { nome: "Apontamentos", slug: "apontamentos" },
  DOWNLOADS_E_ABERTURAS: { nome: "Downloads e aberturas", slug: "downloads" },
  PASTAS_E_ACESSOS: { nome: "Pastas e acessos", slug: "pastas" },
  PESSOAS: { nome: "Pessoas", slug: "pessoas" },
  CONFIGURACAO: { nome: "Configuração", slug: "configuracao" },
};

export const descreverGrupo = (grupo: GrupoDaAuditoria): DescricaoDoGrupo => ({
  valor: grupo,
  ...DESCRICOES_DE_GRUPO[grupo],
});

export const OPCOES_DE_GRUPO: readonly DescricaoDoGrupo[] = GRUPOS_DA_AUDITORIA.map(descreverGrupo);

export const lerGrupoDaUrl = (valor: string | undefined): GrupoDaAuditoria | null =>
  OPCOES_DE_GRUPO.find(({ slug }) => slug === valor)?.valor ?? null;

export const PERIODOS_DA_AUDITORIA = [7, 30, 90, "TUDO"] as const;
export type PeriodoDaAuditoria = (typeof PERIODOS_DA_AUDITORIA)[number];
export const PERIODO_PADRAO_DA_AUDITORIA: PeriodoDaAuditoria = 30;

export interface DescricaoDoPeriodo {
  readonly valor: PeriodoDaAuditoria;
  readonly nome: string;
  readonly slug: string;
}

export const OPCOES_DE_PERIODO: readonly DescricaoDoPeriodo[] = [
  { valor: 7, nome: "Últimos 7 dias", slug: "7" },
  { valor: 30, nome: "Últimos 30 dias", slug: "30" },
  { valor: 90, nome: "Últimos 90 dias", slug: "90" },
  { valor: "TUDO", nome: "Todo o histórico", slug: "tudo" },
];

export const descreverPeriodo = (periodo: PeriodoDaAuditoria): DescricaoDoPeriodo =>
  OPCOES_DE_PERIODO.find(({ valor }) => valor === periodo)!;

export const lerPeriodoDaUrl = (valor: string | undefined): PeriodoDaAuditoria =>
  OPCOES_DE_PERIODO.find(({ slug }) => slug === valor)?.valor ?? PERIODO_PADRAO_DA_AUDITORIA;

/** Nulo quando o período é todo o histórico. */
export const desdeDoPeriodo = (agora: Date, periodo: PeriodoDaAuditoria): Date | null =>
  periodo === "TUDO" ? null : inicioDoPeriodo(agora, periodo);

export interface NomesParaAuditoria {
  readonly usuarios: ReadonlyMap<string, string>;
  /** Por `membroId`: nome da pessoa, também de quem já saiu. */
  readonly membros: ReadonlyMap<string, string>;
  /** Por `equipeId`, também das excluídas. */
  readonly equipes: ReadonlyMap<string, string>;
  /** Por `disciplinaId`, também das excluídas. */
  readonly disciplinas: ReadonlyMap<string, { readonly codigo: string; readonly nome: string }>;
  /** Por `pastaId`, também das excluídas ou removidas com a disciplina/fase. */
  readonly pastas: ReadonlyMap<string, string>;
  /** Por `documentoId`: código da revisão mais recente. */
  readonly documentos: ReadonlyMap<string, string>;
  /** Por `apontamentoId`: título atual do apontamento. */
  readonly apontamentos?: ReadonlyMap<string, string>;
}

export interface IdsParaAuditoria {
  readonly usuarios: readonly string[];
  readonly membros: readonly string[];
  readonly equipes: readonly string[];
  readonly disciplinas: readonly string[];
  readonly pastas: readonly string[];
  readonly documentos: readonly string[];
  readonly apontamentos: readonly string[];
}

export interface EventoDescritoNaAuditoria {
  readonly grupo: GrupoDaAuditoria;
  readonly acao: string;
  readonly alvo: string;
  /** Código de documento ou nome de arquivo: exibido em fonte monoespaçada. */
  readonly alvoEmCodigo?: boolean;
  /** Motivo da devolução, ressalvas da publicação, o que mudou ou motivo da retomada. */
  readonly detalhe?: { readonly rotulo: string; readonly texto: string };
  /** Quem decidiu tinha pedido a aprovação ou enviado algum arquivo da versão. */
  readonly conteudoProprio?: boolean;
}

const codigoDa = (codigo: string, numero: number) => `${codigo}-${codigoDaRevisao(numero)}`;

const nomeDoArquivo = (codigo: string, numero: number, formato: Formato) =>
  `${codigoDa(codigo, numero)}.${descreverFormato(formato).extensao}`;

const descreverFuncao = (funcao: Funcao, nomes: NomesParaAuditoria): string => {
  const papel = descreverPapel(funcao.papel).nome;
  if (funcao.papel !== "PROJETISTA") return papel;
  const equipe = nomes.equipes.get(funcao.equipeId);
  return equipe ? `${papel} · ${equipe}` : papel;
};

const caminhoDaPasta = (
  disciplinaId: string,
  fase: Fase | null,
  pastaNome: string | null,
  nomes: NomesParaAuditoria,
): string => {
  const disciplina = nomes.disciplinas.get(disciplinaId);
  const partes = [
    disciplina?.nome ?? disciplina?.codigo ?? null,
    fase ? descreverFase(fase).nome : null,
    pastaNome,
  ].filter((parte): parte is string => Boolean(parte));
  return partes.length > 0 ? partes.join(" / ") : "Pasta";
};

const destinoDaLiberacao = (
  para: { readonly tipo: "EQUIPE" | "MEMBRO"; readonly id: string },
  nomes: NomesParaAuditoria,
): string => {
  if (para.tipo === "EQUIPE") {
    const equipe = nomes.equipes.get(para.id);
    if (!equipe) return "Equipe";
    return /^equipe\b/i.test(equipe) ? equipe : `Equipe ${equipe}`;
  }
  return nomes.membros.get(para.id) ?? "Membro";
};

const lugarDaPasta = (pastaId: string | null, nomes: NomesParaAuditoria): string =>
  pastaId === null ? "Solto na fase" : (nomes.pastas.get(pastaId) ?? "Subpasta");

const tituloDoApontamento = (apontamentoId: string, tituloNoEvento: string, nomes: NomesParaAuditoria): string =>
  nomes.apontamentos?.get(apontamentoId) ?? tituloNoEvento;

const textoDaVisibilidade = (
  visibilidade: VisibilidadeDoApontamento,
  equipesVisiveisIds: readonly string[],
  nomes: NomesParaAuditoria,
): string => {
  if (visibilidade !== "EQUIPES_SELECIONADAS") return descreverVisibilidadeDoApontamento(visibilidade).nome;
  const rotulos = equipesVisiveisIds.map((id) => nomes.equipes.get(id) ?? "Equipe");
  return rotulos.length > 0 ? `Equipes escolhidas (${rotulos.join(", ")})` : "Equipes escolhidas";
};

type DescritorDeEvento<T extends TipoDeEventoDoProjeto> = {
  readonly grupo: GrupoDaAuditoria;
  readonly descrever: (
    evento: Extract<EventoDoProjeto, { readonly tipo: T }>,
    nomes: NomesParaAuditoria,
  ) => Omit<EventoDescritoNaAuditoria, "grupo">;
};

/**
 * Exaustivo pelo tipo de evento: qualquer evento novo de projeto adicionado a `EventoAuditavel` sem grupo e descrição
 * aqui não compila.
 */
export const DESCRICOES_DE_EVENTO: { readonly [T in TipoDeEventoDoProjeto]: DescritorDeEvento<T> } = {
  PROJETO_CRIADO: {
    grupo: "CONFIGURACAO",
    descrever: ({ depois }) => ({
      acao: "Criou o projeto",
      alvo: `${depois.codigo} · ${depois.nome}`,
    }),
  },
  PROJETO_RENOMEADO: {
    grupo: "CONFIGURACAO",
    descrever: ({ antes, depois }) => ({
      acao: "Renomeou o projeto",
      alvo: `${antes.nome} → ${depois.nome}`,
    }),
  },
  DISCIPLINA_CRIADA: {
    grupo: "CONFIGURACAO",
    descrever: ({ depois }) => ({
      acao: "Cadastrou disciplina",
      alvo: `${depois.codigo} · ${depois.nome}`,
    }),
  },
  DISCIPLINA_ALTERADA: {
    grupo: "CONFIGURACAO",
    descrever: ({ depois }) => ({
      acao: "Alterou disciplina",
      alvo: `${depois.codigo} · ${depois.nome}`,
    }),
  },
  DISCIPLINA_EXCLUIDA: {
    grupo: "CONFIGURACAO",
    descrever: ({ antes }) => ({
      acao: "Excluiu disciplina",
      alvo: `${antes.codigo} · ${antes.nome}`,
    }),
  },
  PADRAO_DEFINIDO: {
    grupo: "CONFIGURACAO",
    descrever: ({ depois }) => ({
      acao: "Alterou a nomenclatura",
      alvo: `Versão ${depois.versao}`,
    }),
  },
  ESTRUTURA_DEFINIDA: {
    grupo: "CONFIGURACAO",
    descrever: ({ depois }) => ({
      acao: "Alterou a estrutura de pastas",
      alvo: `Versão ${depois.versao}`,
    }),
  },
  FORMATOS_DEFINIDOS: {
    grupo: "CONFIGURACAO",
    descrever: ({ depois }) => ({
      acao: "Alterou os formatos aceitos",
      alvo: depois.formatosAceitos.join(", "),
    }),
  },

  EQUIPE_CRIADA: {
    grupo: "PESSOAS",
    descrever: ({ depois }) => ({
      acao: "Criou equipe",
      alvo: depois.nome,
    }),
  },
  EQUIPE_ALTERADA: {
    grupo: "PESSOAS",
    descrever: ({ antes, depois }) => ({
      acao: "Alterou equipe",
      alvo: antes.nome !== depois.nome ? `${antes.nome} → ${depois.nome}` : depois.nome,
    }),
  },
  EQUIPE_EXCLUIDA: {
    grupo: "PESSOAS",
    descrever: ({ antes }) => ({
      acao: "Excluiu equipe",
      alvo: antes.nome,
    }),
  },
  CONVITE_CRIADO: {
    grupo: "PESSOAS",
    descrever: ({ depois }, nomes) => ({
      acao: "Convidou",
      alvo: `${depois.email} · ${descreverFuncao(depois, nomes)}`,
    }),
  },
  CONVITE_RENOVADO: {
    grupo: "PESSOAS",
    descrever: ({ depois }) => ({
      acao: "Renovou convite",
      alvo: depois.email,
    }),
  },
  CONVITE_CANCELADO: {
    grupo: "PESSOAS",
    descrever: ({ depois }) => ({
      acao: "Cancelou convite",
      alvo: depois.email,
    }),
  },
  CONVITE_ACEITO: {
    grupo: "PESSOAS",
    descrever: ({ depois }, nomes) => ({
      acao: "Aceitou convite",
      alvo: `${depois.email} · ${descreverFuncao(depois, nomes)}`,
    }),
  },
  MEMBRO_ALTERADO: {
    grupo: "PESSOAS",
    descrever: ({ depois }, nomes) => ({
      acao: "Alterou membro",
      alvo: `${nomes.usuarios.get(depois.usuarioId) ?? "Membro"} · ${descreverFuncao(depois, nomes)}`,
    }),
  },
  MEMBRO_REMOVIDO: {
    grupo: "PESSOAS",
    descrever: ({ antes }, nomes) => ({
      acao: "Removeu membro",
      alvo: `${nomes.usuarios.get(antes.usuarioId) ?? "Membro"} · ${descreverFuncao(antes, nomes)}`,
    }),
  },

  PASTA_CRIADA: {
    grupo: "PASTAS_E_ACESSOS",
    descrever: ({ depois }, nomes) => ({
      acao: "Criou subpasta",
      alvo: caminhoDaPasta(depois.disciplinaId, depois.fase, depois.nome, nomes),
    }),
  },
  PASTA_RENOMEADA: {
    grupo: "PASTAS_E_ACESSOS",
    descrever: ({ antes, depois }, nomes) => ({
      acao: "Renomeou subpasta",
      alvo: `${caminhoDaPasta(depois.disciplinaId, depois.fase, antes.nome, nomes)} → ${depois.nome}`,
    }),
  },
  PASTA_MOVIDA: {
    grupo: "PASTAS_E_ACESSOS",
    descrever: ({ depois }, nomes) => ({
      acao: "Moveu subpasta",
      alvo: caminhoDaPasta(depois.disciplinaId, depois.fase, depois.nome, nomes),
    }),
  },
  PASTA_EXCLUIDA: {
    grupo: "PASTAS_E_ACESSOS",
    descrever: ({ antes }, nomes) => ({
      acao: "Excluiu subpasta",
      alvo: caminhoDaPasta(antes.disciplinaId, antes.fase, antes.nome, nomes),
    }),
  },
  ACESSO_LIBERADO: {
    grupo: "PASTAS_E_ACESSOS",
    descrever: ({ depois }, nomes) => {
      const pasta = depois.pastaId ? (nomes.pastas.get(depois.pastaId) ?? null) : null;
      return {
        acao: "Liberou acesso",
        alvo: `${caminhoDaPasta(depois.disciplinaId, depois.fase, pasta, nomes)} · ${destinoDaLiberacao(depois.para, nomes)}`,
      };
    },
  },
  ACESSO_REMOVIDO: {
    grupo: "PASTAS_E_ACESSOS",
    descrever: ({ antes }, nomes) => {
      const pasta = antes.pastaId ? (nomes.pastas.get(antes.pastaId) ?? null) : null;
      return {
        acao: "Removeu acesso",
        alvo: `${caminhoDaPasta(antes.disciplinaId, antes.fase, pasta, nomes)} · ${destinoDaLiberacao(antes.para, nomes)}`,
      };
    },
  },

  ARQUIVO_ENVIADO: {
    grupo: "DOCUMENTOS",
    descrever: ({ depois }) => ({
      acao: "Enviou arquivo",
      alvo: `${nomeDoArquivo(depois.codigo, depois.numero, depois.formato)} (v${depois.versaoInterna})`,
      alvoEmCodigo: true,
      ...(depois.oQueMudou && { detalhe: { rotulo: "O que mudou", texto: depois.oQueMudou } }),
    }),
  },
  DOCUMENTO_MOVIDO: {
    grupo: "DOCUMENTOS",
    descrever: ({ alvo, antes, depois }, nomes) => ({
      acao: "Moveu documento",
      alvo: `${nomes.documentos.get(alvo.id) ?? "Documento"} · ${lugarDaPasta(antes.pastaId, nomes)} → ${lugarDaPasta(depois.pastaId, nomes)}`,
    }),
  },
  REVISAO_ARQUIVADA: {
    grupo: "DOCUMENTOS",
    descrever: ({ depois }) => ({
      acao: "Arquivou revisão",
      alvo: `${codigoDa(depois.codigo, depois.numero)} (substituída pela ${codigoDaRevisao(depois.substituidaPor.numero)})`,
    }),
  },
  REVISAO_RETOMADA: {
    grupo: "DOCUMENTOS",
    descrever: ({ depois }) => ({
      acao: "Retomou revisão",
      alvo: codigoDa(depois.codigo, depois.numero),
      alvoEmCodigo: true,
      ...(depois.motivo && { detalhe: { rotulo: "Motivo", texto: depois.motivo } }),
    }),
  },

  ARQUIVO_BAIXADO: {
    grupo: "DOWNLOADS_E_ABERTURAS",
    descrever: ({ depois }) => ({
      acao: "Baixou",
      alvo: nomeDoArquivo(depois.codigo, depois.numero, depois.formato),
      alvoEmCodigo: true,
    }),
  },
  PRANCHA_ABERTA: {
    grupo: "DOWNLOADS_E_ABERTURAS",
    descrever: ({ depois }) => ({
      acao: "Abriu prancha",
      alvo: nomeDoArquivo(depois.codigo, depois.numero, depois.formato),
      alvoEmCodigo: true,
    }),
  },

  APROVACAO_PEDIDA: {
    grupo: "APROVACOES",
    descrever: ({ depois }) => ({
      acao: "Pediu aprovação",
      alvo: `${codigoDa(depois.codigo, depois.numero)} (v${depois.versao})`,
      alvoEmCodigo: true,
      ...(depois.oQueMudou && { detalhe: { rotulo: "O que mudou", texto: depois.oQueMudou } }),
    }),
  },
  PEDIDO_CANCELADO: {
    grupo: "APROVACOES",
    descrever: ({ depois }) => ({
      acao: "Cancelou pedido",
      alvo: `${codigoDa(depois.codigo, depois.numero)} (v${depois.versao})`,
      alvoEmCodigo: true,
    }),
  },
  PEDIDO_DEVOLVIDO: {
    grupo: "APROVACOES",
    descrever: ({ depois }) => ({
      acao: "Devolveu",
      alvo: `${codigoDa(depois.codigo, depois.numero)} (v${depois.versao})`,
      alvoEmCodigo: true,
      ...(depois.motivo && { detalhe: { rotulo: "Motivo", texto: depois.motivo } }),
      ...(depois.conteudoProprio && { conteudoProprio: true }),
    }),
  },
  REVISAO_COMPARTILHADA: {
    grupo: "APROVACOES",
    descrever: ({ depois }) => ({
      acao: "Aprovou",
      alvo: `${codigoDa(depois.codigo, depois.numero)} (v${depois.versao})`,
      alvoEmCodigo: true,
      ...(depois.conteudoProprio && { conteudoProprio: true }),
    }),
  },
  REVISAO_PUBLICADA: {
    grupo: "APROVACOES",
    descrever: ({ depois }) => ({
      acao: depois.ressalvas ? "Publicou com ressalvas" : "Publicou",
      alvo: codigoDa(depois.codigo, depois.numero),
      alvoEmCodigo: true,
      ...(depois.ressalvas && { detalhe: { rotulo: "Ressalvas", texto: depois.ressalvas } }),
      ...(depois.conteudoProprio && { conteudoProprio: true }),
    }),
  },

  APONTAMENTO_CRIADO: {
    grupo: "APONTAMENTOS",
    descrever: ({ alvo, depois }, nomes) => {
      const disciplina = nomes.disciplinas.get(depois.disciplinaId);
      const documento = depois.documentoId ? nomes.documentos.get(depois.documentoId) : null;
      const contexto = documento ?? disciplina?.nome ?? disciplina?.codigo ?? null;
      const titulo = tituloDoApontamento(alvo.id, depois.titulo, nomes);
      return {
        acao: "Criou apontamento",
        alvo: contexto ? `${titulo} · ${contexto}` : titulo,
      };
    },
  },
  APONTAMENTO_ATUALIZADO: {
    grupo: "APONTAMENTOS",
    descrever: ({ alvo, depois }, nomes) => ({
      acao: "Editou apontamento",
      alvo: tituloDoApontamento(alvo.id, depois.titulo, nomes),
    }),
  },
  APONTAMENTO_PRANCHA_VINCULADA: {
    grupo: "APONTAMENTOS",
    descrever: ({ alvo, depois }, nomes) => {
      const documento = nomes.documentos.get(depois.documentoId) ?? "Prancha";
      return {
        acao: "Vinculou prancha ao apontamento",
        alvo: `${tituloDoApontamento(alvo.id, depois.titulo, nomes)} · ${documento}`,
      };
    },
  },
  APONTAMENTO_VISIBILIDADE_ALTERADA: {
    grupo: "APONTAMENTOS",
    descrever: ({ alvo, antes, depois }, nomes) => {
      const de = textoDaVisibilidade(antes.visibilidade, antes.equipesVisiveisIds, nomes);
      const para = textoDaVisibilidade(depois.visibilidade, depois.equipesVisiveisIds, nomes);
      const mudouResp = antes.responsavelId !== depois.responsavelId;
      const novoResp = mudouResp ? (nomes.usuarios.get(depois.responsavelId) ?? "Responsável") : null;
      return {
        acao: "Alterou visibilidade do apontamento",
        alvo: `${tituloDoApontamento(alvo.id, depois.titulo, nomes)} · ${de} → ${para}`,
        ...(novoResp && { detalhe: { rotulo: "Responsável", texto: novoResp } }),
      };
    },
  },
  APONTAMENTO_STATUS_ALTERADO: {
    grupo: "APONTAMENTOS",
    descrever: ({ alvo, antes, depois }, nomes) => ({
      acao: "Alterou status do apontamento",
      alvo: `${tituloDoApontamento(alvo.id, depois.titulo, nomes)} · ${descreverStatusDoApontamento(antes.status).nome} → ${descreverStatusDoApontamento(depois.status).nome}`,
    }),
  },
  APONTAMENTO_REABERTO: {
    grupo: "APONTAMENTOS",
    descrever: ({ alvo, antes, depois }, nomes) => ({
      acao: "Reabriu apontamento",
      alvo: `${tituloDoApontamento(alvo.id, depois.titulo, nomes)} · ${descreverStatusDoApontamento(antes.status).nome} → ${descreverStatusDoApontamento(depois.status).nome}`,
    }),
  },
  APONTAMENTO_COMENTADO: {
    grupo: "APONTAMENTOS",
    descrever: ({ alvo, depois }, nomes) => ({
      acao: "Comentou no apontamento",
      alvo: tituloDoApontamento(alvo.id, depois.titulo, nomes),
      detalhe: { rotulo: "Comentário", texto: depois.texto },
    }),
  },
  APONTAMENTO_IMAGEM_ANEXADA: {
    grupo: "APONTAMENTOS",
    descrever: ({ alvo, depois }, nomes) => ({
      acao: "Anexou imagem ao apontamento",
      alvo: `${tituloDoApontamento(alvo.id, depois.titulo, nomes)} · ${depois.nomeOriginal}`,
    }),
  },
  APONTAMENTO_IMAGEM_REMOVIDA: {
    grupo: "APONTAMENTOS",
    descrever: ({ alvo, antes }, nomes) => ({
      acao: "Removeu imagem do apontamento",
      alvo: `${tituloDoApontamento(alvo.id, antes.titulo, nomes)} · ${antes.nomeOriginal}`,
    }),
  },
  APONTAMENTO_SEGUIU_FASE: {
    grupo: "APONTAMENTOS",
    descrever: ({ alvo, depois }, nomes) => {
      const destino = nomes.documentos.get(depois.documentoDestinoId) ?? descreverFase(depois.faseDestino).nome;
      return {
        acao: "Apontamento seguiu para a nova fase",
        alvo: `${tituloDoApontamento(alvo.id, depois.titulo, nomes)} · ${destino}`,
      };
    },
  },
};

export const TIPOS_DE_EVENTO_DO_PROJETO = Object.keys(DESCRICOES_DE_EVENTO) as readonly TipoDeEventoDoProjeto[];

export const tiposDoGrupo = (grupo: GrupoDaAuditoria): TipoDeEventoDoProjeto[] =>
  TIPOS_DE_EVENTO_DO_PROJETO.filter((tipo) => DESCRICOES_DE_EVENTO[tipo].grupo === grupo);

export function descreverEventoDeAuditoria(
  evento: EventoDoProjeto,
  nomes: NomesParaAuditoria,
): EventoDescritoNaAuditoria {
  const descritor = DESCRICOES_DE_EVENTO[evento.tipo] as DescritorDeEvento<typeof evento.tipo>;
  return { grupo: descritor.grupo, ...descritor.descrever(evento, nomes) };
}

/** Reúne todos os `id` referenciados nos eventos de uma página para resolvê-los em lote. */
export function idsParaAuditoria(eventos: readonly EventoDoProjeto[]): IdsParaAuditoria {
  const usuarios = new Set<string>();
  const membros = new Set<string>();
  const equipes = new Set<string>();
  const disciplinas = new Set<string>();
  const pastas = new Set<string>();
  const documentos = new Set<string>();
  const apontamentos = new Set<string>();

  for (const evento of eventos) {
    switch (evento.tipo) {
      case "CONVITE_CRIADO":
      case "CONVITE_ACEITO":
        if (evento.depois.equipeId) equipes.add(evento.depois.equipeId);
        break;
      case "MEMBRO_ALTERADO":
        usuarios.add(evento.depois.usuarioId);
        if (evento.depois.equipeId) equipes.add(evento.depois.equipeId);
        break;
      case "MEMBRO_REMOVIDO":
        usuarios.add(evento.antes.usuarioId);
        if (evento.antes.equipeId) equipes.add(evento.antes.equipeId);
        break;
      case "PASTA_CRIADA":
      case "PASTA_RENOMEADA":
      case "PASTA_MOVIDA":
        disciplinas.add(evento.depois.disciplinaId);
        break;
      case "PASTA_EXCLUIDA":
        disciplinas.add(evento.antes.disciplinaId);
        break;
      case "ACESSO_LIBERADO":
        disciplinas.add(evento.depois.disciplinaId);
        if (evento.depois.pastaId) pastas.add(evento.depois.pastaId);
        if (evento.depois.para.tipo === "EQUIPE") equipes.add(evento.depois.para.id);
        else membros.add(evento.depois.para.id);
        break;
      case "ACESSO_REMOVIDO":
        disciplinas.add(evento.antes.disciplinaId);
        if (evento.antes.pastaId) pastas.add(evento.antes.pastaId);
        if (evento.antes.para.tipo === "EQUIPE") equipes.add(evento.antes.para.id);
        else membros.add(evento.antes.para.id);
        break;
      case "DOCUMENTO_MOVIDO":
        documentos.add(evento.alvo.id);
        if (evento.antes.pastaId) pastas.add(evento.antes.pastaId);
        if (evento.depois.pastaId) pastas.add(evento.depois.pastaId);
        break;
      case "APONTAMENTO_CRIADO":
        apontamentos.add(evento.alvo.id);
        disciplinas.add(evento.depois.disciplinaId);
        if (evento.depois.documentoId) documentos.add(evento.depois.documentoId);
        for (const equipeId of evento.depois.equipesVisiveisIds) equipes.add(equipeId);
        break;
      case "APONTAMENTO_PRANCHA_VINCULADA":
        apontamentos.add(evento.alvo.id);
        documentos.add(evento.depois.documentoId);
        break;
      case "APONTAMENTO_VISIBILIDADE_ALTERADA":
        apontamentos.add(evento.alvo.id);
        for (const equipeId of evento.antes.equipesVisiveisIds) equipes.add(equipeId);
        for (const equipeId of evento.depois.equipesVisiveisIds) equipes.add(equipeId);
        if (evento.antes.responsavelId !== evento.depois.responsavelId) {
          usuarios.add(evento.depois.responsavelId);
        }
        break;
      case "APONTAMENTO_SEGUIU_FASE":
        apontamentos.add(evento.alvo.id);
        documentos.add(evento.depois.documentoDestinoId);
        break;
      case "APONTAMENTO_ATUALIZADO":
      case "APONTAMENTO_STATUS_ALTERADO":
      case "APONTAMENTO_REABERTO":
      case "APONTAMENTO_COMENTADO":
      case "APONTAMENTO_IMAGEM_ANEXADA":
      case "APONTAMENTO_IMAGEM_REMOVIDA":
        apontamentos.add(evento.alvo.id);
        break;
      default:
        break;
    }
  }
  return {
    usuarios: [...usuarios],
    membros: [...membros],
    equipes: [...equipes],
    disciplinas: [...disciplinas],
    pastas: [...pastas],
    documentos: [...documentos],
    apontamentos: [...apontamentos],
  };
}

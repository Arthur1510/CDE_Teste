import type {
  ApontamentoDeProjeto,
  ComentarioDeApontamento,
  ImagemDeApontamento,
  StatusDoApontamento,
  VisibilidadeDoApontamento,
} from "./apontamento";
import type { Convite, SituacaoGravada } from "./convite";
import type { Disciplina } from "./disciplina";
import type { Arquivo, Documento, Revisao, RevisaoPublicada, TrocaDaRetomada } from "./documento";
import type { Equipe } from "./equipe";
import type { EstruturaPastas } from "./estrutura-pastas";
import type { Fase } from "./fase";
import type { Formato } from "./formato";
import type { LiberacaoPasta } from "./liberacao-pasta";
import type { Funcao, Membro } from "./membro";
import type { PadraoNomenclatura } from "./padrao-nomenclatura";
import type { Pasta } from "./pasta";
import type { Projeto } from "./projeto";
import type { Submissao } from "./submissao";
import type { Usuario } from "./usuario";

type AtorUsuario = { readonly tipo: "USUARIO"; readonly usuarioId: string };
/** Quem opera o sistema, por script. */
type AtorOperador = { readonly tipo: "OPERADOR" };

type Fato<Tipo extends string, Alvo extends string, Antes, Depois> = {
  readonly tipo: Tipo;
  readonly projetoId: string;
  readonly ator: AtorUsuario;
  readonly alvo: { readonly tipo: Alvo; readonly id: string };
  readonly antes: Antes;
  readonly depois: Depois;
  readonly ocorridoEm: Date;
};

type FatoDeConta<Tipo extends string, Antes, Depois> = Omit<
  Fato<Tipo, "USUARIO", Antes, Depois>,
  "projetoId" | "ator"
> & { readonly projetoId: null; readonly ator: AtorOperador };

type PrimeiroCoordenador =
  | { readonly forma: "MEMBRO"; readonly membroId: string; readonly usuarioId: string }
  | { readonly forma: "CONVITE"; readonly conviteId: string; readonly email: string };

type DadosDaEquipe = { readonly nome: string; readonly disciplinas: readonly string[] };
type DadosDoMembro = Funcao & { readonly usuarioId: string };
type DadosDoConvite = Funcao & {
  readonly email: string;
  readonly situacao: SituacaoGravada;
  readonly validoAte: Date;
};

export type EventoDeDominio =
  | Fato<
      "PROJETO_CRIADO",
      "PROJETO",
      null,
      { readonly codigo: string; readonly nome: string; readonly coordenador: PrimeiroCoordenador }
    >
  | Fato<"PROJETO_RENOMEADO", "PROJETO", { readonly nome: string }, { readonly nome: string }>
  | Fato<"EQUIPE_CRIADA", "EQUIPE", null, DadosDaEquipe>
  | Fato<"EQUIPE_ALTERADA", "EQUIPE", DadosDaEquipe, DadosDaEquipe>
  | Fato<"EQUIPE_EXCLUIDA", "EQUIPE", DadosDaEquipe, null>
  | Fato<"CONVITE_CRIADO", "CONVITE", null, DadosDoConvite>
  | Fato<"CONVITE_RENOVADO", "CONVITE", DadosDoConvite, DadosDoConvite>
  | Fato<"CONVITE_CANCELADO", "CONVITE", DadosDoConvite, DadosDoConvite>
  | Fato<"CONVITE_ACEITO", "CONVITE", DadosDoConvite, DadosDoConvite & { readonly membroId: string }>
  | Fato<"MEMBRO_ALTERADO", "MEMBRO", DadosDoMembro, DadosDoMembro>
  | Fato<"MEMBRO_REMOVIDO", "MEMBRO", DadosDoMembro, null>
  | FatoDeConta<"ADMINISTRADOR_CONCEDIDO", { readonly adminGeral: false }, { readonly adminGeral: true }>;

type DadosDaDisciplina = Pick<Disciplina, "codigo" | "nome" | "equipeId">;
type DadosDoPadrao = Pick<PadraoNomenclatura, "versao" | "definicao">;
type DadosDaEstrutura = Pick<EstruturaPastas, "versao" | "ordem" | "fasesDaObra"> & {
  /** Pelo código da disciplina, para a auditoria continuar legível depois que ela for excluída. */
  readonly fasesPorDisciplina: Readonly<Record<string, readonly Fase[]>>;
};

/** Os da F01. Separados porque a lista de `EventoDeDominio` é fechada pelo contrato da F00 (C30). */
export type EventoDeConfiguracao =
  | Fato<"DISCIPLINA_CRIADA", "DISCIPLINA", null, DadosDaDisciplina>
  | Fato<"DISCIPLINA_ALTERADA", "DISCIPLINA", DadosDaDisciplina, DadosDaDisciplina>
  | Fato<"DISCIPLINA_EXCLUIDA", "DISCIPLINA", DadosDaDisciplina, null>
  | Fato<"PADRAO_DEFINIDO", "PADRAO_NOMENCLATURA", DadosDoPadrao, DadosDoPadrao>
  | Fato<"ESTRUTURA_DEFINIDA", "ESTRUTURA_PASTAS", DadosDaEstrutura, DadosDaEstrutura>;

/** Traz a revisão e a versão para que o histórico possa omitir o que a pessoa não vê. */
type DadosDoArquivo = Pick<Arquivo, "revisaoId" | "versaoInterna" | "formato"> &
  Pick<Revisao, "codigo" | "numero"> & { readonly arquivoId: string };
type DadosDoEnvio = DadosDoArquivo &
  Pick<Arquivo, "tamanho" | "sha256" | "nomeOriginal"> &
  Pick<Revisao, "titulo" | "versaoDoPadrao"> & {
    /** Só para quem `podeVerVersoesInternas`. Ausente se nada foi informado. */
    readonly oQueMudou?: string;
  };
type LugarDoDocumento = Pick<Documento, "pastaId">;
type DadosDaPasta = Pick<Pasta, "disciplinaId" | "fase" | "maeId" | "nome">;
type DadosDaPastaExcluida = DadosDaPasta & {
  /** Por `id`. Ausente se não havia nenhuma em aberto. */
  readonly liberacoesEncerradas?: readonly string[];
};
type DadosDaLiberacao = Pick<
  LiberacaoPasta,
  "disciplinaId" | "fase" | "pastaId" | "para" | "estados" | "validoAte"
>;
type DadosDosFormatos = { readonly formatosAceitos: readonly Formato[] };

/** Os da F02. */
export type EventoDeDocumento =
  | Fato<"ARQUIVO_ENVIADO", "DOCUMENTO", null, DadosDoEnvio>
  | Fato<"ARQUIVO_BAIXADO", "DOCUMENTO", null, DadosDoArquivo>
  | Fato<"PRANCHA_ABERTA", "DOCUMENTO", null, DadosDoArquivo>
  | Fato<"DOCUMENTO_MOVIDO", "DOCUMENTO", LugarDoDocumento, LugarDoDocumento>
  | Fato<"PASTA_CRIADA", "PASTA", null, DadosDaPasta>
  | Fato<"PASTA_RENOMEADA", "PASTA", DadosDaPasta, DadosDaPasta>
  | Fato<"PASTA_MOVIDA", "PASTA", DadosDaPasta, DadosDaPasta>
  | Fato<"PASTA_EXCLUIDA", "PASTA", DadosDaPastaExcluida, null>
  | Fato<"ACESSO_LIBERADO", "LIBERACAO_PASTA", null, DadosDaLiberacao>
  | Fato<"ACESSO_REMOVIDO", "LIBERACAO_PASTA", DadosDaLiberacao, null>
  | Fato<"FORMATOS_DEFINIDOS", "PROJETO", DadosDosFormatos, DadosDosFormatos>;

type DadosDaRevisao = Pick<Revisao, "codigo" | "numero"> & { readonly revisaoId: string };

type DadosDoArquivamento = DadosDaRevisao & {
  readonly substituidaPor: DadosDaRevisao;
  /** Se deu lugar a outra compartilhada ou publicada. Ausente: saiu do `WIP`, por um envio. */
  readonly saiuDe?: "COMPARTILHADO" | "PUBLICADO";
};

/** Os da F02B. Só para quem `podeVerVersoesInternas`. */
export type EventoDeRevisao =
  | Fato<"REVISAO_ARQUIVADA", "DOCUMENTO", null, DadosDoArquivamento>
  | Fato<
      "REVISAO_RETOMADA",
      "DOCUMENTO",
      null,
      DadosDaRevisao & {
        /** A que estava em `WIP`. */
        readonly arquivada: DadosDaRevisao | null;
        readonly motivo: string | null;
      }
    >;

type DadosDoPedido = DadosDaRevisao & Pick<Submissao, "versao"> & { readonly submissaoId: string };
type DadosDaDecisao = {
  /** Quem decidiu tinha pedido a aprovação ou enviado algum dos arquivos. */
  readonly conteudoProprio: boolean;
};

/**
 * Os da F03. Os três do pedido são só para quem `podeVerVersoesInternas`. Os outros dois chegam a mais gente, sem a
 * versão, o pedido e o conteúdo próprio.
 */
export type EventoDeFluxo =
  | Fato<"APROVACAO_PEDIDA", "DOCUMENTO", null, DadosDoPedido & Pick<Submissao, "oQueMudou">>
  | Fato<"PEDIDO_CANCELADO", "DOCUMENTO", null, DadosDoPedido>
  | Fato<"PEDIDO_DEVOLVIDO", "DOCUMENTO", null, DadosDoPedido & DadosDaDecisao & Pick<Submissao, "motivo">>
  | Fato<"REVISAO_COMPARTILHADA", "DOCUMENTO", null, DadosDoPedido & DadosDaDecisao>
  | Fato<
      "REVISAO_PUBLICADA",
      "DOCUMENTO",
      null,
      DadosDaRevisao & DadosDaDecisao & Pick<RevisaoPublicada, "ressalvas">
    >;

type DadosDoApontamentoCriado = Pick<
  ApontamentoDeProjeto,
  | "disciplinaId"
  | "documentoId"
  | "revisaoId"
  | "visibilidade"
  | "equipesVisiveisIds"
  | "titulo"
  | "pavimento"
  | "prioridade"
  | "responsavelId"
  | "prazo"
  | "documentoRelacionadoId"
>;

type DadosDoApontamentoEditavel = Pick<
  ApontamentoDeProjeto,
  | "titulo"
  | "descricao"
  | "pavimento"
  | "local"
  | "prioridade"
  | "responsavelId"
  | "prazo"
  | "documentoRelacionadoId"
> & {
  readonly temPosicao: boolean;
};

type DadosDaVisibilidadeDoApontamento = {
  readonly titulo: string;
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly equipesVisiveisIds: readonly string[];
  readonly responsavelId: string;
};

type DadosDaPranchaVinculada = {
  readonly titulo: string;
  readonly documentoId: string;
  readonly revisaoId: string;
  readonly temPosicao: boolean;
};

type DadosDoStatusDoApontamento = {
  readonly titulo: string;
  readonly status: StatusDoApontamento;
  readonly resolvidoNaRevisaoId: string | null;
};

type DadosDoComentarioDeApontamento = {
  readonly titulo: string;
  readonly comentarioId: string;
  readonly texto: string;
};

type DadosDaImagemDeApontamento = Pick<ImagemDeApontamento, "formato" | "tamanho" | "nomeOriginal"> & {
  readonly titulo: string;
  readonly imagemId: string;
};

type DadosDaPropagacaoDeFase = {
  readonly titulo: string;
  readonly documentoOrigemId: string;
  readonly revisaoOrigemId: string;
  readonly documentoDestinoId: string;
  readonly faseDestino: Fase;
};

/** Os 10 eventos da F04 (Apontamentos). */
export type EventoDeApontamento =
  | Fato<"APONTAMENTO_CRIADO", "APONTAMENTO", null, DadosDoApontamentoCriado>
  | Fato<"APONTAMENTO_ATUALIZADO", "APONTAMENTO", DadosDoApontamentoEditavel, DadosDoApontamentoEditavel>
  | Fato<"APONTAMENTO_PRANCHA_VINCULADA", "APONTAMENTO", null, DadosDaPranchaVinculada>
  | Fato<
      "APONTAMENTO_VISIBILIDADE_ALTERADA",
      "APONTAMENTO",
      DadosDaVisibilidadeDoApontamento,
      DadosDaVisibilidadeDoApontamento
    >
  | Fato<"APONTAMENTO_STATUS_ALTERADO", "APONTAMENTO", DadosDoStatusDoApontamento, DadosDoStatusDoApontamento>
  | Fato<"APONTAMENTO_REABERTO", "APONTAMENTO", DadosDoStatusDoApontamento, DadosDoStatusDoApontamento>
  | Fato<"APONTAMENTO_COMENTADO", "APONTAMENTO", null, DadosDoComentarioDeApontamento>
  | Fato<"APONTAMENTO_IMAGEM_ANEXADA", "APONTAMENTO", null, DadosDaImagemDeApontamento>
  | Fato<"APONTAMENTO_IMAGEM_REMOVIDA", "APONTAMENTO", DadosDaImagemDeApontamento, null>
  | Fato<"APONTAMENTO_SEGUIU_FASE", "APONTAMENTO", null, DadosDaPropagacaoDeFase>;

/** Tudo o que a auditoria recebe. */
export type EventoAuditavel =
  | EventoDeDominio
  | EventoDeConfiguracao
  | EventoDeDocumento
  | EventoDeRevisao
  | EventoDeFluxo
  | EventoDeApontamento;

export interface Autoria {
  readonly usuarioId: string;
  readonly agora: Date;
}

const autoria = ({ usuarioId, agora }: Autoria) => ({
  ator: { tipo: "USUARIO" as const, usuarioId },
  ocorridoEm: agora,
});

// Copiam campo a campo: o TypeScript aceitaria a entidade inteira, e o hash do token iria junto.
const funcaoDe = (origem: Funcao): Funcao =>
  origem.papel === "PROJETISTA"
    ? { papel: origem.papel, equipeId: origem.equipeId }
    : { papel: origem.papel, equipeId: null };

const dadosDoMembro = (membro: Membro): DadosDoMembro => ({ usuarioId: membro.usuarioId, ...funcaoDe(membro) });

const dadosDoConvite = (convite: Convite): DadosDoConvite => ({
  email: convite.email,
  ...funcaoDe(convite),
  situacao: convite.situacao,
  validoAte: convite.validoAte,
});

export interface EquipeComDisciplinas {
  readonly equipe: Equipe;
  readonly disciplinasDoProjeto: readonly Disciplina[];
}

const dadosDaEquipe = ({ equipe, disciplinasDoProjeto }: EquipeComDisciplinas): DadosDaEquipe => ({
  nome: equipe.nome,
  disciplinas: disciplinasDoProjeto.filter((d) => d.equipeId === equipe.id).map((d) => d.codigo),
});

const doProjeto = (projeto: Projeto, por: Autoria) => ({
  projetoId: projeto.id,
  alvo: { tipo: "PROJETO" as const, id: projeto.id },
  ...autoria(por),
});

const noProjeto = <Alvo extends string>(
  tipo: Alvo,
  alvo: { readonly id: string; readonly projetoId: string },
  por: Autoria,
) => ({
  projetoId: alvo.projetoId,
  alvo: { tipo, id: alvo.id },
  ...autoria(por),
});

export const projetoCriado = (
  projeto: Projeto,
  coordenador: { readonly membro: Membro } | { readonly convite: Convite },
  por: Autoria,
): EventoDeDominio => ({
  tipo: "PROJETO_CRIADO",
  ...doProjeto(projeto, por),
  antes: null,
  depois: {
    codigo: projeto.codigo,
    nome: projeto.nome,
    coordenador:
      "membro" in coordenador
        ? { forma: "MEMBRO", membroId: coordenador.membro.id, usuarioId: coordenador.membro.usuarioId }
        : { forma: "CONVITE", conviteId: coordenador.convite.id, email: coordenador.convite.email },
  },
});

export const projetoRenomeado = (antes: Projeto, depois: Projeto, por: Autoria): EventoDeDominio => ({
  tipo: "PROJETO_RENOMEADO",
  ...doProjeto(depois, por),
  antes: { nome: antes.nome },
  depois: { nome: depois.nome },
});

export const equipeCriada = (depois: EquipeComDisciplinas, por: Autoria): EventoDeDominio => ({
  tipo: "EQUIPE_CRIADA",
  ...noProjeto("EQUIPE", depois.equipe, por),
  antes: null,
  depois: dadosDaEquipe(depois),
});

export const equipeAlterada = (
  antes: EquipeComDisciplinas,
  depois: EquipeComDisciplinas,
  por: Autoria,
): EventoDeDominio => ({
  tipo: "EQUIPE_ALTERADA",
  ...noProjeto("EQUIPE", depois.equipe, por),
  antes: dadosDaEquipe(antes),
  depois: dadosDaEquipe(depois),
});

export const equipeExcluida = (antes: EquipeComDisciplinas, por: Autoria): EventoDeDominio => ({
  tipo: "EQUIPE_EXCLUIDA",
  ...noProjeto("EQUIPE", antes.equipe, por),
  antes: dadosDaEquipe(antes),
  depois: null,
});

export const conviteCriado = (convite: Convite, por: Autoria): EventoDeDominio => ({
  tipo: "CONVITE_CRIADO",
  ...noProjeto("CONVITE", convite, por),
  antes: null,
  depois: dadosDoConvite(convite),
});

export const conviteRenovado = (antes: Convite, depois: Convite, por: Autoria): EventoDeDominio => ({
  tipo: "CONVITE_RENOVADO",
  ...noProjeto("CONVITE", depois, por),
  antes: dadosDoConvite(antes),
  depois: dadosDoConvite(depois),
});

export const conviteCancelado = (antes: Convite, depois: Convite, por: Autoria): EventoDeDominio => ({
  tipo: "CONVITE_CANCELADO",
  ...noProjeto("CONVITE", depois, por),
  antes: dadosDoConvite(antes),
  depois: dadosDoConvite(depois),
});

export const conviteAceito = (
  antes: Convite,
  depois: { readonly convite: Convite; readonly membro: Membro },
  por: Autoria,
): EventoDeDominio => ({
  tipo: "CONVITE_ACEITO",
  ...noProjeto("CONVITE", depois.convite, por),
  antes: dadosDoConvite(antes),
  depois: { ...dadosDoConvite(depois.convite), membroId: depois.membro.id },
});

export const membroAlterado = (antes: Membro, depois: Membro, por: Autoria): EventoDeDominio => ({
  tipo: "MEMBRO_ALTERADO",
  ...noProjeto("MEMBRO", depois, por),
  antes: dadosDoMembro(antes),
  depois: dadosDoMembro(depois),
});

export const membroRemovido = (antes: Membro, por: Autoria): EventoDeDominio => ({
  tipo: "MEMBRO_REMOVIDO",
  ...noProjeto("MEMBRO", antes, por),
  antes: dadosDoMembro(antes),
  depois: null,
});

const dadosDaDisciplina = ({ codigo, nome, equipeId }: Disciplina): DadosDaDisciplina => ({ codigo, nome, equipeId });

export const disciplinaCriada = (depois: Disciplina, por: Autoria): EventoDeConfiguracao => ({
  tipo: "DISCIPLINA_CRIADA",
  ...noProjeto("DISCIPLINA", depois, por),
  antes: null,
  depois: dadosDaDisciplina(depois),
});

export const disciplinaAlterada = (antes: Disciplina, depois: Disciplina, por: Autoria): EventoDeConfiguracao => ({
  tipo: "DISCIPLINA_ALTERADA",
  ...noProjeto("DISCIPLINA", depois, por),
  antes: dadosDaDisciplina(antes),
  depois: dadosDaDisciplina(depois),
});

export const disciplinaExcluida = (antes: Disciplina, por: Autoria): EventoDeConfiguracao => ({
  tipo: "DISCIPLINA_EXCLUIDA",
  ...noProjeto("DISCIPLINA", antes, por),
  antes: dadosDaDisciplina(antes),
  depois: null,
});

/** O padrão, a estrutura e os formatos são um só por projeto: o `id` do alvo é o dele. */
const unicoDoProjeto = <Alvo extends string>(tipo: Alvo, { projetoId }: { readonly projetoId: string }, por: Autoria) =>
  noProjeto(tipo, { id: projetoId, projetoId }, por);

const dadosDoPadrao = ({ versao, definicao }: PadraoNomenclatura): DadosDoPadrao => ({ versao, definicao });

export const padraoDefinido = (
  antes: PadraoNomenclatura,
  depois: PadraoNomenclatura,
  por: Autoria,
): EventoDeConfiguracao => ({
  tipo: "PADRAO_DEFINIDO",
  ...unicoDoProjeto("PADRAO_NOMENCLATURA", depois, por),
  antes: dadosDoPadrao(antes),
  depois: dadosDoPadrao(depois),
});

export const estruturaDefinida = (
  antes: EstruturaPastas,
  depois: EstruturaPastas,
  disciplinasDoProjeto: readonly Disciplina[],
  por: Autoria,
): EventoDeConfiguracao => {
  const dados = ({ versao, ordem, fasesDaObra, fasesPorDisciplina }: EstruturaPastas): DadosDaEstrutura => ({
    versao,
    ordem,
    fasesDaObra,
    fasesPorDisciplina: Object.fromEntries(
      disciplinasDoProjeto.map(({ id, codigo }) => [codigo, fasesPorDisciplina[id] ?? []]),
    ),
  });
  return {
    tipo: "ESTRUTURA_DEFINIDA",
    ...unicoDoProjeto("ESTRUTURA_PASTAS", depois, por),
    antes: dados(antes),
    depois: dados(depois),
  };
};

export interface ArquivoDoDocumento {
  readonly documento: Documento;
  readonly revisao: Revisao;
  readonly arquivo: Arquivo;
}

const dadosDoArquivo = ({ revisao, arquivo }: ArquivoDoDocumento): DadosDoArquivo => ({
  revisaoId: revisao.id,
  codigo: revisao.codigo,
  numero: revisao.numero,
  arquivoId: arquivo.id,
  versaoInterna: arquivo.versaoInterna,
  formato: arquivo.formato,
});

export const arquivoEnviado = (enviado: ArquivoDoDocumento, por: Autoria): EventoDeDocumento => ({
  tipo: "ARQUIVO_ENVIADO",
  ...noProjeto("DOCUMENTO", enviado.documento, por),
  antes: null,
  depois: {
    ...dadosDoArquivo(enviado),
    titulo: enviado.revisao.titulo,
    versaoDoPadrao: enviado.revisao.versaoDoPadrao,
    tamanho: enviado.arquivo.tamanho,
    sha256: enviado.arquivo.sha256,
    nomeOriginal: enviado.arquivo.nomeOriginal,
    ...(enviado.arquivo.oQueMudou !== null && { oQueMudou: enviado.arquivo.oQueMudou }),
  },
});

const dadosDaRevisao = ({ id, codigo, numero }: Revisao): DadosDaRevisao => ({ revisaoId: id, codigo, numero });

/** À parte do envio ou da decisão que a causou, para que o histórico possa omitir uma coisa sem a outra. */
export const revisaoArquivada = (
  documento: Documento,
  {
    arquivada,
    nova,
    saiuDe,
  }: { readonly arquivada: Revisao; readonly nova: Revisao } & Pick<DadosDoArquivamento, "saiuDe">,
  por: Autoria,
): EventoDeRevisao => ({
  tipo: "REVISAO_ARQUIVADA",
  ...noProjeto("DOCUMENTO", documento, por),
  antes: null,
  depois: { ...dadosDaRevisao(arquivada), substituidaPor: dadosDaRevisao(nova), ...(saiuDe && { saiuDe }) },
});

export const revisaoRetomada = (
  documento: Documento,
  { retomada, arquivada, motivo }: TrocaDaRetomada & { readonly motivo: string | null },
  por: Autoria,
): EventoDeRevisao => ({
  tipo: "REVISAO_RETOMADA",
  ...noProjeto("DOCUMENTO", documento, por),
  antes: null,
  depois: { ...dadosDaRevisao(retomada), arquivada: arquivada && dadosDaRevisao(arquivada), motivo },
});

export interface PedidoDoDocumento {
  readonly revisao: Revisao;
  readonly submissao: Submissao;
}

const dadosDoPedido = ({ revisao, submissao }: PedidoDoDocumento): DadosDoPedido => ({
  ...dadosDaRevisao(revisao),
  submissaoId: submissao.id,
  versao: submissao.versao,
});

export const aprovacaoPedida = (documento: Documento, pedido: PedidoDoDocumento, por: Autoria): EventoDeFluxo => ({
  tipo: "APROVACAO_PEDIDA",
  ...noProjeto("DOCUMENTO", documento, por),
  antes: null,
  depois: { ...dadosDoPedido(pedido), oQueMudou: pedido.submissao.oQueMudou },
});

export const pedidoCancelado = (documento: Documento, pedido: PedidoDoDocumento, por: Autoria): EventoDeFluxo => ({
  tipo: "PEDIDO_CANCELADO",
  ...noProjeto("DOCUMENTO", documento, por),
  antes: null,
  depois: dadosDoPedido(pedido),
});

export const pedidoDevolvido = (
  documento: Documento,
  { conteudoProprio, ...pedido }: PedidoDoDocumento & DadosDaDecisao,
  por: Autoria,
): EventoDeFluxo => ({
  tipo: "PEDIDO_DEVOLVIDO",
  ...noProjeto("DOCUMENTO", documento, por),
  antes: null,
  depois: { ...dadosDoPedido(pedido), motivo: pedido.submissao.motivo, conteudoProprio },
});

export const revisaoCompartilhada = (
  documento: Documento,
  { conteudoProprio, ...pedido }: PedidoDoDocumento & DadosDaDecisao,
  por: Autoria,
): EventoDeFluxo => ({
  tipo: "REVISAO_COMPARTILHADA",
  ...noProjeto("DOCUMENTO", documento, por),
  antes: null,
  depois: { ...dadosDoPedido(pedido), conteudoProprio },
});

export const revisaoPublicada = (
  documento: Documento,
  { publicada, conteudoProprio }: { readonly publicada: RevisaoPublicada } & DadosDaDecisao,
  por: Autoria,
): EventoDeFluxo => ({
  tipo: "REVISAO_PUBLICADA",
  ...noProjeto("DOCUMENTO", documento, por),
  antes: null,
  depois: { ...dadosDaRevisao(publicada), ressalvas: publicada.ressalvas, conteudoProprio },
});

export const arquivoBaixado = (baixado: ArquivoDoDocumento, por: Autoria): EventoDeDocumento => ({
  tipo: "ARQUIVO_BAIXADO",
  ...noProjeto("DOCUMENTO", baixado.documento, por),
  antes: null,
  depois: dadosDoArquivo(baixado),
});

export const pranchaAberta = (aberta: ArquivoDoDocumento, por: Autoria): EventoDeDocumento => ({
  tipo: "PRANCHA_ABERTA",
  ...noProjeto("DOCUMENTO", aberta.documento, por),
  antes: null,
  depois: dadosDoArquivo(aberta),
});

export const documentoMovido = (antes: Documento, depois: Documento, por: Autoria): EventoDeDocumento => ({
  tipo: "DOCUMENTO_MOVIDO",
  ...noProjeto("DOCUMENTO", depois, por),
  antes: { pastaId: antes.pastaId },
  depois: { pastaId: depois.pastaId },
});

const dadosDaPasta = ({ disciplinaId, fase, maeId, nome }: Pasta): DadosDaPasta => ({ disciplinaId, fase, maeId, nome });

export const pastaCriada = (depois: Pasta, por: Autoria): EventoDeDocumento => ({
  tipo: "PASTA_CRIADA",
  ...noProjeto("PASTA", depois, por),
  antes: null,
  depois: dadosDaPasta(depois),
});

const pastaAlterada =
  (tipo: "PASTA_RENOMEADA" | "PASTA_MOVIDA") =>
  (antes: Pasta, depois: Pasta, por: Autoria): EventoDeDocumento => ({
    tipo,
    ...noProjeto("PASTA", depois, por),
    antes: dadosDaPasta(antes),
    depois: dadosDaPasta(depois),
  });

export const pastaRenomeada = pastaAlterada("PASTA_RENOMEADA");
export const pastaMovida = pastaAlterada("PASTA_MOVIDA");

/** O encerramento das liberações vai no mesmo evento: é consequência da exclusão, e não uma decisão à parte. */
export const pastaExcluida = (
  antes: Pasta,
  por: Autoria,
  liberacoesEncerradas: readonly string[] = [],
): EventoDeDocumento => ({
  tipo: "PASTA_EXCLUIDA",
  ...noProjeto("PASTA", antes, por),
  antes: { ...dadosDaPasta(antes), ...(liberacoesEncerradas.length > 0 && { liberacoesEncerradas }) },
  depois: null,
});

const dadosDaLiberacao = (liberacao: LiberacaoPasta): DadosDaLiberacao => ({
  disciplinaId: liberacao.disciplinaId,
  fase: liberacao.fase,
  pastaId: liberacao.pastaId,
  para: { tipo: liberacao.para.tipo, id: liberacao.para.id },
  estados: liberacao.estados,
  validoAte: liberacao.validoAte,
});

export const acessoLiberado = (depois: LiberacaoPasta, por: Autoria): EventoDeDocumento => ({
  tipo: "ACESSO_LIBERADO",
  ...noProjeto("LIBERACAO_PASTA", depois, por),
  antes: null,
  depois: dadosDaLiberacao(depois),
});

export const acessoRemovido = (antes: LiberacaoPasta, por: Autoria): EventoDeDocumento => ({
  tipo: "ACESSO_REMOVIDO",
  ...noProjeto("LIBERACAO_PASTA", antes, por),
  antes: dadosDaLiberacao(antes),
  depois: null,
});

export const formatosDefinidos = (
  projetoId: string,
  antes: readonly Formato[],
  depois: readonly Formato[],
  por: Autoria,
): EventoDeDocumento => ({
  tipo: "FORMATOS_DEFINIDOS",
  ...unicoDoProjeto("PROJETO", { projetoId }, por),
  antes: { formatosAceitos: antes },
  depois: { formatosAceitos: depois },
});

/** O ator é o operador, porque a marca só é concedida por script (ADR-011). */
export const administradorConcedido = (usuario: Usuario, agora: Date): EventoDeDominio => ({
  tipo: "ADMINISTRADOR_CONCEDIDO",
  projetoId: null,
  ator: { tipo: "OPERADOR" },
  alvo: { tipo: "USUARIO", id: usuario.id },
  antes: { adminGeral: false },
  depois: { adminGeral: true },
  ocorridoEm: agora,
});

const dadosEditaveisDoApontamento = (apontamento: ApontamentoDeProjeto): DadosDoApontamentoEditavel => ({
  titulo: apontamento.titulo,
  descricao: apontamento.descricao,
  pavimento: apontamento.pavimento,
  local: apontamento.local,
  prioridade: apontamento.prioridade,
  responsavelId: apontamento.responsavelId,
  prazo: apontamento.prazo,
  documentoRelacionadoId: apontamento.documentoRelacionadoId,
  temPosicao: apontamento.posicao !== null,
});

const dadosDeVisibilidadeDoApontamento = (apontamento: ApontamentoDeProjeto): DadosDaVisibilidadeDoApontamento => ({
  titulo: apontamento.titulo,
  visibilidade: apontamento.visibilidade,
  equipesVisiveisIds: apontamento.equipesVisiveisIds,
  responsavelId: apontamento.responsavelId,
});

const dadosDeStatusDoApontamento = (apontamento: ApontamentoDeProjeto): DadosDoStatusDoApontamento => ({
  titulo: apontamento.titulo,
  status: apontamento.status,
  resolvidoNaRevisaoId: apontamento.resolvidoNaRevisaoId,
});

const dadosDaImagem = (
  apontamento: Pick<ApontamentoDeProjeto, "titulo">,
  imagem: ImagemDeApontamento,
): DadosDaImagemDeApontamento => ({
  titulo: apontamento.titulo,
  imagemId: imagem.id,
  formato: imagem.formato,
  tamanho: imagem.tamanho,
  nomeOriginal: imagem.nomeOriginal,
});

export const apontamentoCriado = (depois: ApontamentoDeProjeto, por: Autoria): EventoDeApontamento => ({
  tipo: "APONTAMENTO_CRIADO",
  ...noProjeto("APONTAMENTO", depois, por),
  antes: null,
  depois: {
    disciplinaId: depois.disciplinaId,
    documentoId: depois.documentoId,
    revisaoId: depois.revisaoId,
    visibilidade: depois.visibilidade,
    equipesVisiveisIds: depois.equipesVisiveisIds,
    titulo: depois.titulo,
    pavimento: depois.pavimento,
    prioridade: depois.prioridade,
    responsavelId: depois.responsavelId,
    prazo: depois.prazo,
    documentoRelacionadoId: depois.documentoRelacionadoId,
  },
});

export const apontamentoAtualizado = (
  antes: ApontamentoDeProjeto,
  depois: ApontamentoDeProjeto,
  por: Autoria,
): EventoDeApontamento => ({
  tipo: "APONTAMENTO_ATUALIZADO",
  ...noProjeto("APONTAMENTO", depois, por),
  antes: dadosEditaveisDoApontamento(antes),
  depois: dadosEditaveisDoApontamento(depois),
});

export const apontamentoPranchaVinculada = (
  depois: ApontamentoDeProjeto & { readonly documentoId: string; readonly revisaoId: string },
  por: Autoria,
): EventoDeApontamento => ({
  tipo: "APONTAMENTO_PRANCHA_VINCULADA",
  ...noProjeto("APONTAMENTO", depois, por),
  antes: null,
  depois: {
    titulo: depois.titulo,
    documentoId: depois.documentoId,
    revisaoId: depois.revisaoId,
    temPosicao: depois.posicao !== null,
  },
});

export const apontamentoVisibilidadeAlterada = (
  antes: ApontamentoDeProjeto,
  depois: ApontamentoDeProjeto,
  por: Autoria,
): EventoDeApontamento => ({
  tipo: "APONTAMENTO_VISIBILIDADE_ALTERADA",
  ...noProjeto("APONTAMENTO", depois, por),
  antes: dadosDeVisibilidadeDoApontamento(antes),
  depois: dadosDeVisibilidadeDoApontamento(depois),
});

export const apontamentoStatusAlterado = (
  antes: ApontamentoDeProjeto,
  depois: ApontamentoDeProjeto,
  por: Autoria,
): EventoDeApontamento => ({
  tipo: "APONTAMENTO_STATUS_ALTERADO",
  ...noProjeto("APONTAMENTO", depois, por),
  antes: dadosDeStatusDoApontamento(antes),
  depois: dadosDeStatusDoApontamento(depois),
});

export const apontamentoReaberto = (
  antes: ApontamentoDeProjeto,
  depois: ApontamentoDeProjeto,
  por: Autoria,
): EventoDeApontamento => ({
  tipo: "APONTAMENTO_REABERTO",
  ...noProjeto("APONTAMENTO", depois, por),
  antes: dadosDeStatusDoApontamento(antes),
  depois: dadosDeStatusDoApontamento(depois),
});

export const apontamentoComentado = (
  apontamento: Pick<ApontamentoDeProjeto, "id" | "projetoId" | "titulo">,
  comentario: ComentarioDeApontamento,
  por: Autoria,
): EventoDeApontamento => ({
  tipo: "APONTAMENTO_COMENTADO",
  ...noProjeto("APONTAMENTO", apontamento, por),
  antes: null,
  depois: {
    titulo: apontamento.titulo,
    comentarioId: comentario.id,
    texto: comentario.texto,
  },
});

export const apontamentoImagemAnexada = (
  apontamento: Pick<ApontamentoDeProjeto, "id" | "projetoId" | "titulo">,
  imagem: ImagemDeApontamento,
  por: Autoria,
): EventoDeApontamento => ({
  tipo: "APONTAMENTO_IMAGEM_ANEXADA",
  ...noProjeto("APONTAMENTO", apontamento, por),
  antes: null,
  depois: dadosDaImagem(apontamento, imagem),
});

export const apontamentoImagemRemovida = (
  apontamento: Pick<ApontamentoDeProjeto, "id" | "projetoId" | "titulo">,
  imagem: ImagemDeApontamento,
  por: Autoria,
): EventoDeApontamento => ({
  tipo: "APONTAMENTO_IMAGEM_REMOVIDA",
  ...noProjeto("APONTAMENTO", apontamento, por),
  antes: dadosDaImagem(apontamento, imagem),
  depois: null,
});

export const apontamentoSeguiuFase = (
  apontamento: Pick<ApontamentoDeProjeto, "id" | "projetoId" | "titulo"> & {
    readonly documentoId: string;
    readonly revisaoId: string;
  },
  destino: Pick<Documento, "id" | "fase">,
  por: Autoria,
): EventoDeApontamento => ({
  tipo: "APONTAMENTO_SEGUIU_FASE",
  ...noProjeto("APONTAMENTO", apontamento, por),
  antes: null,
  depois: {
    titulo: apontamento.titulo,
    documentoOrigemId: apontamento.documentoId,
    revisaoOrigemId: apontamento.revisaoId,
    documentoDestinoId: destino.id,
    faseDestino: destino.fase,
  },
});

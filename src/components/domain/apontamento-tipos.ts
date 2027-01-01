import type {
  FormatoDeImagem,
  PosicaoNaPrancha,
  PrioridadeDoApontamento,
  StatusDoApontamento,
  VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import type { AcaoDoApontamento, AllowedActions } from "@/core/domain/policies";

export interface EquipeSimples {
  readonly id: string;
  readonly nome: string;
}

export interface DisciplinaNaUi {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly equipeId: string | null;
  readonly equipeNome: string | null;
  readonly podeCriarEmWip?: boolean;
}

export interface ResponsavelNaUi {
  readonly usuarioId: string;
  readonly nome: string;
  readonly papelNome?: string;
  readonly equipeId: string | null;
  readonly equipeNome: string | null;
}

export interface PranchaDoApontamentoNaUi {
  readonly documentoId: string;
  readonly revisaoId: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly rxx: string;
  readonly estadoDaRevisao: EstadoDaRevisao;
  readonly endereco: string;
}

export interface DocumentoRelacionadoNaUi {
  readonly documentoId: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly endereco: string;
}

export interface ApontamentoResumoNaUi {
  readonly id: string;
  readonly disciplina: DisciplinaNaUi;
  readonly prancha: PranchaDoApontamentoNaUi | null;
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly equipesVisiveis: readonly EquipeSimples[];
  readonly quemVeResumo: string;
  readonly titulo: string;
  readonly descricao: string | null;
  readonly pavimento: string;
  readonly local: string | null;
  readonly prioridade: PrioridadeDoApontamento;
  readonly prioridadeNome: string;
  readonly status: StatusDoApontamento;
  readonly prazo: string;
  readonly prazoFormatado: string;
  readonly estaEmAberto: boolean;
  readonly estaVencido: boolean;
  readonly responsavel: { readonly id: string; readonly nome: string };
  readonly autor: { readonly id: string; readonly nome: string };
  readonly documentoRelacionado: DocumentoRelacionadoNaUi | null;
  readonly temPosicaoVisivel: boolean;
  readonly totalComentarios: number;
  readonly totalImagens: number;
  readonly miniaturaUrl?: string | null;
  readonly criadoEmTexto: string;
  readonly endereco: string;
  readonly allowedActions: AllowedActions<AcaoDoApontamento>;
}

export interface ImagemNaGaleria {
  readonly id: string;
  readonly formato: FormatoDeImagem;
  readonly tamanho: number;
  readonly nomeOriginal: string;
  readonly autorId: string;
  readonly autorNome: string;
  readonly criadoEmTexto: string;
  readonly url: string | null;
}

export interface ComentarioNaUi {
  readonly id: string;
  readonly autorId: string;
  readonly autorNome: string;
  readonly texto: string;
  readonly criadoEmTexto: string;
}

export interface ApontamentoDetalheNaUi extends Omit<ApontamentoResumoNaUi, "temPosicaoVisivel" | "totalComentarios" | "totalImagens" | "endereco"> {
  readonly projetoId: string;
  readonly posicao: PosicaoNaPrancha | null;
  readonly resolvidoNaRevisao: {
    readonly revisaoId: string;
    readonly rxx: string;
    readonly codigo: string;
    readonly endereco: string;
  } | null;
  readonly propagadoParaDocumentos: readonly {
    readonly documentoId: string;
    readonly faseNome: string;
    readonly codigo: string;
    readonly titulo: string;
    readonly endereco: string;
  }[];
  readonly comentarios: readonly ComentarioNaUi[];
  readonly imagens: readonly ImagemNaGaleria[];
  readonly atualizadoEmTexto: string;
}

export interface RevisaoParaEscolhaNaUi {
  readonly revisaoId: string;
  readonly numero: number;
  readonly rxx: string;
  readonly estado: EstadoDaRevisao;
}

export interface DocumentoParaEscolhaNaUi {
  readonly documentoId: string;
  readonly disciplinaId: string;
  readonly faseNome: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly revisoesParaPrancha: readonly RevisaoParaEscolhaNaUi[];
  readonly podeSerRelacionado: boolean;
}

export interface OpcoesParaApontamentoNaUi {
  readonly disciplinas: readonly DisciplinaNaUi[];
  readonly equipes: readonly EquipeSimples[];
  readonly responsaveisElegiveis: readonly ResponsavelNaUi[];
  readonly pavimentos: readonly string[];
  readonly documentos: readonly DocumentoParaEscolhaNaUi[];
  readonly equipeDoAtorId: string | null;
}

/** Formata a linha "Quem vê" para qualquer apontamento de projeto. */
export function descreverQuemVe(
  visibilidade: VisibilidadeDoApontamento,
  equipeDaDisciplinaNome: string | null,
  equipesVisiveis: readonly EquipeSimples[],
): string {
  if (visibilidade === "TODAS_EQUIPES") {
    return "Coordenação e todas as equipes do projeto";
  }
  const base = equipeDaDisciplinaNome
    ? ["Coordenação", equipeDaDisciplinaNome]
    : ["Coordenação (disciplina sem equipe)"];
  if (visibilidade === "INTERNO" || equipesVisiveis.length === 0) {
    return base.join(" · ");
  }
  const extras = equipesVisiveis.map(({ nome }) => nome).join(", ");
  return `${base.join(" · ")} · ${extras}`;
}

/** Verifica na UI se um responsável enxerga o apontamento dada a visibilidade selecionada. */
export function responsavelEnxergaNaUi(
  responsavel: Pick<ResponsavelNaUi, "equipeId">,
  equipeDaDisciplinaId: string | null,
  visibilidade: VisibilidadeDoApontamento,
  equipesVisiveisIds: readonly string[],
): boolean {
  // Coordenação tem equipeId === null e sempre enxerga todos os apontamentos.
  if (responsavel.equipeId === null) return true;
  if (visibilidade === "TODAS_EQUIPES") return true;
  if (equipeDaDisciplinaId !== null && responsavel.equipeId === equipeDaDisciplinaId) return true;
  return visibilidade === "EQUIPES_SELECIONADAS" && equipesVisiveisIds.includes(responsavel.equipeId);
}

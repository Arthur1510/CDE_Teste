import { naoEncontrado } from "@/core/domain/erros";
import type { Formato } from "@/core/domain/formato";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import type { Pasta } from "@/core/domain/pasta";
import { podeVerAcessosAosArquivos, podeVerVersoesInternas } from "@/core/domain/policies";
import type { DocumentoAberto } from "@/core/ports/documento-repository";
import type { EventoDoHistorico } from "@/core/ports/evento-repository";
import { acessarDocumentos, pastasDaPessoa } from "./acessar-documentos";
import type { Contexto } from "./contexto";

interface Fato<Tipo extends string> {
  readonly tipo: Tipo;
  /** O nome, também de quem já saiu do projeto. */
  readonly quem: string;
  readonly quando: Date;
}

interface FatoDoArquivo<Tipo extends string> extends Fato<Tipo> {
  /** Como `R02`. */
  readonly rxx: string;
  readonly formato: Formato;
}

export type EnvioNoHistorico = FatoDoArquivo<"ARQUIVO_ENVIADO"> & {
  /** Nula para quem não pode saber que existe mais de uma. */
  readonly versaoInterna: number | null;
  /** Nulo também para quem não pode lê-lo. */
  readonly oQueMudou: string | null;
};

/** Só para quem `podeVerVersoesInternas`: aos demais, nem a linha. */
export type RevisaoNoHistorico =
  | (Fato<"REVISAO_ARQUIVADA"> & { readonly rxx: string; readonly substituidaPor: string })
  | (Fato<"REVISAO_RETOMADA"> & {
      readonly rxx: string;
      /** A que estava em `WIP`, como `R02`. */
      readonly arquivada: string | null;
      readonly motivo: string | null;
    });

/**
 * O nome atual de cada subpasta. Nulo se era solto na fase ou se a subpasta foi excluída ou não é visível: a tela não
 * pode afirmar nenhuma das três.
 */
export type MudancaDeLugar = Fato<"DOCUMENTO_MOVIDO"> & { readonly de: string | null; readonly para: string | null };

export type AcessoAoArquivo = FatoDoArquivo<"ARQUIVO_BAIXADO" | "PRANCHA_ABERTA"> & { readonly versaoInterna: number };

export type FatoDoDocumento = EnvioNoHistorico | RevisaoNoHistorico | MudancaDeLugar;

export interface HistoricoDoDocumento {
  /** Do mais novo ao mais antigo. */
  readonly eventos: readonly FatoDoDocumento[];
  /** Nulo para quem não é da coordenação. */
  readonly acessos: { readonly total: number; readonly recentes: readonly AcessoAoArquivo[] } | null;
}

/** Cada download é um evento: sem limite, o histórico de uma prancha muito usada não caberia na página. */
export const ACESSOS_RECENTES = 100;

const TIPOS_DOS_EVENTOS = ["ARQUIVO_ENVIADO", "DOCUMENTO_MOVIDO", "REVISAO_ARQUIVADA", "REVISAO_RETOMADA"] as const;
type EventoDoDocumento = EventoDoHistorico<(typeof TIPOS_DOS_EVENTOS)[number]>;

function filtroDosEventos({ revisoes }: DocumentoAberto, veVersoesInternas: boolean) {
  const daRevisao = new Set(revisoes.map(({ id }) => id));
  const daVersaoAtual = new Set(revisoes.flatMap(({ arquivos }) => arquivos.map(({ id }) => id)));
  // Uma mudança anterior ao primeiro envio que a pessoa conhece contaria que houve outro antes dele.
  const inicioDe = ({ criadaEm, arquivos }: DocumentoAberto["revisoes"][number]) =>
    veVersoesInternas
      ? criadaEm.getTime()
      : Math.max(criadaEm.getTime(), Math.min(...arquivos.map(({ criadoEm }) => criadoEm.getTime())));
  const desde = Math.min(...revisoes.map(inicioDe));
  return (evento: EventoDoDocumento): boolean => {
    if (evento.tipo === "DOCUMENTO_MOVIDO") return evento.ocorridoEm.getTime() >= desde;
    if (veVersoesInternas) return daRevisao.has(evento.depois.revisaoId);
    // A troca de revisões cita sempre uma arquivada, que só a equipe e a coordenação veem.
    return evento.tipo === "ARQUIVO_ENVIADO" && daVersaoAtual.has(evento.depois.arquivoId);
  };
}

export const obterHistorico = (
  contexto: Contexto,
  dados: { projetoId: string; documentoId: string },
): Promise<HistoricoDoDocumento> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos, eventos } = repositorios;
    const acessado = await acessarDocumentos(repositorios, contexto, dados.projetoId);
    const { acesso, escopo, disciplinas } = acessado;
    const aberto = await documentos.abrir(escopo, dados.documentoId);
    if (!aberto) throw naoEncontrado();

    const { documento } = aberto;
    const disciplina = disciplinas.find(({ id }) => id === documento.disciplinaId)!;
    const veVersoesInternas = podeVerVersoesInternas(acesso, disciplina);
    const gravados = await eventos.doDocumento(documento.id, TIPOS_DOS_EVENTOS);
    const pastas = await pastasDaPessoa(repositorios, acessado);
    const acessos = podeVerAcessosAosArquivos(acesso)
      ? await eventos.doDocumento(documento.id, ["ARQUIVO_BAIXADO", "PRANCHA_ABERTA"], ACESSOS_RECENTES)
      : null;
    return {
      eventos: gravados.eventos
        .filter(filtroDosEventos(aberto, veVersoesInternas))
        .map((evento) => mostrarEvento(evento, veVersoesInternas, pastas)),
      acessos: acessos && { total: acessos.total, recentes: acessos.eventos.map(mostrarAcesso) },
    };
  });

function mostrarEvento(
  evento: EventoDoDocumento,
  veVersoesInternas: boolean,
  pastas: readonly Pasta[],
): FatoDoDocumento {
  const { autor: quem, ocorridoEm: quando } = evento;
  if (evento.tipo === "DOCUMENTO_MOVIDO") {
    const nomeDe = ({ pastaId }: { pastaId: string | null }) => pastas.find(({ id }) => id === pastaId)?.nome ?? null;
    return { tipo: evento.tipo, quem, quando, de: nomeDe(evento.antes), para: nomeDe(evento.depois) };
  }
  const rxx = codigoDaRevisao(evento.depois.numero);
  if (evento.tipo === "REVISAO_ARQUIVADA") {
    return { tipo: evento.tipo, quem, quando, rxx, substituidaPor: codigoDaRevisao(evento.depois.substituidaPor.numero) };
  }
  if (evento.tipo === "REVISAO_RETOMADA") {
    const { arquivada, motivo } = evento.depois;
    return { tipo: evento.tipo, quem, quando, rxx, arquivada: arquivada && codigoDaRevisao(arquivada.numero), motivo };
  }
  const { formato, versaoInterna, oQueMudou = null } = evento.depois;
  return {
    tipo: evento.tipo,
    quem,
    quando,
    rxx,
    formato,
    versaoInterna: veVersoesInternas ? versaoInterna : null,
    oQueMudou: veVersoesInternas ? oQueMudou : null,
  };
}

const mostrarAcesso = ({
  tipo,
  autor: quem,
  ocorridoEm: quando,
  depois: { numero, formato, versaoInterna },
}: EventoDoHistorico<"ARQUIVO_BAIXADO" | "PRANCHA_ABERTA">): AcessoAoArquivo => ({
  tipo,
  quem,
  quando,
  rxx: codigoDaRevisao(numero),
  formato,
  versaoInterna,
});

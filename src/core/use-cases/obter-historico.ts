import { naoEncontrado } from "@/core/domain/erros";
import type { Formato } from "@/core/domain/formato";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import type { Pasta } from "@/core/domain/pasta";
import { podeVerAcessosAosArquivos, podeVerVersoesInternas } from "@/core/domain/policies";
import { podeVer, type EscopoDeVisibilidade } from "@/core/domain/visibilidade";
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
  | (Fato<"REVISAO_ARQUIVADA"> & {
      readonly rxx: string;
      readonly substituidaPor: string;
      /** Nulo se saiu do `WIP`, por um envio. */
      readonly saiuDe: "COMPARTILHADO" | "PUBLICADO" | null;
    })
  | (Fato<"REVISAO_RETOMADA"> & {
      readonly rxx: string;
      /** A que estava em `WIP`, como `R02`. */
      readonly arquivada: string | null;
      readonly motivo: string | null;
    });

interface FatoDoPedido<Tipo extends string> extends Fato<Tipo> {
  readonly rxx: string;
  readonly versaoInterna: number;
}

/** Também só para quem `podeVerVersoesInternas`. */
export type PedidoNoHistorico =
  | (FatoDoPedido<"APROVACAO_PEDIDA"> & { readonly oQueMudou: string | null })
  | FatoDoPedido<"PEDIDO_CANCELADO">
  | (FatoDoPedido<"PEDIDO_DEVOLVIDO"> & { readonly motivo: string | null; readonly conteudoProprio: boolean });

/** As duas que mudam o que os outros veem. Os dados de quem decidiu e da versão são nulos para quem não pode sabê-los. */
export type MudancaDeEstado =
  | (Fato<"REVISAO_COMPARTILHADA"> & {
      readonly rxx: string;
      readonly versaoInterna: number | null;
      readonly conteudoProprio: boolean | null;
    })
  | (Fato<"REVISAO_PUBLICADA"> & {
      readonly rxx: string;
      readonly ressalvas: string | null;
      readonly conteudoProprio: boolean | null;
    });

/**
 * O nome atual de cada subpasta. Nulo se era solto na fase ou se a subpasta foi excluída ou não é visível: a tela não
 * pode afirmar nenhuma das três.
 */
export type MudancaDeLugar = Fato<"DOCUMENTO_MOVIDO"> & { readonly de: string | null; readonly para: string | null };

export type AcessoAoArquivo = FatoDoArquivo<"ARQUIVO_BAIXADO" | "PRANCHA_ABERTA"> & { readonly versaoInterna: number };

export type FatoDoDocumento =
  | EnvioNoHistorico
  | RevisaoNoHistorico
  | PedidoNoHistorico
  | MudancaDeEstado
  | MudancaDeLugar;

export interface HistoricoDoDocumento {
  /** Do mais novo ao mais antigo. */
  readonly eventos: readonly FatoDoDocumento[];
  /** Nulo para quem não é da coordenação. */
  readonly acessos: { readonly total: number; readonly recentes: readonly AcessoAoArquivo[] } | null;
}

/** Cada download é um evento: sem limite, o histórico de uma prancha muito usada não caberia na página. */
export const ACESSOS_RECENTES = 100;

const TIPOS_DOS_EVENTOS = [
  "ARQUIVO_ENVIADO",
  "DOCUMENTO_MOVIDO",
  "REVISAO_ARQUIVADA",
  "REVISAO_RETOMADA",
  "APROVACAO_PEDIDA",
  "PEDIDO_CANCELADO",
  "PEDIDO_DEVOLVIDO",
  "REVISAO_COMPARTILHADA",
  "REVISAO_PUBLICADA",
] as const;
type EventoDoDocumento = EventoDoHistorico<(typeof TIPOS_DOS_EVENTOS)[number]>;

function filtroDosEventos({ documento, revisoes }: DocumentoAberto, escopo: EscopoDeVisibilidade, veVersoesInternas: boolean) {
  const daRevisao = new Set(revisoes.map(({ id }) => id));
  const daVersaoAtual = new Set(revisoes.flatMap(({ arquivos }) => arquivos.map(({ id }) => id)));
  // Uma mudança anterior ao primeiro envio que a pessoa conhece contaria que houve outro antes dele.
  const inicioDe = ({ criadaEm, arquivos }: DocumentoAberto["revisoes"][number]) =>
    veVersoesInternas
      ? criadaEm.getTime()
      : Math.max(criadaEm.getTime(), Math.min(...arquivos.map(({ criadoEm }) => criadoEm.getTime())));
  const desde = Math.min(...revisoes.map(inicioDe));
  const alcancaCompartilhado = podeVer(escopo, documento, { estado: "COMPARTILHADO" });
  return (evento: EventoDoDocumento): boolean => {
    if (evento.tipo === "DOCUMENTO_MOVIDO") return evento.ocorridoEm.getTime() >= desde;
    if (!daRevisao.has(evento.depois.revisaoId)) return false;
    if (veVersoesInternas || evento.tipo === "REVISAO_PUBLICADA") return true;
    // Sem alcançar o estado, a pessoa só conhece a publicada, e não quando ela foi compartilhada.
    if (evento.tipo === "REVISAO_COMPARTILHADA") return alcancaCompartilhado;
    // A troca de revisões cita sempre uma arquivada, e o pedido é assunto da equipe e da coordenação.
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
        .filter(filtroDosEventos(aberto, escopo, veVersoesInternas))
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
  const comum = { quem, quando, rxx: codigoDaRevisao(evento.depois.numero) };
  const soInterno = <T>(valor: T) => (veVersoesInternas ? valor : null);
  switch (evento.tipo) {
    case "REVISAO_ARQUIVADA": {
      const { substituidaPor, saiuDe = null } = evento.depois;
      return { tipo: evento.tipo, ...comum, substituidaPor: codigoDaRevisao(substituidaPor.numero), saiuDe };
    }
    case "REVISAO_RETOMADA": {
      const { arquivada, motivo } = evento.depois;
      return { tipo: evento.tipo, ...comum, arquivada: arquivada && codigoDaRevisao(arquivada.numero), motivo };
    }
    case "APROVACAO_PEDIDA": {
      const { versao, oQueMudou } = evento.depois;
      return { tipo: evento.tipo, ...comum, versaoInterna: versao, oQueMudou };
    }
    case "PEDIDO_CANCELADO":
      return { tipo: evento.tipo, ...comum, versaoInterna: evento.depois.versao };
    case "PEDIDO_DEVOLVIDO": {
      const { versao, motivo, conteudoProprio } = evento.depois;
      return { tipo: evento.tipo, ...comum, versaoInterna: versao, motivo, conteudoProprio };
    }
    case "REVISAO_COMPARTILHADA": {
      const { versao, conteudoProprio } = evento.depois;
      const daDecisao = { versaoInterna: soInterno(versao), conteudoProprio: soInterno(conteudoProprio) };
      return { tipo: evento.tipo, ...comum, ...daDecisao };
    }
    case "REVISAO_PUBLICADA": {
      const { ressalvas, conteudoProprio } = evento.depois;
      return { tipo: evento.tipo, ...comum, ressalvas, conteudoProprio: soInterno(conteudoProprio) };
    }
    case "ARQUIVO_ENVIADO": {
      const { formato, versaoInterna, oQueMudou = null } = evento.depois;
      const doArquivo = { versaoInterna: soInterno(versaoInterna), oQueMudou: soInterno(oQueMudou) };
      return { tipo: evento.tipo, ...comum, formato, ...doArquivo };
    }
  }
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

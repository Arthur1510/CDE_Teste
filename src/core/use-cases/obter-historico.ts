import { naoEncontrado } from "@/core/domain/erros";
import type { Formato } from "@/core/domain/formato";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import type { Pasta } from "@/core/domain/pasta";
import { podeVerAcessosAosArquivos, podeVerVersoesInternas } from "@/core/domain/policies";
import type { DocumentoAberto } from "@/core/ports/documento-repository";
import type { EventoDoHistorico } from "@/core/ports/evento-repository";
import { acessarDocumentos, disciplinasQueOrganiza } from "./acessar-documentos";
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
};

/**
 * O nome atual de cada subpasta. Nulo se era solto na fase ou se a subpasta foi excluída ou não é visível: a tela não
 * pode afirmar nenhuma das três.
 */
export type MudancaDeLugar = Fato<"DOCUMENTO_MOVIDO"> & { readonly de: string | null; readonly para: string | null };

export type AcessoAoArquivo = FatoDoArquivo<"ARQUIVO_BAIXADO" | "PRANCHA_ABERTA"> & { readonly versaoInterna: number };

export interface HistoricoDoDocumento {
  /** Envios e movimentações, do mais novo ao mais antigo. */
  readonly eventos: readonly (EnvioNoHistorico | MudancaDeLugar)[];
  /** Nulo para quem não é da coordenação. */
  readonly acessos: { readonly total: number; readonly recentes: readonly AcessoAoArquivo[] } | null;
}

/** Cada download é um evento: sem limite, o histórico de uma prancha muito usada não caberia na página. */
export const ACESSOS_RECENTES = 100;

type EnvioOuMudanca = EventoDoHistorico<"ARQUIVO_ENVIADO" | "DOCUMENTO_MOVIDO">;

function filtroDosEventos({ revisoes }: DocumentoAberto, veVersoesInternas: boolean) {
  const daRevisao = new Set(revisoes.map(({ id }) => id));
  const daVersaoAtual = new Set(revisoes.flatMap(({ arquivos }) => arquivos.map(({ id }) => id)));
  // Uma mudança anterior à primeira revisão visível contaria que o documento já existia antes dela.
  const desde = Math.min(...revisoes.map(({ criadaEm }) => criadaEm.getTime()));
  return (evento: EnvioOuMudanca): boolean => {
    if (evento.tipo === "DOCUMENTO_MOVIDO") return evento.ocorridoEm.getTime() >= desde;
    return veVersoesInternas ? daRevisao.has(evento.depois.revisaoId) : daVersaoAtual.has(evento.depois.arquivoId);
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
    const gravados = await eventos.doDocumento(documento.id, ["ARQUIVO_ENVIADO", "DOCUMENTO_MOVIDO"]);
    const { pastas } = await documentos.arvore(escopo, disciplinasQueOrganiza(acessado));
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
  evento: EnvioOuMudanca,
  veVersoesInternas: boolean,
  pastas: readonly Pasta[],
): EnvioNoHistorico | MudancaDeLugar {
  const { autor: quem, ocorridoEm: quando } = evento;
  if (evento.tipo === "DOCUMENTO_MOVIDO") {
    const nomeDe = ({ pastaId }: { pastaId: string | null }) => pastas.find(({ id }) => id === pastaId)?.nome ?? null;
    return { tipo: evento.tipo, quem, quando, de: nomeDe(evento.antes), para: nomeDe(evento.depois) };
  }
  const { numero, formato, versaoInterna } = evento.depois;
  return {
    tipo: evento.tipo,
    quem,
    quando,
    rxx: codigoDaRevisao(numero),
    formato,
    versaoInterna: veVersoesInternas ? versaoInterna : null,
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

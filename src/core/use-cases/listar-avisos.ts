import { textoDoAviso, type FatoDoAviso, type TipoDeAviso } from "@/core/domain/aviso";
import type { Fase } from "@/core/domain/fase";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import type { ArvoreVisivel } from "@/core/ports/documento-repository";
import type { AvisoGravado, FiltroDeAvisos, GrupoGravado } from "@/core/ports/notificacao-repository";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { acessarAvisos, disciplinasQueOrganiza, type AvisosAcessados } from "./acessar-documentos";
import type { Contexto } from "./contexto";
import { leitorDe, lerNumeroDaPagina, type ParametrosDaUrl } from "./parametros-da-url";

export const AVISOS_POR_PAGINA = 20;

export type DestinoDoAviso =
  | { readonly tipo: "PEDIDO"; readonly revisaoId: string }
  | { readonly tipo: "REVISAO"; readonly documentoId: string; readonly rxx: string }
  | { readonly tipo: "APONTAMENTO"; readonly apontamentoId: string }
  /** Sem `disciplinaId`, "Todos os documentos": no lugar liberado ainda não há nada que a pessoa veja. */
  | { readonly tipo: "PASTA"; readonly disciplinaId?: string; readonly fase?: Fase; readonly pastaId?: string };

export interface ItemDoAviso {
  readonly id: string;
  /** A frase dele sozinho. */
  readonly texto: string;
  /** Como `RIA-ARQ-EX-PL-F001-R02`. Nulo se não é de uma revisão. */
  readonly codigo: string | null;
  /** O da revisão ou o do apontamento. */
  readonly titulo: string | null;
  /** O motivo da devolução ou as ressalvas da publicação. */
  readonly detalhe: { readonly rotulo: "Motivo" | "Ressalvas"; readonly texto: string } | null;
  readonly ocorridoEm: Date;
  readonly lido: boolean;
  readonly destino: DestinoDoAviso;
}

export interface AvisoListado {
  /** O que `marcarAvisoLido` recebe. */
  readonly grupo: string;
  readonly tipo: TipoDeAviso;
  readonly texto: string;
  /** A do item mais novo. */
  readonly ocorridoEm: Date;
  /** Falso se algum item ainda não foi lido. */
  readonly lido: boolean;
  /** Ao menos um, do mais novo ao mais antigo; no mesmo horário, pelo código. */
  readonly itens: readonly ItemDoAviso[];
}

export interface AvisosListados {
  readonly filtro: FiltroDeAvisos;
  /** Com este filtro, em todas as páginas. */
  readonly total: number;
  readonly pagina: number;
  readonly porPagina: number;
  readonly avisos: readonly AvisoListado[];
  /** O mesmo número do sino. */
  readonly naoLidos: number;
  /** O que `marcarAvisoLido` e `marcarTodosOsAvisosLidos` recebem. Nulo: a pessoa não tem nenhum aviso, lido ou não. */
  readonly ultimoId: string | null;
}

/** O fato sem o que a pessoa não pode saber dele, mesmo podendo ver o aviso. */
interface FatoVisivel {
  readonly fato: FatoDoAviso;
  readonly detalhe: ItemDoAviso["detalhe"];
  readonly destino: DestinoDoAviso;
}

const SEM_NADA = {
  revisao: null,
  baixada: null,
  pedidoAprovado: false,
  comRessalvas: false,
  apontamento: null,
  lugar: null,
} as const;

function daRevisao(
  { tipo, disciplina }: GrupoGravado,
  { quem, numeroDaBaixada, submissao }: AvisoGravado,
  revisao: NonNullable<AvisoGravado["revisao"]>,
  daEquipe: readonly string[],
): FatoVisivel {
  const rxx = codigoDaRevisao(revisao.numero);
  const publicada = tipo === "REVISAO_PUBLICADA" || (tipo === "REVISAO_SUBSTITUIDA" && submissao === null);
  const ressalvas = publicada ? revisao.ressalvas : null;
  const motivo = tipo === "PEDIDO_DEVOLVIDO" ? (submissao?.motivo ?? null) : null;
  return {
    fato: {
      ...SEM_NADA,
      quem,
      revisao: `${revisao.codigo}-${rxx}`,
      baixada: numeroDaBaixada === null ? null : codigoDaRevisao(numeroDaBaixada),
      pedidoAprovado: submissao !== null && daEquipe.includes(disciplina.id),
      comRessalvas: ressalvas !== null,
    },
    detalhe:
      motivo !== null
        ? { rotulo: "Motivo", texto: motivo }
        : ressalvas !== null
          ? { rotulo: "Ressalvas", texto: ressalvas }
          : null,
    destino:
      tipo === "PEDIDO_DE_APROVACAO"
        ? { tipo: "PEDIDO", revisaoId: revisao.id }
        : { tipo: "REVISAO", documentoId: revisao.documentoId, rxx },
  };
}

function daLiberacao(
  { disciplinaId, fase, pastaId }: NonNullable<AvisoGravado["liberacao"]>,
  { contagens, pastas }: ArvoreVisivel,
): Pick<FatoVisivel, "destino"> & Pick<FatoDoAviso, "lugar"> {
  if (pastaId !== null) {
    const pasta = pastas.find(({ id }) => id === pastaId);
    // Sem nada que a pessoa veja, nem o nome da subpasta nem o lugar dela podem aparecer (Invariante 2).
    if (!pasta) return { lugar: null, destino: { tipo: "PASTA" } };
    return { lugar: { fase: pasta.fase, pasta: pasta.nome }, destino: { tipo: "PASTA", disciplinaId, fase: pasta.fase, pastaId } };
  }
  const temAlgo = contagens.some((lugar) => lugar.disciplinaId === disciplinaId && (fase === null || lugar.fase === fase));
  return {
    lugar: fase && { fase, pasta: null },
    destino: { tipo: "PASTA", ...(temAlgo && { disciplinaId, ...(fase && { fase }) }) },
  };
}

function lerFato(grupo: GrupoGravado, aviso: AvisoGravado, daEquipe: readonly string[], arvore: ArvoreVisivel): FatoVisivel {
  const { quem, revisao, apontamento, liberacao } = aviso;
  if (revisao) return daRevisao(grupo, aviso, revisao, daEquipe);
  if (apontamento) {
    return {
      fato: { ...SEM_NADA, quem, apontamento: apontamento.titulo },
      detalhe: null,
      destino: { tipo: "APONTAMENTO", apontamentoId: apontamento.id },
    };
  }
  const { lugar, destino } = daLiberacao(liberacao!, arvore);
  return { fato: { ...SEM_NADA, quem, lugar }, detalhe: null, destino };
}

const COMPARADOR = new Intl.Collator("pt-BR", { numeric: true });
/** Como na tela, que não mostra os segundos: os de um lote são gravados um depois do outro, em qualquer ordem. */
const minutoDe = ({ ocorridoEm }: ItemDoAviso) => Math.floor(ocorridoEm.getTime() / 60_000);

const ordenarItens = (itens: readonly ItemDoAviso[]): ItemDoAviso[] =>
  itens.toSorted((a, b) => minutoDe(b) - minutoDe(a) || COMPARADOR.compare(a.codigo ?? "", b.codigo ?? ""));

const SEM_ARVORE: ArvoreVisivel = { contagens: [], pastas: [] };

/** Como a pessoa lê os grupos que o repositório trouxe com o escopo dela, na mesma transação. */
export async function montarAvisos(
  { documentos }: Repositorios,
  acessado: AvisosAcessados,
  grupos: readonly GrupoGravado[],
): Promise<AvisoListado[]> {
  const arvore = grupos.some(({ tipo }) => tipo === "ACESSO_A_PASTA")
    ? await documentos.arvore(acessado.escopo, disciplinasQueOrganiza(acessado))
    : SEM_ARVORE;
  const { daEquipe } = acessado.escopoDosAvisos;

  return grupos.map((grupo): AvisoListado => {
    const { tipo, disciplina } = grupo;
    const lidos = grupo.avisos.map((aviso) => ({ aviso, ...lerFato(grupo, aviso, daEquipe, arvore) }));
    const escrever = (fatos: readonly FatoDoAviso[]) => textoDoAviso({ tipo, disciplina: disciplina.nome, fatos });
    return {
      grupo: grupo.grupo,
      tipo,
      texto: escrever(lidos.map(({ fato }) => fato)),
      ocorridoEm: grupo.avisos[0].ocorridoEm,
      lido: grupo.avisos.every(({ lido }) => lido),
      itens: ordenarItens(
        lidos.map(({ aviso: { id, ocorridoEm, lido, revisao, apontamento }, fato, detalhe, destino }) => ({
          id,
          texto: escrever([fato]),
          codigo: fato.revisao,
          titulo: revisao?.titulo ?? apontamento?.titulo ?? null,
          detalhe,
          ocorridoEm,
          lido,
          destino,
        })),
      ),
    };
  });
}

/**
 * A página Avisos. Lê da URL `filtro` (`todos`; o padrão são os não lidos) e `pagina`. Só para quem é membro: os
 * demais, inclusive o administrador geral, recebem `NAO_ENCONTRADO`.
 */
export const listarAvisos = (
  contexto: Contexto,
  dados: { readonly projetoId: string; readonly parametros?: ParametrosDaUrl },
): Promise<AvisosListados> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const acessado = await acessarAvisos(repositorios, contexto, dados.projetoId);
    const { escopoDosAvisos } = acessado;
    const ler = leitorDe(dados.parametros ?? {});
    const filtro: FiltroDeAvisos = ler("filtro") === "todos" ? "TODOS" : "NAO_LIDOS";
    const pagina = lerNumeroDaPagina(ler);

    const { total, grupos, ultimoId } = await repositorios.avisos.listar(escopoDosAvisos, {
      filtro,
      pagina,
      porPagina: AVISOS_POR_PAGINA,
    });
    const avisos = await montarAvisos(repositorios, acessado, grupos);
    const naoLidos = filtro === "NAO_LIDOS" ? total : await repositorios.avisos.contarNaoLidos(escopoDosAvisos);
    return { filtro, total, pagina, porPagina: AVISOS_POR_PAGINA, avisos, naoLidos, ultimoId };
  });

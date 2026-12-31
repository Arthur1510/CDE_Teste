import { ESTADOS, type EstadoDaRevisao, type Revisao } from "./documento";
import type { Membro } from "./membro";
import {
  escopoDeVisibilidade,
  revisoesVisiveis,
  type DadosDaVisibilidade,
  type LocalDoDocumento,
} from "./visibilidade";

export interface DocumentoNoLugar {
  readonly documento: LocalDoDocumento;
  /** Todas, não só as que quem faz a mudança vê. */
  readonly revisoes: readonly Pick<Revisao, "id" | "estado">[];
}

/** Tudo o que decide quem vê os documentos alcançados pela mudança, antes ou depois dela. */
export interface SituacaoDoAcesso {
  readonly dados: DadosDaVisibilidade;
  readonly documentos: readonly DocumentoNoLugar[];
}

export interface AcessoMudado {
  readonly membro: Membro;
  /** Só os que mudaram, na ordem de `ESTADOS`. */
  readonly estados: readonly EstadoDaRevisao[];
}

/** Uma pessoa pode estar nas duas listas, cada qual com um estado. */
export interface MudancaDeAcesso {
  readonly ganham: readonly AcessoMudado[];
  readonly perdem: readonly AcessoMudado[];
}

/** O estado de cada revisão visível, por `id`. */
function vistasPor(
  membro: Membro,
  { dados, documentos }: SituacaoDoAcesso,
  agora: Date,
): ReadonlyMap<string, EstadoDaRevisao> {
  const escopo = escopoDeVisibilidade(membro, dados, agora);
  return new Map(
    documentos.flatMap(({ documento, revisoes }) =>
      revisoesVisiveis(escopo, documento, revisoes).map(({ id, estado }) => [id, estado] as const),
    ),
  );
}

/**
 * Compara o que cada membro ativo vê, pela mesma regra das consultas. Olhar só para as liberações diria que ganhou
 * acesso quem já o tinha pelo papel ou por outra liberação.
 */
export function mudancaDeAcesso(
  membros: readonly Membro[],
  antes: SituacaoDoAcesso,
  depois: SituacaoDoAcesso,
  agora: Date,
): MudancaDeAcesso {
  const comparados = membros.map((membro) => ({
    membro,
    via: vistasPor(membro, antes, agora),
    ve: vistasPor(membro, depois, agora),
  }));
  const soEm = (umas: ReadonlyMap<string, EstadoDaRevisao>, outras: ReadonlyMap<string, EstadoDaRevisao>) =>
    ESTADOS.filter((estado) => [...umas].some(([id, dela]) => dela === estado && !outras.has(id)));
  const comAlgum = (mudados: readonly AcessoMudado[]) => mudados.filter(({ estados }) => estados.length > 0);
  return {
    ganham: comAlgum(comparados.map(({ membro, via, ve }) => ({ membro, estados: soEm(ve, via) }))),
    perdem: comAlgum(comparados.map(({ membro, via, ve }) => ({ membro, estados: soEm(via, ve) }))),
  };
}

import type { Disciplina } from "./disciplina";
import { ESTADOS, type Documento, type EstadoDaRevisao, type Revisao } from "./documento";
import type { Fase } from "./fase";
import { liberacaoParaOMembro, situacaoDaLiberacao, type LiberacaoPasta } from "./liberacao-pasta";
import type { Membro } from "./membro";
import { comDescendentes, type Pasta } from "./pasta";

/** Uma lista vazia não alcança nada: só `TODAS` quer dizer todas. */
export type Recorte<T extends string> = "TODAS" | readonly T[];

/** Alcança o que atende aos quatro recortes ao mesmo tempo. */
export interface RegraDeVisibilidade {
  readonly estados: readonly EstadoDaRevisao[];
  readonly disciplinas: Recorte<string>;
  readonly fases: Recorte<Fase>;
  /** Com uma lista, o documento solto na fase fica de fora. */
  readonly pastas: Recorte<string>;
}

/**
 * Só dados, para o repositório traduzir para SQL (ADR-004). Basta uma regra alcançar; sem nenhuma, nada é visível.
 * O projeto vem junto porque `TODAS` não pode atravessar para outro.
 */
export interface EscopoDeVisibilidade {
  readonly projetoId: string;
  readonly regras: readonly RegraDeVisibilidade[];
}

export interface DadosDaVisibilidade {
  readonly disciplinasDoProjeto: readonly Pick<Disciplina, "id" | "equipeId">[];
  readonly fasesDaObra: readonly Fase[];
  readonly liberacoes: readonly LiberacaoPasta[];
  /** Todas as subpastas do projeto: a árvore das liberações sai daqui. */
  readonly pastas: readonly Pasta[];
}

const EM_TUDO = { disciplinas: "TODAS", fases: "TODAS", pastas: "TODAS" } as const;

function regrasDoPapel(
  membro: Membro,
  { disciplinasDoProjeto, fasesDaObra }: DadosDaVisibilidade,
): RegraDeVisibilidade[] {
  switch (membro.papel) {
    case "COORDENADOR":
      return [{ ...EM_TUDO, estados: ESTADOS }];
    case "PROJETISTA": {
      const daEquipe = disciplinasDoProjeto.filter(({ equipeId }) => equipeId === membro.equipeId);
      return [
        { ...EM_TUDO, estados: ["COMPARTILHADO", "PUBLICADO", "ARQUIVADO"] },
        { ...EM_TUDO, estados: ["WIP"], disciplinas: daEquipe.map(({ id }) => id) },
      ];
    }
    case "OBRA":
      return [{ ...EM_TUDO, estados: ["PUBLICADO"], fases: fasesDaObra }];
    case "LEITOR":
      return [{ ...EM_TUDO, estados: ["PUBLICADO"] }];
  }
}

const regraDaLiberacao = (
  { estados, disciplinaId, fase, pastaId }: LiberacaoPasta,
  pastas: readonly Pasta[],
): RegraDeVisibilidade => ({
  estados,
  disciplinas: [disciplinaId],
  fases: fase === null ? "TODAS" : [fase],
  pastas: pastaId === null ? "TODAS" : comDescendentes(pastaId, pastas),
});

const alcancaAlgo = ({ estados, disciplinas, fases, pastas }: RegraDeVisibilidade) =>
  [estados, disciplinas, fases, pastas].every(({ length }) => length > 0);

/** Não recebe a marca de administrador geral, para que ela não possa ampliar o que se vê (ADR-011). */
export function escopoDeVisibilidade(membro: Membro, dados: DadosDaVisibilidade, agora: Date): EscopoDeVisibilidade {
  const { projetoId } = membro;
  if (membro.encerradoEm !== null) return { projetoId, regras: [] };
  const validas = dados.liberacoes.filter(
    (liberacao) => liberacaoParaOMembro(liberacao, membro) && situacaoDaLiberacao(liberacao, agora) === "VALIDA",
  );
  const regras = [
    ...regrasDoPapel(membro, dados),
    ...validas.map((liberacao) => regraDaLiberacao(liberacao, dados.pastas)),
  ];
  return { projetoId, regras: regras.filter(alcancaAlgo) };
}

/** Os que a pessoa pode ver no projeto, tenham documentos ou não. */
export const estadosAlcancados = ({ regras }: EscopoDeVisibilidade): EstadoDaRevisao[] =>
  ESTADOS.filter((estado) => regras.some(({ estados }) => estados.includes(estado)));

export type LocalDoDocumento = Pick<Documento, "projetoId" | "disciplinaId" | "fase" | "pastaId">;

const inclui = <T extends string>(recorte: Recorte<T>, valor: T | null): boolean =>
  recorte === "TODAS" || (valor !== null && recorte.includes(valor));

export const podeVer = (
  { projetoId, regras }: EscopoDeVisibilidade,
  documento: LocalDoDocumento,
  { estado }: Pick<Revisao, "estado">,
): boolean =>
  projetoId === documento.projetoId &&
  regras.some(
    ({ estados, disciplinas, fases, pastas }) =>
      estados.includes(estado) &&
      inclui(disciplinas, documento.disciplinaId) &&
      inclui(fases, documento.fase) &&
      inclui(pastas, documento.pastaId),
  );

/** As que `revisaoVigente`, `revisaoExibida` e as demais funções de `documento.ts` esperam. */
export const revisoesVisiveis = <T extends Pick<Revisao, "estado">>(
  escopo: EscopoDeVisibilidade,
  documento: LocalDoDocumento,
  revisoes: readonly T[],
): T[] => revisoes.filter((revisao) => podeVer(escopo, documento, revisao));

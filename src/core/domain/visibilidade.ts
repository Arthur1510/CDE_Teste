import type { ApontamentoDeProjeto, ApontamentoRfi } from "./apontamento";
import type { Disciplina } from "./disciplina";
import { ESTADOS, type Arquivo, type Documento, type EstadoDaRevisao, type Revisao } from "./documento";
import type { Fase } from "./fase";
import { liberacaoParaOMembro, situacaoDaLiberacao, type LiberacaoPasta } from "./liberacao-pasta";
import type { Funcao, Membro } from "./membro";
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

type DadosDoPapel = Pick<DadosDaVisibilidade, "disciplinasDoProjeto" | "fasesDaObra">;

function regrasDoPapel(funcao: Funcao, { disciplinasDoProjeto, fasesDaObra }: DadosDoPapel): RegraDeVisibilidade[] {
  switch (funcao.papel) {
    case "COORDENADOR":
      return [{ ...EM_TUDO, estados: ESTADOS }];
    case "PROJETISTA": {
      const daEquipe = disciplinasDoProjeto.filter(({ equipeId }) => equipeId === funcao.equipeId);
      return [
        { ...EM_TUDO, estados: ["COMPARTILHADO", "PUBLICADO"] },
        // Uma arquivada pode nunca ter saído do WIP: para as outras equipes, nenhuma aparece (ADR-013).
        { ...EM_TUDO, estados: ["WIP", "ARQUIVADO"], disciplinas: daEquipe.map(({ id }) => id) },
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

/** Nulo é o nível inteiro: só o alcança a regra que não recorta aquele nível. */
export interface Lugar {
  readonly disciplinaId: string;
  readonly fase: Fase | null;
  readonly pastaId: string | null;
}

const alcancaLugar = (
  { disciplinas, fases, pastas }: Omit<RegraDeVisibilidade, "estados">,
  { disciplinaId, fase, pastaId }: Lugar,
): boolean => inclui(disciplinas, disciplinaId) && inclui(fases, fase) && inclui(pastas, pastaId);

export const podeVer = (
  { projetoId, regras }: EscopoDeVisibilidade,
  documento: LocalDoDocumento,
  { estado }: Pick<Revisao, "estado">,
): boolean =>
  projetoId === documento.projetoId &&
  regras.some((regra) => regra.estados.includes(estado) && alcancaLugar(regra, documento));

/** As que `revisaoVigente`, `revisaoExibida` e as demais funções de `documento.ts` esperam. */
export const revisoesVisiveis = <T extends Pick<Revisao, "estado">>(
  escopo: EscopoDeVisibilidade,
  documento: LocalDoDocumento,
  revisoes: readonly T[],
): T[] => revisoes.filter((revisao) => podeVer(escopo, documento, revisao));

export type QuemPeloPapel = "COORDENACAO" | "EQUIPE" | "OUTRAS_EQUIPES" | "LEITORES" | "OBRA";

export interface AcessoPeloPapel {
  readonly quem: QuemPeloPapel;
  /** Na ordem de `ESTADOS`. Vazia: não vê nada ali. */
  readonly estados: readonly EstadoDaRevisao[];
  /** Nula: em todas as fases do lugar. Uma lista só aparece na disciplina inteira. */
  readonly soNasFases: readonly Fase[] | null;
}

/**
 * O que cada papel vê em um lugar, sem contar as liberações, pelas mesmas regras das consultas. `EQUIPE` é a da
 * disciplina, e falta se ela está sem equipe. `previstas`: as fases da disciplina.
 */
export function acessoPeloPapel(lugar: Lugar, previstas: readonly Fase[], dados: DadosDoPapel): AcessoPeloPapel[] {
  const equipeId = dados.disciplinasDoProjeto.find(({ id }) => id === lugar.disciplinaId)?.equipeId ?? null;
  const funcoes: readonly (readonly [QuemPeloPapel, Funcao])[] = [
    ["COORDENACAO", { papel: "COORDENADOR", equipeId: null }],
    ...(equipeId === null ? [] : [["EQUIPE", { papel: "PROJETISTA", equipeId }] as const]),
    // Nenhuma equipe tem este `id`: é como estar em uma que não responde pela disciplina.
    ["OUTRAS_EQUIPES", { papel: "PROJETISTA", equipeId: "" }],
    ["LEITORES", { papel: "LEITOR", equipeId: null }],
    ["OBRA", { papel: "OBRA", equipeId: null }],
  ];
  const fases = lugar.fase === null ? previstas : [lugar.fase];
  return funcoes.map(([quem, funcao]) => {
    const regras = regrasDoPapel(funcao, dados);
    const visiveisNa = (fase: Fase) =>
      regras.filter((regra) => alcancaLugar(regra, { ...lugar, fase })).flatMap(({ estados }) => estados);
    const comAlgo = fases.filter((fase) => visiveisNa(fase).length > 0);
    const vistos = comAlgo.flatMap(visiveisNa);
    return {
      quem,
      estados: ESTADOS.filter((estado) => vistos.includes(estado)),
      soNasFases: comAlgo.length === 0 || comAlgo.length === fases.length ? null : comAlgo,
    };
  });
}

/** As do próprio lugar e as dos níveis acima. `pastas` são ao menos as do par. */
export const liberacoesDoLugar = (
  liberacoes: readonly LiberacaoPasta[],
  lugar: Lugar,
  pastas: readonly Pasta[],
): LiberacaoPasta[] => liberacoes.filter((liberacao) => alcancaLugar(regraDaLiberacao(liberacao, pastas), lugar));

/**
 * Só dados, para o repositório traduzir para SQL (ADR-004/ADR-010).
 * Nunca recebe liberações de pasta nem `adminGeral` (Invariante 2 / ADR-011).
 */
export type EscopoDeApontamentos =
  | { readonly projetoId: string; readonly acesso: "NENHUM" }
  | { readonly projetoId: string; readonly acesso: "TODOS_PROJETO" }
  | {
      readonly projetoId: string;
      readonly acesso: "PROJETISTA";
      readonly equipeId: string;
      readonly disciplinasDaEquipe: readonly string[];
    };

/** Independente de liberações de pasta e de `adminGeral`: OBRA e LEITOR não veem apontamentos `PROJETO`. */
export function escopoDeApontamentos(
  membro: Membro,
  disciplinasDoProjeto: readonly Pick<Disciplina, "id" | "equipeId">[],
): EscopoDeApontamentos {
  const { projetoId } = membro;
  if (membro.encerradoEm !== null) return { projetoId, acesso: "NENHUM" };
  switch (membro.papel) {
    case "COORDENADOR":
      return { projetoId, acesso: "TODOS_PROJETO" };
    case "PROJETISTA": {
      const disciplinasDaEquipe = disciplinasDoProjeto
        .filter(({ equipeId }) => equipeId === membro.equipeId)
        .map(({ id }) => id);
      return { projetoId, acesso: "PROJETISTA", equipeId: membro.equipeId, disciplinasDaEquipe };
    }
    case "OBRA":
    case "LEITOR":
      return { projetoId, acesso: "NENHUM" };
  }
}

type ApontamentoParaEscopo =
  | Pick<ApontamentoDeProjeto, "projetoId" | "tipo" | "disciplinaId" | "visibilidade" | "equipesVisiveisIds">
  | Pick<ApontamentoRfi, "projetoId" | "tipo">;

export function podeVerApontamento(escopo: EscopoDeApontamentos, apontamento: ApontamentoParaEscopo): boolean {
  if (escopo.projetoId !== apontamento.projetoId) return false;
  if (apontamento.tipo !== "PROJETO") return false;
  switch (escopo.acesso) {
    case "NENHUM":
      return false;
    case "TODOS_PROJETO":
      return true;
    case "PROJETISTA":
      if (apontamento.visibilidade === "TODAS_EQUIPES") return true;
      if (escopo.disciplinasDaEquipe.includes(apontamento.disciplinaId)) return true;
      return (
        apontamento.visibilidade === "EQUIPES_SELECIONADAS" &&
        apontamento.equipesVisiveisIds.includes(escopo.equipeId)
      );
  }
}

export interface OrigemDaPosicao {
  readonly documento: LocalDoDocumento;
  readonly revisao: Pick<Revisao, "estado" | "versaoAtual">;
  readonly arquivo: Pick<Arquivo, "versaoInterna">;
}

/**
 * A marca no PDF só aparece se quem consulta vê a revisão de origem e pode ver aquele arquivo
 * (se de versão interna anterior à `versaoAtual`, exige `podeVerVersoesInternas`).
 */
export function podeVerPosicaoNaPrancha(
  escopoDeDocumentos: EscopoDeVisibilidade,
  verVersoesInternas: boolean,
  origem: OrigemDaPosicao | null,
): boolean {
  if (origem === null) return false;
  if (!podeVer(escopoDeDocumentos, origem.documento, origem.revisao)) return false;
  if (origem.arquivo.versaoInterna < origem.revisao.versaoAtual && !verVersoesInternas) return false;
  return true;
}

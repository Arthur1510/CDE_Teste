import type { Disciplina } from "./disciplina";
import { conflito, invalido, naoEncontrado } from "./erros";
import { lerNome } from "./nome";

export interface Equipe {
  readonly id: string;
  readonly projetoId: string;
  readonly nome: string;
}

export const novaEquipe = (dados: { projetoId: string; nome: string }): Equipe => ({
  id: crypto.randomUUID(),
  projetoId: dados.projetoId,
  nome: lerNome(dados.nome),
});

/** Devolve só as disciplinas que mudam: as que entram na equipe e as que ficam livres. */
export function atribuirDisciplinas(dados: {
  equipe: Equipe;
  escolhidas: readonly string[];
  disciplinasDoProjeto: readonly Disciplina[];
  equipesDoProjeto: readonly Equipe[];
}): Disciplina[] {
  const { equipe, disciplinasDoProjeto, equipesDoProjeto } = dados;
  const escolhidas = new Set(dados.escolhidas);
  if (escolhidas.size === 0) throw invalido("Escolha ao menos uma disciplina.", "disciplinas");

  for (const id of escolhidas) {
    const disciplina = disciplinasDoProjeto.find((d) => d.id === id && d.projetoId === equipe.projetoId);
    if (!disciplina) throw naoEncontrado();
    if (disciplina.equipeId !== null && disciplina.equipeId !== equipe.id) {
      const dona = equipesDoProjeto.find((e) => e.id === disciplina.equipeId);
      throw conflito(
        `A disciplina ${disciplina.nome} (${disciplina.codigo}) já pertence ${dona ? `à equipe ${dona.nome}` : "a outra equipe"}.`,
        "disciplinas",
      );
    }
  }

  return disciplinasDoProjeto
    .filter((d) => escolhidas.has(d.id) !== (d.equipeId === equipe.id))
    .map((d) => ({ ...d, equipeId: escolhidas.has(d.id) ? equipe.id : null }));
}

/** O que o painel mostrava ao abrir. */
export interface OrigemDaEquipe {
  readonly nome: string;
  /** O `id` de cada disciplina da equipe, em qualquer ordem. */
  readonly disciplinas: readonly string[];
}

/** `atual` e `disciplinasDoProjeto` precisam ter sido lidas depois de `IProjetoRepository.bloquear`. */
export function conferirOrigemDaEquipe(
  atual: Equipe,
  disciplinasDoProjeto: readonly Disciplina[],
  origem: OrigemDaEquipe,
): void {
  const daOrigem = new Set(origem.disciplinas);
  const daEquipe = new Set(disciplinasDoProjeto.filter(({ equipeId }) => equipeId === atual.id).map(({ id }) => id));
  if (atual.nome !== origem.nome || daEquipe.symmetricDifference(daOrigem).size > 0) {
    throw conflito("Outra pessoa mudou esta equipe ou as disciplinas dela. Recarregue a página para ver a versão atual.");
  }
}

export interface DivisaoDoProjeto {
  readonly disciplinasDoProjeto: readonly Disciplina[];
  readonly equipesDoProjeto: readonly Equipe[];
}

/** Toda equipe tem ao menos uma disciplina, também quando a mudança parte da disciplina. */
export function motivoParaManterNaEquipe(
  disciplina: Disciplina,
  { disciplinasDoProjeto, equipesDoProjeto }: DivisaoDoProjeto,
): string | null {
  const equipe = equipesDoProjeto.find(({ id }) => id === disciplina.equipeId);
  if (!equipe) return null;
  const haOutra = disciplinasDoProjeto.some(({ id, equipeId }) => id !== disciplina.id && equipeId === equipe.id);
  return haOutra
    ? null
    : `Esta é a única disciplina da equipe ${equipe.nome}. Dê outra à equipe ou exclua a equipe antes.`;
}

export function conferirSaidaDaEquipe(disciplina: Disciplina, divisao: DivisaoDoProjeto, campo?: string): void {
  const motivo = motivoParaManterNaEquipe(disciplina, divisao);
  if (motivo) throw conflito(motivo, campo);
}

export interface OcupacaoDaEquipe {
  readonly membrosAtivos: number;
  /** Inclui os vencidos: eles ainda podem ganhar um novo link. */
  readonly convitesPendentes: number;
}

export function motivoParaNaoExcluirEquipe({ membrosAtivos, convitesPendentes }: OcupacaoDaEquipe): string | null {
  if (membrosAtivos > 0) return "Mude a equipe dos membros ou remova-os antes de excluir.";
  if (convitesPendentes > 0) return "Cancele os convites pendentes da equipe antes de excluir.";
  return null;
}

export function conferirExclusaoDaEquipe(ocupacao: OcupacaoDaEquipe): void {
  const motivo = motivoParaNaoExcluirEquipe(ocupacao);
  if (motivo) throw conflito(motivo);
}

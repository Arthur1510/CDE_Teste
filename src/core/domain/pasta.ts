import type { Documento } from "./documento";
import { conflito, ErroDeDominio, invalido, naoEncontrado } from "./erros";
import { formaComparavel, lerNome } from "./nome";

/** Subpasta de um par disciplina e fase. Os níveis gerais não são gravados. */
export interface Pasta extends Pick<Documento, "projetoId" | "disciplinaId" | "fase"> {
  readonly id: string;
  /** Do mesmo par. Nula se está direto na fase. */
  readonly maeId: string | null;
  readonly nome: string;
  readonly criadaEm: Date;
  readonly excluidaEm: Date | null;
}

export const LIMITE_DE_NIVEIS = 5;

const LIMITE_ATINGIDO = `As subpastas vão até ${LIMITE_DE_NIVEIS} níveis.`;

/**
 * O `id` da pasta e os de tudo o que está dentro dela. Vazio se ela não existe mais. Nas funções abaixo, `pastas` são
 * ao menos as do par, em qualquer ordem.
 */
export function comDescendentes(pastaId: string, pastas: readonly Pasta[]): string[] {
  const existentes = pastas.filter(({ excluidaEm }) => excluidaEm === null);
  // Um `Set` aceita itens durante o laço e ignora os repetidos: um ciclo nos dados não o prende.
  const alcancadas = new Set(existentes.filter(({ id }) => id === pastaId).map(({ id }) => id));
  for (const id of alcancadas) {
    for (const filha of existentes) if (filha.maeId === id) alcancadas.add(filha.id);
  }
  return [...alcancadas];
}

/** A partir de 1, para a que está direto na fase. */
export function nivelDaPasta(pasta: Pick<Pasta, "id" | "maeId">, pastas: readonly Pasta[]): number {
  const caminho = new Set([pasta.id]);
  let maeId = pasta.maeId;
  while (maeId !== null && !caminho.has(maeId)) {
    caminho.add(maeId);
    maeId = pastas.find(({ id }) => id === maeId)?.maeId ?? null;
  }
  return caminho.size;
}

export const motivoParaNaoCriarSubpasta = (mae: Pasta, pastas: readonly Pasta[]): string | null =>
  nivelDaPasta(mae, pastas) < LIMITE_DE_NIVEIS ? null : LIMITE_ATINGIDO;

type ParDaPasta = Pick<Pasta, "projetoId" | "disciplinaId" | "fase">;

const mesmoPar = (uma: ParDaPasta, outra: ParDaPasta) =>
  uma.projetoId === outra.projetoId && uma.disciplinaId === outra.disciplinaId && uma.fase === outra.fase;

/** `pasta` já com a mãe e o nome novos. */
function conferirNomeEntreIrmas(pasta: Pasta, pastas: readonly Pasta[], campo: string): void {
  const nome = formaComparavel(pasta.nome);
  const repetida = pastas.some(
    (outra) =>
      outra.id !== pasta.id &&
      outra.excluidaEm === null &&
      outra.maeId === pasta.maeId &&
      mesmoPar(outra, pasta) &&
      formaComparavel(outra.nome) === nome,
  );
  if (repetida) throw conflito(`Já existe uma subpasta com o nome ${pasta.nome} neste lugar.`, campo);
}

function conferirMae(pasta: Pasta, pastas: readonly Pasta[], campo?: string): void {
  if (pasta.maeId === null) return;
  const mae = pastas.find(({ id }) => id === pasta.maeId);
  if (!mae || mae.excluidaEm !== null || mae.projetoId !== pasta.projetoId) throw naoEncontrado();
  if (!mesmoPar(mae, pasta)) throw invalido("Uma subpasta não muda de disciplina nem de fase.", campo);
}

const exigirExistente = (pasta: Pasta): void => {
  if (pasta.excluidaEm !== null) throw naoEncontrado();
};

/** `pastas` precisa ter sido lida depois de `IProjetoRepository.bloquear`, também ao renomear e mover. */
export function novaPasta(
  dados: Pick<Pasta, "projetoId" | "disciplinaId" | "fase" | "maeId" | "nome">,
  pastas: readonly Pasta[],
  agora: Date,
): Pasta {
  const { projetoId, disciplinaId, fase, maeId } = dados;
  const nome = lerNome(dados.nome);
  const pasta: Pasta = {
    id: crypto.randomUUID(),
    projetoId,
    disciplinaId,
    fase,
    maeId,
    nome,
    criadaEm: agora,
    excluidaEm: null,
  };
  conferirMae(pasta, pastas);
  if (nivelDaPasta(pasta, pastas) > LIMITE_DE_NIVEIS) throw invalido(LIMITE_ATINGIDO);
  conferirNomeEntreIrmas(pasta, pastas, "nome");
  return pasta;
}

export function renomearPasta(pasta: Pasta, nome: string, pastas: readonly Pasta[]): Pasta {
  exigirExistente(pasta);
  const renomeada = { ...pasta, nome: lerNome(nome) };
  conferirNomeEntreIrmas(renomeada, pastas, "nome");
  return renomeada;
}

/** `destinoId` nulo: direto na fase. O que está dentro vai junto. */
export function moverPasta(pasta: Pasta, destinoId: string | null, pastas: readonly Pasta[]): Pasta {
  exigirExistente(pasta);
  const movida = { ...pasta, maeId: destinoId };
  conferirMae(movida, pastas, "destino");

  const levadas = comDescendentes(pasta.id, pastas);
  if (destinoId !== null && levadas.includes(destinoId)) {
    throw invalido("Uma subpasta não pode ir para dentro dela mesma.", "destino");
  }
  const depois = pastas.map((outra) => (outra.id === movida.id ? movida : outra));
  const niveis = depois.filter(({ id }) => levadas.includes(id)).map((levada) => nivelDaPasta(levada, depois));
  if (Math.max(...niveis) > LIMITE_DE_NIVEIS) throw invalido(LIMITE_ATINGIDO, "destino");
  conferirNomeEntreIrmas(movida, pastas, "destino");
  return movida;
}

/** Onde `moverPasta` a aceitaria, menos onde ela já está. Nulo: direto na fase. */
export function destinosDaPasta(pasta: Pasta, pastas: readonly Pasta[]): (string | null)[] {
  const aceita = (destinoId: string | null) => {
    try {
      return moverPasta(pasta, destinoId, pastas).maeId !== pasta.maeId;
    } catch (erro) {
      if (erro instanceof ErroDeDominio) return false;
      throw erro;
    }
  };
  return [null, ...pastas.map(({ id }) => id)].filter(aceita);
}

/** Leva todas as revisões, que não dizem onde estão. `destino` nulo: solto na fase. */
export function moverDocumento(documento: Documento, destino: Pasta | null): Documento {
  if (destino === null) return { ...documento, pastaId: null };
  if (destino.excluidaEm !== null || destino.projetoId !== documento.projetoId) throw naoEncontrado();
  if (!mesmoPar(destino, documento)) throw invalido("Um documento não muda de disciplina nem de fase.", "destino");
  return { ...documento, pastaId: destino.id };
}

/** Só o que está direto na pasta. Os documentos contam todos, mesmo os que a pessoa não vê. */
export interface OcupacaoDaPasta {
  readonly documentos: number;
  readonly subpastas: number;
}

export function motivoParaNaoExcluirPasta({ documentos, subpastas }: OcupacaoDaPasta): string | null {
  if (documentos > 0) return "Mova os documentos para outro lugar antes de excluir.";
  if (subpastas > 0) return "Mova ou exclua as subpastas antes de excluir.";
  return null;
}

/** Lógica: as liberações dela precisam ser encerradas junto. */
export function excluirPasta(pasta: Pasta, ocupacao: OcupacaoDaPasta, agora: Date): Pasta {
  exigirExistente(pasta);
  const motivo = motivoParaNaoExcluirPasta(ocupacao);
  if (motivo) throw conflito(motivo);
  return { ...pasta, excluidaEm: agora };
}

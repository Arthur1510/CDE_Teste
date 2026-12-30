import { conflito, invalido } from "./erros";
import { FORMATOS_INICIAIS, lerFormatosAceitos, type Formato } from "./formato";
import { lerNome } from "./nome";

export interface Projeto {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly criadoEm: Date;
  /** Valem só para novos envios. */
  readonly formatosAceitos: readonly Formato[];
}

export function lerCodigoDoProjeto(texto: string): string {
  if (!/^[A-Z0-9]{2,6}$/.test(texto)) {
    throw invalido("Use de 2 a 6 letras maiúsculas, sem acento, ou números.", "codigo");
  }
  return texto;
}

/** A ordem não conta. */
const mesmosFormatos = (atuais: readonly Formato[], outros: readonly string[]): boolean =>
  atuais.length === outros.length && atuais.every((formato) => outros.includes(formato));

/**
 * Nula se nada mudou. `atual` precisa ter sido lido depois de `IProjetoRepository.bloquear`. `origem`: os formatos que a
 * tela mostrava ao abrir.
 */
export function definirFormatosAceitos(
  atual: Projeto,
  informados: readonly string[],
  origem: readonly string[],
): Projeto | null {
  if (!mesmosFormatos(atual.formatosAceitos, origem)) {
    throw conflito("Outra pessoa mudou os formatos aceitos. Recarregue a página para ver os atuais.");
  }
  const formatosAceitos = lerFormatosAceitos(informados);
  return mesmosFormatos(atual.formatosAceitos, formatosAceitos) ? null : { ...atual, formatosAceitos };
}

export const novoProjeto = (dados: { codigo: string; nome: string }, agora: Date): Projeto => ({
  id: crypto.randomUUID(),
  codigo: lerCodigoDoProjeto(dados.codigo),
  nome: lerNome(dados.nome),
  criadoEm: agora,
  formatosAceitos: FORMATOS_INICIAIS,
});

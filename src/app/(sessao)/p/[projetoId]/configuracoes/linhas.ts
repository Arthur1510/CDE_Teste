import type { ResultadoDaAction } from "@/core/domain/erros";

export interface LinhaDaTela {
  /** Continua a mesma quando outra linha sai ou troca de lugar, ao contrário da posição. */
  readonly chave: number;
}

export const nomeNaLinha = (lista: string, chave: number, campo: string) => `${lista}.${chave}.${campo}`;

/** O servidor aponta a linha pela posição no envio (`tipos.2.codigo`); a tela, pela chave dela. */
export function localizarErro<T>(
  resultado: ResultadoDaAction<T>,
  enviadas: Readonly<Record<string, readonly LinhaDaTela[]>>,
): ResultadoDaAction<T> {
  if (resultado.ok) return resultado;
  const [, lista, posicao, campo] = /^(\w+)\.(\d+)\.(\w+)$/.exec(resultado.erro.campo ?? "") ?? [];
  const linha = enviadas[lista]?.[Number(posicao)];
  if (!linha) return resultado;
  return { ok: false, erro: { ...resultado.erro, campo: nomeNaLinha(lista, linha.chave, campo) } };
}

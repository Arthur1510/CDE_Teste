export type CodigoDeErro = "NAO_AUTENTICADO" | "NEGADO" | "NAO_ENCONTRADO" | "INVALIDO" | "CONFLITO";

export interface DadosDoErro {
  readonly codigo: CodigoDeErro;
  readonly mensagem: string;
  readonly campo?: string;
}

export type ResultadoDaAction<T> =
  | { readonly ok: true; readonly dados: T }
  | { readonly ok: false; readonly erro: DadosDoErro };

export class ErroDeDominio extends Error {
  constructor(readonly dados: DadosDoErro) {
    super(dados.mensagem);
    this.name = "ErroDeDominio";
  }

  get codigo(): CodigoDeErro {
    return this.dados.codigo;
  }

  get campo(): string | undefined {
    return this.dados.campo;
  }
}

export const naoAutenticado = () =>
  new ErroDeDominio({ codigo: "NAO_AUTENTICADO", mensagem: "Entre na sua conta para continuar." });

/** Sem argumentos de propósito: um texto diferente revelaria que o item existe. */
export const naoEncontrado = () => new ErroDeDominio({ codigo: "NAO_ENCONTRADO", mensagem: "Não encontrado." });

export const negado = (mensagem = "Você não tem permissão para fazer isso.") =>
  new ErroDeDominio({ codigo: "NEGADO", mensagem });

export const invalido = (mensagem: string, campo?: string) =>
  new ErroDeDominio({ codigo: "INVALIDO", mensagem, ...(campo && { campo }) });

export const conflito = (mensagem: string, campo?: string) =>
  new ErroDeDominio({ codigo: "CONFLITO", mensagem, ...(campo && { campo }) });

/** Para quem chega depois: diz o que houve e, se sabido, quem foi. */
export const conflitoComDecisaoAnterior = (oQueHouve: string, quem: string | null) =>
  conflito(quem ? `${oQueHouve} por ${quem}.` : `${oQueHouve}.`);

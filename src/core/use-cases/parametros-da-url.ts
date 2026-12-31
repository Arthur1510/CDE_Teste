/** Os da URL, sem conferir. O que não vale nunca é erro: a pessoa pode ter editado o endereço. */
export type ParametrosDaUrl = Readonly<Record<string, string | readonly string[] | undefined>>;

export type LerParametro = (nome: string) => string | undefined;

/** Repetido na URL, vale o primeiro; em branco, é como se não estivesse lá. */
export const leitorDe =
  (parametros: ParametrosDaUrl): LerParametro =>
  (nome) => {
    const valor = [parametros[nome]].flat()[0];
    return typeof valor === "string" && valor !== "" ? valor : undefined;
  };

/** Até seis dígitos: o banco não aceitaria pular mais do que cabe em um inteiro. */
export const lerNumeroDaPagina = (ler: LerParametro): number =>
  /^[1-9][0-9]{0,5}$/.test(ler("pagina") ?? "") ? Number(ler("pagina")) : 1;

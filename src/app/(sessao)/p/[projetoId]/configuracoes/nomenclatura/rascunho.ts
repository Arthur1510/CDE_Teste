import type { DefinicaoDoPadrao } from "@/core/domain/padrao-nomenclatura";
import type { LinhaDaTela } from "../linhas";

export interface CampoNaTela extends LinhaDaTela {
  readonly tipo: DefinicaoDoPadrao["campos"][number]["tipo"];
  /** Só nos campos extras. */
  readonly nome: string;
  /** Como foi digitado: separar a cada tecla impediria digitar a vírgula. */
  readonly codigos: string;
}

export interface TipoNaTela extends LinhaDaTela {
  readonly codigo: string;
  readonly nome: string;
}

export interface Rascunho extends Pick<DefinicaoDoPadrao, "separador" | "fases" | "folha"> {
  readonly campos: readonly CampoNaTela[];
  readonly tipos: readonly TipoNaTela[];
}

export const rascunhar = ({ campos, tipos, separador, fases, folha }: DefinicaoDoPadrao): Rascunho => ({
  campos: campos.map((campo, chave) =>
    campo.tipo === "EXTRA"
      ? { chave, tipo: campo.tipo, nome: campo.nome, codigos: campo.codigos.join(", ") }
      : { chave, tipo: campo.tipo, nome: "", codigos: "" },
  ),
  tipos: tipos.map(({ codigo, nome }, chave) => ({ chave, codigo, nome })),
  separador,
  fases,
  folha,
});

/** Ainda sem conferir: quem valida é o servidor. */
export const definicaoDoRascunho = ({ campos, tipos, separador, fases, folha }: Rascunho): DefinicaoDoPadrao => ({
  campos: campos.map(({ tipo, nome, codigos }) =>
    tipo === "EXTRA" ? { tipo, nome, codigos: codigos.split(/[\s,;]+/).filter(Boolean) } : { tipo },
  ),
  tipos: tipos.map(({ codigo, nome }) => ({ codigo, nome })),
  separador,
  fases,
  folha,
});

export const proximaChave = (linhas: readonly LinhaDaTela[]) =>
  Math.max(-1, ...linhas.map(({ chave }) => chave)) + 1;

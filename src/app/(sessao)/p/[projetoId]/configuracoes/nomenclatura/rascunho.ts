import {
  NOMES_DOS_CAMPOS,
  type CampoDoPadrao,
  type DefinicaoAIdentificar,
  type DefinicaoDoPadrao,
} from "@/core/domain/padrao-nomenclatura";
import type { LinhaDaTela } from "../linhas";

export interface CampoNaTela extends LinhaDaTela {
  readonly tipo: CampoDoPadrao["tipo"];
  /** Só nos campos extras já salvos: quem o atribui é o servidor. */
  readonly id?: string;
  /** Só nos campos extras. */
  readonly nome: string;
  /** Como foi digitado: separar a cada tecla impediria digitar a vírgula. */
  readonly codigos: string;
  /** Só em Empresa e Centro de custo. */
  readonly codigo: string;
}

export interface TipoNaTela extends LinhaDaTela {
  readonly codigo: string;
  readonly nome: string;
}

export interface Rascunho extends Pick<DefinicaoDoPadrao, "separador" | "fases" | "folha"> {
  readonly campos: readonly CampoNaTela[];
  readonly tipos: readonly TipoNaTela[];
}

export const nomeDoCampo = ({ tipo, nome }: CampoNaTela) =>
  tipo === "EXTRA" ? nome.trim() || "Campo extra" : NOMES_DOS_CAMPOS[tipo];

const CAMPO_DA_LISTA: Readonly<Record<string, CampoDoPadrao["tipo"]>> = { fases: "FASE", folha: "FOLHA", tipos: "TIPO" };

/** A chave do campo do nome em que está o controle com erro, para abri-lo: os outros ficam fechados. */
export function campoDoControle(controle: string | undefined, campos: readonly CampoNaTela[]): number | undefined {
  const [lista, chave] = controle?.split(".") ?? [];
  return campos.find((campo) => (lista === "campos" ? String(campo.chave) === chave : campo.tipo === CAMPO_DA_LISTA[lista]))
    ?.chave;
}

const campoNaTela = (campo: CampoDoPadrao, chave: number): CampoNaTela => {
  const vazio = { chave, tipo: campo.tipo, nome: "", codigos: "", codigo: "" };
  if (campo.tipo === "EXTRA") return { ...vazio, id: campo.id, nome: campo.nome, codigos: campo.codigos.join(", ") };
  return "codigo" in campo ? { ...vazio, codigo: campo.codigo } : vazio;
};

const tiposNaTela = (tipos: DefinicaoDoPadrao["tipos"]): readonly TipoNaTela[] =>
  tipos.map(({ codigo, nome }, chave) => ({ chave, codigo, nome }));

export const usaTipo = ({ campos }: { campos: readonly { tipo: CampoDoPadrao["tipo"] }[] }) =>
  campos.some(({ tipo }) => tipo === "TIPO");

export const rascunhar = ({ campos, tipos, separador, fases, folha }: DefinicaoDoPadrao): Rascunho => ({
  campos: campos.map(campoNaTela),
  tipos: tiposNaTela(tipos),
  separador,
  fases,
  folha,
});

/** Ainda sem conferir: quem valida é o servidor. */
export const definicaoDoRascunho = ({ campos, tipos, separador, fases, folha }: Rascunho): DefinicaoAIdentificar => ({
  campos: campos.map(({ tipo, id, nome, codigos, codigo }) => {
    switch (tipo) {
      case "EXTRA":
        return { tipo, id, nome, codigos: codigos.split(/[\s,;]+/).filter(Boolean) };
      case "EMPRESA":
      case "CENTRO_DE_CUSTO":
        return { tipo, codigo: codigo.trim() };
      default:
        return { tipo };
    }
  }),
  tipos: tipos.map(({ codigo, nome }) => ({ codigo, nome })),
  separador,
  fases,
  folha,
});

/**
 * Depois de salvar, os campos extras novos recebem o `id` que o servidor lhes deu, para que renomeá-los não os troque
 * por outros. Sem o campo Tipo, o servidor ignora a lista enviada, e a tela volta à que ele guardou. O resto do rascunho
 * fica como está, porque pode ter mudado durante o salvamento.
 */
export function conciliarComSalva(
  rascunho: Rascunho,
  { enviados, salva }: { enviados: readonly CampoNaTela[]; salva: DefinicaoDoPadrao },
): Rascunho {
  const ids = new Map(
    salva.campos.flatMap((campo, indice) => (campo.tipo === "EXTRA" ? [[enviados[indice].chave, campo.id]] : [])),
  );
  return {
    ...rascunho,
    campos: rascunho.campos.map((campo) => ({ ...campo, id: ids.get(campo.chave) ?? campo.id })),
    tipos: usaTipo(salva) || usaTipo(rascunho) ? rascunho.tipos : tiposNaTela(salva.tipos),
  };
}

let ultimaChaveNova = 0;
/** Negativa, porque as linhas salvas usam a posição. Nunca repete a de uma linha removida, que daria a ela o `id` da outra. */
export const novaChave = () => (ultimaChaveNova -= 1);

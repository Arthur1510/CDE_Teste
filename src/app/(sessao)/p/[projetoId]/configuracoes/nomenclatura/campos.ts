import type { CampoDoPadrao } from "@/core/domain/padrao-nomenclatura";
import type { Rascunho } from "./rascunho";

type Tipo = CampoDoPadrao["tipo"];

/** Recebe o rascunho atual: partir do que foi desenhado desfaria o `id` que um salvamento acabou de trazer. */
export type MudarRascunho = (mudanca: (atual: Rascunho) => Partial<Rascunho>) => void;

/** Podem sair do nome e, ao contrário dos campos extras, entram uma só vez. */
export const OPCIONAIS = ["TIPO", "EMPRESA", "CENTRO_DE_CUSTO", "DESCRICAO"] as const satisfies readonly Tipo[];
export type CampoRemovivel = "EXTRA" | (typeof OPCIONAIS)[number];

export const ehRemovivel = (tipo: Tipo): tipo is CampoRemovivel =>
  tipo === "EXTRA" || OPCIONAIS.some((opcional) => opcional === tipo);

export const AVISO_SEM_TIPO = "Sem o tipo, planta e corte não podem ter o mesmo número de folha na mesma disciplina.";

export const AVISO_ANTES_DO_PRIMEIRO_ENVIO =
  "Confira o Tipo, os campos extras e o formato da folha agora: depois do primeiro arquivo enviado, eles não mudam mais.";

export const EXPLICACOES: Readonly<Record<Tipo, string>> = {
  OBRA: "O código do projeto. É o mesmo em todos os arquivos.",
  DISCIPLINA: "Os códigos são os da aba Disciplinas.",
  FASE: "Quanto o projeto amadureceu, do estudo preliminar ao executivo.",
  TIPO: `Planta, corte, fachada e outros. ${AVISO_SEM_TIPO}`,
  FOLHA: "O número da folha.",
  REVISAO: "Sempre R com dois dígitos: R00, R01 e assim por diante.",
  EMPRESA: "A contratante dos projetos. É a mesma em todos os arquivos.",
  CENTRO_DE_CUSTO: "O número do empreendimento. É o mesmo em todos os arquivos.",
  DESCRICAO: "Texto livre e opcional. Não identifica o documento e pode mudar de uma revisão para outra.",
  EXTRA: "Uma lista de códigos do projeto, como bloco ou torre. Ajuda a identificar a folha.",
};

export const ID_DE_ADICIONAR = "adicionar-campo";
export const idDosAjustes = (chave: number) => `ajustes-${chave}`;

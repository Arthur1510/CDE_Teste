import { invalido } from "./erros";

/** Fixas e em ordem de amadurecimento: o PRD liga regras a cada uma. Só o código delas é configurável. */
export const FASES = ["ESTUDO_PRELIMINAR", "ANTEPROJETO", "LEGAL", "PRE_EXECUTIVO", "EXECUTIVO"] as const;
export type Fase = (typeof FASES)[number];

export interface DescricaoDaFase {
  readonly valor: Fase;
  readonly nome: string;
  /** O que "Publicado" quer dizer nela. */
  readonly publicado: string;
}

const DESCRICOES: Readonly<Record<Fase, Omit<DescricaoDaFase, "valor">>> = {
  ESTUDO_PRELIMINAR: { nome: "Estudo preliminar", publicado: "O cliente aprovou a ideia" },
  ANTEPROJETO: { nome: "Anteprojeto", publicado: "O cliente aprovou a solução" },
  LEGAL: { nome: "Legal", publicado: "O conjunto pode ir para a aprovação legal" },
  PRE_EXECUTIVO: {
    nome: "Pré-executivo",
    publicado: "As disciplinas estão compatibilizadas; é a base do executivo",
  },
  EXECUTIVO: { nome: "Executivo", publicado: "Pode ser executado" },
};

export const descreverFase = (fase: Fase): DescricaoDaFase => ({ valor: fase, ...DESCRICOES[fase] });

export const OPCOES_DE_FASE: readonly DescricaoDaFase[] = FASES.map(descreverFase);

/** Sem repetidas e na ordem de `FASES`, para que duas escolhas iguais sejam sempre a mesma lista. */
export function lerFases(valores: readonly string[], campo: string): Fase[] {
  if (valores.some((valor) => !FASES.some((fase) => fase === valor))) {
    throw invalido("Escolha as fases da lista.", campo);
  }
  return FASES.filter((fase) => valores.includes(fase));
}

/** As fases anteriores na ordem de amadurecimento, da mais próxima à mais distante. */
export const fasesAnteriores = (fase: Fase): Fase[] => FASES.slice(0, FASES.indexOf(fase)).reverse();

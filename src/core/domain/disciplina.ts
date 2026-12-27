export interface Disciplina {
  readonly id: string;
  readonly projetoId: string;
  readonly codigo: string;
  readonly nome: string;
  readonly equipeId: string | null;
}

export const DISCIPLINAS_PADRAO = [
  { codigo: "ARQ", nome: "Arquitetura" },
  { codigo: "EST", nome: "Estrutura" },
  { codigo: "FUN", nome: "Fundações" },
  { codigo: "HID", nome: "Hidrossanitário" },
  { codigo: "INC", nome: "Incêndio" },
  { codigo: "ELE", nome: "Elétrica" },
  { codigo: "PAI", nome: "Paisagismo" },
] as const;

export const disciplinasPadrao = (projetoId: string): Disciplina[] =>
  DISCIPLINAS_PADRAO.map(({ codigo, nome }) => ({
    id: crypto.randomUUID(),
    projetoId,
    codigo,
    nome,
    equipeId: null,
  }));

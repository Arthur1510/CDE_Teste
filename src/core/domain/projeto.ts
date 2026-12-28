import { invalido } from "./erros";
import { lerNome } from "./nome";

export interface Projeto {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly criadoEm: Date;
}

export function lerCodigoDoProjeto(texto: string): string {
  if (!/^[A-Z0-9]{2,6}$/.test(texto)) {
    throw invalido("Use de 2 a 6 letras maiúsculas, sem acento, ou números.", "codigo");
  }
  return texto;
}

export const novoProjeto = (dados: { codigo: string; nome: string }, agora: Date): Projeto => ({
  id: crypto.randomUUID(),
  codigo: lerCodigoDoProjeto(dados.codigo),
  nome: lerNome(dados.nome),
  criadoEm: agora,
});

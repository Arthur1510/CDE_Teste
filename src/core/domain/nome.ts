import { invalido } from "./erros";

export const TAMANHO_MAXIMO_DO_NOME = 120;

/** O PostgreSQL recusa o caractere nulo em texto, e meio par substituto em JSON. */
const PROIBIDO = /[\p{Cc}\p{Cs}]/u;
/** Ocupam lugar no texto, mas não aparecem. Entre letras são legítimos: algumas escritas e emojis os usam. */
const INVISIVEIS = /[\p{Default_Ignorable_Code_Point}\p{Cf}\s\u2800]/gu;

const limparNome = (texto: string) => texto.trim().replace(/\s+/g, " ");

function problemaDoNome(nome: string): string | null {
  if (PROIBIDO.test(nome)) return "O nome tem caracteres invisíveis que não podem ser usados. Digite-o de novo.";
  if (nome.replace(INVISIVEIS, "") === "" || nome.length > TAMANHO_MAXIMO_DO_NOME) {
    return `Informe um nome com até ${TAMANHO_MAXIMO_DO_NOME} caracteres.`;
  }
  return null;
}

export const nomeValido = (texto: string): boolean => problemaDoNome(limparNome(texto)) === null;

export function lerNome(texto: string, campo = "nome"): string {
  const nome = limparNome(texto);
  const problema = problemaDoNome(nome);
  if (problema) throw invalido(problema, campo);
  return nome;
}

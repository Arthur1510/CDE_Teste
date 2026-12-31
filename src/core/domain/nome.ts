import { invalido } from "./erros";

export const TAMANHO_MAXIMO_DO_NOME = 120;

/** O PostgreSQL recusa o caractere nulo em texto, e meio par substituto em JSON. */
const PROIBIDO = /[\p{Cc}\p{Cs}]/u;
const PROIBIDOS = new RegExp(PROIBIDO, "gu");
/** Ocupam lugar no texto, mas não aparecem. Entre letras são legítimos: algumas escritas e emojis os usam. */
const INVISIVEIS = /[\p{Default_Ignorable_Code_Point}\p{Cf}\s\u2800]/gu;

/** Para guardar um texto que a pessoa não escolheu agora, como o nome de um arquivo: recusá-lo não a ajudaria. */
export const trocarProibidos = (texto: string) => texto.replace(PROIBIDOS, "\uFFFD");

export const limparNome = (texto: string) => texto.trim().replace(/\s+/g, " ");

type FalhaDoTexto = "PROIBIDO" | "EM_BRANCO" | "LONGO";

/** `texto` já limpo. */
export function falhaDoTexto(texto: string, maximo = TAMANHO_MAXIMO_DO_NOME): FalhaDoTexto | null {
  if (PROIBIDO.test(texto)) return "PROIBIDO";
  if (texto.replace(INVISIVEIS, "") === "") return "EM_BRANCO";
  return texto.length > maximo ? "LONGO" : null;
}

function problemaDoNome(nome: string): string | null {
  const falha = falhaDoTexto(nome);
  if (!falha) return null;
  return falha === "PROIBIDO"
    ? "O nome tem caracteres invisíveis que não podem ser usados. Digite-o de novo."
    : `Informe um nome com até ${TAMANHO_MAXIMO_DO_NOME} caracteres.`;
}

/** Igual para nomes que se leem iguais. Só para comparar: o que a pessoa escreveu é guardado como está. */
export const formaComparavel = (nome: string): string =>
  limparNome(
    nome
      .replace(INVISIVEIS, (caractere) => (/\s/.test(caractere) ? " " : ""))
      .normalize("NFKC")
      .toLowerCase()
      // Minúsculas podem sair decompostas, como a de "İ".
      .normalize("NFKC"),
  );

export const nomeValido = (texto: string): boolean => problemaDoNome(limparNome(texto)) === null;

export function lerNome(texto: string, campo = "nome"): string {
  const nome = limparNome(texto);
  const problema = problemaDoNome(nome);
  if (problema) throw invalido(problema, campo);
  return nome;
}

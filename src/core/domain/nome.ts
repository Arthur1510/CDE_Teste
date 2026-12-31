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

/** `texto` já limpo. Em branco não é problema: quem o exige confere à parte. */
export function problemaDoTexto(texto: string, maximo: number): string | null {
  const contar = (quantos: number) => quantos.toLocaleString("pt-BR");
  switch (falhaDoTexto(texto, maximo)) {
    case "PROIBIDO":
      return "Texto com caracteres invisíveis que não podem ser usados. Digite-o de novo.";
    case "LONGO":
      return `Texto com ${contar(texto.length)} caracteres. Use até ${contar(maximo)}.`;
    default:
      return null;
  }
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

/** Do que mudou, no pedido de aprovação, do motivo da devolução e das ressalvas. */
export const TAMANHO_MAXIMO_DO_TEXTO_LONGO = 1000;

/** Aceita quebras de linha, que ficam todas como `\n`. A tabulação, comum em texto colado de planilha, vira espaço. Nulo se em branco. */
export function lerTextoLongo(texto: string, campo: string): string | null {
  const recebido = texto.replace(/\r\n?/g, "\n").replaceAll("\t", " ").normalize("NFC");
  const lido = recebido.trim();
  const emUmaLinha = (linhas: string) => linhas.replaceAll("\n", " ");
  // Também antes de aparar, o que tiraria das pontas os caracteres proibidos.
  const problema =
    problemaDoTexto(emUmaLinha(recebido), Infinity) ??
    problemaDoTexto(emUmaLinha(lido), TAMANHO_MAXIMO_DO_TEXTO_LONGO);
  if (problema) throw invalido(problema, campo);
  return falhaDoTexto(emUmaLinha(lido)) === "EM_BRANCO" ? null : lido;
}

export function exigirTextoLongo(texto: string, campo: string, seEmBranco: string): string {
  const lido = lerTextoLongo(texto, campo);
  if (lido === null) throw invalido(seEmBranco, campo);
  return lido;
}

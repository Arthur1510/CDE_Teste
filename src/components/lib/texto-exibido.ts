/** Os que mudam a direção do texto sem aparecer: com eles, `planta-fdp.exe` pode ser lido como `planta-exe.pdf`. */
const MUDAM_A_DIRECAO = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

/** Para mostrar um texto que veio de fora, como o nome de um arquivo. Troca em vez de apagar, para a diferença ser vista. */
export const semInverterDirecao = (texto: string): string => texto.replace(MUDAM_A_DIRECAO, "\uFFFD");

const UNIDADES = ["B", "KB", "MB", "GB"] as const;
const NUMERO = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** `base` 1000 para o espaço total, que é contratado e configurado em GB decimais: com 1024, 10 GB virariam 9,3 GB. */
export function formatarTamanho(bytes: number, base: 1000 | 1024 = 1024): string {
  let valor = bytes;
  let unidade = 0;
  while (valor >= base && unidade < UNIDADES.length - 1) {
    valor /= base;
    unidade += 1;
  }
  return `${NUMERO.format(valor)} ${UNIDADES[unidade]}`;
}

/** Ao pedir aprovação, o que mudou deixa de ser só da equipe. */
export const AVISO_DE_QUEM_LERA = "Quem puder ver a revisão lerá este texto";

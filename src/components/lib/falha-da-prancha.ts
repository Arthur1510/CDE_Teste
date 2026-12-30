import type { DadosDoErro } from "@/core/domain/erros";
import type { MotivoDaFalha } from "./leitor-de-pdf";

export interface AvisoDaPrancha {
  readonly mensagem: string;
  /** Falso se tentar de novo daria no mesmo. */
  readonly podeRepetir: boolean;
}

const AVISOS: Readonly<Record<MotivoDaFalha, AvisoDaPrancha>> = {
  ARQUIVO_INVALIDO: {
    mensagem: "Este arquivo está corrompido ou não é um PDF. Baixe-o para conferir.",
    podeRepetir: false,
  },
  COM_SENHA: { mensagem: "Este PDF tem senha e não abre nesta página. Baixe-o para vê-lo.", podeRepetir: false },
  TRANSFERENCIA: {
    mensagem: "Não foi possível carregar a prancha. Confira a sua conexão e tente de novo.",
    podeRepetir: true,
  },
  DESENHO: {
    mensagem: "O navegador não conseguiu desenhar esta prancha. Tente de novo ou baixe o arquivo.",
    podeRepetir: true,
  },
};

/** `motivo` ausente: nem o leitor chegou a carregar. */
export const avisoDaFalha = (motivo: MotivoDaFalha = "TRANSFERENCIA"): AvisoDaPrancha => AVISOS[motivo];

/** O servidor respondeu, mas não liberou o arquivo. */
export function avisoDaRecusa({ codigo, mensagem }: DadosDoErro): AvisoDaPrancha {
  if (codigo === "NAO_ENCONTRADO") {
    return { mensagem: "Este arquivo não existe ou você não tem mais acesso a ele.", podeRepetir: false };
  }
  if (codigo === "NAO_AUTENTICADO") {
    return { mensagem: "A sua sessão terminou. Entre de novo para ver a prancha.", podeRepetir: false };
  }
  return { mensagem, podeRepetir: codigo === "CONFLITO" };
}

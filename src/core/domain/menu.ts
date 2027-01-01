import { naoEncontrado } from "./erros";
import type { Papel } from "./membro";
import { podeConfigurarPadroes, podeGerirPessoas, vinculoAtivo, type AcessoAoProjeto } from "./policies";

const NOMES = {
  PAINEL: "Painel",
  DOCUMENTOS: "Documentos",
  APROVACOES: "Aprovações",
  APONTAMENTOS: "Apontamentos",
  RFIS: "RFIs",
  VERIFICAR_ARQUIVO: "Verificar arquivo",
  AUDITORIA: "Auditoria",
  CONFIGURACOES: "Configurações",
} as const;

export type Tela = keyof typeof NOMES;

/** Avisos não está no menu: abre-se pelo sino. */
export type TelaDoProjeto = Tela | "AVISOS";

export interface ItemDeMenu {
  readonly tela: Tela;
  readonly nome: string;
  /** Do que espera pela pessoa na tela. Ausente se a tela não conta nada. */
  readonly contagem?: number;
}

/** O primeiro item é a tela inicial. */
export const MENU_COMPLETO: Readonly<Record<Papel, readonly Tela[]>> = {
  COORDENADOR: [
    "PAINEL",
    "DOCUMENTOS",
    "APROVACOES",
    "APONTAMENTOS",
    "VERIFICAR_ARQUIVO",
    "AUDITORIA",
    "CONFIGURACOES",
  ],
  PROJETISTA: ["DOCUMENTOS", "APONTAMENTOS", "VERIFICAR_ARQUIVO"],
  OBRA: ["DOCUMENTOS", "RFIS", "VERIFICAR_ARQUIVO"],
  LEITOR: ["DOCUMENTOS", "VERIFICAR_ARQUIVO"],
};

/** Cada feature acrescenta aqui a tela que entrega. */
export const TELAS_ENTREGUES: readonly Tela[] = [
  "DOCUMENTOS",
  "APROVACOES",
  "APONTAMENTOS",
  "AUDITORIA",
  "CONFIGURACOES",
];

export function menuExibido(
  acesso: AcessoAoProjeto,
  contagens: Partial<Readonly<Record<Tela, number | null>>> = {},
): ItemDeMenu[] {
  const membro = vinculoAtivo(acesso);
  const telas = new Set<Tela>(membro ? MENU_COMPLETO[membro.papel] : []);
  if (podeGerirPessoas(acesso)) telas.add("CONFIGURACOES");
  return [...telas]
    .filter((tela) => TELAS_ENTREGUES.includes(tela))
    .map((tela) => {
      const contagem = contagens[tela] ?? null;
      return { tela, nome: NOMES[tela], ...(contagem !== null && { contagem }) };
    });
}

export type AbaDeConfiguracoes =
  | "PROJETO"
  | "DISCIPLINAS"
  | "EQUIPES"
  | "MEMBROS"
  | "PERMISSOES"
  | "NOMENCLATURA"
  | "PASTAS";

export function abasDeConfiguracoes(acesso: AcessoAoProjeto): AbaDeConfiguracoes[] {
  if (!podeGerirPessoas(acesso)) return [];
  if (!podeConfigurarPadroes(acesso)) return ["PROJETO", "EQUIPES", "MEMBROS"];
  return ["PROJETO", "DISCIPLINAS", "EQUIPES", "MEMBROS", "PERMISSOES", "NOMENCLATURA", "PASTAS"];
}

/** Barreira das páginas de Configurações: aba fora do alcance é inexistente, e não negada. */
export function exigirAba(acesso: AcessoAoProjeto, aba: AbaDeConfiguracoes): void {
  if (!abasDeConfiguracoes(acesso).includes(aba)) throw naoEncontrado();
}

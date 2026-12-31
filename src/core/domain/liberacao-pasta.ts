import { diaDoBrasil, fimDoDia } from "./dia";
import type { EstadoDaRevisao } from "./documento";
import { conflito, invalido, naoEncontrado } from "./erros";
import type { Fase } from "./fase";
import type { Membro } from "./membro";

export const ESTADOS_LIBERAVEIS = ["WIP", "COMPARTILHADO"] as const satisfies readonly EstadoDaRevisao[];
export type EstadoLiberavel = (typeof ESTADOS_LIBERAVEIS)[number];

/** Em `MEMBRO`, o `id` é o do vínculo, não o da pessoa: quem sai e volta não recupera o acesso. */
export interface DestinatarioDaLiberacao {
  readonly tipo: "EQUIPE" | "MEMBRO";
  readonly id: string;
}

/** Só acrescenta estados visíveis ao que o papel já mostra (ADR-009). */
export interface LiberacaoPasta {
  readonly id: string;
  readonly projetoId: string;
  readonly disciplinaId: string;
  /** Nula: todas as da disciplina. */
  readonly fase: Fase | null;
  /** Nula: a fase inteira. Alcança também as subpastas. */
  readonly pastaId: string | null;
  readonly para: DestinatarioDaLiberacao;
  readonly estados: readonly EstadoLiberavel[];
  /** O primeiro instante em que já não vale. Nulo: sem prazo. */
  readonly validoAte: Date | null;
  readonly liberadaPor: string;
  readonly criadaEm: Date;
  readonly encerradaEm: Date | null;
}

export type SituacaoDaLiberacao = "VALIDA" | "VENCIDA" | "ENCERRADA";

export function situacaoDaLiberacao(
  { validoAte, encerradaEm }: Pick<LiberacaoPasta, "validoAte" | "encerradaEm">,
  agora: Date,
): SituacaoDaLiberacao {
  if (encerradaEm !== null) return "ENCERRADA";
  // Escrito como "ainda não venceu" para que uma data inválida conte como vencida.
  return validoAte === null || agora.getTime() < validoAte.getTime() ? "VALIDA" : "VENCIDA";
}

/** Como `2027-01-15`: o último dia em que ela vale até o fim, em Brasília. Nulo: sem prazo. */
export const ultimoDiaDaLiberacao = ({ validoAte }: Pick<LiberacaoPasta, "validoAte">): string | null =>
  validoAte && diaDoBrasil(new Date(validoAte.getTime() - 1));

export const liberacaoParaOMembro = ({ projetoId, para }: LiberacaoPasta, membro: Membro): boolean =>
  projetoId === membro.projetoId && para.id === (para.tipo === "EQUIPE" ? membro.equipeId : membro.id);

function lerEstados(valores: readonly string[]): EstadoLiberavel[] {
  const estados = ESTADOS_LIBERAVEIS.filter((estado) => valores.includes(estado));
  if (estados.length === 0 || valores.some((valor) => !estados.some((estado) => estado === valor))) {
    throw invalido("Escolha WIP, Compartilhado ou os dois.", "estados");
  }
  return estados;
}

function lerPrazo(ultimoDia: string | null, agora: Date): Date | null {
  if (ultimoDia === null) return null;
  const fim = fimDoDia(ultimoDia);
  if (!fim) throw invalido("Informe uma data válida ou deixe sem prazo.", "ultimoDia");
  if (ultimoDia < diaDoBrasil(agora)) throw invalido("Escolha hoje ou uma data futura.", "ultimoDia");
  return fim;
}

/**
 * Duas válidas para o mesmo estado enganariam: encurtar o prazo de uma não tiraria o acesso dado pela outra. A de
 * outro lugar não conta, porque alcança outra coisa.
 */
function conferirRepeticao(nova: LiberacaoPasta, existentes: readonly LiberacaoPasta[], agora: Date): void {
  const repetida = existentes.some(
    (outra) =>
      situacaoDaLiberacao(outra, agora) === "VALIDA" &&
      outra.disciplinaId === nova.disciplinaId &&
      outra.fase === nova.fase &&
      outra.pastaId === nova.pastaId &&
      outra.para.tipo === nova.para.tipo &&
      outra.para.id === nova.para.id &&
      outra.estados.some((estado) => nova.estados.includes(estado)),
  );
  if (!repetida) return;
  const quem = nova.para.tipo === "EQUIPE" ? "Esta equipe" : "Esta pessoa";
  throw conflito(`${quem} já tem uma liberação nesta pasta para um dos estados escolhidos. Para mudar, remova a atual antes.`, "para");
}

export interface LiberacaoInformada extends Pick<
  LiberacaoPasta,
  "projetoId" | "disciplinaId" | "fase" | "pastaId" | "para" | "liberadaPor"
> {
  readonly estados: readonly string[];
  /** Como `2027-01-15`; vale até o fim dele, em Brasília. Nulo: sem prazo. Em branco é inválido. */
  readonly ultimoDia: string | null;
}

/**
 * `existentes` precisa ter sido lida depois de `IProjetoRepository.bloquear`. Quem chama confere que o lugar e o
 * destinatário existem no projeto.
 */
export function novaLiberacao(
  { estados, ultimoDia, ...informada }: LiberacaoInformada,
  existentes: readonly LiberacaoPasta[],
  agora: Date,
): LiberacaoPasta {
  const { projetoId, disciplinaId, fase, pastaId, para, liberadaPor } = informada;
  const liberacao: LiberacaoPasta = {
    id: crypto.randomUUID(),
    projetoId,
    disciplinaId,
    fase,
    pastaId,
    para,
    estados: lerEstados(estados),
    validoAte: lerPrazo(ultimoDia, agora),
    liberadaPor,
    criadaEm: agora,
    encerradaEm: null,
  };
  conferirRepeticao(liberacao, existentes, agora);
  return liberacao;
}

/** Também a vencida, que até então continua na lista. */
export function encerrarLiberacao(liberacao: LiberacaoPasta, agora: Date): LiberacaoPasta {
  if (liberacao.encerradaEm !== null) throw naoEncontrado();
  return { ...liberacao, encerradaEm: agora };
}

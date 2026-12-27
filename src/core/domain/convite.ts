import { conflito, naoEncontrado, negado } from "./erros";
import { lerFuncao, novoMembro, type Funcao, type Membro } from "./membro";
import type { Email, Usuario } from "./usuario";

declare const marcaDeHash: unique symbol;
export type HashDoToken = string & { readonly [marcaDeHash]: true };

export type SituacaoGravada = "PENDENTE" | "ACEITO" | "CANCELADO";
export type SituacaoDoConvite = SituacaoGravada | "VENCIDO";

export type Convite = Funcao & {
  readonly id: string;
  readonly projetoId: string;
  readonly email: Email;
  readonly tokenHash: HashDoToken;
  readonly situacao: SituacaoGravada;
  readonly validoAte: Date;
  readonly criadoEm: Date;
};

export interface ConviteComToken {
  readonly convite: Convite;
  /** Mostrado uma única vez, no link. Não pode ser gravado nem registrado em log. */
  readonly token: string;
}

const BYTES_DO_TOKEN = 32;
const UM_DIA_EM_MS = 24 * 60 * 60 * 1000;

export async function hashDoToken(token: string): Promise<HashDoToken> {
  const resumo = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(resumo), (byte) => byte.toString(16).padStart(2, "0")).join("") as HashDoToken;
}

async function gerarToken(): Promise<{ token: string; tokenHash: HashDoToken }> {
  const bytes = crypto.getRandomValues(new Uint8Array(BYTES_DO_TOKEN));
  const token = btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  return { token, tokenHash: await hashDoToken(token) };
}

function calcularValidade(agora: Date, validadeEmDias: number): Date {
  if (!Number.isFinite(validadeEmDias) || validadeEmDias <= 0) {
    throw new RangeError("A validade do convite, em dias, precisa ser maior que zero.");
  }
  return new Date(agora.getTime() + validadeEmDias * UM_DIA_EM_MS);
}

export function situacaoDoConvite(convite: Convite, agora: Date): SituacaoDoConvite {
  if (convite.situacao !== "PENDENTE") return convite.situacao;
  // Escrito como "ainda não venceu" para que uma data inválida conte como vencida.
  return agora.getTime() < convite.validoAte.getTime() ? "PENDENTE" : "VENCIDO";
}

export async function novoConvite(
  dados: { projetoId: string; email: Email; funcao: Funcao; validadeEmDias: number },
  agora: Date,
): Promise<ConviteComToken> {
  const validoAte = calcularValidade(agora, dados.validadeEmDias);
  const { token, tokenHash } = await gerarToken();
  return {
    token,
    convite: {
      id: crypto.randomUUID(),
      projetoId: dados.projetoId,
      email: dados.email,
      ...lerFuncao(dados.funcao),
      tokenHash,
      situacao: "PENDENTE",
      validoAte,
      criadoEm: agora,
    },
  };
}

function exigirPendente(convite: Convite): void {
  if (convite.situacao !== "PENDENTE") throw conflito("Este convite já foi aceito ou cancelado.");
}

/** Vale também para o vencido. Trocar o hash invalida o link anterior. */
export async function renovarConvite(
  convite: Convite,
  validadeEmDias: number,
  agora: Date,
): Promise<ConviteComToken> {
  exigirPendente(convite);
  const validoAte = calcularValidade(agora, validadeEmDias);
  const { token, tokenHash } = await gerarToken();
  return { token, convite: { ...convite, tokenHash, validoAte } };
}

export function cancelarConvite(convite: Convite): Convite {
  exigirPendente(convite);
  return { ...convite, situacao: "CANCELADO" };
}

/**
 * Vencido, usado e cancelado respondem como inexistente, e antes da conferência do e-mail:
 * quem tem um link antigo não descobre nada sobre ele.
 */
export function aceitarConvite(
  convite: Convite,
  usuario: Pick<Usuario, "id" | "email">,
  agora: Date,
): { convite: Convite; membro: Membro } {
  if (situacaoDoConvite(convite, agora) !== "PENDENTE") throw naoEncontrado();
  if (convite.email !== usuario.email) {
    throw negado("Este convite é para outro e-mail. Saia e entre com a conta que recebeu o convite.");
  }
  return {
    convite: { ...convite, situacao: "ACEITO" },
    membro: novoMembro({ projetoId: convite.projetoId, usuarioId: usuario.id, funcao: convite }, agora),
  };
}

/** Sem o link, só quem provou ser dono do e-mail entra (ADR-006). */
export const convitesAceitosSemLink = (
  usuario: Usuario,
  convites: readonly Convite[],
  agora: Date,
): Convite[] =>
  usuario.emailConfirmadoEm === null
    ? []
    : convites.filter((c) => c.email === usuario.email && situacaoDoConvite(c, agora) === "PENDENTE");

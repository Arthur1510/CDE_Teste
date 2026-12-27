import { situacaoDoConvite, type Convite } from "./convite";
import { motivoParaNaoExcluirEquipe, type OcupacaoDaEquipe } from "./equipe";
import { naoEncontrado, negado } from "./erros";
import { descreverPapel, motivoParaManterCoordenador, type Membro } from "./membro";
import type { Usuario } from "./usuario";

export interface AcessoAoProjeto {
  readonly usuario: Pick<Usuario, "id" | "adminGeral">;
  readonly projetoId: string;
  readonly membro: Membro | null;
}

export interface EstadoDaAcao {
  /** Falso: a ação não aparece. */
  readonly permitida: boolean;
  /** Preenchido: a ação aparece desabilitada, com este motivo. */
  readonly motivoDoBloqueio: string | null;
}

export type AllowedActions<Acao extends string> = Readonly<Record<Acao, EstadoDaAcao>>;

/** Vínculo encerrado, de outra pessoa ou de outro projeto conta como não membro. */
export function vinculoAtivo({ usuario, projetoId, membro }: AcessoAoProjeto): Membro | null {
  if (membro === null) return null;
  const vale = membro.usuarioId === usuario.id && membro.projetoId === projetoId && membro.encerradoEm === null;
  return vale ? membro : null;
}

export const podeCriarProjeto = (usuario: Pick<Usuario, "adminGeral">): boolean => usuario.adminGeral;

export const podeAbrirProjeto = (acesso: AcessoAoProjeto): boolean =>
  acesso.usuario.adminGeral || vinculoAtivo(acesso) !== null;

/** Nome do projeto, equipes, membros e convites. */
export const podeGerirPessoas = (acesso: AcessoAoProjeto): boolean =>
  acesso.usuario.adminGeral || vinculoAtivo(acesso)?.papel === "COORDENADOR";

/** Ser administrador geral não conta aqui (ADR-011). */
export const podeVerDocumentos = (acesso: AcessoAoProjeto): boolean => vinculoAtivo(acesso) !== null;

export function exigirCriarProjeto(usuario: Pick<Usuario, "adminGeral">): void {
  if (!podeCriarProjeto(usuario)) throw negado("Só o administrador geral cria projetos.");
}

export function exigirAbrirProjeto(acesso: AcessoAoProjeto): void {
  if (!podeAbrirProjeto(acesso)) throw naoEncontrado();
}

export function exigirGerirPessoas(acesso: AcessoAoProjeto): void {
  exigirAbrirProjeto(acesso);
  if (!podeGerirPessoas(acesso)) throw negado();
}

export function exigirVerDocumentos(acesso: AcessoAoProjeto): void {
  if (!podeVerDocumentos(acesso)) throw naoEncontrado();
}

const acao = (permitida: boolean, motivo: string | null = null): EstadoDaAcao => ({
  permitida,
  motivoDoBloqueio: permitida ? motivo : null,
});

export type AcaoDoProjeto = "renomear" | "criarEquipe" | "convidar";

export function allowedActionsDoProjeto(acesso: AcessoAoProjeto): AllowedActions<AcaoDoProjeto> {
  const gestor = podeGerirPessoas(acesso);
  return { renomear: acao(gestor), criarEquipe: acao(gestor), convidar: acao(gestor) };
}

export type AcaoDaEquipe = "alterar" | "excluir";

export function allowedActionsDaEquipe(
  acesso: AcessoAoProjeto,
  ocupacao: OcupacaoDaEquipe,
): AllowedActions<AcaoDaEquipe> {
  const gestor = podeGerirPessoas(acesso);
  return { alterar: acao(gestor), excluir: acao(gestor, motivoParaNaoExcluirEquipe(ocupacao)) };
}

export type AcaoDoMembro = "alterarPapel" | "alterarEquipe" | "remover";

export function allowedActionsDoMembro(
  acesso: AcessoAoProjeto,
  membro: Membro,
  membrosDoProjeto: readonly Membro[],
): AllowedActions<AcaoDoMembro> {
  const gestor = podeGerirPessoas(acesso);
  const motivo = motivoParaManterCoordenador(membro, membrosDoProjeto);
  return {
    alterarPapel: acao(gestor, motivo),
    alterarEquipe: acao(gestor && descreverPapel(membro.papel).exigeEquipe),
    remover: acao(gestor, motivo),
  };
}

export type AcaoDoConvite = "renovar" | "cancelar";

export function allowedActionsDoConvite(
  acesso: AcessoAoProjeto,
  convite: Convite,
  agora: Date,
): AllowedActions<AcaoDoConvite> {
  const emAberto = ["PENDENTE", "VENCIDO"].includes(situacaoDoConvite(convite, agora));
  const permitida = podeGerirPessoas(acesso) && emAberto;
  return { renovar: acao(permitida), cancelar: acao(permitida) };
}

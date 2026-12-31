import { situacaoDoConvite, type Convite } from "./convite";
import { motivoParaNaoExcluirDisciplina, type Disciplina } from "./disciplina";
import {
  motivoParaManterNaEquipe,
  motivoParaNaoExcluirEquipe,
  type DivisaoDoProjeto,
  type OcupacaoDaEquipe,
} from "./equipe";
import { naoEncontrado, negado } from "./erros";
import type { Fase } from "./fase";
import type { LiberacaoPasta } from "./liberacao-pasta";
import { descreverPapel, motivoParaManterCoordenador, type Membro } from "./membro";
import {
  motivoParaNaoCriarSubpasta,
  motivoParaNaoExcluirPasta,
  type OcupacaoDaPasta,
  type Pasta,
} from "./pasta";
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

/** Disciplinas, padrão de nomes e pastas. Ser administrador geral não conta aqui (ADR-011). */
export const podeConfigurarPadroes = (acesso: AcessoAoProjeto): boolean =>
  vinculoAtivo(acesso)?.papel === "COORDENADOR";

/** Ser administrador geral não conta aqui (ADR-011). */
export const podeVerDocumentos = (acesso: AcessoAoProjeto): boolean => vinculoAtivo(acesso) !== null;

type DisciplinaDoAcesso = Pick<Disciplina, "id" | "projetoId" | "equipeId">;

const coordena = (acesso: AcessoAoProjeto) => vinculoAtivo(acesso)?.papel === "COORDENADOR";

/** Só o projetista da equipe que responde hoje pela disciplina. O coordenador não envia. */
export function podeEnviar(acesso: AcessoAoProjeto, { projetoId, equipeId }: DisciplinaDoAcesso): boolean {
  const membro = vinculoAtivo(acesso);
  return membro?.papel === "PROJETISTA" && membro.projetoId === projetoId && membro.equipeId === equipeId;
}

/** A mesma regra de enviar: a coordenação aprova o conteúdo, e por isso não o escolhe. */
export const podeRetomarRevisao = podeEnviar;

/** Por `id`, como a conferência do lote as espera. */
export const disciplinasQueEnvia = (
  acesso: AcessoAoProjeto,
  disciplinas: readonly DisciplinaDoAcesso[],
): ReadonlySet<string> =>
  new Set(disciplinas.filter((disciplina) => podeEnviar(acesso, disciplina)).map(({ id }) => id));

const daEquipeOuDaCoordenacao = (acesso: AcessoAoProjeto, disciplina: DisciplinaDoAcesso) =>
  podeEnviar(acesso, disciplina) || (coordena(acesso) && acesso.projetoId === disciplina.projetoId);

/** Criar, renomear, mover e excluir subpastas, e mover documentos entre elas. */
export const podeOrganizarPasta = daEquipeOuDaCoordenacao;

/** Quem vê o WIP por uma liberação vê a revisão atual, sem o número da versão nem as anteriores. */
export const podeVerVersoesInternas = daEquipeOuDaCoordenacao;

export const podeLiberarAcesso = coordena;

/** Quem baixou e quem abriu cada arquivo. */
export const podeVerAcessosAosArquivos = coordena;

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

export function exigirConfigurarPadroes(acesso: AcessoAoProjeto): void {
  exigirAbrirProjeto(acesso);
  if (!podeConfigurarPadroes(acesso)) throw negado();
}

export function exigirVerDocumentos(acesso: AcessoAoProjeto): void {
  if (!podeVerDocumentos(acesso)) throw naoEncontrado();
}

export function exigirEnviar(acesso: AcessoAoProjeto, disciplina: DisciplinaDoAcesso): void {
  exigirVerDocumentos(acesso);
  if (!podeEnviar(acesso, disciplina)) throw negado("Só os projetistas da equipe da disciplina enviam arquivos dela.");
}

/** Não confere se a pessoa vê a revisão: para quem não a vê, ela precisa ser inexistente, e não negada. */
export function exigirRetomarRevisao(acesso: AcessoAoProjeto, disciplina: DisciplinaDoAcesso): void {
  exigirVerDocumentos(acesso);
  if (!podeRetomarRevisao(acesso, disciplina)) {
    throw negado("Só os projetistas da equipe da disciplina retomam uma revisão dela.");
  }
}

/** Não confere se a pessoa vê a pasta: para quem não a vê, ela precisa ser inexistente, e não negada. */
export function exigirOrganizarPasta(acesso: AcessoAoProjeto, disciplina: DisciplinaDoAcesso): void {
  exigirVerDocumentos(acesso);
  if (!podeOrganizarPasta(acesso, disciplina)) {
    throw negado("Só a equipe da disciplina e a coordenação organizam as subpastas.");
  }
}

export function exigirLiberarAcesso(acesso: AcessoAoProjeto): void {
  exigirVerDocumentos(acesso);
  if (!podeLiberarAcesso(acesso)) throw negado("Só a coordenação libera o acesso a uma pasta.");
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

export type AcaoDosPadroes = "cadastrarDisciplinas" | "definirPadrao" | "definirEstrutura";

export function allowedActionsDosPadroes(acesso: AcessoAoProjeto): AllowedActions<AcaoDosPadroes> {
  const pode = podeConfigurarPadroes(acesso);
  return { cadastrarDisciplinas: acao(pode), definirPadrao: acao(pode), definirEstrutura: acao(pode) };
}

export type AcaoDosFormatos = "definirFormatos";

export const allowedActionsDosFormatos = (acesso: AcessoAoProjeto): AllowedActions<AcaoDosFormatos> => ({
  definirFormatos: acao(podeConfigurarPadroes(acesso)),
});

export type AcaoDaDisciplina = "alterar" | "trocarEquipe" | "excluir";

export function allowedActionsDaDisciplina(
  acesso: AcessoAoProjeto,
  disciplina: Disciplina,
  divisao: DivisaoDoProjeto,
  temDocumentos = false,
): AllowedActions<AcaoDaDisciplina> {
  const pode = podeConfigurarPadroes(acesso);
  return {
    alterar: acao(pode),
    trocarEquipe: acao(pode, motivoParaManterNaEquipe(disciplina, divisao)),
    excluir: acao(pode, motivoParaNaoExcluirDisciplina(disciplina, divisao, temDocumentos)),
  };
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

export type AcaoDosDocumentos = "enviar";

/** Da tela Documentos como um todo. */
export const allowedActionsDosDocumentos = (
  acesso: AcessoAoProjeto,
  disciplinas: readonly DisciplinaDoAcesso[],
): AllowedActions<AcaoDosDocumentos> => ({ enviar: acao(disciplinasQueEnvia(acesso, disciplinas).size > 0) });

export type AcaoDoDocumento = "enviarRevisao" | "mover";

/** `disciplina`: a do documento. */
export const allowedActionsDoDocumento = (
  acesso: AcessoAoProjeto,
  disciplina: DisciplinaDoAcesso,
): AllowedActions<AcaoDoDocumento> => ({
  enviarRevisao: acao(podeEnviar(acesso, disciplina)),
  mover: acao(podeOrganizarPasta(acesso, disciplina)),
});

export type AcaoDaRevisao = "retomar";

/** `motivo`: o de `motivoParaNaoRetomar`. Com um, a ação não aparece, em vez de aparecer bloqueada em quase toda linha. */
export const allowedActionsDaRevisao = (
  acesso: AcessoAoProjeto,
  disciplina: DisciplinaDoAcesso,
  motivo: string | null,
): AllowedActions<AcaoDaRevisao> => ({ retomar: acao(motivo === null && podeRetomarRevisao(acesso, disciplina)) });

export type AcaoDoNivelGeral = "criarSubpasta" | "liberarAcesso";

/** Dos níveis que não são gravados: a disciplina, com `fase` nula, ou uma fase dela. */
export const allowedActionsDoNivelGeral = (
  acesso: AcessoAoProjeto,
  disciplina: DisciplinaDoAcesso,
  fase: Fase | null,
): AllowedActions<AcaoDoNivelGeral> => ({
  criarSubpasta: acao(fase !== null && podeOrganizarPasta(acesso, disciplina)),
  liberarAcesso: acao(podeLiberarAcesso(acesso)),
});

export type AcaoDaPasta = "criarSubpasta" | "renomear" | "mover" | "excluir" | "liberarAcesso";

export function allowedActionsDaPasta(
  acesso: AcessoAoProjeto,
  disciplina: DisciplinaDoAcesso,
  { pasta, pastas, ocupacao }: { pasta: Pasta; pastas: readonly Pasta[]; ocupacao: OcupacaoDaPasta },
): AllowedActions<AcaoDaPasta> {
  const organiza = podeOrganizarPasta(acesso, disciplina);
  return {
    criarSubpasta: acao(organiza, motivoParaNaoCriarSubpasta(pasta, pastas)),
    renomear: acao(organiza),
    mover: acao(organiza),
    excluir: acao(organiza, motivoParaNaoExcluirPasta(ocupacao)),
    liberarAcesso: acao(podeLiberarAcesso(acesso)),
  };
}

export type AcaoDaLiberacao = "remover";

/** A vencida ainda pode ser removida: enquanto isso, aparece na lista. */
export const allowedActionsDaLiberacao = (
  acesso: AcessoAoProjeto,
  { encerradaEm }: Pick<LiberacaoPasta, "encerradaEm">,
): AllowedActions<AcaoDaLiberacao> => ({ remover: acao(podeLiberarAcesso(acesso) && encerradaEm === null) });

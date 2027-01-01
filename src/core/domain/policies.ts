import type { ApontamentoDeProjeto } from "./apontamento";
import { situacaoDoConvite, type Convite } from "./convite";
import { motivoParaNaoExcluirDisciplina, type Disciplina } from "./disciplina";
import {
  motivoParaManterNaEquipe,
  motivoParaNaoExcluirEquipe,
  type DivisaoDoProjeto,
  type OcupacaoDaEquipe,
} from "./equipe";
import type { EstadoDaRevisao, Revisao } from "./documento";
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
import type { SituacaoDoPedido } from "./submissao";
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

/** Os avisos são do vínculo: o administrador geral que não é membro não tem nenhum. */
export const podeVerAvisos = (acesso: AcessoAoProjeto): boolean => vinculoAtivo(acesso) !== null;

type DisciplinaDoAcesso = Pick<Disciplina, "id" | "projetoId" | "equipeId">;

const coordena = (acesso: AcessoAoProjeto) => vinculoAtivo(acesso)?.papel === "COORDENADOR";

/** Só o projetista da equipe que responde hoje pela disciplina. O coordenador não envia. */
export function podeEnviar(acesso: AcessoAoProjeto, { projetoId, equipeId }: DisciplinaDoAcesso): boolean {
  const membro = vinculoAtivo(acesso);
  return membro?.papel === "PROJETISTA" && membro.projetoId === projetoId && membro.equipeId === equipeId;
}

/** A mesma regra de enviar: a coordenação aprova o conteúdo, e por isso não o escolhe. */
export const podeRetomarRevisao = podeEnviar;

/** E também cancelar o pedido, mesmo o de outra pessoa da equipe. */
export const podePedirAprovacao = podeEnviar;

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

/** Aprovar ou devolver um pedido. */
export const podeDecidir = coordena;

/** Não depende da equipe: publicar não tem pedido. */
export const podePublicar = coordena;

/** A fila de pedidos e a das compartilhadas a publicar. */
export const podeVerAprovacoes = coordena;

export const podeVerAuditoria = coordena;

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

/** As três abaixo, como a de retomar, não conferem se a pessoa vê a revisão. */
export function exigirPedirAprovacao(acesso: AcessoAoProjeto, disciplina: DisciplinaDoAcesso): void {
  exigirVerDocumentos(acesso);
  if (!podePedirAprovacao(acesso, disciplina)) {
    throw negado("Só os projetistas da equipe da disciplina pedem aprovação ou cancelam o pedido.");
  }
}

export function exigirDecidir(acesso: AcessoAoProjeto): void {
  exigirVerDocumentos(acesso);
  if (!podeDecidir(acesso)) throw negado("Só a coordenação aprova ou devolve um pedido.");
}

export function exigirPublicar(acesso: AcessoAoProjeto): void {
  exigirVerDocumentos(acesso);
  if (!podePublicar(acesso)) throw negado("Só a coordenação publica uma revisão.");
}

/** Nas três abaixo, para os demais, a tela não existe. */
export function exigirVerAvisos(acesso: AcessoAoProjeto): void {
  if (!podeVerAvisos(acesso)) throw naoEncontrado();
}

export function exigirVerAprovacoes(acesso: AcessoAoProjeto): void {
  if (!podeVerAprovacoes(acesso)) throw naoEncontrado();
}

export function exigirVerAuditoria(acesso: AcessoAoProjeto): void {
  if (!podeVerAuditoria(acesso)) throw naoEncontrado();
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

/** `disciplina`: a do documento. `congelamento`: o de `motivoDoCongelamento`, ao enviar. */
export const allowedActionsDoDocumento = (
  acesso: AcessoAoProjeto,
  disciplina: DisciplinaDoAcesso,
  congelamento: string | null = null,
): AllowedActions<AcaoDoDocumento> => ({
  enviarRevisao: acao(podeEnviar(acesso, disciplina), congelamento),
  mover: acao(podeOrganizarPasta(acesso, disciplina)),
});

export type AcaoDaRevisao = "retomar";

/**
 * `motivo`: o de `motivoParaNaoRetomar`. Com um, a ação não aparece, em vez de aparecer bloqueada em quase toda linha.
 * `congelamento`: o de `motivoDoCongelamento`, ao retomar. Esse passa, e a ação aparece bloqueada.
 */
export const allowedActionsDaRevisao = (
  acesso: AcessoAoProjeto,
  disciplina: DisciplinaDoAcesso,
  motivo: string | null,
  congelamento: string | null = null,
): AllowedActions<AcaoDaRevisao> => ({
  retomar: acao(motivo === null && podeRetomarRevisao(acesso, disciplina), congelamento),
});

export type AcaoDoFluxo = "pedirAprovacao" | "cancelarPedido" | "aprovar" | "devolver" | "publicar";

/** De uma revisão. `pedido`: o de `situacaoDoPedido`. */
export function allowedActionsDoFluxo(
  acesso: AcessoAoProjeto,
  disciplina: DisciplinaDoAcesso,
  { estado, pedido }: Pick<Revisao, "estado"> & { readonly pedido: SituacaoDoPedido | null },
): AllowedActions<AcaoDoFluxo> {
  const emWip = estado === "WIP";
  const pendente = emWip && pedido === "PENDENTE";
  const pede = podePedirAprovacao(acesso, disciplina);
  const decide = podeDecidir(acesso);
  return {
    pedirAprovacao: acao(pede && emWip && !pendente),
    cancelarPedido: acao(pede && pendente),
    aprovar: acao(decide && pendente),
    devolver: acao(decide && pendente),
    publicar: acao(podePublicar(acesso) && estado === "COMPARTILHADO"),
  };
}

export type AcaoDaFila = "aprovar" | "devolver" | "publicar";

/** Em lote, na tela Aprovações. De cada item valem as de cima, conferidas de novo ao decidir. */
export const allowedActionsDaFila = (acesso: AcessoAoProjeto): AllowedActions<AcaoDaFila> => ({
  aprovar: acao(podeDecidir(acesso)),
  devolver: acao(podeDecidir(acesso)),
  publicar: acao(podePublicar(acesso)),
});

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

type ApontamentoDaPolitica = Pick<
  ApontamentoDeProjeto,
  "projetoId" | "disciplinaId" | "status" | "autorId" | "responsavelId" | "documentoId"
>;

/** Só COORDENADOR e PROJETISTA ativos veem apontamentos `PROJETO`. OBRA, LEITOR e `adminGeral` não membro não veem. */
export function podeVerApontamentos(acesso: AcessoAoProjeto): boolean {
  const papel = vinculoAtivo(acesso)?.papel;
  return papel === "COORDENADOR" || papel === "PROJETISTA";
}

export function exigirVerApontamentos(acesso: AcessoAoProjeto): void {
  if (!podeVerApontamentos(acesso)) throw naoEncontrado();
}

const ehAutorDoApontamento = (acesso: AcessoAoProjeto, apontamento: Pick<ApontamentoDaPolitica, "autorId">) =>
  vinculoAtivo(acesso)?.usuarioId === apontamento.autorId;

const ehResponsavelDoApontamento = (
  acesso: AcessoAoProjeto,
  apontamento: Pick<ApontamentoDaPolitica, "responsavelId">,
) => vinculoAtivo(acesso)?.usuarioId === apontamento.responsavelId;

const mesmoProjetoEDisciplina = (
  acesso: AcessoAoProjeto,
  apontamento: Pick<ApontamentoDaPolitica, "projetoId" | "disciplinaId">,
  disciplina: DisciplinaDoAcesso,
) =>
  acesso.projetoId === apontamento.projetoId &&
  disciplina.projetoId === apontamento.projetoId &&
  disciplina.id === apontamento.disciplinaId;

const podeAlterarPeloVinculo = (
  acesso: AcessoAoProjeto,
  apontamento: ApontamentoDaPolitica,
  disciplina: DisciplinaDoAcesso,
) =>
  podeVerApontamentos(acesso) &&
  mesmoProjetoEDisciplina(acesso, apontamento, disciplina) &&
  (ehAutorDoApontamento(acesso, apontamento) ||
    ehResponsavelDoApontamento(acesso, apontamento) ||
    daEquipeOuDaCoordenacao(acesso, disciplina));

const podeTratarPeloVinculo = (
  acesso: AcessoAoProjeto,
  apontamento: ApontamentoDaPolitica,
  disciplina: DisciplinaDoAcesso,
) =>
  podeVerApontamentos(acesso) &&
  mesmoProjetoEDisciplina(acesso, apontamento, disciplina) &&
  (ehResponsavelDoApontamento(acesso, apontamento) || daEquipeOuDaCoordenacao(acesso, disciplina));

const podeEncerrarPeloVinculo = (
  acesso: AcessoAoProjeto,
  apontamento: Pick<ApontamentoDaPolitica, "projetoId" | "autorId">,
) =>
  podeVerApontamentos(acesso) &&
  acesso.projetoId === apontamento.projetoId &&
  (coordena(acesso) || ehAutorDoApontamento(acesso, apontamento));

/**
 * Em revisão `WIP`, só a equipe da disciplina ou a coordenação cria (quem vê por liberação de pasta não pode).
 * Em revisão `ARQUIVADO`, ninguém cria. Fora disso (`COMPARTILHADO`, `PUBLICADO` ou avulso), qualquer coordenador ou projetista.
 */
export function podeCriarApontamento(
  acesso: AcessoAoProjeto,
  disciplina: DisciplinaDoAcesso,
  estadoDaRevisao: EstadoDaRevisao | null = null,
): boolean {
  if (!podeVerApontamentos(acesso) || acesso.projetoId !== disciplina.projetoId) return false;
  if (estadoDaRevisao === "ARQUIVADO") return false;
  if (estadoDaRevisao === "WIP") return daEquipeOuDaCoordenacao(acesso, disciplina);
  return true;
}

export function exigirCriarApontamento(
  acesso: AcessoAoProjeto,
  disciplina: DisciplinaDoAcesso,
  estadoDaRevisao: EstadoDaRevisao | null = null,
): void {
  exigirVerApontamentos(acesso);
  if (acesso.projetoId !== disciplina.projetoId) throw naoEncontrado();
  if (estadoDaRevisao === "WIP" && !daEquipeOuDaCoordenacao(acesso, disciplina)) {
    throw negado("Só a equipe da disciplina e a coordenação criam apontamentos em uma revisão em WIP.");
  }
}

/** Editar campos, vincular prancha, ajustar/remover pino e anexar/remover imagem. */
export const podeEditarApontamento = (
  acesso: AcessoAoProjeto,
  apontamento: ApontamentoDaPolitica,
  disciplina: DisciplinaDoAcesso,
): boolean => apontamento.status !== "ENCERRADO" && podeAlterarPeloVinculo(acesso, apontamento, disciplina);

export function exigirEditarApontamento(
  acesso: AcessoAoProjeto,
  apontamento: ApontamentoDaPolitica,
  disciplina: DisciplinaDoAcesso,
): void {
  exigirVerApontamentos(acesso);
  if (!podeAlterarPeloVinculo(acesso, apontamento, disciplina)) {
    throw negado("Só o autor, o responsável, a equipe da disciplina ou a coordenação podem editar este apontamento.");
  }
}

/** Alterar equipes visíveis: equipe da disciplina ou coordenação, bloqueado se `ENCERRADO` ou em revisão `WIP`. */
export const podeGerirVisibilidade = (
  acesso: AcessoAoProjeto,
  apontamento: ApontamentoDaPolitica,
  disciplina: DisciplinaDoAcesso,
  estadoDaRevisao: EstadoDaRevisao | null = null,
): boolean =>
  apontamento.status !== "ENCERRADO" &&
  estadoDaRevisao !== "WIP" &&
  mesmoProjetoEDisciplina(acesso, apontamento, disciplina) &&
  daEquipeOuDaCoordenacao(acesso, disciplina);

export function exigirGerirVisibilidade(
  acesso: AcessoAoProjeto,
  apontamento: ApontamentoDaPolitica,
  disciplina: DisciplinaDoAcesso,
): void {
  exigirVerApontamentos(acesso);
  if (!mesmoProjetoEDisciplina(acesso, apontamento, disciplina) || !daEquipeOuDaCoordenacao(acesso, disciplina)) {
    throw negado("Só a equipe da disciplina ou a coordenação podem alterar quem vê este apontamento.");
  }
}

/** Iniciar (`ABERTO` → `EM_ANDAMENTO`) e resolver (`ABERTO`/`EM_ANDAMENTO` → `RESOLVIDO`). */
export const podeTratarApontamento = (
  acesso: AcessoAoProjeto,
  apontamento: ApontamentoDaPolitica,
  disciplina: DisciplinaDoAcesso,
): boolean =>
  (apontamento.status === "ABERTO" || apontamento.status === "EM_ANDAMENTO") &&
  podeTratarPeloVinculo(acesso, apontamento, disciplina);

export function exigirTratarApontamento(
  acesso: AcessoAoProjeto,
  apontamento: ApontamentoDaPolitica,
  disciplina: DisciplinaDoAcesso,
): void {
  exigirVerApontamentos(acesso);
  if (!podeTratarPeloVinculo(acesso, apontamento, disciplina)) {
    throw negado("Só o responsável, a equipe da disciplina ou a coordenação podem tratar este apontamento.");
  }
}

export const podeEncerrarApontamento = (
  acesso: AcessoAoProjeto,
  apontamento: Pick<ApontamentoDaPolitica, "projetoId" | "status" | "autorId">,
): boolean => apontamento.status !== "ENCERRADO" && podeEncerrarPeloVinculo(acesso, apontamento);

export function exigirEncerrarApontamento(
  acesso: AcessoAoProjeto,
  apontamento: Pick<ApontamentoDaPolitica, "projetoId" | "status" | "autorId">,
): void {
  exigirVerApontamentos(acesso);
  if (!podeEncerrarPeloVinculo(acesso, apontamento)) {
    throw negado("Só quem criou o apontamento ou a coordenação pode encerrá-lo.");
  }
}

export const podeReabrirApontamento = (
  acesso: AcessoAoProjeto,
  apontamento: ApontamentoDaPolitica,
  disciplina: DisciplinaDoAcesso,
): boolean =>
  (apontamento.status === "RESOLVIDO" || apontamento.status === "ENCERRADO") &&
  podeAlterarPeloVinculo(acesso, apontamento, disciplina);

export function exigirReabrirApontamento(
  acesso: AcessoAoProjeto,
  apontamento: ApontamentoDaPolitica,
  disciplina: DisciplinaDoAcesso,
): void {
  exigirVerApontamentos(acesso);
  if (!podeAlterarPeloVinculo(acesso, apontamento, disciplina)) {
    throw negado("Só o autor, o responsável, a equipe da disciplina ou a coordenação podem reabrir este apontamento.");
  }
}

/** Qualquer pessoa que vê o apontamento pode comentar enquanto ele não estiver encerrado. */
export const podeComentarApontamento = (
  acesso: AcessoAoProjeto,
  apontamento: Pick<ApontamentoDaPolitica, "projetoId" | "status">,
  podeVerEsteApontamento = true,
): boolean =>
  podeVerApontamentos(acesso) &&
  podeVerEsteApontamento &&
  acesso.projetoId === apontamento.projetoId &&
  apontamento.status !== "ENCERRADO";

export function exigirComentarApontamento(
  acesso: AcessoAoProjeto,
  apontamento: Pick<ApontamentoDaPolitica, "projetoId" | "status">,
): void {
  exigirVerApontamentos(acesso);
  if (acesso.projetoId !== apontamento.projetoId) throw naoEncontrado();
}

export type AcaoDosApontamentos = "criar";

export const allowedActionsDosApontamentos = (acesso: AcessoAoProjeto): AllowedActions<AcaoDosApontamentos> => ({
  criar: acao(podeVerApontamentos(acesso)),
});

export type AcaoDoApontamento =
  | "editar"
  | "vincularPrancha"
  | "editarPosicao"
  | "anexarImagem"
  | "removerImagem"
  | "gerirVisibilidade"
  | "iniciar"
  | "resolver"
  | "encerrar"
  | "reabrir"
  | "comentar";

export const MOTIVO_VISIBILIDADE_EM_WIP =
  "Enquanto a revisão estiver em WIP, o apontamento continua interno. Escolha quem verá ao pedir aprovação.";

export function allowedActionsDoApontamento(
  acesso: AcessoAoProjeto,
  apontamento: ApontamentoDaPolitica,
  disciplina: DisciplinaDoAcesso,
  estadoDaRevisao: EstadoDaRevisao | null = null,
): AllowedActions<AcaoDoApontamento> {
  const podeEditar = podeEditarApontamento(acesso, apontamento, disciplina);
  const podeGerirPeloPapel =
    apontamento.status !== "ENCERRADO" &&
    mesmoProjetoEDisciplina(acesso, apontamento, disciplina) &&
    daEquipeOuDaCoordenacao(acesso, disciplina);
  const podeTratar = podeTratarApontamento(acesso, apontamento, disciplina);
  return {
    editar: acao(podeEditar),
    vincularPrancha: acao(apontamento.documentoId === null && podeEditar),
    editarPosicao: acao(apontamento.documentoId !== null && podeEditar),
    anexarImagem: acao(podeEditar),
    removerImagem: acao(podeEditar),
    gerirVisibilidade: acao(podeGerirPeloPapel, estadoDaRevisao === "WIP" ? MOTIVO_VISIBILIDADE_EM_WIP : null),
    iniciar: acao(apontamento.status === "ABERTO" && podeTratar),
    resolver: acao(podeTratar),
    encerrar: acao(podeEncerrarApontamento(acesso, apontamento)),
    reabrir: acao(podeReabrirApontamento(acesso, apontamento, disciplina)),
    comentar: acao(podeComentarApontamento(acesso, apontamento)),
  };
}

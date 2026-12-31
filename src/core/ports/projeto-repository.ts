import type { Convite, HashDoToken } from "@/core/domain/convite";
import type { Disciplina } from "@/core/domain/disciplina";
import type { Equipe } from "@/core/domain/equipe";
import type { EstruturaPastas } from "@/core/domain/estrutura-pastas";
import type { LiberacaoPasta } from "@/core/domain/liberacao-pasta";
import type { Membro } from "@/core/domain/membro";
import type { PadraoNomenclatura } from "@/core/domain/padrao-nomenclatura";
import type { Projeto } from "@/core/domain/projeto";
import type { Email } from "@/core/domain/usuario";

export interface ProjetoComVinculo {
  readonly projeto: Projeto;
  readonly membro: Membro | null;
  readonly equipe: Equipe | null;
}

export interface MembroComPessoa {
  readonly membro: Membro;
  readonly pessoa: { readonly nome: string; readonly email: Email };
}

/**
 * - Todo `salvar` insere ou atualiza pelo `id`.
 * - Unicidade violada vira `ErroDeDominio` com `CONFLITO` e o campo: `codigo` (projeto e disciplina),
 *   `nome` (equipe) ou `email` (membro ativo e convite pendente).
 * - `id` malformado, vindo de uma URL, é tratado como inexistente.
 * - Métodos `bloquear*` usam `SELECT ... FOR UPDATE` e devolvem a linha como está depois da espera.
 * - Trave sempre o projeto antes dos seus convites e envios. Gravar um membro ou um evento também espera pelo
 *   projeto travado, e a ordem inversa causaria deadlock.
 */
export interface IProjetoRepository {
  porId(projetoId: string): Promise<Projeto | null>;
  /** Use antes de alterar disciplinas, padrão, estrutura, equipes, membros ou convites do projeto e antes de contar coordenadores. */
  bloquear(projetoId: string): Promise<Projeto | null>;
  /**
   * `SELECT ... FOR SHARE`, para enviar arquivos: os envios correm juntos, mas esperam `bloquear`, e ele espera por eles.
   * Na mesma transação, não chame `bloquear` depois: dois envios assim se travariam.
   */
  bloquearParaEnvio(projetoId: string): Promise<Projeto | null>;
  /** `VINCULADOS`: só onde a pessoa é membro ativo. `TODOS`: também os demais, com `membro` nulo. */
  listar(usuarioId: string, alcance: "VINCULADOS" | "TODOS"): Promise<ProjetoComVinculo[]>;
  salvar(projeto: Projeto): Promise<void>;

  disciplinas(projetoId: string): Promise<Disciplina[]>;
  salvarDisciplinas(disciplinas: readonly Disciplina[]): Promise<void>;
  /** As fases, subpastas e liberações dela saem junto. Com documentos, é `CONFLITO`. */
  excluirDisciplina(disciplina: Disciplina): Promise<void>;

  /** A versão atual. Todo projeto tem um padrão e uma estrutura desde que nasce. */
  padrao(projetoId: string): Promise<PadraoNomenclatura>;
  /** As versões antes desta, da mais antiga à mais nova. */
  padroesAnteriores(padrao: PadraoNomenclatura): Promise<PadraoNomenclatura[]>;
  /** Só acrescenta: gravar uma versão que já existe falha, porque as anteriores nunca mudam. */
  acrescentarPadrao(padrao: PadraoNomenclatura): Promise<void>;
  estrutura(projetoId: string): Promise<EstruturaPastas>;
  /** Substitui a anterior. As disciplinas dela já precisam estar gravadas. */
  salvarEstrutura(estrutura: EstruturaPastas): Promise<void>;

  equipes(projetoId: string): Promise<Equipe[]>;
  salvarEquipe(equipe: Equipe): Promise<void>;
  /**
   * Libera as disciplinas, e a equipe some de `equipes`. Membros encerrados e convites antigos continuam
   * gravados com a equipe que tinham. `agora` permite encerrar a linha em vez de apagá-la.
   */
  excluirEquipe(equipe: Equipe, agora: Date): Promise<void>;

  membroAtivo(projetoId: string, usuarioId: string): Promise<Membro | null>;
  membrosAtivos(projetoId: string): Promise<MembroComPessoa[]>;
  salvarMembro(membro: Membro): Promise<void>;

  /** Sem as encerradas. Inclui as vencidas, que ainda podem ser removidas. */
  liberacoes(projetoId: string): Promise<LiberacaoPasta[]>;
  /** Depois de gravada, só o encerramento muda. */
  salvarLiberacao(liberacao: LiberacaoPasta): Promise<void>;

  /** Inclui os vencidos, que continuam gravados como pendentes. */
  convitesPendentes(projetoId: string): Promise<Convite[]>;
  /** Em qualquer situação. Só para exibir; para aceitar, use `bloquearConvitePorHash`. */
  convitePorHash(hash: HashDoToken): Promise<Convite | null>;
  bloquearConvitePorHash(hash: HashDoToken): Promise<Convite | null>;
  bloquearConvite(projetoId: string, conviteId: string): Promise<Convite | null>;
  /**
   * De todos os projetos, inclusive vencidos. Trava antes os projetos, em ordem de `id`, para que duas
   * entradas simultâneas não se travem.
   */
  bloquearConvitesPendentesDoEmail(email: Email): Promise<Convite[]>;
  salvarConvite(convite: Convite): Promise<void>;
}

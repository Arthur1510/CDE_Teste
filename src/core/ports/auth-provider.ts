import type { Email } from "@/core/domain/usuario";

export interface IdentidadeAutenticada {
  readonly identidade: string;
  readonly email: Email;
}

/** Só `criarSenhaPorCodigo` a devolve: é a prova de que a pessoa abriu o link do e-mail. */
export interface ContaConfirmada extends IdentidadeAutenticada {
  /** O nome informado no cadastro; nulo em conta criada direto no provedor. */
  readonly nome: string | null;
}

/** Uma instância por requisição. Falhas previstas são `ErroDeDominio`. */
export interface IAuthProvider {
  getCurrentUser(): Promise<IdentidadeAutenticada | null>;

  /**
   * Envia o link para criar a senha. Se a conta já existir, envia do mesmo jeito e não altera nada nela.
   * Não devolve nem lança algo que revele a existência da conta.
   */
  cadastrar(dados: { nome: string; email: Email }): Promise<void>;

  /**
   * Só com um convite válido para o e-mail. Não confirma o e-mail nem abre sessão: em seguida, use `entrar`.
   * Conta existente lança `CONFLITO`, mesmo que ainda não tenha senha.
   */
  criarConta(dados: { nome: string; email: Email; senha: string }): Promise<IdentidadeAutenticada>;

  /** Abre a sessão. Conta inexistente, sem senha ou senha errada lançam o mesmo `INVALIDO`, sem campo. */
  entrar(dados: { email: Email; senha: string }): Promise<IdentidadeAutenticada>;

  sair(): Promise<void>;

  /**
   * Cadastro e recuperação. Recusa a senha curta antes de gastar o código; depois confere o código,
   * troca a senha e encerra as outras sessões, nessa ordem, e deixa a pessoa em uma sessão nova.
   * Só retorna se as três partes derem certo. Código inválido, usado ou vencido lança `INVALIDO` em `codigo`.
   */
  criarSenhaPorCodigo(codigo: string, senha: string): Promise<ContaConfirmada>;

  /** Com o mesmo silêncio de `cadastrar`. */
  pedirRecuperacao(email: Email): Promise<void>;

  /** Exige sessão. Senha atual errada lança `INVALIDO` em `senhaAtual`. Encerra as outras sessões. */
  alterarSenha(dados: { senhaAtual: string; novaSenha: string }): Promise<void>;
}

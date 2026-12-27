import { createServerClient } from "@supabase/ssr";
import {
  createClient,
  isAuthRetryableFetchError,
  type AuthError,
  type Session,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";
import { conflito, invalido, naoAutenticado } from "@/core/domain/erros";
import { conferirSenha, lerEmail, type Email } from "@/core/domain/usuario";
import type { ContaConfirmada, IAuthProvider, IdentidadeAutenticada } from "@/core/ports/auth-provider";
import { opcoesDoCookieDeSessao, type Requisicao } from "../requisicao";

export interface AcessoAoSupabase {
  readonly url: string;
  readonly chaveSecreta: string;
}

type Credencial = Parameters<IAuthProvider["entrar"]>[0];

const RECUSAS_DE_LOGIN = new Set(["invalid_credentials", "email_not_confirmed", "user_banned"]);
const LINK_SEM_VALOR = "Este link não vale mais. Peça um novo.";
const SENHA_FRACA = "Escolha uma senha mais difícil de adivinhar.";

const descrever = ({ code, status }: AuthError) => `${code ?? "sem código"}, status ${status ?? "desconhecido"}`;

/** Sem a mensagem do provedor, que pode trazer o e-mail. */
const falha = (operacao: string, erro: AuthError) =>
  new Error(`Falha no Supabase Auth ao ${operacao} (${descrever(erro)}).`);

function lerErro(operacao: string, erro: AuthError): Error {
  if (erro.code === "over_request_rate_limit") {
    return invalido("Muitas tentativas. Aguarde alguns minutos e tente de novo.");
  }
  return falha(operacao, erro);
}

const daConta = ({ id, email }: User): IdentidadeAutenticada => ({ identidade: id, email: lerEmail(email ?? "") });

const nomeInformado = ({ user_metadata: { nome } }: User): string | null => (typeof nome === "string" ? nome : null);

/** Usado só no servidor, com a chave secreta: é ela que permite informar o IP de quem acessa. */
export class AuthSupabase implements IAuthProvider {
  /** Guarda a sessão nos cookies da requisição. */
  private readonly comCookies: SupabaseClient;

  constructor(
    private readonly acesso: AcessoAoSupabase,
    private readonly requisicao: Requisicao,
  ) {
    this.comCookies = createServerClient(acesso.url, acesso.chaveSecreta, {
      cookieOptions: opcoesDoCookieDeSessao(requisicao),
      cookies: {
        getAll: () => requisicao.cookies.ler(),
        setAll: (cookies, cabecalhos) => requisicao.cookies.gravar(cookies, cabecalhos),
      },
      global: { headers: this.cabecalhos() },
    });
  }

  /** Consulta o servidor: o token é válido por até uma hora, mesmo depois de a sessão ser encerrada. */
  async getCurrentUser(): Promise<IdentidadeAutenticada | null> {
    const { data, error } = await this.comCookies.auth.getUser();
    if (error && isAuthRetryableFetchError(error)) throw falha("ler a sessão", error);
    return data.user && daConta(data.user);
  }

  async cadastrar({ nome, email }: { nome: string; email: Email }): Promise<void> {
    // Sem `password`, o Supabase sorteia uma e não a revela. `signUp` a exigiria, e o link dele confirmaria
    // a conta com a senha de quem a pediu.
    const { error } = await this.semSessao().auth.admin.createUser({ email, user_metadata: { nome } });
    if (error && error.code !== "email_exists") this.silenciar("cadastrar", error);
    await this.pedirRecuperacao(email);
  }

  async criarConta({ nome, email, senha }: { nome: string } & Credencial): Promise<IdentidadeAutenticada> {
    conferirSenha(senha);
    const { data, error } = await this.semSessao().auth.admin.createUser({
      email,
      password: senha,
      user_metadata: { nome },
      // Só para o Supabase permitir o login; quem confirma o e-mail no CDE é `sincronizarConta` (ADR-006).
      email_confirm: true,
    });
    if (error?.code === "email_exists") throw conflito("Já existe uma conta com este e-mail. Entre com ela.", "email");
    if (error?.code === "weak_password") throw invalido(SENHA_FRACA, "senha");
    if (error) throw lerErro("criar a conta", error);
    return daConta(data.user);
  }

  async entrar(credencial: Credencial): Promise<IdentidadeAutenticada> {
    const { user } = await this.conferirCredencial(this.comCookies, credencial, () =>
      invalido("E-mail ou senha incorretos."),
    );
    return daConta(user);
  }

  async sair(): Promise<void> {
    const { error } = await this.comCookies.auth.signOut({ scope: "local" });
    if (error) throw falha("sair", error);
  }

  async criarSenhaPorCodigo(codigo: string, senha: string): Promise<ContaConfirmada> {
    conferirSenha(senha);
    const cliente = this.semSessao();
    const { data, error } = await cliente.auth.verifyOtp({ token_hash: codigo, type: "recovery" });
    if (error && (error.code === "otp_expired" || error.code === "validation_failed")) {
      throw invalido(LINK_SEM_VALOR, "codigo");
    }
    if (error) throw lerErro("conferir o código", error);
    if (!data.user || !data.session) throw new Error("O Supabase Auth aceitou o código sem abrir uma sessão.");

    // Só o Supabase sabe dizer que a senha é fraca, e ele só a avalia depois de gastar o código.
    await this.trocarSenha(cliente, data.session, senha, () =>
      invalido("Esta senha é fácil de adivinhar, e o link já foi usado. Peça um novo e escolha outra.", "senha"),
    );
    return { ...daConta(data.user), nome: nomeInformado(data.user) };
  }

  async pedirRecuperacao(email: Email): Promise<void> {
    const { error } = await this.semSessao().auth.resetPasswordForEmail(email);
    if (error) this.silenciar("enviar o link", error);
  }

  async alterarSenha({ senhaAtual, novaSenha }: { senhaAtual: string; novaSenha: string }): Promise<void> {
    const atual = await this.getCurrentUser();
    if (!atual) throw naoAutenticado();
    conferirSenha(novaSenha, "novaSenha");
    const cliente = this.semSessao();
    const sessao = await this.conferirCredencial(cliente, { email: atual.email, senha: senhaAtual }, () =>
      invalido("A senha atual está incorreta.", "senhaAtual"),
    );
    await this.trocarSenha(cliente, sessao, novaSenha, () => invalido(SENHA_FRACA, "novaSenha"));
  }

  /** Chamado pelo proxy, porque páginas não gravam cookies. */
  async renovarSessao(): Promise<void> {
    await this.comCookies.auth.getClaims();
  }

  /** `sessao` é a de `cliente`, ainda fora dos cookies: só quem conclui a troca entra. */
  private async trocarSenha(
    cliente: SupabaseClient,
    sessao: Session,
    senha: string,
    recusaDaFraca: () => Error,
  ): Promise<void> {
    const { error: naTroca } = await cliente.auth.updateUser({ password: senha });
    if (naTroca?.code === "weak_password") throw recusaDaFraca();
    // Repetir a senha que já valia dá no mesmo para quem acabou de provar que é o dono da conta.
    if (naTroca && naTroca.code !== "same_password") throw lerErro("trocar a senha", naTroca);

    // `auth.signOut` ignora parte das falhas; aqui, uma sessão que continuasse aberta precisa aparecer.
    const { error: noEncerramento } = await cliente.auth.admin.signOut(sessao.access_token, "others");
    if (noEncerramento) throw falha("encerrar as outras sessões", noEncerramento);

    const { error: naEntrada } = await this.comCookies.auth.setSession(sessao);
    if (naEntrada) throw falha("abrir a sessão", naEntrada);
  }

  private async conferirCredencial(
    cliente: SupabaseClient,
    { email, senha }: Credencial,
    recusa: () => Error,
  ): Promise<Session> {
    const { data, error } = await cliente.auth.signInWithPassword({ email, password: senha });
    if (error && RECUSAS_DE_LOGIN.has(error.code ?? "")) throw recusa();
    if (error) throw lerErro("entrar", error);
    return data.session;
  }

  /** Avisar quem pediu revelaria a conta: o limite de envios, por exemplo, só existe para contas que existem. */
  private silenciar(operacao: string, erro: AuthError): void {
    console.error(falha(operacao, erro).message);
  }

  private semSessao(): SupabaseClient {
    return createClient(this.acesso.url, this.acesso.chaveSecreta, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: this.cabecalhos() },
    });
  }

  private cabecalhos(): Record<string, string> {
    return this.requisicao.ip ? { "Sb-Forwarded-For": this.requisicao.ip } : {};
  }
}

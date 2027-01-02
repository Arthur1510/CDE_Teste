import { invalido } from "./erros";
import { lerNome, nomeValido, TAMANHO_MAXIMO_DO_NOME } from "./nome";

declare const marcaDeEmail: unique symbol;
/** E-mail já normalizado por `lerEmail`. */
export type Email = string & { readonly [marcaDeEmail]: true };

export interface Usuario {
  readonly id: string;
  /** Identificador da conta no provedor de login. */
  readonly identidade: string;
  readonly email: Email;
  readonly nome: string;
  readonly emailConfirmadoEm: Date | null;
  readonly adminGeral: boolean;
  /** O resumo diário dos avisos. O convite não depende desta escolha. */
  readonly resumoPorEmail: boolean;
}

export const TAMANHO_MINIMO_DA_SENHA = 10;
/** O Supabase recusa mais do que isto, porque o bcrypt ignora o que passa de 72 bytes. */
const TAMANHO_MAXIMO_DA_SENHA_EM_BYTES = 72;
const TAMANHO_MAXIMO_DO_EMAIL = 254;

// Só ASCII: o sinal de Kelvin (U+212A), por exemplo, vira "k" em minúsculas e passaria pelo endereço de outra pessoa.
const FORMATO_DO_EMAIL = /^[!-?A-~]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

export function lerEmail(texto: string): Email {
  const email = texto.trim();
  if (email.length > TAMANHO_MAXIMO_DO_EMAIL || !FORMATO_DO_EMAIL.test(email)) {
    throw invalido("Informe um e-mail válido.", "email");
  }
  return email.toLowerCase() as Email;
}

export function conferirSenha(senha: string, campo = "senha"): void {
  if ([...senha].length < TAMANHO_MINIMO_DA_SENHA) {
    throw invalido(`A senha precisa ter ao menos ${TAMANHO_MINIMO_DA_SENHA} caracteres.`, campo);
  }
  if (new TextEncoder().encode(senha).length > TAMANHO_MAXIMO_DA_SENHA_EM_BYTES) {
    throw invalido("A senha é longa demais. Use até 72 caracteres; letras com acento contam em dobro.", campo);
  }
}

/**
 * O nome vindo do provedor pode faltar ou ter sido escrito por outra pessoa que usou o mesmo e-mail.
 * Recusá-lo impediria o dono de confirmar a conta; por isso vira um nome provisório, editável no perfil.
 */
export function novoUsuario(conta: { identidade: string; email: Email; nome: string | null }): Usuario {
  const nome =
    conta.nome !== null && nomeValido(conta.nome)
      ? lerNome(conta.nome)
      : conta.email.split("@")[0].slice(0, TAMANHO_MAXIMO_DO_NOME);

  return {
    id: crypto.randomUUID(),
    identidade: conta.identidade,
    email: conta.email,
    nome,
    emailConfirmadoEm: null,
    adminGeral: false,
    resumoPorEmail: true,
  };
}

export const confirmarEmail = (usuario: Usuario, agora: Date): Usuario => ({
  ...usuario,
  emailConfirmadoEm: usuario.emailConfirmadoEm ?? agora,
});

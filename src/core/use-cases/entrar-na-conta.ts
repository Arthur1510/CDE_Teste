import { lerNome } from "@/core/domain/nome";
import { lerEmail, type Usuario } from "@/core/domain/usuario";
import type { IAuthProvider } from "@/core/ports/auth-provider";
import type { IUnitOfWork } from "@/core/ports/unit-of-work";
import { aceitarConvite, consultarConvite } from "./aceitar-convite";
import { sincronizarConta } from "./sincronizar-conta";

/** Antes de haver sessão. */
export interface ContextoDeConta {
  readonly auth: IAuthProvider;
  readonly unitOfWork: IUnitOfWork;
  readonly agora: Date;
}

export async function entrarNaConta(
  contexto: ContextoDeConta,
  dados: { email: string; senha: string },
): Promise<Usuario> {
  const conta = await contexto.auth.entrar({ email: lerEmail(dados.email), senha: dados.senha });
  return sincronizarConta(contexto, { ...conta, nome: null, provouSerDonoDoEmail: false });
}

/** Pelo link do e-mail, no cadastro e na recuperação: o único caminho que confirma o e-mail. */
export async function confirmarConta(
  contexto: ContextoDeConta,
  dados: { codigo: string; senha: string },
): Promise<Usuario> {
  const conta = await contexto.auth.criarSenhaPorCodigo(dados.codigo, dados.senha);
  return sincronizarConta(contexto, { ...conta, provouSerDonoDoEmail: true });
}

/** O e-mail é sempre o do convite: o informado por quem abriu o link daria a conta de outra pessoa. */
export async function criarContaPorConvite(
  contexto: ContextoDeConta,
  dados: { token: string; nome: string; senha: string },
): Promise<{ projetoId: string }> {
  const { email } = await consultarConvite(contexto, dados.token);
  const nome = lerNome(dados.nome);
  await contexto.auth.criarConta({ nome, email, senha: dados.senha });
  return entrarEAceitar(contexto, { token: dados.token, email, senha: dados.senha, nome });
}

export async function entrarPorConvite(
  contexto: ContextoDeConta,
  dados: { token: string; senha: string },
): Promise<{ projetoId: string }> {
  const { email } = await consultarConvite(contexto, dados.token);
  return entrarEAceitar(contexto, { ...dados, email, nome: null });
}

async function entrarEAceitar(
  contexto: ContextoDeConta,
  { token, nome, ...credencial }: Parameters<IAuthProvider["entrar"]>[0] & { token: string; nome: string | null },
): Promise<{ projetoId: string }> {
  const conta = await contexto.auth.entrar(credencial);
  await sincronizarConta(contexto, { ...conta, nome, provouSerDonoDoEmail: false });
  return aceitarConvite({ ...contexto, identidade: conta.identidade }, token);
}

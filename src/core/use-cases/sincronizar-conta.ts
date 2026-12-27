import { convitesAceitosSemLink } from "@/core/domain/convite";
import { ErroDeDominio } from "@/core/domain/erros";
import { confirmarEmail, novoUsuario, type Usuario } from "@/core/domain/usuario";
import type { IdentidadeAutenticada } from "@/core/ports/auth-provider";
import type { IUnitOfWork, Repositorios } from "@/core/ports/unit-of-work";
import { vincularPorConvite } from "./aceitar-convite";

export interface ContaAutenticada extends IdentidadeAutenticada {
  /** Só vale ao criar o `Usuario`. */
  readonly nome: string | null;
  /**
   * Verdadeiro somente logo depois de `IAuthProvider.criarSenhaPorCodigo`. Nunca o deduza de um dado do
   * provedor: ele também marca como confirmada a conta criada pelo link do convite (ADR-006).
   */
  readonly provouSerDonoDoEmail: boolean;
}

/** Repita à vontade: chame ao criar a conta, ao criar a senha pelo link do e-mail e a cada entrada. */
export async function sincronizarConta(
  { unitOfWork, agora }: { unitOfWork: IUnitOfWork; agora: Date },
  conta: ContaAutenticada,
): Promise<Usuario> {
  const sincronizar = () => unitOfWork.run((repositorios) => sincronizarNaTransacao(repositorios, conta, agora));
  try {
    return await sincronizar();
  } catch (erro) {
    // Duas requisições da mesma conta nova: a que perdeu a corrida para criá-la agora a encontra.
    if (erro instanceof ErroDeDominio && erro.codigo === "CONFLITO") return sincronizar();
    throw erro;
  }
}

async function sincronizarNaTransacao(
  repositorios: Repositorios,
  conta: ContaAutenticada,
  agora: Date,
): Promise<Usuario> {
  const { usuarios, projetos } = repositorios;
  const existente = await usuarios.bloquearPorIdentidade(conta.identidade);
  const atual = existente ?? novoUsuario(conta);
  const usuario = conta.provouSerDonoDoEmail ? confirmarEmail(atual, agora) : atual;
  if (!existente || usuario.emailConfirmadoEm !== existente.emailConfirmadoEm) await usuarios.salvar(usuario);
  if (usuario.emailConfirmadoEm === null) return usuario;

  const pendentes = await projetos.bloquearConvitesPendentesDoEmail(usuario.email);
  for (const convite of convitesAceitosSemLink(usuario, pendentes, agora)) {
    await vincularPorConvite(repositorios, convite, usuario, { usuarioId: usuario.id, agora });
  }
  return usuario;
}

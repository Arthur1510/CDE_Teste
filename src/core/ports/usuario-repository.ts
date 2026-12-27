import type { Email, Usuario } from "@/core/domain/usuario";

export interface IUsuarioRepository {
  porIdentidade(identidade: string): Promise<Usuario | null>;
  /** Use antes de alterar o usuário, para não desfazer uma mudança simultânea, e antes de travar projetos. */
  bloquearPorIdentidade(identidade: string): Promise<Usuario | null>;
  porEmail(email: Email): Promise<Usuario | null>;
  /** Insere ou atualiza pelo `id`; identidade e e-mail não mudam depois. Se já forem de outra conta, `CONFLITO`. */
  salvar(usuario: Usuario): Promise<void>;
}

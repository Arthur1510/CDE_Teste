import { naoAutenticado } from "@/core/domain/erros";
import { lerNome } from "@/core/domain/nome";
import type { Usuario } from "@/core/domain/usuario";
import type { Contexto } from "./contexto";

/** Parte do que está gravado, com a linha travada: duas mudanças ao mesmo tempo não se desfazem. */
const alterar = ({ unitOfWork, identidade }: Contexto, mudar: (atual: Usuario) => Usuario): Promise<Usuario> =>
  unitOfWork.run(async ({ usuarios }) => {
    const usuario = await usuarios.bloquearPorIdentidade(identidade);
    if (!usuario) throw naoAutenticado();
    const alterado = mudar(usuario);
    await usuarios.salvar(alterado);
    return alterado;
  });

export const alterarPerfil = (contexto: Contexto, dados: { nome: string }): Promise<Usuario> =>
  alterar(contexto, (usuario) => ({ ...usuario, nome: lerNome(dados.nome) }));

export const alterarResumoPorEmail = (contexto: Contexto, { resumoPorEmail }: { resumoPorEmail: boolean }): Promise<Usuario> =>
  alterar(contexto, (usuario) => ({ ...usuario, resumoPorEmail }));

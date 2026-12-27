import { naoAutenticado } from "@/core/domain/erros";
import { lerNome } from "@/core/domain/nome";
import type { Usuario } from "@/core/domain/usuario";
import type { Contexto } from "./contexto";

export const alterarPerfil = ({ unitOfWork, identidade }: Contexto, dados: { nome: string }): Promise<Usuario> =>
  unitOfWork.run(async ({ usuarios }) => {
    const usuario = await usuarios.bloquearPorIdentidade(identidade);
    if (!usuario) throw naoAutenticado();
    const alterado = { ...usuario, nome: lerNome(dados.nome) };
    await usuarios.salvar(alterado);
    return alterado;
  });

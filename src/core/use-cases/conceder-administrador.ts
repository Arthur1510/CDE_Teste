import { naoEncontrado } from "@/core/domain/erros";
import { administradorConcedido } from "@/core/domain/eventos";
import { lerEmail, type Usuario } from "@/core/domain/usuario";
import type { IUnitOfWork } from "@/core/ports/unit-of-work";
import { registrarEventos } from "./registrar-eventos";

/** Só para o script de quem opera o sistema (ADR-011): não confere permissão e não pode virar uma action. */
export const concederAdministrador = (
  { unitOfWork, agora }: { unitOfWork: IUnitOfWork; agora: Date },
  email: string,
): Promise<Usuario> =>
  unitOfWork.run(async (repositorios) => {
    const { usuarios } = repositorios;
    const encontrado = await usuarios.porEmail(lerEmail(email));
    const usuario = encontrado && (await usuarios.bloquearPorIdentidade(encontrado.identidade));
    if (!usuario) throw naoEncontrado();
    if (usuario.adminGeral) return usuario;

    const administrador = { ...usuario, adminGeral: true };
    await usuarios.salvar(administrador);
    await registrarEventos(repositorios, administradorConcedido(administrador, agora));
    return administrador;
  });

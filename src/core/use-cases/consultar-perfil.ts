import type { Usuario } from "@/core/domain/usuario";
import { exigirUsuario, type Contexto } from "./contexto";

export const consultarPerfil = (contexto: Contexto): Promise<Pick<Usuario, "nome" | "email" | "resumoPorEmail">> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { nome, email, resumoPorEmail } = await exigirUsuario(repositorios, contexto);
    return { nome, email, resumoPorEmail };
  });

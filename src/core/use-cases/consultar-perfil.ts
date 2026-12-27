import { exigirUsuario, type Contexto } from "./contexto";

export const consultarPerfil = (contexto: Contexto): Promise<{ nome: string; email: string }> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { nome, email } = await exigirUsuario(repositorios, contexto);
    return { nome, email };
  });

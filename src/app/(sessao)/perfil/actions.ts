"use server";

import { z } from "zod";
import { alterarPerfil as alterar } from "@/core/use-cases/alterar-perfil";
import { actionAutenticada } from "../../_servidor/criar-action";

const texto = z.string();

export const alterarPerfil = actionAutenticada(z.object({ nome: texto }), async (dados, sessao) => {
  await alterar(sessao, dados);
});

export const alterarSenha = actionAutenticada(z.object({ senhaAtual: texto, novaSenha: texto }), (dados, { auth }) =>
  auth.alterarSenha(dados),
);

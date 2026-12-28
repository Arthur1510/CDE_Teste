"use server";

import { z } from "zod";
import { lerEmail } from "@/core/domain/usuario";
import { criarProjeto as criar } from "@/core/use-cases/criar-projeto";
import { actionAutenticada } from "../../_servidor/criar-action";
import { criarLink } from "../../_servidor/link-do-convite";

const texto = z.string();

/** Devolve o link do convite, se o coordenador indicado ainda precisar dele para entrar. */
export const criarProjeto = actionAutenticada(
  z.object({ codigo: texto, nome: texto, emailDoCoordenador: texto }),
  async (dados, sessao) => {
    const { tokenDoConvite: token } = await criar(sessao, {
      ...dados,
      validadeDoConviteEmDias: sessao.validadeDoConviteEmDias,
    });
    return token && criarLink(sessao, { email: lerEmail(dados.emailDoCoordenador), token });
  },
);

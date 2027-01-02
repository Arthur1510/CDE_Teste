"use server";

import { z } from "zod";
import { criarProjeto as criar } from "@/core/use-cases/criar-projeto";
import { actionAutenticada } from "../../_servidor/criar-action";
import { entregarConvite } from "../../_servidor/link-do-convite";

const texto = z.string();

/** Devolve como o coordenador indicado entra: o link do convite, se ele ainda precisar de um, e se o e-mail saiu. */
export const criarProjeto = actionAutenticada(
  z.object({ codigo: texto, nome: texto, emailDoCoordenador: texto }),
  async (dados, sessao) => {
    const { validadeDoConviteEmDias } = sessao;
    const { entrada } = await criar(sessao, { ...dados, validadeDoConviteEmDias });
    return entregarConvite(sessao, entrada);
  },
);

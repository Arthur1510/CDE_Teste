"use server";

import { z } from "zod";
import * as membros from "@/core/use-cases/alterar-membro";
import * as projetos from "@/core/use-cases/alterar-projeto";
import * as convites from "@/core/use-cases/convidar-membro";
import * as equipes from "@/core/use-cases/gerenciar-equipes";
import { actionAutenticada } from "../../../../_servidor/criar-action";
import { criarLink } from "../../../../_servidor/link-do-convite";

const texto = z.string();
const projeto = z.object({ projetoId: texto });
const equipe = projeto.extend({ equipeId: texto });
const membro = projeto.extend({ membroId: texto });
const convite = projeto.extend({ conviteId: texto });
const daEquipe = { nome: texto, disciplinas: z.array(texto) };
const daFuncao = { papel: texto, equipeId: texto.optional() };

export const alterarProjeto = actionAutenticada(projeto.extend({ nome: texto }), async (dados, sessao) => {
  await projetos.alterarProjeto(sessao, dados);
});

export const criarEquipe = actionAutenticada(projeto.extend(daEquipe), async (dados, sessao) => {
  await equipes.criarEquipe(sessao, dados);
});

export const alterarEquipe = actionAutenticada(equipe.extend(daEquipe), async (dados, sessao) => {
  await equipes.alterarEquipe(sessao, dados);
});

export const excluirEquipe = actionAutenticada(equipe, (dados, sessao) => equipes.excluirEquipe(sessao, dados));

export const convidarMembro = actionAutenticada(
  projeto.extend({ email: texto, ...daFuncao }),
  async (dados, sessao) => {
    const { convite: criado, token } = await convites.convidarMembro(sessao, {
      ...dados,
      validadeEmDias: sessao.validadeDoConviteEmDias,
    });
    const { email } = criado;
    return { email: String(email), link: token === null ? null : await criarLink(sessao, { email, token }) };
  },
);

export const renovarConvite = actionAutenticada(convite, async (dados, sessao) => {
  const { convite: renovado, token } = await convites.renovarConvite(sessao, {
    ...dados,
    validadeEmDias: sessao.validadeDoConviteEmDias,
  });
  return criarLink(sessao, { email: renovado.email, token });
});

export const cancelarConvite = actionAutenticada(convite, (dados, sessao) => convites.cancelarConvite(sessao, dados));

export const alterarMembro = actionAutenticada(membro.extend(daFuncao), async (dados, sessao) => {
  await membros.alterarMembro(sessao, dados);
});

export const removerMembro = actionAutenticada(membro, (dados, sessao) => membros.removerMembro(sessao, dados));

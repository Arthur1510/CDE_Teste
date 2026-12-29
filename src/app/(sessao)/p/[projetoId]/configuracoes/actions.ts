"use server";

import { z } from "zod";
import { FASES } from "@/core/domain/fase";
import * as membros from "@/core/use-cases/alterar-membro";
import * as projetos from "@/core/use-cases/alterar-projeto";
import * as convites from "@/core/use-cases/convidar-membro";
import * as estrutura from "@/core/use-cases/definir-estrutura-pastas";
import * as padrao from "@/core/use-cases/definir-padrao";
import * as disciplinas from "@/core/use-cases/gerenciar-disciplinas";
import * as equipes from "@/core/use-cases/gerenciar-equipes";
import * as nomes from "@/core/use-cases/testar-nome";
import { actionAutenticada } from "../../../../_servidor/criar-action";
import { criarLink } from "../../../../_servidor/link-do-convite";

const texto = z.string();
const textos = z.array(texto).readonly();
const projeto = z.object({ projetoId: texto });
const equipe = projeto.extend({ equipeId: texto });
const membro = projeto.extend({ membroId: texto });
const convite = projeto.extend({ conviteId: texto });
const daEquipe = { nome: texto, disciplinas: z.array(texto) };
const daFuncao = { papel: texto, equipeId: texto.optional() };
const disciplina = projeto.extend({ disciplinaId: texto });
const daDisciplina = { codigo: texto, nome: texto, equipeId: texto.optional() };
const definicao = z.object({
  campos: z
    .array(
      z.object({
        tipo: texto,
        id: texto.optional(),
        nome: texto.optional(),
        codigo: texto.optional(),
        codigos: textos.optional(),
      }),
    )
    .readonly(),
  separador: texto,
  fases: z.partialRecord(z.enum(FASES), texto),
  tipos: z.array(z.object({ codigo: texto, nome: texto })).readonly(),
  folha: z.object({ prefixo: texto, digitos: z.number() }),
});

export const alterarProjeto = actionAutenticada(projeto.extend({ nome: texto }), async (dados, sessao) => {
  await projetos.alterarProjeto(sessao, dados);
});

export const criarEquipe = actionAutenticada(projeto.extend(daEquipe), async (dados, sessao) => {
  await equipes.criarEquipe(sessao, dados);
});

export const alterarEquipe = actionAutenticada(
  equipe.extend({ ...daEquipe, origem: z.object(daEquipe) }),
  async (dados, sessao) => {
    await equipes.alterarEquipe(sessao, dados);
  },
);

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

export const cadastrarDisciplinas = actionAutenticada(
  projeto.extend({ disciplinas: z.array(z.object(daDisciplina)) }),
  async (dados, sessao) => {
    await disciplinas.cadastrarDisciplinas(sessao, dados);
  },
);

export const alterarDisciplina = actionAutenticada(
  disciplina.extend({
    ...daDisciplina,
    origem: z.object({ codigo: texto, nome: texto, equipeId: texto.nullable() }),
  }),
  async (dados, sessao) => {
    await disciplinas.alterarDisciplina(sessao, dados);
  },
);

export const excluirDisciplina = actionAutenticada(disciplina, (dados, sessao) =>
  disciplinas.excluirDisciplina(sessao, dados),
);

export const definirPadrao = actionAutenticada(
  projeto.extend({ versaoBase: z.number(), definicao }),
  async (dados, sessao) => {
    const { versao, definicao: salva } = await padrao.definirPadrao(sessao, dados);
    return { versao, definicao: salva };
  },
);

export const testarNome = actionAutenticada(
  projeto.extend({ nome: texto, definicao: definicao.optional() }),
  (dados, sessao) => nomes.testarNome(sessao, dados),
);

export const definirEstruturaPastas = actionAutenticada(
  projeto.extend({
    versaoBase: z.number(),
    ordem: texto,
    fasesDaObra: textos,
    fasesPorDisciplina: z.array(z.object({ disciplinaId: texto, fases: textos })),
  }),
  async (dados, sessao) => (await estrutura.definirEstruturaPastas(sessao, dados)).versao,
);

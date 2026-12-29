import type { Disciplina } from "@/core/domain/disciplina";
import {
  atribuirDisciplinas,
  conferirExclusaoDaEquipe,
  conferirOrigemDaEquipe,
  novaEquipe,
  type Equipe,
  type OrigemDaEquipe,
} from "@/core/domain/equipe";
import { naoEncontrado } from "@/core/domain/erros";
import { equipeAlterada, equipeCriada, equipeExcluida } from "@/core/domain/eventos";
import { lerNome } from "@/core/domain/nome";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { gerirProjeto, type Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

/** Grava a equipe com as disciplinas escolhidas (`id`) e devolve todas as do projeto, como ficaram. */
async function salvarComDisciplinas(
  { projetos }: Repositorios,
  equipe: Equipe,
  escolhidas: readonly string[],
  disciplinasDoProjeto: readonly Disciplina[],
): Promise<{ mudou: boolean; disciplinasDoProjeto: Disciplina[] }> {
  const alteradas = atribuirDisciplinas({
    equipe,
    escolhidas,
    disciplinasDoProjeto,
    equipesDoProjeto: await projetos.equipes(equipe.projetoId),
  });
  await projetos.salvarEquipe(equipe);
  await projetos.salvarDisciplinas(alteradas);
  return {
    mudou: alteradas.length > 0,
    disciplinasDoProjeto: disciplinasDoProjeto.map((d) => alteradas.find(({ id }) => id === d.id) ?? d),
  };
}

export const criarEquipe = (
  contexto: Contexto,
  dados: { projetoId: string; nome: string; disciplinas: readonly string[] },
): Promise<Equipe> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projeto, usuario } = await gerirProjeto(repositorios, contexto, dados.projetoId);
    const equipe = novaEquipe({ projetoId: projeto.id, nome: dados.nome });
    const { disciplinasDoProjeto } = await salvarComDisciplinas(
      repositorios,
      equipe,
      dados.disciplinas,
      await repositorios.projetos.disciplinas(projeto.id),
    );
    await registrarEventos(
      repositorios,
      equipeCriada({ equipe, disciplinasDoProjeto }, { usuarioId: usuario.id, agora: contexto.agora }),
    );
    return equipe;
  });

/** Nome e disciplinas juntos: `disciplinas` é a lista completa, e as que saírem dela ficam livres. */
export const alterarEquipe = (
  contexto: Contexto,
  dados: {
    projetoId: string;
    equipeId: string;
    nome: string;
    disciplinas: readonly string[];
    origem: OrigemDaEquipe;
  },
): Promise<Equipe> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projeto, usuario } = await gerirProjeto(repositorios, contexto, dados.projetoId);
    const antes = await exigirEquipe(repositorios, projeto.id, dados.equipeId);
    const disciplinasDeAntes = await repositorios.projetos.disciplinas(projeto.id);
    conferirOrigemDaEquipe(antes, disciplinasDeAntes, dados.origem);
    const equipe = { ...antes, nome: lerNome(dados.nome) };
    const { mudou, disciplinasDoProjeto } = await salvarComDisciplinas(
      repositorios,
      equipe,
      dados.disciplinas,
      disciplinasDeAntes,
    );
    if (mudou || equipe.nome !== antes.nome) {
      await registrarEventos(
        repositorios,
        equipeAlterada(
          { equipe: antes, disciplinasDoProjeto: disciplinasDeAntes },
          { equipe, disciplinasDoProjeto },
          { usuarioId: usuario.id, agora: contexto.agora },
        ),
      );
    }
    return equipe;
  });

export const excluirEquipe = (
  contexto: Contexto,
  dados: { projetoId: string; equipeId: string },
): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos } = repositorios;
    const { projeto, usuario } = await gerirProjeto(repositorios, contexto, dados.projetoId);
    const equipe = await exigirEquipe(repositorios, projeto.id, dados.equipeId);
    conferirExclusaoDaEquipe({
      membrosAtivos: (await projetos.membrosAtivos(projeto.id)).filter(({ membro }) => membro.equipeId === equipe.id)
        .length,
      convitesPendentes: (await projetos.convitesPendentes(projeto.id)).filter((c) => c.equipeId === equipe.id).length,
    });

    const disciplinasDoProjeto = await projetos.disciplinas(projeto.id);
    await projetos.excluirEquipe(equipe, contexto.agora);
    await registrarEventos(
      repositorios,
      equipeExcluida({ equipe, disciplinasDoProjeto }, { usuarioId: usuario.id, agora: contexto.agora }),
    );
  });

/** Equipe encerrada ou de outro projeto é inexistente. */
export async function exigirEquipe({ projetos }: Repositorios, projetoId: string, equipeId: string): Promise<Equipe> {
  const equipe = (await projetos.equipes(projetoId)).find(({ id }) => id === equipeId);
  if (!equipe) throw naoEncontrado();
  return equipe;
}

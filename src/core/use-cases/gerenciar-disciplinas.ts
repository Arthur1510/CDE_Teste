import {
  conferirOrigemDaDisciplina,
  editarDisciplina,
  mesmosDadosDaDisciplina,
  novasDisciplinas,
  type Disciplina,
  type DisciplinaInformada,
  type OrigemDaDisciplina,
} from "@/core/domain/disciplina";
import { conferirSaidaDaEquipe, type DivisaoDoProjeto } from "@/core/domain/equipe";
import { naoEncontrado } from "@/core/domain/erros";
import { acrescentarDisciplinas, retirarDisciplina } from "@/core/domain/estrutura-pastas";
import { disciplinaAlterada, disciplinaCriada, disciplinaExcluida } from "@/core/domain/eventos";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { configurarProjeto, type Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

const lerDivisao = async ({ projetos }: Repositorios, projetoId: string): Promise<DivisaoDoProjeto> => ({
  disciplinasDoProjeto: await projetos.disciplinas(projetoId),
  equipesDoProjeto: await projetos.equipes(projetoId),
});

function exigirDisciplina({ disciplinasDoProjeto }: DivisaoDoProjeto, disciplinaId: string): Disciplina {
  const disciplina = disciplinasDoProjeto.find(({ id }) => id === disciplinaId);
  if (!disciplina) throw naoEncontrado();
  return disciplina;
}

/** Todas entram, ou nenhuma. */
export const cadastrarDisciplinas = (
  contexto: Contexto,
  dados: { projetoId: string; disciplinas: readonly DisciplinaInformada[] },
): Promise<Disciplina[]> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos } = repositorios;
    const { projeto, usuario } = await configurarProjeto(repositorios, contexto, dados.projetoId);
    const novas = novasDisciplinas(projeto.id, dados.disciplinas, await lerDivisao(repositorios, projeto.id));

    const estrutura = await projetos.estrutura(projeto.id);
    await projetos.salvarDisciplinas(novas);
    await projetos.salvarEstrutura(acrescentarDisciplinas(estrutura, novas));
    const por = { usuarioId: usuario.id, agora: contexto.agora };
    await registrarEventos(repositorios, ...novas.map((disciplina) => disciplinaCriada(disciplina, por)));
    return novas;
  });

export const alterarDisciplina = (
  contexto: Contexto,
  dados: { projetoId: string; disciplinaId: string; origem: OrigemDaDisciplina } & DisciplinaInformada,
): Promise<Disciplina> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projeto, usuario } = await configurarProjeto(repositorios, contexto, dados.projetoId);
    const divisao = await lerDivisao(repositorios, projeto.id);
    const antes = exigirDisciplina(divisao, dados.disciplinaId);
    conferirOrigemDaDisciplina(antes, dados.origem);
    const depois = editarDisciplina(antes, dados, divisao);
    if (mesmosDadosDaDisciplina(antes, depois)) return antes;

    await repositorios.projetos.salvarDisciplinas([depois]);
    await registrarEventos(
      repositorios,
      disciplinaAlterada(antes, depois, { usuarioId: usuario.id, agora: contexto.agora }),
    );
    return depois;
  });

export const excluirDisciplina = (
  contexto: Contexto,
  dados: { projetoId: string; disciplinaId: string },
): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos } = repositorios;
    const { projeto, usuario } = await configurarProjeto(repositorios, contexto, dados.projetoId);
    const divisao = await lerDivisao(repositorios, projeto.id);
    const disciplina = exigirDisciplina(divisao, dados.disciplinaId);
    conferirSaidaDaEquipe(disciplina, divisao);

    const estrutura = await projetos.estrutura(projeto.id);
    await projetos.excluirDisciplina(disciplina);
    await projetos.salvarEstrutura(retirarDisciplina(estrutura, disciplina));
    await registrarEventos(
      repositorios,
      disciplinaExcluida(disciplina, { usuarioId: usuario.id, agora: contexto.agora }),
    );
  });

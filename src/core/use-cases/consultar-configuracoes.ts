import type { Disciplina } from "@/core/domain/disciplina";
import type { Equipe } from "@/core/domain/equipe";
import type { EstruturaPastas } from "@/core/domain/estrutura-pastas";
import { exigirAba } from "@/core/domain/menu";
import type { PadraoNomenclatura } from "@/core/domain/padrao-nomenclatura";
import {
  allowedActionsDaDisciplina,
  allowedActionsDosPadroes,
  type AcaoDaDisciplina,
  type AcaoDosPadroes,
  type AllowedActions,
} from "@/core/domain/policies";
import { acessarProjeto, type Contexto } from "./contexto";

export interface ConfiguracoesDoProjeto {
  readonly disciplinas: readonly {
    readonly disciplina: Disciplina;
    readonly equipe: Equipe | null;
    readonly allowedActions: AllowedActions<AcaoDaDisciplina>;
  }[];
  readonly equipes: readonly Equipe[];
  readonly padrao: PadraoNomenclatura;
  readonly estrutura: EstruturaPastas;
  readonly allowedActions: AllowedActions<AcaoDosPadroes>;
}

/** O conteúdo das abas Disciplinas, Nomenclatura e Pastas. */
export const consultarConfiguracoes = (contexto: Contexto, projetoId: string): Promise<ConfiguracoesDoProjeto> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos } = repositorios;
    const { projeto, acesso } = await acessarProjeto(repositorios, contexto, projetoId);
    exigirAba(acesso, "DISCIPLINAS");

    const disciplinas = await projetos.disciplinas(projeto.id);
    const equipes = await projetos.equipes(projeto.id);
    const divisao = { disciplinasDoProjeto: disciplinas, equipesDoProjeto: equipes };
    return {
      disciplinas: disciplinas.map((disciplina) => ({
        disciplina,
        equipe: equipes.find(({ id }) => id === disciplina.equipeId) ?? null,
        allowedActions: allowedActionsDaDisciplina(acesso, disciplina, divisao),
      })),
      equipes,
      padrao: await projetos.padrao(projeto.id),
      estrutura: await projetos.estrutura(projeto.id),
      allowedActions: allowedActionsDosPadroes(acesso),
    };
  });

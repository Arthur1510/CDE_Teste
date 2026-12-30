import { motivoParaManterCodigo, type Disciplina } from "@/core/domain/disciplina";
import type { Equipe } from "@/core/domain/equipe";
import { travaDasFases, type EstruturaPastas, type TravaDasFases } from "@/core/domain/estrutura-pastas";
import { exigirAba } from "@/core/domain/menu";
import { travasDoPadrao, type PadraoNomenclatura, type TravasDoPadrao } from "@/core/domain/padrao-nomenclatura";
import {
  allowedActionsDaDisciplina,
  allowedActionsDosPadroes,
  type AcaoDaDisciplina,
  type AcaoDosPadroes,
  type AllowedActions,
} from "@/core/domain/policies";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { acessarProjeto, type Contexto } from "./contexto";

export interface ConfiguracoesDoProjeto {
  readonly disciplinas: readonly {
    readonly disciplina: Disciplina;
    readonly equipe: Equipe | null;
    /** Preenchido: o código não muda, por este motivo. */
    readonly travaDoCodigo: string | null;
    readonly allowedActions: AllowedActions<AcaoDaDisciplina>;
  }[];
  readonly equipes: readonly Equipe[];
  readonly padrao: PadraoNomenclatura;
  readonly estrutura: EstruturaPastas;
  readonly travaDasFases: TravaDasFases | null;
  readonly allowedActions: AllowedActions<AcaoDosPadroes>;
}

/**
 * O conteúdo das abas Disciplinas, Nomenclatura e Pastas. As travas revelam que há documentos: nada daqui pode ir para
 * quem não coordena.
 */
export const consultarConfiguracoes = (contexto: Contexto, projetoId: string): Promise<ConfiguracoesDoProjeto> =>
  contexto.unitOfWork.run((repositorios) => lerConfiguracoes(repositorios, contexto, projetoId));

/** Com as travas do padrão, que só a aba Nomenclatura mostra: elas dependem da chave de cada documento do projeto. */
export const consultarNomenclatura = (
  contexto: Contexto,
  projetoId: string,
): Promise<ConfiguracoesDoProjeto & { readonly travasDoPadrao: TravasDoPadrao }> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const configuracoes = await lerConfiguracoes(repositorios, contexto, projetoId);
    const { padrao } = configuracoes;
    const { projetos, documentos } = repositorios;
    return {
      ...configuracoes,
      travasDoPadrao: travasDoPadrao(
        padrao,
        await projetos.padroesAnteriores(padrao),
        await documentos.semEscopo.chavesEmUso(padrao.projetoId),
      ),
    };
  });

async function lerConfiguracoes(
  repositorios: Repositorios,
  contexto: Contexto,
  projetoId: string,
): Promise<ConfiguracoesDoProjeto> {
  const { projetos, documentos } = repositorios;
  const { projeto, acesso } = await acessarProjeto(repositorios, contexto, projetoId);
  exigirAba(acesso, "DISCIPLINAS");

  const disciplinas = await projetos.disciplinas(projeto.id);
  const equipes = await projetos.equipes(projeto.id);
  const divisao = { disciplinasDoProjeto: disciplinas, equipesDoProjeto: equipes };
  const padrao = await projetos.padrao(projeto.id);
  const comDocumentos = await documentos.semEscopo.fasesComDocumentos(projeto.id);
  return {
    disciplinas: disciplinas.map((disciplina) => {
      const temDocumentos = comDocumentos.some(({ disciplinaId }) => disciplinaId === disciplina.id);
      return {
        disciplina,
        equipe: equipes.find(({ id }) => id === disciplina.equipeId) ?? null,
        travaDoCodigo: motivoParaManterCodigo(disciplina, temDocumentos),
        allowedActions: allowedActionsDaDisciplina(acesso, disciplina, divisao, temDocumentos),
      };
    }),
    equipes,
    padrao,
    estrutura: await projetos.estrutura(projeto.id),
    travaDasFases: travaDasFases(comDocumentos),
    allowedActions: allowedActionsDosPadroes(acesso),
  };
}

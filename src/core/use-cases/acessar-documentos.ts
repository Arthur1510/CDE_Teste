import type { Disciplina } from "@/core/domain/disciplina";
import type { EstruturaPastas } from "@/core/domain/estrutura-pastas";
import { exigirVerDocumentos, podeOrganizarPasta, vinculoAtivo } from "@/core/domain/policies";
import { escopoDeVisibilidade, type EscopoDeVisibilidade } from "@/core/domain/visibilidade";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { acessarProjeto, type Contexto, type ProjetoAcessado } from "./contexto";

export interface DocumentosAcessados extends ProjetoAcessado {
  readonly escopo: EscopoDeVisibilidade;
  /** Todas as do projeto: para quem não as organiza, só as que têm algo visível podem ir para a tela. */
  readonly disciplinas: readonly Disciplina[];
  readonly estrutura: EstruturaPastas;
}

/**
 * O único lugar que monta o escopo: toda consulta de documentos começa aqui, na transação em que vai ler. Quem não é
 * membro ativo recebe `NAO_ENCONTRADO`, também o administrador geral.
 */
export async function acessarDocumentos(
  repositorios: Repositorios,
  contexto: Contexto,
  projetoId: string,
): Promise<DocumentosAcessados> {
  const { projetos, documentos } = repositorios;
  const acessado = await acessarProjeto(repositorios, contexto, projetoId);
  exigirVerDocumentos(acessado.acesso);

  const { id } = acessado.projeto;
  const disciplinas = await projetos.disciplinas(id);
  const estrutura = await projetos.estrutura(id);
  const escopo = escopoDeVisibilidade(
    vinculoAtivo(acessado.acesso)!,
    {
      disciplinasDoProjeto: disciplinas,
      fasesDaObra: estrutura.fasesDaObra,
      liberacoes: await projetos.liberacoes(id),
      pastas: await documentos.semEscopo.pastas(id),
    },
    contexto.agora,
  );
  return { ...acessado, escopo, disciplinas, estrutura };
}

/** Por `id`: só nelas a pessoa vê as subpastas e os níveis vazios. */
export const disciplinasQueOrganiza = ({ acesso, disciplinas }: DocumentosAcessados): string[] =>
  disciplinas.filter((disciplina) => podeOrganizarPasta(acesso, disciplina)).map(({ id }) => id);

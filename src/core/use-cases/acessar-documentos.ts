import { escopoDeAvisos, type EscopoDeAvisos } from "@/core/domain/aviso";
import type { Disciplina } from "@/core/domain/disciplina";
import { naoEncontrado } from "@/core/domain/erros";
import type { EstruturaPastas } from "@/core/domain/estrutura-pastas";
import type { Pasta } from "@/core/domain/pasta";
import { exigirVerDocumentos, podeOrganizarPasta, vinculoAtivo } from "@/core/domain/policies";
import {
  escopoDeVisibilidade,
  type DadosDaVisibilidade,
  type EscopoDeVisibilidade,
} from "@/core/domain/visibilidade";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { acessarProjeto, travarProjetoDosDocumentos, type Contexto, type ProjetoAcessado } from "./contexto";

export interface DocumentosAcessados extends ProjetoAcessado {
  readonly escopo: EscopoDeVisibilidade;
  /** Todas as do projeto: para quem não as organiza, só as que têm algo visível podem ir para a tela. */
  readonly disciplinas: readonly Disciplina[];
  readonly estrutura: EstruturaPastas;
}

export interface DocumentosAMudar extends DocumentosAcessados {
  /** De onde saiu o escopo. Inclui liberações e subpastas que a pessoa não vê: só para decidir. */
  readonly dadosDaVisibilidade: DadosDaVisibilidade;
}

type Acessar<T> = (repositorios: Repositorios, contexto: Contexto, projetoId: string) => Promise<T>;

/** O único lugar que monta o escopo da pessoa. Devolve à parte o que ela não pode ver inteiro. */
const comEscopo =
  (
    acessar: Acessar<ProjetoAcessado>,
  ): Acessar<{ readonly acessado: DocumentosAcessados; readonly dadosDaVisibilidade: DadosDaVisibilidade }> =>
  async (repositorios, contexto, projetoId) => {
    const { projetos, documentos } = repositorios;
    const acessado = await acessar(repositorios, contexto, projetoId);
    exigirVerDocumentos(acessado.acesso);

    const { id } = acessado.projeto;
    const disciplinas = await projetos.disciplinas(id);
    const estrutura = await projetos.estrutura(id);
    const dadosDaVisibilidade: DadosDaVisibilidade = {
      disciplinasDoProjeto: disciplinas,
      fasesDaObra: estrutura.fasesDaObra,
      liberacoes: await projetos.liberacoes(id),
      pastas: await documentos.semEscopo.pastas(id),
    };
    const escopo = escopoDeVisibilidade(vinculoAtivo(acessado.acesso)!, dadosDaVisibilidade, contexto.agora);
    return { acessado: { ...acessado, escopo, disciplinas, estrutura }, dadosDaVisibilidade };
  };

const lerComEscopo = comEscopo(acessarProjeto);
const travarComEscopo = comEscopo(travarProjetoDosDocumentos);

/**
 * Toda consulta de documentos começa aqui, na transação em que vai ler. Quem não é membro ativo recebe
 * `NAO_ENCONTRADO`, também o administrador geral.
 */
export const acessarDocumentos: Acessar<DocumentosAcessados> = async (...pedido) =>
  (await lerComEscopo(...pedido)).acessado;

export interface AvisosAcessados extends DocumentosAcessados {
  readonly escopoDosAvisos: EscopoDeAvisos;
}

/** Como `acessarDocumentos`, para os avisos da pessoa. Das liberações, saem só os `id` das que valem para ela. */
export const acessarAvisos: Acessar<AvisosAcessados> = async (repositorios, contexto, projetoId) => {
  const { acessado, dadosDaVisibilidade } = await lerComEscopo(repositorios, contexto, projetoId);
  return { ...acessado, escopoDosAvisos: escopoDeAvisos(acessado.acesso, dadosDaVisibilidade, contexto.agora) };
};

/**
 * Como `acessarDocumentos`, para mudar subpastas, lugares e acessos: trava o projeto antes de ler. Até o fim da
 * transação, nenhum envio é confirmado e nada mais muda nele.
 */
export const mudarDocumentos: Acessar<DocumentosAMudar> = async (...pedido) => {
  const { acessado, dadosDaVisibilidade } = await travarComEscopo(...pedido);
  return { ...acessado, dadosDaVisibilidade };
};

/**
 * O mesmo sem travar, para dizer a quem decide o que a decisão mudaria. O que serviu para montar o escopo só pode ir
 * para a tela pela diferença que `informarMudancaDeAcesso` calcula.
 */
export const acessarParaPrever: Acessar<DocumentosAMudar> = async (...pedido) => {
  const { acessado, dadosDaVisibilidade } = await lerComEscopo(...pedido);
  return { ...acessado, dadosDaVisibilidade };
};

/** Por `id`: só nelas a pessoa vê as subpastas e os níveis vazios. */
export const disciplinasQueOrganiza = ({ acesso, disciplinas }: DocumentosAcessados): string[] =>
  disciplinas.filter((disciplina) => podeOrganizarPasta(acesso, disciplina)).map(({ id }) => id);

/** As da árvore dela: com algo visível, ou qualquer uma das disciplinas que organiza. */
export const pastasDaPessoa = async (
  { documentos }: Repositorios,
  acessado: DocumentosAcessados,
): Promise<readonly Pasta[]> => (await documentos.arvore(acessado.escopo, disciplinasQueOrganiza(acessado))).pastas;

/** `visiveis`: as de `pastasDaPessoa`. A oculta, a excluída e a de outro projeto são iguais à que nunca existiu. */
export function exigirPasta(visiveis: readonly Pasta[], pastaId: string): Pasta {
  const pasta = visiveis.find(({ id }) => id === pastaId);
  if (!pasta) throw naoEncontrado();
  return pasta;
}

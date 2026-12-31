import type { Disciplina } from "@/core/domain/disciplina";
import { naoEncontrado } from "@/core/domain/erros";
import type { EstruturaPastas } from "@/core/domain/estrutura-pastas";
import { descreverFase, FASES, type DescricaoDaFase } from "@/core/domain/fase";
import { descreverFormato, type DescricaoDoFormato } from "@/core/domain/formato";
import {
  chaveDoCampo,
  nomeDoCampo,
  type CampoDoPadrao,
  type ChaveDoCampo,
  type DefinicaoDoPadrao,
} from "@/core/domain/padrao-nomenclatura";
import type { Pasta } from "@/core/domain/pasta";
import {
  allowedActionsDosDocumentos,
  exigirVerDocumentos,
  vinculoAtivo,
  type AcaoDosDocumentos,
  type AllowedActions,
} from "@/core/domain/policies";
import type { Projeto } from "@/core/domain/projeto";
import { acessarDocumentos, pastasDaPessoa } from "./acessar-documentos";
import { lerConfiguracaoDoEnvio, type ContextoDaConferenciaDeArquivos } from "./conferir-lote";
import { acessarProjeto, type Contexto } from "./contexto";

export interface OpcaoDoCampo {
  readonly valor: string;
  readonly nome: string | null;
  /** Só nas fases: os códigos das disciplinas que a preveem. */
  readonly disciplinas?: readonly string[];
}

export interface CampoDoEnvio {
  readonly chave: ChaveDoCampo;
  readonly nome: string;
  /** Nulas se o campo é de texto. */
  readonly opcoes: readonly OpcaoDoCampo[] | null;
}

export interface PreparoDoEnvio {
  readonly equipe: string;
  /** Na ordem do padrão atual. */
  readonly campos: readonly CampoDoEnvio[];
  readonly formatos: readonly DescricaoDoFormato[];
  /** Em bytes. */
  readonly tamanhoMaximo: number;
  /** Ausente se nenhuma foi pedida, ou se a pedida não existe ou é de uma disciplina que a pessoa não envia. */
  readonly subpasta?: SubpastaDoEnvio;
}

/** Os documentos novos entram nela, se forem da mesma disciplina e fase. */
export interface SubpastaDoEnvio {
  readonly id: string;
  readonly disciplina: Pick<Disciplina, "id" | "nome">;
  readonly fase: DescricaoDaFase;
  /** Da mais geral a ela. */
  readonly caminho: readonly string[];
}

export const acoesDosDocumentos = (
  contexto: Contexto,
  { projetoId }: { projetoId: string },
): Promise<AllowedActions<AcaoDosDocumentos>> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projeto, acesso } = await acessarProjeto(repositorios, contexto, projetoId);
    exigirVerDocumentos(acesso);
    return allowedActionsDosDocumentos(acesso, await repositorios.projetos.disciplinas(projeto.id));
  });

interface ContextoDasOpcoes {
  readonly projeto: Projeto;
  readonly definicao: DefinicaoDoPadrao;
  /** Só as que a pessoa envia. */
  readonly disciplinas: readonly Disciplina[];
  readonly fasesPorDisciplina: EstruturaPastas["fasesPorDisciplina"];
}

function opcoesDoCampo(
  campo: CampoDoPadrao,
  { projeto, definicao, disciplinas, fasesPorDisciplina }: ContextoDasOpcoes,
): OpcaoDoCampo[] | null {
  switch (campo.tipo) {
    case "OBRA":
      return [{ valor: projeto.codigo, nome: projeto.nome }];
    case "EMPRESA":
    case "CENTRO_DE_CUSTO":
      return [{ valor: campo.codigo, nome: null }];
    case "DISCIPLINA":
      return disciplinas.map(({ codigo, nome }) => ({ valor: codigo, nome }));
    case "FASE":
      return FASES.map((fase) => ({
        valor: definicao.fases[fase],
        nome: descreverFase(fase).nome,
        disciplinas: disciplinas.filter(({ id }) => fasesPorDisciplina[id]?.includes(fase)).map(({ codigo }) => codigo),
      })).filter((opcao) => opcao.disciplinas.length > 0);
    case "TIPO":
      return definicao.tipos.map(({ codigo, nome }) => ({ valor: codigo, nome }));
    case "EXTRA":
      return campo.codigos.map((codigo) => ({ valor: codigo, nome: null }));
    case "FOLHA":
    case "REVISAO":
    case "DESCRICAO":
      return null;
  }
}

function mostrarSubpasta(
  pastaId: string | undefined,
  pastas: readonly Pasta[],
  /** Só as que a pessoa envia, e que por isso ela vê inteiras. */
  disciplinas: readonly Disciplina[],
): SubpastaDoEnvio | null {
  const aberta = pastas.find(({ id }) => id === pastaId);
  const disciplina = disciplinas.find(({ id }) => id === aberta?.disciplinaId);
  if (!aberta || !disciplina) return null;
  const caminhoAte = (id: string | null): string[] => {
    const pasta = pastas.find((outra) => outra.id === id);
    return pasta ? [...caminhoAte(pasta.maeId), pasta.nome] : [];
  };
  return {
    id: aberta.id,
    disciplina: { id: disciplina.id, nome: disciplina.nome },
    fase: descreverFase(aberta.fase),
    caminho: caminhoAte(aberta.id),
  };
}

/** O que a tela Enviar precisa antes de receber os arquivos. Para quem não envia nada, ela não existe. */
export const prepararEnvio = (
  contexto: ContextoDaConferenciaDeArquivos,
  { projetoId, pastaId }: { projetoId: string; /** A aberta em Documentos, sem conferir. */ pastaId?: string },
): Promise<PreparoDoEnvio> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const acessado = await acessarProjeto(repositorios, contexto, projetoId);
    const { projeto, acesso } = acessado;
    const { conferencia } = await lerConfiguracaoDoEnvio(repositorios, acessado, contexto.limitesDeArquivos);
    const { definicao, disciplinas, disciplinasQueEnvia, fasesPorDisciplina, formatosAceitos, tamanhoMaximo } = conferencia;
    if (!allowedActionsDosDocumentos(acesso, disciplinas).enviar.permitida) throw naoEncontrado();

    const equipes = await repositorios.projetos.equipes(projeto.id);
    const opcoes = {
      projeto,
      definicao,
      disciplinas: disciplinas.filter(({ id }) => disciplinasQueEnvia.has(id)),
      fasesPorDisciplina,
    };
    const pastas = pastaId
      ? await pastasDaPessoa(repositorios, await acessarDocumentos(repositorios, contexto, projetoId))
      : [];
    const subpasta = mostrarSubpasta(pastaId, pastas, opcoes.disciplinas);
    return {
      equipe: equipes.find(({ id }) => id === vinculoAtivo(acesso)?.equipeId)!.nome,
      campos: definicao.campos.map((campo) => ({
        chave: chaveDoCampo(campo),
        nome: nomeDoCampo(campo),
        opcoes: opcoesDoCampo(campo, opcoes),
      })),
      formatos: formatosAceitos.map(descreverFormato),
      tamanhoMaximo,
      ...(subpasta && { subpasta }),
    };
  });

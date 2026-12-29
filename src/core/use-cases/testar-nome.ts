import type { Disciplina } from "@/core/domain/disciplina";
import type { EstruturaPastas } from "@/core/domain/estrutura-pastas";
import { descreverFase } from "@/core/domain/fase";
import {
  faseDoCodigo,
  lerDefinicao,
  lerNomeDeArquivo,
  type DefinicaoDoPadrao,
  type DefinicaoInformada,
  type LeituraDoNome,
} from "@/core/domain/padrao-nomenclatura";
import { exigirConfigurarPadroes } from "@/core/domain/policies";
import { acessarProjeto, type Contexto } from "./contexto";

export interface NomeTestado extends LeituraDoNome {
  /** Não invalidam o nome, mas impediriam o envio. */
  readonly avisos: readonly string[];
}

function avisosDoNome(
  { campos }: LeituraDoNome,
  definicao: DefinicaoDoPadrao,
  { fasesPorDisciplina }: EstruturaPastas,
  disciplinas: readonly Disciplina[],
): string[] {
  const lido = (tipo: string) => campos.find((campo) => campo.tipo === tipo && !campo.problema)?.valor;
  const disciplina = disciplinas.find(({ codigo }) => codigo === lido("DISCIPLINA"));
  if (!disciplina) return [];

  const avisos: string[] = [];
  const fase = faseDoCodigo(definicao, lido("FASE") ?? "");
  if (fase && !fasesPorDisciplina[disciplina.id]?.includes(fase)) {
    avisos.push(`A fase ${descreverFase(fase).nome} não está prevista para ${disciplina.nome}. Marque-a em Pastas.`);
  }
  if (disciplina.equipeId === null) {
    avisos.push(`${disciplina.nome} está sem equipe: ninguém pode enviar. Escolha uma em Disciplinas.`);
  }
  return avisos;
}

/** Só lê, por isso não trava o projeto. `definicao`, quando vem, é a que está na tela, ainda não salva. */
export const testarNome = (
  contexto: Contexto,
  dados: { projetoId: string; nome: string; definicao?: DefinicaoInformada },
): Promise<NomeTestado> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos } = repositorios;
    const { projeto, acesso } = await acessarProjeto(repositorios, contexto, dados.projetoId);
    exigirConfigurarPadroes(acesso);

    const { definicao: salva } = await projetos.padrao(projeto.id);
    // Sem as versões anteriores: elas só decidem o `id` de um campo recriado, que o teste não mostra nem grava.
    const definicao = dados.definicao ? lerDefinicao(dados.definicao, [salva]) : salva;
    const disciplinas = await projetos.disciplinas(projeto.id);
    const leitura = lerNomeDeArquivo(dados.nome, { definicao, codigoDaObra: projeto.codigo, disciplinas });
    return {
      ...leitura,
      avisos: avisosDoNome(leitura, definicao, await projetos.estrutura(projeto.id), disciplinas),
    };
  });

import {
  conferirLote as conferirLinhas,
  pranchasDoLote,
  type ContextoDaConferencia,
  type LimitesDeArquivos,
  type LinhaConferida,
  type LinhaInformada,
} from "@/core/domain/envio";
import { negado } from "@/core/domain/erros";
import { disciplinasQueEnvia, exigirVerDocumentos } from "@/core/domain/policies";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { acessarProjeto, type Contexto, type ProjetoAcessado } from "./contexto";

export interface ContextoDaConferenciaDeArquivos extends Contexto {
  readonly limitesDeArquivos: LimitesDeArquivos;
}

export interface ConfiguracaoDoEnvio {
  readonly versaoDoPadrao: number;
  readonly conferencia: Omit<ContextoDaConferencia, "documentos">;
}

export async function lerConfiguracaoDoEnvio(
  { projetos }: Repositorios,
  { projeto, acesso }: ProjetoAcessado,
  { tamanhoMaximo }: LimitesDeArquivos,
): Promise<ConfiguracaoDoEnvio> {
  const disciplinas = await projetos.disciplinas(projeto.id);
  const { versao, definicao } = await projetos.padrao(projeto.id);
  const { fasesPorDisciplina } = await projetos.estrutura(projeto.id);
  return {
    versaoDoPadrao: versao,
    conferencia: {
      definicao,
      codigoDaObra: projeto.codigo,
      disciplinas,
      fasesPorDisciplina,
      disciplinasQueEnvia: disciplinasQueEnvia(acesso, disciplinas),
      formatosAceitos: projeto.formatosAceitos,
      tamanhoMaximo,
    },
  };
}

/** A mesma condição que mostra o botão Enviar, em `allowedActionsDosDocumentos`. */
export function exigirEnviarAlgo({ acesso }: ProjetoAcessado, { conferencia }: ConfiguracaoDoEnvio): void {
  exigirVerDocumentos(acesso);
  if (conferencia.disciplinasQueEnvia.size === 0) {
    throw negado("Só os projetistas enviam arquivos, e só os das disciplinas da sua equipe.");
  }
}

/** Só lê, por isso não trava o projeto. Na ordem recebida. `iniciarEnvio` confere tudo de novo. */
export const conferirLote = (
  contexto: ContextoDaConferenciaDeArquivos,
  dados: { projetoId: string; arquivos: readonly LinhaInformada[] },
): Promise<LinhaConferida[]> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const acessado = await acessarProjeto(repositorios, contexto, dados.projetoId);
    const configuracao = await lerConfiguracaoDoEnvio(repositorios, acessado, contexto.limitesDeArquivos);
    exigirEnviarAlgo(acessado, configuracao);

    const { conferencia } = configuracao;
    const pranchas = pranchasDoLote(dados.arquivos, conferencia);
    const documentos = await repositorios.documentos.semEscopo.pranchas(acessado.projeto.id, pranchas);
    return conferirLinhas(dados.arquivos, { ...conferencia, documentos });
  });

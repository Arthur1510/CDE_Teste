import { usoDoEspaco, type UsoDoEspaco } from "@/core/domain/envio";
import type { Formato } from "@/core/domain/formato";
import { exigirAba } from "@/core/domain/menu";
import {
  allowedActionsDosFormatos,
  podeConfigurarPadroes,
  type AcaoDosFormatos,
  type AllowedActions,
} from "@/core/domain/policies";
import type { ContextoDaConferenciaDeArquivos } from "./conferir-lote";
import { acessarProjeto } from "./contexto";

export interface Armazenamento {
  readonly formatosAceitos: readonly Formato[];
  /** De cada arquivo, em bytes. */
  readonly tamanhoMaximo: number;
  /** Só o total: de que projeto é cada parte não se diz. */
  readonly espaco: UsoDoEspaco;
  readonly allowedActions: AllowedActions<AcaoDosFormatos>;
}

/**
 * Os arquivos na aba Projeto. Nulo para o administrador geral que não coordena: ele abre a aba, mas não vê documentos, e
 * o espaço usado diria se há algum.
 */
export const consultarArmazenamento = (
  contexto: ContextoDaConferenciaDeArquivos,
  { projetoId }: { projetoId: string },
): Promise<Armazenamento | null> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projeto, acesso } = await acessarProjeto(repositorios, contexto, projetoId);
    exigirAba(acesso, "PROJETO");
    if (!podeConfigurarPadroes(acesso)) return null;

    const { agora, limitesDeArquivos } = contexto;
    return {
      formatosAceitos: projeto.formatosAceitos,
      tamanhoMaximo: limitesDeArquivos.tamanhoMaximo,
      espaco: usoDoEspaco(await repositorios.documentos.semEscopo.espacoEmUso(agora), limitesDeArquivos),
      allowedActions: allowedActionsDosFormatos(acesso),
    };
  });

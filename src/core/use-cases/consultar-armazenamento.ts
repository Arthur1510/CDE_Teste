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
  /** Só o total: de que projeto é cada parte não se diz. */
  readonly espaco: UsoDoEspaco;
  /** Nulo para o administrador geral que não coordena: ele só acompanha o espaço, que é de todos os projetos. */
  readonly envio: {
    readonly formatosAceitos: readonly Formato[];
    /** De cada arquivo, em bytes. */
    readonly tamanhoMaximo: number;
    readonly allowedActions: AllowedActions<AcaoDosFormatos>;
  } | null;
}

/** Os arquivos na aba Projeto. */
export const consultarArmazenamento = (
  contexto: ContextoDaConferenciaDeArquivos,
  { projetoId }: { projetoId: string },
): Promise<Armazenamento> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projeto, acesso } = await acessarProjeto(repositorios, contexto, projetoId);
    exigirAba(acesso, "PROJETO");
    const { agora, limitesDeArquivos } = contexto;
    return {
      espaco: usoDoEspaco(await repositorios.documentos.semEscopo.espacoEmUso(agora), limitesDeArquivos),
      envio: podeConfigurarPadroes(acesso)
        ? {
            formatosAceitos: projeto.formatosAceitos,
            tamanhoMaximo: limitesDeArquivos.tamanhoMaximo,
            allowedActions: allowedActionsDosFormatos(acesso),
          }
        : null,
    };
  });

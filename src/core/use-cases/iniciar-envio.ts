import {
  chaveDoPendente,
  conferirEspaco,
  conferirLinha,
  novoEnvio,
  pranchasDoLote,
  VALIDADE_DO_ENVIO_EM_SEGUNDOS,
  type LinhaAEnviar,
} from "@/core/domain/envio";
import { conflito } from "@/core/domain/erros";
import { descreverFormato } from "@/core/domain/formato";
import { exigirEnviar } from "@/core/domain/policies";
import type { AutorizacaoDeEnvio, IStorageGateway } from "@/core/ports/storage-gateway";
import {
  exigirEnviarAlgo,
  lerConfiguracaoDoEnvio,
  type ContextoDaConferenciaDeArquivos,
} from "./conferir-lote";
import { acessarProjetoParaEnvio } from "./contexto";

export interface ContextoDeArquivos extends ContextoDaConferenciaDeArquivos {
  /** Nulo onde ainda não há um: enviar e baixar respondem que não estão disponíveis. */
  readonly armazenamento: IStorageGateway | null;
}

export function exigirArmazenamento({ armazenamento }: ContextoDeArquivos): IStorageGateway {
  if (!armazenamento) throw conflito("O armazenamento de arquivos ainda não está disponível neste ambiente.");
  return armazenamento;
}

export interface EnvioIniciado extends AutorizacaoDeEnvio {
  readonly envioId: string;
}

/** Confere tudo de novo, sem confiar na conferência da tela, e reserva o espaço. */
export async function iniciarEnvio(
  contexto: ContextoDeArquivos,
  dados: { projetoId: string; arquivo: LinhaAEnviar; pastaId?: string | null },
): Promise<EnvioIniciado> {
  const armazenamento = exigirArmazenamento(contexto);
  const { agora, limitesDeArquivos: limites } = contexto;

  const envio = await contexto.unitOfWork.run(async (repositorios) => {
    const { documentos } = repositorios;
    const acessado = await acessarProjetoParaEnvio(repositorios, contexto, dados.projetoId);
    const configuracao = await lerConfiguracaoDoEnvio(repositorios, acessado, limites);
    exigirEnviarAlgo(acessado, configuracao);

    const { projeto, usuario, acesso } = acessado;
    const { conferencia, versaoDoPadrao } = configuracao;
    const pranchas = pranchasDoLote([dados.arquivo], conferencia);
    const conferida = conferirLinha(dados.arquivo, {
      ...conferencia,
      documentos: await documentos.semEscopo.pranchas(projeto.id, pranchas),
    });
    const disciplina = conferencia.disciplinas.find(({ id }) => id === conferida.disciplinaId);
    if (disciplina) exigirEnviar(acesso, disciplina);

    const doProjeto = {
      projetoId: projeto.id,
      autorId: usuario.id,
      versaoDoPadrao,
      pastaId: dados.pastaId ?? null,
      pastas: await documentos.semEscopo.pastas(projeto.id),
    };
    const novo = novoEnvio(dados.arquivo, conferida, doProjeto, agora);

    // Por último: daqui até o fim, ninguém mais reserva espaço, em nenhum projeto.
    await documentos.bloquearEspaco();
    conferirEspaco(await documentos.semEscopo.espacoEmUso(agora), novo.tamanho, limites);
    await documentos.salvarEnvio(novo);
    return novo;
  });

  const autorizacao = await armazenamento.createUploadTicket({
    chave: chaveDoPendente(envio),
    tipoDeConteudo: descreverFormato(envio.formato).tipoDeConteudo,
    tamanho: envio.tamanho,
    md5: envio.md5,
    validadeEmSegundos: VALIDADE_DO_ENVIO_EM_SEGUNDOS,
  });
  return { envioId: envio.id, ...autorizacao };
}

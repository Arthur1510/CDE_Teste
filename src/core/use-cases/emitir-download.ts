import { invalido, naoEncontrado } from "@/core/domain/erros";
import {
  arquivoBaixado,
  pranchaAberta,
  type ArquivoDoDocumento,
  type Autoria,
  type EventoDeDocumento,
} from "@/core/domain/eventos";
import { podeVerVersoesInternas } from "@/core/domain/policies";
import { acessarDocumentos } from "./acessar-documentos";
import { exigirArmazenamento, type ContextoDeArquivos } from "./iniciar-envio";
import { registrarEventos } from "./registrar-eventos";

export const VALIDADE_DO_DOWNLOAD_EM_SEGUNDOS = 5 * 60;

export interface ArquivoLiberado {
  /** Vale por cinco minutos, também se a pessoa perder o acesso nesse meio-tempo (ADR-009). */
  readonly url: string;
}

interface DadosDoArquivo {
  readonly projetoId: string;
  readonly arquivoId: string;
}

/** A URL só é criada depois de concluída a transação que registrou o acesso. */
async function liberarArquivo(
  contexto: ContextoDeArquivos,
  { projetoId, arquivoId }: DadosDoArquivo,
  registro: (alcancado: ArquivoDoDocumento, por: Autoria) => EventoDeDocumento,
): Promise<ArquivoLiberado> {
  const { armazenamento, chave } = await contexto.unitOfWork.run(async (repositorios) => {
    const { usuario, acesso, escopo, disciplinas } = await acessarDocumentos(repositorios, contexto, projetoId);
    const alcancado = await repositorios.documentos.arquivo(escopo, arquivoId);
    if (!alcancado) throw naoEncontrado();
    const disciplina = disciplinas.find(({ id }) => id === alcancado.documento.disciplinaId)!;
    if (!alcancado.daVersaoAtual && !podeVerVersoesInternas(acesso, disciplina)) throw naoEncontrado();

    const evento = registro(alcancado, { usuarioId: usuario.id, agora: contexto.agora });
    const disponivel = exigirArmazenamento(contexto);
    await registrarEventos(repositorios, evento);
    return { armazenamento: disponivel, chave: alcancado.arquivo.chaveStorage };
  });
  return { url: await armazenamento.createDownloadUrl(chave, VALIDADE_DO_DOWNLOAD_EM_SEGUNDOS) };
}

export const emitirDownload = (contexto: ContextoDeArquivos, dados: DadosDoArquivo): Promise<ArquivoLiberado> =>
  liberarArquivo(contexto, dados, arquivoBaixado);

/** Para mostrar a prancha na página. Não conta como download; no mesmo dia, só a primeira vez é registrada. */
export const abrirPrancha = (contexto: ContextoDeArquivos, dados: DadosDoArquivo): Promise<ArquivoLiberado> =>
  liberarArquivo(contexto, dados, (alcancado, por) => {
    if (alcancado.arquivo.formato !== "PDF") throw invalido("Só arquivos PDF abrem na página. Baixe este arquivo.");
    return pranchaAberta(alcancado, por);
  });

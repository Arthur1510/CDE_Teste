import {
  arquivarWip,
  conferirArquivoDiferente,
  descricaoAnterior,
  destinoDoArquivo,
  type Arquivo,
  type DestinoDoArquivo,
  type Documento,
  type Revisao,
} from "@/core/domain/documento";
import {
  chaveDefinitiva,
  chaveDoPendente,
  conferirEnvio,
  conferirEspaco,
  nomeParaDownload,
  situacaoDoEnvio,
  subpastaDoEnvio,
  validadeDoEnvio,
  type Envio,
} from "@/core/domain/envio";
import { conflito, ErroDeDominio, naoEncontrado } from "@/core/domain/erros";
import {
  apontamentoSeguiuFase,
  arquivoEnviado,
  revisaoArquivada,
  type ArquivoDoDocumento,
} from "@/core/domain/eventos";
import { descreverFormato } from "@/core/domain/formato";
import { exigirEnviar, podeVerDocumentos } from "@/core/domain/policies";
import type { IStorageGateway } from "@/core/ports/storage-gateway";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { lerConfiguracaoDoEnvio } from "./conferir-lote";
import { acessarProjetoParaEnvio, exigirUsuario, type ProjetoAcessado } from "./contexto";
import { exigirArmazenamento, type ContextoDeArquivos } from "./iniciar-envio";
import { registrarEventos } from "./registrar-eventos";

export interface ArquivoConfirmado
  extends Pick<Envio, "codigo" | "numero" | "formato">,
    Pick<Arquivo, "versaoInterna"> {
  readonly documentoId: string;
  readonly arquivoId: string;
}

type Desfecho = { readonly confirmado: ArquivoConfirmado } | { readonly motivoDaRecusa: string };

/** Repetir devolve o mesmo resultado, ou a mesma recusa, sem gravar nada de novo. */
export async function confirmarEnvio(
  contexto: ContextoDeArquivos,
  dados: { envioId: string },
): Promise<ArquivoConfirmado> {
  const armazenamento = exigirArmazenamento(contexto);
  const { envio, copia } = await retomarEnvio(contexto, armazenamento, dados.envioId);
  const desfecho = await concluirEnvio(contexto, envio, copia);
  await descartarSobras(armazenamento, envio, desfecho);
  if ("motivoDaRecusa" in desfecho) throw conflito(desfecho.motivoDaRecusa);
  return desfecho.confirmado;
}

type Copia = "PRONTA" | "DIFERENTE" | "AUSENTE";

interface EnvioRetomado {
  readonly envio: Envio;
  /** Nula se o envio já foi concluído. */
  readonly copia: Copia | null;
}

const TEMPO_PARA_CONCLUIR_EM_MS = 5 * 60 * 1000;

async function retomarEnvio(
  contexto: ContextoDeArquivos,
  armazenamento: IStorageGateway,
  envioId: string,
): Promise<EnvioRetomado> {
  const lido = await lerEnvioDoAutor(contexto, envioId);
  const aoConcluir = new Date(contexto.agora.getTime() + TEMPO_PARA_CONCLUIR_EM_MS);
  const venceAntes = situacaoDoEnvio(lido, aoConcluir) === "EXPIRADO";
  // Sem o arquivo, renovar deixaria alguém segurar o espaço de todos sem nunca enviar nada.
  if (venceAntes && !(await chegou(armazenamento, lido))) return { envio: lido, copia: "AUSENTE" };
  const envio = venceAntes ? await renovarReserva(contexto, lido) : lido;
  return { envio, copia: envio.situacao === "AGUARDANDO" ? await copiarParaODefinitivo(armazenamento, envio) : null };
}

const lerEnvioDoAutor = (contexto: ContextoDeArquivos, envioId: string): Promise<Envio> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const usuario = await exigirUsuario(repositorios, contexto);
    const envio = await repositorios.documentos.envioDoAutor(usuario.id, envioId);
    if (!envio) throw naoEncontrado();
    return envio;
  });

/** Também se só a cópia existe: outra confirmação pode ter parado antes de gravar. */
const chegou = async (armazenamento: IStorageGateway, envio: Envio): Promise<boolean> =>
  (await armazenamento.getObjectMetadata(chaveDoPendente(envio))) !== null ||
  (await armazenamento.getObjectMetadata(chaveDefinitiva(envio))) !== null;

/**
 * Um arquivo grande em uma conexão lenta termina de chegar depois de vencida a reserva. Ele ainda vale, se o espaço não
 * foi ocupado por outro nesse meio-tempo.
 */
const renovarReserva = (contexto: ContextoDeArquivos, lido: Envio): Promise<Envio> =>
  contexto.unitOfWork.run(async ({ documentos, projetos }) => {
    const { agora, limitesDeArquivos } = contexto;
    await projetos.bloquearParaEnvio(lido.projetoId);
    await documentos.bloquearEspaco();
    const envio = await documentos.bloquearEnvio(lido);
    if (envio.situacao !== "AGUARDANDO") return envio;
    if (situacaoDoEnvio(envio, agora) === "EXPIRADO") {
      conferirEspaco(await documentos.semEscopo.espacoEmUso(agora), envio.tamanho, limitesDeArquivos);
    }
    const renovado = { ...envio, validoAte: validadeDoEnvio(agora) };
    await documentos.salvarEnvio(renovado);
    return renovado;
  });

async function copiarParaODefinitivo(armazenamento: IStorageGateway, envio: Envio): Promise<Copia> {
  const [origem, destino] = [chaveDoPendente(envio), chaveDefinitiva(envio)];
  const recebido = await armazenamento.getObjectMetadata(origem);
  if (recebido && (recebido.tamanho !== envio.tamanho || recebido.etag !== envio.md5)) return "DIFERENTE";
  // Também sem o pendente: outra confirmação pode ter feito a cópia e parado antes de gravar.
  const copiado = await armazenamento.promoteObject({
    origem,
    destino,
    etag: envio.md5,
    nomeParaDownload: nomeParaDownload(envio),
    tipoDeConteudo: descreverFormato(envio.formato).tipoDeConteudo,
  });
  return copiado ? "PRONTA" : "AUSENTE";
}

/** Uma recusa também conclui a transação: é ela que grava o motivo e libera o espaço. */
const concluirEnvio = (contexto: ContextoDeArquivos, { id, projetoId }: Envio, copia: Copia | null): Promise<Desfecho> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos } = repositorios;
    const acessado = await acessarProjetoParaEnvio(repositorios, contexto, projetoId);
    const envio = await documentos.bloquearEnvio({ id });
    if (envio.situacao !== "AGUARDANDO") return lerDesfecho(repositorios, envio);
    // Fica aguardando: o arquivo ainda pode estar a caminho.
    if (copia === "AUSENTE") throw conflito("O arquivo não chegou ao armazenamento. Envie-o de novo.");

    const conferido = await conferirDeNovo(repositorios, contexto, acessado, envio, copia).catch(lerRecusa);
    if ("motivoDaRecusa" in conferido) {
      await documentos.salvarEnvio({ ...envio, situacao: "RECUSADO", ...conferido });
      return conferido;
    }
    return { confirmado: comoConfirmado(envio, await gravarArquivo(repositorios, contexto, envio, conferido)) };
  });

function lerRecusa(erro: unknown): { motivoDaRecusa: string } {
  if (erro instanceof ErroDeDominio) return { motivoDaRecusa: erro.message };
  throw erro;
}

const comoConfirmado = ({ codigo, numero, formato }: Envio, { documento, arquivo }: ArquivoDoDocumento) => ({
  documentoId: documento.id,
  arquivoId: arquivo.id,
  codigo,
  numero,
  versaoInterna: arquivo.versaoInterna,
  formato,
});

async function lerDesfecho({ documentos }: Repositorios, envio: Envio): Promise<Desfecho> {
  if (envio.situacao === "RECUSADO") return { motivoDaRecusa: envio.motivoDaRecusa! };
  return { confirmado: comoConfirmado(envio, (await documentos.semEscopo.arquivoGravado(envio.arquivoId!))!) };
}

interface EnvioConferido {
  readonly versaoDoPadrao: number;
  readonly documento: Documento;
  readonly primeiroEnvioDoDocumento: boolean;
  readonly destino: DestinoDoArquivo<Revisao>;
  readonly titulo: string;
  /** A deste arquivo ou, sem ela, a que a revisão mantém. */
  readonly descricao: string | null;
}

async function conferirDeNovo(
  repositorios: Repositorios,
  { agora, limitesDeArquivos }: ContextoDeArquivos,
  acessado: ProjetoAcessado,
  envio: Envio,
  copia: Copia | null,
): Promise<EnvioConferido> {
  const { documentos } = repositorios;
  const { projetoId, disciplinaId, fase, chavePrancha } = envio;
  if (copia !== "PRONTA") throw conflito("O arquivo recebido é diferente do escolhido. Envie-o de novo.");
  if (!podeVerDocumentos(acessado.acesso)) throw conflito("Você não faz mais parte deste projeto.");

  const { versaoDoPadrao, conferencia } = await lerConfiguracaoDoEnvio(repositorios, acessado, limitesDeArquivos);
  const disciplina = conferencia.disciplinas.find(({ id }) => id === disciplinaId);
  if (!disciplina) throw conflito("A disciplina deste arquivo foi excluída do projeto.");
  exigirEnviar(acessado.acesso, disciplina);
  // Antes de criar o documento: como a recusa conclui a transação, ele ficaria gravado sem nenhuma revisão.
  conferirEnvio(envio, { ...conferencia, documentos: await documentos.semEscopo.pranchas(projetoId, [envio]) });

  const documento = await documentos.criarOuBloquear({
    id: crypto.randomUUID(),
    projetoId,
    disciplinaId,
    fase,
    chavePrancha,
    pastaId: subpastaDoEnvio(envio, await documentos.semEscopo.pastas(projetoId)),
    criadoEm: agora,
  });
  // De novo, com o documento travado: outro envio pode ter mudado as revisões durante a espera.
  const lidas = await documentos.semEscopo.revisoes(documento.id);
  const revisoes = lidas.map(({ revisao, arquivos, submissoes }) => ({ ...revisao, arquivos, submissoes }));
  const { titulo } = conferirEnvio(envio, { ...conferencia, documentos: [{ fase, chavePrancha, revisoes }] });
  const { naWip, versao, aArquivar } = destinoDoArquivo(revisoes, envio.numero, envio.formato);
  // Só dentro da revisão: em uma nova, o formato que não mudou precisa ir junto, porque ela não herda nada.
  if (naWip) conferirArquivoDiferente(naWip, naWip.arquivos, envio);
  const semArquivos = (uma: { readonly id: string } | null) =>
    lidas.find(({ revisao }) => revisao.id === uma?.id)?.revisao ?? null;
  return {
    versaoDoPadrao,
    documento,
    primeiroEnvioDoDocumento: lidas.length === 0,
    destino: { naWip: semArquivos(naWip), versao, aArquivar: semArquivos(aArquivar) },
    titulo,
    descricao: envio.descricao ?? descricaoAnterior(revisoes),
  };
}

async function gravarArquivo(
  repositorios: Repositorios,
  { agora }: ContextoDeArquivos,
  envio: Envio,
  {
    versaoDoPadrao,
    documento,
    primeiroEnvioDoDocumento,
    destino: { naWip, versao, aArquivar },
    titulo,
    descricao,
  }: EnvioConferido,
): Promise<ArquivoDoDocumento> {
  const { documentos, apontamentos } = repositorios;
  const { codigo, numero, formato, tamanho, sha256, nomeOriginal, oQueMudou, autorId } = envio;
  const nova = {
    id: crypto.randomUUID(),
    documentoId: documento.id,
    numero,
    estado: "WIP",
    criadaEm: agora,
    compartilhadaEm: null,
    publicadaEm: null,
    publicadaPor: null,
    ressalvas: null,
  } as const;
  const revisao: Revisao = {
    ...(naWip ?? nova),
    versaoAtual: versao,
    versaoDoPadrao,
    codigo,
    descricao,
    titulo,
  };
  const arquivo: Arquivo = {
    id: crypto.randomUUID(),
    revisaoId: revisao.id,
    versaoInterna: versao,
    formato,
    tamanho,
    sha256,
    nomeOriginal,
    chaveStorage: chaveDefinitiva(envio),
    autorId,
    criadoEm: agora,
    oQueMudou,
  };
  const gravado = { documento, revisao, arquivo };
  // Antes da nova: o banco só aceita uma em WIP por documento.
  if (aArquivar) await documentos.salvarRevisao(documento, arquivarWip(aArquivar));
  await documentos.salvarRevisao(documento, revisao);
  await documentos.acrescentarArquivo(documento, arquivo);
  await documentos.salvarEnvio({ ...envio, situacao: "CONFIRMADO", arquivoId: arquivo.id });
  const por = { usuarioId: autorId, agora };

  const eventosDePropagacao = [];
  if (primeiroEnvioDoDocumento) {
    const anterior = await documentos.semEscopo.documentoNaFaseAnterior(
      documento.projetoId,
      documento.chavePrancha,
      documento.fase,
    );
    if (anterior) {
      const propagaveis = (await apontamentos.semEscopo.emAbertoDoDocumento(anterior.id)).filter(
        (item): item is typeof item & { readonly documentoId: string; readonly revisaoId: string } =>
          item.documentoId !== null && item.revisaoId !== null,
      );
      if (propagaveis.length > 0) {
        await apontamentos.seguirParaFase(
          documento.projetoId,
          propagaveis.map(({ id }) => id),
          documento.id,
          agora,
        );
        for (const apontamento of propagaveis) {
          eventosDePropagacao.push(apontamentoSeguiuFase(apontamento, documento, por));
        }
      }
    }
  }

  await registrarEventos(
    repositorios,
    arquivoEnviado(gravado, por),
    ...(aArquivar ? [revisaoArquivada(documento, { arquivada: aArquivar, nova: revisao }, por)] : []),
    ...eventosDePropagacao,
  );
  return gravado;
}

/** O resultado já está gravado: uma falha aqui não pode escondê-lo. Repetir a confirmação tenta de novo. */
async function descartarSobras(armazenamento: IStorageGateway, envio: Envio, desfecho: Desfecho): Promise<void> {
  const sobras = [chaveDoPendente(envio), ...("motivoDaRecusa" in desfecho ? [chaveDefinitiva(envio)] : [])];
  await Promise.allSettled(sobras.map((chave) => armazenamento.discardObject(chave)));
}

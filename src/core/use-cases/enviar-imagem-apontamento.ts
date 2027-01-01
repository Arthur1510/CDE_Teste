import {
  chaveDefinitivaDeImagem,
  chaveDoPendenteDeImagem,
  descreverFormatoDeImagem,
  formatoDeImagemDaExtensao,
  formatoDeImagemDoMime,
  LIMITE_DE_IMAGENS_POR_APONTAMENTO,
  novaImagemDeApontamento,
  novoEnvioDeImagem,
  type EnvioDeImagem,
  type FormatoDeImagem,
  type ImagemDeApontamento,
} from "@/core/domain/apontamento";
import {
  conferirEspaco,
  situacaoDoEnvio,
  VALIDADE_DO_ENVIO_EM_SEGUNDOS,
  validadeDoEnvio,
  type LimitesDeArquivos,
} from "@/core/domain/envio";
import { conflito, naoEncontrado } from "@/core/domain/erros";
import { apontamentoImagemAnexada } from "@/core/domain/eventos";
import { exigirEditarApontamento, podeEditarApontamento } from "@/core/domain/policies";
import type { AutorizacaoDeEnvio, IStorageGateway } from "@/core/ports/storage-gateway";
import { acessarApontamentos, travarParaApontamento } from "./acessar-apontamentos";
import { exigirUsuario, type Contexto } from "./contexto";
import { VALIDADE_DO_DOWNLOAD_EM_SEGUNDOS } from "./emitir-download";
import { registrarEventos } from "./registrar-eventos";

export interface LimitesDeImagens {
  readonly tamanhoMaximo: number;
  readonly maximoPorApontamento?: number;
}

export interface ContextoDeImagens extends Contexto {
  readonly armazenamento: IStorageGateway | null;
  readonly limitesDeArquivos: LimitesDeArquivos;
  readonly limitesDeImagens: LimitesDeImagens;
}

function exigirArmazenamentoDeImagens({ armazenamento }: ContextoDeImagens): IStorageGateway {
  if (!armazenamento) throw conflito("O armazenamento de arquivos ainda não está disponível neste ambiente.");
  return armazenamento;
}

export interface DadosIniciarEnvioImagem {
  readonly projetoId: string;
  readonly apontamentoId: string;
  readonly nomeOriginal: string;
  readonly formato?: FormatoDeImagem | null;
  readonly mime?: string;
  readonly tamanho: number;
  readonly sha256: string;
  readonly md5: string;
}

export interface EnvioDeImagemIniciado extends AutorizacaoDeEnvio {
  readonly envioId: string;
}

function resolverFormato(dados: Pick<DadosIniciarEnvioImagem, "formato" | "mime" | "nomeOriginal">): FormatoDeImagem | null {
  if (dados.formato !== undefined) return dados.formato;
  if (dados.mime) {
    const peloMime = formatoDeImagemDoMime(dados.mime);
    if (peloMime) return peloMime;
  }
  const indice = dados.nomeOriginal.lastIndexOf(".");
  if (indice >= 0) {
    return formatoDeImagemDaExtensao(dados.nomeOriginal.slice(indice + 1));
  }
  return null;
}

/** Fase 1 do upload de imagem: valida escopo/permissão/limites/cota, reserva espaço e emite URL assinada PUT. */
export async function iniciarEnvioImagem(
  contexto: ContextoDeImagens,
  dados: DadosIniciarEnvioImagem,
): Promise<EnvioDeImagemIniciado> {
  const armazenamento = exigirArmazenamentoDeImagens(contexto);
  const { agora, limitesDeArquivos, limitesDeImagens } = contexto;
  const maximoPorApontamento = limitesDeImagens.maximoPorApontamento ?? LIMITE_DE_IMAGENS_POR_APONTAMENTO;

  const envio = await contexto.unitOfWork.run(async (repositorios) => {
    const { documentos, apontamentos } = repositorios;
    const { usuario, acesso, escopo, disciplinas } = await travarParaApontamento(
      repositorios,
      contexto,
      dados.projetoId,
    );

    const detalhe = await apontamentos.abrir(escopo, dados.apontamentoId);
    if (!detalhe) throw naoEncontrado();
    const { apontamento, imagens } = detalhe;
    const disciplina = disciplinas.find(({ id }) => id === apontamento.disciplinaId)!;
    exigirEditarApontamento(acesso, apontamento, disciplina);

    if (imagens.length >= maximoPorApontamento) {
      throw conflito(`Cada apontamento aceita até ${maximoPorApontamento} imagens.`);
    }

    const por = { usuarioId: usuario.id, agora };
    const novo = novoEnvioDeImagem(
      {
        apontamento,
        nomeOriginal: dados.nomeOriginal,
        formato: resolverFormato(dados),
        tamanho: dados.tamanho,
        sha256: dados.sha256,
        md5: dados.md5,
        imagensAtivas: imagens.length,
        tamanhoMaximo: limitesDeImagens.tamanhoMaximo,
      },
      por,
    );

    await documentos.bloquearEspaco();
    conferirEspaco(await documentos.semEscopo.espacoEmUso(agora), novo.tamanho, limitesDeArquivos);
    await apontamentos.salvarEnvioImagem(novo);
    return novo;
  });

  const autorizacao = await armazenamento.createUploadTicket({
    chave: chaveDoPendenteDeImagem(envio),
    tipoDeConteudo: descreverFormatoDeImagem(envio.formato).mime,
    tamanho: envio.tamanho,
    md5: envio.md5,
    validadeEmSegundos: VALIDADE_DO_ENVIO_EM_SEGUNDOS,
  });
  return { envioId: envio.id, ...autorizacao };
}

export interface ImagemConfirmada {
  readonly imagemId: string;
  readonly formato: FormatoDeImagem;
  readonly tamanho: number;
  readonly nomeOriginal: string;
  readonly url: string;
}

type Copia = "PRONTA" | "DIFERENTE" | "AUSENTE";
type Desfecho = { readonly imagem: ImagemDeApontamento } | { readonly motivoDaRecusa: string };

const TEMPO_PARA_CONCLUIR_EM_MS = 5 * 60 * 1000;

/** Fase 2 do upload de imagem: confere tamanho/ETag, promove objeto no storage e persiste registro + evento. */
export async function confirmarEnvioImagem(
  contexto: ContextoDeImagens,
  dados: { readonly envioId: string },
): Promise<ImagemConfirmada> {
  const armazenamento = exigirArmazenamentoDeImagens(contexto);
  const { envio, copia } = await retomarEnvioImagem(contexto, armazenamento, dados.envioId);
  const desfecho = await concluirEnvioImagem(contexto, envio, copia);
  await descartarSobrasDeImagem(armazenamento, envio, desfecho);
  if ("motivoDaRecusa" in desfecho) throw conflito(desfecho.motivoDaRecusa);

  const { imagem } = desfecho;
  const url = await armazenamento.createDownloadUrl(imagem.chaveStorage, VALIDADE_DO_DOWNLOAD_EM_SEGUNDOS);
  return {
    imagemId: imagem.id,
    formato: imagem.formato,
    tamanho: imagem.tamanho,
    nomeOriginal: imagem.nomeOriginal,
    url,
  };
}

async function retomarEnvioImagem(
  contexto: ContextoDeImagens,
  armazenamento: IStorageGateway,
  envioId: string,
): Promise<{ readonly envio: EnvioDeImagem; readonly copia: Copia | null }> {
  const lido = await lerEnvioImagemDoAutor(contexto, envioId);
  const aoConcluir = new Date(contexto.agora.getTime() + TEMPO_PARA_CONCLUIR_EM_MS);
  const venceAntes = situacaoDoEnvio(lido, aoConcluir) === "EXPIRADO";
  if (venceAntes && !(await imagemChegou(armazenamento, lido))) return { envio: lido, copia: "AUSENTE" };
  const envio = venceAntes ? await renovarReservaDeImagem(contexto, lido) : lido;
  return {
    envio,
    copia: envio.situacao === "AGUARDANDO" ? await copiarImagemParaODefinitivo(armazenamento, envio) : null,
  };
}

const lerEnvioImagemDoAutor = (contexto: ContextoDeImagens, envioId: string): Promise<EnvioDeImagem> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const usuario = await exigirUsuario(repositorios, contexto);
    const envio = await repositorios.apontamentos.envioImagemDoAutor(usuario.id, envioId);
    if (!envio) throw naoEncontrado();
    // Garante que o autor continua vendo o apontamento antes de acessar o storage (C35).
    const { escopo } = await acessarApontamentos(repositorios, contexto, envio.projetoId);
    const detalhe = await repositorios.apontamentos.abrir(escopo, envio.apontamentoId);
    if (!detalhe) throw naoEncontrado();
    return envio;
  });

const imagemChegou = async (armazenamento: IStorageGateway, envio: EnvioDeImagem): Promise<boolean> =>
  (await armazenamento.getObjectMetadata(chaveDoPendenteDeImagem(envio))) !== null ||
  (await armazenamento.getObjectMetadata(chaveDefinitivaDeImagem(envio))) !== null;

const renovarReservaDeImagem = (contexto: ContextoDeImagens, lido: EnvioDeImagem): Promise<EnvioDeImagem> =>
  contexto.unitOfWork.run(async ({ documentos, projetos, apontamentos }) => {
    const { agora, limitesDeArquivos } = contexto;
    await projetos.bloquearParaEnvio(lido.projetoId);
    await documentos.bloquearEspaco();
    const envio = await apontamentos.bloquearEnvioImagem(lido);
    if (envio.situacao !== "AGUARDANDO") return envio;
    if (situacaoDoEnvio(envio, agora) === "EXPIRADO") {
      conferirEspaco(await documentos.semEscopo.espacoEmUso(agora), envio.tamanho, limitesDeArquivos);
    }
    const renovado = { ...envio, validoAte: validadeDoEnvio(agora) };
    await apontamentos.salvarEnvioImagem(renovado);
    return renovado;
  });

async function copiarImagemParaODefinitivo(
  armazenamento: IStorageGateway,
  envio: EnvioDeImagem,
): Promise<Copia> {
  const origem = chaveDoPendenteDeImagem(envio);
  const destino = chaveDefinitivaDeImagem(envio);
  const recebido = await armazenamento.getObjectMetadata(origem);
  if (recebido && (recebido.tamanho !== envio.tamanho || recebido.etag !== envio.md5)) return "DIFERENTE";
  const copiado = await armazenamento.promoteObject({
    origem,
    destino,
    etag: envio.md5,
    nomeParaDownload: envio.nomeOriginal,
    tipoDeConteudo: descreverFormatoDeImagem(envio.formato).mime,
  });
  return copiado ? "PRONTA" : "AUSENTE";
}

const concluirEnvioImagem = (
  contexto: ContextoDeImagens,
  { id, projetoId }: EnvioDeImagem,
  copia: Copia | null,
): Promise<Desfecho> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { apontamentos } = repositorios;
    const { usuario, acesso, escopo, disciplinas } = await travarParaApontamento(repositorios, contexto, projetoId);
    const envio = await apontamentos.bloquearEnvioImagem({ id });
    if (envio.situacao === "RECUSADO") return { motivoDaRecusa: envio.motivoDaRecusa! };

    const detalhe = await apontamentos.abrir(escopo, envio.apontamentoId);
    if (!detalhe) throw naoEncontrado();

    if (envio.situacao === "CONFIRMADO") {
      const jaGravada = detalhe.imagens.find((item) => item.id === envio.imagemId);
      if (!jaGravada) throw naoEncontrado();
      return { imagem: jaGravada };
    }

    if (copia === "AUSENTE") {
      throw conflito("A imagem não chegou ao armazenamento. Envie-a de novo.");
    }

    const recusar = async (motivoDaRecusa: string): Promise<Desfecho> => {
      await apontamentos.salvarEnvioImagem({ ...envio, situacao: "RECUSADO", motivoDaRecusa });
      return { motivoDaRecusa };
    };

    if (copia !== "PRONTA") {
      return recusar("A imagem recebida é diferente da escolhida. Envie-a de novo.");
    }

    const { apontamento, imagens } = detalhe;
    const disciplina = disciplinas.find(({ id: discId }) => discId === apontamento.disciplinaId)!;
    if (apontamento.status === "ENCERRADO") {
      return recusar("Não é possível alterar imagens de um apontamento encerrado.");
    }
    if (!podeEditarApontamento(acesso, apontamento, disciplina)) {
      return recusar("Você não tem mais permissão para anexar imagens neste apontamento.");
    }
    const maximo = contexto.limitesDeImagens.maximoPorApontamento ?? LIMITE_DE_IMAGENS_POR_APONTAMENTO;
    if (imagens.length >= maximo) {
      return recusar(`Cada apontamento aceita até ${maximo} imagens.`);
    }

    const imagem = novaImagemDeApontamento(envio, contexto.agora);
    await apontamentos.acrescentarImagem(imagem);
    await apontamentos.salvarEnvioImagem({ ...envio, situacao: "CONFIRMADO", imagemId: imagem.id });
    const por = { usuarioId: usuario.id, agora: contexto.agora };
    await registrarEventos(repositorios, apontamentoImagemAnexada(apontamento, imagem, por));
    return { imagem };
  });

async function descartarSobrasDeImagem(
  armazenamento: IStorageGateway,
  envio: EnvioDeImagem,
  desfecho: Desfecho,
): Promise<void> {
  const sobras = [
    chaveDoPendenteDeImagem(envio),
    ...("motivoDaRecusa" in desfecho ? [chaveDefinitivaDeImagem(envio)] : []),
  ];
  await Promise.allSettled(sobras.map((chave) => armazenamento.discardObject(chave)));
}

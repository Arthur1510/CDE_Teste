"use client";

import { calcularHashes, FalhaNoEnvio, transferir } from "../enviar/transferencia";
import { confirmarEnvioImagemAction, iniciarEnvioImagemAction } from "./actions";

const EXTENSOES_POR_MIME: Readonly<Record<string, string>> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

function nomeDoArquivoDeImagem(arquivo: File): string {
  if (arquivo.name && arquivo.name.trim() !== "") return arquivo.name;
  const extensao = EXTENSOES_POR_MIME[arquivo.type.toLowerCase()] ?? "png";
  return `imagem-${Date.now()}.${extensao}`;
}

/**
 * Executa o fluxo em 2 fases (ADR-001) para uma imagem de apontamento:
 * 1) calcula SHA-256 + MD5 no Web Worker;
 * 2) solicita URL assinada PUT via Server Action (sem enviar binário);
 * 3) faz PUT direto ao storage;
 * 4) confirma a promoção no servidor.
 */
export async function enviarImagemEmDuasFases({
  projetoId,
  apontamentoId,
  arquivo,
  sinal,
  aoProgredir,
}: {
  readonly projetoId: string;
  readonly apontamentoId: string;
  readonly arquivo: File;
  readonly sinal: AbortSignal;
  readonly aoProgredir: (percentual: number) => void;
}): Promise<{ readonly imagemId: string; readonly url: string }> {
  aoProgredir(5);
  const { sha256, md5 } = await calcularHashes(arquivo, sinal);
  aoProgredir(20);

  const iniciado = await iniciarEnvioImagemAction({
    projetoId,
    apontamentoId,
    nomeOriginal: nomeDoArquivoDeImagem(arquivo),
    mime: arquivo.type || undefined,
    tamanho: arquivo.size,
    sha256,
    md5,
  });
  if (!iniciado.ok) {
    throw new FalhaNoEnvio(iniciado.erro.mensagem);
  }

  await transferir(iniciado.dados, arquivo, {
    sinal,
    aoProgredir: (percentual) => aoProgredir(20 + Math.round(percentual * 0.7)),
  });
  aoProgredir(95);

  const confirmado = await confirmarEnvioImagemAction({ envioId: iniciado.dados.envioId });
  if (!confirmado.ok) {
    throw new FalhaNoEnvio(confirmado.erro.mensagem);
  }
  aoProgredir(100);
  return { imagemId: confirmado.dados.imagemId, url: confirmado.dados.url };
}

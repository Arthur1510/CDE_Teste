import type { chaveDefinitivaDeImagem, chaveDoPendenteDeImagem } from "@/core/domain/apontamento";
import type { chaveDefinitiva, chaveDoPendente } from "@/core/domain/envio";

/** A definitiva nunca recebe URL de escrita: quem ainda tivesse a do envio poderia trocar um arquivo já confirmado. */
export type ChaveDoPendente = ReturnType<typeof chaveDoPendente> | ReturnType<typeof chaveDoPendenteDeImagem>;
export type ChaveDefinitiva = ReturnType<typeof chaveDefinitiva> | ReturnType<typeof chaveDefinitivaDeImagem>;

export interface PedidoDeEnvio {
  readonly chave: ChaveDoPendente;
  readonly tipoDeConteudo: string;
  /** Em bytes. */
  readonly tamanho: number;
  /** Em hexadecimal minúsculo. */
  readonly md5: string;
  readonly validadeEmSegundos: number;
}

/** Um `PUT` com o arquivo no corpo. */
export interface AutorizacaoDeEnvio {
  readonly url: string;
  /** Todos obrigatórios. O tamanho também é conferido, mas é o navegador que preenche `Content-Length`. */
  readonly cabecalhos: Readonly<Record<string, string>>;
}

export interface ObjetoGuardado {
  /** Em bytes. */
  readonly tamanho: number;
  /** O MD5 do conteúdo, em hexadecimal minúsculo e sem aspas. */
  readonly etag: string;
}

export interface PedidoDeCopia {
  readonly origem: ChaveDoPendente;
  readonly destino: ChaveDefinitiva;
  /** A cópia só acontece se a origem ainda for esta. */
  readonly etag: string;
  readonly nomeParaDownload: string;
  readonly tipoDeConteudo: string;
}

/**
 * Os arquivos vão e voltam direto entre o navegador e o armazenamento, sem passar pela aplicação (ADR-001). As validades
 * contam pelo relógio do armazenamento e só limitam o início da transferência. Não chame dentro de uma transação do banco.
 */
export interface IStorageGateway {
  /** A URL só aceita exatamente o que foi pedido. */
  createUploadTicket(pedido: PedidoDeEnvio): Promise<AutorizacaoDeEnvio>;
  /** Nulo se não existe. */
  getObjectMetadata(chave: string): Promise<ObjetoGuardado | null>;
  /**
   * Verdadeiro se o destino ficou com o conteúdo de `etag`, também se já estava com ele, exista ou não a origem. Falso,
   * sem mudar nada, se a origem não existe ou é outra.
   */
  promoteObject(pedido: PedidoDeCopia): Promise<boolean>;
  /** Não confere se o objeto existe. */
  createDownloadUrl(chave: string, validadeEmSegundos: number): Promise<string>;
  /** Só para pendentes e cópias de envio recusado. Se não existe, não faz nada. */
  discardObject(chave: ChaveDoPendente | ChaveDefinitiva): Promise<void>;
}

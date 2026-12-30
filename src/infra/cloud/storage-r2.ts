import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type {
  AutorizacaoDeEnvio,
  ChaveDefinitiva,
  ChaveDoPendente,
  IStorageGateway,
  ObjetoGuardado,
  PedidoDeCopia,
  PedidoDeEnvio,
} from "@/core/ports/storage-gateway";
import { contentDispositionDeAnexo } from "../content-disposition";

export interface AcessoAoR2 {
  /** O da API S3, sem o nome do bucket. */
  readonly endereco: string;
  readonly bucket: string;
  readonly idDaChave: string;
  readonly chaveSecreta: string;
}

/** Sem isto, o SDK deixaria estes cabeçalhos fora da assinatura, e o navegador poderia mudá-los. */
const CABECALHOS_DO_ENVIO = new Set(["host", "content-type", "content-length", "content-md5"]);

const respondeuCom = (erro: unknown, ...status: number[]): boolean =>
  erro instanceof S3ServiceException && status.includes(erro.$metadata.httpStatusCode ?? 0);

/** O armazenamento do modo de nuvem (ADR-001), pela API S3 do R2. */
export class StorageR2 implements IStorageGateway {
  private readonly cliente: S3Client;
  private readonly bucket: string;

  constructor({ endereco, bucket, idDaChave, chaveSecreta }: AcessoAoR2) {
    this.bucket = bucket;
    this.cliente = new S3Client({
      region: "auto",
      endpoint: endereco,
      forcePathStyle: true,
      credentials: { accessKeyId: idDaChave, secretAccessKey: chaveSecreta },
      // Por padrão, o SDK poria na URL assinada o checksum de um corpo vazio, e todo envio seria recusado.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }

  async createUploadTicket(pedido: PedidoDeEnvio): Promise<AutorizacaoDeEnvio> {
    const { chave, tipoDeConteudo, tamanho, validadeEmSegundos } = pedido;
    const md5 = Buffer.from(pedido.md5, "hex").toString("base64");
    const comando = new PutObjectCommand({
      Bucket: this.bucket,
      Key: chave,
      ContentType: tipoDeConteudo,
      ContentLength: tamanho,
      ContentMD5: md5,
    });
    return {
      url: await getSignedUrl(this.cliente, comando, {
        expiresIn: validadeEmSegundos,
        signableHeaders: CABECALHOS_DO_ENVIO,
      }),
      cabecalhos: { "Content-Type": tipoDeConteudo, "Content-MD5": md5 },
    };
  }

  async getObjectMetadata(chave: string): Promise<ObjetoGuardado | null> {
    try {
      const { ContentLength, ETag } = await this.cliente.send(new HeadObjectCommand({ Bucket: this.bucket, Key: chave }));
      if (ContentLength === undefined || !ETag) throw new Error("O R2 não informou o tamanho ou o ETag do arquivo.");
      return { tamanho: ContentLength, etag: ETag.replaceAll('"', "") };
    } catch (erro) {
      if (respondeuCom(erro, 404)) return null;
      throw erro;
    }
  }

  async promoteObject({ origem, destino, etag, nomeParaDownload, tipoDeConteudo }: PedidoDeCopia): Promise<boolean> {
    if (await this.temConteudo(destino, etag)) return true;
    try {
      await this.cliente.send(
        new CopyObjectCommand({
          Bucket: this.bucket,
          Key: destino,
          CopySource: `${this.bucket}/${origem}`,
          CopySourceIfMatch: `"${etag}"`,
          MetadataDirective: "REPLACE",
          ContentType: tipoDeConteudo,
          ContentDisposition: contentDispositionDeAnexo(nomeParaDownload),
        }),
      );
      return true;
    } catch (erro) {
      if (!respondeuCom(erro, 404, 412)) throw erro;
      // Outra confirmação pode ter copiado e descartado a origem depois da primeira conferência.
      return this.temConteudo(destino, etag);
    }
  }

  createDownloadUrl(chave: string, validadeEmSegundos: number): Promise<string> {
    const comando = new GetObjectCommand({ Bucket: this.bucket, Key: chave });
    return getSignedUrl(this.cliente, comando, { expiresIn: validadeEmSegundos });
  }

  async discardObject(chave: ChaveDoPendente | ChaveDefinitiva): Promise<void> {
    await this.cliente.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: chave }));
  }

  private async temConteudo(chave: string, etag: string): Promise<boolean> {
    return (await this.getObjectMetadata(chave))?.etag === etag;
  }
}

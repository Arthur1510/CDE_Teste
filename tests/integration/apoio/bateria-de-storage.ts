import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { IStorageGateway, PedidoDeEnvio } from "@/core/ports/storage-gateway";
import { resumo, transferir } from "../../apoio/envio";

export interface StorageDeTeste {
  readonly storage: IStorageGateway;
  encerrar(): Promise<unknown>;
}

const espera = (ms: number) => new Promise((pronto) => setTimeout(pronto, ms));

/**
 * O contrato de `IStorageGateway` (C42), o mesmo para todos os adapters: o Estágio 6 a chama com o R2 (C74). Usa só a
 * porta e o que o navegador faria com as URLs, e chaves novas a cada teste.
 */
export function bateriaDeStorage(nome: string, abrir: () => Promise<StorageDeTeste>) {
  describe(`contrato de IStorageGateway: ${nome} (C42)`, () => {
    let aberto: StorageDeTeste;
    beforeAll(async () => {
      aberto = await abrir();
    });
    afterAll(() => aberto.encerrar());

    const chaveNova = () => `pendentes/${randomUUID()}` as const;
    const destinoNovo = () => `projetos/${randomUUID()}/${randomUUID()}` as const;
    const autorizar = (conteudo: string, mudancas: Partial<PedidoDeEnvio> = {}) =>
      aberto.storage.createUploadTicket({
        chave: chaveNova(),
        tipoDeConteudo: "application/pdf",
        tamanho: Buffer.byteLength(conteudo),
        md5: resumo("md5", conteudo),
        validadeEmSegundos: 60,
        ...mudancas,
      });
    async function guardar(conteudo: string, chave = chaveNova()) {
      expect((await transferir(await autorizar(conteudo, { chave }), conteudo)).ok).toBe(true);
      return chave;
    }
    const copiar = (origem: ReturnType<typeof chaveNova>, destino: ReturnType<typeof destinoNovo>, conteudo: string) =>
      aberto.storage.promoteObject({
        origem,
        destino,
        etag: resumo("md5", conteudo),
        nomeParaDownload: "RIA-ARQ-EX-PL-F001-R00.pdf",
        tipoDeConteudo: "application/pdf",
      });
    const ler = async (chave: string) => fetch(await aberto.storage.createDownloadUrl(chave, 60));
    const metadados = (conteudo: string) => ({ tamanho: Buffer.byteLength(conteudo), etag: resumo("md5", conteudo) });
    async function recusado(resposta: Promise<Response>) {
      const { status } = await resposta;
      expect(status).toBeGreaterThanOrEqual(400);
      expect(status).toBeLessThan(500);
    }

    it("guarda o que foi autorizado e informa o tamanho e o MD5", async () => {
      const conteudo = "Prancha com acentuação";
      const chave = chaveNova();
      expect(await aberto.storage.getObjectMetadata(chave)).toBeNull();
      await guardar(conteudo, chave);
      expect(await aberto.storage.getObjectMetadata(chave)).toEqual(metadados(conteudo));
    });

    it("recusa conteúdo, tamanho ou tipo diferente do autorizado, e nada fica guardado", async () => {
      const conteudo = "conteúdo escolhido";
      const chave = chaveNova();
      const autorizacao = await autorizar(conteudo, { chave });
      const { url, cabecalhos } = autorizacao;

      await recusado(transferir(autorizacao, "conteúdo trocadox"));
      await recusado(transferir(autorizacao, `${conteudo} e mais`));
      await recusado(transferir({ url, cabecalhos: { ...cabecalhos, "Content-Type": "text/html" } }, conteudo));
      const outroMd5 = Buffer.from(resumo("md5", "outro"), "hex").toString("base64");
      await recusado(transferir({ url, cabecalhos: { ...cabecalhos, "Content-MD5": outroMd5 } }, conteudo));
      await recusado(transferir({ url, cabecalhos: {} }, conteudo));
      expect(await aberto.storage.getObjectMetadata(chave)).toBeNull();

      expect((await transferir(autorizacao, conteudo)).ok).toBe(true);
    });

    it("recusa assinatura inválida, de outra chave ou de outro método", async () => {
      const conteudo = "prancha";
      const [chave, outra] = [chaveNova(), chaveNova()];
      const autorizacao = await autorizar(conteudo, { chave });
      const { url, cabecalhos } = autorizacao;
      const adulterada = new URL(url);
      for (const [parametro, valor] of adulterada.searchParams) {
        if (/signature|assinatura/i.test(parametro)) {
          adulterada.searchParams.set(parametro, (valor.startsWith("a") ? "b" : "a") + valor.slice(1));
        }
      }
      await recusado(transferir({ url: adulterada.href, cabecalhos }, conteudo));
      await recusado(transferir({ url: url.replace(chave, outra), cabecalhos }, conteudo));
      await recusado(transferir({ url: url.split("?")[0], cabecalhos }, conteudo));
      await recusado(fetch(url));
      for (const alvo of [chave, outra]) expect(await aberto.storage.getObjectMetadata(alvo)).toBeNull();

      await transferir(autorizacao, conteudo);
      await guardar("segredo", outra);
      const leitura = await aberto.storage.createDownloadUrl(chave, 60);
      expect(await (await fetch(leitura)).text()).toBe(conteudo);
      await recusado(fetch(leitura.replace(chave, outra)));
      await recusado(fetch(leitura.split("?")[0]));
      await recusado(transferir({ url: leitura, cabecalhos }, conteudo));
      await recusado(fetch(leitura, { method: "DELETE" }));
      expect(await aberto.storage.getObjectMetadata(chave)).toEqual(metadados(conteudo));
    });

    it("recusa URL vencida, de escrita e de leitura", async () => {
      const conteudo = "prancha";
      const chave = await guardar(conteudo);
      const pendente = chaveNova();
      const autorizacao = await autorizar(conteudo, { chave: pendente, validadeEmSegundos: 1 });
      const leitura = await aberto.storage.createDownloadUrl(chave, 1);
      await espera(2_100);

      await recusado(transferir(autorizacao, conteudo));
      await recusado(fetch(leitura));
      expect(await aberto.storage.getObjectMetadata(pendente)).toBeNull();
    });

    it("copia para o destino, com o tipo e o nome de download, e pode ser repetido", async () => {
      const conteudo = "prancha";
      const [origem, destino] = [await guardar(conteudo), destinoNovo()];
      expect(await copiar(origem, destino, conteudo)).toBe(true);
      expect(await copiar(origem, destino, conteudo)).toBe(true);
      await aberto.storage.discardObject(origem);
      expect(await copiar(origem, destino, conteudo)).toBe(true);

      expect(await aberto.storage.getObjectMetadata(destino)).toEqual(metadados(conteudo));
      const baixado = await ler(destino);
      expect(await baixado.text()).toBe(conteudo);
      expect(baixado.headers.get("content-type")).toBe("application/pdf");
      expect(baixado.headers.get("content-disposition")).toMatch(/^attachment;.*RIA-ARQ-EX-PL-F001-R00\.pdf/);
    });

    it("cópias simultâneas do mesmo arquivo terminam bem", async () => {
      const conteudo = "prancha disputada";
      const [origem, destino] = [await guardar(conteudo), destinoNovo()];
      const copias = await Promise.all(Array.from({ length: 5 }, () => copiar(origem, destino, conteudo)));
      expect(copias).toEqual([true, true, true, true, true]);
      expect(await (await ler(destino)).text()).toBe(conteudo);
    });

    it("não copia uma origem que não existe ou que tem outro conteúdo", async () => {
      const [origem, destino] = [await guardar("um conteúdo"), destinoNovo()];
      expect(await copiar(origem, destino, "outro conteúdo")).toBe(false);
      expect(await copiar(chaveNova(), destino, "um conteúdo")).toBe(false);
      expect(await aberto.storage.getObjectMetadata(destino)).toBeNull();
      await recusado(ler(destino));
    });

    it("regravar ou apagar o pendente não altera a cópia (C35)", async () => {
      const conteudo = "versão confirmada";
      const origem = chaveNova();
      const autorizacao = await autorizar(conteudo, { chave: origem });
      await transferir(autorizacao, conteudo);
      const destino = destinoNovo();
      await copiar(origem, destino, conteudo);

      await guardar("outra versão", origem);
      expect(await (await ler(destino)).text()).toBe(conteudo);
      await aberto.storage.discardObject(origem);
      expect(await (await ler(destino)).text()).toBe(conteudo);
    });

    it("descarta, e descartar o que não existe não é erro", async () => {
      const chave = await guardar("prancha");
      await aberto.storage.discardObject(chave);
      await aberto.storage.discardObject(chave);
      expect(await aberto.storage.getObjectMetadata(chave)).toBeNull();
      await recusado(ler(chave));
    });
  });
}

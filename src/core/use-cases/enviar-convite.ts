import { escreverMensagemDoConvite, type EntradaNoProjeto } from "@/core/domain/mensagem-do-convite";
import type { Correio } from "@/core/ports/email-gateway";

/** Quem convidou espera na tela. Depois disto, é melhor entregar logo o link. */
export const PRAZO_DO_ENVIO_EM_MS = 10_000;

/**
 * Só os códigos, como `EAUTH` e `535`: a mensagem do erro pode repetir o endereço, o corpo ou o link, e vai para o log.
 */
function codigosDa(falha: unknown): string {
  const codigos = String(falha instanceof Error ? falha.message : falha).match(/\bE[A-Z]{3,}\b|\b[45]\d{2}\b/g);
  return codigos?.join(", ") ?? "sem código";
}

/** O motivo da falha, ou nulo se a mensagem foi aceita. */
async function tentar(correio: Correio, entrada: EntradaNoProjeto): Promise<string | null> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  try {
    const mensagem = escreverMensagemDoConvite(entrada, correio.enderecoDoSite);
    return await Promise.race([
      correio.email.enviar({ para: entrada.para, ...mensagem }).then(() => null),
      new Promise<string>((resolver) => {
        relogio = setTimeout(() => resolver("prazo esgotado"), PRAZO_DO_ENVIO_EM_MS);
      }),
    ]);
  } catch (falha) {
    return codigosDa(falha);
  } finally {
    clearTimeout(relogio);
  }
}

/**
 * Chame só depois de a transação do convite terminar. Devolve se a mensagem saiu, ou nulo se não havia o que enviar: sem
 * e-mail configurado, ou quando a própria pessoa se incluiu. Nunca lança: o convite já vale, e o link continua na tela.
 */
export async function enviarConvite(
  correio: Correio | null,
  entrada: EntradaNoProjeto,
  relatar: (motivo: string) => void,
): Promise<boolean | null> {
  if (!correio || (entrada.porSiMesmo && !entrada.convite)) return null;
  const motivo = await tentar(correio, entrada);
  if (motivo !== null) relatar(motivo);
  return motivo === null;
}

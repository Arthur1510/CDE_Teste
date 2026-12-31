import { randomUUID } from "node:crypto";
import { expect, type Page, type Route } from "@playwright/test";

export interface ArquivoDeTeste {
  readonly name: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
}

/** Sem conteúdo informado, cada um é diferente dos outros: o sistema recusa repetir o que já está na versão atual. */
export const arquivo = (name: string, conteudo: string | Buffer = randomUUID()): ArquivoDeTeste => ({
  name,
  mimeType: "application/octet-stream",
  buffer: Buffer.from(conteudo),
});

export const escolher = (page: Page, ...arquivos: ArquivoDeTeste[]) =>
  page.locator("[data-slot=file-dropzone] input[type=file]").setInputFiles(arquivos);

/** O que o navegador faz quando alguém arrasta arquivos do computador e os solta em `alvo`. */
export async function soltar(page: Page, alvo: string, ...arquivos: ArquivoDeTeste[]) {
  const dados = await page.evaluateHandle(
    (recebidos) => {
      const transferencia = new DataTransfer();
      for (const { nome, bytes } of recebidos) transferencia.items.add(new File([new Uint8Array(bytes)], nome));
      return transferencia;
    },
    arquivos.map(({ name, buffer }) => ({ nome: name, bytes: [...buffer] })),
  );
  for (const tipo of ["dragenter", "dragover", "drop"]) await page.dispatchEvent(alvo, tipo, { dataTransfer: dados });
}

export const tabela = (page: Page) => page.getByRole("table", { name: "Arquivos a enviar" });
/** A partir de 1, como na tela. */
export const linhaDoLote = (page: Page, numero: number) => tabela(page).getByRole("row").nth(numero);
export const situacao = (page: Page, numero: number) => linhaDoLote(page, numero).getByRole("cell").nth(-2);
export const resumo = (page: Page) => page.getByRole("main").getByRole("heading", { level: 2 });
export const enviarProntos = (page: Page) => page.getByRole("button", { name: /^Enviar \d+ arquivos?$/ });
export const campoDaLinha = (page: Page, campo: string, numero: number) => page.getByLabel(`${campo} da linha ${numero}`);

export const opcaoDePedir = (page: Page) => page.getByRole("checkbox", { name: "Pedir aprovação" });

/** Com pedido pendente, o documento não recebe outro arquivo: quem reenvia no mesmo teste deixa o primeiro só em WIP. */
export const naoPedirAprovacao = (page: Page) => opcaoDePedir(page).uncheck();

export async function abrirEnvio(page: Page) {
  await page.getByRole("link", { name: "Enviar arquivos" }).click();
  await expect(page.getByRole("heading", { name: "Enviar arquivos" })).toBeVisible();
}

export async function enviarTudo(page: Page, quantidade: number) {
  await enviarProntos(page).click();
  await expect(resumo(page)).toHaveText(quantidade === 1 ? "1 enviado" : `${quantidade} enviados`);
}

export const PENDENTES = /\/pendentes\//;

/** Uma chamada às actions da tela, reconhecida pelo que envia. */
export const naAction = (contem: string, tratar: (rota: Route) => Promise<unknown>) => async (rota: Route) => {
  const requisicao = rota.request();
  if (requisicao.method() === "POST" && requisicao.postData()?.includes(contem)) await tratar(rota);
  else await rota.fallback();
};

/** Conta as transferências e, em cada uma, chama `aoReceber` antes de deixá-la seguir. */
export async function observarTransferencias(page: Page, aoReceber: (rota: Route, ordem: number) => Promise<unknown> | void) {
  let total = 0;
  await page.route(PENDENTES, async (rota) => {
    if (rota.request().method() !== "PUT") return rota.continue();
    total += 1;
    await aoReceber(rota, total);
    await rota.continue().catch(() => undefined);
  });
  return () => total;
}

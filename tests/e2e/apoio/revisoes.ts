import { expect, type Page } from "@playwright/test";
import { enviarTudo, escolher, naoPedirAprovacao, type ArquivoDeTeste } from "./envio";

/** Em 360 px o inspetor é um diálogo; no computador, um cartão ao lado da lista. */
export const painelDoDocumento = (page: Page, titulo: string) =>
  page.getByRole("complementary", { name: titulo }).or(page.getByRole("dialog", { name: titulo }));

/** Na tela Enviar, sem pedir aprovação. Cada chamada é um lote. */
export async function mandar(page: Page, enviar: string, arquivos: readonly ArquivoDeTeste[], oQueMudou?: string) {
  await page.goto(enviar);
  await escolher(page, ...arquivos);
  await naoPedirAprovacao(page);
  if (oQueMudou) {
    await page.getByLabel("O que mudou na linha 1").fill(oQueMudou);
    await page.keyboard.press("Enter");
  }
  await expect(page.getByRole("button", { name: /^Enviar \d+ arquivos?$/ })).toBeVisible();
  await enviarTudo(page, arquivos.length);
}

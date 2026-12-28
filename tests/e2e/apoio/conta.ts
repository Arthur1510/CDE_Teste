import { readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { codigosEnviados } from "../../../src/infra/local/mensagens";

const PASTA = ".local/e2e";
export const SENHA = "uma senha para o teste";

/** Criados por preparar-dados.mts, um para cada teste que os usa. */
export const linkDoConvite = async (nome: string) =>
  `/convite/${JSON.parse(await readFile(`${PASTA}/convites.json`, "utf8"))[nome]}`;

let ultimo = 0;
/** Nenhum teste depende das contas de outro. */
export const emailNovo = () => `pessoa-${process.pid}-${Date.now()}-${(ultimo += 1)}@exemplo.com`;

/** O envio acontece depois da resposta: a mensagem pode chegar um pouco depois da tela. */
export async function codigoRecebido(email: string): Promise<string> {
  await expect.poll(async () => (await codigosEnviados(PASTA, email)).length).toBeGreaterThan(0);
  return (await codigosEnviados(PASTA, email)).at(-1)!;
}

export async function cadastrarPelaTela(page: Page, email: string) {
  await page.goto("/cadastro");
  await page.getByLabel("Nome").fill("Ana Ribeiro");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(page.getByRole("heading", { name: "Veja o seu e-mail" })).toBeVisible();
}

export async function criarSenhaPelaTela(page: Page, email: string, senha = SENHA) {
  await page.goto(`/confirmar?codigo=${await codigoRecebido(email)}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByRole("button", { name: "Criar senha e entrar" }).click();
  await expect(page).toHaveURL("/projetos");
}

export async function entrarPelaTela(page: Page, email: string, senha = SENHA) {
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

import type { Page } from "@playwright/test";

const grupo = (page: Page) => page.getByRole("group", { name: "Campos do nome" });
const comecaCom = (nome: string) => new RegExp(`^${nome}\\b`);

export const exemplo = (page: Page) => page.getByRole("status", { name: "Exemplo" });
export const camposDoNome = (page: Page) => grupo(page).getByRole("listitem");
export const campoDoNome = (page: Page, nome: string) => grupo(page).getByRole("button", { name: comecaCom(nome) });
export const abrirCampo = (page: Page, nome: string) => campoDoNome(page, nome).click();

export const botaoAdicionar = (page: Page) => page.getByRole("button", { name: "Adicionar campo" });
export const opcaoDoMenu = (page: Page, nome: string) => page.getByRole("menuitem", { name: comecaCom(nome) });

export async function adicionarCampo(page: Page, nome: string) {
  await botaoAdicionar(page).click();
  await opcaoDoMenu(page, nome).click();
}

export const tirarDoNome = (page: Page) => page.getByRole("button", { name: "Tirar do nome" }).click();

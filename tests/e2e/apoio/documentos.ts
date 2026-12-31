import { expect, type Page } from "@playwright/test";

export const lista = (page: Page) => page.getByRole("table", { name: "Documentos" });
export const linhasDaLista = (page: Page) => lista(page).getByRole("row").filter({ has: page.getByRole("cell") });
export const linhaDoDocumento = (page: Page, codigo: string) => linhasDaLista(page).filter({ hasText: codigo });
export const pastas = (page: Page) => page.getByRole("navigation", { name: "Pastas" }).filter({ visible: true });
export const pastaAtual = (page: Page) => pastas(page).locator("[aria-current=page]");
export const busca = (page: Page) => page.getByRole("searchbox", { name: "Buscar documentos" });
export const inspetor = (page: Page, titulo: string) => page.getByRole("complementary", { name: titulo });

export const codigosDaLista = async (page: Page) =>
  (await linhasDaLista(page).getByRole("link").allInnerTexts()).map((codigo) => codigo.trim());

export async function buscar(page: Page, texto: string) {
  await busca(page).fill(texto);
  await busca(page).press("Enter");
  await expect(page).toHaveURL((url) => (url.searchParams.get("q") ?? "") === texto);
}

/** O `id` do documento, pelo endereço que a linha abre. */
export async function idDoDocumento(page: Page, codigo: string): Promise<string> {
  const endereco = await linhaDoDocumento(page, codigo).getByRole("link", { name: codigo }).getAttribute("href");
  return new URL(endereco!, "http://localhost").searchParams.get("doc")!;
}

import { expect, type Page } from "@playwright/test";

export const conteudo = (page: Page) => page.getByRole("main").innerText();

export const sobraNaLargura = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Passa por todos os controles e confere que cada um muda de aparência ao receber o foco. */
export async function percorrerComTab(
  page: Page,
  endereco: string,
  controles = page.getByRole("main").locator("a, button, input:not([type=radio]), input[type=radio]:checked"),
) {
  const total = await controles.count();
  expect(total).toBeGreaterThan(0);
  await page.locator("body").press("Home");
  for (let indice = 0; indice < total; indice += 1) {
    await page.keyboard.press("Tab");
    await expect(controles.nth(indice), endereco).toBeFocused();
    const aparencia = await controles.nth(indice).evaluate((elemento) => {
      const { boxShadow, outlineStyle } = getComputedStyle(elemento);
      return { boxShadow, outlineStyle };
    });
    expect(aparencia.boxShadow !== "none" || aparencia.outlineStyle !== "none", endereco).toBe(true);
  }
}

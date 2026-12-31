import { expect, type Locator, type Page } from "@playwright/test";

export const conteudo = (page: Page) => page.getByRole("main").innerText();

export const sobraNaLargura = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Em 360 px. A caixa de seleção fica de fora: quem recebe o toque é o rótulo dela. */
export async function conferirFolgaDeToque(page: Page, dentro: Locator) {
  expect(await sobraNaLargura(page)).toBe(0);
  const controles = "a:visible, button:visible, select:visible, textarea:visible, input:visible:not([type=file], [type=checkbox])";
  for (const alvo of await dentro.locator(controles).all()) {
    const { width, height, x } = (await alvo.boundingBox())!;
    const nome = await alvo.evaluate((elemento) => elemento.outerHTML.slice(0, 160));
    expect(Math.min(width, height), nome).toBeGreaterThanOrEqual(44);
    expect(x + width, nome).toBeLessThanOrEqual(360);
  }
}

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

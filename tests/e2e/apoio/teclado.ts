import { expect, type Locator, type Page } from "@playwright/test";

const contornos = (alvo: Locator) =>
  alvo.evaluate((elemento) => {
    const { boxShadow, outlineStyle, outlineWidth } = getComputedStyle(elemento);
    return { boxShadow, contorno: outlineStyle === "none" ? "none" : `${outlineStyle} ${outlineWidth}` };
  });
/** O contorno some aos poucos: medido no meio da transição, o "sem foco" ainda seria o de quem o tem. */
const esperarTransicao = (alvo: Locator) =>
  alvo.evaluate(async (elemento) => {
    await Promise.allSettled(elemento.getAnimations().map(({ finished }) => finished));
  });
const comFoco = (alvo: Locator) => alvo.evaluate((elemento) => elemento === document.activeElement);

/** Passado o último controle, o Tab sai da página e não volta: o que ficou para trás se alcança com Shift+Tab. */
const ficouParaTras = (alvo: Locator) =>
  alvo.evaluate(
    (elemento) => Boolean(document.activeElement!.compareDocumentPosition(elemento) & Node.DOCUMENT_POSITION_PRECEDING),
  );

/** Anda com Tab até o controle e confere que o foco se vê: o contorno dele fica diferente do que era sem foco. */
export async function irComTab(page: Page, alvo: Locator) {
  await expect(alvo).toBeVisible();
  await expect(alvo).toBeEnabled();
  // Quem já está nele sai antes, para que haja com o que comparar.
  if (await comFoco(alvo)) await page.keyboard.press("Tab");
  await esperarTransicao(alvo);
  const semFoco = await contornos(alvo);
  const sentidos = (await ficouParaTras(alvo)) ? ["Shift+Tab", "Tab"] : ["Tab", "Shift+Tab"];
  for (const tecla of sentidos) {
    for (let passo = 0; passo < 80; passo += 1) {
      await page.keyboard.press(tecla);
      if (!(await comFoco(alvo))) continue;
      await expect.poll(() => contornos(alvo), `foco visível em ${alvo}`).not.toEqual(semFoco);
      return;
    }
  }
  throw new Error(`O Tab não chega a ${alvo}.`);
}

export async function acionarPeloTeclado(page: Page, alvo: Locator) {
  await irComTab(page, alvo);
  await page.keyboard.press("Enter");
}

export async function escreverPeloTeclado(page: Page, campo: Locator, texto: string) {
  await irComTab(page, campo);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(texto);
}

/** Em um `select` fechado, escrever o começo da opção a escolhe. */
export async function escolherPeloTeclado(page: Page, selecao: Locator, opcao: string) {
  await irComTab(page, selecao);
  await page.keyboard.type(opcao);
  await expect(selecao.locator("option:checked")).toHaveText(new RegExp(`^${opcao}`));
}

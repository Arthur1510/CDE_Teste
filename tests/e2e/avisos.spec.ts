import { expect, test, type Locator, type Page } from "@playwright/test";
import { entrarComo } from "./apoio/projeto";
import { irComTab } from "./apoio/teclado";

const TEXTO = "Escrevo sem parar enquanto o aviso some da tela";

const avisos = (page: Page) => page.getByRole("region", { name: /^Confirmações/ }).getByRole("listitem");
const salvar = (page: Page) => page.getByRole("button", { name: "Salvar" });

async function provocarAviso(page: Page) {
  await salvar(page).click();
  await expect(avisos(page)).toHaveCount(1);
}

/** Tecla a tecla até o aviso sumir e mais um pouco: perder o foco no meio deixaria parte do texto em outro lugar. */
async function digitarAteOAvisoSumir(page: Page, campo: Locator) {
  let digitado = "";
  let sobra = 5;
  while (sobra > 0) {
    if ((await avisos(page).count()) === 0) sobra -= 1;
    const letra = TEXTO[digitado.length % TEXTO.length]!;
    await page.keyboard.type(letra);
    digitado += letra;
    await page.waitForTimeout(40);
  }
  await expect(campo).toBeFocused();
  await expect(campo).toHaveValue(digitado);
}

test.beforeEach(async ({ page }) => {
  await entrarComo(page, "Coordenador");
  await page.goto("/perfil");
});

test("quem passa pelo aviso com o Tab chega ao campo seguinte e digita nele sem perder o foco quando o aviso some", async ({ page }) => {
  await provocarAviso(page);
  const senha = page.getByLabel("Senha atual");
  await irComTab(page, avisos(page));
  await senha.click();
  await digitarAteOAvisoSumir(page, senha);
});

test("o aviso que some com o foco devolve-o a quem o tinha, e o próximo aviso não o tira do campo em uso", async ({ page }) => {
  await provocarAviso(page);
  const senha = page.getByLabel("Senha atual");
  await irComTab(page, avisos(page));
  await expect(avisos(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.activeElement !== document.body)).toBe(true);

  await salvar(page).focus();
  await page.keyboard.press("Enter");
  await senha.focus();
  await expect(avisos(page)).toHaveCount(1);
  await digitarAteOAvisoSumir(page, senha);
});

test("com dois avisos, o que some com o foco não faz o outro, ao sumir, tirá-lo do campo em uso", async ({ page }) => {
  await provocarAviso(page);
  await page.waitForTimeout(1_500);
  await salvar(page).click();
  await expect(avisos(page)).toHaveCount(2);
  await irComTab(page, avisos(page).last());
  await expect(avisos(page)).toHaveCount(1);
  const senha = page.getByLabel("Senha atual");
  await senha.click();
  await digitarAteOAvisoSumir(page, senha);
});

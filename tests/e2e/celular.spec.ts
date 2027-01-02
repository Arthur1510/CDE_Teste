import { expect, test, type Page } from "@playwright/test";
import { abrirDaLista, entrarComo, PROJETO_SEMEADO } from "./apoio/projeto";
import { percorrerComTab, sobraNaLargura } from "./apoio/tela";

test.use({ viewport: { width: 360, height: 640 } });

const barra = (page: Page) => page.getByRole("navigation", { name: "Navegação do projeto" });
const conta = (page: Page) => page.getByRole("button", { name: /^Conta/ });
const visiveis = (page: Page) => page.locator("a:visible, button:visible, input:visible");

test("Meus projetos e Documentos cabem em 360 px, e o menu é uma barra inferior (C50)", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  await expect(page.getByRole("link", { name: PROJETO_SEMEADO })).toBeVisible();
  expect(await sobraNaLargura(page)).toBe(0);
  await percorrerComTab(page, "/projetos", visiveis(page));

  await abrirDaLista(page, PROJETO_SEMEADO);
  expect(await sobraNaLargura(page)).toBe(0);
  const caixa = (await barra(page).boundingBox())!;
  expect(caixa).toMatchObject({ x: 0, width: 360 });
  expect(caixa.y + caixa.height).toBe(640);
  await expect(barra(page).getByText("Documentos")).toBeInViewport();
  await percorrerComTab(page, "documentos", visiveis(page));
});

test("em 1280 px, o menu é a coluna de 64 px, com o nome ao receber o foco", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await entrarComo(page, "Coordenador");
  await abrirDaLista(page, PROJETO_SEMEADO);
  expect(await barra(page).boundingBox()).toMatchObject({ x: 0, y: 56, width: 64 });
  await page.getByRole("banner").getByRole("link", { name: PROJETO_SEMEADO }).focus();
  // O sino, a conta e o menu.
  for (let passo = 0; passo < 3; passo += 1) await page.keyboard.press("Tab");
  await expect(barra(page).getByRole("link").first()).toBeFocused();
  await expect(page.locator("[data-slot=tooltip-content]")).toHaveText("Documentos");
});

test("menu da conta, painel e confirmação funcionam só com o teclado (C50)", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);

  await conta(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Meus projetos" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Meu perfil e senha" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(conta(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/perfil");

  await page.goto(`/p/${id}/configuracoes/membros`);
  const pessoa = page.getByRole("button", { name: "Lia Leitora" });
  await pessoa.focus();
  await page.keyboard.press("Enter");
  const painel = page.getByRole("dialog", { name: "Lia Leitora" });
  await expect(painel).toBeVisible();
  const controles = painel.locator("button:visible, select:visible");
  for (let passo = 0; passo < (await controles.count()) + 1; passo += 1) {
    await page.keyboard.press("Tab");
    expect(await painel.evaluate((elemento) => elemento.contains(document.activeElement))).toBe(true);
  }
  await painel.getByRole("button", { name: "Remover do projeto" }).focus();
  await page.keyboard.press("Enter");
  await expect(painel.getByRole("heading", { name: "Remover Lia Leitora?" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(painel.getByRole("button", { name: "Remover", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(painel.getByRole("button", { name: "Remover do projeto" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(painel).toHaveCount(0);
  await expect(pessoa).toBeFocused();
});

test("o painel Acesso à pasta prende o foco e o devolve ao fechar, só com o teclado (C73)", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  await page.getByRole("button", { name: "Pastas", exact: true }).click();
  await page.getByRole("dialog", { name: "Pastas" }).getByRole("link", { name: /^Arquitetura/ }).first().click();
  await expect(page).toHaveURL(new RegExp(`/p/${id}/documentos\\?disciplina=`));
  const abrir = page.getByRole("button", { name: "Acesso à pasta" });
  await abrir.focus();
  await page.keyboard.press("Enter");
  const painel = page.getByRole("dialog", { name: "Acesso à pasta" });
  await expect(painel.getByRole("button", { name: "Liberar acesso" })).toBeVisible();
  const controles = painel.locator("button:visible, select:visible, input:visible");
  for (let passo = 0; passo < (await controles.count()) + 1; passo += 1) {
    await page.keyboard.press("Tab");
    expect(await painel.evaluate((elemento) => elemento.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(painel).toHaveCount(0);
  await expect(abrir).toBeFocused();
});

test("Configurações também cabe em 360 px, com e sem o painel aberto", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  for (const [aba, botao] of [
    ["projeto", null],
    ["equipes", "Hidrossanitário"],
    ["membros", "Projetista de Hidrossanitário"],
    ["permissoes", null],
  ] as const) {
    await page.goto(`/p/${id}/configuracoes/${aba}`);
    await expect(page.getByRole("heading", { name: "Configurações" })).toBeVisible();
    expect(await sobraNaLargura(page), aba).toBe(0);
    if (!botao) continue;
    await page.getByRole("button", { name: botao, exact: true }).click();
    const painel = page.getByRole("dialog", { name: botao });
    await expect(painel.getByRole("button", { name: "Salvar" })).toBeAttached();
    const sobra = await painel.evaluate((dialogo) =>
      Math.max(...[dialogo, ...dialogo.children].map((parte) => parte.scrollWidth - parte.clientWidth)),
    );
    expect(sobra, aba).toBe(0);
  }
});

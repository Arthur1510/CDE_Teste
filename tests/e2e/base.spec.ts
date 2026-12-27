import { expect, test } from "@playwright/test";

test("a aplicação responde em português, com as fontes e os tokens do design system", async ({ page }) => {
  const falhas: string[] = [];
  page.on("pageerror", (erro) => falhas.push(erro.message));

  const resposta = await page.goto("/");

  expect(resposta?.status()).toBe(200);
  await expect(page).toHaveURL("/entrar");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.getByRole("heading", { level: 1, name: "Entrar no CDE" })).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("color", "rgb(23, 28, 30)");
  await expect(page.locator("body")).toHaveCSS("font-size", "14px");
  await expect(page.locator("body")).toHaveCSS("font-family", /Open Sans/);
  await expect(page.getByText("Use o e-mail em que você recebeu o convite.")).toHaveCSS("color", "rgb(88, 92, 101)");
  expect(falhas).toEqual([]);
});

test("endereço inexistente responde 404", async ({ page }) => {
  const resposta = await page.goto("/endereco-inexistente");
  expect(resposta?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Não encontrado" })).toBeVisible();
});

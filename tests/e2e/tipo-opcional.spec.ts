import { expect, test, type Page } from "@playwright/test";
import { projetoComCoordenador } from "./apoio/projeto";

const exemplo = (page: Page) => page.getByRole("status", { name: "Exemplo" });
const tipos = (page: Page) => page.getByRole("group", { name: "Tipos de documento" });
const botao = (page: Page, nome: string) => page.getByRole("button", { name: nome, exact: true });
const versao = (page: Page, numero: number) => page.getByText(`Versão ${numero} do padrão.`);

test("o tipo pode sair da nomenclatura e voltar com a lista que tinha (C57)", async ({ browser }) => {
  const { coordenador: page, codigo, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/nomenclatura"));
  await expect(exemplo(page)).toHaveText(`${codigo}-ARQ-EX-PL-F001-R00`);
  await expect(botao(page, "Adicionar campo tipo")).toBeDisabled();
  await page.getByLabel("Código 1", { exact: true }).fill("PLT");
  await botao(page, "Salvar padrão").click();
  await expect(versao(page, 2)).toBeVisible();

  await botao(page, "Remover Tipo").click();
  await expect(botao(page, "Adicionar campo tipo")).toBeFocused();
  await expect(tipos(page)).toHaveCount(0);
  await expect(exemplo(page)).toHaveText(`${codigo}-ARQ-EX-F001-R00`);
  await botao(page, "Salvar padrão").click();
  await expect(versao(page, 3)).toBeVisible();
  await page.reload();
  await expect(tipos(page)).toHaveCount(0);
  await expect(page.getByText("Sem o tipo, planta e corte não podem ter o mesmo número de folha")).toBeVisible();

  await page.getByLabel("Nome do arquivo").fill(`${codigo}-ARQ-EX-F001-R00.pdf`);
  await botao(page, "Testar nome").click();
  await expect(page.getByText("Nome aceito")).toBeVisible();

  await botao(page, "Adicionar campo tipo").click();
  await expect(tipos(page)).toBeVisible();
  await expect(exemplo(page)).toHaveText(`${codigo}-ARQ-EX-PLT-F001-R00`);
  await botao(page, "Salvar padrão").click();
  await expect(versao(page, 4)).toBeVisible();
});

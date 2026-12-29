import { expect, test, type Page } from "@playwright/test";
import { abrirCampo, adicionarCampo, botaoAdicionar, campoDoNome, exemplo, opcaoDoMenu, camposDoNome, tirarDoNome } from "./apoio/nomenclatura";
import { projetoComCoordenador } from "./apoio/projeto";
import { sobraNaLargura } from "./apoio/tela";

const empresa = (page: Page) => page.getByLabel("Código da empresa");
const centro = (page: Page) => page.getByLabel("Número do centro de custo");
const botao = (page: Page, nome: string) => page.getByRole("button", { name: nome, exact: true });

async function testarNome(page: Page, nome: string) {
  await page.getByLabel("Nome do arquivo").fill(nome);
  await botao(page, "Testar nome").click();
}

test("empresa e centro de custo entram antes da obra, são conferidos no nome e podem sair (C54)", async ({ browser }) => {
  const { coordenador: page, codigo, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/nomenclatura"));
  const semOsDois = `${codigo}-ARQ-EX-PL-F001-R00`;
  await expect(exemplo(page)).toHaveText(semOsDois);

  await adicionarCampo(page, "Empresa");
  await expect(empresa(page)).toBeFocused();
  await page.keyboard.type("ABC");
  await adicionarCampo(page, "Centro de custo");
  await expect(centro(page)).toBeFocused();
  await page.keyboard.type("12A");
  await botaoAdicionar(page).click();
  await expect(opcaoDoMenu(page, "Descrição")).toBeVisible();
  await expect(opcaoDoMenu(page, "Empresa")).toHaveCount(0);
  await expect(opcaoDoMenu(page, "Centro de custo")).toHaveCount(0);
  await page.keyboard.press("Escape");
  // O erro está em um campo fechado: ele precisa abrir sozinho.
  await abrirCampo(page, "Obra");
  await expect(centro(page)).toBeHidden();

  await botao(page, "Salvar padrão").click();
  await expect(centro(page)).toHaveAccessibleDescription(/Use só números, até 12/);
  await expect(centro(page)).toBeFocused();
  await expect(empresa(page)).toHaveValue("ABC");
  await abrirCampo(page, "Obra");
  await expect(campoDoNome(page, "Centro de custo")).toHaveAccessibleName(/com erro/);
  await abrirCampo(page, "Centro de custo");

  await centro(page).fill("");
  await expect(campoDoNome(page, "Centro de custo")).not.toHaveAccessibleName(/com erro/);
  await page.keyboard.insertText("1234567890123");
  await expect(centro(page)).toHaveValue("1234567890123");
  await botao(page, "Salvar padrão").click();
  await expect(centro(page)).toHaveAttribute("aria-invalid", "true");

  await centro(page).fill("010234");
  await botao(page, "Salvar padrão").click();
  await expect(page.getByText("Versão 2 do padrão.")).toBeVisible();
  await page.reload();
  await expect(empresa(page)).toHaveValue("ABC");
  await expect(centro(page)).toHaveValue("010234");
  await expect(exemplo(page)).toHaveText(`ABC-010234-${semOsDois}`);

  await testarNome(page, `ABC-010234-${semOsDois}.pdf`);
  await expect(page.getByText("Nome aceito")).toBeVisible();
  await testarNome(page, `XYZ-999-${semOsDois}.pdf`);
  await expect(page.getByText("Empresa “XYZ” não é a deste projeto. Use ABC.")).toBeVisible();
  await expect(page.getByText("Centro de custo “999” não é o deste projeto. Use 010234.")).toBeVisible();

  await page.setViewportSize({ width: 360, height: 640 });
  expect(await sobraNaLargura(page)).toBe(0);
  await page.setViewportSize({ width: 1280, height: 720 });

  await abrirCampo(page, "Empresa");
  await tirarDoNome(page);
  await expect(botaoAdicionar(page)).toBeFocused();
  await abrirCampo(page, "Centro de custo");
  await tirarDoNome(page);
  await botao(page, "Salvar padrão").click();
  await expect(page.getByText("Versão 3 do padrão.")).toBeVisible();
  await page.reload();
  await expect(camposDoNome(page)).toHaveCount(6);
  await expect(exemplo(page)).toHaveText(semOsDois);
});

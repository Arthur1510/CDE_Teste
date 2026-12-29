import { expect, test } from "@playwright/test";
import { abrirCampo, adicionarCampo, botaoAdicionar, exemplo, opcaoDoMenu, campoDoNome, camposDoNome } from "./apoio/nomenclatura";
import { projetoComCoordenador } from "./apoio/projeto";

test("cada campo do nome abre só os seus ajustes, e arrastar muda a ordem (C58 e C59)", async ({ browser }) => {
  const { coordenador: page, codigo, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/nomenclatura"));
  await expect(camposDoNome(page)).toHaveText([
    `Obra ${codigo}`,
    "Disciplina ARQ",
    "Fase EX",
    "Tipo PL",
    "Folha F001",
    "Revisão R00",
  ]);
  await expect(campoDoNome(page, "Fase")).toHaveAttribute("aria-current", "true");
  await expect(page.getByLabel("Executivo", { exact: true })).toBeVisible();

  await abrirCampo(page, "Folha");
  const ajustes = page.getByRole("region", { name: "Folha" });
  await expect(ajustes).toContainText("5 de 6");
  await expect(ajustes).toContainText("Obrigatório: pode mudar de lugar, mas não sair do nome.");
  await expect(ajustes.getByRole("button", { name: "Tirar do nome" })).toHaveCount(0);
  await expect(page.getByLabel("Executivo", { exact: true })).toBeHidden();
  await page.getByLabel("Letras antes do número").fill("P");
  await expect(campoDoNome(page, "Folha")).toContainText("P001");

  await camposDoNome(page).nth(4).dragTo(camposDoNome(page).nth(1));
  await expect(exemplo(page)).toHaveText(`${codigo}-P001-ARQ-EX-PL-R00`);
  await expect(ajustes).toContainText("2 de 6");
  await expect(page.getByText("Mudanças ainda não salvas. Em uso: versão 1 do padrão.")).toBeVisible();
  await camposDoNome(page).nth(1).dragTo(camposDoNome(page).nth(5));
  await expect(exemplo(page)).toHaveText(`${codigo}-ARQ-EX-PL-R00-P001`);
  await expect(ajustes.getByRole("button", { name: "Mover Folha para depois" })).toBeDisabled();

  // Ao lado do último campo, no espaço vazio da lista.
  const lista = page.getByRole("group", { name: "Campos do nome" }).getByRole("list");
  const { x, y, width, height } = (await lista.boundingBox())!;
  await camposDoNome(page).nth(0).hover();
  await page.mouse.down();
  // Em passos, como um mouse de verdade: um salto só não passaria por cima do último campo.
  await page.mouse.move(x + width - 5, y + height / 2, { steps: 40 });
  await page.mouse.up();
  await expect(exemplo(page)).toHaveText(`ARQ-EX-PL-R00-P001-${codigo}`);

  await page.getByRole("button", { name: "Salvar padrão" }).click();
  await expect(page.getByText("Versão 2 do padrão.")).toBeVisible();
  await expect(page.getByText("Mudanças ainda não salvas.")).toHaveCount(0);
});

test("o menu de adicionar funciona pelo teclado e explica o limite de campos extras (C60)", async ({ browser }) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/nomenclatura"));
  await botaoAdicionar(page).press("Enter");
  await expect(opcaoDoMenu(page, "Empresa")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Código da empresa")).toBeFocused();
  for (const nome of ["Bloco", "Torre", "Zona"]) {
    await adicionarCampo(page, "Campo extra");
    await expect(page.getByLabel("Nome do campo").and(page.locator(":focus"))).toHaveValue("");
    await page.keyboard.type(nome);
    await expect(campoDoNome(page, nome)).toBeVisible();
  }
  await botaoAdicionar(page).click();
  await expect(opcaoDoMenu(page, "Campo extra")).toHaveAttribute("aria-disabled", "true");
  await expect(opcaoDoMenu(page, "Campo extra")).toContainText("Limite de 3 campos extras.");
});

test("no celular, tocar em um campo traz os ajustes dele para a tela (C58)", async ({ browser }) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(em("configuracoes/nomenclatura"));
  await abrirCampo(page, "Folha");
  await expect(page.getByRole("heading", { name: "Folha", exact: true })).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel("Letras antes do número")).toBeInViewport({ ratio: 1 });
});

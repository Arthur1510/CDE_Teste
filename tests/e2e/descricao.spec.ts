import { expect, test, type Page } from "@playwright/test";
import { abrirCampo, adicionarCampo, botaoAdicionar, exemplo, opcaoDoMenu, campoDoNome, camposDoNome, tirarDoNome } from "./apoio/nomenclatura";
import { projetoComCoordenador } from "./apoio/projeto";
import { sobraNaLargura } from "./apoio/tela";

const botaoSalvar = (page: Page) => page.getByRole("button", { name: "Salvar padrão" });
const versao = (page: Page, numero: number) => page.getByText(`Versão ${numero} do padrão.`);

async function testarNome(page: Page, nome: string) {
  await page.getByLabel("Nome do arquivo").fill(nome);
  await page.getByRole("button", { name: "Testar nome" }).click();
}

/** O servidor conclui o próximo salvamento, mas a resposta só chega à tela quando a função devolvida é chamada. */
async function segurarSalvamento(page: Page) {
  const { promise: liberado, resolve: liberar } = Promise.withResolvers<void>();
  const { promise: gravado, resolve: aoGravar } = Promise.withResolvers<void>();
  let segurou = false;
  await page.route("**/configuracoes/nomenclatura", async (rota) => {
    if (segurou || rota.request().method() !== "POST") return rota.fallback();
    segurou = true;
    const resposta = await rota.fetch();
    aoGravar();
    await liberado;
    await rota.fulfill({ response: resposta });
  });
  return { gravado, liberar };
}

test("a descrição entra no padrão, muda sem mudar o documento e pode sair (C49)", async ({ browser }) => {
  const { coordenador: page, codigo, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/nomenclatura"));
  const semDescricao = `${codigo}-ARQ-EX-PL-F001-R00`;
  const documento = `${codigo}-ARQ-EX-PL-F001`;
  await expect(exemplo(page)).toHaveText(semDescricao);
  await expect(camposDoNome(page)).toHaveCount(6);

  await adicionarCampo(page, "Descrição");
  await expect(camposDoNome(page)).toHaveCount(7);
  await expect(camposDoNome(page).last()).toContainText("Descrição");
  await expect(campoDoNome(page, "Descrição")).toBeFocused();
  await expect(page.getByRole("region", { name: "Descrição" })).toContainText("Texto livre e opcional. Não identifica o documento");
  await botaoAdicionar(page).click();
  await expect(opcaoDoMenu(page, "Empresa")).toBeVisible();
  await expect(opcaoDoMenu(page, "Descrição")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(botaoAdicionar(page)).toBeFocused();
  await expect(exemplo(page)).toHaveText(`${semDescricao}-Planta baixa`);

  await page.getByRole("button", { name: "Mover Descrição para antes" }).click();
  await expect(exemplo(page)).toHaveText(`${documento}-Planta baixa-R00`);
  await page.getByRole("button", { name: "Mover Descrição para depois" }).click();
  await botaoSalvar(page).click();
  await expect(versao(page, 2)).toBeVisible();
  await page.reload();
  await expect(exemplo(page)).toHaveText(`${semDescricao}-Planta baixa`);

  const identificado = page.getByRole("status").filter({ hasText: "Nome aceito" }).locator("dd");
  for (const [final, descricao] of [
    ["-Planta baixa-térreo.pdf", "Planta baixa-térreo"],
    ["-Planta do 1º pavimento.dwg", "Planta do 1º pavimento"],
    [".pdf", "Sem descrição"],
  ]) {
    await testarNome(page, `${documento}-R01${final}`);
    await expect(identificado).toHaveText([documento, "R01", descricao]);
  }
  await expect(page.getByText("Não está neste nome. É opcional.")).toBeVisible();

  await testarNome(page, documento);
  await expect(page.getByText("O padrão tem 6 campos, sem contar a descrição, e este nome tem 5.")).toBeVisible();

  await page.setViewportSize({ width: 360, height: 640 });
  expect(await sobraNaLargura(page)).toBe(0);
  await page.setViewportSize({ width: 1280, height: 720 });

  await abrirCampo(page, "Descrição");
  await tirarDoNome(page);
  await expect(botaoAdicionar(page)).toBeFocused();
  await botaoSalvar(page).click();
  await expect(versao(page, 3)).toBeVisible();
  await page.reload();
  await expect(camposDoNome(page)).toHaveCount(6);
  await expect(exemplo(page)).toHaveText(semDescricao);
  await testarNome(page, `${semDescricao}-Planta baixa`);
  await expect(page.getByText("O padrão tem 6 campos, e este nome tem 7.")).toBeVisible();
});

test("o que se edita durante o salvamento continua na tela e é salvo em seguida, sem conflito (C48)", async ({
  browser,
}) => {
  const { coordenador: page, codigo, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/nomenclatura"));
  await adicionarCampo(page, "Campo extra");
  await page.getByLabel("Nome do campo").fill("Bloco");
  await page.getByLabel("Códigos aceitos").fill("A,B");

  const { gravado, liberar } = await segurarSalvamento(page);
  await botaoSalvar(page).click();
  await gravado;
  await page.getByLabel("Nome do campo").fill("Torre");
  await abrirCampo(page, "Fase");
  await page.getByLabel("Executivo", { exact: true }).fill("XE");
  await adicionarCampo(page, "Descrição");
  liberar();
  await expect(versao(page, 2)).toBeVisible();
  await expect(botaoSalvar(page)).toBeEnabled();

  const editado = `${codigo}-ARQ-XE-PL-F001-R00-A-Planta baixa`;
  const conferir = async () => {
    await expect(page.getByLabel("Nome do campo")).toHaveValue("Torre");
    await expect(page.getByLabel("Executivo", { exact: true })).toHaveValue("XE");
    await expect(exemplo(page)).toHaveText(editado);
  };
  await conferir();
  await botaoSalvar(page).click();
  await expect(versao(page, 3)).toBeVisible();
  await conferir();
  await page.reload();
  await conferir();
});

test("a versão que outra pessoa salva depois da minha substitui a tela (C48)", async ({ browser }) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  const outraAba = await page.context().newPage();
  await page.goto(em("configuracoes/nomenclatura"));
  await page.getByLabel("Executivo", { exact: true }).fill("XE");
  const { gravado, liberar } = await segurarSalvamento(page);
  await botaoSalvar(page).click();
  await gravado;

  await outraAba.goto(em("configuracoes/nomenclatura"));
  await expect(outraAba.getByLabel("Executivo", { exact: true })).toHaveValue("XE");
  await outraAba.getByLabel("Sublinhado (_)").check();
  await botaoSalvar(outraAba).click();
  await expect(versao(outraAba, 3)).toBeVisible();

  await page.getByLabel("Legal", { exact: true }).fill("LE");
  liberar();
  await expect(versao(page, 3)).toBeVisible();
  await expect(page.getByLabel("Sublinhado (_)")).toBeChecked();
  await expect(page.getByLabel("Legal", { exact: true })).toHaveValue("LG");
});

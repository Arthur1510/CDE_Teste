import { expect, test, type Locator, type Page } from "@playwright/test";
import { abrirDaLista, entrarComo, itensDoMenu, PROJETO_SEMEADO } from "./apoio/projeto";
import { sobraNaLargura } from "./apoio/tela";

const ABERTO = 224;
const FECHADO = 48;

const menu = (page: Page) => page.getByRole("navigation", { name: "Navegação do projeto" });
const sanduiche = (page: Page) => page.getByRole("button", { name: /^(Abrir|Fechar) menu$/ });
const larguraDoMenu = async (page: Page) => (await menu(page).boundingBox())!.width;
const inicioDoConteudo = async (page: Page) => (await page.getByRole("main").boundingBox())!.x;

/** Onde o texto começa, sem contar o respiro do próprio elemento. */
const inicioDoTexto = (elemento: Locator) =>
  elemento.evaluate((alvo) => alvo.getBoundingClientRect().left + parseFloat(getComputedStyle(alvo).paddingLeft));

async function abrirProjetoSemeado(page: Page, largura: number) {
  await page.setViewportSize({ width: largura, height: 800 });
  await entrarComo(page, "Coordenador");
  return abrirDaLista(page, PROJETO_SEMEADO);
}

for (const largura of [1280, 1440, 1920]) {
  test(`em ${largura} px, formulários ficam no centro e tabelas usam a largura toda`, async ({ page }) => {
    const id = await abrirProjetoSemeado(page, largura);
    const configuracoes = `/p/${id}/configuracoes`;

    for (const [endereco, maxima] of [
      ["/perfil", 640],
      [`${configuracoes}/projeto`, 640],
      [`${configuracoes}/nomenclatura`, 1200],
      [`${configuracoes}/pastas`, 1200],
    ] as const) {
      await page.goto(endereco);
      const coluna = (await page.locator("[data-slot=coluna-central]").boundingBox())!;
      const area = await page
        .locator("[data-slot=coluna-central]")
        .evaluate(({ parentElement }) => ({
          x: parentElement!.getBoundingClientRect().left,
          largura: parentElement!.clientWidth,
        }));
      const esquerda = coluna.x - area.x;
      const direita = area.largura - esquerda - coluna.width;
      expect(Math.abs(esquerda - direita), endereco).toBeLessThanOrEqual(1);
      expect(esquerda, endereco).toBeGreaterThanOrEqual(24);
      expect(coluna.width, endereco).toBeLessThanOrEqual(maxima);
      expect(await sobraNaLargura(page), endereco).toBe(0);
    }

    for (const aba of ["disciplinas", "equipes", "membros"]) {
      await page.goto(`${configuracoes}/${aba}`);
      const tabela = page.getByRole("table");
      await expect(tabela.getByRole("columnheader").first()).toBeVisible();
      const area = await tabela.evaluate(({ parentElement }) => parentElement!.clientWidth);
      expect((await tabela.boundingBox())!.width, aba).toBeCloseTo(area, 0);
      expect((await tabela.boundingBox())!.x, aba).toBe(await inicioDoConteudo(page));

      const margem = (await inicioDoConteudo(page)) + 24;
      const navegacao = page.getByRole("navigation", { name: "Configurações" });
      expect(await inicioDoTexto(page.getByRole("heading", { name: "Configurações" })), aba).toBe(margem);
      expect(await inicioDoTexto(navegacao.getByRole("link").first()), aba).toBe(margem);
      expect(await inicioDoTexto(tabela.getByRole("columnheader").first()), aba).toBe(margem);
      expect(await sobraNaLargura(page), aba).toBe(0);
    }
  });
}

test("em tela ampla, o menu aberto empurra o conteúdo e continua assim ao navegar e recarregar", async ({ page }) => {
  await abrirProjetoSemeado(page, 1440);
  await expect(sanduiche(page)).toHaveAttribute("aria-expanded", "false");
  expect(await larguraDoMenu(page)).toBe(FECHADO);
  const icone = menu(page).locator("svg").first();
  const antes = (await icone.boundingBox())!;

  await sanduiche(page).click();
  await expect(sanduiche(page)).toHaveAccessibleName("Fechar menu");
  await expect(sanduiche(page)).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => larguraDoMenu(page)).toBe(ABERTO);
  await expect.poll(() => inicioDoConteudo(page)).toBe(ABERTO);
  expect(await icone.boundingBox()).toEqual(antes);
  for (const item of await itensDoMenu(page).all()) {
    expect((await item.locator("span").boundingBox())!.width).toBeGreaterThan(40);
  }

  await itensDoMenu(page).filter({ hasText: "Configurações" }).click();
  await expect(page).toHaveURL(/\/configuracoes\/projeto$/);
  expect(await larguraDoMenu(page)).toBe(ABERTO);

  // Sem JavaScript no meio: o servidor já desenha o menu aberto.
  const html = await (await page.request.get(page.url())).text();
  expect(html).toContain('aria-expanded="true"');
  await page.reload();
  expect(await larguraDoMenu(page)).toBe(ABERTO);

  await sanduiche(page).click();
  await expect.poll(() => larguraDoMenu(page)).toBe(FECHADO);
  await page.reload();
  expect(await larguraDoMenu(page)).toBe(FECHADO);
});

test("em tela média, o menu cobre o conteúdo e fecha com clique fora ou ao escolher um item", async ({ page }) => {
  await abrirProjetoSemeado(page, 1024);
  await sanduiche(page).click();
  await expect.poll(() => larguraDoMenu(page)).toBe(ABERTO);
  expect(await inicioDoConteudo(page)).toBe(FECHADO);
  expect(await sobraNaLargura(page)).toBe(0);

  await page.getByRole("main").click({ position: { x: 600, y: 400 } });
  await expect.poll(() => larguraDoMenu(page)).toBe(FECHADO);

  await sanduiche(page).click();
  await expect.poll(() => larguraDoMenu(page)).toBe(ABERTO);
  await sanduiche(page).click();
  await expect.poll(() => larguraDoMenu(page)).toBe(FECHADO);

  await sanduiche(page).click();
  await itensDoMenu(page).filter({ hasText: "Configurações" }).click();
  await expect(page).toHaveURL(/\/configuracoes\/projeto$/);
  await expect.poll(() => larguraDoMenu(page)).toBe(FECHADO);
});

test("a escolha feita em tela ampla não abre o menu em tela média", async ({ page }) => {
  await abrirProjetoSemeado(page, 1440);
  await sanduiche(page).click();
  await expect.poll(() => larguraDoMenu(page)).toBe(ABERTO);
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.reload();
  expect(await larguraDoMenu(page)).toBe(FECHADO);
  await expect(sanduiche(page)).toHaveAttribute("aria-expanded", "false");
});

test("o menu abre e fecha só com o teclado", async ({ page }) => {
  await abrirProjetoSemeado(page, 1024);
  await sanduiche(page).focus();
  await page.keyboard.press("Enter");
  await expect(itensDoMenu(page).first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(sanduiche(page)).toBeFocused();
  await expect.poll(() => larguraDoMenu(page)).toBe(FECHADO);

  // Sair do menu com Tab o fecha: aberto, ele esconderia o que recebe o foco.
  await page.keyboard.press("Enter");
  await expect(itensDoMenu(page).first()).toBeFocused();
  for (let passo = 0; passo < (await itensDoMenu(page).count()); passo += 1) await page.keyboard.press("Tab");
  await expect.poll(() => larguraDoMenu(page)).toBe(FECHADO);
});

test("em 360 px não há sanduíche, e a barra inferior mostra os nomes", async ({ page }) => {
  await abrirProjetoSemeado(page, 360);
  await expect(sanduiche(page)).toHaveCount(0);
  for (const item of await itensDoMenu(page).all()) await expect(item.locator("span")).toBeInViewport();
});

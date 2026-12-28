import { expect, test, type Page } from "@playwright/test";
import { abrirDaLista, entrarComo, PROJETO_SEMEADO } from "../e2e/apoio/projeto";

const PASTA = ".local/revisao-visual";
const LARGURAS = [360, 1024, 1440, 1920];
const LARGURA_COM_SANDUICHE = 768;

interface TelaCapturada {
  readonly nome: string;
  readonly caminho: string;
  readonly preparar?: (page: Page) => Promise<unknown>;
  /** Também com o menu lateral aberto. */
  readonly comMenuAberto?: boolean;
}

const abrirPainel = (botao: string) => async (page: Page) => {
  await page.getByRole("button", { name: botao, exact: true }).click();
  await expect(page.getByRole("button", { name: "Fechar", exact: true })).toBeVisible();
};

const DA_CONTA: readonly TelaCapturada[] = [
  { nome: "projetos", caminho: "/projetos" },
  { nome: "perfil", caminho: "/perfil" },
  { nome: "nao-encontrado", caminho: "/nao-existe" },
];

const DO_PROJETO: readonly TelaCapturada[] = [
  { nome: "documentos", caminho: "documentos", comMenuAberto: true },
  { nome: "configuracoes-projeto", caminho: "configuracoes/projeto", comMenuAberto: true },
  { nome: "disciplinas", caminho: "configuracoes/disciplinas" },
  { nome: "equipes", caminho: "configuracoes/equipes" },
  { nome: "equipes-painel", caminho: "configuracoes/equipes", preparar: abrirPainel("Hidrossanitário") },
  { nome: "membros", caminho: "configuracoes/membros" },
  {
    nome: "membros-painel",
    caminho: "configuracoes/membros",
    preparar: abrirPainel("Lia Leitora"),
    comMenuAberto: true,
  },
  { nome: "permissoes", caminho: "configuracoes/permissoes" },
  { nome: "nomenclatura", caminho: "configuracoes/nomenclatura" },
  { nome: "pastas", caminho: "configuracoes/pastas", comMenuAberto: true },
];

async function fotografar(page: Page, nome: string) {
  await page.evaluate(() => document.fonts.ready);
  const { width } = page.viewportSize()!;
  await page.screenshot({ path: `${PASTA}/${nome.replace("*", String(width))}.png`, animations: "disabled" });
}

async function abrirTela(page: Page, endereco: string, tela?: TelaCapturada) {
  await page.goto(endereco);
  await expect(page.getByRole("heading").first()).toBeVisible();
  await expect(page.getByText("Carregando…")).toHaveCount(0);
  await tela?.preparar?.(page);
}

for (const largura of LARGURAS) {
  test.describe(`${largura} px`, () => {
    test.use({
      viewport: { width: largura, height: largura === 360 ? 640 : 900 },
      contextOptions: { reducedMotion: "reduce" },
    });

    test("entrar", async ({ page }) => {
      await abrirTela(page, "/entrar");
      await fotografar(page, "entrar-*");
    });

    for (const tela of DA_CONTA) {
      test(tela.nome, async ({ page }) => {
        await entrarComo(page, "Coordenador");
        await abrirTela(page, tela.caminho, tela);
        await fotografar(page, `${tela.nome}-*`);
      });
    }

    for (const tela of DO_PROJETO) {
      test(tela.nome, async ({ page }) => {
        await entrarComo(page, "Coordenador");
        await abrirTela(page, `/p/${await abrirDaLista(page, PROJETO_SEMEADO)}/${tela.caminho}`, tela);
        await fotografar(page, `${tela.nome}-*`);
        if (!tela.comMenuAberto || largura < LARGURA_COM_SANDUICHE) return;
        await page.getByRole("button", { name: "Abrir menu" }).click();
        await page.mouse.move(largura / 2, 0);
        await expect(page.locator("[data-slot=tooltip-content]")).toHaveCount(0);
        await fotografar(page, `${tela.nome}-*-menu-aberto`);
      });
    }
  });
}

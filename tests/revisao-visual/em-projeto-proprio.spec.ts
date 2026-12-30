import { expect, test, type Page } from "@playwright/test";
import { chamarAction } from "../e2e/apoio/action";
import { abrirCampo, tirarDoNome } from "../e2e/apoio/nomenclatura";
import { projetoComCoordenador, projetoComProjetista } from "../e2e/apoio/projeto";

/** Estas gravam dados, e o espaço usado soma todos os projetos: rodam depois das outras, em ordem. */
test.describe.configure({ mode: "serial" });

const LARGURAS = [360, 1024, 1280, 1440, 1920];
const TAMANHO_MAXIMO = 500 * 1024 * 1024;
const ESPACO_TOTAL = 10_000_000_000;

async function fotografarEmTodas(page: Page, nome: string) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => document.fonts.ready);
  for (const largura of LARGURAS) {
    await page.setViewportSize({ width: largura, height: largura === 360 ? 640 : 900 });
    await page.screenshot({
      path: `.local/revisao-visual/${nome}-${largura}.png`,
      animations: "disabled",
      fullPage: largura === 360,
    });
  }
}

test("nomenclatura antes do primeiro documento", async ({ browser }) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/nomenclatura"));
  await expect(page.getByText("depois do primeiro arquivo enviado")).toBeVisible();
  await fotografarEmTodas(page, "nomenclatura-sem-documentos");
  await abrirCampo(page, "Tipo");
  await tirarDoNome(page);
  await fotografarEmTodas(page, "nomenclatura-sem-tipo");
});

test("espaço usado acima de 80%", async ({ browser }) => {
  const { id, codigo, coordenador, projetista, em } = await projetoComProjetista(browser);
  // Só reservas: nenhum arquivo é transferido.
  for (let reservado = 0, folha = 100; reservado < ESPACO_TOTAL * 0.8; reservado += TAMANHO_MAXIMO, folha += 1) {
    const arquivo = {
      nome: `${codigo}-ARQ-EX-PL-F${folha}-R00.pdf`,
      tamanho: TAMANHO_MAXIMO,
      sha256: "a".repeat(64),
      md5: "b".repeat(32),
    };
    expect(await chamarAction(projetista, "iniciarEnvio", { projetoId: id, arquivo })).toContain('"ok":true');
  }
  await coordenador.goto(em("configuracoes/projeto"));
  await expect(coordenador.getByText("O espaço está acabando")).toBeVisible();
  await fotografarEmTodas(coordenador, "configuracoes-projeto-espaco-acabando");
});

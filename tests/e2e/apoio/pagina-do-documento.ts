import { expect, type Page } from "@playwright/test";
import { conteudoDeTeste } from "@/infra/local/documentos-de-teste";
import { inspetor, linhaDoDocumento } from "./documentos";
import { arquivo, type ArquivoDeTeste } from "./envio";

export const prancha = (page: Page) => page.getByRole("region", { name: "Prancha" });
export const desenho = (page: Page) => prancha(page).getByRole("group", { name: "Desenho" });
export const zoom = (page: Page) => prancha(page).getByRole("group", { name: "Zoom" });
export const lateral = (page: Page) => page.getByRole("complementary", { name: "Revisões e histórico" });
export const trocaDeRevisao = (page: Page) => page.getByRole("button", { name: /^Revisão R\d\d\. Trocar$/ });

/** Um PDF de verdade, com o nome escrito na folha. */
export const pdf = (nome: string): ArquivoDeTeste => arquivo(nome, conteudoDeTeste(nome, 1, "PDF"));

/** Quantos pontos escuros a folha tem: uma em branco, ou ainda por desenhar, não tem nenhum. */
const pontosEscuros = (page: Page) =>
  desenho(page)
    .locator("canvas")
    .first()
    .evaluate((folha: HTMLCanvasElement) => {
      if (folha.width === 0 || folha.height === 0) return 0;
      const copia = new OffscreenCanvas(folha.width, folha.height).getContext("2d")!;
      copia.drawImage(folha, 0, 0);
      const { data } = copia.getImageData(0, 0, folha.width, folha.height);
      let escuros = 0;
      for (let ponto = 0; ponto < data.length; ponto += 4) if (data[ponto + 3] > 200 && data[ponto] < 100) escuros += 1;
      return escuros;
    });

export async function esperarDesenho(page: Page) {
  await expect(zoom(page)).toBeVisible();
  await expect.poll(() => pontosEscuros(page)).toBeGreaterThan(100);
}

export const porcentagem = async (page: Page) =>
  Number((await zoom(page).getByRole("status").innerText()).replace(/\D/g, ""));

/** Pelo inspetor, a partir da lista. */
export async function abrirPeloInspetor(page: Page, codigo: string, titulo: string) {
  await linhaDoDocumento(page, codigo).getByRole("link", { name: codigo }).click();
  await inspetor(page, titulo).getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
}

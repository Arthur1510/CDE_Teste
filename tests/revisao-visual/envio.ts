import { expect, type Page, type Route } from "@playwright/test";
import type { ArquivoConfirmado } from "@/core/use-cases/confirmar-envio";
import { arquivo, enviarProntos, escolher, opcaoDePedir, resumo } from "../e2e/apoio/envio";

type RespostaDoEnvio = "CAIR" | "CHEGAR";

const ENDERECO = "http://localhost/pendentes/simulado";
const CONFIRMADO: Omit<ArquivoConfirmado, "documentoId"> = {
  arquivoId: "simulado",
  codigo: "simulado",
  numero: 0,
  versaoInterna: 1,
  formato: "PDF",
};

/** A conferência é a verdadeira. Do início do envio em diante, nada chega ao servidor: a captura não grava dados. */
async function simularEnvios(
  page: Page,
  /** Por folha e formato. O que não está aqui fica a caminho. */
  respostas: Readonly<Record<string, RespostaDoEnvio>>,
  { pedidoQueCai }: { pedidoQueCai?: string } = {},
) {
  let molde = "";
  const responder = (rota: Route, dados: unknown) =>
    rota.fulfill({
      contentType: "text/x-component",
      body: `${molde.split("\n", 1)[0]}\n1:${JSON.stringify({ ok: true, dados })}\n`,
    });
  await page.route("**/enviar", async (rota) => {
    const corpo = rota.request().method() === "POST" ? (rota.request().postData() ?? "") : null;
    if (corpo === null) return rota.continue();
    if (corpo.includes('"sha256"')) {
      const [, folha, formato] = /-(F\d+)-R\d+\.(\w+)"/.exec(corpo)!;
      return responder(rota, { envioId: folha, url: `${ENDERECO}/${folha}.${formato}`, cabecalhos: {} });
    }
    if (corpo.includes('"envioId"')) return responder(rota, { ...CONFIRMADO, documentoId: JSON.parse(corpo)[0].envioId });
    if (corpo.includes('"documentoId"')) {
      const cai = pedidoQueCai !== undefined && corpo.includes(`"${pedidoQueCai}"`);
      return cai ? rota.abort() : responder(rota, { submissaoId: "simulado" });
    }
    const resposta = await rota.fetch();
    molde = await resposta.text();
    await rota.fulfill({ response: resposta });
  });
  await page.route(`${ENDERECO}/*`, async (rota) => {
    const resposta = respostas[rota.request().url().split("/").at(-1)!];
    if (resposta === "CAIR") await rota.abort();
    if (resposta === "CHEGAR") await rota.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" } });
  });
}

const nomes = (...finais: string[]) => finais.map((final) => arquivo(`RIA-ARQ-${final}`));

export async function conferirNomes(page: Page) {
  await escolher(
    page,
    ...nomes("EX-PL-F008-R00.pdf", "EX-PL-F008-R00.dwg"),
    arquivo("RIA-ARQT-EX-CO-F002-R00.pdf"),
    ...nomes("EXE-PL-F009-R00.pdf", "EX-PL-F001-R07.pdf"),
    arquivo("planta final do térreo com ajustes da reunião de terça.pdf"),
    ...nomes("EX-PL-F010-R00.exe", "EX-CO-F011-R00.pdf"),
  );
  await expect(resumo(page)).toContainText("com problema");
}

export async function pararNoMeioDoEnvio(page: Page) {
  await simularEnvios(page, { "F008.pdf": "CHEGAR", "F009.pdf": "CAIR" });
  await escolher(
    page,
    ...nomes("EX-PL-F008-R00.pdf", "EX-PL-F009-R00.pdf", "EX-PL-F010-R00.pdf", "EX-PL-F011-R00.pdf"),
    ...nomes("EX-PL-F012-R00.pdf", "EX-PL-F013-R00.pdf", "EX-PL-F014-R00.pdf"),
  );
  await enviarProntos(page).click();
  await expect(resumo(page)).toHaveText("5 em envio, 1 não enviado, 1 enviado");
  await expect(page.getByRole("progressbar")).toHaveCount(3);
}

export async function concluirEnvio(page: Page) {
  await simularEnvios(page, { "F008.pdf": "CHEGAR", "F008.dwg": "CHEGAR" });
  await escolher(page, ...nomes("EX-PL-F008-R00.pdf", "EX-PL-F008-R00.dwg"));
  await enviarProntos(page).click();
  await expect(resumo(page)).toHaveText("2 enviados");
  await expect(page.getByText("2 arquivos enviados")).toBeVisible();
}

/** Um pedido feito, um à espera do DWG que caiu e um que não chegou ao servidor. */
export async function pararNosPedidos(page: Page) {
  const respostas = { "F008.pdf": "CHEGAR", "F009.pdf": "CHEGAR", "F009.dwg": "CAIR", "F010.pdf": "CHEGAR" } as const;
  await simularEnvios(page, respostas, { pedidoQueCai: "F010" });
  await escolher(page, ...nomes("EX-PL-F008-R00.pdf", "EX-PL-F009-R00.pdf", "EX-PL-F009-R00.dwg", "EX-PL-F010-R00.pdf"));
  await enviarProntos(page).click();
  await expect(resumo(page)).toHaveText("1 não enviado, 3 enviados, 1 pedido a fazer, 1 pedido não feito");
  // No celular, os avisos cobririam as linhas, e não saem com o ponteiro sobre eles.
  await page.mouse.move(0, 0);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole("button", { name: "Pedir de novo, linha 4" }).scrollIntoViewIfNeeded();
}

/** A R02 está em WIP, sem pedido: o campo avisa quem lerá o texto. */
export async function escreverOQueMudou(page: Page) {
  await escolher(page, ...nomes("EX-PL-F001-R02.pdf", "EX-PL-F001-R02.dwg"));
  await page.getByLabel("O que mudou na linha 1").fill("Porta do lavabo invertida");
  await page.keyboard.press("Enter");
  await expect(resumo(page)).toHaveText("2 prontos");
}

/** O instante antes de enviar: a opção marcada e o texto que irá com o pedido, na mesma tela. */
export async function marcarPedidoAntesDeEnviar(page: Page) {
  await escolher(page, ...nomes("EX-PL-F001-R02.pdf", "EX-PL-F008-R00.pdf"));
  const texto = page.getByLabel("O que mudou na linha 1");
  await texto.fill("Porta do lavabo invertida e cota da escada corrigida");
  await page.keyboard.press("Enter");
  await expect(resumo(page)).toHaveText("2 prontos");
  await expect(opcaoDePedir(page)).toBeChecked();
  await texto.scrollIntoViewIfNeeded();
  await expect(texto).toBeInViewport();
  // No celular, a lista tem um campo por linha, e a opção fica acima do que se vê.
  if (page.viewportSize()!.width >= 768) await expect(opcaoDePedir(page)).toBeInViewport();
}
